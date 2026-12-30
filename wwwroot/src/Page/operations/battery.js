import { integer, text, numeric, compact, pointId, pointKey, nearestSample, sampleCadence } from './values';
import { sameSource } from './correlation';

const metrics = { voltage: 'primary', resistance: 'secondary' };
export const batteryUnits = { voltage: 'V', resistance: 'm\u03a9' };
export const modes = ['floating', 'charging', 'discharging'];
export function batteryConfig(src = {}) {
    return {
        enabled: src.enabled === true,
        metric: src.metric === 'voltage' ? 'voltage' : 'resistance',
        mode: modes.includes(src.mode) ? src.mode : '',
        modeBinding: src.modeBinding || null,
        modeCode: text(src.modeCode),
        minCells: integer(src.minCells, 3, 2, 64),
        ttl: integer(src.ttl, 120, 1, 604800),
        skew: integer(src.skew, 15, 0, 3600)
    };
}

export const metricPoint = (item, metric) => item[metrics[metric] + 'DataKey'];
export function batteryAlarmRows(response, context) {
    if (context.alarmUnavailable || (context.connection && context.connection.alarmFailed) ||
        !response || !Array.isArray(response.data)) return null;
    return response.data.filter(row => row && text(row.AlarmStatus) !== '0' &&
        sameSource(row.__sourceHost == null ? row.sourceHost || context.sourceHost : row.__sourceHost, context.sourceHost));
}

export function batterySampleSet(config, read, alarms = null, host = '') {
    const opts = batteryConfig(config.comparison);
    return {
        mode: opts.modeBinding ? read(opts.modeBinding, opts.ttl) : null,
        voltage: config.items.map(item => read(item.primaryDataKey, opts.ttl)),
        resistance: config.items.map(item => read(item.secondaryDataKey, opts.ttl)),
        alarmKnown: config.items.map(item => {
            if (!alarms) return false;
            const bindings = [item.statusDataKey, item.primaryDataKey, item.secondaryDataKey,
                ...(item.extraMetrics || []).map(m => m && m.dataKey)].filter(Boolean);
            if (!bindings.length || !bindings.every(b => sameSource(b.sourceHost, host))) return false;
            if (item.activeAlarm) return true;
            const status = item.statusDataKey && read(item.statusDataKey, opts.ttl);
            return !!(status && !status.reason && status.raw != null);
        })
    };
}

function scaled(value, unit, metric) {
    const key = text(unit).replace(/[\u2126\u03a9]|ohms?$/gi, 'ohm');
    const units = metric === 'voltage' ? { V: 1, mV: .001 } :
        { mohm: 1, ohm: 1000, '\u03bcohm': .001, '\u00b5ohm': .001, uohm: .001 };
    const val = numeric(value);
    if (val == null || val < 0) return { reason: 'invalid' };
    const factor = units[key];
    if (typeof factor !== 'number') return { reason: 'unitMismatch' };
    const result = val * factor;
    return Number.isFinite(result) ? { value: result } : { reason: 'invalid' };
}
export function median(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const m = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

export function comparisonPlan(config, metric) {
    const opts = batteryConfig(config.comparison);
    const bindings = config.items.map(item => metricPoint(item, metric));
    const counts = new Map();
    bindings.filter(pointId).forEach(b => counts.set(pointKey(b), (counts.get(pointKey(b)) || 0) + 1));
    const hosts = new Set(bindings.concat(opts.modeBinding).filter(pointId).map(b => text(b.sourceHost).toLowerCase()));
    return {
        metric, opts, bindings, mixed: hosts.size > 1,
        items: bindings.map((binding, i) => ({
            index: i, unit: config.items[i][metrics[metric] + 'Unit'],
            reason: !pointId(binding) || !binding.name ? 'noBinding' : counts.get(pointKey(binding)) > 1 ? 'duplicate' : ''
        }))
    };
}

export function compare(plan, samples, mode) {
    const { opts, metric } = plan;
    const rows = plan.items.map(({ index, unit, reason }) => {
        const sample = samples[index];
        if (reason || !sample || sample.reason) return { index, reason: reason || (sample && sample.reason) || 'missing' };
        if (!Number.isFinite(sample.time)) return { index, reason: 'noTime' };
        return { index, time: sample.time, ...scaled(sample.raw, sample.unit || unit, metric) };
    });
    const available = rows.filter(row => !row.reason);
    const latest = available.reduce((max, row) => Math.max(max, row.time), 0);
    const tolerance = opts.skew * 1000;
    available.forEach(row => { if (latest - row.time > tolerance) row.reason = 'offBatch'; });
    const comparable = available.filter(row => !row.reason);
    const base = median(comparable.map(row => row.value));
    let problem = '';
    if (plan.mixed) problem = 'multiHost';
    else if (!opts.mode || (opts.modeBinding && (!opts.modeCode || !mode || mode.reason || !Number.isFinite(mode.time) ||
        Math.abs(latest - mode.time) > tolerance || text(mode.raw) !== opts.modeCode))) problem = 'modeMismatch';
    else if (comparable.length < opts.minCells) problem = 'insufficient';
    else if (metric === 'resistance' && base === 0) problem = 'zeroMedian';
    const rank = problem ? [] : comparable.map(row => {
        row.delta = metric === 'voltage' ? row.value - base : (row.value - base) * 100 / base;
        return row;
    }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.index - b.index);
    return { problem, base: problem ? null : base, rows, rank, count: comparable.length };
}

export function deltaText(row, metric) {
    if (!row || !Number.isFinite(row.delta)) return '--';
    const number = compact(row.delta, metric === 'voltage' ? 3 : 1);
    return (Number(number) > 0 ? '+' : '') + number + (metric === 'voltage' ? ' V' : '%');
}

export function historicalComparison(plan, series, selectedIndex) {
    const samples = series[selectedIndex] || [];
    const selected = [], group = [];
    const { isGap } = sampleCadence(samples);
    samples.forEach(({ time }, i) => {
        const batch = series.map(track => nearestSample(track, time, plan.opts.skew * 1000));
        const result = compare(plan, batch, batch[plan.items.length]);
        const row = result.rows[selectedIndex];
        const usable = !result.problem && !row.reason;
        const gap = isGap(i);
        selected.push({ time, gap, value: usable ? row.value : null });
        group.push({ time, gap, value: usable ? result.base : null });
    });
    return { selected, group };
}
