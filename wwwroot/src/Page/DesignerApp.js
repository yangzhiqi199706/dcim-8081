import { batchTargets, componentType } from './batchScope';
import { getSafeMatches } from './searchSelection';
import { createDesignerHistory } from './designerHistory';
import { inventory, replacementRows, readSnapshots } from './bindingInventory';
import { RopePen } from './LeakRopeView';
import RoomEditor from './BlenderRoom/Editor';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Group, Layer, Stage, Text } from 'react-konva';
import Close from '@mui/icons-material/Close';
import { Button, Select, message } from 'antd';
import httpsend from '../Assets/httpsend';
import DesignerRibbonToolbar from './DesignerRibbonToolbar';
import ItemBox from './ItemBox';
import useTextQuickEdit from './useTextQuickEdit';
import ElementAttr, { applyCommonAttributeToSelection, applyHostBindingToSelection } from './ElementAttr';
import ElementSvg from './ElementSvg';
import InspectorPanel, { SelectedComponentHeader } from './InspectorPanel';
import InterfaceProperties from './InterfaceProperties';
import setChart from './SetChart';
import { t } from '../i18n';
import { shouldRequireDesignerLogin } from '../designerLoginAccess';
import { getLogoConfig, persistLogoRuntimeConfig } from '../config/logoConfig';
import KeyboardShortcutsModal from './KeyboardShortcutsModal';
import DesignerAssistDialog from './DesignerAssistDialog';
import PreflightModal from './PreflightModal';
import DataSimulationModal from './DataSimulationModal';
import DataSourceHealthModal from './DataSourceHealthModal';
import RemoteSyncModal from './RemoteSyncModal';
import GlobalDataSourceModal from './GlobalDataSourceModal';
import BatchBindDialog from './BatchBindDialog';
import { readGlobalDataSource } from '../Assets/globalDataSource';
import { validatePageElements } from './pageValidation';
import { validateDataBindingAvailability } from './dataBindingAvailability';
import { applySimulationOverrides, getSimulatableElements } from './simulationOverrides';
import { getDataSourceHealthReport } from './dataSourceHealth';
import {
    calculateMultiDragFrame,
    createMultiDragSession,
    offsetMultiDragPositions,
} from './multiDragRuntime';
import {
    createDeviceParameterOptions,
    createParameterReplacementContext,
    createParameterReplacementMappingPlan,
    createParameterReplacementRequestGuard,
    isParameterReplacementSelectionCurrent,
    replaceSelectedParameterBindingMappings,
} from './parameterReplacement';
import {
    createMasterControlDefinition,
    instantiateMasterControl,
    isMasterControlDefinition,
} from './masterControlLibrary';
import { getSelectAllSelectionState } from './designerSelection';
import { isTextBoxShape } from './textBoxModel';
import { cabinetBatchBindings } from './cabinetBatch';
import { readTextStyleClipboard } from './textStyleClipboard';
import MicroModule3DEditorModal from './MicroModule3D/Editor';
import { rekeyMicroModule3DShape } from './MicroModule3D/model';
import {
    ZOOM_MAX_PERCENT,
    ZOOM_MIN_PERCENT,
    buildAlignmentUnitsForShapes,
    buildGroupMetricsForShapes,
    buildGuideCandidatesForStage,
    buildSnapGuideLineForStage,
    computeSnappedMetrics,
    getBoundedDragPositionForStage,
    getBoundedTransformerBoxForStage,
    normalizeStageSize,
    syncSelectionMarqueeRect,
    updateSnapGuideNodes,
} from './designer/designerGeometryAndSnap';
import {
    buildDmPageCascaderOptions,
    serializeStageJsonForPersistence,
} from './designer/designerAlignmentAndBatchTools';
import {
    buildInterfaceStructure,
    createDroppedComponentShape,
    getStructureItemLabel,
} from './designer/designerClipboardAndStructure';
import {
    createDesignerSelectionActions,
    syncKonvaPositionsForStage,
} from './designer/designerSelectionActions';
import { createDesignerToolAndAssistActions } from './designer/designerToolAndAssistActions';
import { createDesignerPagePersistenceActions } from './designer/designerPagePersistence';
import { useCanvasZoomAndPan } from './designer/useCanvasZoomAndPan';
import DesignerActiveStage from './designer/DesignerActiveStage';
import DesignerPageDialogs from './designer/DesignerPageDialogs';
import '../Assets/base.css';
import '../Assets/designer.css';
import '../Assets/inspector.css';

const DESIGNER_EMPTY_STATE_TEXT = '#e7eef1';
const isPreview = false;
let stagejson = '';

const loginState = localStorage.getItem('wl') || null;
if (!loginState && !isPreview && shouldRequireDesignerLogin(window.location.hostname)) {
    message.error(t('auto.k0333'), 2, function () {
        window.location.href = './login.html';
    });
}

function DesignerApp() {
    const [history] = useState(() => createDesignerHistory());
    const stageRef = useRef();
    const containerRef = useRef();

    const [dragUrl, setDragUrl] = useState();
    const [dragAttrs, setDragAttrs] = useState(null);
    const [dragShape, setDragShape] = useState(null);
    const [roomSession, setRoomSession] = useState(null);
    const [microModuleEditorSession, setMicroModuleEditorSession] = useState(null);
    const microModuleEditorOpenRef = useRef(false);
    microModuleEditorOpenRef.current = Boolean(microModuleEditorSession || roomSession);

    const [assist, setAssist] = useState(null);
    const [drawingRope, setDrawingRope] = useState(false);
    const [ropeEditId, setRopeEditId] = useState(null);
    const [brush, setBrush] = useState(null);
    const [continuous, setContinuous] = useState(false);
    const [images, setImages] = useState([]);
    const [copiedTextStyle, setCopiedTextStyle] = useState(() => readTextStyleClipboard());
    const imagesRef = useRef(images);

    const [selectedId, setSelectedId] = useState(null);
    const selectedIdRef = useRef(selectedId);
    const [selectedIds, selectShapes] = useState([]);
    const selectedIdsRef = useRef(selectedIds);
    const [marqueeHoverIds, setMarqueeHoverIds] = useState([]);
    const [hoverElementIds, setHoverElementIds] = useState([]);
    const layerRef = useRef();
    const transformRefids = useRef();
    const selectionRectRef = useRef();
    const selection = useRef({
        visible: false,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
    });
    const oldPos = useRef(null);

    const [toolType, settoolType] = useState(null);
    const [showIndex, setshowIndex] = useState(1);
    const [backgroundImage, setBackgroundImage] = useState();
    const [alarmCatch, setalarmCatch] = useState('1');
    const alarmCatchRef = useRef(alarmCatch);

    const [showsaveTplBox, setshowsaveTplBox] = useState(0);
    const [saveTplName, setsaveTplName] = useState();
    const [showMasterControlBox, setShowMasterControlBox] = useState(false);
    const [masterControlName, setMasterControlName] = useState('');
    const masterControlSelectionRef = useRef([]);

    const [savePagePidSel, setsavePagePidSel] = useState();
    const [showsavePageBox, setshowsavePageBox] = useState(0);
    const [savePageType, setsavePageType] = useState();
    const [savePagePid, setsavePagePid] = useState();
    const [savePageName, setsavePageName] = useState();
    const [savePageTxt, setsavePageTxt] = useState();
    const [savePageIndex, setsavePageIndex] = useState();
    const [savePageLink, setsavePageLink] = useState();
    const [savePageId, setsavePageId] = useState('0');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editModalOpen, seteditModalOpen] = useState(false);
    const [isOutOpen, setIsOutOpen] = useState(false);
    const [resetBox, setresetBox] = useState(false);
    const [batchBindOpen, setBatchBindOpen] = useState(false);
    const batchBindScopeIdsRef = useRef(null);
    const [pagedevList, setpagedevList] = useState([]);
    const resetScopeIdsRef = useRef(null);

    const [stageWidth, setstageWidth] = useState(1920);
    const [stageHeight, setstageHeight] = useState(1080);
    const [stageDimensions, setStageDimensions] = useState({
        width: stageWidth,
        height: stageHeight,
        scalex: 1,
        scaley: 1,
    });
    const safeStageWidth = normalizeStageSize(stageWidth, 1920);
    const safeStageHeight = normalizeStageSize(stageHeight, 1080);
    const displayedStageWidth = Math.round(safeStageWidth * (stageDimensions ? stageDimensions.scalex || 1 : 1));
    const displayedStageHeight = Math.round(safeStageHeight * (stageDimensions ? stageDimensions.scaley || 1 : 1));
    const [canvasScale, setcanvasScale] = useState(100);
    const [useSlaveId, setUseSlaveId] = useState(() => localStorage.getItem('UseSlaveID') === '1');

    const savedStatus = t('designer.saved');
    const modifiedStatus = t('designer.modified');
    const [saveStatusText, setSaveStatusText] = useState(savedStatus);
    const lastSavedStageJsonRef = useRef('');
    const saveStatusTimerRef = useRef(null);
    const dirtyRef = useRef(false);
    const suppressDirtyOnceRef = useRef(false);
    const savingPageRef = useRef(false);
    const pageLoadFailedRef = useRef(false);
    const pageLoadRequestIdRef = useRef(0);
    const currentPageTokenRef = useRef('init-' + Date.now());
    const [switchConfirmBox, setSwitchConfirmBox] = useState(false);
    const pendingSwitchRef = useRef(null);
    const [tabFlash, setTabFlash] = useState('');
    const [hoverHighlightIds, setHoverHighlightIds] = useState([]);

    const [textReplaceBox, setTextReplaceBox] = useState(false);
    const [textReplaceFind, setTextReplaceFind] = useState('');
    const [textReplaceTo, setTextReplaceTo] = useState('');
    const [parameterReplacementBox, setParameterReplacementBox] = useState(false);
    const [parameterReplacementContext, setParameterReplacementContext] = useState(null);
    const [parameterReplacementOptions, setParameterReplacementOptions] = useState([]);
    const [parameterReplacementTargets, setParameterReplacementTargets] = useState({});
    const [parameterReplacementKeywordFrom, setParameterReplacementKeywordFrom] = useState('');
    const [parameterReplacementKeywordTo, setParameterReplacementKeywordTo] = useState('');
    const [parameterReplacementLoading, setParameterReplacementLoading] = useState(false);
    const parameterReplacementRequestRef = useRef(createParameterReplacementRequestGuard());
    const [keyboardShortcutsOpen, setKeyboardShortcutsOpen] = useState(false);
    const [preflightOpen, setPreflightOpen] = useState(false);
    const [preflightFindings, setPreflightFindings] = useState([]);
    const preflightRequestIdRef = useRef(0);
    const [dataSourceHealthOpen, setDataSourceHealthOpen] = useState(false);
    const [dataSourceHealthReport, setDataSourceHealthReport] = useState(null);
    const [dataSourceHealthLoading, setDataSourceHealthLoading] = useState(false);
    const [dataSourceHealthLoadError, setDataSourceHealthLoadError] = useState(false);
    const dataSourceHealthRequestIdRef = useRef(0);
    const [simulationOpen, setSimulationOpen] = useState(false);
    const [simulationEnabled, setSimulationEnabled] = useState(false);
    const [simulationValues, setSimulationValues] = useState({});
    const [remoteSyncOpen, setRemoteSyncOpen] = useState(false);
    const [globalDataSourceOpen, setGlobalDataSourceOpen] = useState(false);
    const [globalDataSource, setGlobalDataSource] = useState(() => readGlobalDataSource());
    const getDataFromActiveSource = (path, payload, fallbackHost = '') => httpsend.getDataFrom(
        globalDataSource.enabled ? globalDataSource.host : fallbackHost,
        path,
        payload
    );
    const simulationEnabledRef = useRef(false);
    const simulatableElements = useMemo(() => getSimulatableElements(images), [images]);
    const renderImages = useMemo(
        () => simulationEnabled ? applySimulationOverrides(images, simulationValues) : images,
        [images, simulationEnabled, simulationValues]
    );

    useEffect(() => {
        simulationEnabledRef.current = simulationEnabled;
    }, [simulationEnabled]);

    useEffect(() => {
        let isDisposed = false;
        const syncSlaveIdConfig = async () => {
            try {
                const response = await httpsend.getData('GetLogoKey', {});
                const logoData = getLogoConfig(response);
                if (!logoData || isDisposed) return;
                const enabled = persistLogoRuntimeConfig(logoData);
                setUseSlaveId(enabled);
            } catch (error) {
                return;
            }
        };
        syncSlaveIdConfig();
        return () => {
            isDisposed = true;
        };
    }, []);

    useEffect(() => {
        if (savePageId === '0' || renderImages.length === 0) return;
        setChart(renderImages, selectedIdRef.current, null);
    }, [renderImages, savePageId]);

    const setSavedStatus = (text = savedStatus) => {
        if (saveStatusTimerRef.current) {
            clearTimeout(saveStatusTimerRef.current);
            saveStatusTimerRef.current = null;
        }
        setSaveStatusText(text);
        if (text !== modifiedStatus) {
            saveStatusTimerRef.current = setTimeout(() => {
                setSaveStatusText(savedStatus);
                saveStatusTimerRef.current = null;
            }, 1800);
        }
    };

    const syncKonvaPositionsToImagesRef = (onlyIds) => syncKonvaPositionsForStage(stageRef, imagesRef, onlyIds);

    const buildPageJson = () => {
        if (!stageRef.current) return '';
        syncKonvaPositionsToImagesRef();
        return serializeStageJsonForPersistence({
            rawStageJson: stageRef.current.toJSON(),
            safeStageWidth,
            safeStageHeight,
            shapes: imagesRef.current,
            backgroundImage,
            alarmCatch: alarmCatchRef.current,
        });
    };

    const markPageLoaded = () => {
        suppressDirtyOnceRef.current = true;
        dirtyRef.current = false;
        setTimeout(() => {
            dirtyRef.current = false;
            suppressDirtyOnceRef.current = false;
            if (saveStatusTimerRef.current) {
                clearTimeout(saveStatusTimerRef.current);
                saveStatusTimerRef.current = null;
            }
            setSaveStatusText(savedStatus);
        }, 0);
    };

    const pushShapesToHistory = (snapshot) => history.push(JSON.parse(JSON.stringify(snapshot)));
    const stepHistory = (direction, deselectCallback) => {
        const previous = history.step(direction);
        if (!previous) return;
        const stage = history.stage();
        setBackgroundImage(stage.backgroundImage);
        if (stage.alarmCatch !== undefined) {
            setalarmCatch(stage.alarmCatch);
            alarmCatchRef.current = stage.alarmCatch;
        }
        if (stage.width && stage.height && (stage.width !== safeStageWidth || stage.height !== safeStageHeight)) {
            setstageWidth(stage.width);
            setstageHeight(stage.height);
            setStageDimensions(current => ({ ...current, width: stage.width, height: stage.height }));
        }
        multiDragRef.current.pendingPositions = null;
        setImages(previous);
        imagesRef.current = previous;
        const edited = ropeEditId && previous.find(item => item.id === ropeEditId);
        if (edited) setDragShape(edited);
        else deselectCallback('handle');
        setChart(imagesRef.current, selectedIdRef.current, null);
    };
    const undoHistoryStep = (deselectCallback) => stepHistory(-1, deselectCallback);
    const redoHistoryStep = (deselectCallback) => stepHistory(1, deselectCallback);

    const getParameterReplacementSelectionIds = () => {
        if (Array.isArray(selectedIdsRef.current) && selectedIdsRef.current.length > 0) {
            return [...selectedIdsRef.current];
        }
        return selectedIdRef.current ? [selectedIdRef.current] : [];
    };

    const closeParameterReplacementDialog = () => {
        parameterReplacementRequestRef.current.invalidate();
        setParameterReplacementBox(false);
        setParameterReplacementLoading(false);
        setParameterReplacementContext(null);
        setParameterReplacementOptions([]);
        setParameterReplacementTargets({});
        setParameterReplacementKeywordFrom('');
        setParameterReplacementKeywordTo('');
    };

    const openParameterReplacementDialog = async () => {
        const ids = getParameterReplacementSelectionIds();
        const context = createParameterReplacementContext(imagesRef.current, ids);
        if (!context.valid) {
            message.warning(t(context.reasonKey));
            return;
        }

        const requestId = parameterReplacementRequestRef.current.begin();
        setParameterReplacementLoading(true);
        setParameterReplacementContext(context);
        setParameterReplacementOptions([]);
        setParameterReplacementTargets({});
        setParameterReplacementKeywordFrom('');
        setParameterReplacementKeywordTo('');
        setParameterReplacementBox(true);
        try {
            const response = await getDataFromActiveSource('GetDeviceListKey', { ComboBox: 'all' }, context.sourceHost);
            if (!parameterReplacementRequestRef.current.isCurrent(requestId)) return;
            const devices = response && Array.isArray(response.data) ? response.data : [];
            const device = devices.find((item) => item && (
                String(item.id) === context.deviceId || String(item.SlaveID) === context.deviceId
            ));
            const options = createDeviceParameterOptions(device);
            if (options.length === 0) {
                message.warning(t('parameterReplacement.unavailable'));
                return;
            }
            setParameterReplacementOptions(options);
        } catch (error) {
            if (parameterReplacementRequestRef.current.isCurrent(requestId)) {
                message.error(t('parameterReplacement.unavailable'));
            }
        } finally {
            if (parameterReplacementRequestRef.current.isCurrent(requestId)) {
                setParameterReplacementLoading(false);
            }
        }
    };

    const applyParameterReplacement = () => {
        if (!parameterReplacementContext) {
            return;
        }
        if (!isParameterReplacementSelectionCurrent(parameterReplacementContext, getParameterReplacementSelectionIds())) {
            message.warning(t('parameterReplacement.selectionChanged'));
            closeParameterReplacementDialog();
            return;
        }
        const plan = createParameterReplacementMappingPlan(
            parameterReplacementContext.originalOptions,
            parameterReplacementOptions,
            parameterReplacementTargets,
            parameterReplacementKeywordFrom,
            parameterReplacementKeywordTo
        );
        if (plan.missingNames.length > 0) {
            message.warning(t('parameterReplacement.parameterNotFound').replace('{names}', plan.missingNames.join(t('common.listSeparator'))));
            return;
        }
        const mappings = plan.mappings;
        if (mappings.length === 0) {
            message.warning(t('parameterReplacement.selectReplacement'));
            return;
        }
        const result = replaceSelectedParameterBindingMappings(
            imagesRef.current,
            parameterReplacementContext,
            mappings
        );
        if (result.changedCount === 0) {
            message.warning(t('parameterReplacement.nothingMatched'));
            return;
        }
        imagesRef.current = result.shapes;
        setImages(result.shapes);
        history.push(JSON.parse(JSON.stringify(result.shapes)));
        setChart(result.shapes, selectedIdRef.current, null);
        message.success(t('parameterReplacement.replacedCount').replace('{count}', String(result.changedCount)));
        closeParameterReplacementDialog();
    };

    const prepareKeywordParameterReplacement = () => {
        if (!parameterReplacementContext) {
            return;
        }
        const plan = createParameterReplacementMappingPlan(
            parameterReplacementContext.originalOptions,
            parameterReplacementOptions,
            {},
            parameterReplacementKeywordFrom,
            parameterReplacementKeywordTo
        );
        if (plan.mappings.length === 0) {
            message.warning(t('parameterReplacement.selectReplacement'));
            return;
        }
        setParameterReplacementTargets((current) => {
            const nextTargets = { ...current };
            plan.mappings.forEach((mapping) => {
                nextTargets[mapping.originalName] = mapping.replacement.value;
            });
            return nextTargets;
        });
    };

    useEffect(() => {
        const handleBeforeUnload = (e) => {
            if (isPreview) return undefined;
            if (!dirtyRef.current) return undefined;
            const curPageId = savePageIdRef.current;
            const curPageType = savePageTypeRef.current;
            const curPageTxt = savePageTxtRef.current;
            if (!curPageId || curPageId === '0') return undefined;
            if (curPageType !== '1' || !curPageTxt) return undefined;
            e.preventDefault();
            e.returnValue = t('designer.leaveUnsaved');
            return e.returnValue;
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            if (saveStatusTimerRef.current) {
                clearTimeout(saveStatusTimerRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (!savePageId || savePageId === '0') return undefined;
        setshowIndex(1);
        setTabFlash('component');
        const timer = setTimeout(() => {
            setTabFlash('');
        }, 650);
        return () => clearTimeout(timer);
    }, [savePageId]);

    const initialImagesSnapshotRef = useRef(false);
    const saveStatusTextRef = useRef(savedStatus);
    const savePageIdRef = useRef(savePageId);
    const savePageTypeRef = useRef(savePageType);
    const savePageTxtRef = useRef(savePageTxt);
    useEffect(() => { savePageIdRef.current = savePageId; }, [savePageId]);
    useEffect(() => { savePageTypeRef.current = savePageType; }, [savePageType]);
    useEffect(() => { savePageTxtRef.current = savePageTxt; }, [savePageTxt]);
    useEffect(() => {
        saveStatusTextRef.current = saveStatusText;
    }, [saveStatusText]);
    useEffect(() => {
        if (!initialImagesSnapshotRef.current) {
            initialImagesSnapshotRef.current = true;
            return;
        }
        if (suppressDirtyOnceRef.current) {
            dirtyRef.current = false;
            return;
        }
        dirtyRef.current = true;
        if (saveStatusTextRef.current !== modifiedStatus) {
            if (saveStatusTimerRef.current) {
                clearTimeout(saveStatusTimerRef.current);
                saveStatusTimerRef.current = null;
            }
            setSaveStatusText(modifiedStatus);
        }
    }, [images, backgroundImage, alarmCatch, modifiedStatus]);

    const [deviceChoices, setDeviceChoices] = useState({});
    const loadSnapshots = entries => {
        const primary = getDataFromActiveSource('GetDeviceListKey', { ComboBox: 'all' });
        return readSnapshots(entries, async host => {
            const response = !host || globalDataSource.enabled ? await primary
                : await getDataFromActiveSource('GetDeviceListKey', { ComboBox: 'all' }, host);
            return response && response.data;
        });
    };
    useEffect(() => {
        let active = true;
        setDeviceChoices({});
        setpagedevList([]);
        if (resetBox) {
            const entries = inventory(imagesRef.current, resetScopeIdsRef.current, { editableOnly: true });
            loadSnapshots(entries).then(snapshots => {
                if (active) setpagedevList(replacementRows(entries, snapshots, useSlaveId));
            });
        }
        return () => { active = false; };
    }, [resetBox, useSlaveId, globalDataSource, savePageId]);

    const clearBatchDialogs = () => {
        batchBindScopeIdsRef.current = null;
        resetScopeIdsRef.current = null;
        setBatchBindOpen(false);
        setresetBox(false);
    };

    const stageDimensionsRef = useRef(stageDimensions);
    useEffect(() => { stageDimensionsRef.current = stageDimensions; }, [stageDimensions]);
    const canvasScaleRef = useRef(canvasScale);
    useEffect(() => { canvasScaleRef.current = canvasScale; }, [canvasScale]);

    const getBoundedDragPosition = (metrics, x, y) => (
        getBoundedDragPositionForStage(stageWidth, stageHeight, metrics, x, y)
    );

    const getBoundedTransformerBox = (oldBox, newBox) => (
        getBoundedTransformerBoxForStage(stageWidth, stageHeight, oldBox, newBox)
    );

    const multiDragRef = useRef({
        active: false,
        draggedId: null,
        startPositions: {},
        pendingPositions: null,
    });
    const pendingDragFollowerIdsRef = useRef(new Set());

    const applyMultiDragPositions = (positionMap, cachedNodesById = null) => {
        if (!positionMap) return;
        const stage = stageRef.current ? stageRef.current.getStage() : null;
        if (!stage) return;
        let touchedLayer = null;
        Object.keys(positionMap).forEach((id) => {
            const node = cachedNodesById && cachedNodesById[id]
                ? cachedNodesById[id]
                : stage.findOne('#' + id);
            if (!node) return;
            node.position(positionMap[id]);
            if (!touchedLayer) touchedLayer = node.getLayer();
        });
        if (touchedLayer) touchedLayer.batchDraw();
    };

    const {
        getShapeGroupId,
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
        copySelectionToClipboard,
        cutSelectionToClipboard,
        pasteClipboardSelection,
        openTextReplaceDialog,
        applyTextReplace,
        locateInspectorElement,
        commitMultiDragPositions,
        moveSelectionByArrow,
    } = createDesignerSelectionActions({
        moveHistory: history.move,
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
        getStageSize: () => ({ stageWidth, stageHeight }),
        stageDimensionsRef,
        getSavePageId: () => savePageId,
        currentPageTokenRef,
        syncKonvaPositionsToImagesRef,
        pushShapesToHistory,
        setTextReplaceFind,
        setTextReplaceTo,
        setTextReplaceBox,
        applyMultiDragPositions,
    });

    const canGroupSelection = selectedIds.length >= 2;
    const canUngroupSelection = isSelectionSingleGroup();
    const canSaveMasterControl = selectedId !== null || selectedIds.length > 0;

    const selectCanvasElements = (shapes) => {
        const nextSelection = getSelectAllSelectionState(shapes);
        selectShapes(nextSelection.selectedIds);
        selectedIdsRef.current = nextSelection.selectedIds;
        setSelectedId(nextSelection.selectedId);
        selectedIdRef.current = nextSelection.selectedId;
        const primaryShape = imagesRef.current.find((shape) => shape.id === nextSelection.selectedId);
        setDragShape(primaryShape || null);
        settoolType(null);
        setshowIndex(1);
    };

    const selectAllElements = () => {
        selectCanvasElements(imagesRef.current);
    };

    const selectMatches = (ids, anchorId) => {
        if (simulationEnabledRef.current || drawingRope || !ids.length) return;
        const current = imagesRef.current;
        const safe = getSafeMatches(current, ids);
        if (safe.ids.length !== ids.length) {
            message.warning(t('bulk.stale'));
            return;
        }
        const wanted = new Set(safe.ids);
        const targets = current.filter(s => wanted.has(s.id));
        const anchor = targets.find(s => s.id === anchorId);
        setAssist(null);
        setBrush(null);
        selectCanvasElements(anchor ? [anchor, ...targets.filter(s => s !== anchor)] : targets);
        if (!anchor) scrollToStructureTarget(targets[0].id, false);
    };

    const openRopeEditor = shapeId => {
        // A double-click may arrive before the normal deferred single selection finishes.
        selectStructureTarget(shapeId, false);
        setshowIndex(1);
        setRopeEditId(shapeId);
    };


    const alignmentAnchorIds = useMemo(() => {
        if (!Array.isArray(selectedIds) || selectedIds.length < 2) return [];
        const anchorId = selectedIds[0];
        if (!anchorId) return [];
        const anchorShape = imagesRef.current.find((s) => s.id === anchorId);
        if (!anchorShape) return [];
        const anchorGroupId = getShapeGroupId(anchorShape);
        if (anchorGroupId) {
            return selectedIds.filter((id) => getShapeGroupId(id) === anchorGroupId);
        }
        return [anchorId];
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedIds, images]);

    const getInterfaceStructure = () => buildInterfaceStructure(images);

    const closeMasterControlSaveDialog = () => {
        masterControlSelectionRef.current = [];
        setMasterControlName('');
        setShowMasterControlBox(false);
    };

    const openMasterControlSaveDialog = () => {
        syncKonvaPositionsToImagesRef();
        const selectionShapes = getClipboardSelectionShapes();
        if (selectionShapes.length === 0) {
            message.warning(t('masterControls.selectionRequired'));
            return;
        }
        masterControlSelectionRef.current = JSON.parse(JSON.stringify(selectionShapes));
        setMasterControlName('');
        setShowMasterControlBox(true);
    };

    const saveMasterControl = async () => {
        const name = masterControlName.trim();
        if (!name) {
            message.warning(t('masterControls.nameRequired'));
            return;
        }
        const definition = createMasterControlDefinition(name, masterControlSelectionRef.current);
        if (!definition) {
            message.warning(t('masterControls.selectionRequired'));
            return;
        }
        try {
            const result = await httpsend.getDataLocal('saveMasterControl', { name, definition });
            if (result && result.code === 100) {
                message.success(t('masterControls.saveSuccess'));
                closeMasterControlSaveDialog();
                return;
            }
            message.error((result && result.msg) || t('masterControls.saveFailed'));
        } catch (error) {
            message.error(t('masterControls.saveFailed'));
        }
    };

    const [snapEnabled, setSnapEnabled] = useState(true);
    const [snapThreshold, setSnapThreshold] = useState(6);
    const snapGuideVRef = useRef(null);
    const snapGuideHRef = useRef(null);
    const snapGuideVDomRef = useRef(null);
    const snapGuideHDomRef = useRef(null);
    const selectionRectDomRef = useRef(null);

    const updateSnapGuides = (guideData) => {
        updateSnapGuideNodes({
            guideData,
            stage: stageRef.current,
            vNode: snapGuideVRef.current,
            hNode: snapGuideHRef.current,
            vDom: snapGuideVDomRef.current,
            hDom: snapGuideHDomRef.current,
        });
    };
    const clearSnapGuides = () => updateSnapGuides(null);

    const buildGroupMetrics = (ids, positionMap = null) => {
        const stage = stageRef.current ? stageRef.current.getStage() : null;
        return buildGroupMetricsForShapes(stage, imagesRef.current, ids, positionMap);
    };

    const getAlignmentUnits = (ids) => {
        const stage = stageRef.current ? stageRef.current.getStage() : null;
        return buildAlignmentUnitsForShapes(stage, imagesRef.current, ids, getShapeGroupId);
    };

    const buildGuideCandidates = (excludeIds = []) => {
        const stage = stageRef.current ? stageRef.current.getStage() : null;
        return buildGuideCandidatesForStage(stage, imagesRef.current, stageWidth, stageHeight, excludeIds);
    };

    const getSnappedMetrics = (metrics, excludeIds = [], cachedGuideCandidates = null) => {
        const candidates = cachedGuideCandidates || buildGuideCandidates(excludeIds);
        return computeSnappedMetrics(metrics, candidates, snapThreshold);
    };

    const buildSnapGuideLine = (snapX, snapY, metrics, matchX, matchY) => (
        buildSnapGuideLineForStage(snapX, snapY, metrics, matchX, matchY, stageWidth, stageHeight)
    );

    const getBoundedMultiDragPositions = (positionMap, ids, groupMetrics = null) => {
        if (!positionMap || !Array.isArray(ids) || ids.length === 0) return positionMap;
        const currentGroupMetrics = groupMetrics || buildGroupMetrics(ids, positionMap);
        if (!currentGroupMetrics) return positionMap;
        const boundedGroup = getBoundedDragPosition(currentGroupMetrics, currentGroupMetrics.x, currentGroupMetrics.y);
        const offsetX = boundedGroup.x - currentGroupMetrics.x;
        const offsetY = boundedGroup.y - currentGroupMetrics.y;
        if (offsetX === 0 && offsetY === 0) return positionMap;
        return offsetMultiDragPositions(positionMap, offsetX, offsetY);
    };

    const openPreflight = async () => {
        syncKonvaPositionsToImagesRef();
        const findings = validatePageElements(imagesRef.current, {
            stageWidth: safeStageWidth,
            stageHeight: safeStageHeight,
        });
        const requestId = preflightRequestIdRef.current + 1;
        preflightRequestIdRef.current = requestId;
        setPreflightFindings(findings);
        setPreflightOpen(true);

        try {
            const snapshots = await loadSnapshots(inventory(imagesRef.current));
            if (preflightRequestIdRef.current !== requestId) return;
            setPreflightFindings(findings.concat(validateDataBindingAvailability(imagesRef.current, snapshots)));
        } catch (error) {
            // Keep deterministic preflight findings when live source check is unavailable.
        }
    };

    const refreshDataSourceHealth = async () => {
        const requestId = dataSourceHealthRequestIdRef.current + 1;
        dataSourceHealthRequestIdRef.current = requestId;
        setDataSourceHealthLoading(true);
        setDataSourceHealthLoadError(false);

        try {
            const snapshots = await loadSnapshots(inventory(imagesRef.current));
            if (dataSourceHealthRequestIdRef.current !== requestId) return;
            setDataSourceHealthLoadError(snapshots.size === 0);
            setDataSourceHealthReport(getDataSourceHealthReport(imagesRef.current, snapshots));
        } catch (error) {
            if (dataSourceHealthRequestIdRef.current === requestId) setDataSourceHealthLoadError(true);
        } finally {
            if (dataSourceHealthRequestIdRef.current === requestId) setDataSourceHealthLoading(false);
        }
    };

    const openDataSourceHealth = async () => {
        syncKonvaPositionsToImagesRef();
        setDataSourceHealthOpen(true);
        await refreshDataSourceHealth();
    };

    const locatePreflightElement = (elementId) => locateInspectorElement(elementId, setPreflightOpen);
    const locateDataSourceHealthElement = (elementId) => locateInspectorElement(elementId, setDataSourceHealthOpen);

    useLayoutEffect(() => {
        if (!multiDragRef.current.active) return;
        const positions = multiDragRef.current.pendingPositions;
        if (positions) applyMultiDragPositions(positions, multiDragRef.current.nodesById);
    });

    const checkDeselect = async () => {
        selectShapes([]);
        selectedIdsRef.current = [];
        setSelectedId(null);
        selectedIdRef.current = null;
        setDragShape(null);
        settoolType(null);
    };

    const onClickTap = async (e) => {
        if (e === 'handle') {
            checkDeselect();
            return;
        }
        const { x1, x2, y1, y2 } = selection.current;
        const moved = x1 !== x2 || y1 !== y2;
        if (moved) {
            return;
        }
        const stage = e.target.getStage();
        const layer = layerRef.current;
        const tr = transformRefids.current;

        if (e.target === stage || e.target.id() === 'canvasBackground') {
            checkDeselect();
            return;
        }
        const metaPressed = e.evt.ctrlKey || e.evt.metaKey;
        const findShapeById = (shapeId) => imagesRef.current.find((shape) => shape.id === shapeId);
        let clickedNode = e.target;
        let clickedShape = null;
        while (clickedNode && clickedNode !== stage) {
            if (clickedNode.attrs && clickedNode.attrs.moduleJson) {
                clickedShape = findShapeById(clickedNode.attrs.id);
                if (clickedShape) break;
            }
            clickedNode = clickedNode.getParent();
        }
        if (!clickedShape) return;
        const clickedShapeId = clickedShape.id;
        const isSelected = tr.nodes().indexOf(clickedNode) >= 0
            || (selectedIdsRef.current && selectedIdsRef.current.includes(clickedShapeId));
        if (clickedShape.draggable === false) { message.error(t('auto.k0361')); return; }
        const clickedGroupIds = getUnlockedExpandedSelectionIds(clickedShapeId);
        if (!metaPressed && !isSelected) {
            selectShapes([]);
            selectedIdsRef.current = [];
            return;
        } else if (metaPressed && isSelected) {
            const removeSet = new Set(clickedGroupIds);
            const nextIds = (selectedIdsRef.current || []).filter((oldId) => !removeSet.has(oldId));
            selectedIdsRef.current = nextIds;
            selectShapes(nextIds);
            if (typeof setSelectedId === 'function') {
                const shapeList = typeof imagesRef !== 'undefined' && imagesRef && Array.isArray(imagesRef.current)
                    ? imagesRef.current
                    : (typeof images !== 'undefined' && Array.isArray(images) ? images : []);
                if (nextIds.length === 0) {
                    setSelectedId(null);
                    if (typeof selectedIdRef !== 'undefined' && selectedIdRef) selectedIdRef.current = null;
                    if (typeof setDragShape === 'function') setDragShape(null);
                } else {
                    const nextPrimaryId = nextIds[0];
                    setSelectedId(nextPrimaryId);
                    if (typeof selectedIdRef !== 'undefined' && selectedIdRef) selectedIdRef.current = nextPrimaryId;
                    if (typeof setDragShape === 'function') {
                        setDragShape(shapeList.find((s) => s && s.id === nextPrimaryId) || null);
                    }
                }
            }
        } else if (metaPressed && !isSelected) {
            selectShapes((oldShapes) => {
                let resShapes = oldShapes;
                const shapeList = typeof imagesRef !== 'undefined' && imagesRef && Array.isArray(imagesRef.current)
                    ? imagesRef.current
                    : (typeof images !== 'undefined' && Array.isArray(images) ? images : []);
                if (selectedId && oldShapes.indexOf(selectedId) === -1) {
                    const isDragIndex = shapeList.findIndex((findid) => selectedId === findid.id);
                    if (isDragIndex !== -1 && shapeList[isDragIndex].draggable !== false) {
                        const prevGroupIds = getUnlockedExpandedSelectionIds(selectedId);
                        prevGroupIds.forEach((id) => {
                            if (!resShapes.includes(id)) resShapes = [...resShapes, id];
                        });
                    }
                }
                clickedGroupIds.forEach((id) => {
                    if (!resShapes.includes(id)) resShapes = [...resShapes, id];
                });
                selectedIdsRef.current = resShapes;
                return resShapes;
            });
        }
        layer.draw();
    };
    const updateSelectionRect = (type) => {
        syncSelectionMarqueeRect({
            type,
            node: selectionRectRef.current,
            domNode: selectionRectDomRef.current,
            stage: stageRef.current,
            selectionState: selection.current,
        });
    };

    const {
        applySnapForShape,
        onMouseDown,
        onMouseMove,
        onMouseUp,
        dealStringPage,
        handleItemDragUrl,
        newPage,
        savePage,
        handleCreatedNewPage,
        handleConfirmSaveCurrentPage,
        handleSaveAndSwitchPendingPage,
        handleDiscardAndSwitchPendingPage,
        loginOut,
    } = createDesignerPagePersistenceActions({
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
        getStageDimensions: () => stageDimensions,
        getStageSize: () => ({ stageWidth, stageHeight }),
        getSafeStageSize: () => ({ safeStageWidth, safeStageHeight }),
        getSnapEnabled: () => snapEnabled,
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
        getPageMetaState: () => ({
            savePageId,
            savePageType,
            savePageTxt,
            savePageName,
            saveTplName,
        }),
        setsavePageId,
        setsavePageType,
        setsavePageTxt,
        setsavePageName,
        setsavePagePid,
        setsavePageIndex,
        setsavePageLink,
        setshowsavePageBox,
        setIsModalOpen,
        getEditModalOpen: () => editModalOpen,
        seteditModalOpen,
        savedStatus,
        setSavedStatus,
        markPageLoaded,
        buildPageJson,
        setRoomSession,
        resetHistoryWithInitialSnapshot: (initialShapes, background, stage) =>
            history.reset(JSON.parse(JSON.stringify(initialShapes)), background, stage),
        clearBatchDialogs,
        setStageJsonValue: (nextVal) => {
            stagejson = nextVal;
        },
        getStageJsonValue: () => stagejson,
    });

    const createMultiDragSessionForSelection = (stage, ids, draggedId) => {
        const startPositions = {};
        const nodesById = {};
        ids.forEach((id) => {
            const node = stage.findOne('#' + id);
            if (node) {
                startPositions[id] = { x: node.x(), y: node.y() };
                nodesById[id] = node;
                return;
            }
            const currentShape = imagesRef.current.find((item) => item.id === id);
            if (currentShape) {
                startPositions[id] = { x: Number(currentShape.x) || 0, y: Number(currentShape.y) || 0 };
            }
        });
        return createMultiDragSession({
            ids,
            draggedId,
            startPositions,
            nodesById,
            groupMetrics: buildGroupMetrics(ids),
            guideCandidates: snapEnabled ? buildGuideCandidates(ids) : null,
        });
    };

    const handleShapeDragStart = (e, shape) => {
        const stage = stageRef.current ? stageRef.current.getStage() : null;
        if (!stage) return;
        const expandedSelectedIds = expandDragSelectionIds(selectedIdsRef.current, shape.id);
        const dragSelectedIds = expandedSelectedIds.filter((id) => {
            const currentShape = imagesRef.current.find((item) => item.id === id);
            return currentShape && currentShape.draggable !== false;
        });
        if (!Array.isArray(dragSelectedIds) || dragSelectedIds.length <= 1 || !dragSelectedIds.includes(shape.id)) {
            multiDragRef.current = {
                active: false,
                draggedId: null,
                startPositions: {},
                pendingPositions: null,
            };
            pendingDragFollowerIdsRef.current = new Set();
            return;
        }
        multiDragRef.current = createMultiDragSessionForSelection(stage, dragSelectedIds, shape.id);
        const followers = new Set();
        dragSelectedIds.forEach((id) => {
            if (id !== shape.id) followers.add(id);
        });
        pendingDragFollowerIdsRef.current = followers;
    };

    const handleShapeDragMove = (e, shape) => {
        let dragSession = multiDragRef.current;
        let dragSelectedIds = dragSession.ids || [];
        let isMultiDrag = dragSession.active
            && dragSession.draggedId === shape.id
            && dragSelectedIds.length > 1
            && dragSelectedIds.includes(shape.id);
        if (!isMultiDrag) {
            const expandedSelectedIds = expandDragSelectionIds(selectedIdsRef.current, shape.id);
            dragSelectedIds = expandedSelectedIds.filter((id) => {
                const currentShape = imagesRef.current.find((item) => item.id === id);
                return currentShape && currentShape.draggable !== false;
            });
            isMultiDrag = dragSelectedIds.length > 1 && dragSelectedIds.includes(shape.id);
            if (isMultiDrag) {
                const stage = stageRef.current ? stageRef.current.getStage() : null;
                if (stage) {
                    dragSession = createMultiDragSessionForSelection(stage, dragSelectedIds, shape.id);
                    multiDragRef.current = dragSession;
                } else {
                    isMultiDrag = false;
                }
            }
        }
        if (!isMultiDrag) {
            multiDragRef.current = {
                active: false,
                draggedId: null,
                startPositions: {},
                pendingPositions: null,
            };
            applySnapForShape(e.target, shape);
            return;
        }
        if (!snapEnabled) {
            clearSnapGuides();
        }
        const frame = calculateMultiDragFrame(dragSession, { x: e.target.x(), y: e.target.y() });
        if (!frame) {
            applySnapForShape(e.target, shape);
            return;
        }
        let nextPositions = frame.positions;
        let groupMetrics = frame.groupMetrics;
        if (snapEnabled && groupMetrics) {
            const { matchX, matchY, snappedMetrics } = getSnappedMetrics(
                groupMetrics,
                dragSelectedIds,
                dragSession.guideCandidates,
            );
            if (matchX || matchY) {
                const offsetX = snappedMetrics.x - groupMetrics.x;
                const offsetY = snappedMetrics.y - groupMetrics.y;
                nextPositions = offsetMultiDragPositions(nextPositions, offsetX, offsetY);
                groupMetrics = snappedMetrics;
                updateSnapGuides(buildSnapGuideLine(
                    matchX ? matchX.guide.value : null,
                    matchY ? matchY.guide.value : null,
                    snappedMetrics,
                    matchX,
                    matchY,
                ));
            } else {
                clearSnapGuides();
            }
        } else {
            clearSnapGuides();
        }
        nextPositions = getBoundedMultiDragPositions(nextPositions, dragSelectedIds, groupMetrics);
        applyMultiDragPositions(nextPositions, dragSession.nodesById);
        multiDragRef.current.pendingPositions = nextPositions;
    };

    const handleOnDrop = (e) => {
        if (simulationEnabledRef.current) return;
        if (!dragAttrs || !stageRef.current) return;
        if (e) {
            e.preventDefault();
            stageRef.current.setPointersPositions(e);
        }
        if (isMasterControlDefinition(dragAttrs)) {
            const stage = stageRef.current;
            const pointer = stage && stage.getPointerPosition ? stage.getPointerPosition() : null;
            if (!pointer) return;

            const scaleX = Number(stageDimensions.scalex) || 1;
            const scaleY = Number(stageDimensions.scaley) || 1;
            const existingIds = new Set(imagesRef.current.map((shape) => String(shape.id)));
            const createCanvasShapeId = (index) => {
                let id = '';
                do {
                    id = `master_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 8)}`;
                } while (existingIds.has(id));
                existingIds.add(id);
                return id;
            };
            const instance = instantiateMasterControl(dragAttrs, {
                x: pointer.x / scaleX,
                y: pointer.y / scaleY,
            }, createCanvasShapeId);
            if (instance.shapes.length === 0) return;

            const instantiatedShapes = instance.shapes.map(rekeyMicroModule3DShape);
            const nextImages = imagesRef.current.concat(instantiatedShapes);
            setImages(nextImages);
            imagesRef.current = nextImages;
            history.push(JSON.parse(JSON.stringify(nextImages)));
            const firstShape = instantiatedShapes[0];
            if (instance.ids.length === 1) {
                selectShapes([]);
                selectedIdsRef.current = [];
            } else {
                selectShapes(instance.ids);
                selectedIdsRef.current = instance.ids;
            }
            setSelectedId(firstShape.id);
            selectedIdRef.current = firstShape.id;
            setDragShape(firstShape);
            setTimeout(() => setChart(JSON.parse(JSON.stringify(imagesRef.current)), firstShape.id, null));
            return;
        }
        if (typeof dragAttrs === 'string' || (dragAttrs && typeof dragAttrs === 'object' && dragAttrs.className === 'Stage')) {
            setsavePageType('1');
            dealStringPage(dragAttrs, true);
            setcanvasScale(100);
        } else {
            const pointer = stageRef.current.getPointerPosition ? stageRef.current.getPointerPosition() : null;
            if (!pointer) return;
            const shape = createDroppedComponentShape({
                pointer,
                stageDimensions,
                dragUrl,
                dragAttrs,
                existingShapes: imagesRef.current,
            });
            const nextImages = (imagesRef.current || []).concat([shape]);
            setImages(nextImages);
            imagesRef.current = nextImages;
            history.push(JSON.parse(JSON.stringify(nextImages)));

            setSelectedId(null);
            setDragShape(null);
            setTimeout(() => {
                setDragShape(shape);
                setSelectedId(shape.id);
                selectedIdRef.current = shape.id;
                setChart(JSON.parse(JSON.stringify(imagesRef.current)), selectedIdRef.current, null);
            });
        }
    };

    const handleShapeChange = (newShapeProps, refreshInspector) => {
        if (pendingDragFollowerIdsRef.current.has(newShapeProps && newShapeProps.id)) {
            pendingDragFollowerIdsRef.current.delete(newShapeProps.id);
            return;
        }
        if (multiDragRef.current.active) {
            const pending = multiDragRef.current.pendingPositions;
            multiDragRef.current = {
                active: false,
                draggedId: null,
                startPositions: {},
                pendingPositions: null,
            };
            pendingDragFollowerIdsRef.current = new Set();
            if (typeof clearSnapGuides === 'function') clearSnapGuides();
            if (pending) {
                commitMultiDragPositions(pending);
                return;
            }
        }
        if (!newShapeProps || newShapeProps.id === undefined || newShapeProps.id === null) return;
        const imagesToUpdate = JSON.parse(JSON.stringify(imagesRef.current || []));
        const findIndex = imagesToUpdate.findIndex((img) => img && img.id === newShapeProps.id);
        if (findIndex === -1) return;
        imagesToUpdate[findIndex] = JSON.parse(JSON.stringify(newShapeProps));
        setImages(imagesToUpdate);
        imagesRef.current = imagesToUpdate;
        history.push(JSON.parse(JSON.stringify(imagesToUpdate)));
        setChart(imagesRef.current, selectedIdRef.current, null);
        if (selectedIdsRef.current.length === 0) {
            if (refreshInspector === true) {
                setSelectedId(null);
                selectedIdRef.current = null;
                setDragShape(null);
                setTimeout(() => {
                    setSelectedId(newShapeProps.id);
                    selectedIdRef.current = newShapeProps.id;
                    setDragShape(newShapeProps);
                });
                return;
            }
            setSelectedId(newShapeProps.id);
            selectedIdRef.current = newShapeProps.id;
            setDragShape(newShapeProps);
        } else {
            selectShapes(selectedIdsRef.current);
        }
    };
    const commitBatch = (transform, expectedIds, originals) => {
        if (simulationEnabledRef.current || !selectedIdsRef.current.length) return false;
        const current = batchTargets(imagesRef.current, selectedIdsRef.current,
            selectedShapesForAttrPanel, expectedIds, originals);
        if (!current) {
            message.warning(t('bulk.stale'));
            return false;
        }
        const ids = current.map(s => s.id);
        syncKonvaPositionsToImagesRef(new Set(ids));
        const previous = imagesRef.current;
        const updated = transform(previous, ids);
        const changed = updated.filter((s,i) => s !== previous[i] && JSON.stringify(s) !== JSON.stringify(previous[i]));
        if (!changed.length) return false;
        imagesRef.current = updated;
        setImages(updated);
        history.push(JSON.parse(JSON.stringify(updated)));
        setDragShape(updated.find(s => s.id === selectedIdRef.current) || changed[0]);
        if (transformRefids.current) transformRefids.current.forceUpdate();
        setTimeout(() => setChart(imagesRef.current, selectedIdRef.current, null));
        if (originals) message.success(t('bulk.edited').replace('{n}', changed.length), 1);
        return true;
    };
    const handleBatchHostBindingChange = (binding, ids) => commitBatch(
        (all, selected) => applyHostBindingToSelection(all, selected, binding), ids);
    const handleBatchCommonAttributeChange = (attribute, value, ids) => commitBatch(
        (all, selected) => applyCommonAttributeToSelection(all, selected, attribute, value), ids);
    const handleBatchPatch = (fn, expectedIds, originals) => commitBatch((all, selected) => {
        const ids = new Set(selected);
        return all.map(s => ids.has(s.id) && s.draggable !== false ? fn(s) : s);
    }, expectedIds, originals);
    const batchScopeIsCurrent = captured => {
        const selected = getParameterReplacementSelectionIds();
        const valid = Array.isArray(captured)
            ? selected.length === captured.length && captured.every(id=>selected.includes(id))
            : !selected.length;
        if (!valid) message.warning(t('bulk.stale'));
        return valid && !simulationEnabledRef.current;
    };
    useEffect(() => { setAssist(null); setBrush(null); setDrawingRope(false); setRopeEditId(null); }, [savePageId, simulationEnabled]);
    useEffect(() => {
        if (ropeEditId && (drawingRope || brush || selectedIds.length || selectedId !== ropeEditId ||
            !dragShape || dragShape.draggable === false)) setRopeEditId(null);
    }, [ropeEditId, selectedId, selectedIds.length, dragShape, drawingRope, brush]);

    const {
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
        handleToolChange,
    } = createDesignerToolAndAssistActions({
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
        getSafeStageSize: () => ({ safeStageWidth, safeStageHeight }),
        getAssistState: () => assist,
        setAssist,
        getBrushState: () => ({ brush, continuous }),
        setBrush,
        setContinuous,
        getCopiedTextStyle: () => copiedTextStyle,
        setCopiedTextStyle,
        roomSession,
        setRoomSession,
        getMicroModuleEditorSession: () => microModuleEditorSession,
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
    });

    const onKeyDownRef = useRef(null);
    onKeyDownRef.current = (e) => {
        if (drawingRope) return;
        const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
        const isEditing = tag === 'input' || tag === 'textarea' || tag === 'select'
            || (e.target && e.target.isContentEditable);
        if (assist && assist.kind === 'search' && e.key === 'Escape') { setAssist(null); return; }
        if (assist || batchBindOpen || resetBox) return;
        if (isEditing) return;
        if (ropeEditId && ['Escape', 'Delete', 'Backspace'].includes(e.key)) {
            e.preventDefault();
            if (e.key === 'Escape') setRopeEditId(null);
            return;
        }
        if (brush && e.key === 'Escape') { setBrush(null); return; }
        if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'f' && !simulationEnabledRef.current && savePageId !== '0' && savePageType === '1') {
            e.preventDefault();
            setAssist({ kind: 'search' });
            return;
        }
        if (simulationEnabledRef.current) return;
        if (microModuleEditorOpenRef.current) return;
        const modifierPressed = e.ctrlKey || e.metaKey;
        if (modifierPressed && (e.key === 'A' || e.key === 'a')) {
            e.preventDefault();
            selectAllElements();
        } else if (e.ctrlKey && e.shiftKey && (e.key === 'J' || e.key === 'j')) {
            e.preventDefault();
            ungroupSelectedShapes();
        } else if (e.ctrlKey && (e.key === 'G' || e.key === 'g')) {
            e.preventDefault();
            groupSelectedShapes();
        } else if (e.ctrlKey && (e.key === 'C' || e.key === 'c')) {
            copySelectionToClipboard();
        } else if (e.ctrlKey && (e.key === 'X' || e.key === 'x')) {
            cutSelectionToClipboard();
        } else if (e.ctrlKey && (e.key === 'V' || e.key === 'v')) {
            pasteClipboardSelection();
        } else if (e.ctrlKey && e.key === 'ArrowUp') {
            handleToolChange('up');
        } else if (modifierPressed && !e.altKey && ['z', 'y'].includes(String(e.key).toLowerCase())) {
            e.preventDefault();
            handleToolChange(e.shiftKey || e.key.toLowerCase() === 'y' ? 'redo' : 'undo');
        } else if (e.ctrlKey && e.key === 'ArrowDown') {
            handleToolChange('down');
        } else if (!e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault();
            const step = e.shiftKey ? 10 : 1;
            let dx = 0;
            let dy = 0;
            if (e.key === 'ArrowUp') dy = -step;
            else if (e.key === 'ArrowDown') dy = step;
            else if (e.key === 'ArrowLeft') dx = -step;
            else if (e.key === 'ArrowRight') dx = step;
            moveSelectionByArrow(dx, dy, e.repeat);
        } else if (e.ctrlKey && (e.key === 'E' || e.key === 'e')) {
            e.preventDefault();
            handleToolChange('top');
        } else if (e.ctrlKey && (e.key === 'B' || e.key === 'b')) {
            e.preventDefault();
            handleToolChange('bottom');
        } else if (e.ctrlKey && e.shiftKey && (e.key === 'K' || e.key === 'k')) {
            e.preventDefault();
            unlockSelectedShapes();
        } else if (e.ctrlKey && (e.key === 'K' || e.key === 'k')) {
            e.preventDefault();
            lockSelectedShapes();
        } else if (e.ctrlKey && (e.key === 'L' || e.key === 'l')) {
            e.preventDefault();
            lockSelectedShapes();
        } else if (e.ctrlKey && (e.key === 'N' || e.key === 'n')) {
            e.preventDefault();
            unlockSelectedShapes();
        } else if (e.ctrlKey && (e.key === 'S' || e.key === 's')) {
            e.preventDefault();
            if (savePageId !== '0' && savePageType === '1') {
                savePage('page');
            }
        } else if (e.ctrlKey && (e.key === 'H' || e.key === 'h')) {
            e.preventDefault();
            openTextReplaceDialog();
        } else if (e.key === 'Delete') {
            handleToolChange('del');
        }
    };

    useEffect(() => {
        const listener = (e) => {
            if (onKeyDownRef.current) onKeyDownRef.current(e);
        };
        window.addEventListener('keydown', listener);
        return () => {
            window.removeEventListener('keydown', listener);
        };
    }, []);

    useEffect(() => {
        const nodes = selectedIds
            .filter((id) => isShapeUnlocked(id))
            .map((id) => layerRef.current && layerRef.current.findOne('#' + id))
            .filter(Boolean);
        if (transformRefids.current) {
            transformRefids.current.nodes(nodes);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedIds]);

    useEffect(() => {
        if (showsavePageBox === 1) {
            setTimeout(async () => {
                const res = await httpsend.getData('GetDmpageListKey', { ComboBox: '1' });
                setsavePagePidSel(buildDmPageCascaderOptions(res && res.data));
            });
        }
    }, [showsavePageBox]);

    const styleSelectionIds = selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : [];
    const styleSelection = images.filter((shape) => styleSelectionIds.includes(shape.id));
    const canCopyTextStyle = styleSelection.length === 1 && isTextBoxShape(styleSelection[0]);
    const canPasteTextStyle = Boolean(copiedTextStyle) && styleSelection.some((shape) => shape.draggable !== false && isTextBoxShape(shape));
    const selectedShapesForAttrPanel = useMemo(() => {
        const selectionIds = new Set(Array.isArray(selectedIds) ? selectedIds : []);
        return images.filter((shape) => selectionIds.has(shape.id));
    }, [images, selectedIds]);

    const sameTypeIds = useMemo(() => {
        if (!dragShape || selectedIds.length || dragShape.draggable === false || simulationEnabled ||
            drawingRope || ropeEditId || showIndex !== 1) return [];
        const type = componentType(dragShape);
        if (type === 'other') return [];
        const matches = images.filter(s => componentType(s) === type);
        const { ids } = getSafeMatches(images, matches.map(s => s.id));
        return ids.includes(dragShape.id) ? ids : [];
    }, [images, selectedIds, dragShape, simulationEnabled, drawingRope, ropeEditId, showIndex]);

    const updateStageSettings = (backgroundUrl, nextAlarmCatch) => {
        if (backgroundUrl === backgroundImage && nextAlarmCatch === alarmCatchRef.current) return;
        setBackgroundImage(backgroundUrl);
        setalarmCatch(nextAlarmCatch);
        alarmCatchRef.current = nextAlarmCatch;
        history.push(JSON.parse(JSON.stringify(imagesRef.current || [])), backgroundUrl, {
            width: safeStageWidth, height: safeStageHeight, alarmCatch: nextAlarmCatch,
        });
    };

    const { handleCanvasChange, handleResetView } = useCanvasZoomAndPan({
        isPreview,
        savePageId,
        containerRef,
        stageDimensionsRef,
        canvasScaleRef,
        setStageDimensions,
        setcanvasScale,
    });

    const quickTextEdit = useTextQuickEdit({
        imagesRef,
        simulationEnabledRef,
        onSelect: (id) => { selectStructureTarget(id, false); setshowIndex(1); },
        onChange: handleShapeChange,
    });

    const cabinetBatchContextMemo = useMemo(() => ({
        stageWidth: safeStageWidth,
        stageHeight: safeStageHeight,
        existingCabinetIds: cabinetBatchBindings(images),
    }), [safeStageWidth, safeStageHeight, images]);

    return (
        <>
            {!isPreview && (
                <main className="designerShell" aria-label={t('auto.k0387')}>
                    <div className="designerHeader">
                        <DesignerRibbonToolbar
                            title={t('auto.k0387')}
                            saveStatusText={saveStatusText}
                            isDirty={saveStatusText === modifiedStatus}
                            selectedCount={selectedIds.length > 0 ? selectedIds.length : (selectedId ? 1 : 0)}
                            canGroupSelection={canGroupSelection}
                            canUngroupSelection={canUngroupSelection}
                            canSaveMasterControl={canSaveMasterControl}
                            canCopyTextStyle={canCopyTextStyle}
                            canPasteTextStyle={canPasteTextStyle}
                            simulationEnabled={simulationEnabled}
                            globalDataSourceEnabled={globalDataSource.enabled}
                            snapEnabled={snapEnabled}
                            snapThreshold={snapThreshold}
                            commandHandlers={{
                                hasPersistedPage: savePageId !== '0' && savePageType === '1',
                                undo: () => handleToolChange('undo'),
                                redo: () => handleToolChange('redo'),
                                copy: () => handleToolChange('copy'),
                                locatingRope: () => { setBrush(null); setDrawingRope('locating'); },
                                leakRope: () => { setBrush(null); setDrawingRope(true); },
                                findShape: () => startTool('search'),
                                paintStyle: () => startTool('brush'),
                                arrayCopy: () => startTool('grid'),
                                copyTextStyle: handleCopyTextStyle,
                                pasteTextStyle: handlePasteTextStyle,
                                lock: lockSelectedShapes,
                                unlock: unlockSelectedShapes,
                                delete: () => handleToolChange('del'),
                                group: groupSelectedShapes,
                                ungroup: ungroupSelectedShapes,
                                saveMasterControl: openMasterControlSaveDialog,
                                layerUp: () => handleToolChange('up'),
                                layerDown: () => handleToolChange('down'),
                                layerTop: () => handleToolChange('top'),
                                layerBottom: () => handleToolChange('bottom'),
                                alignLeft: () => handleToolChange('alginleft'),
                                alignRight: () => handleToolChange('alginright'),
                                alignTop: () => handleToolChange('algintop'),
                                alignBottom: () => handleToolChange('alginbottom'),
                                alignCenter: () => handleToolChange('algincenter'),
                                alignMiddle: () => handleToolChange('alginvertical'),
                                equalHeight: () => handleToolChange('equalhight'),
                                equalWidth: () => handleToolChange('equalwidth'),
                                equalGrid: () => handleToolChange('equal'),
                                equalVertical: () => handleToolChange('equalvertical'),
                                equalHorizontal: () => handleToolChange('equallevel'),
                                preflight: openPreflight,
                                dataHealth: openDataSourceHealth,
                                simulation: () => setSimulationOpen(true),
                                batchBind: () => {
                                    const ids = Array.isArray(selectedIdsRef.current) && selectedIdsRef.current.length > 0
                                        ? [...selectedIdsRef.current]
                                        : (selectedIdRef.current ? [selectedIdRef.current] : null);
                                    batchBindScopeIdsRef.current = ids;
                                    setBatchBindOpen(true);
                                },
                                replaceDevice: () => {
                                    const ids = Array.isArray(selectedIdsRef.current) && selectedIdsRef.current.length > 0
                                        ? [...selectedIdsRef.current]
                                        : (selectedIdRef.current ? [selectedIdRef.current] : null);
                                    resetScopeIdsRef.current = ids;
                                    setresetBox(true);
                                },
                                replaceParameter: openParameterReplacementDialog,
                                replaceText: openTextReplaceDialog,
                                newPage: () => savePage('editpage'),
                                preview: () => savePage('preview'),
                                saveTemplate: () => setshowsaveTplBox(1),
                                savePage: () => savePage('page'),
                                remoteSync: () => setRemoteSyncOpen(true),
                                globalDataSource: () => setGlobalDataSourceOpen(true),
                                snap: () => {
                                    setSnapEnabled((prev) => {
                                        if (prev) clearSnapGuides();
                                        return !prev;
                                    });
                                },
                                setSnapThreshold,
                                openShortcuts: () => setKeyboardShortcutsOpen(true),
                                exit: () => setIsOutOpen(true),
                            }}
                        />
                    </div>
                    <ItemBox
                        onChangeDragUrl={handleItemDragUrl}
                        selectedShape={dragShape}
                        isChanged={savePageId}
                        onPageDeleted={(deletedPage) => {
                            if (!deletedPage) return;
                            const deletedId = deletedPage.id !== undefined && deletedPage.id !== null ? String(deletedPage.id) : '';
                            const deletedTxt = deletedPage.txt ? String(deletedPage.txt) : '';
                            if ((deletedId && String(savePageId) === deletedId) || (deletedTxt && savePageTxt === deletedTxt)) {
                                pageLoadFailedRef.current = false;
                                setsavePageId('0');
                                setsavePageTxt('');
                                setsavePageName('');
                                setsavePageType('');
                                setsavePageLink('');
                            }
                        }}
                    />
                    <InspectorPanel tab={showIndex} onTabChange={setshowIndex} tabFlash={tabFlash}
                        selectionKey={selectedIds.length ? JSON.stringify(selectedIds) : selectedId}>
                        {showIndex === 1 && <SelectedComponentHeader shape={dragShape} count={selectedIds.length}
                            sameCount={sameTypeIds.length} selectSame={() => selectMatches(sameTypeIds, dragShape.id)} />}
                        {showIndex === 1 && (
                            <ElementAttr
                                key={dragShape ? `${dragShape.id}-${dragShape.draggable === false}-${selectedIds.length !== 0}` : 'empty'}
                                MultiSelect={selectedIds.length !== 0}
                                ropeEditId={ropeEditId}
                                onEditRope={setRopeEditId}
                                dragShape={dragShape}
                                bindingEditRequest={quickTextEdit.bindingRequest}
                                onBindingEditHandled={quickTextEdit.consumeBindingRequest}
                                useSlaveId={useSlaveId}
                                globalDataSourceHost={globalDataSource.enabled ? globalDataSource.host : ''}
                                selectedShapes={selectedShapesForAttrPanel}
                                diagramShapes={images}
                                batchReferenceId={selectedIds[0]}
                                onBatchHostBindingChange={handleBatchHostBindingChange}
                                pageToken={currentPageTokenRef.current}
                                onBatchPatch={handleBatchPatch}
                                onBatchCommonAttributeChange={handleBatchCommonAttributeChange}
                                cabinetBatchContext={cabinetBatchContextMemo}
                                onCreateCabinets={handleCreateCabinets}
                                isSimulationMode={simulationEnabled}
                                onOpenMicroModuleEditor={openMicroModuleEditor}
                                onOpenRoomEditor={openRoomEditor}
                                onChange={(nextDragShape, clickEvnt) => {
                                    handleShapeChange(nextDragShape, clickEvnt);
                                }}
                            />
                        )}
                        {showIndex === 2 && (
                            <ElementSvg
                                imgUrl={backgroundImage}
                                alarmCatch={alarmCatch}
                                onSelChange={val => updateStageSettings(backgroundImage, val)}
                                onChange={backgroundUrl => updateStageSettings(backgroundUrl, alarmCatchRef.current)}
                            />
                        )}
                        {showIndex === 3 && (
                            <InterfaceProperties
                                structure={getInterfaceStructure()}
                                selectedId={selectedId}
                                selectedIds={selectedIds}
                                onHover={setHoverHighlightIds}
                                onSelect={handleStructureItemClick}
                            />
                        )}
                    </InspectorPanel>
                    <div
                        className="canvasBody designerCanvasBody"
                        ref={containerRef}
                        onDrop={handleOnDrop}
                        onDragOver={(e) => e.preventDefault()}
                    >
                        <div className="canvasRange" style={{ display: 'flex', alignItems: 'center' }}>
                            <span
                                className="canvasResetBtn"
                                title={t('common.resetView')}
                                onClick={handleResetView}
                                style={{
                                    display: 'inline-block',
                                    padding: '0 8px',
                                    marginRight: '8px',
                                    height: '20px',
                                    lineHeight: '20px',
                                    fontSize: '12px',
                                    color: '#fff',
                                    background: '#148cf1',
                                    border: '1px solid #148cf1',
                                    borderRadius: '3px',
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                }}
                            >{t('common.resetView')}</span>
                            <img src="Images/icon/narrow.png" style={{ width: '15px', marginRight: '5px' }} alt={t('auto.k0329')} />
                            <input type="range" min={ZOOM_MIN_PERCENT} max={ZOOM_MAX_PERCENT} onChange={(e) => handleCanvasChange(e.target.value)} value={canvasScale} />
                            <img src="Images/icon/enlarge.png" style={{ width: '15px', marginLeft: '5px' }} alt={t('auto.k0330')} />
                        </div>
                        {savePageId === '0' && (
                            <Stage
                                className="canvasStage canvasStage2"
                                width={displayedStageWidth}
                                height={displayedStageHeight}
                                scaleX={stageDimensions.scalex}
                                scaleY={stageDimensions.scaley}
                                ref={stageRef}
                            >
                                <Layer ref={layerRef} style={{ backgroundColor: '#fff' }}>
                                    <Group>
                                        <Text text={t('auto.k0331')} fill={DESIGNER_EMPTY_STATE_TEXT} fontSize={25} lineHeight={5} padding={50} />
                                    </Group>
                                </Layer>
                            </Stage>
                        )}
                        {savePageId !== '0' && (savePageType === '1' ? (
                            <DesignerActiveStage
                                displayedStageWidth={displayedStageWidth} displayedStageHeight={displayedStageHeight}
                                stageDimensions={stageDimensions} stageRef={stageRef} layerRef={layerRef}
                                onClickTap={onClickTap} onMouseDown={onMouseDown} onMouseUp={onMouseUp} onMouseMove={onMouseMove}
                                backgroundImage={backgroundImage} safeStageWidth={safeStageWidth} safeStageHeight={safeStageHeight}
                                images={images} renderImages={renderImages} imagesRef={imagesRef}
                                simulationEnabled={simulationEnabled}
                                selectedId={selectedId} selectedIdRef={selectedIdRef}
                                selectedIds={selectedIds} selectedIdsRef={selectedIdsRef}
                                marqueeHoverIds={marqueeHoverIds} hoverElementIds={hoverElementIds}
                                setHoverElementIds={setHoverElementIds} hoverHighlightIds={hoverHighlightIds}
                                alignmentAnchorIds={alignmentAnchorIds} quickTextEdit={quickTextEdit}
                                openMicroModuleEditor={openMicroModuleEditor}
                                openRoomEditor={openRoomEditor} openRopeEditor={openRopeEditor}
                                ropeEditId={ropeEditId} drawingRope={drawingRope}
                                multiDragRef={multiDragRef} pendingDragFollowerIdsRef={pendingDragFollowerIdsRef}
                                getExpandedSelectionIds={getExpandedSelectionIds}
                                toolType={toolType} handleToolBack={handleToolBack}
                                handleShapeDragStart={handleShapeDragStart} handleShapeDragMove={handleShapeDragMove}
                                brush={brush} paintTargets={paintTargets}
                                selectShapes={selectShapes} setSelectedId={setSelectedId} setDragShape={setDragShape}
                                clearSnapGuides={clearSnapGuides} commitMultiDragPositions={commitMultiDragPositions}
                                handleShapeChange={handleShapeChange}
                                snapGuideVRef={snapGuideVRef} snapGuideHRef={snapGuideHRef}
                                transformRefids={transformRefids} getBoundedTransformerBox={getBoundedTransformerBox}
                                selectionRectRef={selectionRectRef}
                                snapGuideVDomRef={snapGuideVDomRef} snapGuideHDomRef={snapGuideHDomRef} selectionRectDomRef={selectionRectDomRef}
                            />
                        ) : (
                            <Stage
                                className="canvasStage canvasStage2"
                                width={displayedStageWidth}
                                height={displayedStageHeight}
                                scaleX={stageDimensions.scalex}
                                scaleY={stageDimensions.scaley}
                                ref={stageRef}
                                key="stage002"
                            >
                                <Layer ref={layerRef} style={{ backgroundColor: '#fff' }}>
                                    <Group>
                                        <Text text={t('auto.k0332')} fill={DESIGNER_EMPTY_STATE_TEXT} fontSize={25} lineHeight={5} padding={50} />
                                    </Group>
                                </Layer>
                            </Stage>
                        ))}
                    </div>
                    <KeyboardShortcutsModal open={keyboardShortcutsOpen} onClose={() => setKeyboardShortcutsOpen(false)} />
                    <PreflightModal open={preflightOpen} findings={preflightFindings} onClose={() => setPreflightOpen(false)} onLocate={locatePreflightElement} />
                    <DataSourceHealthModal
                        open={dataSourceHealthOpen} report={dataSourceHealthReport}
                        loading={dataSourceHealthLoading} loadError={dataSourceHealthLoadError}
                        onClose={() => setDataSourceHealthOpen(false)} onLocate={locateDataSourceHealthElement} onRefresh={refreshDataSourceHealth}
                    />
                    <DataSimulationModal
                        open={simulationOpen} enabled={simulationEnabled} elements={simulatableElements} values={simulationValues}
                        onClose={() => setSimulationOpen(false)} onEnabledChange={setSimulationEnabled}
                        onReset={() => { setSimulationValues({}); setSimulationEnabled(false); }}
                        onValuesChange={setSimulationValues}
                    />
                    <RemoteSyncModal open={remoteSyncOpen} onClose={() => setRemoteSyncOpen(false)} />
                    <GlobalDataSourceModal open={globalDataSourceOpen} config={globalDataSource} onChange={setGlobalDataSource} onClose={() => setGlobalDataSourceOpen(false)} />
                    {roomSession && <RoomEditor initial={roomSession.initial} onClose={() => setRoomSession(null)}
                        onApply={applyRoomEditor} globalHost={globalDataSource.enabled ? globalDataSource.host : ''} />}
                    <MicroModule3DEditorModal
                        open={Boolean(microModuleEditorSession)} session={microModuleEditorSession}
                        onClose={() => setMicroModuleEditorSession(null)} onApply={applyMicroModuleEditorCommit} onReloadLatest={reloadMicroModuleEditorFromCanvas}
                    />
                    <div className="layui-layer" id="saveMasterControl" style={showMasterControlBox ? { display: 'block' } : { display: 'none' }}>
                        <div className="layui-layer-title">{t('masterControls.saveTitle')}</div>
                        <div className="layui-layer-content">
                            <div>
                                <label>{t('masterControls.name')}</label>
                                <input style={{ width: '167px' }} type="text" value={masterControlName} onChange={(e) => setMasterControlName(e.target.value)} autoFocus />
                            </div>
                        </div>
                        <span className="layui-layer-setwin" onClick={closeMasterControlSaveDialog}><Close /></span>
                        <div className="layui-layer-btn">
                            <Button type="primary" onClick={saveMasterControl}>{t('common.confirm')}</Button>
                            <Button onClick={closeMasterControlSaveDialog}>{t('textReplace.cancel')}</Button>
                        </div>
                    </div>
                    <DesignerPageDialogs
                        showsaveTplBox={showsaveTplBox} setshowsaveTplBox={setshowsaveTplBox}
                        saveTplName={saveTplName} setsaveTplName={setsaveTplName} savePage={savePage}
                        showsavePageBox={showsavePageBox} setshowsavePageBox={setshowsavePageBox}
                        savePageType={savePageType} setsavePageType={setsavePageType}
                        stageWidth={stageWidth} setstageWidth={setstageWidth} safeStageWidth={safeStageWidth}
                        stageHeight={stageHeight} setstageHeight={setstageHeight} safeStageHeight={safeStageHeight}
                        savePageName={savePageName} setsavePageName={setsavePageName}
                        savePagePidSel={savePagePidSel} savePagePid={savePagePid} setsavePagePid={setsavePagePid}
                        savePageIndex={savePageIndex} setsavePageIndex={setsavePageIndex}
                        savePageLink={savePageLink} setsavePageLink={setsavePageLink}
                        onCreatedNewPage={handleCreatedNewPage}
                        isModalOpen={isModalOpen} setIsModalOpen={setIsModalOpen}
                        editModalOpen={editModalOpen} seteditModalOpen={seteditModalOpen}
                        newPage={newPage} onConfirmSaveCurrentPage={handleConfirmSaveCurrentPage}
                        isOutOpen={isOutOpen} setIsOutOpen={setIsOutOpen} loginOut={loginOut}
                        resetBox={resetBox} setresetBox={setresetBox} resetScopeIdsRef={resetScopeIdsRef}
                        pagedevList={pagedevList} deviceChoices={deviceChoices} setDeviceChoices={setDeviceChoices}
                        batchScopeIsCurrent={batchScopeIsCurrent} clearBatchDialogs={clearBatchDialogs}
                        setDragShape={setDragShape} selectedIdRef={selectedIdRef}
                        imagesRef={imagesRef} setImages={setImages} pushHistorySnapshot={pushShapesToHistory}
                        textReplaceBox={textReplaceBox} setTextReplaceBox={setTextReplaceBox}
                        textReplaceFind={textReplaceFind} setTextReplaceFind={setTextReplaceFind}
                        textReplaceTo={textReplaceTo} setTextReplaceTo={setTextReplaceTo}
                        applyTextReplace={applyTextReplace}
                    />
                    {drawingRope && !simulationEnabled && savePageId !== '0' && savePageType === '1' && stageRef.current &&
                        <RopePen locating={drawingRope === 'locating'} stage={stageRef.current} width={safeStageWidth} height={safeStageHeight}
                            displayWidth={displayedStageWidth} displayHeight={displayedStageHeight}
                            onDone={shape => {
                                setDrawingRope(false);
                                if (!shape) return;
                                const next = imagesRef.current.concat(shape);
                                imagesRef.current = next;
                                setImages(next);
                                history.push(JSON.parse(JSON.stringify(next)));
                                selectShapes([]);
                                selectedIdsRef.current = [];
                                setSelectedId(shape.id);
                                selectedIdRef.current = shape.id;
                                setDragShape(shape);
                            }} />}
                    {ropeEditId && <div className="vi-brush">
                        <strong>{t('rope.editRoute')}</strong>{t('rope.editHint')}
                        <button onClick={() => setRopeEditId(null)}>{t('rope.done')}</button>
                    </div>}
                    {brush && (
                        <div className="vi-brush">
                            <strong>{t('assist.brush')}</strong>{t('assist.brushHint')}
                            <label><input type="checkbox" checked={continuous} onChange={(e) => setContinuous(e.target.checked)} /> {t('assist.repeat')}</label>
                            {selectedIds.length > 1 && <button onClick={() => paintTargets(selectedIds)}>{t('assist.selection')}</button>}
                            <button onClick={() => setBrush(null)}>Esc</button>
                        </div>
                    )}
                    {assist && (
                        <DesignerAssistDialog
                            context={assist} images={images} label={getStructureItemLabel}
                            selectMatches={selectMatches}
                            host={globalDataSource.enabled ? globalDataSource.host : ''}
                            width={safeStageWidth} height={safeStageHeight}
                            apply={applyCopies} close={() => setAssist(null)}
                            locate={(id) => { setAssist(null); handleStructureItemClick(id, false); }}
                        />
                    )}
                    <BatchBindDialog
                        open={batchBindOpen} shapes={images} scopeIds={batchBindScopeIdsRef.current}
                        sourceHost={globalDataSource.enabled ? globalDataSource.host : ''}
                        onClose={() => { batchBindScopeIdsRef.current = null; setBatchBindOpen(false); }}
                        onApply={(nextShapes) => {
                            if (!batchScopeIsCurrent(batchBindScopeIdsRef.current)) return;
                            setImages(nextShapes);
                            imagesRef.current = nextShapes;
                            setDragShape(nextShapes.find(s=>s.id===selectedIdRef.current) || null);
                            setChart(JSON.parse(JSON.stringify(nextShapes)), null, null);
                            history.push(JSON.parse(JSON.stringify(nextShapes)));
                        }}
                    />
                    <div className="layui-layer" style={switchConfirmBox ? { display: 'block' } : { display: 'none' }}>
                        <div className="layui-layer-title">{t('designer.switchTitle')}</div>
                        <div className="layui-layer-content">
                            {t('designer.switchCurrentPrefix')}<span style={{ color: '#148cf1', fontSize: 18 }}>{savePageName}</span>{t('designer.switchCurrentSuffix')}
                        </div>
                        <span className="layui-layer-setwin" onClick={() => {
                            pendingSwitchRef.current = null;
                            setSwitchConfirmBox(false);
                        }}>
                            <Close />
                        </span>
                        <div className="layui-layer-btn switchConfirmActions">
                            <Button type="primary" onClick={handleSaveAndSwitchPendingPage}>{t('designer.saveAndSwitch')}</Button>
                            <Button onClick={handleDiscardAndSwitchPendingPage}>{t('designer.discardAndSwitch')}</Button>
                            <Button onClick={() => {
                                pendingSwitchRef.current = null;
                                setSwitchConfirmBox(false);
                            }}>{t('textReplace.cancel')}</Button>
                        </div>
                    </div>
                    <div className="layui-layer" style={parameterReplacementBox ? { 'display': 'block' } : { 'display': 'none' }}>
                        <div className="layui-layer-title">{t('parameterReplacement.title')}</div>
                        <div className="layui-layer-content">
                            <div style={{ display: 'flex', gap: '12px', marginBottom: '8px' }}>
                                <label style={{ width: 'calc(50% - 6px)' }}>{t('parameterReplacement.original')}</label>
                                <label style={{ width: 'calc(50% - 6px)' }}>{t('parameterReplacement.replacement')}</label>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
                                <label style={{ whiteSpace: 'nowrap' }}>{t('parameterReplacement.keywordReplace')}</label>
                                <input
                                    value={parameterReplacementKeywordFrom}
                                    onChange={(event) => setParameterReplacementKeywordFrom(event.target.value)}
                                    placeholder={t('parameterReplacement.keywordFrom')}
                                    style={{ flex: 1, minWidth: 0 }}
                                />
                                <span>{t('parameterReplacement.keywordArrow')}</span>
                                <input
                                    value={parameterReplacementKeywordTo}
                                    onChange={(event) => setParameterReplacementKeywordTo(event.target.value)}
                                    placeholder={t('parameterReplacement.keywordTo')}
                                    style={{ flex: 1, minWidth: 0 }}
                                />
                                <Button
                                    type="primary"
                                    loading={parameterReplacementLoading}
                                    onClick={prepareKeywordParameterReplacement}
                                >{t('parameterReplacement.keywordApply')}</Button>
                            </div>
                            {parameterReplacementContext && parameterReplacementContext.originalOptions.map((original) => (
                                <div key={original.value} style={{ display: 'flex', gap: '12px', marginBottom: '10px' }}>
                                    <input
                                        value={original.label}
                                        readOnly
                                        aria-label={t('parameterReplacement.original')}
                                        style={{ width: 'calc(50% - 6px)' }}
                                    />
                                    <Select
                                        showSearch
                                        value={parameterReplacementTargets[original.value]}
                                        onChange={(value) => setParameterReplacementTargets((current) => ({ ...current, [original.value]: value }))}
                                        options={parameterReplacementOptions}
                                        optionFilterProp="label"
                                        loading={parameterReplacementLoading}
                                        style={{ width: 'calc(50% - 6px)' }}
                                        placeholder={t('parameterReplacement.selectReplacement')}
                                    />
                                </div>
                            ))}
                        </div>
                        <span className="layui-layer-setwin" onClick={closeParameterReplacementDialog}>
                            <Close />
                        </span>
                        <div className="layui-layer-btn">
                            <Button type="primary" loading={parameterReplacementLoading} onClick={applyParameterReplacement}>{t('auto.k0202')}</Button>
                            <Button onClick={closeParameterReplacementDialog}>{t('textReplace.cancel')}</Button>
                        </div>
                    </div>
                </main>
            )}
        </>
    );
}

export default DesignerApp;
