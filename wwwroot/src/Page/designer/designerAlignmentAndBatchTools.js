import { t } from '../../i18n';
import { isTechCanvasBackground } from '../industrialWidgets';
import { normalizeStageForPersistence, resolveLogicalStageSize } from '../stagePersistence';
import { rekeyMicroModule3DShape } from '../MicroModule3D/model';
import { getDistributedUnitTargets } from './designerGeometryAndSnap';

export const isReplaceableTextChild = (child) => {
    if (!child || child.className !== 'Text') return false;
    const name = child.attrs && child.attrs.name;
    return name === 'description' || name === 'complexTextValue';
};

export const collectSingleDistinctSelectionText = (shapes, ids) => {
    const candidates = (shapes || []).filter((shape) => ids.includes(shape.id));
    const eligible = candidates.filter((shape) => {
        const children = shape && shape.moduleJson && shape.moduleJson.children;
        return Array.isArray(children) && children.some(isReplaceableTextChild);
    });
    if (eligible.length === 0) {
        return { hasTargets: false, prefill: '' };
    }
    const seen = new Set();
    eligible.forEach((shape) => {
        shape.moduleJson.children.forEach((child) => {
            if (!isReplaceableTextChild(child)) return;
            const raw = child.attrs && child.attrs.text;
            if (typeof raw === 'string') seen.add(raw);
        });
    });
    return {
        hasTargets: true,
        prefill: seen.size === 1 ? (Array.from(seen)[0] || '') : '',
    };
};

export const replaceTextInSelectedShapes = (shapes, ids, findStr, replaceStr) => {
    if (typeof findStr !== 'string' || findStr.length === 0 || !Array.isArray(ids) || ids.length === 0) {
        return { changed: 0, shapes };
    }
    let changed = 0;
    const next = (shapes || []).map((shape) => {
        if (!ids.includes(shape.id)) return shape;
        const children = shape && shape.moduleJson && shape.moduleJson.children;
        if (!Array.isArray(children)) return shape;
        let touched = false;
        const newChildren = children.map((child) => {
            if (!isReplaceableTextChild(child)) return child;
            const raw = child.attrs && child.attrs.text;
            if (typeof raw !== 'string' || raw.indexOf(findStr) === -1) return child;
            touched = true;
            changed += 1;
            const updated = raw.split(findStr).join(replaceStr || '');
            return {
                ...child,
                attrs: { ...child.attrs, text: updated },
            };
        });
        if (!touched) return shape;
        return {
            ...shape,
            moduleJson: { ...shape.moduleJson, children: newChildren },
        };
    });
    return { changed, shapes: next };
};

export const serializeStageJsonForPersistence = ({
    rawStageJson,
    safeStageWidth,
    safeStageHeight,
    shapes,
    backgroundImage,
    alarmCatch,
}) => {
    let newjson;
    try {
        newjson = normalizeStageForPersistence(JSON.parse(rawStageJson), safeStageWidth, safeStageHeight);
    } catch (e) {
        return '';
    }
    const shapeMap = {};
    (shapes || []).forEach((shape) => {
        if (shape && shape.id !== undefined) shapeMap[shape.id] = shape;
    });
    if (newjson && newjson.children && newjson.children[0] && Array.isArray(newjson.children[0].children)) {
        newjson.children[0].children = newjson.children[0].children.filter((element) => (
            element && element.attrs && (
                element.attrs.id === 'canvasBackground'
                || Boolean(shapeMap[element.attrs.id])
            )
        ));
        newjson.children[0].children.forEach((element) => {
            if (element.attrs.id === 'canvasBackground') {
                if (isTechCanvasBackground(backgroundImage)) {
                    element.attrs.fill = backgroundImage;
                    delete element.attrs.fillPatternImage;
                } else if (backgroundImage && backgroundImage.indexOf('#') === -1) {
                    if (backgroundImage.indexOf('/public/') > 0) {
                        element.attrs.fillPatternImage = backgroundImage.split('/public/')[1];
                    } else {
                        element.attrs.fillPatternImage = backgroundImage;
                    }
                }
                element.attrs.alarmCatch = alarmCatch;
                return;
            }
            const currentShape = shapeMap[element.attrs.id];
            if (currentShape) {
                element.attrs = JSON.parse(JSON.stringify(currentShape));
            }
        });
    }
    return JSON.stringify(newjson);
};

export const parseStagePagePayload = (dragAttrs, rekeyInstances = false) => {
    const tplimages = [];
    let dargJson = null;
    if (typeof dragAttrs === 'string' && dragAttrs.indexOf('{') > -1) {
        try {
            dargJson = JSON.parse(JSON.parse(dragAttrs));
        } catch (e) {
            try {
                dargJson = JSON.parse(dragAttrs);
            } catch (e2) {
                dargJson = null;
            }
        }
    } else if (dragAttrs && typeof dragAttrs === 'object' && dragAttrs.className === 'Stage') {
        dargJson = dragAttrs;
    }

    const hasRawContent = typeof dragAttrs === 'string' && dragAttrs.trim() !== '';
    if (dargJson && dargJson.children && dargJson.children[0] && dargJson.children[0].children) {
        const logicalStageSize = resolveLogicalStageSize(dargJson);
        let backgroundImage = null;
        let alarmCatch = '1';
        dargJson.children[0].children.forEach((element) => {
            if (!element || !element.attrs) return;
            if (element.attrs.id !== 'canvasBackground') {
                if (element.attrs.moduleJson) {
                    const loadedAttr = JSON.parse(JSON.stringify(element.attrs));
                    tplimages.push(rekeyInstances ? rekeyMicroModule3DShape(loadedAttr) : loadedAttr);
                }
            } else {
                if (element.attrs.fillPatternImage) {
                    if (element.attrs.fillPatternImage.indexOf('/public/') > 0) {
                        backgroundImage = element.attrs.fillPatternImage.split('/public/')[1];
                    } else {
                        backgroundImage = element.attrs.fillPatternImage;
                    }
                } else {
                    backgroundImage = element.attrs.fill;
                }
                if (element.attrs.alarmCatch) {
                    alarmCatch = element.attrs.alarmCatch;
                }
            }
        });
        return {
            ok: true,
            hasRawContent,
            logicalStageSize,
            backgroundImage,
            alarmCatch,
            shapes: tplimages,
        };
    }

    return {
        ok: false,
        hasRawContent,
        logicalStageSize: null,
        backgroundImage: null,
        alarmCatch: '1',
        shapes: [],
    };
};

export const buildPagedevReplacementOptions = (sourceShapes, devList, useSlaveId) => {
    const pagedev = [];
    (sourceShapes || []).forEach((shapeProps) => {
        if (shapeProps && shapeProps.moduleJson && shapeProps.moduleJson.attrs && shapeProps.moduleJson.attrs.dataKey) {
            const dataKey = shapeProps.moduleJson.attrs.dataKey;
            if (dataKey && dataKey.length === 1) {
                dataKey.forEach((el) => {
                    if (el && (el.key || el.deveventskey)) {
                        const currentKey = el.key || el.deveventskey;
                        const currentKeyStr = String(currentKey);
                        const findpagedevindex = pagedev.findIndex((v) => String(v.value) === currentKeyStr);
                        if (findpagedevindex === -1) {
                            const finddevindex = devList.findIndex((v) => String(v.value) === currentKeyStr);
                            if (finddevindex === -1) {
                                const finddevonlyindex = useSlaveId ? devList.findIndex((v) => String(v.onlyCode) === currentKeyStr) : -1;
                                if (finddevonlyindex !== -1) {
                                    pagedev.push({
                                        value: devList[finddevonlyindex].onlyCode,
                                        label: devList[finddevonlyindex].label,
                                        code: devList[finddevonlyindex].code,
                                        codeName: devList[finddevonlyindex].codeName,
                                        children: devList,
                                    });
                                }
                            } else {
                                pagedev.push({
                                    value: currentKey,
                                    label: devList[finddevindex].label,
                                    code: devList[finddevindex].code,
                                    codeName: devList[finddevindex].codeName,
                                    children: devList,
                                });
                            }
                        }
                    }
                });
            }
        }
    });
    return pagedev;
};

export const buildDmPageCascaderOptions = (rows) => {
    const options = [{
        value: '0',
        label: t('auto.k0360'),
    }];
    if (Array.isArray(rows)) {
        rows.forEach((el) => {
            const firstop = {
                value: el.id,
                label: el.PageName,
            };
            if (Array.isArray(el.children) && el.children.length !== 0) {
                firstop.children = [];
                el.children.forEach((childEl) => {
                    const secop = {
                        value: childEl.id,
                        label: childEl.PageName,
                    };
                    if (Array.isArray(childEl.children) && childEl.children.length !== 0) {
                        secop.children = [];
                        childEl.children.forEach((grandChildEl) => {
                            secop.children.push({
                                value: grandChildEl.id,
                                label: grandChildEl.PageName,
                            });
                        });
                    }
                    firstop.children.push(secop);
                });
            }
            options.push(firstop);
        });
    }
    return options;
};

export const computeMultiToolTransform = ({
    type,
    images,
    unlockedSelectedIds,
    alignmentUnits,
    createDerivedGroupId,
}) => {
    const anchorMetrics = alignmentUnits[0].metrics;
    const xl = anchorMetrics.x;
    const xr = anchorMetrics.x + anchorMetrics.width;
    const yt = anchorMetrics.y;
    const yb = anchorMetrics.y + anchorMetrics.height;
    const xr2 = anchorMetrics.x + anchorMetrics.width / 2;
    const yt2 = anchorMetrics.y + anchorMetrics.height / 2;

    let maxh = 0;
    let maxw = 0;
    if (type.indexOf('equal') >= 0) {
        alignmentUnits.forEach((unit) => {
            if (maxh < unit.metrics.height) maxh = unit.metrics.height;
            if (maxw < unit.metrics.width) maxw = unit.metrics.width;
        });
    }

    let orderedUnitKeys = [];
    if (type === 'equallevel') {
        orderedUnitKeys = [...alignmentUnits].sort((a, b) => a.metrics.x - b.metrics.x).map((u) => u.key);
    } else if (type === 'equalvertical') {
        orderedUnitKeys = [...alignmentUnits].sort((a, b) => a.metrics.y - b.metrics.y).map((u) => u.key);
    } else {
        orderedUnitKeys = alignmentUnits.map((u) => u.key);
    }

    const equalLevelTargets = type === 'equallevel' ? getDistributedUnitTargets(alignmentUnits, 'x') : {};
    const equalVerticalTargets = type === 'equalvertical' ? getDistributedUnitTargets(alignmentUnits, 'y') : {};

    const copyGroupIdMap = {};
    if (type === 'copys') {
        unlockedSelectedIds.forEach((sid) => {
            const src = (images || []).find((img) => img.id === sid);
            if (src && src.groupId && !copyGroupIdMap[src.groupId]) {
                copyGroupIdMap[src.groupId] = createDerivedGroupId(src.groupId);
            }
        });
    }

    const unitMap = {};
    alignmentUnits.forEach((u) => { unitMap[u.key] = u; });

    const copyids = [];
    const nextImages = JSON.parse(JSON.stringify(images || []));

    orderedUnitKeys.forEach((unitKey) => {
        const unit = unitMap[unitKey];
        if (!unit) return;
        const width = unit.metrics.width;
        const height = unit.metrics.height;

        let targetX = unit.metrics.x;
        let targetY = unit.metrics.y;
        switch (type) {
            case 'alginleft': targetX = xl; break;
            case 'alginright': targetX = xr - width; break;
            case 'algintop': targetY = yt; break;
            case 'alginbottom': targetY = yb - height; break;
            case 'alginvertical': targetX = xr2 - width / 2; break;
            case 'algincenter': targetY = yt2 - height / 2; break;
            case 'equallevel':
                if (equalLevelTargets[unit.key] !== undefined) targetX = equalLevelTargets[unit.key];
                break;
            case 'equalvertical':
                if (equalVerticalTargets[unit.key] !== undefined) targetY = equalVerticalTargets[unit.key];
                break;
            default: break;
        }
        const offsetX = targetX - unit.metrics.x;
        const offsetY = targetY - unit.metrics.y;

        unit.memberIds.forEach((memberId) => {
            const findIndex = nextImages.findIndex((img) => img.id === memberId);
            if (findIndex === -1) return;
            let singleImageToUpdate = JSON.parse(JSON.stringify(nextImages[findIndex]));
            switch (type) {
                case 'copys': {
                    const eleId = parseInt(new Date().getTime(), 10).toString() + copyids.length;
                    singleImageToUpdate = rekeyMicroModule3DShape({
                        ...singleImageToUpdate,
                        x: singleImageToUpdate.x + 5,
                        y: singleImageToUpdate.y + 5,
                        id: eleId,
                        groupId: singleImageToUpdate.groupId
                            ? (copyGroupIdMap[singleImageToUpdate.groupId] || null)
                            : null,
                    });
                    copyids.push(eleId);
                    nextImages.push(singleImageToUpdate);
                    break;
                }
                case 'equalhight': {
                    if (height !== 0 && maxh !== height) {
                        const scaleY = (singleImageToUpdate.scaleY || 1) * (maxh / height);
                        singleImageToUpdate = { ...singleImageToUpdate, scaleY };
                    }
                    nextImages[findIndex] = singleImageToUpdate;
                    break;
                }
                case 'equalwidth': {
                    if (width !== 0 && maxw !== width) {
                        const scaleX = (singleImageToUpdate.scaleX || 1) * (maxw / width);
                        singleImageToUpdate = { ...singleImageToUpdate, scaleX };
                    }
                    nextImages[findIndex] = singleImageToUpdate;
                    break;
                }
                case 'equal': {
                    const next = { ...singleImageToUpdate };
                    if (height !== 0 && maxh !== height) next.scaleY = (singleImageToUpdate.scaleY || 1) * (maxh / height);
                    if (width !== 0 && maxw !== width) next.scaleX = (singleImageToUpdate.scaleX || 1) * (maxw / width);
                    nextImages[findIndex] = next;
                    break;
                }
                default: {
                    if (offsetX !== 0 || offsetY !== 0) {
                        singleImageToUpdate = {
                            ...singleImageToUpdate,
                            x: singleImageToUpdate.x + offsetX,
                            y: singleImageToUpdate.y + offsetY,
                        };
                    }
                    nextImages[findIndex] = singleImageToUpdate;
                    break;
                }
            }
        });
    });

    return { nextImages, copyids };
};
