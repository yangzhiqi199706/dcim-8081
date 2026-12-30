import { t } from '../i18n';
import { selectDataSourceResponse } from '../Assets/dataSource';

const clean = v => v == null ? '' : String(v).trim();
export const deviceId = b => b && !b.parkey && !b.paramskey
    ? clean(b.key || b.devkey || b.deveventskey || b.eventsdevkey) : '';

export function monitorsDevice(m) {
    const c = m && m.children && m.children[0];
    if (!c || !c.attrs) return false;
    if (c.className === 'cellArray' && m.attrs && m.attrs.cellArray && m.attrs.cellArray.comparison) return !!m.attrs.cellArray.comparison.enabled;
    if (c.className === 'topoNode' && m.attrs && m.attrs.powerNode) return !!m.attrs.powerNode.enabled;
    if (c.className === 'leakRope' && m.attrs && m.attrs.leakRope && m.attrs.leakRope.sections !== undefined) return true;
    if (['wetHtml','paoHtml','thermalMap','leakWater','blenderRoom'].includes(c.className)) return true;
    if (c.className === 'kpiCard' || c.className === 'pueHtml') return true;
    if (c.className === 'Echart' && ['bar','pie','huan','waterBall','gauge','pue'].includes(c.attrs.cat)) return true;
    if (c.className === 'Image') return ['myImage','statusImage'].includes(c.attrs.name);
    return c.className === 'Text' && ['description','complexTextValue'].includes(c.attrs.name);
}

// The status endpoint returns full device records. Only these fields are
// consumed by updateConnections. Never keep unrelated payloads in snapshots.
export function compactDeviceStates(rows, ids) {
    if (!ids || !ids.size) return rows;
    const selected = [];
    for (const row of rows) {
        if (!row) continue;
        const id = clean(row.id || row.DevID);
        if (ids.has(id)) selected.push({ id, DeviceStatus:row.DeviceStatus });
    }
    return selected;
}

const stamp = row => {
    const raw = row.LastReceiveTime || row.LastCommandTime;
    if (!raw) return 0;
    const n = Number(raw);
    if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n;
    return Date.parse(String(raw).replace(' ', 'T')) || 0;
};

const keyOf = row => JSON.stringify([clean(row.DevID),clean(row.id),clean(row.CommandType)]);
const failed = (result, name, host) => result.failedKeys.includes(name)
    || (result.values[name] && (result.values[name].failedSourceHosts || []).includes(host));
const list = (result, name, host) => selectDataSourceResponse(result.values[name], host).data;

// Keep separate snapshots per page and source. A successful poll must never reuse
// another host's device ID or a cached command from before a disconnection.
export function updateConnections(previous, result, host, now = Date.now()) {
    const states = new Map();
    const offline = new Set();
    const blocked = new Map(previous ? previous.blocked : []);
    const commands = new Map();
    const statusFailed = failed(result, 'connection', host) || !list(result, 'connection', host).length;
    const realtimeFailed = failed(result, 'realtime', host);
    const alarmFailed = failed(result, 'alarm', host);
    if (!statusFailed) list(result,'connection',host).forEach(row => {
        if (!row) return;
        const id = clean(row.id || row.DevID);
        const status = clean(row.DeviceStatus);
        if (id && (status === '0' || status === '1')) states.set(id, status);
        if (status === '0') offline.add(id);
    });
    // A failed alarm poll cannot clear a known communication alarm.
    list(result,'alarm',host).forEach(a => {
        if (a && clean(a.AlarmType) === '5' && clean(a.AlarmStatus) === '1'
            && clean(a.TypeName) === t('connection.communicationAlarm')) offline.add(clean(a.DevId || a.DevID));
    });
    if (!realtimeFailed) list(result,'realtime',host).forEach(row => {
        if (!row) return;
        const id = clean(row.DevID);
        if (!commands.has(id)) commands.set(id, []);
        commands.get(id).push(row);
        const key = keyOf(row);
        if (offline.has(id)) blocked.set(key, stamp(row));
        else if (states.get(id) === '1' && blocked.has(key) && stamp(row) > blocked.get(key)) blocked.delete(key);
    });
    if (previous) previous.commands.forEach((rows,id) => {
        if (offline.has(id)) rows.forEach(row => {
            const key = keyOf(row);
            if (!blocked.has(key)) blocked.set(key,stamp(row));
        });
    });
    return { states, offline, commands, blocked, statusFailed, realtimeFailed, alarmFailed, now };
}

export function connectionIssue(snapshot, b, kind, ttl = 120) {
    const id = deviceId(b);
    if (!id || !snapshot) return '';
    if (snapshot.offline.has(id)) return 'offline';
    if (snapshot.statusFailed) return 'error';
    if (!snapshot.states.has(id)) return 'unknown';
    if (kind === 'paoHtml') return snapshot.alarmFailed ? 'error' : '';
    if (String(b.type) === '3') return '';
    if (snapshot.realtimeFailed) return 'error';
    const commands = snapshot.commands.get(id) || [];
    const rows = commands.filter(r => (!b.cmdtype || clean(r.CommandType) === clean(b.cmdtype))
        && (!b.commandId || clean(r.id) === clean(b.commandId)));
    if (!rows.length) return 'missing';
    const relevant = rows.filter(row => {
        if (kind === 'wetHtml' && !b.name) return /\u6e29\u5ea6|temperature/i.test(JSON.stringify(row.LastReceiveData || row.Data || {}));
        if (!b.name) return true;
        const raw = row.LastReceiveData || row.Data;
        return typeof raw === 'object' && raw ? Object.prototype.hasOwnProperty.call(raw, b.name)
            : typeof raw === 'string' && raw.includes(b.name);
    });
    if (kind === 'wetHtml' && !b.name && !relevant.length) return 'missing';
    const samples = relevant.length ? relevant : rows;
    if (samples.some(r => clean(r.Online) === '0' || clean(r.IsOnline) === '0')) return 'offline';
    if (samples.some(r => snapshot.blocked.has(keyOf(r)))) return 'waiting';
    if (samples.every(r => stamp(r) && snapshot.now - stamp(r) > ttl * 1000)) return 'stale';
    return '';
}

export function notice(reason, config = {}) {
    const offline = reason === 'offline';
    return {
        reason,
        label: offline && clean(config.label) ? clean(config.label) : t('connection.' + reason),
        color: offline ? config.color || '#ff4545' : '#ffbe55'
    };
}

export function applyConnection(m, snapshot) {
    if (!snapshot || !monitorsDevice(m) || !Array.isArray(m.attrs.dataKey)) return false;
    const child = m.children[0];
    if (child.className === 'cellArray' || child.className === 'topoNode') return false;
    if (child.className === 'Echart') return false;
    const a = child.attrs;
    const bindings = m.attrs.dataKey || [];
    const cfg = { label:(m.attrs.dataTextFallback || {}).offlineText, ...m.attrs.connectionStyle };
    const timeout = Number(cfg.timeout || (m.attrs.dataTextFallback || {}).timeoutSeconds) || 120;
    const issue = b => connectionIssue(snapshot, b, child.className, timeout);
    if (child.className === 'thermalMap') {
        const ttl = Number((m.attrs.temperatureMap || {}).ttl) || 120;
        m.attrs.thermalSamples = (m.attrs.thermalSamples || []).map((sample,i) => {
            const reason = connectionIssue(snapshot, bindings[i], 'thermalMap', ttl);
            return reason ? { reason: notice(reason).label, disconnected: reason === 'offline' } : sample;
        });
        return false;
    }
    if (child.className === 'wetHtml' && a.hoverOnly && Array.isArray(a.rows)) {
        a.rows = a.rows.map(row => {
            const b = bindings.find(item => item.rowId === row.id);
            const reason = issue(b);
            if (!reason) return row;
            const state = notice(reason, cfg);
            return { ...row, value:state.label, unit:'', color:state.color, connection:state };
        });
        return false;
    }
    if (child.className === 'leakRope') {
        const distance = bindings.find(b => b && b.ropeRole === 'distance');
        m.attrs.distanceUnavailable = Boolean(distance && issue(distance));
        const status = bindings.find(b => b && b.ropeRole === 'status');
        const reason = !m.attrs.leakRope.alarmMode && status && issue(status);
        if (reason) a.connection = notice(reason, cfg);
        else delete a.connection;
        return Boolean(reason);
    }
    const reasons = bindings.map(issue).filter(Boolean);
    if (!reasons.length) return false;
    a.connection = notice(reasons.includes('offline') ? 'offline' : reasons[0], cfg);
    if (child.className === 'wetHtml') { a.dataWen = null; a.dataWet = null; }
    if (child.className === 'Text') { a.text = a.connection.label; a.fill = a.connection.color; }
    if (child.className === 'Image') a.image = '';
    return true;
}
