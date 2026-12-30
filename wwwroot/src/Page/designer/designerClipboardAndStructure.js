import { t } from '../../i18n';
import {
    isMicroModule3DModuleJson,
    rekeyMicroModule3DShape,
} from '../MicroModule3D/model';
import { collectMicroModuleUids } from './designerGeometryAndSnap';

export const PAGE_DESIGNER_CLIPBOARD_KEY = 'page_designer_clipboard_v1';

export const createDerivedGroupId = (sourceGroupId) => {
    if (!sourceGroupId) return null;
    return `group_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
};

export const getStructureItemLabel = (shape, index = 0) => {
    if (!shape || !shape.moduleJson) return `${t('designer.element')} ${index + 1}`;
    const firstChild = shape.moduleJson.children && shape.moduleJson.children[0] ? shape.moduleJson.children[0] : null;
    const attrs = firstChild && firstChild.attrs ? firstChild.attrs : {};
    if (firstChild && firstChild.className === 'leakRope') return t(shape.moduleJson.attrs && shape.moduleJson.attrs.leakRope && shape.moduleJson.attrs.leakRope.sections !== undefined ? 'rope.locating' : 'rope.title');
    return attrs.text || attrs.name || (firstChild && firstChild.className) || `${t('designer.element')} ${index + 1}`;
};

export const buildInterfaceStructure = (images) => {
    const groupMap = {};
    const singles = [];
    (images || []).forEach((shape, index) => {
        if (!shape || !shape.moduleJson || shape.id === undefined || shape.id === null || shape.id === '') return;
        const item = {
            id: shape.id,
            label: getStructureItemLabel(shape, index),
            groupId: shape.groupId || '',
            shape,
        };
        if (shape.groupId) {
            if (!groupMap[shape.groupId]) {
                groupMap[shape.groupId] = {
                    groupId: shape.groupId,
                    label: `${t('designer.groupPrefix')} ${Object.keys(groupMap).length + 1}`,
                    members: [],
                };
            }
            groupMap[shape.groupId].members.push(item);
        } else {
            singles.push(item);
        }
    });
    return { singles, groups: Object.values(groupMap) };
};

export const scrollCanvasToTargetIds = (stage, scroller, targetIds) => {
    if (!stage || !scroller || !Array.isArray(targetIds) || targetIds.length === 0) return;
    const rects = targetIds
        .map((id) => stage.findOne('#' + id))
        .filter(Boolean)
        .map((node) => node.getClientRect());
    if (rects.length === 0) return;
    const left = Math.min(...rects.map((rect) => rect.x));
    const top = Math.min(...rects.map((rect) => rect.y));
    const right = Math.max(...rects.map((rect) => rect.x + rect.width));
    const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
    const padding = 40;
    const targetScrollLeft = Math.max(0, left - padding);
    const targetScrollTop = Math.max(0, top - padding);
    if (left < scroller.scrollLeft || right > scroller.scrollLeft + scroller.clientWidth) {
        scroller.scrollLeft = targetScrollLeft;
    }
    if (top < scroller.scrollTop || bottom > scroller.scrollTop + scroller.clientHeight) {
        scroller.scrollTop = targetScrollTop;
    }
};

export const writeDesignerClipboard = (shapes, sourcePageId, sourcePageToken) => {
    const payload = {
        type: 'page-elements',
        copiedAt: Date.now(),
        sourcePageId,
        sourcePageToken,
        elements: JSON.parse(JSON.stringify(shapes || [])),
    };
    try {
        localStorage.setItem(PAGE_DESIGNER_CLIPBOARD_KEY, JSON.stringify(payload));
    } catch (e) {
        // Ignore localStorage quota errors.
    }
};

export const readDesignerClipboard = () => {
    try {
        const raw = localStorage.getItem(PAGE_DESIGNER_CLIPBOARD_KEY);
        if (!raw) return null;
        const payload = JSON.parse(raw);
        if (!payload || payload.type !== 'page-elements' || !Array.isArray(payload.elements)) return null;
        return payload;
    } catch (error) {
        return null;
    }
};

export const getClipboardBoundsSimple = (elements) => {
    if (!Array.isArray(elements) || elements.length === 0) return null;
    const xs = [];
    const ys = [];
    const xs2 = [];
    const ys2 = [];
    elements.forEach((s) => {
        const x = Number(s.x || 0);
        const y = Number(s.y || 0);
        const w = Number((s.moduleJson && s.moduleJson.width) || s.width || 0);
        const h = Number((s.moduleJson && s.moduleJson.height) || s.height || 0);
        xs.push(x);
        ys.push(y);
        xs2.push(x + w);
        ys2.push(y + h);
    });
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    const right = Math.max(...xs2);
    const bottom = Math.max(...ys2);
    return { left, top, right, bottom, centerX: (left + right) / 2, centerY: (top + bottom) / 2 };
};

export const buildPastedShapesFromClipboard = ({
    payload,
    currentImages,
    currentPageToken,
    savePageId,
    viewportCenter,
}) => {
    const groupIdMap = {};
    const pastedIds = [];
    const nextImages = JSON.parse(JSON.stringify(currentImages || []));
    const clipboardBounds = getClipboardBoundsSimple(payload.elements);
    let isCrossPagePaste = false;
    if (payload.sourcePageToken && payload.sourcePageToken !== currentPageToken) {
        isCrossPagePaste = true;
    } else if (!payload.sourcePageToken && payload.sourcePageId && String(payload.sourcePageId) !== String(savePageId)) {
        isCrossPagePaste = true;
    }
    const offsetX = isCrossPagePaste ? 0 : (clipboardBounds ? (viewportCenter.x - clipboardBounds.centerX + 8) : 8);
    const offsetY = isCrossPagePaste ? 0 : (clipboardBounds ? (viewportCenter.y - clipboardBounds.centerY + 8) : 8);

    payload.elements.forEach((shape, index) => {
        const newId = `${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`;
        let nextGroupId = shape.groupId || null;
        if (shape.groupId) {
            if (!groupIdMap[shape.groupId]) {
                groupIdMap[shape.groupId] = createDerivedGroupId(shape.groupId);
            }
            nextGroupId = groupIdMap[shape.groupId];
        }
        const nextShape = rekeyMicroModule3DShape({
            ...shape,
            id: newId,
            x: Number(shape.x || 0) + offsetX,
            y: Number(shape.y || 0) + offsetY,
            groupId: nextGroupId,
        });
        pastedIds.push(newId);
        nextImages.push(nextShape);
    });

    return { nextImages, pastedIds };
};

export const createDroppedComponentShape = ({
    pointer,
    stageDimensions,
    dragUrl,
    dragAttrs,
    existingShapes,
}) => {
    const eleId = parseInt(new Date().getTime(), 10).toString();
    const scaleX = Number(stageDimensions && stageDimensions.scalex) || 1;
    const scaleY = Number(stageDimensions && stageDimensions.scaley) || scaleX;
    const newX = pointer.x / scaleX;
    const newY = pointer.y / scaleY;
    const clonedModuleJson = JSON.parse(JSON.stringify(dragAttrs));
    let shape = {
        x: newX,
        y: newY,
        src: dragUrl,
        moduleJson: clonedModuleJson,
        id: eleId,
        draggable: true,
        time: new Date().toLocaleString(),
        width: clonedModuleJson.width,
        height: clonedModuleJson.height,
    };
    if (isMicroModule3DModuleJson(clonedModuleJson)) {
        const usedUids = collectMicroModuleUids(existingShapes);
        const cfg = clonedModuleJson.attrs && clonedModuleJson.attrs.microModule3D;
        const hasCollision = Boolean(
            cfg
            && cfg.rows
            && ['A', 'B'].some((rk) => (
                Array.isArray(cfg.rows[rk])
                && cfg.rows[rk].some((item) => item && usedUids.has(String(item.uid || '').trim()))
            ))
        );
        if (hasCollision) {
            shape = rekeyMicroModule3DShape(shape);
        }
    }
    return shape;
};
