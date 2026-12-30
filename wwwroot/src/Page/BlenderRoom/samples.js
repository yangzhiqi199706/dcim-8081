import { bindingsByObject, clean, list } from './model';
import { t } from '../../i18n';

export const types = ['rack', 'ac', 'ups', 'pdu', 'th'];
export const typeLabel = type => t('blenderRoom.' + (types.includes(type) ? type : 'device'));
export const STATUS = ['ok', 'alarm', 'offline', 'unknown', 'free'];
export const COLORS = { ok: '#22d8b0', alarm: '#ff5d61', offline: '#94a5bc', unknown: '#f2ba52', free: '#657992', bound: '#42d7f8' };
export const alarmColor = level => level >= 4 ? COLORS.alarm : level >= 2 ? '#ffab43' : '#51c4ff';
export const objectColor = item => item.status === 'alarm' ? alarmColor(item.alarms[0].level) : COLORS[item.status];
export const available = v => v !== undefined && v !== null && v !== '';
export const primary = item => {
    const pt = item.points[0];
    return pt && available(pt.value) ? pt.value + (pt.unit || '') : t('blenderRoom.' + item.status);
};

function alarmsFor(rows, ids) {
    const byDevice = new Map();
    list(rows).forEach(a => {
        if (!a || (clean(a.AlarmStatus) && clean(a.AlarmStatus) !== '1')) return;
        const id = clean(a.DevId != null ? a.DevId : a.DevID);
        if (!ids.has(id)) return;
        if (!byDevice.has(id)) byDevice.set(id, []);
        byDevice.get(id).push({
            id: clean(a.id), level: Math.min(5, Math.max(1, Number(a.AlarmLevel) || 1)),
            text: clean(a.TextMessage || a.AlarmMessage || a.AlarmName || a.TypeName) || t('blenderRoom.alarm'),
            time: clean(a.AlarmTime || a.StartTime)
        });
    });
    byDevice.forEach(rows => rows.sort((a, b) => b.level - a.level || b.time.localeCompare(a.time)));
    return byDevice;
}

// This runs in PreviewDeal after VIBuilder has applied protocol conversion,
// source isolation and connection freshness checks. No per-mesh requests.
export function roomSamples(rows, reader, alerts, context) {
    const grouped = bindingsByObject(rows);
    const conn = context.connection;
    const alarmMissing = !!(context.alarmUnavailable || (conn && conn.alarmFailed));
    const ids = new Set(list(rows).filter(Boolean).map(b => clean(b.key)));
    const alarmsById = alarmsFor(alerts, ids);
    const result = [];
    grouped.forEach((bindings, uid) => {
        const first = bindings[0];
        const id = clean(first.key);
        const invalid = bindings.some(b => clean(b.key) !== id || clean(b.sourceHost) !== clean(first.sourceHost));
        const alarms = invalid ? [] : (alarmsById.get(id) || []);
        const connected = conn && !conn.statusFailed && conn.states.get(id) === '1';
        let offline = !!(conn && conn.offline.has(id));
        const points = invalid ? [] : bindings.filter(b => clean(b.name)).map(b => {
            const value = reader(b, 120) || {};
            if (value.reason === 'offline') offline = true;
            return { name: clean(b.name), cmdtype: clean(b.cmdtype), unit: clean(b.roomUnit),
                value: value.reason || !connected || !available(value.value) ? null : clean(value.value),
                reason: value.reason || (!connected ? 'unknown' : '') };
        });
        if (offline) points.forEach(pt => { pt.value = null; pt.reason = 'offline'; });
        const incomplete = invalid || !connected || alarmMissing || points.some(pt => !available(pt.value));
        const status = invalid ? 'unknown' : offline ? 'offline' : alarms.length ? 'alarm' : incomplete ? 'unknown' : 'ok';
        result.push({
            uid, id, host: clean(first.sourceHost), name: clean(first.devName) || id,
            status, alarms, points, alarmMissing, invalid
        });
    });
    return result;
}

const metric = (key, value, unit, offline) => ({
    name: t('blenderRoom.' + key),
    unit, value: offline ? null : String(value), reason: offline ? 'offline' : ''
});
export function demoSample(node, tick) {
    const { uid, type } = node;
    const n = parseInt(uid.replace(/\D/g, ''), 10) || 1;
    const offline = uid === 'B08';
    const hot = uid === 'A04';
    const overload = uid === 'UPS02';
    const drift = Math.sin(0.37 * tick + n + (uid.startsWith('B') ? 6 : 0));
    const value = (v, scale = .25) => (v + drift * scale).toFixed(1);
    const p = (name, val, unit) => metric(name, val, unit, offline);
    let points = [
        p('inlet', value(hot ? 32.8 : 21.5 + n * .24), '\u00b0C'),
        p('outlet', value(hot ? 39.2 : 26.6 + n * .27), '\u00b0C'),
        p('power', value(2.1 + n * .34, .07), 'kW'), p('current', value(10 + n * 1.55), 'A')
    ];
    if (type === 'ac') points = [p('returnAir', value(24.2 + n * .3), '\u00b0C'), p('supplyAir', value(18.3), '\u00b0C'),
        p('humidity', value(48.5 + n), '%'), p('fan', 58 + n, '%')];
    if (type === 'ups') points = [p('load', value(overload ? 86.3 : 53.6), '%'),
        p('voltage', value(220.4, .45), 'V'), p('battery', 98, '%'), p('frequency', '50.0', 'Hz')];
    if (type === 'pdu') points = [p('power', value(79.2, .4), 'kW'), p('voltage', value(380.2), 'V'),
        p('current', value(126.8), 'A'), p('pf', '0.95', '')];
    if (type === 'th') points = [p('temperature', value(22.2 + n * .4), '\u00b0C'), p('humidity', value(47.6 + n), '%')];
    const alarms = hot || overload ? [{ id: 'demo-' + uid, level: hot ? 4 : 3, time: '',
        text: t('blenderRoom.' + (hot ? 'overheat' : 'highLoad')) }] : [];
    return { id: 'DEMO-' + uid, uid, name: typeLabel(type) + ' ' + uid, points, alarms,
        status: offline ? 'offline' : alarms.length ? 'alarm' : 'ok', host: '' };
}

export function combineNodes(nodes, attrs, demo, tick = 0, design = false) {
    const bindings = bindingsByObject(attrs.dataKey);
    const samples = new Map();
    list(attrs.roomSamples).forEach(row => {
        if (row && row.uid) samples.set(row.uid, samples.has(row.uid) ? { invalid: true } : row);
    });
    return nodes.map(node => {
        if (demo) return { ...node, ...demoSample(node, tick) };
        const bound = bindings.get(node.uid);
        const b = bound && bound[0];
        const value = samples.get(node.uid);
        if (value && !value.invalid && b && clean(b.key) === value.id && clean(b.sourceHost) === value.host) {
            return { ...node, ...value };
        }
        return { ...node, points: (bound || []).filter(pt => pt.name).map(pt =>
            ({ name: pt.name, cmdtype: pt.cmdtype, unit: pt.roomUnit, value: null })),
            alarms: [], status: b ? (design ? 'bound' : 'unknown') : 'free', invalid: !!(value && value.invalid),
            id: b ? clean(b.key) : '', host: b ? clean(b.sourceHost) : '',
            name: b ? clean(b.devName) || clean(b.key) : typeLabel(node.type) + ' ' + node.uid };
    });
}
