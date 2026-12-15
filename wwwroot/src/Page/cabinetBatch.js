import BasicComponents from './Data/BasicComponents.json';
import {cabinetId, cabinetText, normalizeCabinetConfig} from './cabinetAssets';

export const cabinetBatchPresets = {dense: [70, 96], compact: [180, 96], standard: [220, 132]};
const fail = key => {throw new Error('cabinetAssets.' + key);};
const integer = (value, min, max) => String(value == null ? '' : value).trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
export const cabinetBatchBindings = images => (images || []).filter(shape => shape && shape.moduleJson &&
    (shape.moduleJson.children || []).some(child => child.className === 'cabinetAssets'))
    .map(shape => cabinetId(shape.moduleJson.attrs && shape.moduleJson.attrs.cabinetAssets && shape.moduleJson.attrs.cabinetAssets.cabinetId)).filter(Boolean);

export const planCabinetBatch = (catalog, ids, options, context) => {
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || new Set(ids).size !== ids.length) return fail('batchSelection');
    if (!cabinetText(options.serverId) || !cabinetText(options.areaId)) return fail('batchScope');
    const size = Object.prototype.hasOwnProperty.call(cabinetBatchPresets, options.preset) ? cabinetBatchPresets[options.preset] : null;
    if (!size || !integer(options.columns, 1, 25) || !integer(options.x, 0, 100000) || !integer(options.y, 0, 100000)
        || !integer(options.gapX, 0, 200) || !integer(options.gapY, 0, 200)) return fail('batchLayout');
    const existing = new Set(context.existingCabinetIds || []), skipped = [];
    const rows = ids.map(id => {
        const matches = (catalog || []).filter(row => row.id === id && cabinetId(id));
        if (matches.length !== 1) return fail('batchChanged');
        const row = matches[0];
        if (row.serverId !== options.serverId || row.areaId !== options.areaId || (options.column && row.column !== options.column)) return fail('batchScope');
        if (existing.has(id)) skipped.push(id);
        return row;
    }).filter(row => !existing.has(row.id)).sort((a, b) => a.column.localeCompare(b.column, 'en', {numeric: true}) || a.name.localeCompare(b.name, 'en', {numeric: true}) || Number(a.id) - Number(b.id));
    if (!rows.length) return fail('batchSelection');
    const columns = Math.min(Number(options.columns), rows.length), count = Math.ceil(rows.length / columns);
    const width = columns * size[0] + (columns - 1) * Number(options.gapX), height = count * size[1] + (count - 1) * Number(options.gapY);
    if (!Number.isFinite(context.stageWidth) || !Number.isFinite(context.stageHeight) || Number(options.x) + width > context.stageWidth || Number(options.y) + height > context.stageHeight) return fail('batchBounds');
    return {columns, rows: count, width, height, tileWidth: size[0], tileHeight: size[1], skipped,
        items: rows.map((cabinet, i) => ({cabinet, x: Number(options.x) + (i % columns) * (size[0] + Number(options.gapX)), y: Number(options.y) + Math.floor(i / columns) * (size[1] + Number(options.gapY))}))};
};

export const createCabinetBatch = (source, catalog, ids, options, context, createId) => {
    if (!source || !source.moduleJson || !(source.moduleJson.children || []).some(child => child.className === 'cabinetAssets')) return fail('batchChanged');
    const plan = planCabinetBatch(catalog, ids, options, context), used = new Set(context.existingShapeIds || []);
    const template = BasicComponents.find(row => row.moduleJson.children[0].className === 'cabinetAssets');
    const settings = normalizeCabinetConfig(source.moduleJson.attrs && source.moduleJson.attrs.cabinetAssets);
    const appearance = options.preset === 'dense' && settings.appearance === 'fill' ? 'dark' : settings.appearance;
    const shapes = plan.items.map((item, index) => {
        let id, attempts = 0;
        do {
            if (++attempts > 100) return fail('batchChanged');
            id = createId(index);
        } while (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id) || used.has(id));
        used.add(id);
        const moduleJson = JSON.parse(JSON.stringify(template.moduleJson));
        moduleJson.width = plan.tileWidth; moduleJson.height = plan.tileHeight;
        Object.assign(moduleJson.children[0].attrs, {width: plan.tileWidth, height: plan.tileHeight});
        moduleJson.attrs.cabinetAssets = {...settings, thresholds: settings.thresholds.slice(), colors: settings.colors.slice(),
            cabinetId: item.cabinet.id, cabinetName: item.cabinet.name, serverId: item.cabinet.serverId, areaId: item.cabinet.areaId, column: item.cabinet.column,
            compact: options.preset !== 'standard', appearance};
        const color = source.moduleJson.attrs && source.moduleJson.attrs.popupBackgroundColor;
        if (typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color)) moduleJson.attrs.popupBackgroundColor = color;
        return {id, x: item.x, y: item.y, width: plan.tileWidth, height: plan.tileHeight, scaleX: 1, scaleY: 1, rotation: 0, draggable: true, moduleName: template.moduleName, moduleJson};
    });
    return {shapes, plan};
};
