import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layer, Stage, Rect } from 'react-konva';
import Close from '@mui/icons-material/Close';
import OpenInFull from '@mui/icons-material/OpenInFull';
import CloseFullscreen from '@mui/icons-material/CloseFullscreen';
import httpsend from '../Assets/httpsend';
import PreviewElement from './PreviewElement';
import { usePreviewAppearance, PreviewAppearance } from './PreviewAppearance';
import { paintPreview } from './previewAppearanceModel';
import { PowerTracePanel, usePowerTrace } from './operations/PowerTrace';
import { prepareThermalField } from './thermal/ThermalMap';
import PreviewDiagnostics, { monitorRequests } from './PreviewDiagnostics';
import { previewAlarmScope } from './previewAlarmScope';
import { isLiveMetric, metricBindings } from './liveMetrics';
import { monitorsDevice, deviceId, updateConnections, compactDeviceStates } from './deviceConnection';
import { PageCarouselPlayer } from './PageCarouselControl';
import {
    CAROUSEL_ACTIVITY_MESSAGE_TYPE,
    CAROUSEL_KEY_MESSAGE_TYPE,
    parseDisplayActiveMessage,
} from './pageCarousel';
import {
    setDisplayFrameActive,
    setLocalOverlayPaused,
} from './frameActivity';
import { findFirstHtmlOverlayIndex } from './layerOrder';
import { computePreviewStageDimensions, normalizeStageSize } from './previewViewport';
import PreviewDeal from './PreviewDeal';
import SvgBackground from './SvgBackground';
import setChart, { disposeChartElement } from './SetChart';
import { collectIndustrialWidgetBindings, isIndustrialWidgetClass } from './industrialWidgets';
import {
    DEFAULT_MODAL_HEIGHT,
    DEFAULT_MODAL_WIDTH,
    PAGE_MODAL_CLOSE_MESSAGE,
    PAGE_MODAL_NAVIGATE_MESSAGE,
    buildPreviewSearchForTitle,
    isEmbeddedModalSearch,
    isExternalPageTarget,
    readPreviewTitleFromSearch,
    resolveExternalPageUrl,
} from './pageNavigation';
import {
    createEmptyPreviewResponse,
    createSourceState,
    isAssetOnlyPreview,
    isSampleBarOnlyPreview,
    updateSourceBatch,
    runPreviewDataBatchWithStatus
} from './previewDataBatch';
import {
    PREVIEW_REALTIME_INTERVAL_MS,
    createInitialPreviewRenderState,
    getPendingLiveIds,
    createPreparedPreviewModel,
    getPreviewChartRenderIds,
    mergePreviewChartRenderIds,
    reconcilePreviewElements,
    selectPreviewSources
} from './previewIncrementalRender';
import {
    HISTORY_PARAM_SESSION_CACHE_TTL_MS,
    buildHistoryParamSessionCacheKey,
    buildHistorySessionCacheKey,
    buildSpareHistorySignature,
    defaultPreviewSessionCache,
} from './previewSessionCache';
import { buildMainApiUrl } from '../config/endpoints';
import { getLogoConfig, persistLogoRuntimeConfig } from '../config/logoConfig';
import { applyGlobalDataSourceToShapes, readGlobalDataSource } from '../Assets/globalDataSource';
import {
    collectPreviewDataSourceGroups,
    historyDeviceId,
    groupPreviewSourcesByDataSource,
    mergePreviewShapesByDataSource,
    requestDataSourceGroups,
    safeNormalizeDataSourceHost,
    splitPreviewShapeByDataSource,
    tagDataSourceResponse
} from '../Assets/dataSource';
import { t } from '../i18n';
import '../Assets/base.css';
import '../Assets/preview.css';

const initialParams = new URLSearchParams(window.location.search);
const isSwiper = Boolean(initialParams.get('swiper'));
const isEmbeddedModal = isEmbeddedModalSearch(window.location.search);

const disposeChartsInContainer = (container) => {
    if (!container || typeof container.querySelectorAll !== 'function') return;
    const nodes = container.querySelectorAll('.chart');
    nodes.forEach((node) => {
        disposeChartElement(node);
    });
};

function PreviewApp() {
    const monitor = useRef(null);
    const stageRef = useRef();
    const containerRef = useRef();
    const previewDataRef = useRef(null);
    const [backgroundImage, setBackgroundImage] = useState();
    const [sceneBackground, setSceneBackground] = useState(false);
    const [alarmCatch, setalarmCatch] = useState('1');
    const alarmCatchRef = useRef(alarmCatch);
    const [imagesstatic, setImagesstatic] = useState([]);
    const [imagesdata, setImagesdata] = useState([]);
    const [bfcacheTick, setBfcacheTick] = useState(0);
    const [sourceFailures, setSourceFailures] = useState(0);
    const [loadingLive, setLoadingLive] = useState(false);
    const thermalJob = useRef(null);
    const chartCommit = useRef(null);
    const imagesRef = useRef(imagesdata);
    const [stageWidth, setstageWidth] = useState(1920);
    const stageWidthRef = useRef(stageWidth);
    const [stageHeight, setstageHeight] = useState(1080);
    const stageHeightRef = useRef(stageHeight);
    const safeStageWidth = normalizeStageSize(stageWidth, 1920);
    const safeStageHeight = normalizeStageSize(stageHeight, 1080);
    const [stageDimensions, setStageDimensions] = useState({
        width: 1920,
        height: 1080,
        scalex: 1,
        scaley: 1
    });
    const [useSlaveId, setUseSlaveId] = useState(() => localStorage.getItem('UseSlaveID') === '1');
    const useSlaveIdRef = useRef(useSlaveId);
    const [loadError, setLoadError] = useState('');
    const [currentTitle, setCurrentTitle] = useState(() => readPreviewTitleFromSearch(window.location.search));
    const appearance = usePreviewAppearance(currentTitle, backgroundImage, sceneBackground);
    const chartSkin = appearance.photo ? 'original' : appearance.light ? 'day' : appearance.dark ? 'night' : 'original';
    useEffect(() => {
        if (chartCommit.current) chartCommit.current(imagesdata, chartSkin);
    }, [imagesdata, chartSkin]);
    const currentTitleRef = useRef(currentTitle);
    const navigationHistoryRef = useRef([currentTitle]);
    const [pageModal, setPageModal] = useState(null);
    const pageModalRef = useRef(null);
    const [carouselOverlay, setCarouselOverlay] = useState(null);
    const carouselOverlayRef = useRef(null);
    const displayActiveRef = useRef(true);
    const wakeUpRefreshRef = useRef(null);
    const wakeUpTimerRef = useRef(null);

    const clearWakeUpTimer = useCallback(() => {
        if (wakeUpTimerRef.current !== null) {
            clearTimeout(wakeUpTimerRef.current);
            wakeUpTimerRef.current = null;
        }
    }, []);

    useEffect(() => {
        currentTitleRef.current = currentTitle;
    }, [currentTitle]);

    useEffect(() => {
        pageModalRef.current = pageModal;
    }, [pageModal]);

    useEffect(() => {
        carouselOverlayRef.current = carouselOverlay;
        setLocalOverlayPaused(Boolean(carouselOverlay));
        return () => {
            if (carouselOverlay) setLocalOverlayPaused(false);
        };
    }, [carouselOverlay]);

    useEffect(() => {
        useSlaveIdRef.current = useSlaveId;
    }, [useSlaveId]);

    const resetCanvasBeforeSwitch = useCallback(() => {
        disposeChartsInContainer(containerRef.current);
        previewDataRef.current = null;
        imagesRef.current = [];
        alarmCatchRef.current = '1';
        setalarmCatch('1');
        setLoadingLive(false);
        setSourceFailures(0);
        setLoadError('');
        setBackgroundImage(undefined);
        setSceneBackground(false);
        setImagesstatic([]);
        setImagesdata([]);
    }, []);

    const handleSwitchPage = useCallback((target) => {
        const nextTitle = target && typeof target === 'object' ? String(target.pageTitle || '') : String(target || '');
        const nextType = target && typeof target === 'object' ? target.pageType : '';
        if (!nextTitle) return;
        setPageModal(null);
        if (isExternalPageTarget(nextTitle, nextType)) {
            const externalUrl = resolveExternalPageUrl(nextTitle);
            if (externalUrl) {
                window.location.href = externalUrl;
            }
            return;
        }
        if (nextTitle === currentTitleRef.current) return;
        resetCanvasBeforeSwitch();
        const nextSearch = buildPreviewSearchForTitle(window.location.search, nextTitle);
        const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash || ''}`;
        if (window.history && typeof window.history.pushState === 'function') {
            window.history.pushState({ previewTitle: nextTitle }, '', nextUrl);
        }
        navigationHistoryRef.current = [...navigationHistoryRef.current, nextTitle];
        setCurrentTitle(nextTitle);
    }, [resetCanvasBeforeSwitch]);

    const handleOpenPageModal = useCallback((modalConfig) => {
        if (!modalConfig || !modalConfig.url) return;
        setPageModal({
            url: modalConfig.url,
            title: modalConfig.title || '',
            width: modalConfig.width || DEFAULT_MODAL_WIDTH,
            height: modalConfig.height || DEFAULT_MODAL_HEIGHT,
            maximized: false,
        });
    }, []);

    const handleClosePageModal = useCallback(() => {
        setPageModal(null);
    }, []);

    const handleOpenCarousel = useCallback((carouselConfig) => {
        if (isSwiper) return;
        if (!carouselConfig || !Array.isArray(carouselConfig.pages) || carouselConfig.pages.length === 0) return;
        setPageModal(null);
        setCarouselOverlay(carouselConfig);
    }, []);

    const handleCloseCarousel = useCallback(() => {
        setCarouselOverlay(null);
    }, []);

    const handleNavigateBack = useCallback(() => {
        if (pageModalRef.current) {
            setPageModal(null);
            return;
        }
        if (navigationHistoryRef.current.length > 1) {
            window.history.back();
            return;
        }
        if (isEmbeddedModal && window.parent && window.parent !== window) {
            window.parent.postMessage({ type: PAGE_MODAL_CLOSE_MESSAGE }, window.location.origin);
            return;
        }
        if (window.history.length > 1) {
            window.history.back();
        }
    }, []);

    useEffect(() => {
        const onPopState = () => {
            const nextTitle = readPreviewTitleFromSearch(window.location.search);
            setPageModal(null);
            if (nextTitle === currentTitleRef.current) return;
            const historyStack = navigationHistoryRef.current;
            if (historyStack.length > 1 && historyStack[historyStack.length - 2] === nextTitle) {
                navigationHistoryRef.current = historyStack.slice(0, -1);
            } else {
                navigationHistoryRef.current = [...historyStack, nextTitle];
            }
            resetCanvasBeforeSwitch();
            setCurrentTitle(nextTitle);
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, [resetCanvasBeforeSwitch]);

    useEffect(() => {
        const onMessage = (event) => {
            const activeState = parseDisplayActiveMessage(event.data);
            if (activeState !== null && (event.origin === window.location.origin || event.source === window.parent)) {
                const wasActive = displayActiveRef.current;
                displayActiveRef.current = activeState;
                setDisplayFrameActive(activeState);
                if (!activeState) {
                    clearWakeUpTimer();
                } else if (!wasActive) {
                    clearWakeUpTimer();
                    // Defer wakeup refresh briefly so parent tab shells (e.g. xadmin add_tab with is_refresh=true)
                    // that immediately reload iframe.src do not fire doomed XHR requests that show as canceled.
                    wakeUpTimerRef.current = setTimeout(() => {
                        wakeUpTimerRef.current = null;
                        if (displayActiveRef.current && typeof wakeUpRefreshRef.current === 'function') {
                            wakeUpRefreshRef.current();
                        }
                    }, 80);
                }
                return;
            }
            if (event.origin !== window.location.origin) return;
            const payload = event.data;
            if (!payload || typeof payload !== 'object') return;
            if (payload.type === PAGE_MODAL_CLOSE_MESSAGE) {
                setPageModal(null);
            } else if (payload.type === PAGE_MODAL_NAVIGATE_MESSAGE && payload.url) {
                setPageModal((prev) => ({
                    url: payload.url,
                    title: payload.title || (prev && prev.title) || '',
                    width: payload.width || (prev && prev.width) || DEFAULT_MODAL_WIDTH,
                    height: payload.height || (prev && prev.height) || DEFAULT_MODAL_HEIGHT,
                    maximized: Boolean(prev && prev.maximized),
                }));
            }
        };
        const onBeforeUnload = () => {
            clearWakeUpTimer();
        };
        window.addEventListener('message', onMessage);
        window.addEventListener('beforeunload', onBeforeUnload);
        window.addEventListener('pagehide', onBeforeUnload);
        return () => {
            clearWakeUpTimer();
            window.removeEventListener('message', onMessage);
            window.removeEventListener('beforeunload', onBeforeUnload);
            window.removeEventListener('pagehide', onBeforeUnload);
        };
    }, [clearWakeUpTimer]);

    useEffect(() => {
        if (!isSwiper || typeof window === 'undefined' || !window.parent || window.parent === window) {
            return undefined;
        }
        let lastSent = 0;
        const notifyParentActivity = () => {
            const now = Date.now();
            if (now - lastSent < 300) return;
            lastSent = now;
            try {
                window.parent.postMessage({ type: CAROUSEL_ACTIVITY_MESSAGE_TYPE }, '*');
            } catch (error) {
                // Ignore cross-origin frame postMessage errors.
            }
        };
        const forwardKey = (event) => {
            const tag = event.target && event.target.tagName ? String(event.target.tagName).toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (event.key === 'Escape' || event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === ' ') {
                if (event.key === ' ') event.preventDefault();
                try {
                    window.parent.postMessage({ type: CAROUSEL_KEY_MESSAGE_TYPE, key: event.key }, '*');
                } catch (error) {
                    // Ignore cross-origin frame postMessage errors.
                }
            }
        };
        window.addEventListener('mousemove', notifyParentActivity, { passive: true });
        window.addEventListener('touchstart', notifyParentActivity, { passive: true });
        window.addEventListener('keydown', forwardKey);
        return () => {
            window.removeEventListener('mousemove', notifyParentActivity);
            window.removeEventListener('touchstart', notifyParentActivity);
            window.removeEventListener('keydown', forwardKey);
        };
    }, []);

    useEffect(() => {
        if (!pageModal) return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                setPageModal(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [pageModal]);

    const handleResize = (stageWidth, stageHeight) => {
        // The DCIM tab has a fixed viewport. Fit the whole scene without stretching
        // equipment or clipping navigation. Standalone previews keep their old sizing.
        const nextDims = computePreviewStageDimensions(
            stageWidth, stageHeight, window.innerWidth, window.innerHeight, appearance.fit
        );
        console.log(new Date() + t('auto.k0334'));
        setStageDimensions(nextDims);
        if (
            typeof window !== 'undefined'
            && typeof window.scrollTo === 'function'
            && window.innerHeight > 0
            && nextDims.height <= window.innerHeight + 1
            && window.scrollY > 0
        ) {
            try {
                window.scrollTo(0, 0);
            } catch (error) {
                // Ignore scrollTo errors in non-browser environments.
            }
        }
    };
    // Comment translated to English.
    const handlepredata = (previewjson) => {
        let tplimages = [];// Comment translated to English.
        let tplstaticimages = [];// Comment translated to English.
        if (previewjson && previewjson.attrs && previewjson.children && previewjson.children[0] && Array.isArray(previewjson.children[0].children)) {
            setstageWidth(previewjson.attrs.width);
            stageWidthRef.current = previewjson.attrs.width;
            setstageHeight(previewjson.attrs.height);
            stageHeightRef.current = previewjson.attrs.height;
            setStageDimensions({
                width: stageWidth,
                height: stageHeight,
                scalex: 1,
                scaley: 1,
            });
            handleResize(previewjson.attrs.width, previewjson.attrs.height);
            const rawChildren = previewjson.children[0].children;
            setSceneBackground(rawChildren.some(item =>
                item && item.attrs && item.attrs.moduleJson && Array.isArray(item.attrs.moduleJson.children) && item.attrs.moduleJson.children.some(child =>
                    child && /3d|blenderRoom|thermalMap|microModule/i.test(child.className))));
            const firstHtmlOverlayIndex = findFirstHtmlOverlayIndex(
                rawChildren.map((element) => (element && element.attrs ? element.attrs : null))
            );
            rawChildren.forEach((element, elementIndex) => {
                if (!element || !element.attrs) return;
                if (element.attrs.id !== 'canvasBackground' && element.attrs.moduleJson) {
                    const shapeAttrs = {
                        ...element.attrs,
                        __layerIndex: elementIndex,
                        __aboveHtmlOverlay: firstHtmlOverlayIndex >= 0 && elementIndex > firstHtmlOverlayIndex,
                    };
                    const firstChildClass = element.attrs.moduleJson.children && element.attrs.moduleJson.children[0] ? element.attrs.moduleJson.children[0].className : '';
                    if (firstChildClass === 'alarmList' && shapeAttrs.moduleJson.attrs.alarmCorrelation &&
                        shapeAttrs.moduleJson.attrs.alarmCorrelation.enabled) {
                        const module = shapeAttrs.moduleJson;
                        shapeAttrs.moduleJson = { ...module, children:module.children.map((child,index) =>
                            index ? child : { ...child, attrs:{ ...child.attrs, data:[], alarmUnavailable:true } }) };
                    }
                    if (firstChildClass === 'topoNode' || firstChildClass === 'cellArray') {
                        // A saved snapshot must not be treated as live feedback before the first poll.
                        const clean = { ...shapeAttrs.moduleJson.attrs };
                        delete clean.powerSamples;
                        delete clean.comparisonSamples;
                        shapeAttrs.moduleJson = { ...shapeAttrs.moduleJson, attrs: clean };
                    }
                    const firstChildAttrs = element.attrs.moduleJson.children && element.attrs.moduleJson.children[0] && element.attrs.moduleJson.children[0].attrs ? element.attrs.moduleJson.children[0].attrs : {};
                    const isUnboundSampleChart = firstChildClass === 'Echart' && firstChildAttrs.previewSampleWhenUnbound !== false;
                    if ((element.attrs.moduleJson.attrs.dataKey && element.attrs.moduleJson.attrs.dataKey.length !== 0) || firstChildAttrs.cat === 'alarmpie' ||
                        firstChildClass === 'alarmList' ||
                        firstChildAttrs.name === 'ipImage' ||
                        isIndustrialWidgetClass(firstChildClass) ||
                        isUnboundSampleChart) {
                        tplimages.push(shapeAttrs);
                    } else {
                        tplstaticimages.push(shapeAttrs);
                    }
                }
                if (element.attrs.id === 'canvasBackground') {
                    if (element.attrs.fill) {
                        setBackgroundImage(element.attrs.fill);
                    }
                    if (element.attrs.fillPatternImage) {
                        if (element.attrs.fillPatternImage.indexOf('/public/') > 0) {
                            setBackgroundImage(element.attrs.fillPatternImage.split('/public/')[1]);
                        } else {
                            setBackgroundImage(element.attrs.fillPatternImage);
                        }
                    }
                    if (element.attrs.alarmCatch) {
                        setalarmCatch(element.attrs.alarmCatch)
                        alarmCatchRef.current = element.attrs.alarmCatch;
                    }
                }
            });
        }
        setImagesstatic(tplstaticimages);
        return tplimages;
        // return PreviewDeal.PreviewDeal(tplimages, procotol, allDevcom, historyData, paramData, snmplist);
        // return PreviewDeal.PreviewDeal(tplimages, procotol, allDevcom, historyData, paramData, allsnmplist, historyparamData, alarmData)
    }

    async function gettxtdata(pageTitle) {
        const conres = await monitor.current.measure('', 'imgData', () =>
            httpsend.getDataLocal('imgData', { action: 'page', name: pageTitle }));
        const hasPageData = conres
            && conres.code === 100
            && conres.data
            && conres.data[0]
            && typeof conres.data[0].moduleJson === 'string'
            && conres.data[0].moduleJson.indexOf('{') > -1;
        if (!hasPageData) return '';

        try {
            return JSON.parse(JSON.parse(conres.data[0].moduleJson));
        } catch (e) {
            return '';
        }
    }

    // Comment translated to English.

    useEffect(() => {
        let isDisposed = false;
        const stats = monitorRequests();
        monitor.current = stats;
        const intervalTimers = [];
        const timeoutTimers = new Set();
        const pendingLive = new Set();
        let thermalOnly = false;
        const cancelThermal = () => {
            if (thermalJob.current) {
                if (typeof thermalJob.current.forEach === 'function') {
                    thermalJob.current.forEach((job) => { if (job && typeof job.stop === 'function') job.stop(); });
                } else if (typeof thermalJob.current.stop === 'function') {
                    thermalJob.current.stop();
                }
            }
            thermalJob.current = null;
        };
        let pendingPreviewChartIds = [];
        const registerInterval = (callback, delay) => {
            const id = setInterval(() => {
                if (!isDisposed) {
                    callback();
                }
            }, delay);
            intervalTimers.push(id);
            return id;
        };
        const registerTimeout = (callback, delay) => {
            const id = setTimeout(() => {
                timeoutTimers.delete(id);
                if (!isDisposed) {
                    callback();
                }
            }, delay);
            timeoutTimers.add(id);
            return id;
        };
        const clearAllTimers = () => {
            intervalTimers.forEach((id) => clearInterval(id));
            timeoutTimers.forEach((id) => clearTimeout(id));
            intervalTimers.length = 0;
            timeoutTimers.clear();
        };


            // handleResize();
            // Comment translated to English.
            // Comment translated to English.
            const getDateTime = (timeStr) => {
                var time = timeStr ? timeStr : new Date();
                var y = time.getFullYear();
                var m = time.getMonth() + 1;
                m = m < 10 ? ("0" + m) : m;
                var d = time.getDate();
                d = d < 10 ? ("0" + d) : d;
                return y + "-" + m + "-" + d;
            }

            const states = new Map();
            let alarmData = createEmptyPreviewResponse();
            let allDev = [];// Comment translated to English.
            let DevID = [];// Comment translated to English.
            let DevIDParam = [];// Comment translated to English.
            let DevSpareID = {};// Comment translated to English.
            let DevParID = [];// Comment translated to English.
            let DevSnmp = [];// Comment translated to English.
            let DevPar = [];// Comment translated to English.
            let dataSourceGroups = collectPreviewDataSourceGroups([]);
            const connections = new Map();
            const monitoredHosts = new Map();
            const requestFromDataSource = (host, path, payload) => {
                const history = path === 'GetHistoryAlarmsKey' || path === 'GetParamDayListKey';
                const config = { timeout: history ? 60000 : 10000, silentErrors: true };
                return stats.measure(host, path, async () => {
                    // Keep a rejected session distinct from a successful empty list.
                    // requestDataSourceGroups attaches source tags after validation.
                    const response = host
                        ? await httpsend.getDataFrom(host, path, payload, config)
                        : await httpsend.getData(path, payload, config);
                    if (!response || Number(response.code) !== 100 || !Array.isArray(response.data)) {
                        throw new Error('Invalid preview response');
                    }
                    if (path === 'GetDeviceListKey' && response.data.length) {
                        const selected = compactDeviceStates(response.data, monitoredHosts.get(host));
                        // Preserve the existing unknown-device vs empty-response distinction.
                        if (selected.length) return { code:100, data:selected };
                    }
                    return response;
                });
            };
            const getConnections = groups => requestDataSourceGroups(
                groups, 'GetDeviceListKey',
                group => monitoredHosts.has(group.sourceHost) ? { ComboBox: 'all' } : null,
                requestFromDataSource
            );
            const hasGroupValues = (field) => Object.keys(dataSourceGroups).some((sourceHost) => (
                Array.isArray(dataSourceGroups[sourceHost][field]) && dataSourceGroups[sourceHost][field].length > 0
            ));

            const getHisDevId = async (imagesdata) => {
                imagesdata.forEach((shapeProps) => {
                    // Collect history device bindings for line charts and TrendKpiCard widgets.
                    const firstChildNode = shapeProps.attrs.moduleJson && Array.isArray(shapeProps.attrs.moduleJson.children)
                        ? shapeProps.attrs.moduleJson.children[0]
                        : null;
                    const needsDeviceHistory = firstChildNode && (
                        (firstChildNode.className === 'Echart' && firstChildNode.attrs && firstChildNode.attrs.cat === 'line')
                        || firstChildNode.className === 'trendKpiCard'
                    );
                    if (needsDeviceHistory) {
                        const dataKey = shapeProps.attrs.moduleJson.attrs.dataKey;// Comment translated to English.
                        if (dataKey && dataKey.length > 0) {
                            // Comment translated to English.
                            dataKey.forEach((el) => {
                                if (!el || typeof el !== 'object') return;
                                const histDevId = historyDeviceId(el);
                                if (histDevId !== undefined && histDevId !== null && String(histDevId).trim() !== '') {// Comment translated to English.
                                    if (!el.sourceHost && typeof el.src === 'string' && el.src.indexOf('@') > -1) {
                                        // Comment translated to English.
                                        let serverIP = el.src.split('@')[0];
                                        let devkey = el.src.split('@')[1];
                                        if (!DevSpareID[serverIP]) {
                                            DevSpareID[serverIP] = {
                                                devkey: [],
                                                cmdtype: [],
                                                devTodev: [],
                                                serverIP: serverIP
                                            };
                                        }
                                        DevSpareID[serverIP].devkey.push(devkey);
                                        DevSpareID[serverIP].cmdtype.push(el.cmdtype);
                                        DevSpareID[serverIP].devTodev.push(devkey + '-' + histDevId);// Comment translated to English.
                                    } else {
                                        DevID.push(histDevId)
                                        DevIDParam.push(el.cmdtype)
                                    }
                                }
                            })
                        }
                    }

                    // Comment translated to English.
                    if (shapeProps.attrs.moduleJson &&
                        shapeProps.attrs.moduleJson.attrs.dataKey &&
                        shapeProps.attrs.moduleJson.attrs.dataKey.length !== 0 &&
                        (shapeProps.attrs.moduleJson.attrs.dataKey[0].hasOwnProperty('parkey') || shapeProps.attrs.moduleJson.attrs.dataKey[0].hasOwnProperty('paramskey'))) {
                        const dataKey = shapeProps.attrs.moduleJson.attrs.dataKey;// Comment translated to English.
                        if (dataKey && dataKey.length > 0) {
                            dataKey.forEach((el) => {
                                if (el.parkey) DevPar.push(el.parkey)
                            })
                        }
                    }
                    if (shapeProps.attrs.moduleJson &&
                        shapeProps.attrs.moduleJson.attrs.dataKey &&
                        shapeProps.attrs.moduleJson.attrs.dataKey.length !== 0 &&
                        shapeProps.attrs.moduleJson.attrs.dataKey[0].hasOwnProperty('paramskey')) {
                        const dataKey = shapeProps.attrs.moduleJson.attrs.dataKey;// Comment translated to English.
                        if (dataKey && dataKey.length > 0) {
                            dataKey.forEach((el) => {
                                if (el.paramskey) DevParID.push(el.paramskey)
                            })
                        }
                    }

                    // Comment translated to English.

                    // Comment translated to English.
                    // Comment translated to English.
                    // Comment translated to English.
                    // Comment translated to English.
                    // Comment translated to English.
                    if (shapeProps.attrs.moduleJson &&
                        shapeProps.attrs.moduleJson.attrs.dataKey &&
                        shapeProps.attrs.moduleJson.attrs.dataKey.length !== 0) {
                        // && shapeProps.attrs.moduleJson.attrs.dataKey[0].hasOwnProperty('type') ) {
                        //&& shapeProps.attrs.moduleJson.attrs.dataKey[0].hasOwnProperty('name')
                        const dataKey = shapeProps.attrs.moduleJson.attrs.dataKey;// Comment translated to English.
                        if (dataKey && dataKey.length > 0) {
                            dataKey.forEach((el) => {
                                if (el.type === '3' && shapeProps.attrs.moduleJson.attrs.dataKey[0].hasOwnProperty('name')) {
                                    DevSnmp.push(el.key ? el.key : el.devkey);
                                }
                                allDev.push(el.key ? el.key : el.devkey);
                            })
                        }
                    }

                })

                DevSnmp = [...new Set(DevSnmp)];// Comment translated to English.
                DevParID = [...new Set(DevParID)];// Comment translated to English.
                DevID = [...new Set(DevID)];// Comment translated to English.
                DevIDParam = [...new Set(DevIDParam)];// Comment translated to English.
                DevPar = [...new Set(DevPar)];// Comment translated to English.
                allDev = [...new Set(allDev)];// Comment translated to English.
                Object.keys(DevSpareID).forEach((serverIP) => {
                    const spare = DevSpareID[serverIP];
                    spare.devkey = [...new Set(spare.devkey)];
                    spare.cmdtype = [...new Set(spare.cmdtype)];
                    spare.devTodev = [...new Set(spare.devTodev)];
                });
                dataSourceGroups = collectPreviewDataSourceGroups(imagesdata);
                imagesdata.forEach(item => {
                    const m = item.attrs && item.attrs.moduleJson;
                    if (!monitorsDevice(m) || !m.attrs) return;
                    const metrics = metricBindings(m);
                    const bindings = metrics.length ? metrics : m.attrs.dataKey;
                    if (!Array.isArray(bindings)) return;
                    bindings.forEach(binding => {
                        if (!deviceId(binding)) return;
                        const host = safeNormalizeDataSourceHost(binding.sourceHost);
                        if (!monitoredHosts.has(host)) monitoredHosts.set(host, new Set());
                        monitoredHosts.get(host).add(deviceId(binding));
                    });
                });
            }
            // Comment translated to English.
            const getpro = async (groups, forceRefresh = false) => {
                const hostKeys = Object.keys(groups || {});
                if (hostKeys.length === 1) {
                    const onlyHost = hostKeys[0];
                    return defaultPreviewSessionCache.getOrFetchProtocol(
                        onlyHost,
                        () => requestDataSourceGroups(
                            groups,
                            'GetDeviceProtocolListKey',
                            () => ({ ComboBox: 'all' }),
                            requestFromDataSource
                        ),
                        PreviewDeal.normalizeProtocol,
                        { forceRefresh }
                    );
                }
                return requestDataSourceGroups(
                    groups,
                    'GetDeviceProtocolListKey',
                    () => ({ ComboBox: 'all' }),
                    requestFromDataSource
                );
            }
            // Comment translated to English.
            const getAllcom = async groups => {
                return requestDataSourceGroups(
                    groups,
                    'GetDevCommandListKey',
                    group => group.realtimeDeviceIds.length > 0 ? {
                        ComboBox: 'all',
                        DevIDs: group.realtimeDeviceIds.join(',')
                    } : null,
                    requestFromDataSource
                );
            }
            // Comment translated to English.
            const getParamData = async groups => {
                return requestDataSourceGroups(
                    groups,
                    'GetParamListKey',
                    group => group.customParameterIds.length > 0 ? { ComboBox: 'calc' } : null,
                    requestFromDataSource
                );
            }
            // Comment translated to English.
            const getSnmpParamData = async groups => {
                return requestDataSourceGroups(
                    groups,
                    'GetSnmpParamListKey',
                    group => group.snmpDeviceIds.length > 0 ? {
                        DevIDs: group.snmpDeviceIds.join(','),
                        DataType: '\u679a\u4e3e',
                        ComboBox: 'all'
                    } : null,
                    requestFromDataSource
                );
            }
            // Comment translated to English.
            const fetchHistoryDataRaw = async groups => {
                let waitHistoryData = await requestDataSourceGroups(
                    groups,
                    'GetHistoryAlarmsKey',
                    group => {
                        if (!group.historyDeviceIds.length) return null;
                        const lookbackDays = group.historyLookbackDays || 8;
                        return {
                            startDateTime: getDateTime(new Date(Date.now() - 1000 * 60 * 60 * 24 * lookbackDays)) + ' 00:00:00',
                            endDateTime: getDateTime(new Date()) + ' 23:59:59',
                            DevID: group.historyDeviceIds.join(','),
                            keyword: group.historyCommandTypes.join(','),
                            ComboBox: 'all'
                        };
                    },
                    requestFromDataSource
                );
                if (groups[''] && DevSpareID) {
                    for (var kes in DevSpareID) {
                        let spareUrl = buildMainApiUrl('GetHistoryAlarmsKey', kes);
                        let spareDevId = [...new Set(DevSpareID[kes].devkey)];
                        let spareDevCmd = [...new Set(DevSpareID[kes].cmdtype)];
                        let spareMap = [...new Set(DevSpareID[kes].devTodev)];
                        let spareObj = {};
                        spareMap.forEach(item => {
                            const [key, value] = item.split('-');
                            spareObj[key] = parseInt(value);
                        });
                        console.log(t('auto.k0336'))
                        console.log(spareUrl)
                        console.log(spareObj)

                        let spareRes = await httpsend.handlePostSubmit(spareUrl, {
                            startDateTime: getDateTime(new Date(new Date() - 1000 * 60 * 60 * 24 * 8)) + ' 00:00:00',
                            endDateTime: getDateTime(new Date(new Date())) + ' 23:59:59',
                            DevID: Array.isArray(spareDevId) ? spareDevId.join(',') : spareDevId,
                            keyword: Array.isArray(spareDevCmd) ? spareDevCmd.join(',') : spareDevCmd,
                            ComboBox: 'all'
                        }, { timeout: 30000 });
                        if (spareRes && Array.isArray(spareRes.data)) {
                            spareRes.data.forEach((ele) => {
                                if (!ele) return;
                                const mapped = spareObj[ele.DevID];
                                ele.DevID = mapped !== undefined && mapped !== null ? String(mapped) : String(ele.DevID || '');
                            });
                            if (!waitHistoryData.data) {
                                waitHistoryData.data = [];
                            }
                            const taggedSpare = tagDataSourceResponse(spareRes, '');
                            waitHistoryData.data = waitHistoryData.data.concat(taggedSpare.data || []);
                        }
                    }
                }
                return waitHistoryData && waitHistoryData.data
                    ? waitHistoryData
                    : createEmptyPreviewResponse();
            };

            const getHistoryData = async (groups, forceRefresh = false) => {
                const hostKeys = Object.keys(groups || {});
                if (hostKeys.length === 1) {
                    const onlyHost = hostKeys[0];
                    const group = groups[onlyHost];
                    const spareSig = onlyHost === '' ? buildSpareHistorySignature(DevSpareID) : '';
                    const cacheKey = buildHistorySessionCacheKey(onlyHost, group, getDateTime(new Date()), spareSig);
                    return defaultPreviewSessionCache.getOrFetchHistory(
                        cacheKey,
                        () => fetchHistoryDataRaw(groups),
                        { forceRefresh }
                    );
                }
                return fetchHistoryDataRaw(groups);
            }
            // Comment translated to English.
            const getHistoryParamData = async (groups, forceRefresh = false) => {
                const fetchRaw = () => requestDataSourceGroups(
                    groups,
                    'GetParamDayListKey',
                    group => {
                        if (!group.historyParameterIds.length) return null;
                        const lookbackDays = group.historyLookbackDays || 8;
                        return {
                            startDateTime: getDateTime(new Date(Date.now() - 1000 * 60 * 60 * 24 * lookbackDays)) + ' 00:00:00',
                            endDateTime: getDateTime(new Date()) + ' 23:59:59',
                            ParamIds: group.historyParameterIds.join(','),
                            ComboBox: 'all'
                        };
                    },
                    requestFromDataSource
                );
                const hostKeys = Object.keys(groups || {});
                if (hostKeys.length === 1) {
                    const onlyHost = hostKeys[0];
                    const cacheKey = buildHistoryParamSessionCacheKey(onlyHost, groups[onlyHost], getDateTime(new Date()));
                    return defaultPreviewSessionCache.getOrFetchHistory(
                        cacheKey,
                        fetchRaw,
                        { forceRefresh, ttlMs: HISTORY_PARAM_SESSION_CACHE_TTL_MS }
                    );
                }
                return fetchRaw();
            }

            // Comment translated to English.
            const getAlarmData = async groups => {
                return requestDataSourceGroups(
                    groups,
                    'GetAlarmListKey',
                    group => ({ type: '1', ComboBox: 'all', ...states.get(group.sourceHost).alarmScope }),
                    requestFromDataSource
                );
            }

            let preparedPreviewModel = createPreparedPreviewModel([]);
            const entries = new Map();
            const dirtyHosts = new Set();
            const dirtyCategories = new Set();
            let renderQueued = false;
            const queueView = (host, categories) => {
                dirtyHosts.add(host);
                categories.forEach(key => dirtyCategories.add(key));
                if (renderQueued) return;
                renderQueued = true;
                registerTimeout(() => {
                    renderQueued = false;
                    const categories = Array.from(dirtyCategories);
                    dirtyCategories.clear();
                    setNewView(categories);
                    dirtyHosts.clear();
                }, 16);
            };
            const schedulePreviewChartRender = (changedChartIds) => {
                if (!changedChartIds.length) return;
                pendingPreviewChartIds = mergePreviewChartRenderIds(pendingPreviewChartIds, changedChartIds);
            };
            // Render after React has mounted the chart containers, without a fixed debounce.
            let renderedSkin = 'original';
            chartCommit.current = (elements, skin) => {
                // A sample-only preview has no polling cycle to redraw its labels.
                if (renderedSkin !== skin) {
                    renderedSkin = skin;
                    schedulePreviewChartRender(preparedPreviewModel.entries.filter(entry => entry.isChart).map(entry => entry.id));
                }
                if (isDisposed || !pendingPreviewChartIds.length) return;
                const renderIds = pendingPreviewChartIds;
                pendingPreviewChartIds = [];
                const ids = new Set(renderIds);
                const charts = elements.filter(shape => ids.has(shape.id))
                    .map(shape => paintPreview(shape, skin === 'day', skin === 'night'));
                setChart(charts, null, alarmData, { changedChartIds: renderIds, delay: 0 });
            };
            const loadPreviewData = (runner, options) => runner(async () => {
                if (isDisposed) return;
                const { host } = options;
                const state = states.get(host);
                const groups = { [host]: dataSourceGroups[host] };
                const task = (key, fetch) => ({ key, run: () => fetch(groups), fallback: createEmptyPreviewResponse });
                const batchResult = await runPreviewDataBatchWithStatus([
                    options.protocol && !thermalOnly && task('protocol', (g) => getpro(g, Boolean(options.forceProtocol))),
                    options.realtime && monitoredHosts.has(host) && task('connection', getConnections),
                    options.realtime && task('realtime', getAllcom),
                    options.snmp && task('snmp', getSnmpParamData),
                    options.history && task('history', (g) => getHistoryData(g, Boolean(options.forceHistory))),
                    options.historyParam && task('historyParam', (g) => getHistoryParamData(g, Boolean(options.forceHistoryParam))),
                    options.param && task('param', getParamData),
                    options.alarm && task('alarm', getAlarmData)
                ]);
                if (isDisposed) return;
                const snapshot = updateSourceBatch(state, batchResult, host);
                if (!state.lastOkAt) state.lastOkAt = {};
                const okNow = Date.now();
                Object.keys(batchResult.values || {}).forEach((k) => {
                    if (!state.failed.has(k)) state.lastOkAt[k] = okNow;
                });
                if (options.historyParam && !state.failed.has('historyParam')) state.day = options.day;
                if (options.alarm) {
                    alarmData = { data: Array.from(states.values()).reduce((rows, item) =>
                        rows.concat((item.data.alarm && item.data.alarm.data) || []), []) };
                }
                if ((options.realtime || options.alarm) && monitoredHosts.has(host) && state.ready.has('realtime')) {
                    connections.set(host, updateConnections(connections.get(host), snapshot, host));
                }
                const categories = Object.keys(batchResult.values);
                if (options.snmp || options.alarm) categories.push('realtime');
                if (options.initial) categories.push('initial');
                queueView(host, categories);
                return batchResult;
            });

            const syncSlaveIdConfig = async () => {
                let res = await defaultPreviewSessionCache.getOrFetchLogo(() => httpsend.getData('GetLogoKey', {}));
                if (isDisposed) return;
                const logoData = getLogoConfig(res);
                if (!logoData) return;
                const enabled = persistLogoRuntimeConfig(logoData);
                useSlaveIdRef.current = enabled;
                setUseSlaveId(enabled);
            }

            // Comment translated to English.
            // const getEventData = async () => {
            //     let res = await httpsend.getData('GetEventListKey', {
            //         type: '1',
            //         ComboBox: 'all'
            //     })
            //     if (res) eventData = res;
            // }

            syncSlaveIdConfig().catch(() => {
                // The locally saved ID mode remains valid if the logo endpoint is unavailable.
            });

            // Comment translated to English.
            const setNewView = (refreshCategories) => {
                const released = [];
                let failureCount = 0;
                states.forEach(state => { failureCount += state.failed.size; });
                setSourceFailures(failureCount);
                const sources = selectPreviewSources(preparedPreviewModel, refreshCategories).filter(shape => {
                    const entry = entries.get(shape.id);
                    if (!entry.hosts.some(host => dirtyHosts.has(host))) return false;
                    if (!pendingLive.has(shape.id)) return true;
                    if (!entry.hosts.every(host => {
                        const state = states.get(host);
                        if (entry.needsAlarm && alarmCatchRef.current === '1' && !state.ready.has('alarm')) return false;
                        if (entry.needsParam && dataSourceGroups[host].customParameterIds.length && !state.ready.has('param')) return false;
                        return (entry.alarmOnly && !monitorsDevice(shape.moduleJson)) || state.ready.has('realtime');
                    })) return false;
                    pendingLive.delete(shape.id);
                    if (entry.isChart) released.push(shape.id);
                    return true;
                });
                if (!pendingLive.size) setLoadingLive(false);
                if (!sources.length) return;
                const sourceClones = sources.reduce((items, shape) => (
                    items.concat(isLiveMetric(shape.moduleJson.children[0]) ? [shape] : splitPreviewShapeByDataSource(shape))
                ), []);
                const groupedSources = groupPreviewSourcesByDataSource(sourceClones);
                const readers = new Map();
                const readerFor = host => {
                    if (!states.has(host)) return null;
                    if (!readers.has(host)) readers.set(host, renderSource(host, true));
                    return readers.get(host);
                };
                const renderSource = (sourceHost, readerOnly) => {
                    const state = states.get(sourceHost);
                    const read = key => state.data[key] || createEmptyPreviewResponse();
                    const nowMs = Date.now();
                    const isWithinGrace = (key, graceMs) => Boolean(
                        state.lastOkAt && state.lastOkAt[key] && (nowMs - state.lastOkAt[key] <= graceMs)
                    );
                    const sourceProtocol = read('protocol');
                    const realtimeData = state.failed.has('realtime') && !isWithinGrace('realtime', 15000)
                        ? createEmptyPreviewResponse()
                        : read('realtime');
                    const paramData = state.failed.has('param') && !isWithinGrace('param', 15000)
                        ? createEmptyPreviewResponse()
                        : read('param');
                    const alarmForSource = state.failed.has('alarm') && !isWithinGrace('alarm', 60000)
                        ? createEmptyPreviewResponse()
                        : read('alarm');
                    return PreviewDeal.PreviewDeal(
                        readerOnly ? [] : groupedSources[sourceHost],
                        sourceProtocol,
                        realtimeData,
                        read('history'),
                        paramData,
                        read('snmp'),
                        read('historyParam'),
                        alarmForSource,
                        state.normalizeProtocol(sourceProtocol),
                        { connection: connections.get(sourceHost), sourceHost, readerOnly, readerFor,
                            alarmUnavailable: alarmCatchRef.current !== '1' || !state.ready.has('alarm') || state.failed.has('alarm'),
                            paramFailed: state.failed.has('param') && !isWithinGrace('param', 15000) }
                    );
                };
                const sourceCandidates = Object.keys(groupedSources).reduce((items, sourceHost) =>
                    items.concat(renderSource(sourceHost, false) || []), []);
                const candidates = mergePreviewShapesByDataSource(sourceCandidates);
                const result = reconcilePreviewElements(preparedPreviewModel, imagesRef.current, candidates);
                imagesRef.current = result.elements;
                setImagesdata(pendingLive.size ? result.elements.filter(shape => !pendingLive.has(shape.id)) : result.elements);
                schedulePreviewChartRender(getPreviewChartRenderIds(
                    preparedPreviewModel,
                    refreshCategories,
                    mergePreviewChartRenderIds(result.changedChartIds, released)
                ).filter(id => !pendingLive.has(id) && entries.get(id).hosts.some(host => dirtyHosts.has(host))));
            };

            let refreshTimersStarted = false;
            const triggerRealtimeRefresh = (initial = false) => {
                states.forEach((state, host) => {
                    const group = dataSourceGroups[host];
                    void loadPreviewData(state.channels.realtime, {
                        host, initial, realtime: true, protocol: !state.data.protocol
                    });
                    if (alarmCatchRef.current === '1') void loadPreviewData(state.channels.alarm, { host, alarm: true });
                    if (group.customParameterIds.length) void loadPreviewData(state.channels.param, { host, param: true });
                    if (group.snmpDeviceIds.length && !state.data.snmp) {
                        void loadPreviewData(state.channels.snmp, { host, snmp: true });
                    }
                });
            };
            const refreshHistory = (forceHistory = false) => states.forEach((state, host) => {
                if (dataSourceGroups[host].historyDeviceIds.length || (!host && Object.keys(DevSpareID).length)) {
                    void loadPreviewData(state.channels.background, { host, history: true, forceHistory });
                }
            });
            const refreshDaily = () => {
                const day = getDateTime(new Date());
                states.forEach((state, host) => {
                    if (dataSourceGroups[host].historyParameterIds.length && state.day !== day) {
                        void loadPreviewData(state.channels.historyParam, { host, day, historyParam: true });
                    }
                });
            };
            wakeUpRefreshRef.current = () => {
                if (isDisposed || carouselOverlayRef.current) return;
                triggerRealtimeRefresh();
                refreshDaily();
            };
            const startPreviewRefreshTimers = () => {
                if (refreshTimersStarted) return;
                refreshTimersStarted = true;

                registerInterval(() => {
                    if (!displayActiveRef.current || carouselOverlayRef.current || (typeof document !== 'undefined' && document.hidden)) {
                        return;
                    }
                    triggerRealtimeRefresh();
                }, PREVIEW_REALTIME_INTERVAL_MS);

                if (hasGroupValues('historyDeviceIds') || Object.keys(DevSpareID).length) {
                    registerInterval(() => {
                        if (!displayActiveRef.current || carouselOverlayRef.current || (typeof document !== 'undefined' && document.hidden)) {
                            return;
                        }
                        refreshHistory(true);
                    }, 600000);
                }

                if (hasGroupValues('historyParameterIds')) {
                    registerInterval(() => {
                        if (!displayActiveRef.current || carouselOverlayRef.current || (typeof document !== 'undefined' && document.hidden)) {
                            return;
                        }
                        refreshDaily();
                    }, 3600000);
                }
            };

            const getPageInfo = async () => {
                try {
                if (currentTitle && isExternalPageTarget(currentTitle)) {
                    const externalUrl = resolveExternalPageUrl(currentTitle);
                    if (externalUrl) {
                        window.location.replace(externalUrl);
                        return;
                    }
                }
                if (currentTitle) {
                    const page = await gettxtdata(currentTitle).catch(() => null);
                    if (isDisposed) return;
                    previewDataRef.current = page;
                } else {
                    const cachedStage = localStorage.getItem('stageJson');
                    if (cachedStage) {
                        try {
                            const firstParse = JSON.parse(cachedStage);
                            previewDataRef.current = typeof firstParse === 'string' ? JSON.parse(firstParse) : firstParse;
                        } catch (error) {
                            previewDataRef.current = '';
                        }
                    } else {
                        previewDataRef.current = '';
                    }
                }
                if (isDisposed) return;
                const previewjson = previewDataRef.current;
                if (previewjson && previewjson.attrs && previewjson.children && previewjson.children[0]
                    && Array.isArray(previewjson.children[0].children)) {
                    const layer = previewjson.children[0];
                    const globalDataSource = readGlobalDataSource();
                    const effectiveChildren = applyGlobalDataSourceToShapes(
                        layer.children,
                        globalDataSource.enabled ? globalDataSource.host : ''
                    );
                    const effectivePreviewJson = effectiveChildren === layer.children ? previewjson : {
                        ...previewjson,
                        children: [
                            { ...layer, children: effectiveChildren },
                            ...previewjson.children.slice(1),
                        ],
                    };
                    await getHisDevId(effectiveChildren);
                    if (isDisposed) return;
                    const dynamicSources = handlepredata(effectivePreviewJson);
                    preparedPreviewModel = createPreparedPreviewModel(dynamicSources);
                    const initialPreviewState = createInitialPreviewRenderState(preparedPreviewModel);
                    imagesRef.current = initialPreviewState.elements;
                    // Background batches can finish first. Keep bound values and charts
                    // out of the visible tree until the initial live batch settles.
                    getPendingLiveIds(preparedPreviewModel).forEach(id => pendingLive.add(id));
                    setLoadingLive(pendingLive.size > 0);
                    setImagesdata(initialPreviewState.elements.filter(shape => !pendingLive.has(shape.id)));
                    initialPreviewState.chartIds = initialPreviewState.chartIds.filter(id => !pendingLive.has(id));
                    schedulePreviewChartRender(initialPreviewState.chartIds);
                    if (isSampleBarOnlyPreview(effectiveChildren) || isAssetOnlyPreview(effectiveChildren)) return;
                    const maps = dynamicSources.filter(shape => shape.moduleJson.children[0].className === 'thermalMap');
                    // Thermal bindings use raw command data, never protocol display mappings.
                    thermalOnly = maps.length > 0 && maps.length === dynamicSources.length;
                    if (maps.length) {
                        const jobMap = new Map();
                        maps.forEach((m) => {
                            const job = prepareThermalField(m);
                            if (job) jobMap.set(m.id, job);
                        });
                        thermalJob.current = jobMap;
                    }
                    preparedPreviewModel.entries.forEach(entry => {
                        const hosts = Object.keys(groupPreviewSourcesByDataSource(splitPreviewShapeByDataSource(entry.source)));
                        metricBindings(entry.source.moduleJson)
                            .concat(collectIndustrialWidgetBindings(entry.source))
                            .forEach(binding => {
                                const host = safeNormalizeDataSourceHost(binding && binding.sourceHost);
                                if (!hosts.includes(host)) hosts.push(host);
                            });
                        entries.set(entry.id, {
                            hosts, isChart: entry.isChart,
                            needsAlarm: ['paoHtml', 'blenderRoom'].includes(entry.source.moduleJson.children[0].className)
                                || (entry.dependencies.length === 1 && entry.dependencies[0] === 'alarm'),
                            alarmOnly: entry.dependencies.length === 1 && entry.dependencies[0] === 'alarm',
                            needsParam: entry.dependencies.includes('param') || entry.dependencies.includes('all')
                        });
                        hosts.forEach(host => {
                            if (!dataSourceGroups[host]) {
                                dataSourceGroups[host] = { ...collectPreviewDataSourceGroups([])[''], sourceHost: host };
                            }
                        });
                    });
                    // The collector always seeds a local group. Remote-only pages do not
                    // need the main site's protocol catalog or its unfiltered alarms.
                    const localRequired = Array.from(entries.values()).some(entry => entry.hosts.includes(''))
                        || monitoredHosts.has('') || Object.keys(DevSpareID).length > 0
                        || Object.values(dataSourceGroups['']).some(field => Array.isArray(field) && field.length);
                    Object.keys(dataSourceGroups).forEach(host => {
                        if (!host && !localRequired) return;
                        states.set(host, createSourceState());
                        const hostState = states.get(host);
                        hostState.alarmScope = previewAlarmScope(dynamicSources, dataSourceGroups[host]);
                        const baseNormalizer = PreviewDeal.createProtocolNormalizer();
                        const cachedProto = !thermalOnly ? defaultPreviewSessionCache.peekProtocol(host) : null;
                        if (cachedProto && cachedProto.response) {
                            hostState.data.protocol = cachedProto.response;
                            hostState.ready.add('protocol');
                        }
                        hostState.normalizeProtocol = (proto) => (
                            cachedProto && cachedProto.normalized && proto === cachedProto.response
                                ? cachedProto.normalized
                                : baseNormalizer(proto)
                        );
                    });
                    startPreviewRefreshTimers();
                    triggerRealtimeRefresh(true);
                    refreshHistory();
                    refreshDaily();
                } else {
                    setLoadError(currentTitle + t('auto.k0339'));
                }
                } catch (err) {
                    if (!isDisposed) setLoadError(currentTitle + t('auto.k0339'));
                }
            };
            void getPageInfo();
            let resizeSettleTimer = null;
            const onWindowResize = () => {
                handleResize(stageWidthRef.current, stageHeightRef.current);
                if (resizeSettleTimer !== null) {
                    clearTimeout(resizeSettleTimer);
                    timeoutTimers.delete(resizeSettleTimer);
                }
                resizeSettleTimer = registerTimeout(() => {
                    resizeSettleTimer = null;
                    handleResize(stageWidthRef.current, stageHeightRef.current);
                }, 120);
            };
            const onPageHide = () => {
                isDisposed = true;
                cancelThermal();
                chartCommit.current = null;
                pendingPreviewChartIds = [];
                clearAllTimers();
                disposeChartsInContainer(containerRef.current);
            };
            const onPageShow = (event) => {
                if (event && event.persisted) {
                    setBfcacheTick((n) => n + 1);
                }
            };
            window.addEventListener('resize', onWindowResize);
            window.addEventListener('pagehide', onPageHide);
            window.addEventListener('pageshow', onPageShow);
            if (typeof document !== 'undefined') {
                document.addEventListener('fullscreenchange', onWindowResize);
            }

        return () => {
            isDisposed = true;
            cancelThermal();
            window.removeEventListener('resize', onWindowResize);
            window.removeEventListener('pagehide', onPageHide);
            window.removeEventListener('pageshow', onPageShow);
            if (typeof document !== 'undefined') {
                document.removeEventListener('fullscreenchange', onWindowResize);
            }
            chartCommit.current = null;
            pendingPreviewChartIds = [];
            clearAllTimers();
            disposeChartsInContainer(containerRef.current);
        };
    }, [currentTitle, bfcacheTick]);

    const orderedPreviewItems = useMemo(() => {
        const merged = [
            ...imagesstatic.map((shape) => ({ shape, isStatic: true })),
            ...imagesdata.map((shape) => ({ shape, isStatic: false })),
        ];
        merged.sort((a, b) => ((a.shape && a.shape.__layerIndex) || 0) - ((b.shape && b.shape.__layerIndex) || 0));
        return merged;
    }, [imagesstatic, imagesdata]);

    const trace = usePowerTrace(imagesdata, currentTitle);
    return (
        <>
            <PreviewDiagnostics monitor={monitor} />
            <PreviewAppearance state={appearance} />
            <PowerTracePanel trace={trace} />
            {sourceFailures > 0 && <div className="previewLiveLoading" role="status"
                style={{ top: loadingLive ? 42 : 8, color: '#ffc678', zIndex: 10000 }}>
                {t('assist.sourceFailures').replace('{count}', String(sourceFailures))}
            </div>}
            {loadingLive && <div className="previewLiveLoading" role="status">{t('connection.loading')}</div>}
            {loadError && <div className="previewLoadError">{loadError}</div>}
            <div
                className="canvasBody"
                data-embedded-theme={appearance.fit ? 'true' : undefined}
                ref={containerRef}
                style={{ width: stageDimensions.width + 'px', height: stageDimensions.height + 'px',
                    marginTop: appearance.fit ? Math.max(0, (window.innerHeight - stageDimensions.height) / 2) : undefined }}
            >
                <Stage
                    className="canvasStage"
                    width={stageDimensions.width}
                    height={stageDimensions.height}
                    scaleX={stageDimensions.scalex}
                    scaleY={stageDimensions.scaley}
                    ref={stageRef}
                    style={{ width: stageDimensions.width + 'px', height: stageDimensions.height + 'px', overflowX: 'hidden' }}
                >
                    <Layer>
                        {appearance.photo && <Rect width={safeStageWidth} height={safeStageHeight} fill="#EEF4FC" listening={false} />}
                        {(appearance.fill && typeof appearance.fill === 'string') && (
                            <SvgBackground
                                backgroundUrl={appearance.fill}
                                photoTheme={appearance.photo}
                                width={safeStageWidth}
                                height={safeStageHeight}
                            />
                        )}
                        {orderedPreviewItems.map((item) => {
                            const shape = item.shape;
                            return (
                                <PreviewElement
                                    traceMarker={trace.markers.get(shape.id)} selectPower={trace.select}
                                    prepared={!item.isStatic && thermalJob.current && typeof thermalJob.current.get === 'function'
                                        ? (thermalJob.current.get(shape.id) || null)
                                        : null}
                                    id={shape.id}
                                    key={`${currentTitle}:${shape.id}`}
                                    layerIndex={shape.__layerIndex}
                                    aboveHtmlOverlay={Boolean(shape.__aboveHtmlOverlay)}
                                    shapeProps={paintPreview(shape, appearance.light, appearance.dark, appearance.photo, appearance.sceneNight)}
                                    wheight={stageDimensions.height}
                                    wwidth={stageDimensions.width}
                                    wscale={stageDimensions.scalex}
                                    wscaley={stageDimensions.scaley}
                                    onhandleResize={item.isStatic ? (type) => {
                                        if (type === 'full') {
                                            handleResize(stageWidthRef.current, stageHeightRef.current);
                                        }
                                    } : () => {}}
                                    onSwitchPage={handleSwitchPage}
                                    onOpenPageModal={handleOpenPageModal}
                                    onOpenCarousel={handleOpenCarousel}
                                    onNavigateBack={handleNavigateBack}
                                    currentPageTitle={currentTitle}
                                    isSwiper={isSwiper}
                                    useSlaveId={useSlaveId}
                                />
                            );
                        })}
                    </Layer>
                </Stage>
            </div>
            {pageModal && (
                <div
                    className="previewPageModalBackdrop"
                    role="dialog"
                    aria-modal="true"
                    aria-label={pageModal.title || t('pageSwitch.modalTitle')}
                    onClick={(event) => {
                        if (event.target === event.currentTarget) {
                            handleClosePageModal();
                        }
                    }}
                >
                    <div
                        className={`previewPageModalShell${pageModal.maximized ? ' is-maximized' : ''}`}
                        style={pageModal.maximized ? undefined : {
                            width: `min(${pageModal.width}px, 94vw)`,
                            height: `min(${pageModal.height}px, 92vh)`,
                        }}
                    >
                        <div className="previewPageModalHeader">
                            <span className="previewPageModalTitle">{pageModal.title || t('pageSwitch.modalTitle')}</span>
                            <div className="previewPageModalActions">
                                <button
                                    type="button"
                                    className="previewPageModalActionBtn"
                                    title={pageModal.maximized ? t('pageSwitch.restoreModal') : t('pageSwitch.maximizeModal')}
                                    aria-label={pageModal.maximized ? t('pageSwitch.restoreModal') : t('pageSwitch.maximizeModal')}
                                    onClick={() => setPageModal((prev) => (prev ? { ...prev, maximized: !prev.maximized } : prev))}
                                >
                                    {pageModal.maximized ? <CloseFullscreen fontSize="small" /> : <OpenInFull fontSize="small" />}
                                </button>
                                <button
                                    type="button"
                                    className="previewPageModalActionBtn is-close"
                                    title={t('pageSwitch.closeModal')}
                                    aria-label={t('pageSwitch.closeModal')}
                                    onClick={handleClosePageModal}
                                >
                                    <Close fontSize="small" />
                                </button>
                            </div>
                        </div>
                        <div className="previewPageModalBody">
                            <iframe
                                title={pageModal.title || 'PreviewPageModal'}
                                src={pageModal.url}
                                className="previewPageModalIframe"
                                frameBorder="0"
                                allowFullScreen
                            />
                        </div>
                    </div>
                </div>
            )}
            {carouselOverlay && (
                <PageCarouselPlayer
                    config={carouselOverlay}
                    fullscreen
                    onClose={handleCloseCarousel}
                />
            )}
        </>
    );
}

export default PreviewApp;
