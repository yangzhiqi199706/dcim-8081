import { normalizeDataSourceHost } from '../../Assets/dataSource';
import { formatHistoryRequestTime } from '../dataDetailsHistory';
import { list, pointId, rawSample, stamp, text } from './values';

// Read one source per request. Group all points of a device into a single history fetch.
export async function readPages(request, host, route, params, active, maxPages = 10) {
    const pageSize = 500;
    const rows = [];
    for (let pageNo = 1; pageNo <= maxPages; pageNo += 1) {
        if (!active()) throw new Error('cancelled');
        const result = await request(host, route, { ...params, pageNo, pageSize });
        if (!active()) throw new Error('cancelled');
        const data = result && result.data, info = Array.isArray(data) ? data : data && data.info;
        if (!result || result.code !== 100 || !Array.isArray(info)) throw new Error('error');
        rows.push(...info.slice(0, pageSize));
        const count = data.page && Number(data.page.p_n);
        const more = Number.isFinite(count) ? pageNo < count : !Array.isArray(data) && info.length >= pageSize;
        if (info.length > pageSize || (more && !info.length)) return { rows, partial: true };
        if (!more) return { rows, partial: false };
    }
    return { rows, partial: true };
}

export function timeQuery(range) {
    return { startDateTime: formatHistoryRequestTime(range.start), endDateTime: formatHistoryRequestTime(range.end) };
}
const parse = value => {
    if (value && typeof value === 'object') return value;
    try { return JSON.parse(value); } catch (e) {
        try { return JSON.parse(String(value).replace(/'/g, '"')); } catch (ignored) { return null; }
    }
};

export function collectHistory(records, bindings, range) {
    const slots = bindings.map(binding => ({ binding, commands: new Set(), samples: new Map() }));
    const byDevice = new Map();
    slots.forEach(slot => {
        const id = pointId(slot.binding);
        if (!id) return;
        if (!byDevice.has(id)) byDevice.set(id, []);
        byDevice.get(id).push(slot);
    });
    list(records).forEach(record => {
        const targets = byDevice.get(text(record.DevID || record.DevId));
        if (!targets) return;
        const time = stamp(record.create_time || record.CollectTime || record.ReceiveTime);
        if (!time || time < range.start || time > range.end) return;
        const cmd = text(record.CommType == null ? record.CommandType : record.CommType);
        const values = parse(record.Data == null ? record.LastReceiveData : record.Data);
        if (!values || typeof values !== 'object' || Array.isArray(values)) return;
        targets.forEach(({ binding, samples, commands }) => {
            if (record.__sourceHost != null || record.sourceHost) {
                try {
                    const origin = record.__sourceHost == null ? record.sourceHost : record.__sourceHost;
                    if (normalizeDataSourceHost(origin) !== normalizeDataSourceHost(binding.sourceHost)) return;
                } catch (e) { return; }
            }
            if (!Object.prototype.hasOwnProperty.call(values, binding.name)) return;
            if (text(binding.cmdtype) && text(binding.cmdtype) !== cmd && !(text(binding.cmdtype) === '3' && cmd === '0')) return;
            if (binding.commandId && text(record.CommandId || record.CommandID) !== text(binding.commandId)) return;
            commands.add(cmd === '0' ? '3' : cmd);
            const parsed = rawSample(values[binding.name]);
            const previous = samples.get(time);
            if (previous && (previous.raw !== parsed.raw || previous.unit !== parsed.unit)) {
                samples.set(time, { time, raw: '', reason: 'ambiguous' });
            } else if (!previous) samples.set(time, { ...parsed, time });
        });
    });
    return slots.map(({ samples, commands }) => commands.size > 1 ? [] :
        Array.from(samples.values()).sort((a, b) => a.time - b.time));
}

export async function readPointHistory(bindings, range, request, active) {
    const ids = Array.from(new Set(bindings.map(pointId).filter(Boolean)));
    const hosts = new Set(bindings.filter(pointId).map(b => normalizeDataSourceHost(b.sourceHost)));
    if (!ids.length || hosts.size !== 1 || ids.some(id => !/^[1-9]\d*$/.test(id))) throw new Error('invalid');
    const result = await readPages(request, Array.from(hosts)[0], 'GetHistoryAlarmsKey',
        { ...timeQuery(range), DevID: ids.join(',') }, active);
    return { series: collectHistory(result.rows, bindings, range), partial: result.partial };
}
