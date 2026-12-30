import {
    createPreviewRefreshChannels, createSourceState, updateSourceBatch,
    createEmptyPreviewResponse,
    createNonOverlappingRunner,
    mergeSuccessfulPreviewData,
    runPreviewDataBatch,
    runPreviewDataBatchWithStatus
} from './previewDataBatch';

describe('runPreviewDataBatch', () => {
    test('starts every enabled request before waiting for any result', async () => {
        const starts = [];
        let resolveRealtime;
        const realtime = new Promise(resolve => {
            resolveRealtime = resolve;
        });

        const resultPromise = runPreviewDataBatch([
            {
                key: 'protocol',
                run: () => {
                    starts.push('protocol');
                    return Promise.resolve({ data: ['protocol'] });
                },
                fallback: createEmptyPreviewResponse
            },
            {
                key: 'realtime',
                run: () => {
                    starts.push('realtime');
                    return realtime;
                },
                fallback: createEmptyPreviewResponse
            }
        ]);

        expect(starts).toEqual(['protocol', 'realtime']);

        resolveRealtime({ data: ['realtime'] });
        await expect(resultPromise).resolves.toEqual({
            protocol: { data: ['protocol'] },
            realtime: { data: ['realtime'] }
        });
    });

    test('replaces a rejected optional request with its empty fallback', async () => {
        await expect(runPreviewDataBatch([
            {
                key: 'alarm',
                run: () => Promise.reject(new Error('offline')),
                fallback: createEmptyPreviewResponse
            },
            {
                key: 'realtime',
                run: () => Promise.resolve({ data: ['online'] }),
                fallback: createEmptyPreviewResponse
            }
        ])).resolves.toEqual({
            alarm: { data: [] },
            realtime: { data: ['online'] }
        });
    });

    test('reports failed task keys while preserving the fallback value', async () => {
        await expect(runPreviewDataBatchWithStatus([
            {
                key: 'realtime',
                run: () => Promise.reject(new Error('offline')),
                fallback: createEmptyPreviewResponse
            },
            {
                key: 'alarm',
                run: () => Promise.resolve({ data: ['fresh'] }),
                fallback: createEmptyPreviewResponse
            }
        ])).resolves.toEqual({
            values: {
                realtime: { data: [] },
                alarm: { data: ['fresh'] }
            },
            failedKeys: ['realtime']
        });
    });

    test('retains the last successful response for failed refresh tasks', () => {
        const previous = {
            realtime: { data: ['last-known'] },
            alarm: { data: ['previous-alarm'] }
        };

        expect(mergeSuccessfulPreviewData(previous, {
            values: {
                realtime: { data: [] },
                alarm: { data: ['fresh-alarm'] }
            },
            failedKeys: ['realtime']
        })).toEqual({
            realtime: { data: ['last-known'] },
            alarm: { data: ['fresh-alarm'] }
        });
    });
});

describe('createNonOverlappingRunner', () => {
    test('skips a refresh while the current refresh is pending', async () => {
        const runSingleFlight = createNonOverlappingRunner();
        let resolveFirst;
        const first = runSingleFlight(() => new Promise(resolve => {
            resolveFirst = resolve;
        }));
        const secondTask = jest.fn(() => Promise.resolve('second'));

        await expect(runSingleFlight(secondTask)).resolves.toEqual({ started: false });
        expect(secondTask).not.toHaveBeenCalled();

        resolveFirst('first');
        await expect(first).resolves.toEqual({ started: true, value: 'first' });
    });

    test('accepts a later refresh after a rejected refresh settles', async () => {
        const runSingleFlight = createNonOverlappingRunner();

        await expect(runSingleFlight(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
        await expect(runSingleFlight(() => Promise.resolve('recovered'))).resolves.toEqual({
            started: true,
            value: 'recovered'
        });
    });

    test('allows realtime work while a background refresh remains pending', async () => {
        const channels = createPreviewRefreshChannels();
        let resolveBackground;
        const background = channels.background(() => new Promise(resolve => {
            resolveBackground = resolve;
        }));
        const realtimeTask = jest.fn(() => Promise.resolve('realtime'));

        await expect(channels.realtime(realtimeTask)).resolves.toEqual({
            started: true,
            value: 'realtime'
        });
        expect(realtimeTask).toHaveBeenCalledTimes(1);

        resolveBackground('background');
        await expect(background).resolves.toEqual({ started: true, value: 'background' });
    });
});
test('skips general monitoring only when every page shape is known to be asset-only or decorative', () => {
    const { isAssetOnlyPreview } = require('./previewDataBatch');
    const shape = (className, attrs = {}, dataKey = []) => ({
        className: 'Group', attrs: { moduleJson: { attrs: { dataKey }, children: [{ className, attrs }] } }
    });
    const page = [shape('cabinetAssets'), shape('assetCapacityChart'), shape('Text', { name: 'description' }), shape('Rect'),
        { className: 'Line', attrs: { points: [0, 0, 25, 0] } }, { className: 'Transformer', attrs: {} }];
    expect(isAssetOnlyPreview(page)).toBe(true);
    expect(isAssetOnlyPreview([...page, shape('alarmList')])).toBe(false);
    expect(isAssetOnlyPreview([...page, shape('Text', { name: 'description' }, [{ key: '12' }])])).toBe(false);
    expect(isAssetOnlyPreview([shape('Rect')])).toBe(false);
});

test('only unbound bar samples can skip monitoring after the first render', () => {
    const { isSampleBarOnlyPreview } = require('./previewDataBatch');
    const background = { className: 'Rect', attrs: { id: 'canvasBackground' } };
    const sample = (dataKey = [], overrides = {}) => ({
        className: 'Group', attrs: { moduleJson: { attrs: { dataKey }, children: [
            { className: 'Echart', attrs: { cat: 'bar', data: [{ type: 'bar', data: [6.82] }], ...overrides } }
        ] } }
    });
    expect(isSampleBarOnlyPreview([background, sample(), sample()])).toBe(true);
    expect(isSampleBarOnlyPreview([background])).toBe(false);
    expect(isSampleBarOnlyPreview([sample(), sample([{ key: 10 }])])).toBe(false);
    expect(isSampleBarOnlyPreview([sample(), sample([], { cat: 'line' })])).toBe(false);
    expect(isSampleBarOnlyPreview([sample([], { previewSampleWhenUnbound: false })])).toBe(false);
    expect(isSampleBarOnlyPreview([sample(), { className: 'Group', attrs: {} }])).toBe(false);
});

test('a slow alarm or remote live request does not block another live channel', async () => {
    const local = createSourceState(), remote = createSourceState();
    let finish;
    const slow = new Promise(resolve => { finish = resolve; });
    const pending = [local.channels.alarm(() => slow), remote.channels.realtime(() => slow)];
    await expect(local.channels.realtime(() => 42)).resolves.toEqual({started:true,value:42});
    await expect(remote.channels.realtime(() => 0)).resolves.toEqual({started:false});
    finish();
    await Promise.all(pending);
});

test('history and daily statistics run independently and retain one trailing refresh', async () => {
    const channels = createPreviewRefreshChannels();
    const calls = [];
    let finish;
    const first = channels.background(() => new Promise(resolve => { finish = resolve; }));
    await Promise.resolve();
    const second = channels.background(() => calls.push(2));
    const third = channels.background(() => calls.push(3));
    await channels.historyParam(() => calls.push(1));
    expect(calls).toEqual([1]);
    finish();
    await Promise.all([first,second,third]);
    expect(calls).toEqual([1,3]);
});

test('partial source failure is retained until that channel succeeds, without touching peers', () => {
    const local = createSourceState(), remote = createSourceState();
    const poll = (state,host,key,data,failed=false) => updateSourceBatch(state, {
        values:{ [key]: {data,failedSourceHosts:failed ? [host] : []} }, failedKeys:[]
    },host);
    poll(local,'','realtime',[10]);
    poll(remote,'other','realtime',[20]);
    poll(remote,'other','realtime',[],true);
    const alarm = poll(remote,'other','alarm',[]);
    expect(alarm.failedKeys).toEqual(['realtime']);
    expect(local.data.realtime.data).toEqual([10]);
    expect(remote.data.realtime.data).toEqual([20]);
    expect(poll(remote,'other','realtime',[30]).failedKeys).toEqual([]);
    expect(remote.data.realtime.data).toEqual([30]);
});
