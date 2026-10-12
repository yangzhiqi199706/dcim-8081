import { normalizeDataSourceHost } from '../Assets/dataSource';
import { parseDetailTimestamp } from './dataDetails';

const DAY = 86400000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 10;
const text = value => value == null ? '' : String(value);

export const parseHistoryNumber = raw => {
    if (typeof raw !== 'number' && typeof raw !== 'string') return null;
    const match = text(raw).trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(?:[(\uff08]([^()\uff08\uff09]*)[)\uff09])?$/i);
    if (!match || !Number.isFinite(Number(match[1]))) return null;
    return { value: Number(match[1]), unit: (match[2] || '').trim() };
};

export const createHistoryRange = (preset, now = Date.now()) => ({
    start: now - ({ '1h': 3600000, '24h': DAY, '7d': 7 * DAY }[preset] || DAY), end: now,
});

export const validateHistoryRange = (range, now = Date.now()) => {
    if (!range || !Number.isFinite(range.start) || !Number.isFinite(range.end) || range.start <= 0 || range.start >= range.end) return 'dataDetails.history.invalidRange';
    if (range.end - range.start > 31 * DAY) return 'dataDetails.history.rangeTooLong';
    if (range.end > now) return 'dataDetails.history.futureRange';
    return '';
};

export const formatHistoryRequestTime = timestamp => {
    const date = new Date(timestamp);
    const pad = value => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

const parseValues = raw => {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    if (typeof raw !== 'string') return {};
    try { return JSON.parse(raw); } catch (error) {
        try { return JSON.parse(raw.replace(/'/g, '"')); } catch (legacyError) { return {}; }
    }
};

export const normalizeHistoryRecords = (records, target, range) => {
    const points = new Map();
    const commandTypes = new Set();
    let skipped = 0;
    let unit = target.unit || '';
    records.forEach(record => {
        if (!record || typeof record !== 'object') return;
        const custom = target.kind === 'custom';
        if (custom ? text(record.ParamId) !== text(target.paramId) : text(record.DevID) !== text(target.deviceId)) return;
        const commandType = text(record.CommType !== undefined ? record.CommType : record.CommandType);
        if (!custom && target.cmdtype && commandType !== text(target.cmdtype) && !(target.cmdtype === '3' && commandType === '0')) return;
        const time = parseDetailTimestamp(custom ? record.Day : record.create_time || record.CollectTime || record.ReceiveTime);
        if (time === null || time < range.start || time > range.end) return;
        const values = custom ? { value: record.Result } : parseValues(record.Data !== undefined ? record.Data : record.LastReceiveData);
        if (!values || typeof values !== 'object' || Array.isArray(values)) return;
        const name = custom ? 'value' : target.name;
        if (!Object.prototype.hasOwnProperty.call(values, name)) return;
        if (!custom) commandTypes.add(commandType === '0' ? '3' : commandType);
        const raw = values[name];
        const numeric = parseHistoryNumber(raw);
        const missing = raw == null || raw === '' || raw === '--';
        if (!numeric && !missing) { skipped += 1; return; }
        if (numeric && !unit) unit = numeric.unit;
        const previous = points.get(time);
        if (!previous || Number(record.id) > previous.id) points.set(time, { time, value: numeric ? numeric.value : null, id: Number(record.id) || 0 });
    });
    const ambiguous = target.kind !== 'custom' && !target.cmdtype && commandTypes.size > 1;
    const samples = ambiguous ? [] : Array.from(points.values()).sort((left, right) => left.time - right.time).map(({ time, value }) => ({ time, value }));
    const numericSamples = samples.filter(sample => sample.value !== null);
    const count = numericSamples.length;
    const stats = count ? numericSamples.reduce((result, sample, index) => ({
        min: Math.min(result.min, sample.value), max: Math.max(result.max, sample.value), mean: result.mean * (index / (index + 1)) + sample.value / (index + 1),
    }), { min: Infinity, max: -Infinity, mean: 0 }) : null;
    return { samples, unit, skipped, ambiguous, stats: {
        count, min: stats ? stats.min : null, max: stats ? stats.max : null, mean: stats ? stats.mean : null,
        latest: count ? numericSamples[count - 1].value : null,
    } };
};

export const loadDetailHistory = async (target, range, request, isActive = () => true) => {
    const error = validateHistoryRange(range);
    if (error) throw new Error(error);
    const custom = target && target.kind === 'custom';
    if (!target || (custom ? !target.paramId : !target.deviceId) || !target.name) throw new Error('dataDetails.history.loadFailed');
    const host = normalizeDataSourceHost(target.sourceHost);
    const records = [];
    let limited = false;
    for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo += 1) {
        if (!isActive()) throw new Error('dataDetails.history.cancelled');
        const response = await request(host, custom ? 'GetParamDayListKey' : 'GetHistoryAlarmsKey', {
            startDateTime: formatHistoryRequestTime(range.start), endDateTime: formatHistoryRequestTime(range.end),
            ...(custom ? { ParamIds: text(target.paramId) } : { DevID: text(target.deviceId), keyword: text(target.cmdtype), search: target.name }),
            pageNo, pageSize: PAGE_SIZE,
        });
        if (!isActive()) throw new Error('dataDetails.history.cancelled');
        const data = response && response.data;
        const pageRows = Array.isArray(data) ? data : data && data.info;
        if (!response || response.code !== 100 || !Array.isArray(pageRows)) throw new Error('dataDetails.history.loadFailed');
        const remaining = PAGE_SIZE * MAX_PAGES - records.length;
        records.push(...pageRows.slice(0, remaining));
        const pages = !Array.isArray(data) && data.page && Number(data.page.p_n);
        const more = Number.isFinite(pages) ? pages > pageNo : !Array.isArray(data) && pageRows.length >= PAGE_SIZE;
        limited = pageRows.length > remaining || (more && (pageNo === MAX_PAGES || records.length >= PAGE_SIZE * MAX_PAGES));
        if (!more || limited) break;
    }
    return { ...normalizeHistoryRecords(records, target, range), limited };
};
