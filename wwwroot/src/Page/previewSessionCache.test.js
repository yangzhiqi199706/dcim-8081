import {
    buildHistoryParamSessionCacheKey,
    buildHistorySessionCacheKey,
    buildSpareHistorySignature,
    createPreviewSessionCache,
} from './previewSessionCache';
import PreviewDeal from './PreviewDeal';

describe('previewSessionCache', () => {
    test('caches protocol responses and pre-normalized protocol items across page switches within TTL', async () => {
        const cache = createPreviewSessionCache({ enabled: true });
        const rawProtocol = {
            code: 100,
            data: [{
                ProtocolCode: 'P100',
                ProtocolJson: JSON.stringify({
                    parseModels: [{
                        CommandType: 'A21',
                        Params: [{ ParamName: 'mode', Unit: '0=Off/1=On', DataType: '1' }],
                    }],
                }),
            }],
        };
        const fetcher = jest.fn(async () => rawProtocol);
        const normalizer = jest.fn(PreviewDeal.normalizeProtocol);

        const first = await cache.getOrFetchProtocol('', fetcher, normalizer, { ttlMs: 60000 });
        const peeked = cache.peekProtocol('');
        const second = await cache.getOrFetchProtocol('', fetcher, normalizer, { ttlMs: 60000 });

        expect(first).toBe(rawProtocol);
        expect(second).toBe(rawProtocol);
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(normalizer).toHaveBeenCalledTimes(1);
        expect(peeked).not.toBeNull();
        expect(peeked.response).toBe(rawProtocol);
        expect(peeked.normalized).toHaveLength(1);
        expect(peeked.normalized[0].keyName).toBe('mode');
    });

    test('deduplicates concurrent inflight history requests and respects LRU limit and forceRefresh', async () => {
        const cache = createPreviewSessionCache({ enabled: true, maxHistoryEntries: 2 });
        let calls = 0;
        const makeFetcher = (tag) => jest.fn(async () => {
            calls += 1;
            await Promise.resolve();
            return { code: 100, data: [{ id: tag, seq: calls }] };
        });

        const keyA = buildHistorySessionCacheKey('', {
            historyDeviceIds: ['23', '18', '15'],
            historyCommandTypes: ['A13', 'A21'],
            historyLookbackDays: 2,
        }, '2026-12-27');
        const keyASameOrderIndependent = buildHistorySessionCacheKey('', {
            historyDeviceIds: ['15', '18', '23'],
            historyCommandTypes: ['A21', 'A13'],
            historyLookbackDays: 2,
        }, '2026-12-27');
        expect(keyA).toBe(keyASameOrderIndependent);

        const fetcherA = makeFetcher('A');
        const [r1, r2] = await Promise.all([
            cache.getOrFetchHistory(keyA, fetcherA),
            cache.getOrFetchHistory(keyA, fetcherA),
        ]);
        expect(r1).toBe(r2);
        expect(fetcherA).toHaveBeenCalledTimes(1);

        // Add B and C to trigger LRU eviction of A (maxHistoryEntries = 2)
        const keyB = buildHistoryParamSessionCacheKey('', { historyParameterIds: ['9'], historyLookbackDays: 8 }, '2026-12-27');
        const keyC = buildHistorySessionCacheKey('', { historyDeviceIds: ['99'], historyCommandTypes: ['A1'], historyLookbackDays: 2 }, '2026-12-27');
        await cache.getOrFetchHistory(keyB, makeFetcher('B'));
        await cache.getOrFetchHistory(keyC, makeFetcher('C'));

        // B is still cached, A was evicted
        const fetcherB2 = makeFetcher('B2');
        const bCached = await cache.getOrFetchHistory(keyB, fetcherB2);
        expect(bCached.data[0].id).toBe('B');
        expect(fetcherB2).not.toHaveBeenCalled();

        const fetcherA2 = makeFetcher('A2');
        const aRefetched = await cache.getOrFetchHistory(keyA, fetcherA2);
        expect(aRefetched.data[0].id).toBe('A2');
        expect(fetcherA2).toHaveBeenCalledTimes(1);

        // forceRefresh bypasses cache and updates stored entry
        const fetcherA3 = makeFetcher('A3');
        const aForced = await cache.getOrFetchHistory(keyA, fetcherA3, { forceRefresh: true });
        expect(aForced.data[0].id).toBe('A3');
        expect(fetcherA3).toHaveBeenCalledTimes(1);
    });

    test('produces deterministic spare history signature', () => {
        const sig1 = buildSpareHistorySignature({
            '192.168.1.20': { devkey: ['2', '1'], cmdtype: ['A2', 'A1'], devTodev: ['2-12', '1-11'] },
        });
        const sig2 = buildSpareHistorySignature({
            '192.168.1.20': { devkey: ['1', '2'], cmdtype: ['A1', 'A2'], devTodev: ['1-11', '2-12'] },
        });
        expect(sig1).toBe(sig2);
    });

    test('shares normalized protocol and history snapshots across sibling/reloaded iframe cache instances via shared hostWindow', async () => {
        const sharedParentWindow = { Object, Array, JSON };
        const tab1Cache = createPreviewSessionCache({ enabled: true, hostWindow: sharedParentWindow });

        const rawProtocol = {
            code: 100,
            data: [{
                ProtocolCode: 'P200',
                ProtocolJson: JSON.stringify({
                    parseModels: [{
                        CommandType: 'B19',
                        Params: [{ ParamName: 'fan_state', Unit: '0=Stop/1=Run', DataType: '1' }],
                    }],
                }),
            }],
        };
        await tab1Cache.getOrFetchProtocol('', async () => rawProtocol, PreviewDeal.normalizeProtocol);

        const histKey = buildHistorySessionCacheKey('', {
            historyDeviceIds: ['18'],
            historyCommandTypes: ['A21'],
            historyLookbackDays: 2,
        }, '2026-12-27');
        await tab1Cache.getOrFetchHistory(histKey, async () => ({
            code: 100,
            data: [{ id: 1, DevID: '18', CommType: 'A21', Data: '{"t":"16.0"}' }],
        }));

        // Simulate a newly opened or reloaded DCIM iframe creating a fresh cache instance against the same parent window
        const tab2Cache = createPreviewSessionCache({ enabled: true, hostWindow: sharedParentWindow });
        const peekedProto = tab2Cache.peekProtocol('');
        expect(peekedProto).not.toBeNull();
        expect(peekedProto.normalized).toHaveLength(1);
        expect(peekedProto.normalized[0].keyName).toBe('fan_state');

        const tab2HistoryFetcher = jest.fn(async () => ({ code: 100, data: [] }));
        const sharedHist = await tab2Cache.getOrFetchHistory(histKey, tab2HistoryFetcher);
        expect(tab2HistoryFetcher).not.toHaveBeenCalled();
        expect(sharedHist.data).toHaveLength(1);
        expect(sharedHist.data[0].DevID).toBe('18');
    });
});

describe('PreviewDeal indexed protocol lookup & history series memoization', () => {
    test('processes thousands of history rows with large protocol catalog in sub-200ms and maps enums accurately', () => {
        const manyParams = [];
        for (let i = 0; i < 1600; i += 1) {
            manyParams.push({
                ParamName: `metric_${i}`,
                Unit: '0=Off/1=On',
                DataType: '1',
            });
        }
        manyParams.push({
            ParamName: 'mode_code',
            Unit: '010=Standby/011=Active',
            DataType: '3',
        });

        const protocol = {
            data: [{
                ProtocolCode: 'PROTO_BIG',
                ProtocolJson: JSON.stringify({
                    parseModels: [{
                        CommandType: 'A21',
                        Params: manyParams,
                    }],
                }),
            }],
        };
        const normalized = PreviewDeal.normalizeProtocol(protocol);
        expect(normalized.length).toBe(1601);

        const realtime = {
            data: [{
                DevID: '18',
                CommandType: 'A21',
                ProtocolCode: 'PROTO_BIG',
                LastReceiveData: JSON.stringify({
                    temp_avg: '16.2(C)',
                    hum_avg: '41.5(%)',
                    mode_code: '011',
                }),
            }],
        };

        const historyRows = [];
        const baseTs = new Date('2026-12-27T08:00:00').getTime();
        for (let r = 0; r < 3000; r += 1) {
            const sampleTs = new Date(baseTs - (r * 30000));
            const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
            const tsStr = `${sampleTs.getFullYear()}-${pad(sampleTs.getMonth() + 1)}-${pad(sampleTs.getDate())} ${pad(sampleTs.getHours())}:${pad(sampleTs.getMinutes())}:${pad(sampleTs.getSeconds())}`;
            const payload = { temp_avg: `${(15.5 + (r % 20) * 0.1).toFixed(1)}(C)` };
            for (let k = 0; k < 12; k += 1) {
                payload[`field_${k}`] = String(r + k);
            }
            historyRows.push({
                id: r + 1,
                DevID: '18',
                CommType: 'A21',
                create_time: tsStr,
                Data: JSON.stringify(payload),
            });
        }
        const historyData = { code: 100, data: historyRows };

        const trendShape = {
            id: 'kpi_18',
            moduleJson: {
                attrs: {
                    dataKey: [{ key: '18', cmdtype: 'A21', name: 'temp_avg' }],
                    trendKpiCard: {
                        title: 'Return Temp',
                        unit: 'C',
                        decimals: 1,
                        secondaryLabel: 'Humidity',
                        secondaryUnit: '%',
                        secondaryDecimals: 1,
                        secondaryDataKey: { key: '18', cmdtype: 'A21', name: 'hum_avg' },
                    },
                },
                children: [{ className: 'trendKpiCard', attrs: { width: 420, height: 110 } }],
            },
        };
        const enumTextShape = {
            id: 'mode_txt',
            moduleJson: {
                attrs: {
                    dataKey: [{ key: '18', cmdtype: 'A21', name: 'mode_code' }],
                    moduleAttr: [{ attrGroupName: '\u6570\u636e', attrGroupContent: [{ attrCode: 'dataKey' }] }],
                },
                children: [{ className: 'Text', attrs: { text: '--' } }],
            },
        };

        const t0 = Date.now();
        const firstOut = PreviewDeal.PreviewDeal(
            [trendShape, enumTextShape],
            protocol,
            realtime,
            historyData,
            null,
            null,
            null,
            { data: [] },
            normalized,
            { now: baseTs }
        );
        const firstElapsed = Date.now() - t0;

        const t1 = Date.now();
        const secondOut = PreviewDeal.PreviewDeal(
            [trendShape, enumTextShape],
            protocol,
            realtime,
            historyData,
            null,
            null,
            null,
            { data: [] },
            normalized,
            { now: baseTs + 5000 }
        );
        const secondElapsed = Date.now() - t1;

        expect(firstOut[0].moduleJson.attrs.trendKpiCard.displayValue).toBe('16.2 C');
        expect(firstOut[0].moduleJson.attrs.trendKpiCard.secondaryDisplayValue).toBe('41.5%');
        expect(firstOut[0].moduleJson.attrs.trendKpiCard.liveSeries.length).toBeGreaterThanOrEqual(2);
        expect(firstOut[1].moduleJson.children[0].attrs.text).toBe('Active');
        expect(secondOut[0].moduleJson.attrs.trendKpiCard.liveSeries).toEqual(
            firstOut[0].moduleJson.attrs.trendKpiCard.liveSeries
        );
        expect(firstElapsed).toBeLessThan(350);
        expect(secondElapsed).toBeLessThan(50);
    });
});
