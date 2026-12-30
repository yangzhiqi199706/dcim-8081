import { message } from 'antd';
import httpsend from '../../Assets/httpsend';
import setChart from '../SetChart';
import { t } from '../../i18n';
import {
    collectMarqueeIntersectingIds,
    getShapeRenderMetrics,
} from './designerGeometryAndSnap';
import { parseStagePagePayload } from './designerAlignmentAndBatchTools';

export const createDesignerPagePersistenceActions = (deps) => {
    const {
        stageRef,
        layerRef,
        selectionRectRef,
        selection,
        oldPos,
        multiDragRef,
        imagesRef,
        setImages,
        selectedIdRef,
        setSelectedId,
        selectedIdsRef,
        selectShapes,
        setDragShape,
        settoolType,
        setMarqueeHoverIds,
        setHoverHighlightIds,
        setMicroModuleEditorSession,
        setBackgroundImage,
        setalarmCatch,
        alarmCatchRef,
        setstageWidth,
        setstageHeight,
        setStageDimensions,
        setcanvasScale,
        getStageDimensions,
        getStageSize,
        getSafeStageSize,
        getSnapEnabled,
        getBoundedDragPosition,
        getSnappedMetrics,
        updateSnapGuides,
        buildSnapGuideLine,
        clearSnapGuides,
        updateSelectionRect,
        setDragUrl,
        setDragAttrs,
        pageLoadRequestIdRef,
        pageLoadFailedRef,
        dirtyRef,
        savingPageRef,
        lastSavedStageJsonRef,
        pendingSwitchRef,
        setSwitchConfirmBox,
        currentPageTokenRef,
        getPageMetaState,
        setsavePageId,
        setsavePageType,
        setsavePageTxt,
        setsavePageName,
        setsavePagePid,
        setsavePageIndex,
        setsavePageLink,
        setshowsavePageBox,
        setIsModalOpen,
        getEditModalOpen,
        seteditModalOpen,
        savedStatus,
        setSavedStatus,
        markPageLoaded,
        buildPageJson,
        setRoomSession,
        resetHistoryWithInitialSnapshot,
        clearBatchDialogs,
        setStageJsonValue,
        getStageJsonValue,
    } = deps;

    const applySnapForShape = (node, shape) => {
        if (!node || !shape) return;
        const stage = stageRef.current ? stageRef.current.getStage() : null;
        const stageNode = stage ? stage.findOne('#' + shape.id) : null;
        const metrics = getShapeRenderMetrics({ ...shape, x: node.x(), y: node.y() }, stageNode || node);
        if (!metrics) return;
        const nodeX = node.x();
        const nodeY = node.y();
        if (!getSnapEnabled()) {
            const boundedPosition = getBoundedDragPosition(metrics, metrics.x, metrics.y);
            node.position({
                x: nodeX + (boundedPosition.x - metrics.x),
                y: nodeY + (boundedPosition.y - metrics.y),
            });
            clearSnapGuides();
            return;
        }
        const { matchX, matchY, snappedMetrics } = getSnappedMetrics(metrics, [shape.id]);
        const boundedPosition = getBoundedDragPosition(snappedMetrics, snappedMetrics.x, snappedMetrics.y);
        const boundedMetrics = {
            ...snappedMetrics,
            x: boundedPosition.x,
            y: boundedPosition.y,
            left: boundedPosition.x,
            right: boundedPosition.x + snappedMetrics.width,
            top: boundedPosition.y,
            bottom: boundedPosition.y + snappedMetrics.height,
            centerX: boundedPosition.x + snappedMetrics.width / 2,
            centerY: boundedPosition.y + snappedMetrics.height / 2,
        };
        node.position({
            x: nodeX + (boundedMetrics.x - metrics.x),
            y: nodeY + (boundedMetrics.y - metrics.y),
        });
        if (matchX || matchY) {
            updateSnapGuides(buildSnapGuideLine(
                matchX ? matchX.guide.value : null,
                matchY ? matchY.guide.value : null,
                boundedMetrics,
                matchX,
                matchY,
            ));
            return;
        }
        clearSnapGuides();
    };

    const onMouseDown = (e) => {
        if (e.target !== e.target.getStage() && e.target.id() !== 'canvasBackground') {
            return;
        }
        const stageDimensions = getStageDimensions();
        const pos = e.target.getStage().getPointerPosition();
        selection.current.visible = true;
        selection.current.x1 = pos.x / stageDimensions.scalex;
        selection.current.y1 = pos.y / stageDimensions.scalex;
        selection.current.x2 = pos.x / stageDimensions.scalex;
        selection.current.y2 = pos.y / stageDimensions.scalex;
        setMarqueeHoverIds([]);
        updateSelectionRect();
    };

    const onMouseMove = (e) => {
        if (!selection.current.visible) {
            return;
        }
        const stageDimensions = getStageDimensions();
        const pos = e.target.getStage().getPointerPosition();
        selection.current.x2 = pos.x / stageDimensions.scalex;
        selection.current.y2 = pos.y / stageDimensions.scalex;
        updateSelectionRect();
        const selBox = selectionRectRef.current.getClientRect();
        const hoverIds = collectMarqueeIntersectingIds(layerRef.current, selBox, imagesRef.current, true);
        setMarqueeHoverIds((prev) => (
            prev.length === hoverIds.length && prev.every((id, i) => id === hoverIds[i])
                ? prev
                : hoverIds
        ));
    };

    const onMouseUp = () => {
        oldPos.current = null;
        selection.current.visible = false;
        const { x1, x2, y1, y2 } = selection.current;
        const moved = x1 !== x2 || y1 !== y2;
        if (!moved) {
            setMarqueeHoverIds([]);
            updateSelectionRect();
            return;
        }
        const selBox = selectionRectRef.current.getClientRect();
        const ids = collectMarqueeIntersectingIds(layerRef.current, selBox, imagesRef.current, true);
        if (ids.length === 1) {
            selectShapes([]);
            selectedIdsRef.current = [];
            setSelectedId(ids[0]);
            selectedIdRef.current = ids[0];
            const single = (imagesRef.current || []).find((s) => s && s.id === ids[0]) || null;
            setDragShape(single);
        } else {
            selectShapes(ids);
            selectedIdsRef.current = ids;
        }
        setMarqueeHoverIds([]);
        updateSelectionRect('remove');
    };

    const dealStringPage = (rawDragAttrs, rekeyInstances = false) => {
        setRoomSession(null);
        setMicroModuleEditorSession(null);
        setBackgroundImage(null);
        setalarmCatch('1');
        alarmCatchRef.current = '1';

        const parsed = parseStagePagePayload(rawDragAttrs, rekeyInstances);
        if (parsed.ok) {
            pageLoadFailedRef.current = false;
            setstageWidth(parsed.logicalStageSize.width);
            setstageHeight(parsed.logicalStageSize.height);
            setStageDimensions({
                width: parsed.logicalStageSize.width,
                height: parsed.logicalStageSize.height,
                scalex: 1,
                scaley: 1,
            });
            setcanvasScale(100);
            setBackgroundImage(parsed.backgroundImage);
            setalarmCatch(parsed.alarmCatch);
            alarmCatchRef.current = parsed.alarmCatch;
        } else if (parsed.hasRawContent) {
            pageLoadFailedRef.current = true;
            message.error(t('http.requestFailed'));
        } else {
            pageLoadFailedRef.current = false;
        }

        multiDragRef.current = {
            active: false,
            draggedId: null,
            startPositions: {},
            pendingPositions: null,
        };
        clearSnapGuides();
        selectShapes([]);
        selectedIdsRef.current = [];
        setSelectedId(null);
        selectedIdRef.current = null;
        setDragShape(null);
        settoolType(null);
        setHoverHighlightIds([]);
        setImages(parsed.shapes);
        imagesRef.current = parsed.shapes;
        setChart(JSON.parse(JSON.stringify(imagesRef.current)), null, null);
        const { safeStageWidth, safeStageHeight } = getSafeStageSize();
        resetHistoryWithInitialSnapshot(imagesRef.current, parsed.backgroundImage, {
            ...(parsed.logicalStageSize || { width: safeStageWidth, height: safeStageHeight }),
            alarmCatch: parsed.alarmCatch,
        });
        clearBatchDialogs();
        markPageLoaded();
        currentPageTokenRef.current = 'page-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    };

    const performItemDragUrl = async (nextDragUrl, nextDragAttrs, type) => {
        setDragUrl(nextDragUrl);
        if (type) {
            const reqId = ++pageLoadRequestIdRef.current;
            const conres = await httpsend.getDataLocal('imgData', { action: 'page', name: type.split('&')[0] });
            if (reqId !== pageLoadRequestIdRef.current) return;
            if (conres) {
                setsavePageTxt(type.split('&')[0]);
                setsavePageId(type.split('&')[3]);
                setsavePageName(type.split('&')[2]);
                setsavePageType(String(type.split('&')[4] || ''));
                const hasPageData = conres.code === 100
                    && conres.data
                    && conres.data[0]
                    && typeof conres.data[0].moduleJson === 'string';
                if (!hasPageData) {
                    pageLoadFailedRef.current = true;
                    message.error((conres && conres.msg) || t('http.requestFailed'));
                    setDragAttrs('');
                    dealStringPage('');
                    pageLoadFailedRef.current = true;
                } else {
                    setDragAttrs(conres.data[0].moduleJson);
                    dealStringPage(conres.data[0].moduleJson);
                }
            } else {
                pageLoadFailedRef.current = true;
                message.error(t('http.requestFailed'));
            }
        } else {
            setDragAttrs(nextDragAttrs);
        }
    };

    const handleItemDragUrl = async (nextDragUrl, nextDragAttrs, type) => {
        const { savePageId, savePageType, savePageTxt } = getPageMetaState();
        if (
            type
            && dirtyRef.current
            && savePageId
            && savePageId !== '0'
            && savePageType === '1'
            && savePageTxt
        ) {
            pendingSwitchRef.current = { dragUrl: nextDragUrl, dragAttrs: nextDragAttrs, type };
            setSwitchConfirmBox(true);
            return;
        }
        await performItemDragUrl(nextDragUrl, nextDragAttrs, type);
    };

    const newPage = () => {
        pageLoadFailedRef.current = false;
        clearBatchDialogs();
        setsavePageId('0');
        setsavePageType();
        setsavePageTxt();
        setsavePageName();
        setsavePagePid();
        setsavePageIndex();
        setsavePageLink();
        setshowsavePageBox(1);
        setstageWidth(1920);
        setstageHeight(1080);
        setStageDimensions({
            width: 1920,
            height: 1080,
            scalex: 1,
            scaley: 1,
        });
        setcanvasScale(100);
        currentPageTokenRef.current = 'page-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    };

    const savePage = async (type) => {
        const { savePageId, saveTplName } = getPageMetaState();
        const nextStageJson = buildPageJson();
        setStageJsonValue(nextStageJson);
        if (type === 'preview') {
            try {
                localStorage.setItem('stageJson', JSON.stringify(nextStageJson));
            } catch (storageErr) {
                message.error(t('auto.k0444'));
                return false;
            }
            window.open(httpsend.mainURL() + 'index.html?type=preview');
        }
        if (type === 'tpl') {
            if (!saveTplName) {
                message.error(t('auto.k0441'));
                return false;
            }
            return JSON.stringify(nextStageJson);
        }
        if (type === 'page') {
            if (pageLoadFailedRef.current) {
                message.error(t('auto.k0444'));
                return false;
            }
            if (!savePageId || savePageId === '0') {
                message.error(t('auto.k0442'));
                return false;
            }
            setIsModalOpen(true);
            seteditModalOpen(false);
        }
        if (type === 'editpage') {
            if (savePageId && savePageId !== '0') {
                if (pageLoadFailedRef.current) {
                    message.error(t('auto.k0444'));
                    return false;
                }
                setIsModalOpen(true);
                seteditModalOpen(true);
            } else {
                setIsModalOpen(false);
                seteditModalOpen(false);
                newPage();
            }
        }
        return true;
    };

    const handleCreatedNewPage = async (createdPageData, savefilename) => {
        const { stageWidth, stageHeight } = getStageSize();
        const { safeStageWidth, safeStageHeight } = getSafeStageSize();
        const { savePageType } = getPageMetaState();
        setStageDimensions({
            width: stageWidth,
            height: stageHeight,
            scalex: 1,
            scaley: 1,
        });
        setcanvasScale(100);
        setsavePageId(createdPageData.id);
        setsavePageTxt(createdPageData.PageTxt);
        multiDragRef.current = {
            active: false,
            draggedId: null,
            startPositions: {},
            pendingPositions: null,
        };
        clearSnapGuides();
        selectShapes([]);
        selectedIdsRef.current = [];
        setSelectedId(null);
        selectedIdRef.current = null;
        setDragShape(null);
        settoolType(null);
        setHoverHighlightIds([]);
        setImages([]);
        setBackgroundImage(null);
        setalarmCatch('1');
        alarmCatchRef.current = '1';
        imagesRef.current = [];
        setChart([], null, null);
        resetHistoryWithInitialSnapshot([], null, {
            width: safeStageWidth, height: safeStageHeight, alarmCatch: '1',
        });
        if (savePageType === '1') {
            const cleanEmptyStage = JSON.stringify({
                attrs: { width: safeStageWidth, height: safeStageHeight },
                className: 'Stage',
                children: [{
                    attrs: {},
                    className: 'Layer',
                    children: [{
                        attrs: {
                            x: 0,
                            y: 0,
                            width: safeStageWidth,
                            height: safeStageHeight,
                            fill: '#040B38',
                            id: 'canvasBackground',
                            draggable: false,
                            alarmCatch: '1',
                        },
                        className: 'Rect',
                    }],
                }],
            });
            const fileres = await httpsend.getDataLocal('savePage', { name: savefilename, pagecon: JSON.stringify(cleanEmptyStage) });
            if (fileres && fileres.code === 100) {
                message.success(t('auto.k0443'));
                setSavedStatus(savedStatus);
                markPageLoaded();
            } else {
                message.error(t('auto.k0444'));
            }
        } else {
            message.success(t('auto.k0443'));
            setSavedStatus(savedStatus);
            markPageLoaded();
        }
    };

    const handleConfirmSaveCurrentPage = async () => {
        if (savingPageRef.current) return;
        if (pageLoadFailedRef.current) {
            message.error(t('auto.k0444'));
            return;
        }
        const { savePageId, savePageName, savePageType, savePageTxt } = getPageMetaState();
        savingPageRef.current = true;
        let saveSucceeded = false;
        try {
            const freshStageJson = buildPageJson() || getStageJsonValue();
            const savejson = JSON.stringify(freshStageJson);
            if (savePageId && savePageName) {
                const res = await httpsend.getData('ChangeDmpageKey', { id: savePageId });
                if (res && res.code === 100) {
                    if (savePageType === '1') {
                        const res2 = await httpsend.getDataLocal('savePage', { name: savePageTxt, pagecon: savejson });
                        if (res2 && res2.code === 100) {
                            message.success(t('auto.k0443'));
                            setSavedStatus(savedStatus);
                            dirtyRef.current = false;
                            saveSucceeded = true;
                        } else {
                            message.error((res2 && res2.msg) || t('auto.k0444'));
                        }
                    } else {
                        message.success(t('auto.k0443'));
                        setSavedStatus(savedStatus);
                        dirtyRef.current = false;
                        saveSucceeded = true;
                    }
                } else {
                    message.error((res && res.msg) || t('auto.k0445'));
                }
            } else {
                message.error(t('auto.k0446'));
            }
        } catch (error) {
            message.error(t('auto.k0444'));
        } finally {
            savingPageRef.current = false;
        }
        if (saveSucceeded) {
            if (getEditModalOpen()) {
                newPage();
            }
            setIsModalOpen(false);
            seteditModalOpen(false);
        }
    };

    const handleSaveAndSwitchPendingPage = async () => {
        if (savingPageRef.current) return;
        if (pageLoadFailedRef.current) {
            message.error(t('auto.k0444'));
            return;
        }
        const { savePageId, savePageType, savePageTxt } = getPageMetaState();
        const pending = pendingSwitchRef.current;
        if (!savePageId || savePageId === '0' || !savePageTxt || savePageType !== '1') {
            message.error(t('auto.k0442'));
            return;
        }
        const savejsonRaw = buildPageJson();
        if (!savejsonRaw) {
            message.error(t('auto.k0444'));
            return;
        }
        const savejson = JSON.stringify(savejsonRaw);
        savingPageRef.current = true;
        try {
            let res;
            try {
                res = await httpsend.getData('ChangeDmpageKey', { id: savePageId });
            } catch (e) {
                message.error(t('auto.k0445'));
                return;
            }
            if (!res || res.code !== 100) {
                message.error((res && res.msg) || t('auto.k0445'));
                return;
            }
            let res2;
            try {
                res2 = await httpsend.getDataLocal('savePage', { name: savePageTxt, pagecon: savejson });
            } catch (e) {
                message.error(t('auto.k0444'));
                return;
            }
            if (!res2 || res2.code !== 100) {
                message.error((res2 && res2.msg) || t('auto.k0444'));
                return;
            }
            setSavedStatus(savedStatus);
            dirtyRef.current = false;
            lastSavedStageJsonRef.current = savejson;
            pendingSwitchRef.current = null;
            setSwitchConfirmBox(false);
            if (pending) {
                await performItemDragUrl(pending.dragUrl, pending.dragAttrs, pending.type);
            }
        } finally {
            savingPageRef.current = false;
        }
    };

    const handleDiscardAndSwitchPendingPage = async () => {
        const pending = pendingSwitchRef.current;
        pendingSwitchRef.current = null;
        setSwitchConfirmBox(false);
        dirtyRef.current = false;
        if (pending) {
            await performItemDragUrl(pending.dragUrl, pending.dragAttrs, pending.type);
        }
    };

    const loginOut = () => {
        ['wl', 'token', 'videoToken'].forEach((key) => {
            try { localStorage.removeItem(key); } catch (err) { /* ignore */ }
            try { sessionStorage.removeItem(key); } catch (err) { /* ignore */ }
        });
        window.location.href = './login.html';
    };

    return {
        applySnapForShape,
        onMouseDown,
        onMouseMove,
        onMouseUp,
        dealStringPage,
        performItemDragUrl,
        handleItemDragUrl,
        newPage,
        savePage,
        handleCreatedNewPage,
        handleConfirmSaveCurrentPage,
        handleSaveAndSwitchPendingPage,
        handleDiscardAndSwitchPendingPage,
        loginOut,
    };
};
