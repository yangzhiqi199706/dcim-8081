import { batteryConfig, comparisonPlan, compare, historicalComparison, deltaText, batterySampleSet } from './battery';
import { collectHistory, readPointHistory } from './history';
import { plottedSample } from './values';
import { analysisReader, createMetricReader } from '../liveMetrics';
import { normalizeCellArrayConfig } from '../industrialWidgets';
import { createPreparedPreviewModel } from '../previewIncrementalRender';
import { collectPreviewDataSourceGroups } from '../../Assets/dataSource';

const now = Date.parse('2026-12-27T03:10:00');
const p = name => ({ key: '35', cmdtype: '4', name });
const config = normalizeCellArrayConfig({
    comparison: { enabled: true, mode: 'floating', skew: 5 },
    items: [1, 2, 3, 4].map(n => ({ primaryDataKey: p('v' + n), secondaryDataKey: p('r' + n) }))
});
const plan = comparisonPlan(config, 'resistance');
const batch = [4.1, 4, 6.4, 3.9].map(raw => ({ raw, time: now }));
test('breaks both battery traces across missed polls and never extrapolates a cursor value', () => {
    const series = batch.map(entry => [0,10,20,120].map(seconds => ({ ...entry,time:now + seconds * 1000 })));
    const { selected, group } = historicalComparison(plan, series, 2);
    for (const line of [selected,group]) {
        expect(line.map(p=>p.gap)).toEqual([false,false,false,true]);
        expect(plottedSample(line, now + 25000)).toBe(null);
        expect(plottedSample(line, now + 119000)).toBe(null);
        expect(plottedSample(line, now + 120000)).toBe(line[3]);
        expect(plottedSample(line, now - 1)).toBe(null);
        expect(plottedSample(line, now + 121000)).toBe(null);
        expect(plottedSample(line, now + 18000, true)).toBe(line[1]);
        expect(plottedSample(line, now + 18000, false)).toBe(line[2]);
    }
});
test('ranks valid samples only, converts units and preserves physical ordering', () => {
    const data = [batch[3], batch[1], { time: now, raw: 6400, unit: 'uohm' }, { reason: 'offline' }];
    const result = compare(plan, data);
    expect(result.base).toBe(4);
    expect(result.count).toBe(3);
    expect(result.rows[3].reason).toBe('offline');
    expect(result.rank.map(row => row.index)).toEqual([2, 0, 1]);
    expect(deltaText(result.rank[0], 'resistance')).toBe('+60%');
    expect(data[0].delta).toBeUndefined();
    expect(compare(plan, batch).base).toBe(4.05);
    const v = compare(comparisonPlan(config, 'voltage'), [13.5,13.18,13.51].map(raw => ({ raw, time: now })));
    expect(deltaText(v.rank[0], 'voltage')).toBe('-0.32 V');
});
test('blocks mixed sites, skew, bad units, zero divisors, repeated points and unknown state', () => {
    const invalid = compare(plan, [batch[0], { raw: 4.1, unit: 'V', time: now }, { raw: 5, time: now - 5001 }, { raw: '--', time: now }]);
    expect(invalid.problem).toBe('insufficient');
    expect(invalid.rows.map(row => row.reason)).toEqual([undefined, 'unitMismatch', 'offBatch', 'invalid']);
    expect(compare(plan, batch.map(s => ({ ...s, raw: 0 }))).problem).toBe('zeroMedian');
    expect(compare({ ...plan, opts: batteryConfig({}) }, batch).problem).toBe('modeMismatch');
    const duplicate = comparisonPlan({ ...config, items: [config.items[1], ...config.items] }, 'resistance');
    expect(compare(duplicate, batch).rows[0].reason).toBe('duplicate');
    const mixed = comparisonPlan({ ...config, items: [...config.items, { secondaryDataKey: { ...p('x'), sourceHost: 'other' } }] }, 'resistance');
    expect(compare(mixed, batch).problem).toBe('multiHost');
    expect(compare(plan, []).rank).toEqual([]);
});
test('strict reader routes by host and command, rejects expired, ambiguous and undated samples', () => {
    const row = { DevID: 35, CommandType: 4, LastReceiveTime: now, collectData: { v1: '13.2(V)' } };
    const context = { connection: undefined, sourceHost: '', readerFor: () => createMetricReader([row], [], {}) };
    const original = Date.now;
    Date.now = () => now;
    try {
        const local = createMetricReader([{ ...row, LastReceiveTime: now - 130000 }], [], {});
        const read = analysisReader(local, context);
        expect(read(p('v1')).reason).toBe('stale');
        expect(read({ ...p('v1'), sourceHost: 'plant' })).toMatchObject({ raw: '13.2', unit: 'V', time: now });
        expect(read({ ...p('v1'), sourceHost: 'bad/url' }).reason).toBe('unknown');
        expect(analysisReader(createMetricReader([row,row], [], {}), {})(p('v1')).reason).toBe('ambiguous');
        expect(analysisReader(createMetricReader([{ ...row, LastReceiveTime: '' }], [], {}), {})(p('v1')).reason).toBe('noTime');
        const sample = batterySampleSet(config, read);
        expect(sample.voltage[0].reason).toBe('stale');
    } finally { Date.now = original; }
});
test('one device query supplies the full group history and operating-mode gate', async () => {
    const records = [0,1,2].map(i => ({ DevID: 35, CommType: 4, create_time: now + i * 60000,
        Data: JSON.stringify({ r1: '3.9(mOhm)', r2: 4, r3: 6.4, r4: null, mode: i === 1 ? 0 : 1 }) }));
    const range = { start: now, end: now + 120000 };
    const mode = p('mode');
    const gated = { ...config, comparison: { ...config.comparison, modeBinding: mode, modeCode: '1' } };
    const gatedPlan = comparisonPlan(gated, 'resistance');
    const request = jest.fn().mockResolvedValue({ code: 100, data: { info: records, page: { p_n: 1 } } });
    const { series } = await readPointHistory(plan.bindings.concat(mode), range, request, () => true);
    expect(request).toHaveBeenCalledTimes(1);
    const trend = historicalComparison(gatedPlan, series, 2);
    expect(trend.group.map(s => s.value)).toEqual([4,null,4]);
    expect(trend.selected[0].value).toBe(6.4);
    expect(collectHistory(records, [{ ...p('r2'), cmdtype: 'x' }], range)[0]).toEqual([]);
    const source = { id:'bank', moduleJson:{ attrs:{cellArray: gated}, children:[{className:'cellArray',attrs:{}}] } };
    expect(collectPreviewDataSourceGroups([source])[''].realtimeDeviceIds).toEqual(['35']);
    expect(createPreparedPreviewModel([source]).entries[0].dependencies).toContain('realtime');
});
