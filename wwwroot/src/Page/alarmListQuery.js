import { normalizeAlarmDetails, filterAlarmDetails } from './alarmDetails';

export const normalizeAlarmListTools = value => ({
    quickFilter: Boolean(value && (value.quickFilter === true || value.quickFilter === '2')),
    severeFirst: Boolean(value && (value.severeFirst === true || value.severeFirst === '2')),
    ...(value && (value.compactCard === true || value.compactCard === '2') ? { compactCard: true } : {}),
    ...(value && (value.showCountBadge === true || value.showCountBadge === '2') ? { showCountBadge: true } : {}),
    ...(value && typeof value.emptyNormalText === 'string' && value.emptyNormalText ? { emptyNormalText: value.emptyNormalText } : {}),
    ...(value && /^#[0-9a-f]{6}$/i.test(value.backgroundColor) ? { backgroundColor: value.backgroundColor } : {}),
});

export const alarmListToolsStyle = value => {
    const backgroundColor = normalizeAlarmListTools(value).backgroundColor || '#102535';
    const channels = [1, 3, 5].map(offset => parseInt(backgroundColor.slice(offset, offset + 2), 16) / 255)
        .map(channel => channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
    const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    return { backgroundColor, color: luminance > 0.179 ? '#000000' : '#ffffff' };
};

export const prioritizeSevereAlarms = (rows, enabled) => {
    if (!enabled) return rows;
    const rank = row => row.level === '5' ? 2 : row.level === '4' ? 1 : 0;
    return rows.map((row, index) => ({ row, index })).sort((a, b) => rank(b.row) - rank(a.row) || a.index - b.index).map(item => item.row);
};

export const selectAlarmListRows = (rows, catalog, filters) => {
    const original = (Array.isArray(rows) ? rows : []).filter(Boolean);
    const normalized = normalizeAlarmDetails(original, catalog).map((row, index) => ({ ...row, original: original[index] }));
    return prioritizeSevereAlarms(filterAlarmDetails(normalized, filters), filters.severeFirst).map(row => row.original);
};
