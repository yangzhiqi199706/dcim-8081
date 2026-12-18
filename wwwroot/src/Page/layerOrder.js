import { hasEnhancedRectStyle, isIndustrialWidgetClass } from './industrialWidgets';
import { hasCustomUnitStyle } from './dataEnhancements';
import { isTextBoxShape } from './textBoxModel';

export const LAYER_DIRECTIONS = new Set(['up', 'down', 'top', 'bottom']);

const HTML_OVERLAY_CLASSES = new Set([
    'Echart',
    'wetHtml',
    'leakWater',
    'assetCapacityChart',
    'doorAttendance',
    'doorStatusCard',
    'doorRemoteControl',
    'doorStatsChart',
    'pageCarousel',
    'cabinetAssets',
    'microModule3D',
    'setpointRegulator',
    'paoHtml',
    'pueHtml',
    'paraHtml',
    'alarmList',
]);

export const isHtmlOverlayShape = (shape) => {
    const mj = shape && shape.moduleJson ? shape.moduleJson : null;
    if (!mj || !Array.isArray(mj.children) || mj.children.length === 0) return false;
    const child = mj.children[0];
    if (!child) return false;
    const cls = child.className;
    const childAttrs = child.attrs || {};
    const moduleAttrs = mj.attrs || {};
    if (HTML_OVERLAY_CLASSES.has(cls) || isIndustrialWidgetClass(cls)) return true;
    if (cls === 'Image' && childAttrs.name === 'pageIn' && childAttrs.URL) return true;
    if (cls === 'Text' && childAttrs.name === 'complexTextValue'
        && ((moduleAttrs.statusBadge && moduleAttrs.statusBadge.enabled) || moduleAttrs.statusBadgeRuntime)) {
        return true;
    }
    if (cls === 'Rect' && childAttrs.name === 'myShape' && hasEnhancedRectStyle(moduleAttrs.rectStyle)) {
        return true;
    }
    if (cls === 'Text' && isTextBoxShape(shape) && hasCustomUnitStyle(moduleAttrs.dataFormat)) {
        return true;
    }
    return false;
};

export const findFirstHtmlOverlayIndex = (shapes) => {
    if (!Array.isArray(shapes)) return -1;
    for (let i = 0; i < shapes.length; i += 1) {
        if (isHtmlOverlayShape(shapes[i])) return i;
    }
    return -1;
};

export const reorderLayerShapes = (shapes, targetIds, direction) => {
    if (!Array.isArray(shapes) || shapes.length <= 1 || !LAYER_DIRECTIONS.has(direction)) {
        return { shapes: Array.isArray(shapes) ? shapes : [], changed: false };
    }
    const idSet = new Set(
        (Array.isArray(targetIds) ? targetIds : [targetIds])
            .filter((id) => id !== null && id !== undefined && id !== '')
            .map((id) => String(id))
    );
    if (idSet.size === 0) {
        return { shapes, changed: false };
    }
    const isTarget = (shape) => Boolean(shape && shape.id !== undefined && shape.id !== null && idSet.has(String(shape.id)));
    const next = shapes.slice();

    if (direction === 'top') {
        const rest = [];
        const selected = [];
        next.forEach((shape) => {
            if (isTarget(shape)) selected.push(shape);
            else rest.push(shape);
        });
        if (selected.length === 0 || rest.length === 0) {
            return { shapes, changed: false };
        }
        const reordered = rest.concat(selected);
        const changed = reordered.some((shape, idx) => shape !== shapes[idx]);
        return { shapes: changed ? reordered : shapes, changed };
    }

    if (direction === 'bottom') {
        const selected = [];
        const rest = [];
        next.forEach((shape) => {
            if (isTarget(shape)) selected.push(shape);
            else rest.push(shape);
        });
        if (selected.length === 0 || rest.length === 0) {
            return { shapes, changed: false };
        }
        const reordered = selected.concat(rest);
        const changed = reordered.some((shape, idx) => shape !== shapes[idx]);
        return { shapes: changed ? reordered : shapes, changed };
    }

    if (direction === 'up') {
        let changed = false;
        for (let i = next.length - 2; i >= 0; i -= 1) {
            if (isTarget(next[i]) && !isTarget(next[i + 1])) {
                const tmp = next[i];
                next[i] = next[i + 1];
                next[i + 1] = tmp;
                changed = true;
            }
        }
        return { shapes: changed ? next : shapes, changed };
    }

    if (direction === 'down') {
        let changed = false;
        for (let i = 1; i < next.length; i += 1) {
            if (isTarget(next[i]) && !isTarget(next[i - 1])) {
                const tmp = next[i];
                next[i] = next[i - 1];
                next[i - 1] = tmp;
                changed = true;
            }
        }
        return { shapes: changed ? next : shapes, changed };
    }

    return { shapes, changed: false };
};
