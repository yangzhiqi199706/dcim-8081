import { text, numeric, list } from './values';

export function energyConfig(raw = {}) {
    return {
        title: text(raw.title), ids: Array.from(new Set(list(raw.ids).map(text).filter(v => /^[1-9]\d*$/.test(v)))).slice(0, 20),
        period: ['last7', 'last30'].includes(raw.period) ? raw.period : 'yesterday',
        baseline: raw.baseline === 'yearAgo' ? 'yearAgo' : 'previous',
        threshold: Math.max(0, numeric(raw.threshold) == null ? 10 : Number(raw.threshold))
    };
}
export const energyDates = (today, period) => {
    const days = { yesterday: 1, last7: 7, last30: 30 }[period];
    if (!days || !/^20\d\d-\d\d-\d\d$/.test(today)) throw new Error('invalid date');
    const midnight = Date.parse(today + 'T00:00:00Z');
    const day = n => new Date(midnight - 86400000 * n).toISOString().slice(0, 10);
    if (day(0) !== today) throw new Error('invalid date');
    return { start: day(days), end: day(1), base: day(2 * days), days };
};
const reading = (values, day) => {
    const value = day && values ? numeric(values[day]) : null;
    return Number.isFinite(value) && value >= 0 ? value : null;
};
const total = samples => samples.length && samples.every(Number.isFinite) ? samples.reduce((a, b) => a + b, 0) : null;

export function rankEnergy(payload, config, days) {
    const index = config.baseline === 'yearAgo' ? 2 : 1;
    const dates = payload && payload.dates;
    if (!Array.isArray(dates) || !Array.isArray(dates[0]) || !Array.isArray(dates[index]) || !Array.isArray(payload.objects)) throw new Error('format');
    const current = dates[0], base = dates[index];
    const comparable = [current, base].every(d => d.length === days && new Set(d).size === days &&
        d.every(v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) &&
            new Date(v).toISOString().slice(0, 10) === v)) &&
        current.every((v,i) => (!i || Date.parse(v) - Date.parse(current[i - 1]) === 86400000) &&
            (index === 1 ? Date.parse(v) - Date.parse(base[i]) === days * 86400000 :
                base[i] === (Number(v.slice(0, 4)) - 1) + v.slice(4)));
    const entries = new Map();
    payload.objects.filter(Boolean).forEach(m => {
        const id = text(m.id);
        entries.set(id, entries.has(id) ? null : m);
    });
    const rows = config.ids.map(id => {
        const item = entries.get(id);
        if (!item) return { id, name: '#' + id, reason: 'absent', coverage: 0, days: [] };
        const a = current.map(d => reading(item.values, d));
        const b = base.map(d => reading(item.values, d));
        const changed = (item.blocked && item.blocked[index]) ||
            (item.blockedPairs && Object.values(item.blockedPairs[index] || {}).some(Boolean)) || current.concat(base).some(d =>
            item.excluded && Object.prototype.hasOwnProperty.call(item.excluded, d));
        const reason = !comparable ? 'noMatchPeriod' : changed ? 'meterChanged' :
            total(a) == null || total(b) == null ? 'missingDays' : '';
        const sum = total(a), baseline = total(b);
        const delta = reason ? null : Number((sum - baseline).toFixed(6));
        return {
            id, name: item.name || '#' + id, room: item.room, reason, sum, baseline, delta,
            rate: !reason && baseline > 0 ? delta * 100 / baseline : null,
            alert: delta > 0 && delta >= config.threshold,
            coverage: Math.min(100, a.concat(b).filter(Number.isFinite).length * 100 / (days * 2)),
            days: current.map((date, i) => ({ date, base: base[i], a: a[i], b: b[i] }))
        };
    });
    return rows.sort((a, b) => Number(!!a.reason) - Number(!!b.reason) || (b.delta || 0) - (a.delta || 0));
}

export async function energyCatalog(send) {
    const res = await send({ action: 'catalog' });
    if (!res || res.code !== 100 || !res.data || !Array.isArray(res.data.objects)) throw new Error('catalog');
    return res.data;
}
export async function loadEnergy(config, send, active) {
    const catalog = await energyCatalog(send);
    const filter = new Set(catalog.objects.map(o => text(o.id)));
    const ids = config.ids.filter(id => filter.has(id));
    if (!ids.length || !active()) throw new Error('denied');
    const window = energyDates(catalog.today, config.period);
    const { start, end, base, days } = window;
    const res = await send({ start, end, base, ids: ids.join(',') });
    if (!res || res.code !== 100 || !res.data) throw new Error('energy');
    const rows = rankEnergy(res.data, config, days);
    const dates = res.data.dates;
    if (dates[0][0] !== start || dates[0][days - 1] !== end) throw new Error('period');
    return { rows, dates };
}
