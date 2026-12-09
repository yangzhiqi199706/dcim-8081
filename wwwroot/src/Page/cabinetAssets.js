export const cabinetText = value => ['string', 'number'].includes(typeof value) ? String(value).trim().slice(0, 500) : '';
export const cabinetId = value => /^[1-9]\d*$/.test(cabinetText(value)) ? cabinetText(value) : '';
const defaultThresholds = [25, 50, 75];
const defaultColors = ['#44d560', '#17b8f4', '#f3af2c', '#f42e2e'];
const legacyThresholds = [50, 70, 90];
const legacyColors = ['#22c55e', '#facc15', '#f59e0b', '#ef4444'];
const capacityScaleVersion = 2;
export const unknownCapacityColor = '#64748b';
const sameScaleValues = (saved, defaults) => Array.isArray(saved) && saved.length === defaults.length &&
    defaults.every((value, index) => value === (typeof saved[index] === 'string' ? saved[index].toLowerCase() : saved[index]));
export const cabinetAppearances = Object.freeze(['fill', 'dark', 'transparent']);
export const normalizeCabinetConfig = (input = {}, { migrateLegacyScale = true } = {}) => {
    const value = input || {};
    const thresholds = value.thresholds;
    const valid = Array.isArray(thresholds) && thresholds.length === 3 && thresholds.every((n, i) =>
        typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 100 && (!i || n > thresholds[i - 1]));
    const migrate = migrateLegacyScale && value.capacityScaleVersion !== capacityScaleVersion &&
        (thresholds == null || sameScaleValues(thresholds, legacyThresholds)) &&
        (value.colors == null || sameScaleValues(value.colors, legacyColors));
    return { cabinetId: cabinetId(value.cabinetId), cabinetName: cabinetText(value.cabinetName),
        serverId: cabinetText(value.serverId), areaId: cabinetText(value.areaId), column: cabinetText(value.column),
        capacityScaleVersion,
        thresholds: valid && !migrate ? thresholds.slice() : defaultThresholds.slice(),
        colors: defaultColors.map((fallback, i) => !migrate && Array.isArray(value.colors) &&
            typeof value.colors[i] === 'string' && /^#[0-9a-f]{6}$/i.test(value.colors[i]) ? value.colors[i] : fallback),
        refreshSeconds: [0, 15, 30, 60].includes(value.refreshSeconds) ? value.refreshSeconds : 60,
        showCapacity: value.showCapacity !== false, showLocation: value.showLocation !== false,
        appearance: cabinetAppearances.includes(value.appearance) ? value.appearance : 'fill', compact: value.compact === true };
};
export const capacityLevel = (rate, thresholds) => {
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return -1;
    const index = thresholds.findIndex(limit => rate <= limit);
    return index < 0 ? thresholds.length : index;
};
export const capacityColor = (rate, config) => {
    const { thresholds, colors } = normalizeCabinetConfig(config);
    return colors[capacityLevel(rate, thresholds)] || unknownCapacityColor;
};

export const capacityRangeLabel = (thresholds, index) =>
    `${index === 0 ? 0 : thresholds[index - 1]}%\u2013${index < thresholds.length ? thresholds[index] : 100}%`;
export const normalizeCabinetCatalog = data => {
    const rows = Array.isArray(data) ? data : data && Array.isArray(data.info) ? data.info : [];
    return Array.from(new Map(rows.filter(row => row && cabinetId(row.id)).map(row => {
        const id = cabinetId(row.id), column = cabinetText(row.column), position = cabinetText(row.position);
        return [id, { id, name: cabinetText(row.CabinetName) || [column, position].filter(Boolean).join('-') || id,
            column, serverId: cabinetText(row.ServerCode), areaId: cabinetText(row.AreaId),
            serverName: cabinetText(row.ServerName), areaName: cabinetText(row.AreaName) }];
    })).values());
};
const statuses = { '0': 'installed', '1': 'reserved', '2': 'maintenance', '3': 'disabled', '4': 'rented',
    '\u5728\u67b6\u4f4d': 'installed', '\u9884\u5360\u4f4d': 'reserved', '\u7ef4\u4fee\u4f4d': 'maintenance',
    '\u7981\u7528\u4f4d': 'disabled', '\u5df2\u51fa\u79df': 'rented',
    '5': 'other', '6': 'other', '7': 'other', '8': 'other', '\u4e0a\u67b6\u4e2d': 'other', '\u4e0b\u67b6\u4e2d': 'other',
    '\u6807\u7b7e\u4e22\u5931': 'other', '\u4fe1\u606f\u4e0d\u4e00\u81f4': 'other' };
const positiveInteger = value => /^\d+$/.test(cabinetText(value)) && Number(value) > 0 && Number(value) <= 1000 ? Number(value) : null;

export const summarizeCabinetSlots = (input, ratedU, expectedId) => {
    const total = positiveInteger(ratedU), rows = Array.isArray(input) ? input : [];
    const issues = new Set(), positions = new Map(), assets = new Map();
    if (!total) issues.add('capacity');
    if (!Array.isArray(input) || rows.length > 2000) issues.add('records');
    rows.slice(0, 2000).forEach(row => {
        if (!row || (row.CabinetId != null && cabinetText(row.CabinetId) !== String(expectedId))) { issues.add('cabinet'); return; }
        const position = positiveInteger(row.ULocation), assetId = cabinetId(row.AssetsId);
        if (!position || (total && position > total)) { issues.add('position'); return; }
        if (positions.has(position)) { issues.add('duplicate'); return; }
        const rawStatus = cabinetText(row.UStatus);
        const missingStatus = !Object.prototype.hasOwnProperty.call(row, 'UStatus');
        const status = !rawStatus && !assetId && !missingStatus ? 'free' : statuses[rawStatus] || 'unknown';
        if (status === 'unknown' || (assetId && !rawStatus) || (!assetId && status === 'installed')) issues.add('status');
        const slot = { position, assetId, status, free: status === 'free', number: cabinetText(row.AssetsNumber),
            name: cabinetText(row.AssetsDescribe) || cabinetText(row.AssetsNumber) || assetId,
            model: cabinetText(row.BrandModel), ip: cabinetText(row.ip), serial: cabinetText(row.SerialNumber) };
        positions.set(position, slot);
        if (assetId) {
            const asset = assets.get(assetId) || { id: assetId, name: slot.name, number: slot.number, model: slot.model,
                ip: slot.ip, serial: slot.serial, positions: [], statuses: [] };
            asset.positions.push(position);
            if (!asset.statuses.includes(status)) asset.statuses.push(status);
            assets.set(assetId, asset);
        }
    });
    if (total && (positions.size !== total || Array.from({ length: total }, (_, i) => i + 1).some(n => !positions.has(n)))) issues.add('missing');
    const slots = Array.from(positions.values()).sort((a, b) => b.position - a.position);
    const valid = issues.size === 0;
    let longestFree = 0, run = 0;
    slots.slice().reverse().forEach(slot => { run = slot.free ? run + 1 : 0; longestFree = Math.max(run, longestFree); });
    const free = slots.filter(slot => slot.free).length;
    return { total, valid, issues: Array.from(issues), free: valid ? free : null,
        used: valid ? total - free : null, reserved: slots.filter(slot => slot.status === 'reserved').length,
        longestFree: valid ? longestFree : null, rate: valid ? (total - free) / total * 100 : null,
        slots, assets: Array.from(assets.values()).map(asset => ({ ...asset, positions: asset.positions.sort((a, b) => a - b) }))
            .sort((a, b) => a.positions[0] - b.positions[0]) };
};
export const filterCabinetAssets = (assets, query) => {
    const search = cabinetText(query).toLocaleLowerCase();
    return (assets || []).filter(asset => [asset.name, asset.number, asset.model, asset.ip, asset.serial, asset.positions.join(',')]
        .some(value => cabinetText(value).toLocaleLowerCase().includes(search)));
};

export const buildCabinetUBlocks = (slots = []) => {
    const blocks = [];
    slots.slice().sort((a, b) => b.position - a.position).forEach(slot => {
        const previous = blocks[blocks.length - 1];
        if (slot.assetId && previous && previous.assetId === slot.assetId && previous.positions[previous.positions.length - 1] === slot.position + 1) {
            previous.positions.push(slot.position);
            previous.span += 1;
            if (previous.status !== slot.status) previous.status = 'unknown';
        } else blocks.push({ ...slot, positions: [slot.position], span: 1 });
    });
    return blocks;
};

export const resizeCabinetAssetsShape = (shape, requestedWidth, requestedHeight) => {
    const module = shape && shape.moduleJson;
    const child = module && Array.isArray(module.children) && module.children.find(item => item.className === 'cabinetAssets');
    if (!child || !child.attrs) return shape;
    const width = requestedWidth === undefined ? Number(child.attrs.width) * (shape.scaleX === undefined ? 1 : Number(shape.scaleX)) : Number(requestedWidth);
    const height = requestedHeight === undefined ? Number(child.attrs.height) * (shape.scaleY === undefined ? 1 : Number(shape.scaleY)) : Number(requestedHeight);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return shape;
    const nextWidth = Math.round(Math.max(48, Math.min(4000, width)) * 1000) / 1000;
    const nextHeight = Math.round(Math.max(72, Math.min(2000, height)) * 1000) / 1000;
    return { ...shape, width: nextWidth, height: nextHeight, scaleX: 1, scaleY: 1,
        moduleJson: { ...module, width: nextWidth, height: nextHeight, children: module.children.map(item => item === child
            ? { ...item, attrs: { ...item.attrs, width: nextWidth, height: nextHeight } } : item) } };
};
