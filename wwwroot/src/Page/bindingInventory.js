// Only visit known device fields. Command actions and unrelated keys must not be rewritten.
export const bindingId = b => String(b.key || b.devkey || b.deveventskey || '').trim();
export const bindingHost = b => String(b.sourceHost || '').trim().toLowerCase();
const legacy = b => String(b.src || '').includes('@') ? String(b.src) : '';
export const bindingToken = b => JSON.stringify([bindingHost(b), legacy(b), bindingId(b), !!b.commandId]);
const list = values => Array.isArray(values) ? values : [];

export function nestedBindings(shape) {
    const module = shape.moduleJson || {};
    const a = module.attrs || {};
    const child = (module.children || [])[0];
    const result = [];
    const add = value => { if (value && typeof value === 'object') result.push(value); };
    const matrix = obj => list(obj && obj.rows).forEach(row =>
        list(row && row.cells).forEach(cell => add(cell && cell.dataKey)));
    const signals = obj => list(obj && obj.items).forEach(item => {
        if (item) { add(item.dataKey); add(item.subDataKey); }
    });
    const addMetric = metric => {
        if (!metric) return;
        add(metric.dataKey);
        list(metric.dataKeys).forEach(add);
    };
    const pue = a.pueGaugeCard;
    if (pue) ['pueDataKey','itPowerDataKey','coolingPowerDataKey','powerLossDataKey','yesterdayPueDataKey'].forEach(k => add(pue[k]));
    list(a.envSensorStrip && a.envSensorStrip.zones).forEach(z => {
        if (z) { add(z.tempDataKey); add(z.humDataKey); }
    });
    if (a.leakDetectorBar) {
        add(a.leakDetectorBar.statusDataKey);
        add(a.leakDetectorBar.distanceDataKey);
        list(a.leakDetectorBar.auxItems).forEach(addMetric);
    }
    if (a.trendKpiCard) {
        add(a.trendKpiCard.secondaryDataKey);
        list(a.trendKpiCard.secondaryDataKeys).forEach(add);
    }
    if (a.dualArcGauge) {
        [a.dualArcGauge.left, a.dualArcGauge.right].forEach(addMetric);
        add(a.dualArcGauge.footerDataKey);
    }
    list(a.comboBarLine && a.comboBarLine.items).forEach(item => {
        if (item) { add(item.barDataKey); add(item.lineDataKey); }
    });
    list(a.envRadarCard && a.envRadarCard.axes).forEach(addMetric);
    list(a.spatialZoneMap && a.spatialZoneMap.pins).forEach(pin => list(pin && pin.metrics).forEach(addMetric));
    matrix(a.dataMatrix);
    signals(a.signalGrid);
    list(a.tabPanel && a.tabPanel.tabs).forEach(tab => {
        if (tab) { matrix(tab.matrixConfig); signals(tab.signalConfig); }
    });
    add(a.cellArray && a.cellArray.comparison && a.cellArray.comparison.modeBinding);
    list(a.faultTimeline && a.faultTimeline.tracks).forEach(track => add(track && track.binding));
    if (a.powerNode) ['feedback','A','B'].forEach(k => add(a.powerNode[k] && a.powerNode[k].binding));
    list(a.cellArray && a.cellArray.items).forEach(item => {
        if (!item) return;
        add(item.primaryDataKey);
        add(item.secondaryDataKey);
        add(item.statusDataKey);
        list(item.extraMetrics).forEach(m => add(m && m.dataKey));
    });
    [a.deviceCard, a.topoNode].forEach(obj => {
        if (!obj) return;
        add(obj.statusDataKey);
        list(obj.metrics).forEach(m => add(m && m.dataKey));
    });
    add(a.kpiCard && a.kpiCard.secondaryDataKey);
    add(a.panelCard && a.panelCard.badgeDataKey);
    list(a.navBar && a.navBar.items).forEach(item => add(item && item.badgeDataKey));
    if (child && child.className === 'Echart') add(child.attrs && child.attrs.secondaryDataKey);
    return Array.from(new Set(result));
}

export function visitBindings(shape, visit) {
    const a = shape.moduleJson.attrs || {};
    ['dataKey', 'dataParamsKey', 'dataDevKey', 'eventKey'].forEach(field =>
        list(a[field]).forEach(b => { if (b && typeof b === 'object') visit(b); }));
    nestedBindings(shape).forEach(b => visit(b));
    const alarm = a.alarmListFilter;
    list(alarm && alarm.deviceIds).forEach((key, i) => {
        visit({ key, sourceHost: alarm.sourceHost || a.sourceHost }, id => { alarm.deviceIds[i] = id; });
    });
}

export function inventory(shapes, scopeIds, { editableOnly = false } = {}) {
    const scope = Array.isArray(scopeIds) ? new Set(scopeIds) : null;
    const rows = new Map();
    list(shapes).forEach(shape => {
        if (!shape || !shape.moduleJson || (scope && !scope.has(shape.id))) return;
        // Read-only health checks still need every device on the page.
        if (editableOnly && shape.draggable === false) return;
        visitBindings(shape, b => {
            const id = bindingId(b);
            if (!id) return;
            const token = bindingToken(b);
            if (!rows.has(token)) rows.set(token, {
                token, id, host: bindingHost(b), src: legacy(b), pinned: !!b.commandId, count: 0
            });
            rows.get(token).count++;
        });
    });
    return Array.from(rows.values());
}

export function replacementRows(entries, snapshots, useSlaveId = false) {
    const byHost = new Map();
    return entries.map(entry => {
        const { token, host, src, id, count } = entry;
        if (!byHost.has(host)) {
            const devices = list(snapshots.get(host)).filter(d => d && d.id != null);
            const options = devices.map(d => ({
                label: d.DeviceName || String(d.id), value: String(d.id), slave: String(d.SlaveID || ''),
                src: d.ServerIP && d.SlaveID ? d.ServerIP + '@' + d.SlaveID : d.src || '1'
            }));
            byHost.set(host, options);
        }
        const options = byHost.get(host);
        const old = options.find(d => d.value === id) || (useSlaveId && options.find(d => d.slave === id));
        const prefix = [host, src].filter(Boolean).join(' / ');
        const label = (prefix ? prefix + ' / ' : '') + (old ? old.label + ' ' : '') + '#' + id + ' (' + count + ')';
        return { token, host, src, id, count, label, pinned: entry.pinned, options: entry.pinned ? [] : options };
    });
}

export function chosenReplacements(rows, pairs) {
    return rows.reduce((changes, row) => {
        const target = row.options.find(d => d.value === pairs[row.token]);
        if (target && target.value !== row.id) changes.push({
            oldId: row.id, sourceHost: row.host, src: row.src, newId: target.value,
            newName: target.label, newSrc: target.src
        });
        return changes;
    }, []);
}

// A failed source must never fall back to a different station's snapshot.
export async function readSnapshots(entries, load) {
    const queue = Array.from(new Set(['', ...entries.map(entry => entry.host)]));
    const result = new Map();
    async function worker() {
        while (queue.length) {
            const host = queue.shift();
            try {
                const devices = await load(host);
                if (Array.isArray(devices)) result.set(host, devices);
            } catch (error) {
                // Keep the source unknown and let the other sources finish.
            }
        }
    }
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
    return result;
}

export function indexSnapshots(devices) {
    const index = new Map();
    const sources = devices instanceof Map ? devices : new Map([['', devices]]);
    sources.forEach((rows, host) => {
        if (!Array.isArray(rows)) return;
        const byId = new Map();
        rows.forEach(d => { if (d && d.id != null) byId.set(String(d.id), d); });
        index.set(host, byId);
    });
    return index;
}
