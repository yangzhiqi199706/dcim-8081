import { resolveI18nToken, t } from '../i18n';
import basic from './Data/BasicComponents.json';
import templates from './Data/ScreenTemplate.json';
import { batchKind, editableSelection, sameBatchSnapshot } from './batchFunctions';

// The chart editor shares one schema for three visibly different bar presets.
export function componentType(shape) {
    const kind = batchKind(shape);
    if (kind !== 'chart:bar') return kind || 'other';
    const attrs = shape.moduleJson.children[0].attrs;
    if (attrs.barDirection === 'horizontal') return 'barHorizontal';
    return attrs.sortEnable === '2' ? 'barSorted' : kind;
}

const names = new Map(basic.concat(templates).map(item => [componentType(item), item.moduleName]));
export function componentTypeName(shape) {
    const type = componentType(shape);
    if (type === 'locatingRope') return t('rope.locating');
    if (type === 'leakRope') return t('bulk.drawnRope');
    if (type === 'barHorizontal') return t('bulk.horizontalBar');
    if (type === 'chart:waterBall') return t('bulk.waterBall');
    const name = names.get(type) || (shape && shape.moduleName);
    return typeof name === 'string' && name ? resolveI18nToken(name) : t('designer.element');
}

export function groupByComponentType(shapes) {
    const groups = new Map();
    shapes.forEach(shape => {
        const type = componentType(shape);
        if (!groups.has(type)) groups.set(type, { type, name: componentTypeName(shape), shapes: [] });
        groups.get(type).shapes.push(shape);
    });
    return groups;
}

// A property filter must never change the canvas selection or widen a stale edit.
// Validate the complete selection first, then the requested subset in canvas order.
export function batchTargets(all, selectedIds, panelSelection, ids, originals) {
    const selected = new Set(selectedIds);
    const current = all.filter(s => selected.has(s.id));
    if (!ids || !ids.length || selected.size !== current.length || current.length !== panelSelection.length ||
        current.some((s, i) => s.id !== panelSelection[i].id ||
            s.draggable !== panelSelection[i].draggable || componentType(s) !== componentType(panelSelection[i]))) return null;
    const wanted = new Set(ids);
    const targets = editableSelection(current).filter(s => wanted.has(s.id));
    if (wanted.size !== ids.length || targets.length !== ids.length ||
        (originals && originals.length !== ids.length) ||
        targets.some((s, i) => s.id !== ids[i] || (originals && !sameBatchSnapshot(originals[i], s)))) return null;
    return targets;
}
