import { message } from 'antd';
import setChart from '../SetChart';
import { t } from '../../i18n';
import { createArrayCopies, arrayBounds, supportsGroupArray, paint } from '../designerAssist';
import { isRoom, roomState } from '../BlenderRoom/model';
import { LAYER_DIRECTIONS, reorderLayerShapes } from '../layerOrder';
import { cabinetBatchBindings, createCabinetBatch } from '../cabinetBatch';
import {
    applyTextStyleToSelection,
    captureTextStyle,
    writeTextStyleClipboard,
} from '../textStyleClipboard';
import {
    deepClone as cloneMicroModuleData,
    isMicroModule3DShape,
    rekeyMicroModule3DShape,
} from '../MicroModule3D/model';
import { getShapeRenderMetrics } from './designerGeometryAndSnap';
import { computeMultiToolTransform } from './designerAlignmentAndBatchTools';
import { createDerivedGroupId } from './designerClipboardAndStructure';

export const createDesignerToolAndAssistActions = (deps) => {
    const {
        stageRef,
        transformRefids,
        imagesRef,
        setImages,
        selectedIdRef,
        setSelectedId,
        selectedIdsRef,
        selectShapes,
        setDragShape,
        settoolType,
        simulationEnabledRef,
        currentPageTokenRef,
        getSafeStageSize,
        getAssistState,
        setAssist,
        getBrushState,
        setBrush,
        setContinuous,
        getCopiedTextStyle,
        setCopiedTextStyle,
        roomSession,
        setRoomSession,
        getMicroModuleEditorSession,
        setMicroModuleEditorSession,
        syncKonvaPositionsToImagesRef,
        getParameterReplacementSelectionIds,
        getClipboardSelectionShapes,
        getExpandedSelectionIds,
        getUnlockedSelectedIds,
        getAlignmentUnits,
        lockSelectedShapes,
        unlockSelectedShapes,
        handleShapeChange,
        onClickTap,
        pushShapesToHistory,
        undoHistoryStep,
        redoHistoryStep,
    } = deps;

    const openRoomEditor = shapeId => {
        if (simulationEnabledRef.current || selectedIdsRef.current.length > 1) return;
        syncKonvaPositionsToImagesRef();
        const target = (imagesRef.current || []).find(s => s && s.id === shapeId);
        if (!isRoom(target) || target.draggable === false) return;
        const original = roomState(target);
        setRoomSession({ shapeId, token: currentPageTokenRef.current,
            initial: cloneMicroModuleData(original), signature: JSON.stringify(original) });
    };
    const applyRoomEditor = attrs => {
        if (!roomSession || roomSession.token !== currentPageTokenRef.current || simulationEnabledRef.current) return false;
        syncKonvaPositionsToImagesRef();
        const shape = (imagesRef.current || []).find(s => s && s.id === roomSession.shapeId);
        if (!isRoom(shape) || shape.draggable === false || JSON.stringify(roomState(shape)) !== roomSession.signature) return false;
        handleShapeChange({ ...shape, moduleJson: { ...shape.moduleJson,
            attrs: { ...shape.moduleJson.attrs, ...cloneMicroModuleData(attrs) } } });
        setRoomSession(null);
        return true;
    };

    const openMicroModuleEditor = (shapeId) => {
        if (simulationEnabledRef.current || selectedIdsRef.current.length > 1) return;
        syncKonvaPositionsToImagesRef();
        const target = (imagesRef.current || []).find((s) => s && String(s.id) === String(shapeId));
        if (!target || target.draggable === false || !isMicroModule3DShape(target)) return;
        const rawCfg = target.moduleJson && target.moduleJson.attrs ? target.moduleJson.attrs.microModule3D : null;
        setMicroModuleEditorSession({
            shapeId: target.id,
            pageToken: currentPageTokenRef.current,
            initialConfig: cloneMicroModuleData(rawCfg),
            initialSignature: JSON.stringify(rawCfg === undefined ? null : rawCfg),
        });
    };

    const applyMicroModuleEditorCommit = (committedConfig, sessionMeta) => {
        if (!sessionMeta || sessionMeta.pageToken !== currentPageTokenRef.current || simulationEnabledRef.current) {
            return { conflict: true };
        }
        syncKonvaPositionsToImagesRef();
        const latestShape = (imagesRef.current || []).find((s) => s && s.id === sessionMeta.shapeId);
        if (!latestShape || latestShape.draggable === false || !isMicroModule3DShape(latestShape)) {
            return { conflict: true };
        }
        const latestCfg = latestShape.moduleJson && latestShape.moduleJson.attrs
            ? latestShape.moduleJson.attrs.microModule3D
            : null;
        const latestSig = JSON.stringify(latestCfg === undefined ? null : latestCfg);
        if (latestSig !== sessionMeta.initialSignature) {
            return { conflict: true };
        }
        const nextShape = {
            ...cloneMicroModuleData(latestShape),
            moduleJson: {
                ...cloneMicroModuleData(latestShape.moduleJson),
                attrs: {
                    ...cloneMicroModuleData((latestShape.moduleJson && latestShape.moduleJson.attrs) || {}),
                    microModule3D: cloneMicroModuleData(committedConfig),
                },
            },
        };
        handleShapeChange(nextShape);
        return { conflict: false };
    };

    const reloadMicroModuleEditorFromCanvas = () => {
        const microModuleEditorSession = getMicroModuleEditorSession();
        if (!microModuleEditorSession) return;
        syncKonvaPositionsToImagesRef();
        const latestShape = (imagesRef.current || []).find((s) => s && s.id === microModuleEditorSession.shapeId);
        if (!latestShape || latestShape.draggable === false || !isMicroModule3DShape(latestShape)) {
            setMicroModuleEditorSession(null);
            return;
        }
        const rawCfg = latestShape.moduleJson && latestShape.moduleJson.attrs
            ? latestShape.moduleJson.attrs.microModule3D
            : null;
        setMicroModuleEditorSession({
            shapeId: latestShape.id,
            pageToken: currentPageTokenRef.current,
            initialConfig: cloneMicroModuleData(rawCfg),
            initialSignature: JSON.stringify(rawCfg === undefined ? null : rawCfg),
        });
    };

    const handleCreateCabinets = (request) => {
        if (simulationEnabledRef.current || selectedIdRef.current !== request.sourceId
            || selectedIdsRef.current.some((id) => id !== request.sourceId)) {
            throw new Error('cabinetAssets.batchChanged');
        }
        syncKonvaPositionsToImagesRef();
        const { safeStageWidth, safeStageHeight } = getSafeStageSize();
        const current = imagesRef.current;
        const source = current.find((shape) => shape.id === request.sourceId);
        const result = createCabinetBatch(source, request.catalog, request.ids, request.options, {
            stageWidth: safeStageWidth,
            stageHeight: safeStageHeight,
            existingCabinetIds: cabinetBatchBindings(current),
            existingShapeIds: current.map((shape) => shape.id),
        }, (index) => `cabinet_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 9)}`);
        const next = current.concat(result.shapes);
        const ids = result.shapes.map((shape) => shape.id);
        const first = result.shapes[0];
        imagesRef.current = next;
        setImages(next);
        pushShapesToHistory(next);
        if (ids.length === 1) {
            selectShapes([]);
            selectedIdsRef.current = [];
        } else {
            selectShapes(ids);
            selectedIdsRef.current = ids;
        }
        setSelectedId(first.id);
        selectedIdRef.current = first.id;
        setDragShape(first);
        setTimeout(() => setChart(imagesRef.current, first.id, null));
    };

    const startTool = kind => {
        if (simulationEnabledRef.current) return;
        setBrush(null);
        if (kind === 'search') { setAssist({kind}); return; }
        syncKonvaPositionsToImagesRef();
        const selected = getClipboardSelectionShapes();
        const source = selected[0];
        if (!source || (kind === 'brush' && selected.length !== 1) || selected.some(shape =>
            !shape.moduleJson || !Array.isArray(shape.moduleJson.children) ||
            !shape.moduleJson.children[0] || !shape.moduleJson.children[0].attrs)) {
            message.info(t('assist.single'));
            return;
        }
        if (kind === 'brush') {
            setContinuous(false);
            setBrush(source);
            return;
        }
        const stage = stageRef.current;
        if (selected.length > 1 && selected.some(shape => !supportsGroupArray(shape))) {
            message.info(t('assist.unsafeGroup'));
            return;
        }
        const box = arrayBounds(selected.map(shape => {
            const node = stage && stage.findOne('#' + shape.id);
            if (!node || shape.draggable === false || shape.moduleJson.children[0].className === 'cabinetAssets') return null;
            return getShapeRenderMetrics(shape, node);
        }));
        if (!box) { message.info(t('assist.single')); return; }
        setAssist({ kind, source, sources: selected, box });
    };

    const applyCopies = (cells, bindings, increment) => {
        const assist = getAssistState();
        if (!assist || simulationEnabledRef.current) return;
        const current = imagesRef.current;
        if (assist.sources.some(shape => !current.includes(shape))) { setAssist(null); message.warning(t('assist.changed')); return; }
        const prefix = Date.now() + '_' + Math.random().toString(36).slice(2) + '_';
        const copies = createArrayCopies(assist.sources, cells, prefix, bindings, increment);
        const ids = copies.map(copy => copy.id);
        const next = current.concat(copies);
        imagesRef.current = next;
        setImages(next);
        pushShapesToHistory(next);
        selectedIdsRef.current = ids.length > 1 ? ids : [];
        selectShapes(selectedIdsRef.current);
        setSelectedId(ids[0]);
        selectedIdRef.current = ids[0];
        setDragShape(copies[0]);
        setAssist(null);
        setTimeout(() => setChart(imagesRef.current, ids[0], null));
    };

    const paintTargets = (ids) => {
        const { brush, continuous } = getBrushState();
        if (!brush || simulationEnabledRef.current) return;
        syncKonvaPositionsToImagesRef();
        const current = imagesRef.current;
        const targets = current.filter((item) => ids.includes(item.id));
        const painted = paint(brush, targets);
        const updated = new Map(painted.filter((item, i) => item !== targets[i]).map((item) => [item.id, item]));
        if (!updated.size) { message.info(t('assist.unchanged')); return; }
        const next = current.map((item) => updated.get(item.id) || item);
        imagesRef.current = next;
        setImages(next);
        pushShapesToHistory(next);
        if (updated.has(selectedIdRef.current)) setDragShape(updated.get(selectedIdRef.current));
        if (!continuous) setBrush(null);
        else message.success(t('textStyle.pasted').replace('{count}', String(updated.size)), 0.7);
        setTimeout(() => setChart(imagesRef.current, selectedIdRef.current, null));
    };

    const handleCopyTextStyle = () => {
        if (simulationEnabledRef.current) return;
        const ids = getParameterReplacementSelectionIds();
        const style = ids.length === 1 && captureTextStyle(imagesRef.current.find((shape) => shape.id === ids[0]));
        if (!style) { message.info(t('textStyle.selectSource')); return; }
        writeTextStyleClipboard(style);
        setCopiedTextStyle(style);
        message.success(t('textStyle.copied'));
    };

    const handlePasteTextStyle = () => {
        const copiedTextStyle = getCopiedTextStyle();
        if (simulationEnabledRef.current || !copiedTextStyle) return;
        syncKonvaPositionsToImagesRef();
        const ids = getParameterReplacementSelectionIds();
        const previous = imagesRef.current;
        const next = applyTextStyleToSelection(previous, ids, copiedTextStyle);
        const count = next.filter((shape, index) => shape !== previous[index]).length;
        if (!count) { message.info(t('textStyle.noChanges')); return; }
        imagesRef.current = next;
        setImages(next);
        pushShapesToHistory(next);
        const primary = next.find((shape) => shape.id === selectedIdRef.current) || next.find((shape) => ids.includes(shape.id));
        if (primary) setDragShape(primary);
        message.success(t('textStyle.pasted').replace('{count}', String(count)));
    };

    const handleToolBack = async (newShapeProps, type) => {
        if (!newShapeProps || !newShapeProps.id) {
            settoolType(null);
            return;
        }
        switch (type) {
            case 'copy': {
                const eleId = parseInt(new Date().getTime(), 10).toString();
                const shape = rekeyMicroModule3DShape({
                    ...JSON.parse(JSON.stringify(newShapeProps)),
                    x: (Number(newShapeProps.x) || 0) + 5,
                    y: (Number(newShapeProps.y) || 0) + 5,
                    id: eleId,
                });
                delete shape.groupId;
                const nextImages = JSON.parse(JSON.stringify(imagesRef.current || []));
                nextImages.push(shape);
                setImages(JSON.parse(JSON.stringify(nextImages)));
                imagesRef.current = JSON.parse(JSON.stringify(nextImages));
                pushShapesToHistory(nextImages);
                setChart(imagesRef.current, selectedIdRef.current, null);
                setSelectedId(null);
                setDragShape(null);
                setTimeout(() => {
                    setDragShape(shape);
                    setSelectedId(shape.id);
                    selectedIdRef.current = shape.id;
                });
                break;
            }
            case 'del': {
                const delIds = new Set([newShapeProps.id]);
                const delImageToUpdate = (imagesRef.current || []).filter((img) => !delIds.has(img.id) || img.draggable === false);
                const cloned = JSON.parse(JSON.stringify(delImageToUpdate));
                setImages(cloned);
                imagesRef.current = JSON.parse(JSON.stringify(cloned));
                pushShapesToHistory(cloned);
                setChart(imagesRef.current, selectedIdRef.current, null);
                selectShapes([]);
                selectedIdsRef.current = [];
                setSelectedId(null);
                selectedIdRef.current = null;
                setDragShape(null);
                break;
            }
            case 'lock':
            case 'unlock':
                handleShapeChange(newShapeProps, newShapeProps.id);
                break;
            default:
                break;
        }
        settoolType(null);
    };

    const handleMultiToolBack = (type) => {
        syncKonvaPositionsToImagesRef();
        if (type === 'del') {
            const delIds = new Set(selectedIdsRef.current);
            if (delIds.size === 0) {
                settoolType(null);
                return;
            }
            const nextImages = imagesRef.current.filter((img) => !delIds.has(img.id) || img.draggable === false);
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
            return;
        }
        const tr = transformRefids.current;
        const unlockedSelectedIds = getUnlockedSelectedIds();
        const alignmentUnits = getAlignmentUnits(unlockedSelectedIds);
        if (!tr || alignmentUnits.length === 0) {
            settoolType(null);
            return;
        }
        const { nextImages, copyids } = computeMultiToolTransform({
            type,
            images: imagesRef.current,
            unlockedSelectedIds,
            alignmentUnits,
            createDerivedGroupId,
        });
        setImages(JSON.parse(JSON.stringify(nextImages)));
        imagesRef.current = JSON.parse(JSON.stringify(nextImages));
        pushShapesToHistory(imagesRef.current);
        setChart(imagesRef.current, selectedIdRef.current, null);
        if (type === 'copys') {
            selectShapes(copyids);
            selectedIdsRef.current = copyids;
        }
        settoolType(null);
    };

    const applyLayerOrder = (direction) => {
        if (!LAYER_DIRECTIONS.has(direction)) return;
        syncKonvaPositionsToImagesRef();
        let targetIds = [];
        if (selectedIdsRef.current.length > 0) {
            targetIds = [...selectedIdsRef.current];
        } else if (selectedIdRef.current !== null && selectedIdRef.current !== undefined) {
            const expanded = getExpandedSelectionIds(selectedIdRef.current);
            targetIds = expanded.length > 0 ? expanded : [selectedIdRef.current];
        }
        if (targetIds.length === 0) {
            settoolType(null);
            return;
        }
        const currentImages = Array.isArray(imagesRef.current) ? imagesRef.current : [];
        const { shapes: nextImages, changed } = reorderLayerShapes(currentImages, targetIds, direction);
        if (!changed) {
            settoolType(null);
            return;
        }
        const cloned = JSON.parse(JSON.stringify(nextImages));
        imagesRef.current = cloned;
        setImages(cloned);
        pushShapesToHistory(cloned);
        setChart(imagesRef.current, selectedIdRef.current, null);
        settoolType(null);
    };

    const handleToolChange = async (type) => {
        if (simulationEnabledRef.current) return;
        if (type === 'undo') {
            undoHistoryStep(onClickTap);
        } else if (type === 'redo') {
            redoHistoryStep(onClickTap);
        } else if (LAYER_DIRECTIONS.has(type)) {
            applyLayerOrder(type);
        } else if (type === 'lock') {
            lockSelectedShapes();
        } else if (type === 'unlock') {
            unlockSelectedShapes();
        } else if (selectedIdRef.current !== null || selectedIdsRef.current.length !== 0) {
            if (selectedIdsRef.current.length !== 0) {
                if (type === 'copy') {
                    settoolType('copys');
                    handleMultiToolBack('copys');
                } else {
                    handleMultiToolBack(type);
                }
            } else if (type === 'copy' || type === 'del') {
                syncKonvaPositionsToImagesRef();
                const targetShape = (imagesRef.current || []).find((img) => img && img.id === selectedIdRef.current);
                if (targetShape && targetShape.draggable !== false) {
                    handleToolBack(JSON.parse(JSON.stringify(targetShape)), type);
                }
            }
        }
    };

    return {
        openRoomEditor,
        applyRoomEditor,
        openMicroModuleEditor,
        applyMicroModuleEditorCommit,
        reloadMicroModuleEditorFromCanvas,
        handleCreateCabinets,
        startTool,
        applyCopies,
        paintTargets,
        handleCopyTextStyle,
        handlePasteTextStyle,
        handleToolBack,
        handleMultiToolBack,
        applyLayerOrder,
        handleToolChange,
    };
};
