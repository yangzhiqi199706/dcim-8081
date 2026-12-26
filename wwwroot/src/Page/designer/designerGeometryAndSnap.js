import Konva from 'konva';
import { isMicroModule3DShape } from '../MicroModule3D/model';

export const SNAP_GUIDE_OFFSET = 24;
export const ZOOM_MIN_PERCENT = 10;
export const ZOOM_MAX_PERCENT = 300;
export const ZOOM_WHEEL_STEP_PERCENT = 10;

export const normalizeStageSize = (value, fallback) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return fallback;
    }
    return Math.round(parsed);
};

export const collectMicroModuleUids = (shapes) => {
    const used = new Set();
    (Array.isArray(shapes) ? shapes : []).forEach((shape) => {
        if (!isMicroModule3DShape(shape)) return;
        const cfg = shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.microModule3D;
        if (!cfg || !cfg.rows || typeof cfg.rows !== 'object') return;
        ['A', 'B'].forEach((rk) => {
            if (Array.isArray(cfg.rows[rk])) {
                cfg.rows[rk].forEach((item) => {
                    if (item && typeof item.uid === 'string' && item.uid.trim()) {
                        used.add(item.uid.trim());
                    }
                });
            }
        });
    });
    return used;
};

export const getBoundedDragPositionForStage = (stageWidth, stageHeight, metrics, x, y) => {
    if (!metrics) {
        return { x, y };
    }
    const maxX = Math.max(0, stageWidth - metrics.width);
    const maxY = Math.max(0, stageHeight - metrics.height);
    return {
        x: Math.min(Math.max(0, x), maxX),
        y: Math.min(Math.max(0, y), maxY),
    };
};

export const getBoundedTransformerBoxForStage = (stageWidth, stageHeight, oldBox, newBox) => {
    if (!newBox) return oldBox;
    if (newBox.width < 5 || newBox.height < 5) {
        return oldBox;
    }
    const nextBox = { ...newBox };
    if (nextBox.x < 0) {
        nextBox.width += nextBox.x;
        nextBox.x = 0;
    }
    if (nextBox.y < 0) {
        nextBox.height += nextBox.y;
        nextBox.y = 0;
    }
    if (nextBox.x + nextBox.width > stageWidth) {
        nextBox.width = stageWidth - nextBox.x;
    }
    if (nextBox.y + nextBox.height > stageHeight) {
        nextBox.height = stageHeight - nextBox.y;
    }
    if (nextBox.width < 5 || nextBox.height < 5) {
        return oldBox;
    }
    return nextBox;
};

export const getShapeRenderMetrics = (shape, stageNode) => {
    if (!shape || !shape.moduleJson || !shape.moduleJson.children || shape.moduleJson.children.length === 0) return null;
    if (stageNode && typeof stageNode.getClientRect === 'function') {
        try {
            const stage = typeof stageNode.getStage === 'function' ? stageNode.getStage() : null;
            const rect = stageNode.getClientRect({
                relativeTo: stage || undefined,
                skipShadow: true,
                skipStroke: false,
            });
            if (rect && rect.width > 0 && rect.height > 0) {
                return {
                    x: rect.x,
                    y: rect.y,
                    width: rect.width,
                    height: rect.height,
                    left: rect.x,
                    centerX: rect.x + rect.width / 2,
                    right: rect.x + rect.width,
                    top: rect.y,
                    centerY: rect.y + rect.height / 2,
                    bottom: rect.y + rect.height,
                };
            }
        } catch (e) {
            // Fall through to attribute-based bounding box fallback.
        }
    }
    const groupAttr = shape.moduleJson.children[0].attrs || {};
    const groupName = groupAttr.name;
    let width = shape.width || shape.moduleJson.width || 0;
    let height = shape.height || shape.moduleJson.height || 0;
    let borderWidth = Number(groupAttr.strokeWidth || 0);
    if (groupName === 'rectBackground' && shape.moduleJson.children[3] && shape.moduleJson.children[3].attrs) {
        const rectAttrs = shape.moduleJson.children[3].attrs;
        width = rectAttrs.width || width;
        height = rectAttrs.height || height;
        borderWidth = Number(rectAttrs.strokeWidth || borderWidth || 0);
    } else {
        if (groupAttr.width) width = groupAttr.width;
        if (groupAttr.height) height = groupAttr.height;
    }
    const scaleX = shape.scaleX || 1;
    const scaleY = shape.scaleY || 1;
    let actualWidth = width * scaleX;
    let actualHeight = height * scaleY;
    if (groupName === 'myShape' || groupName === 'buttonRect' || groupName === 'rectBackground') {
        actualWidth += borderWidth * scaleX;
        actualHeight += borderWidth * scaleY;
    }
    const x = Number(shape.x || 0);
    const y = Number(shape.y || 0);
    return {
        x,
        y,
        width: actualWidth,
        height: actualHeight,
        left: x,
        centerX: x + actualWidth / 2,
        right: x + actualWidth,
        top: y,
        centerY: y + actualHeight / 2,
        bottom: y + actualHeight,
    };
};

export const buildStageGuideCandidates = (stageWidth, stageHeight) => ({
    vertical: [0, stageWidth / 2, stageWidth],
    horizontal: [0, stageHeight / 2, stageHeight],
});

export const buildGroupMetricsForShapes = (stage, shapes, ids, positionMap = null) => {
    if (!Array.isArray(ids) || ids.length === 0) return null;
    const metricsList = ids.map((id) => {
        const shape = (shapes || []).find((item) => item.id === id);
        if (!shape) return null;
        const stageNode = stage ? stage.findOne('#' + id) : null;
        const positionOverride = positionMap && positionMap[id] ? positionMap[id] : null;
        return getShapeRenderMetrics(
            positionOverride ? { ...shape, x: positionOverride.x, y: positionOverride.y } : shape,
            stageNode,
        );
    }).filter(Boolean);
    if (metricsList.length === 0) return null;
    const left = Math.min(...metricsList.map((item) => item.left));
    const top = Math.min(...metricsList.map((item) => item.top));
    const right = Math.max(...metricsList.map((item) => item.right));
    const bottom = Math.max(...metricsList.map((item) => item.bottom));
    return {
        x: left,
        y: top,
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        centerX: left + (right - left) / 2,
        centerY: top + (bottom - top) / 2,
    };
};

export const buildAlignmentUnitsForShapes = (stage, shapes, ids, getShapeGroupId) => {
    if (!Array.isArray(ids) || ids.length === 0) return [];
    const units = [];
    const visited = new Set();
    ids.forEach((id) => {
        if (visited.has(id)) return;
        const shape = (shapes || []).find((item) => item.id === id);
        if (!shape) return;
        const groupId = getShapeGroupId(shape);
        if (groupId) {
            const memberIds = ids.filter((selectedId) => getShapeGroupId(selectedId) === groupId);
            memberIds.forEach((memberId) => visited.add(memberId));
            const metrics = buildGroupMetricsForShapes(stage, shapes, memberIds);
            if (metrics) {
                units.push({ key: groupId, memberIds, metrics, isGroup: true });
            }
            return;
        }
        visited.add(id);
        const stageNode = stage ? stage.findOne('#' + id) : null;
        const metrics = getShapeRenderMetrics(shape, stageNode);
        if (metrics) {
            units.push({ key: id, memberIds: [id], metrics, isGroup: false });
        }
    });
    return units;
};

export const getDistributedUnitTargets = (units, axis) => {
    if (!Array.isArray(units) || units.length === 0) return {};
    if (units.length === 1) {
        return { [units[0].key]: axis === 'x' ? units[0].metrics.x : units[0].metrics.y };
    }
    const sortedUnits = [...units].sort((a, b) => (
        axis === 'x' ? a.metrics.x - b.metrics.x : a.metrics.y - b.metrics.y
    ));
    const firstUnit = sortedUnits[0];
    const lastUnit = sortedUnits[sortedUnits.length - 1];
    const start = axis === 'x' ? firstUnit.metrics.x : firstUnit.metrics.y;
    const end = axis === 'x'
        ? lastUnit.metrics.x + lastUnit.metrics.width
        : lastUnit.metrics.y + lastUnit.metrics.height;
    const totalSize = sortedUnits.reduce(
        (sum, unit) => sum + (axis === 'x' ? unit.metrics.width : unit.metrics.height),
        0,
    );
    const gap = sortedUnits.length > 1 ? (end - start - totalSize) / (sortedUnits.length - 1) : 0;
    const targets = {};
    let cursor = start;
    sortedUnits.forEach((unit) => {
        targets[unit.key] = cursor;
        cursor += (axis === 'x' ? unit.metrics.width : unit.metrics.height) + gap;
    });
    return targets;
};

export const buildGuideCandidatesForStage = (stage, shapes, stageWidth, stageHeight, excludeIds = []) => {
    const excluded = new Set(excludeIds);
    const candidates = { vertical: [], horizontal: [] };
    (shapes || []).forEach((shape) => {
        if (!shape || excluded.has(shape.id)) return;
        const stageNode = stage ? stage.findOne('#' + shape.id) : null;
        const metrics = getShapeRenderMetrics(shape, stageNode);
        if (!metrics) return;
        candidates.vertical.push({ value: metrics.left, top: metrics.top, bottom: metrics.bottom });
        candidates.vertical.push({ value: metrics.centerX, top: metrics.top, bottom: metrics.bottom });
        candidates.vertical.push({ value: metrics.right, top: metrics.top, bottom: metrics.bottom });
        candidates.horizontal.push({ value: metrics.top, left: metrics.left, right: metrics.right });
        candidates.horizontal.push({ value: metrics.centerY, left: metrics.left, right: metrics.right });
        candidates.horizontal.push({ value: metrics.bottom, left: metrics.left, right: metrics.right });
    });
    const stageGuides = buildStageGuideCandidates(stageWidth, stageHeight);
    stageGuides.vertical.forEach((value) => candidates.vertical.push({ value, top: 0, bottom: stageHeight }));
    stageGuides.horizontal.push(
        ...stageGuides.horizontal.map((value) => ({ value, left: 0, right: stageWidth }))
    );
    return candidates;
};

export const getBestSnapMatch = (edges, guideCandidates, axis, snapThreshold) => {
    let bestMatch = null;
    edges.forEach((edge) => {
        guideCandidates.forEach((guide) => {
            const distance = Math.abs(edge.value - guide.value);
            if (distance > snapThreshold) return;
            if (!bestMatch || distance < bestMatch.distance) {
                bestMatch = { axis, edge, guide, distance };
            }
        });
    });
    return bestMatch;
};

export const computeSnappedMetrics = (metrics, candidates, snapThreshold) => {
    const verticalEdges = [
        { type: 'left', value: metrics.left },
        { type: 'centerX', value: metrics.centerX },
        { type: 'right', value: metrics.right },
    ];
    const horizontalEdges = [
        { type: 'top', value: metrics.top },
        { type: 'centerY', value: metrics.centerY },
        { type: 'bottom', value: metrics.bottom },
    ];
    const matchX = getBestSnapMatch(verticalEdges, candidates.vertical, 'x', snapThreshold);
    const matchY = getBestSnapMatch(horizontalEdges, candidates.horizontal, 'y', snapThreshold);
    let snappedX = metrics.x;
    let snappedY = metrics.y;
    if (matchX) snappedX += matchX.guide.value - matchX.edge.value;
    if (matchY) snappedY += matchY.guide.value - matchY.edge.value;
    const nextMetrics = {
        ...metrics,
        x: snappedX,
        y: snappedY,
        left: snappedX,
        right: snappedX + metrics.width,
        top: snappedY,
        bottom: snappedY + metrics.height,
        centerX: snappedX + metrics.width / 2,
        centerY: snappedY + metrics.height / 2,
    };
    return { matchX, matchY, snappedMetrics: nextMetrics };
};

export const buildSnapGuideLineForStage = (snapX, snapY, metrics, matchX, matchY, stageWidth, stageHeight) => ({
    vertical: matchX ? {
        x: snapX,
        y1: Math.min(metrics.top, matchX.guide.top) - SNAP_GUIDE_OFFSET,
        y2: Math.max(metrics.bottom, matchX.guide.bottom) + SNAP_GUIDE_OFFSET,
        isStageGuide: matchX.guide.top === 0 && matchX.guide.bottom === stageHeight,
    } : null,
    horizontal: matchY ? {
        y: snapY,
        x1: Math.min(metrics.left, matchY.guide.left) - SNAP_GUIDE_OFFSET,
        x2: Math.max(metrics.right, matchY.guide.right) + SNAP_GUIDE_OFFSET,
        isStageGuide: matchY.guide.left === 0 && matchY.guide.right === stageWidth,
    } : null,
});

export const updateSnapGuideNodes = ({
    guideData,
    stage,
    vNode,
    hNode,
    vDom,
    hDom,
}) => {
    const sx = stage && typeof stage.scaleX === 'function' ? (stage.scaleX() || 1) : 1;
    const sy = stage && typeof stage.scaleY === 'function' ? (stage.scaleY() || 1) : 1;
    if (vNode) {
        const g = guideData && guideData.vertical;
        if (g) {
            vNode.setAttrs({
                visible: true,
                points: [g.x, g.y1, g.x, g.y2],
                stroke: g.isStageGuide ? '#fa8c16' : '#148cf1',
                strokeWidth: g.isStageGuide ? 2 : 1,
                dash: g.isStageGuide ? [10, 6] : [6, 4],
                shadowColor: g.isStageGuide ? '#fa8c16' : '#148cf1',
                shadowBlur: g.isStageGuide ? 4 : 2,
            });
        } else {
            vNode.setAttrs({ visible: false });
        }
        const layer = vNode.getLayer && vNode.getLayer();
        if (layer) layer.batchDraw();
    }
    if (vDom) {
        const g = guideData && guideData.vertical;
        if (g) {
            const top = Math.min(g.y1, g.y2) * sy;
            const height = Math.abs(g.y2 - g.y1) * sy;
            const color = g.isStageGuide ? '#fa8c16' : '#148cf1';
            vDom.style.display = 'block';
            vDom.style.left = `${g.x * sx}px`;
            vDom.style.top = `${top}px`;
            vDom.style.height = `${height}px`;
            vDom.style.borderLeft = `${g.isStageGuide ? 2 : 1}px dashed ${color}`;
        } else {
            vDom.style.display = 'none';
        }
    }
    if (hNode) {
        const g = guideData && guideData.horizontal;
        if (g) {
            hNode.setAttrs({
                visible: true,
                points: [g.x1, g.y, g.x2, g.y],
                stroke: g.isStageGuide ? '#fa8c16' : '#148cf1',
                strokeWidth: g.isStageGuide ? 2 : 1,
                dash: g.isStageGuide ? [10, 6] : [6, 4],
                shadowColor: g.isStageGuide ? '#fa8c16' : '#148cf1',
                shadowBlur: g.isStageGuide ? 4 : 2,
            });
        } else {
            hNode.setAttrs({ visible: false });
        }
        const layer = hNode.getLayer && hNode.getLayer();
        if (layer) layer.batchDraw();
    }
    if (hDom) {
        const g = guideData && guideData.horizontal;
        if (g) {
            const left = Math.min(g.x1, g.x2) * sx;
            const width = Math.abs(g.x2 - g.x1) * sx;
            const color = g.isStageGuide ? '#fa8c16' : '#148cf1';
            hDom.style.display = 'block';
            hDom.style.left = `${left}px`;
            hDom.style.top = `${g.y * sy}px`;
            hDom.style.width = `${width}px`;
            hDom.style.borderTop = `${g.isStageGuide ? 2 : 1}px dashed ${color}`;
        } else {
            hDom.style.display = 'none';
        }
    }
};

export const syncSelectionMarqueeRect = ({
    type,
    node,
    domNode,
    stage,
    selectionState,
}) => {
    if (!node) return;
    const sx = stage && typeof stage.scaleX === 'function' ? (stage.scaleX() || 1) : 1;
    const sy = stage && typeof stage.scaleY === 'function' ? (stage.scaleY() || 1) : 1;
    if (type) {
        node.setAttrs({
            visible: false,
            x: 0,
            y: 0,
            width: 0,
            height: 0,
        });
        selectionState.visible = false;
        selectionState.x1 = 0;
        selectionState.x2 = 0;
        selectionState.y1 = 0;
        selectionState.y2 = 0;
        if (domNode) domNode.style.display = 'none';
    } else {
        const rx = Math.min(selectionState.x1, selectionState.x2);
        const ry = Math.min(selectionState.y1, selectionState.y2);
        const rw = Math.abs(selectionState.x1 - selectionState.x2);
        const rh = Math.abs(selectionState.y1 - selectionState.y2);
        node.setAttrs({
            visible: selectionState.visible,
            x: rx,
            y: ry,
            width: rw,
            height: rh,
            fill: 'rgba(0, 161, 255, 0.3)',
        });
        if (domNode) {
            if (selectionState.visible && (rw > 0 || rh > 0)) {
                domNode.style.display = 'block';
                domNode.style.left = `${rx * sx}px`;
                domNode.style.top = `${ry * sy}px`;
                domNode.style.width = `${rw * sx}px`;
                domNode.style.height = `${rh * sy}px`;
            } else {
                domNode.style.display = 'none';
            }
        }
    }
    node.getLayer().batchDraw();
};

export const collectMarqueeIntersectingIds = (layer, selBox, shapes, unlockedOnly = true) => {
    if (!layer || !selBox) return [];
    const unlockedIdSet = unlockedOnly
        ? new Set((shapes || []).filter((s) => s && s.draggable !== false).map((s) => s.id))
        : null;
    const matchedIds = [];
    layer.find('.group').forEach((elementNode) => {
        const elBox = elementNode.getClientRect();
        if (Konva.Util.haveIntersection(selBox, elBox)) {
            const sid = elementNode.attrs.id;
            if (!unlockedIdSet || unlockedIdSet.has(sid)) {
                matchedIds.push(sid);
            }
        }
    });
    return matchedIds;
};
