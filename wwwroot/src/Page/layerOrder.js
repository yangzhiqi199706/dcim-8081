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
    'assetKpiStrip',
    'microModule3D',
    'blenderRoom',
    'setpointRegulator',
    'paoHtml',
    'pueHtml',
    'paraHtml',
    'alarmList',
    'faultTimeline',
    'energyRanking',
]);

export const computeElementHtmlZIndex = (layerIndex = 0, childIndex = 0) => {
    const base = Math.max(0, Number(layerIndex) || 0);
    const offset = Math.max(0, Number(childIndex) || 0);
    return 100 + base * 10 + offset;
};

export const SELECTION_CHROME_Z_INDEX = {
    canvasHover: 49000,
    treeHover: 49200,
    multiFrame: 49500,
    selected: 50000,
    stageGuides: 55000,
};

export const resolveSelectionChromeState = ({
    isSelected = false,
    showSelectionFrame = false,
    isAlignmentAnchor = false,
    isHoverHighlighted = false,
    isElementHover = false,
    draggable = true,
    hoverPulseTick = 0,
} = {}) => {
    const isLocked = draggable === false;
    if (isSelected && !isLocked) {
        return {
            kind: 'selected',
            borderColor: '#00a1ff',
            borderWidth: 1.5,
            showAnchors: true,
            showRotateAnchor: true,
            zIndex: SELECTION_CHROME_Z_INDEX.selected,
        };
    }
    if (isSelected && isLocked) {
        return {
            kind: 'locked',
            borderColor: '#ff7875',
            borderWidth: 2,
            showAnchors: false,
            showRotateAnchor: false,
            zIndex: SELECTION_CHROME_Z_INDEX.selected,
        };
    }
    if (!isSelected && showSelectionFrame && !isLocked) {
        return {
            kind: isAlignmentAnchor ? 'anchor' : 'multi',
            borderColor: isAlignmentAnchor ? '#9254de' : '#52c41a',
            borderWidth: isAlignmentAnchor ? 2 : 1.5,
            showAnchors: false,
            showRotateAnchor: false,
            zIndex: SELECTION_CHROME_Z_INDEX.multiFrame,
        };
    }
    if (isHoverHighlighted) {
        return {
            kind: 'treeHover',
            borderColor: '#13c2c2',
            borderWidth: hoverPulseTick % 2 === 0 ? 3 : 1.5,
            showAnchors: false,
            showRotateAnchor: false,
            zIndex: SELECTION_CHROME_Z_INDEX.treeHover,
        };
    }
    if (isElementHover) {
        return {
            kind: 'canvasHover',
            borderColor: isLocked ? '#ff7875' : '#13c2c2',
            borderWidth: 1.5,
            showAnchors: false,
            showRotateAnchor: false,
            zIndex: SELECTION_CHROME_Z_INDEX.canvasHover,
        };
    }
    return null;
};

export const resolveLocalSelectionBox = (shapeProps, groupNode = null) => {
    if (groupNode && typeof groupNode.getClientRect === 'function') {
        try {
            const rect = groupNode.getClientRect({ relativeTo: groupNode, skipShadow: true });
            if (rect && Number.isFinite(rect.width) && rect.width > 0 && Number.isFinite(rect.height) && rect.height > 0) {
                return {
                    x: Number.isFinite(rect.x) ? rect.x : 0,
                    y: Number.isFinite(rect.y) ? rect.y : 0,
                    width: rect.width,
                    height: rect.height,
                };
            }
        } catch (err) {
            // Fall through to attribute-derived dimensions when node is not yet attached.
        }
    }
    const children = shapeProps && shapeProps.moduleJson && Array.isArray(shapeProps.moduleJson.children)
        ? shapeProps.moduleJson.children
        : [];
    const first = children[0] && children[0].attrs ? children[0].attrs : {};
    const width = Number(first.width) || Number(shapeProps && shapeProps.width) || 0;
    const height = Number(first.height) || Number(shapeProps && shapeProps.height) || 0;
    if (width <= 0 || height <= 0) return null;
    return {
        x: Number.isFinite(Number(first.x)) ? Number(first.x) : 0,
        y: Number.isFinite(Number(first.y)) ? Number(first.y) : 0,
        width,
        height,
    };
};

export const buildPromotedRectStyle = (attrs = {}, width = 100, height = 60) => {
    const sw = Number.isFinite(Number(attrs.strokeWidth)) && Number(attrs.strokeWidth) > 0 ? Number(attrs.strokeWidth) : 0;
    let background = attrs.fill || 'transparent';
    const stops = Array.isArray(attrs.fillLinearGradientColorStops) ? attrs.fillLinearGradientColorStops : null;
    if (stops && stops.length >= 4) {
        const startX = Number(attrs.fillLinearGradientStartPoint && attrs.fillLinearGradientStartPoint.x) || 0;
        const startY = Number(attrs.fillLinearGradientStartPoint && attrs.fillLinearGradientStartPoint.y) || 0;
        const endX = Number(attrs.fillLinearGradientEndPoint && attrs.fillLinearGradientEndPoint.x) || width;
        const endY = Number(attrs.fillLinearGradientEndPoint && attrs.fillLinearGradientEndPoint.y) || 0;
        const angleDeg = Math.round(((Math.atan2(endY - startY, endX - startX) * 180) / Math.PI) + 90);
        const parts = [];
        for (let idx = 0; idx + 1 < stops.length; idx += 2) {
            const pct = Math.max(0, Math.min(100, Math.round(Number(stops[idx]) * 100)));
            parts.push(`${stops[idx + 1]} ${pct}%`);
        }
        if (parts.length >= 2) {
            background = `linear-gradient(${angleDeg}deg, ${parts.join(', ')})`;
        }
    }
    return {
        width,
        height,
        boxSizing: 'border-box',
        background,
        border: sw > 0 && attrs.stroke ? `${sw}px solid ${attrs.stroke}` : 'none',
        borderRadius: Array.isArray(attrs.cornerRadius)
            ? attrs.cornerRadius.map((r) => `${r}px`).join(' ')
            : (attrs.cornerRadius ? `${attrs.cornerRadius}px` : 0),
        opacity: attrs.opacity !== undefined ? attrs.opacity : 1,
    };
};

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
