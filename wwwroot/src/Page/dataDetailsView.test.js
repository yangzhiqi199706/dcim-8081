import { DEFAULT_DETAIL_VIEW, normalizeDetailView, readDetailView, writeDetailView, sortDetailRows, formatDetailValue } from './dataDetailsView';
import { detailFavoriteKey } from './dataDetailsFavorites';

const row = (id, value, status = 'normal') => ({ id, name: id, value, status, history: { kind: 'device', deviceId: '1', name: id, cmdtype: 'A1' } });
const ids = rows => rows.map(item => item.id);
test('sorts numbers using raw values and puts text/missing values last in both directions without mutating rows', () => {
    const rows = [row('ten', '10'), row('two', '2'), row('zero', '0'), row('negative', '-1.2'), row('text', 'Running'), row('missing', '--'), row('false', false)];
    expect(ids(sortDetailRows(rows, { sortBy: 'value', direction: 'asc' }))).toEqual(['negative', 'zero', 'two', 'ten', 'text', 'missing', 'false']);
    expect(ids(sortDetailRows(rows, { sortBy: 'value', direction: 'desc' }))).toEqual(['ten', 'two', 'zero', 'negative', 'text', 'missing', 'false']);
    expect(ids(rows)).toEqual(['ten', 'two', 'zero', 'negative', 'text', 'missing', 'false']);
    expect(ids(sortDetailRows([row('b', '1.24'), row('a', '1.21')], { sortBy: 'value', direction: 'asc', decimals: 1 }))).toEqual(['a', 'b']);
});
test('combines favorites first, alarms first and stable secondary sorting, or sorts without pins', () => {
    const rows = [row('C10', 10), row('C2', 2), row('Alarm', 5, 'alarm'), row('Favorite', 30)];
    const favorites = new Set([detailFavoriteKey(rows[3].history)]);
    expect(ids(sortDetailRows(rows, { favoritesFirst: true, sortBy: 'value', direction: 'asc' }, favorites, { alarmFirst: true }))).toEqual(['Favorite', 'Alarm', 'C2', 'C10']);
    expect(ids(sortDetailRows(rows, { sortBy: 'name', direction: 'asc' }))).toEqual(['Alarm', 'C2', 'C10', 'Favorite']);
    expect(ids(sortDetailRows([row('a', 1), row('b', 1)], { sortBy: 'value', direction: 'desc' }))).toEqual(['a', 'b']);
    expect(ids(sortDetailRows(rows, { sortBy: 'name', direction: 'desc' }))).toEqual(['Favorite', 'C10', 'C2', 'Alarm']);
});
test('sorts statuses in documented severity order, independently of alarm pinning', () => {
    const rows = [row('normal', 1), row('unknown', 1, 'unknown'), row('alarm', 1, 'alarm'), row('missing', 1, 'noData')];
    expect(ids(sortDetailRows(rows, { sortBy: 'status', direction: 'asc' }))).toEqual(['alarm', 'missing', 'unknown', 'normal']);
    expect(ids(sortDetailRows(rows, { sortBy: 'status', direction: 'desc' }))).toEqual(['normal', 'unknown', 'missing', 'alarm']);
});
test('normalizes persisted settings and reports malformed or denied storage safely', () => {
    const invalid = { columns: [], decimals: 99, fontSize: 999, size: 'huge', layout: 'grid', sortBy: 'script', direction: 'random', favoritesFirst: 'false' };
    const normalized = normalizeDetailView(invalid);
    expect(normalized.columns).toEqual(['name']);
    expect(normalized.decimals).toBe('auto');
    expect(normalized.fontSize).toBe(14);
    expect(normalized.size).toBe('standard');
    expect(normalized.layout).toBe('cards');
    expect(normalized.sortBy).toBe('none');
    expect(normalized.favoritesFirst).toBe(false);
    expect(normalizeDetailView({ layout: 'table' }).layout).toBe('table');
    const storage = { getItem: jest.fn(() => '{bad'), setItem: jest.fn() };
    expect(readDetailView(storage)).toEqual({ value: DEFAULT_DETAIL_VIEW, failed: true });
    storage.getItem.mockReturnValue('{"fontSize":18,"decimals":2,"columns":["value","unit","bad"],"password":"secret"}');
    const read = readDetailView(storage);
    expect(read.value.columns).toEqual(['name', 'value', 'unit']);
    expect(read.value.fontSize).toBe(18);
    expect(writeDetailView(read.value, storage)).toBe(true);
    expect(storage.setItem.mock.calls[0][1]).not.toContain('password');
    storage.setItem.mockImplementation(() => { throw new Error('quota'); });
    expect(writeDetailView(read.value, storage)).toBe(false);
});
test('rejects non-scalar preferences and ranks stale unknown readings above current unknown readings', () => {
    [false, true, '', [], {}].forEach(decimals => expect(normalizeDetailView({ decimals }).decimals).toBe('auto'));
    expect(normalizeDetailView({ fontSize: [20] }).fontSize).toBe(14);
    const rows = [{ ...row('unknown', 1, 'unknown'), updatedAt: null }, { ...row('stale', 1, 'unknown'), updatedAt: 1000 }];
    expect(ids(sortDetailRows(rows, { sortBy: 'status' }, new Set(), { now: 100000, staleAfterMs: 5000 }))).toEqual(['stale', 'unknown']);
});
test('formats only numeric data, preserves automatic precision, text, zero and missing samples', () => {
    expect(formatDetailValue('45.0', 'auto')).toBe('45.0');
    expect(formatDetailValue('1.2345', 2)).toBe('1.23');
    expect(formatDetailValue(0, 2)).toBe('0.00');
    expect(formatDetailValue('-1.2', 3)).toBe('-1.200');
    expect(formatDetailValue('Running', 2)).toBe('Running');
    expect(formatDetailValue('--', 2)).toBe('--');
    expect(formatDetailValue(null, 2)).toBeNull();
});
