import { message } from 'antd';
import setChart from '../SetChart';
import { t } from '../../i18n';
import {
    buildPastedShapesFromClipboard,
    readDesignerClipboard,
    scrollCanvasToTargetIds,
    writeDesignerClipboard,
} from './designerClipboardAndStructure';
import {
    collectSingleDistinctSelectionText,
    replaceTextInSelectedShapes,
} from './designerAlignmentAndBatchTools';

export const syncKonvaPositionsForStage = (stageRef, imagesRef, onlyIds) => {
    const stage = stageRef.current ? stageRef.current.getStage() : null;
    if (!stage) return false;
    let mutated = false;
    const next = imagesRef.current.map((shape) => {
        if (!shape || !shape.id || shape.draggable === false || (onlyIds && !onlyIds.has(shape.id))) return shape;
        const node = stage.findOne('#' + shape.id);
        if (!node) return shape;
        const nx = node.x();
        const ny = node.y();
        const cx = Number(shape.x) || 0;
        const cy = Number(shape.y) || 0;
        if (Math.abs(nx - cx) < 0.5 && Math.abs(ny - cy) < 0.5) return shape;
        mutated = true;
        return { ...shape, x: nx, y: ny };
    });
    if (mutated) {
        imagesRef.current = next;
    }
    return mutated;
};

export const createDesignerSelectionActions = (deps) => {
    const {
        stageRef,
        containerRef,
        imagesRef,
        setImages,
        selectedIdRef,
        setSelectedId,
        selectedIdsRef,
        selectShapes,
        setDragShape,
        settoolType,
        setshowIndex,
        setTabFlash,
        getStageSize,
        stageDimensionsRef,
        getSavePageId,
        currentPageTokenRef,
        syncKonvaPositionsToImagesRef,
        pushShapesToHistory,
        moveHistory,
        setTextReplaceFind,
        setTextReplaceTo,
        setTextReplaceBox,
        applyMultiDragPositions,
    } = deps;

    const getShapeGroupId = (shapeOrId) => {
        const shape = typeof shapeOrId === 'string'
            ? imagesRef.current.find((item) => item.id === shapeOrId)
            : shapeOrId;
        return shape && shape.groupId ? shape.groupId : '';
    };

    const getGroupMemberIds = (groupId) => {
        if (!groupId) return [];
        return imagesRef.current.filter((item) => item.groupId === groupId).map((item) => item.id);
    };

    const getExpandedSelectionIds = (shapeOrId) => {
        const shape = typeof shapeOrId === 'string'
            ? imagesRef.current.find((item) => item.id === shapeOrId)
            : shapeOrId;
        if (!shape) return [];
        if (!shape.groupId) return [shape.id];
        const memberIds = getGroupMemberIds(shape.groupId);
        return memberIds.length > 0 ? memberIds : [shape.id];
    };

    const isShapeUnlocked = (shapeOrId) => {
        const shape = typeof shapeOrId === 'string'
            ? imagesRef.current.find((item) => item.id === shapeOrId)
            : shapeOrId;
        return !!(shape && shape.draggable !== false);
    };

    const getUnlockedSelectedIds = () => {
        if (!Array.isArray(selectedIdsRef.current) || selectedIdsRef.current.length === 0) return [];
        return selectedIdsRef.current.filter((id) => isShapeUnlocked(id));
    };

    const getUnlockedExpandedSelectionIds = (shapeOrId) => (
        getExpandedSelectionIds(shapeOrId).filter((id) => isShapeUnlocked(id))
    );

    const expandDragSelectionIds = (ids, draggedShapeId) => {
        const result = new Set();
        const baseIds = Array.isArray(ids) ? ids : [];
        const mergedIds = [...new Set([...(draggedShapeId ? [draggedShapeId] : []), ...baseIds])];
        mergedIds.forEach((id) => {
            getUnlockedExpandedSelectionIds(id).forEach((memberId) => result.add(memberId));
        });
        return Array.from(result);
    };

    const groupSelectedShapes = () => {
        if (!Array.isArray(selectedIdsRef.current) || selectedIdsRef.current.length < 2) return;
        const groupId = `group_${Date.now()}`;
        const nextImages = imagesRef.current.map((shape) => (
            selectedIdsRef.current.includes(shape.id)
                ? { ...shape, groupId }
                : shape
        ));
        const cloned = JSON.parse(JSON.stringify(nextImages));
        setImages(cloned);
        imagesRef.current = JSON.parse(JSON.stringify(nextImages));
        pushShapesToHistory(imagesRef.current);
        setChart(imagesRef.current, selectedIdRef.current, null);
    };

    const isSelectionSingleGroup = () => {
        if (!Array.isArray(selectedIdsRef.current) || selectedIdsRef.current.length === 0) return false;
        const groupIds = [...new Set(selectedIdsRef.current.map((id) => getShapeGroupId(id)).filter(Boolean))];
        return groupIds.length === 1 && selectedIdsRef.current.every((id) => getShapeGroupId(id) === groupIds[0]);
    };

    const ungroupSelectedShapes = () => {
        if (!isSelectionSingleGroup()) return;
        const groupId = getShapeGroupId(selectedIdsRef.current[0]);
        const memberIds = getGroupMemberIds(groupId);
        const nextImages = imagesRef.current.map((shape) => (
            memberIds.includes(shape.id)
                ? { ...shape, groupId: null }
                : shape
        ));
        setImages(JSON.parse(JSON.stringify(nextImages)));
        imagesRef.current = JSON.parse(JSON.stringify(nextImages));
        pushShapesToHistory(imagesRef.current);
        setChart(imagesRef.current, selectedIdRef.current, null);
        selectShapes(memberIds);
        selectedIdsRef.current = memberIds;
    };

    const lockSelectedShapes = () => {
        const unlockedSelectedIds = getUnlockedSelectedIds();
        const targetIds = unlockedSelectedIds.length > 0
            ? unlockedSelectedIds
            : (selectedIdRef.current !== null && isShapeUnlocked(selectedIdRef.current) ? [selectedIdRef.current] : []);
        if (targetIds.length === 0) return;
        const nextImages = imagesRef.current.map((shape) => (
            targetIds.includes(shape.id) ? { ...shape, draggable: false } : shape
        ));
        setImages(JSON.parse(JSON.stringify(nextImages)));
        imagesRef.current = JSON.parse(JSON.stringify(nextImages));
        pushShapesToHistory(imagesRef.current);
        setChart(imagesRef.current, selectedIdRef.current, null);
        selectShapes([]);
        selectedIdsRef.current = [];
        setSelectedId(null);
        selectedIdRef.current = null;
        setDragShape(null);
    };

    const unlockSelectedShapes = () => {
        let lockedSelectedIds = [];
        if (Array.isArray(selectedIdsRef.current) && selectedIdsRef.current.length > 0) {
            lockedSelectedIds = selectedIdsRef.current.filter((id) => !isShapeUnlocked(id));
        } else if (selectedIdRef.current !== null && !isShapeUnlocked(selectedIdRef.current)) {
            lockedSelectedIds = [selectedIdRef.current];
        } else {
            lockedSelectedIds = imagesRef.current.filter((shape) => shape.draggable === false).map((shape) => shape.id);
        }
        if (lockedSelectedIds.length === 0) return;
        const nextImages = imagesRef.current.map((shape) => (
            lockedSelectedIds.includes(shape.id) ? { ...shape, draggable: true } : shape
        ));
        setImages(JSON.parse(JSON.stringify(nextImages)));
        imagesRef.current = JSON.parse(JSON.stringify(nextImages));
        pushShapesToHistory(imagesRef.current);
        setChart(imagesRef.current, selectedIdRef.current, null);
        selectShapes([]);
        selectedIdsRef.current = [];
        setSelectedId(null);
        selectedIdRef.current = null;
        setDragShape(null);
    };

    const selectStructureTarget = (shapeId, useGroupSelection = true) => {
        const shape = imagesRef.current.find((item) => item.id === shapeId);
        if (!shape) return;
        const targetIds = useGroupSelection ? getExpandedSelectionIds(shapeId) : [shapeId];
        if (targetIds.length > 1) {
            selectShapes(targetIds);
            selectedIdsRef.current = targetIds;
        } else {
            selectShapes([]);
            selectedIdsRef.current = [];
        }
        setSelectedId(shapeId);
        selectedIdRef.current = shapeId;
        setDragShape(shape);
    };

    const scrollToStructureTarget = (shapeId, useGroupSelection = true) => {
        const stage = stageRef.current ? stageRef.current.getStage() : null;
        const scroller = containerRef.current ? containerRef.current.querySelector('.canvasStage') : null;
        if (!stage || !scroller) return;
        const targetIds = useGroupSelection ? getExpandedSelectionIds(shapeId) : [shapeId];
        scrollCanvasToTargetIds(stage, scroller, targetIds);
    };

    const handleStructureItemClick = (shapeId, useGroupSelection = true) => {
        if (!shapeId) return;
        selectStructureTarget(shapeId, useGroupSelection);
        scrollToStructureTarget(shapeId, useGroupSelection);
        setshowIndex(1);
        setTabFlash('component');
        setTimeout(() => setTabFlash(''), 650);
    };

    const getClipboardSelectionShapes = () => {
        let targetIds = [];
        if (Array.isArray(selectedIdsRef.current) && selectedIdsRef.current.length > 0) {
            targetIds = expandDragSelectionIds(selectedIdsRef.current, null);
        } else if (selectedIdRef.current !== null) {
            targetIds = getExpandedSelectionIds(selectedIdRef.current);
        }
        if (!Array.isArray(targetIds) || targetIds.length === 0) return [];
        return imagesRef.current.filter((shape) => targetIds.includes(shape.id));
    };

    const getViewportCenterOnCanvas = () => {
        const { stageWidth, stageHeight } = getStageSize();
        const scroller = containerRef.current ? containerRef.current.querySelector('.canvasStage') : null;
        if (!scroller) return { x: stageWidth / 2, y: stageHeight / 2 };
        const scrollLeft = scroller.scrollLeft || 0;
        const scrollTop = scroller.scrollTop || 0;
        const dims = stageDimensionsRef.current || { scalex: 1, scaley: 1 };
        return {
            x: (scrollLeft + scroller.clientWidth / 2) / (dims.scalex || 1),
            y: (scrollTop + scroller.clientHeight / 2) / (dims.scaley || 1),
        };
    };

    const copySelectionToClipboard = () => {
        syncKonvaPositionsToImagesRef();
        const selectionShapes = getClipboardSelectionShapes();
        if (selectionShapes.length === 0) {
            message.warning(t('designer.noCopySelection'));
            return;
        }
        writeDesignerClipboard(selectionShapes, getSavePageId(), currentPageTokenRef.current);
        message.success(t('designer.copiedSelection').replace('{count}', selectionShapes.length));
    };

    const cutSelectionToClipboard = () => {
        syncKonvaPositionsToImagesRef();
        const selectionShapes = getClipboardSelectionShapes().filter((shape) => shape && shape.draggable !== false);
        if (selectionShapes.length === 0) return;
        writeDesignerClipboard(selectionShapes, getSavePageId(), currentPageTokenRef.current);
        const deleteIds = new Set(selectionShapes.map((shape) => shape.id));
        const nextImages = imagesRef.current.filter((shape) => !deleteIds.has(shape.id) || shape.draggable === false);
        setImages(JSON.parse(JSON.stringify(nextImages)));
        imagesRef.current = JSON.parse(JSON.stringify(nextImages));
        pushShapesToHistory(imagesRef.current);
        setChart(imagesRef.current, selectedIdRef.current, null);
        selectShapes([]);
        selectedIdsRef.current = [];
        setSelectedId(null);
        selectedIdRef.current = null;
        setDragShape(null);
        settoolType(null);
        message.success(t('designer.cutSelection').replace('{count}', selectionShapes.length));
    };

    const pasteClipboardSelection = () => {
        const payload = readDesignerClipboard();
        if (!payload || !payload.elements || payload.elements.length === 0) {
            message.warning(t('designer.noPasteContent'));
            return;
        }
        const { nextImages, pastedIds } = buildPastedShapesFromClipboard({
            payload,
            currentImages: imagesRef.current,
            currentPageToken: currentPageTokenRef.current,
            savePageId: getSavePageId(),
            viewportCenter: getViewportCenterOnCanvas(),
        });
        setImages(JSON.parse(JSON.stringify(nextImages)));
        imagesRef.current = JSON.parse(JSON.stringify(nextImages));
        pushShapesToHistory(imagesRef.current);
        setChart(imagesRef.current, selectedIdRef.current, null);
        if (pastedIds.length === 1) {
            selectShapes([]);
            selectedIdsRef.current = [];
            setSelectedId(pastedIds[0]);
            selectedIdRef.current = pastedIds[0];
            const pastedShape = nextImages.find((shape) => shape.id === pastedIds[0]);
            setDragShape(pastedShape || null);
        } else {
            selectShapes(pastedIds);
            selectedIdsRef.current = pastedIds;
            if (pastedIds.length > 0) {
                setSelectedId(pastedIds[0]);
                selectedIdRef.current = pastedIds[0];
                const pastedShape = nextImages.find((shape) => shape.id === pastedIds[0]);
                setDragShape(pastedShape || null);
            }
        }
        message.success(t('designer.pastedSelection').replace('{count}', pastedIds.length));
    };

    const getPrimaryOrMultiSelectionIds = () => (
        Array.isArray(selectedIdsRef.current) && selectedIdsRef.current.length > 0
            ? [...selectedIdsRef.current]
            : (selectedIdRef.current ? [selectedIdRef.current] : [])
    );

    const openTextReplaceDialog = () => {
        const ids = getPrimaryOrMultiSelectionIds();
        const { hasTargets, prefill } = collectSingleDistinctSelectionText(imagesRef.current, ids);
        if (!hasTargets) {
            message.warning(t('textReplace.noTargets'));
            return;
        }
        if (prefill) {
            setTextReplaceFind(prefill);
        }
        setTextReplaceTo('');
        setTextReplaceBox(true);
    };

    const applyTextReplace = (findStr, replaceStr) => {
        const ids = getPrimaryOrMultiSelectionIds();
        const { changed, shapes: next } = replaceTextInSelectedShapes(imagesRef.current, ids, findStr, replaceStr);
        if (changed === 0) return 0;
        imagesRef.current = next;
        setImages(next);
        pushShapesToHistory(next);
        return changed;
    };

    const locateInspectorElement = (elementId, closeModal) => {
        const shape = imagesRef.current.find((item) => item && item.id === elementId);
        if (!shape) return;
        selectShapes([]);
        selectedIdsRef.current = [];
        setSelectedId(shape.id);
        selectedIdRef.current = shape.id;
        setDragShape(shape);
        setshowIndex(1);
        if (typeof closeModal === 'function') closeModal(false);
    };

    const commitMultiDragPositions = (positionMap, moveKey, repeat) => {
        if (!positionMap) return;
        const nextImages = imagesRef.current.map((shape) => {
            if (!positionMap[shape.id] || shape.draggable === false) return shape;
            return { ...shape, x: positionMap[shape.id].x, y: positionMap[shape.id].y };
        });
        setImages(nextImages);
        imagesRef.current = nextImages;
        moveHistory(nextImages, moveKey, repeat);
        setChart(imagesRef.current, selectedIdRef.current, null);
        selectShapes([...selectedIdsRef.current]);
    };

    const moveSelectionByArrow = (dx, dy, repeat) => {
        if (!dx && !dy) return;
        let targetIds = [];
        if (Array.isArray(selectedIdsRef.current) && selectedIdsRef.current.length > 0) {
            targetIds = selectedIdsRef.current;
        } else if (selectedIdRef.current) {
            targetIds = getExpandedSelectionIds(selectedIdRef.current);
        }
        if (targetIds.length === 0) return;
        const unlockedIds = targetIds.filter((id) => isShapeUnlocked(id));
        if (unlockedIds.length === 0) return;
        syncKonvaPositionsToImagesRef(new Set(unlockedIds));
        const positionMap = {};
        unlockedIds.forEach((id) => {
            const shape = imagesRef.current.find((s) => s.id === id);
            if (!shape) return;
            positionMap[id] = {
                x: (Number(shape.x) || 0) + dx,
                y: (Number(shape.y) || 0) + dy,
            };
        });
        if (typeof applyMultiDragPositions === 'function') {
            applyMultiDragPositions(positionMap);
        }
        commitMultiDragPositions(positionMap, JSON.stringify([dx, dy, unlockedIds]), repeat);
    };

    return {
        getPrimaryOrMultiSelectionIds,
        getShapeGroupId,
        getGroupMemberIds,
        getExpandedSelectionIds,
        isShapeUnlocked,
        getUnlockedSelectedIds,
        getUnlockedExpandedSelectionIds,
        expandDragSelectionIds,
        groupSelectedShapes,
        isSelectionSingleGroup,
        ungroupSelectedShapes,
        lockSelectedShapes,
        unlockSelectedShapes,
        selectStructureTarget,
        scrollToStructureTarget,
        handleStructureItemClick,
        getClipboardSelectionShapes,
        getViewportCenterOnCanvas,
        copySelectionToClipboard,
        cutSelectionToClipboard,
        pasteClipboardSelection,
        openTextReplaceDialog,
        applyTextReplace,
        locateInspectorElement,
        commitMultiDragPositions,
        moveSelectionByArrow,
    };
};
