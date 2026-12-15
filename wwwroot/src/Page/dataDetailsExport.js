import { t } from '../i18n';
import { isDetailRowStale } from './dataDetails';
import { formatHistoryRequestTime, parseHistoryNumber } from './dataDetailsHistory';
import { detailSourceHost } from './dataDetailsFavorites';
import { DETAIL_COLUMNS, formatDetailValue, normalizeDetailView } from './dataDetailsView';

const NUMERIC_CSV_CELL = Symbol('numeric CSV cell');

const csvCell = value => {
    const numeric = typeof value === 'number' || Boolean(value && typeof value === 'object' && typeof value[NUMERIC_CSV_CELL] === 'string');
    let text = value == null ? '' : numeric && typeof value === 'object' ? value[NUMERIC_CSV_CELL] : String(value);
    // Only numeric values are exempt: names and other text must never execute as formulas.
    if (!numeric && (/^[\s\uFEFF]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text))) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};
export const createCsv = (headers, rows) => '\ufeff' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
const numericValue = value => typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) && Number.isFinite(Number(value)) ? Number(value) : value;
const formattedCsvValue = (value, decimals) => {
    if (decimals === 'auto' || decimals == null) return numericValue(value);
    if (!parseHistoryNumber(value)) return value;
    // Only trusted, strictly parsed numbers can bypass text formula escaping.
    return { [NUMERIC_CSV_CELL]: String(formatDetailValue(value, decimals)) };
};
const source = target => {
    try { return detailSourceHost(target); } catch (error) { return ''; }
};
const headers = history => [
    t('dataDetails.dataName'), t('dataDetails.deviceName'), t(history ? 'dataDetails.export.historyValue' : 'dataDetails.value'),
    t('dataDetails.unit'), t('dataDetails.dataUpdatedAt'), ...(history ? [] : [t('dataDetails.status')]),
    t('dataDetails.export.source'), t('dataDetails.export.deviceId'), t('dataDetails.export.parameterId'), t('dataDetails.export.command'),
    t('dataDetails.export.exportedAt'),
];
const identityCells = target => [source(target), target.deviceId || '', target.paramId || '', target.cmdtype || ''];
export const createDetailsCsv = (rows, options = {}) => {
    const exportedAt = formatHistoryRequestTime(options.exportedAt == null ? Date.now() : options.exportedAt);
    const view = normalizeDetailView(options.view || {});
    const columns = options.view
        ? ['name', 'deviceName', ...DETAIL_COLUMNS.filter(column => !['name', 'deviceName'].includes(column.key) && view.columns.includes(column.key)).map(column => column.key)]
        : ['name', 'deviceName', 'value', 'unit', 'updatedAt', 'status'];
    const columnHeaders = columns.map(key => t('dataDetails.' + DETAIL_COLUMNS.find(column => column.key === key).label));
    const metadataHeaders = headers(false).slice(-5);
    return createCsv([...columnHeaders, ...metadataHeaders], rows.map(row => {
        const status = [t('dataDetails.statusLabels.' + row.status)];
        if (isDetailRowStale(row, options.now, options.staleAfterMs)) status.push(t('dataDetails.statusLabels.stale'));
        const cells = { name: row.name, deviceName: row.deviceName || t('dataDetails.customParameter'), value: formattedCsvValue(row.value, view.decimals),
            unit: row.unit || '', updatedAt: row.updatedAt ? formatHistoryRequestTime(row.updatedAt) : '', status: status.join(' / ') };
        return [...columns.map(key => cells[key]), ...identityCells(row.history || {}), exportedAt];
    }));
};
export const createHistoryCsv = (target, data, options = {}) => {
    const exportedAt = formatHistoryRequestTime(options.exportedAt == null ? Date.now() : options.exportedAt);
    return createCsv(headers(true), data.samples.map(sample => [
        target.name, target.deviceName || t('dataDetails.customParameter'), formattedCsvValue(sample.value, options.decimals), data.unit || '', formatHistoryRequestTime(sample.time), ...identityCells(target), exportedAt,
    ]));
};
export const exportFilename = (prefix, name, date = new Date()) => {
    const clean = String(name || 'data').replace(/[\\/:*?"<>|]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80) || 'data';
    return `${prefix}-${clean}-${formatHistoryRequestTime(date.getTime()).replace(/[- :]/g, '')}.csv`;
};
export const downloadCsv = (filename, csv) => {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    try {
        anchor.href = url; anchor.download = filename; anchor.hidden = true;
        document.body.appendChild(anchor); anchor.click();
    } finally {
        anchor.remove();
        // Defer revocation until the browser has begun reading the Blob.
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
};
