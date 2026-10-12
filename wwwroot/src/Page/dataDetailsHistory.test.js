import * as history from './dataDetailsHistory';
import { loadDetailRows } from './dataDetails';

const start = Date.parse('2026-10-11T10:00:00');
const range = { start, end: start + 3600000 };
const target = { kind: 'device', deviceId: '7', cmdtype: 'A', name: 'Current', unit: 'A', sourceHost: '192.168.0.22' };
const record = (minutes, value, extra = {}) => ({ DevID: '7', CommType: 'A', Data: { Current: value }, create_time: start + minutes * 60000, ...extra });

test('parses finite numbers and units without treating missing, state or partial numbers as zero', () => {
    expect(history.parseHistoryNumber(' -1.5(A) ')).toEqual({ value: -1.5, unit: 'A' });
    expect(history.parseHistoryNumber('0')).toEqual({ value: 0, unit: '' });
    expect(history.parseHistoryNumber('2.5e2')).toEqual({ value: 250, unit: '' });
    [null, '', '--', false, {}, 'Running', '12error', 'Infinity'].forEach(value => expect(history.parseHistoryNumber(value)).toBeNull());
});

test('validates preset and custom time ranges before making a request', () => {
    expect(history.createHistoryRange('1h', range.end)).toEqual(range);
    expect(history.validateHistoryRange(range, range.end)).toBe('');
    expect(history.validateHistoryRange({ start: range.end, end: start }, range.end)).toBe('dataDetails.history.invalidRange');
    expect(history.validateHistoryRange({ start, end: start + 32 * 86400000 }, start + 33 * 86400000)).toBe('dataDetails.history.rangeTooLong');
    expect(history.validateHistoryRange({ start, end: range.end + 1000 }, range.end)).toBe('dataDetails.history.futureRange');
});

test('filters full device/command identity and time, sorts samples and keeps gaps and zero', () => {
    const result = history.normalizeHistoryRecords([
        record(20, '2(A)'), record(0, '0(A)'), record(10, null), record(30, 'Running'),
        record(20, '9(A)', { CommType: 'B' }), record(25, 99, { DevID: '8' }), record(-1, 88),
        record(40, 5, { Data: '{bad' }), record(50, 9, { Data: { Load: 99 } }),
    ], target, range);
    expect(result.samples).toEqual([{ time: start, value: 0 }, { time: start + 600000, value: null }, { time: start + 1200000, value: 2 }]);
    expect(result.skipped).toBe(1);
    expect(result.unit).toBe('A');
    expect(result.stats).toMatchObject({ count: 2, min: 0, max: 2, mean: 1, latest: 2 });
});

test('supports legacy JSON, daily custom parameters and duplicate sample identities', () => {
    expect(history.normalizeHistoryRecords([record(0, 0, { Data: "{'Current':'0(A)'}" })], target, range).stats.latest).toBe(0);
    const result = history.normalizeHistoryRecords([
        { id: '2', ParamId: '9', Day: start, Result: '5' },
        { id: '1', ParamId: '9', Day: start, Result: '3' },
        { id: '3', ParamId: '8', Day: start, Result: 99 },
    ], { kind: 'custom', paramId: '9', unit: 'A' }, range);
    expect(result.samples).toEqual([{ time: start, value: 5 }]);
    expect(result.stats.mean).toBe(5);
});

test('loads paginated device history through its configured source and validates each page', async () => {
    const request = jest.fn(async (host, route, payload) => ({ code: 100, data: { info: [record(payload.pageNo, payload.pageNo)], page: { p_n: 2 } } }));
    const result = await history.loadDetailHistory(target, range, request);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0]).toEqual(['192.168.0.22:8086', 'GetHistoryAlarmsKey', expect.objectContaining({ DevID: '7', pageNo: 1, pageSize: 1000 })]);
    expect(result.stats.count).toBe(2);
    expect(result.limited).toBe(false);
    await expect(history.loadDetailHistory(target, range, async () => ({ code: 300 }))).rejects.toThrow('dataDetails.history.loadFailed');
});

test('uses the daily custom endpoint and filters records even when the backend ignores criteria', async () => {
    const request = jest.fn(async () => ({ code: 100, data: [
        { ParamId: '9', Day: start, Result: 0 }, { ParamId: '8', Day: start, Result: 77 }, { ParamId: '9', Day: start - 86400000, Result: 55 },
    ] }));
    const result = await history.loadDetailHistory({ kind: 'custom', paramId: '9', name: 'Total' }, range, request);
    expect(request.mock.calls[0][1]).toBe('GetParamDayListKey');
    expect(result.stats.count).toBe(1);
    expect(result.stats.latest).toBe(0);
});

test('caps paging and stops fetching additional pages after the view is cancelled', async () => {
    const request = jest.fn(async () => ({ code: 100, data: { info: [record(1, 1)], page: { p_n: 100 } } }));
    const result = await history.loadDetailHistory(target, range, request);
    expect(request).toHaveBeenCalledTimes(10);
    expect(result.limited).toBe(true);
    let active = true;
    const cancel = jest.fn(async () => { active = false; return { code: 100, data: { info: [record(1, 1)], page: { p_n: 3 } } }; });
    await expect(history.loadDetailHistory(target, range, cancel, () => active)).rejects.toThrow('dataDetails.history.cancelled');
    expect(cancel).toHaveBeenCalledTimes(1);
});

test('attaches the correct history identity to device and missing selected custom rows', async () => {
    const request = async (host, route) => ({ code: 100, data: route === 'GetDeviceListKey' ? [{ id: '7', DeviceName: 'UPS', DeviceLastDataArr: [{ cmdType: 'A', data: { Current: '0(A)' } }] }] : [] });
    const device = await loadDetailRows('devices', { id: '7', sourceHost: '192.168.0.22' }, request);
    expect(device.rows[0].history).toMatchObject({ ...target, sourceHost: '192.168.0.22:8086' });
    const custom = await loadDetailRows('parameters', { parameters: [{ kind: 'custom', paramId: '9', name: 'Total' }] }, request);
    expect(custom.rows[0].history).toMatchObject({ kind: 'custom', paramId: '9', name: 'Total' });
});

test('accepts the legacy SNMP command code but refuses to merge unknown command identities', () => {
    const snmp = history.normalizeHistoryRecords([record(1, 5, { CommType: '0' })], { ...target, cmdtype: '3' }, range);
    expect(snmp.stats.latest).toBe(5);
    const mixed = history.normalizeHistoryRecords([record(1, 5), record(2, 99, { CommType: 'B' })], { ...target, cmdtype: '' }, range);
    expect(mixed.ambiguous).toBe(true);
    expect(mixed.stats.count).toBe(0);
});

test('rejects invalid ranges before loading and propagates failures from later pages', async () => {
    const request = jest.fn();
    await expect(history.loadDetailHistory(target, { start: 0, end: 1 }, request)).rejects.toThrow('dataDetails.history.invalidRange');
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce({ code: 100, data: { info: [record(1, 5)], page: { p_n: 2 } } }).mockRejectedValueOnce(new Error('Network error'));
    await expect(history.loadDetailHistory(target, range, request)).rejects.toThrow('Network error');
});
