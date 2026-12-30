import { cabinetId, cabinetText, normalizeCabinetConfig } from './cabinetAssets';

export const ASSET_CAPACITY_CHART_KINDS = Object.freeze(['assetType', 'assetStatus', 'columnCapacity', 'cabinetRank']);

const palette = ['#3b82f6', '#14b8a6', '#f59e0b', '#8b5cf6', '#06b6d4', '#ef4444', '#22c55e', '#ec4899'];
const nullCapacity = {
    total: null, free: null, occupied: null, unavailable: null, rate: null,
    reserved: null, disabled: null, rented: null,
};

const normalizeIds = value => Array.from(new Set(Array.isArray(value) ? value.map(cabinetId).filter(Boolean) : []));
const choice = (value, options, fallback) => options.includes(value) ? value : fallback;
const readRows = value => Array.isArray(value) ? value : [];

const integerValue = value => {
    const text = cabinetText(value);
    const number = Number(text);
    return /^\d+$/.test(text) && Number.isSafeInteger(number) ? number : null;
};

export const normalizeAssetChartConfig = (kind, input) => {
    const value = input || {};
    const capacity = normalizeCabinetConfig({ thresholds: value.thresholds, colors: value.capacityColors,
        capacityScaleVersion: value.capacityScaleVersion, refreshSeconds: integerValue(value.refreshSeconds) });
    const circular = kind === 'assetStatus' || kind === 'assetWarranty';
    const variants = circular ? ['ring', 'pie'] : ['vertical', 'horizontal'];
    const defaultVariant = circular || ['columnCapacity', 'cabinetPower', 'cabinetWeight'].includes(kind) ? variants[0] : 'horizontal';
    const topN = integerValue(value.topN);
    const colors = readRows(value.colors);
    return {
        title: cabinetText(value.title),
        topN: topN ? Math.min(100, topN) : 10,
        variant: choice(value.variant, variants, defaultVariant),
        metric: choice(value.metric, ['rate', 'free', 'longestFree'], 'rate'),
        assetCategory: choice(value.assetCategory, ['all', 'it', 'install'], 'all'),
        serverId: cabinetText(value.serverId),
        areaId: cabinetText(value.areaId),
        column: cabinetText(value.column),
        cabinetIds: normalizeIds(value.cabinetIds),
        includeAllCabinets: Boolean(value.includeAllCabinets),
        ...(value.rackCheck === true ? { rackCheck:true } : {}),
        refreshSeconds: capacity.refreshSeconds,
        showLegend: value.showLegend !== false,
        showLabels: value.showLabels !== false,
        drilldown: value.drilldown !== false,
        colors: palette.map((fallback, index) => typeof colors[index] === 'string' && /^#[0-9a-f]{6}$/i.test(colors[index])
            ? colors[index] : fallback),
        thresholds: capacity.thresholds,
        capacityColors: capacity.colors,
        capacityScaleVersion: capacity.capacityScaleVersion,
    };
};

export const selectChartCabinets = (catalog, input) => {
    const { serverId, areaId, column, cabinetIds, includeAllCabinets } = normalizeAssetChartConfig('columnCapacity', input);
    if (!includeAllCabinets && !cabinetIds.length && (!serverId || !areaId)) return [];
    const selected = new Set(cabinetIds);
    return readRows(catalog).filter(cabinet => cabinet && (!serverId || serverId === cabinet.serverId) &&
        (!areaId || areaId === cabinet.areaId) && (!column || column === cabinet.column) &&
        (!selected.size || selected.has(cabinet.id)));
};

const sortBuckets = rows => [...rows].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));

export const buildAssetTypeRows = raw => {
    const buckets = new Map();
    const seen = new Set();
    readRows(raw).forEach(row => {
        if (!row) return;
        const name = cabinetText(row.AssetsTypeName);
        const typeId = cabinetId(row.AssetsTypeId);
        if (!name && !typeId) return;
        const assetId = cabinetId(row.AssetsId) || cabinetId(row.id);
        if (assetId && seen.has(assetId)) return;
        if (assetId) seen.add(assetId);
        const key = typeId || `name:${name}`;
        const bucket = buckets.get(key) || { key, name: name || typeId, value: 0, detailKeys: typeId ? [typeId] : [] };
        bucket.value += 1;
        buckets.set(key, bucket);
    });
    return sortBuckets(buckets.values());
};

export const buildAssetStatusRows = raw => {
    const buckets = new Map();
    readRows(raw).forEach(row => {
        if (!row) return;
        const key = cabinetText(row.AssetStatus);
        const count = integerValue(row.TotalNumber);
        if (!key || count === null) return;
        const bucket = buckets.get(key) || { key, name: key, value: 0, detailKeys: [key] };
        bucket.value += count;
        buckets.set(key, bucket);
    });
    return sortBuckets(buckets.values());
};

export const limitAssetRows = (rows, topN) => {
    const sorted = sortBuckets(readRows(rows));
    const limit = integerValue(topN) || 10;
    if (sorted.length <= limit) return sorted;
    const otherRows = sorted.slice(limit);
    return [...sorted.slice(0, limit), {
        key: 'other',
        name: 'other',
        value: otherRows.reduce((sum, row) => sum + row.value, 0),
        detailKeys: [...new Set(otherRows.reduce((keys, row) => keys.concat(row.detailKeys), []))],
    }];
};

const summarizeCapacity = summary => {
    if (!summary || !summary.valid || !Array.isArray(summary.slots) || !summary.total ||
        summary.total !== summary.slots.length) return null;
    const counts = { occupied: 0, unavailable: 0, reserved: 0, disabled: 0, rented: 0 };
    for (const slot of summary.slots) {
        if (slot.free) continue;
        if (slot.assetId) {
            if (!['installed', 'maintenance'].includes(slot.status)) return null;
            counts.occupied += 1;
        } else {
            counts.unavailable += 1;
            if (['reserved', 'disabled', 'rented'].includes(slot.status)) counts[slot.status] += 1;
        }
    }
    if (summary.free + counts.occupied + counts.unavailable !== summary.total) return null;
    return { ...counts, total: summary.total, free: summary.free, rate: summary.rate, longestFree: summary.longestFree };
};

export const buildCabinetChartRows = (cabinets, snapshots) => readRows(cabinets).map((cabinet, index) => {
    const snapshot = snapshots && snapshots[index];
    const capacity = summarizeCapacity(snapshot && snapshot.summary);
    return {
        key: cabinet.id,
        name: cabinet.name,
        column: cabinet.column,
        serverId: cabinet.serverId,
        areaId: cabinet.areaId,
        serverName: cabinet.serverName,
        areaName: cabinet.areaName,
        checkedAt: snapshot && Number.isFinite(snapshot.checkedAt) ? snapshot.checkedAt : null,
        ...(capacity || { ...nullCapacity, longestFree: null }),
        valid: Boolean(capacity),
    };
});

const aggregateFields = ['total', 'free', 'occupied', 'unavailable', 'reserved', 'disabled', 'rented'];
const countColumnNames = rows => {
    const counts = new Map();
    rows.forEach(({ name }) => { counts.set(name, 1 + (counts.get(name) || 0)); });
    return counts;
};

export const buildColumnChartRows = cabinetRows => {
    const groups = new Map();
    readRows(cabinetRows).forEach(cabinet => {
        const { serverId, areaId, column } = cabinet;
        const key = JSON.stringify([serverId, areaId, column]);
        const group = groups.get(key) || { key, name: column, ...nullCapacity, valid: false,
            verifiedCount: 0, requestedCount: 0, cabinets: [] };
        group.cabinets.push(cabinet);
        group.requestedCount += 1;
        if (cabinet.valid) {
            group.valid = true;
            group.verifiedCount += 1;
            aggregateFields.forEach(field => { group[field] = (group[field] || 0) + cabinet[field]; });
        }
        groups.set(key, group);
    });
    const rows = [...groups.values()];
    const names = countColumnNames(rows);
    rows.forEach(row => {
        if (names.get(row.name) > 1) {
            const { column, serverName, serverId, areaName, areaId } = row.cabinets[0];
            row.name = [column, serverName || serverId, areaName || areaId].filter(Boolean).join(' / ');
        }
        if (row.valid) row.rate = (row.total - row.free) / row.total * 100;
    });
    const labels = countColumnNames(rows);
    rows.forEach(row => {
        if (labels.get(row.name) > 1) {
            const { serverId, areaId } = row.cabinets[0];
            row.name = `${row.name} (${[serverId, areaId].filter(Boolean).join(' / ')})`;
        }
    });
    return rows;
};
