import { normalizeDataSourceHost } from '../../Assets/dataSource';
import { normalizeAlarmDetails } from '../alarmDetails';
import { numeric, list, integer, text, pointId, labelPoint, sampleCadence, stamp } from './values';
import { readPages, readPointHistory, timeQuery } from './history';
import { eventTime, sameSource } from './correlation';

export function timelineConfig(raw = {}) {
    return {
        title: text(raw.title), minutes: integer(raw.minutes, 5, 1, 720),
        sourceHost: text(raw.sourceHost), devices: text(raw.devices),
        tracks: list(raw.tracks).slice(0, 6).map(track => ({
            label: text(track.label), kind: track.kind === 'switchState' ? 'switchState' : 'analog',
            unit: text(track.unit), binding: track.binding || null,
            onCode: text(track.onCode), offCode: text(track.offCode)
        }))
    };
}
export function timelineScope(config) {
    const tracks = config.tracks.filter(t => t.binding);
    const bindings = tracks.map(t => t.binding);
    const ids = [...new Set(config.devices.split(/[,\s\uff0c]+/).filter(Boolean).concat(bindings.map(pointId)))];
    if (!ids.length) return { issue: 'timelineEmpty' };
    if (tracks.some(t => t.kind === 'switchState' && (t.onCode || t.offCode) &&
        (!t.onCode || !t.offCode || t.onCode === t.offCode))) return { issue: 'badCodes' };
    if (ids.length > 20 || ids.some(id => !/^[1-9]\d*$/.test(id)) || bindings.some(b => !text(b.name))) return { issue: 'invalidScope' };
    try {
        const host = normalizeDataSourceHost(bindings.length ? bindings[0].sourceHost : config.sourceHost);
        if (bindings.some(b => normalizeDataSourceHost(b.sourceHost) !== host) ||
            (config.devices && normalizeDataSourceHost(config.sourceHost) !== host)) return { issue: 'multiHost' };
        return { tracks, ids, host, bindings };
    } catch (e) { return { issue: 'invalidScope' }; }
}

export function timelineRange(center, minutes, now) {
    const span = minutes * 60000;
    if (!Number.isFinite(center) || center > now || center <= span) return null;
    return { start: center - span, end: Math.min(center + span, now) };
}

export function alarmEvents(records, scope, range) {
    const result = [], seen = new Set();
    const raw = list(records), rows = normalizeAlarmDetails(raw);
    rows.forEach((row, i) => {
        const item = raw[i];
        if (!scope.ids.includes(row.deviceId) ||
            !sameSource(item.__sourceHost == null ? item.sourceHost || scope.host : item.__sourceHost, scope.host)) return;
        const start = eventTime(item);
        if (!start || start < range.start || start > range.end) return;
        const push = (kind, time) => {
            if (!time || time < start || time > range.end) return;
            const key = JSON.stringify([row.key, row.deviceId, kind, time]);
            if (seen.has(key)) return;
            seen.add(key);
            result.push({ kind, time, name: row.deviceName, detail: row.name, level: row.levelName });
        };
        push('received', start);
        push('confirmed', stamp(item.ConfirmTime || item.confirm_time));
        push('recovered', stamp(item.RecoveryTime || item.RecoverTime || item.RestoreTime || item.recover_time));
    });
    return result;
}

export function pointTrack(config, readings) {
    const name = config.label || labelPoint(config.binding), changes = [];
    const units = new Set(readings.map(s => s.unit).filter(Boolean));
    const mixed = units.size > 1 || (config.unit && units.size && !units.has(config.unit));
    const step = config.kind === 'switchState';
    const { interval, isGap } = sampleCadence(readings);
    const samples = readings.map(({ time, raw }, i) => {
        const parsed = step && config.onCode && config.offCode
            ? (raw === config.onCode ? 1 : raw === config.offCode ? 0 : null) : numeric(raw);
        const gap = isGap(i);
        return { time, value: mixed ? null : parsed, raw, gap };
    });
    if (step && !mixed) samples.forEach((sample, i) => {
        const prev = samples[i - 1];
        if (prev && !sample.gap && prev.value != null && sample.value != null && prev.value !== sample.value) {
            changes.push({ time: sample.time, name, kind: 'transition', detail: prev.raw + ' → ' + sample.raw });
        }
    });
    return { name, samples, unit: config.unit || Array.from(units)[0] || '', changes, step, mixed: !!mixed,
        interval, gaps: samples.some(s => s.gap) };
}

export async function loadTimeline(scope, range, request, active) {
    const alarm = type => readPages(request, scope.host, 'GetAlarmListKey', {
        type, DevId: scope.ids.join(','), ...timeQuery(range)
    }, active, 4).catch(() => ({ error: true, rows: [] }));
    const [current, closed, history] = await Promise.all([alarm('1'), alarm('0'),
        scope.bindings.length ? readPointHistory(scope.bindings, range, request, active)
            .catch(() => ({ error: true, series: [] })) : Promise.resolve({ series: [] })]);
    if (!active() || (closed.error && current.error && (history.error || !scope.bindings.length))) throw new Error('error');
    const tracks = scope.tracks.map((track, i) => pointTrack(track, history.series[i] || []));
    const events = alarmEvents(current.rows.concat(closed.rows), scope, range);
    tracks.forEach(t => events.push(...t.changes));
    events.sort((a,b) => a.time - b.time);
    return { tracks, events, range, alarmsFailed: current.error || closed.error, pointFailed: history.error,
        partial: history.partial || current.partial || closed.partial };
}
