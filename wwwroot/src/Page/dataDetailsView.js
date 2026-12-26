import { getLocale } from '../i18n';
import { parseHistoryNumber } from './dataDetailsHistory';
import { detailFavoriteKey } from './dataDetailsFavorites';
import { isDetailRowStale } from './dataDetails';

export const DETAIL_VIEW_KEY = 'vibuilder_data_details_view_v1';
export const DETAIL_COLUMNS = [
    { key: 'name', label: 'dataName' }, { key: 'deviceName', label: 'deviceName' },
    { key: 'value', label: 'value' }, { key: 'unit', label: 'unit' },
    { key: 'status', label: 'status' }, { key: 'updatedAt', label: 'dataUpdatedAt' },
];
export const DETAIL_VIEW_SIZES = {
    compact: { width: 760, historyWidth: 760, tableHeight: 320, chartHeight: 240 },
    standard: { width: 1120, historyWidth: 960, tableHeight: 480, chartHeight: 340 },
    large: { width: 1420, historyWidth: 1200, tableHeight: 600, chartHeight: 440 },
};
export const DETAIL_FONT_SIZES = [12, 14, 16, 18, 20, 24];
export const DETAIL_LAYOUTS = ['cards', 'table'];
export const DEFAULT_DETAIL_VIEW = Object.freeze({
    columns: Object.freeze(DETAIL_COLUMNS.map(column => column.key)), decimals: 'auto', fontSize: 14, size: 'standard',
    layout: 'cards',
    favoritesFirst: false, alarmFirst: true, sortBy: 'none', direction: 'asc',
});
export const normalizeDetailView = input => {
    const value = input && typeof input === 'object' ? input : {};
    const columns = Array.isArray(value.columns) ? value.columns : DEFAULT_DETAIL_VIEW.columns;
    const decimals = (typeof value.decimals === 'number' || (typeof value.decimals === 'string' && /^[0-6]$/.test(value.decimals))) ? Number(value.decimals) : NaN;
    const fontSize = (typeof value.fontSize === 'number' || (typeof value.fontSize === 'string' && /^\d{2}$/.test(value.fontSize))) ? Number(value.fontSize) : NaN;
    return {
        columns: DETAIL_COLUMNS.filter(column => column.key === 'name' || columns.includes(column.key)).map(column => column.key),
        decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 6 ? decimals : 'auto',
        fontSize: DETAIL_FONT_SIZES.includes(fontSize) ? fontSize : 14,
        size: Object.prototype.hasOwnProperty.call(DETAIL_VIEW_SIZES, value.size) ? value.size : 'standard',
        layout: DETAIL_LAYOUTS.includes(value.layout) ? value.layout : 'cards',
        favoritesFirst: value.favoritesFirst === true,
        alarmFirst: value.alarmFirst !== false,
        sortBy: ['name', 'value', 'status'].includes(value.sortBy) ? value.sortBy : 'none',
        direction: value.direction === 'desc' ? 'desc' : 'asc',
    };
};
export const readDetailView = storage => {
    try {
        const raw = (storage || window.localStorage).getItem(DETAIL_VIEW_KEY);
        const value = raw ? JSON.parse(raw) : {};
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid preferences');
        return { value: normalizeDetailView(value), failed: false };
    } catch (error) { return { value: normalizeDetailView(), failed: true }; }
};
export const writeDetailView = (value, storage) => {
    try {
        (storage || window.localStorage).setItem(DETAIL_VIEW_KEY, JSON.stringify(normalizeDetailView(value)));
        return true;
    } catch (error) { return false; }
};
export const formatDetailValue = (value, decimals = 'auto') => {
    const precision = normalizeDetailView({ decimals }).decimals;
    if (precision === 'auto' || value == null) return value;
    const parsed = parseHistoryNumber(value);
    return parsed == null ? value : parsed.value.toFixed(precision);
};
export const sortDetailRows = (rows, input, favorites = new Set(), options = {}) => {
    const view = normalizeDetailView(input);
    const collator = new Intl.Collator(getLocale(), { numeric: true, sensitivity: 'base' });
    const direction = view.direction === 'desc' ? -1 : 1;
    const statusRanks = { alarm: 0, noData: 1, stale: 2, unknown: 3, normal: 4 };
    const prepared = rows.map((row, index) => {
        const parsed = parseHistoryNumber(row.value);
        const status = !['alarm', 'noData'].includes(row.status) && isDetailRowStale(row, options.now, options.staleAfterMs) ? 'stale' : row.status;
        return { row, index, number: parsed ? parsed.value : null, favorite: favorites.has(detailFavoriteKey(row.history)),
            status: statusRanks[status] == null ? 3 : statusRanks[status] };
    });
    prepared.sort((left, right) => {
        if (view.favoritesFirst && left.favorite !== right.favorite) return Number(right.favorite) - Number(left.favorite);
        if (options.alarmFirst && (left.row.status === 'alarm') !== (right.row.status === 'alarm')) return Number(right.row.status === 'alarm') - Number(left.row.status === 'alarm');
        let comparison = 0;
        if (view.sortBy === 'value') {
            if ((left.number == null) !== (right.number == null)) return left.number == null ? 1 : -1;
            if (left.number != null && right.number != null) comparison = left.number < right.number ? -1 : left.number > right.number ? 1 : 0;
        } else if (view.sortBy === 'name') comparison = collator.compare(String(left.row.name), String(right.row.name));
        else if (view.sortBy === 'status') comparison = left.status - right.status;
        return comparison * direction || left.index - right.index;
    });
    return prepared.map(item => item.row);
};
