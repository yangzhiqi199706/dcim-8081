import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Layer, Stage } from 'react-konva';
import * as echarts from 'echarts';
import Close from '@mui/icons-material/Close';
import OpenInFull from '@mui/icons-material/OpenInFull';
import CloseFullscreen from '@mui/icons-material/CloseFullscreen';
import httpsend from '../Assets/httpsend';
import PreviewElement from './PreviewElement';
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
import setChart from './SetChart';
import { isIndustrialWidgetClass } from './industrialWidgets';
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
    createPreviewRefreshChannels,
    isAssetOnlyPreview,
    mergeSuccessfulPreviewData,
    runPreviewDataBatchWithStatus
} from './previewDataBatch';
import {
    PREVIEW_REALTIME_INTERVAL_MS,
    createInitialPreviewRenderState,
    createPreparedPreviewModel,
    getPreviewChartRenderIds,
    mergePreviewChartRenderIds,
    reconcilePreviewElements,
    selectPreviewSources
} from './previewIncrementalRender';
import { buildMainApiUrl } from '../config/endpoints';
import { getLogoConfig, persistLogoRuntimeConfig } from '../config/logoConfig';
import { applyGlobalDataSourceToShapes, readGlobalDataSource } from '../Assets/globalDataSource';
import {
    collectPreviewDataSourceGroups,
    groupPreviewSourcesByDataSource,
    mergePreviewShapesByDataSource,
    mergeDataSourceResponse,
    mergeFailedDataSourceHosts,
    requestDataSourceGroups,
    selectDataSourceResponse,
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
        try {
            const instance = echarts.getInstanceByDom(node);
            if (instance) instance.dispose();
        } catch (error) {
            // ignore dispose errors on detached nodes
        }
    });
};

function PreviewApp() {
    const stageRef = useRef();
    const containerRef = useRef();
    const previewDataRef = useRef(null);
    const [backgroundImage, setBackgroundImage] = useState();
    const [alarmCatch, setalarmCatch] = useState('1');
    const alarmCatchRef = useRef(alarmCatch);
    const [imagesstatic, setImagesstatic] = useState([]);
    const [imagesdata, setImagesdata] = useState([]);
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
    const currentTitleRef = useRef(currentTitle);
    const navigationHistoryRef = useRef([currentTitle]);
    const [pageModal, setPageModal] = useState(null);
    const pageModalRef = useRef(null);
    const [carouselOverlay, setCarouselOverlay] = useState(null);
    const carouselOverlayRef = useRef(null);
    const displayActiveRef = useRef(true);
    const wakeUpRefreshRef = useRef(null);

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
        setLoadError('');
        setBackgroundImage(undefined);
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
                if (!wasActive && activeState && typeof wakeUpRefreshRef.current === 'function') {
                    wakeUpRefreshRef.current();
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
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, []);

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
        const nextDims = computePreviewStageDimensions(
            stageWidth,
            stageHeight,
            window.innerWidth,
            window.innerHeight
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
        if (previewjson) {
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
            const firstHtmlOverlayIndex = findFirstHtmlOverlayIndex(
                rawChildren.map((element) => (element && element.attrs ? element.attrs : null))
            );
            rawChildren.forEach((element, elementIndex) => {
                if (element.attrs.id !== 'canvasBackground' && element.attrs.moduleJson) {
                    const shapeAttrs = {
                        ...element.attrs,
                        __layerIndex: elementIndex,
                        __aboveHtmlOverlay: firstHtmlOverlayIndex >= 0 && elementIndex > firstHtmlOverlayIndex,
                    };
                    const firstChildClass = element.attrs.moduleJson.children && element.attrs.moduleJson.children[0] ? element.attrs.moduleJson.children[0].className : '';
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
        const conres = await httpsend.getDataLocal('imgData', { action: 'page', name: pageTitle });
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
        const intervalTimers = [];
        const timeoutTimers = new Set();
        let previewChartTimer = null;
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

            let procotol;// Comment translated to English.
            let allDevcom;// Comment translated to English.
            let paramData;// Comment translated to English.
            let historyData;// Comment translated to English.
            let alarmData = {
                data: []
            };// Comment translated to English.
            // Comment translated to English.
            let historyparamData;// Comment translated to English.
            let allsnmplist;// Comment translated to English.

            // var reportStart = getDateTime(new Date(new Date() - 1000 * 60 * 60 * 24 * 8)) + ' 00:00:00';
            // var reportEnd = getDateTime(new Date(new Date())) + ' 23:59:59';
            let allDev = [];// Comment translated to English.
            let DevID = [];// Comment translated to English.
            let DevIDParam = [];// Comment translated to English.
            let DevSpareID = {};// Comment translated to English.
            let DevParID = [];// Comment translated to English.
            let DevSnmp = [];// Comment translated to English.
            let DevPar = [];// Comment translated to English.
            let dataSourceGroups = collectPreviewDataSourceGroups([]);
            let failedProtocolSourceHosts = new Set();
            const requestFromDataSource = (sourceHost, path, payload) => httpsend.getDataFrom(sourceHost, path, payload);
            const hasGroupValues = (field) => Object.keys(dataSourceGroups).some((sourceHost) => (
                Array.isArray(dataSourceGroups[sourceHost][field]) && dataSourceGroups[sourceHost][field].length > 0
            ));

            let pageparamHistoryDate = '';// Comment translated to English.
            if (localStorage.getItem('pageparamHistoryDate')) {
                pageparamHistoryDate = localStorage.getItem('pageparamHistoryDate')
            } else {
                pageparamHistoryDate = getDateTime(new Date(new Date()));
                localStorage.setItem('pageparamHistoryDate', pageparamHistoryDate);
            }
            // let pageparamHistoryDate ='2024-12-10';
            // Comment translated to English.
            const getHisDevId = async (imagesdata) => {
                imagesdata.forEach((shapeProps) => {
                    // Comment translated to English.
                    if (shapeProps.attrs.moduleJson && shapeProps.attrs.moduleJson.children[0].className === 'Echart' && shapeProps.attrs.moduleJson.children[0].attrs.cat === 'line') {
                        const dataKey = shapeProps.attrs.moduleJson.attrs.dataKey;// Comment translated to English.
                        if (dataKey && dataKey.length > 0) {
                            // Comment translated to English.
                            dataKey.forEach((el) => {
                                // console.log(el)
                                if (el.devkey) {// Comment translated to English.
                                    if (!el.sourceHost && el.src && el.src.indexOf('@') > -1) {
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
                                        DevSpareID[serverIP].devTodev.push(devkey + '-' + el.devkey);// Comment translated to English.
                                    } else {
                                        DevID.push(el.devkey)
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
            }
            // Comment translated to English.
            const getpro = async () => {
                return requestDataSourceGroups(
                    dataSourceGroups,
                    'GetDeviceProtocolListKey',
                    () => ({ ComboBox: 'all' }),
                    requestFromDataSource
                );
            }
            // Comment translated to English.
            const getAllcom = async () => {
                return requestDataSourceGroups(
                    dataSourceGroups,
                    'GetDevCommandListKey',
                    group => group.realtimeDeviceIds.length > 0 ? {
                        ComboBox: 'all',
                        DevIDs: group.realtimeDeviceIds.join(',')
                    } : null,
                    requestFromDataSource
                );
            }
            // Comment translated to English.
            const getParamData = async () => {
                return requestDataSourceGroups(
                    dataSourceGroups,
                    'GetParamListKey',
                    group => group.customParameterIds.length > 0 ? { ComboBox: 'calc' } : null,
                    requestFromDataSource
                );
            }
            // Comment translated to English.
            const getSnmpParamData = async () => {
                return requestDataSourceGroups(
                    dataSourceGroups,
                    'GetSnmpParamListKey',
                    group => group.snmpDeviceIds.length > 0 ? {
                        DevIDs: group.snmpDeviceIds.join(','),
                        DataType: t('auto.k0335'),
                        ComboBox: 'all'
                    } : null,
                    requestFromDataSource
                );
            }
            // Comment translated to English.
            const getHistoryData = async () => {
                let waitHistoryData = await requestDataSourceGroups(
                    dataSourceGroups,
                    'GetHistoryAlarmsKey',
                    group => group.historyDeviceIds.length > 0 ? {
                        startDateTime: getDateTime(new Date(new Date() - 1000 * 60 * 60 * 24 * 8)) + ' 00:00:00',
                        endDateTime: getDateTime(new Date(new Date())) + ' 23:59:59',
                        DevID: group.historyDeviceIds.join(','),
                        keyword: group.historyCommandTypes.join(','),
                        ComboBox: 'all'
                    } : null,
                    requestFromDataSource
                );
                // Comment translated to English.
                // console.log(DevSpareID)
                // console.log(DevSpareID.length)
                if (DevSpareID) {
                    // Comment translated to English.
                    for (var kes in DevSpareID) {
                        // DevSpareID[serverIP] = {
                        //     devkey: [],
                        //     cmdtype: [],
                        //     devTodev: [],
                        //     serverIP: serverIP
                        // };
                        // Comment translated to English.

                        let spareUrl = buildMainApiUrl('GetHistoryAlarmsKey', kes);
                        let spareDevId = [...new Set(DevSpareID[kes].devkey)];
                        let spareDevCmd = [...new Set(DevSpareID[kes].cmdtype)];
                        let spareMap = [...new Set(DevSpareID[kes].devTodev)];// Comment translated to English.
                        let spareObj = {};
                        spareMap.forEach(item => {
                            const [key, value] = item.split('-');
                            spareObj[key] = parseInt(value);
                        });
                        console.log(t('auto.k0336'))
                        console.log(spareUrl)
                        // console.log(spareDevId)
                        // console.log(spareDevCmd)
                        console.log(spareObj)

                        let spareRes = await httpsend.handlePostSubmit(spareUrl, {
                            startDateTime: getDateTime(new Date(new Date() - 1000 * 60 * 60 * 24 * 8)) + ' 00:00:00',
                            endDateTime: getDateTime(new Date(new Date())) + ' 23:59:59',
                            DevID: Array.isArray(spareDevId) ? spareDevId.join(',') : spareDevId,
                            keyword: Array.isArray(spareDevCmd) ? spareDevCmd.join(',') : spareDevCmd,
                            ComboBox: 'all'
                        });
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
            }
            // Comment translated to English.
            const getHistoryParamData = async () => {
                return requestDataSourceGroups(
                    dataSourceGroups,
                    'GetParamDayListKey',
                    group => group.historyParameterIds.length > 0 ? {
                        startDateTime: getDateTime(new Date(new Date() - 1000 * 60 * 60 * 24 * 8)) + ' 00:00:00',
                        endDateTime: getDateTime(new Date(new Date())) + ' 23:59:59',
                        ParamIds: group.historyParameterIds.join(','),
                        ComboBox: 'all'
                    } : null,
                    requestFromDataSource
                );
            }

            // Comment translated to English.
            const getAlarmData = async () => {
                return requestDataSourceGroups(
                    dataSourceGroups,
                    'GetAlarmListKey',
                    () => ({ type: '1', ComboBox: 'all' }),
                    requestFromDataSource
                );
            }

            const previewRefreshChannels = createPreviewRefreshChannels();
            let preparedPreviewModel = createPreparedPreviewModel([]);
            const getNormalizedProtocol = PreviewDeal.createProtocolNormalizer();
            const applyPreviewBatch = (batchResult) => {
                const batch = mergeSuccessfulPreviewData({
                    protocol: procotol,
                    realtime: allDevcom,
                    snmp: allsnmplist,
                    history: historyData,
                    historyParam: historyparamData,
                    param: paramData,
                    alarm: alarmData
                }, batchResult);
                if (batch.protocol && batch.protocol !== procotol) {
                    procotol = mergeDataSourceResponse(procotol, batch.protocol);
                    failedProtocolSourceHosts = mergeFailedDataSourceHosts(
                        failedProtocolSourceHosts,
                        batch.protocol,
                        Object.keys(dataSourceGroups)
                    );
                }
                if (batch.realtime && batch.realtime !== allDevcom) allDevcom = mergeDataSourceResponse(allDevcom, batch.realtime);
                if (batch.snmp && batch.snmp !== allsnmplist) allsnmplist = mergeDataSourceResponse(allsnmplist, batch.snmp);
                if (batch.history && batch.history !== historyData) historyData = mergeDataSourceResponse(historyData, batch.history);
                if (batch.historyParam && batch.historyParam !== historyparamData) historyparamData = mergeDataSourceResponse(historyparamData, batch.historyParam);
                if (batch.param && batch.param !== paramData) paramData = mergeDataSourceResponse(paramData, batch.param);
                if (batch.alarm && batch.alarm !== alarmData) alarmData = mergeDataSourceResponse(alarmData, batch.alarm);
            };
            const schedulePreviewChartRender = (changedChartIds) => {
                if (!changedChartIds.length) return;
                pendingPreviewChartIds = mergePreviewChartRenderIds(pendingPreviewChartIds, changedChartIds);
                if (previewChartTimer !== null) {
                    clearTimeout(previewChartTimer);
                    timeoutTimers.delete(previewChartTimer);
                }
                previewChartTimer = registerTimeout(() => {
                    previewChartTimer = null;
                    const renderIds = pendingPreviewChartIds;
                    pendingPreviewChartIds = [];
                    setChart(imagesRef.current, null, alarmData, { changedChartIds: renderIds, delay: 0 });
                }, 100);
            };
            const loadPreviewData = (runner, options) => runner(async () => {
                const batchResult = await runPreviewDataBatchWithStatus([
                    options.protocol && {
                        key: 'protocol',
                        run: getpro,
                        fallback: createEmptyPreviewResponse
                    },
                    options.realtime && {
                        key: 'realtime',
                        run: () => hasGroupValues('realtimeDeviceIds')
                            ? getAllcom()
                            : createEmptyPreviewResponse(),
                        fallback: createEmptyPreviewResponse
                    },
                    options.snmp && {
                        key: 'snmp',
                        run: () => hasGroupValues('snmpDeviceIds')
                            ? getSnmpParamData()
                            : createEmptyPreviewResponse(),
                        fallback: createEmptyPreviewResponse
                    },
                    options.history && {
                        key: 'history',
                        run: () => hasGroupValues('historyDeviceIds') || Object.keys(DevSpareID).length
                            ? getHistoryData()
                            : createEmptyPreviewResponse(),
                        fallback: createEmptyPreviewResponse
                    },
                    options.historyParam && {
                        key: 'historyParam',
                        run: () => hasGroupValues('historyParameterIds')
                            ? getHistoryParamData()
                            : createEmptyPreviewResponse(),
                        fallback: createEmptyPreviewResponse
                    },
                    options.param && {
                        key: 'param',
                        run: () => hasGroupValues('customParameterIds') ? getParamData() : createEmptyPreviewResponse(),
                        fallback: createEmptyPreviewResponse
                    },
                    options.alarm && {
                        key: 'alarm',
                        run: getAlarmData,
                        fallback: createEmptyPreviewResponse
                    }
                ]);

                if (isDisposed) return batchResult;
                applyPreviewBatch(batchResult);
                const refreshCategories = Object.keys(options || {}).filter(key => options[key]);
                if (options.snmp) refreshCategories.push('realtime');
                setNewView(refreshCategories);
                return batchResult;
            });

            // Comment translated to English.
            const syncSlaveIdConfig = async () => {
                let res = await httpsend.getData('GetLogoKey', {})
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

            syncSlaveIdConfig();

            // Comment translated to English.
            const setNewView = (refreshCategories) => {
                const sources = selectPreviewSources(preparedPreviewModel, refreshCategories);
                const sourceClones = sources.reduce((items, shape) => (
                    items.concat(splitPreviewShapeByDataSource(shape))
                ), []);
                const groupedSources = groupPreviewSourcesByDataSource(sourceClones);
                const sourceCandidates = Object.keys(groupedSources).reduce((items, sourceHost) => {
                    const sourceProtocol = selectDataSourceResponse(procotol, sourceHost);
                    const sourceCandidates = PreviewDeal.PreviewDeal(
                        groupedSources[sourceHost],
                        sourceProtocol,
                        selectDataSourceResponse(allDevcom, sourceHost),
                        selectDataSourceResponse(historyData, sourceHost),
                        selectDataSourceResponse(paramData, sourceHost),
                        selectDataSourceResponse(allsnmplist, sourceHost),
                        selectDataSourceResponse(historyparamData, sourceHost),
                        selectDataSourceResponse(alarmData, sourceHost),
                        getNormalizedProtocol(sourceProtocol)
                    ) || [];
                    return items.concat(sourceCandidates);
                }, []);
                const candidates = mergePreviewShapesByDataSource(sourceCandidates);
                const result = reconcilePreviewElements(preparedPreviewModel, imagesRef.current, candidates);
                imagesRef.current = result.elements;
                setImagesdata(result.elements);
                schedulePreviewChartRender(getPreviewChartRenderIds(
                    preparedPreviewModel,
                    refreshCategories,
                    result.changedChartIds
                ));
            };

            let refreshTimersStarted = false;
            const triggerRealtimeRefresh = () => {
                void loadPreviewData(previewRefreshChannels.realtime, {
                    protocol: !procotol || failedProtocolSourceHosts.size > 0,
                    realtime: true,
                    param: true,
                    alarm: alarmCatchRef.current === '1'
                });
            };
            wakeUpRefreshRef.current = () => {
                if (isDisposed || carouselOverlayRef.current) return;
                triggerRealtimeRefresh();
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
                        void loadPreviewData(previewRefreshChannels.background, { history: true });
                    }, 600000);
                }

                if (hasGroupValues('historyParameterIds')) {
                    registerInterval(() => {
                        if (!displayActiveRef.current || carouselOverlayRef.current || (typeof document !== 'undefined' && document.hidden)) {
                            return;
                        }
                        const todayDate = getDateTime(new Date());
                        if (pageparamHistoryDate !== todayDate) {
                            pageparamHistoryDate = todayDate;
                            localStorage.setItem('pageparamHistoryDate', todayDate);
                            void loadPreviewData(previewRefreshChannels.background, { historyParam: true });
                        }
                    }, 3600000);
                }
            };

            const getPageInfo = async () => {
                if (currentTitle && isExternalPageTarget(currentTitle)) {
                    const externalUrl = resolveExternalPageUrl(currentTitle);
                    if (externalUrl) {
                        window.location.replace(externalUrl);
                        return;
                    }
                }
                if (currentTitle) {
                    previewDataRef.current = await gettxtdata(currentTitle);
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
                if (previewjson) {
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
                    setImagesdata(initialPreviewState.elements);
                    schedulePreviewChartRender(initialPreviewState.chartIds);
                    if (isAssetOnlyPreview(effectiveChildren)) return;
                    startPreviewRefreshTimers();
                    void loadPreviewData(previewRefreshChannels.realtime, {
                        initial: true,
                        protocol: true,
                        realtime: true,
                        param: true,
                        alarm: alarmCatchRef.current === '1'
                    });
                    void loadPreviewData(previewRefreshChannels.background, {
                        snmp: true,
                        history: true,
                        historyParam: true
                    });
                } else {
                    setLoadError(currentTitle + t('auto.k0339'));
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
                if (previewChartTimer !== null) {
                    clearTimeout(previewChartTimer);
                    timeoutTimers.delete(previewChartTimer);
                    previewChartTimer = null;
                }
                pendingPreviewChartIds = [];
                clearAllTimers();
                disposeChartsInContainer(containerRef.current);
            };
            window.addEventListener('resize', onWindowResize);
            window.addEventListener('pagehide', onPageHide);
            if (typeof document !== 'undefined') {
                document.addEventListener('fullscreenchange', onWindowResize);
            }

        return () => {
            isDisposed = true;
            window.removeEventListener('resize', onWindowResize);
            window.removeEventListener('pagehide', onPageHide);
            if (typeof document !== 'undefined') {
                document.removeEventListener('fullscreenchange', onWindowResize);
            }
            if (previewChartTimer !== null) {
                clearTimeout(previewChartTimer);
                timeoutTimers.delete(previewChartTimer);
            }
            pendingPreviewChartIds = [];
            clearAllTimers();
            disposeChartsInContainer(containerRef.current);
        };
    }, [currentTitle]);

    return (
        <>
            {loadError && <div className="previewLoadError">{loadError}</div>}
            <div
                className="canvasBody"
                ref={containerRef}
                style={{ width: stageDimensions.width + 'px', height: stageDimensions.height + 'px' }}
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
                        {(backgroundImage && typeof backgroundImage === 'string') && (
                            <SvgBackground
                                backgroundUrl={backgroundImage}
                                width={safeStageWidth}
                                height={safeStageHeight}
                            />
                        )}
                        {imagesstatic.map((shape) => (
                            <PreviewElement
                                id={shape.id}
                                key={`${currentTitle}:${shape.id}`}
                                layerIndex={shape.__layerIndex}
                                aboveHtmlOverlay={Boolean(shape.__aboveHtmlOverlay)}
                                shapeProps={shape}
                                wheight={stageDimensions.height}
                                wwidth={stageDimensions.width}
                                wscale={stageDimensions.scalex}
                                wscaley={stageDimensions.scaley}
                                onhandleResize={(type) => {
                                    if (type === 'full') {
                                        handleResize(stageWidthRef.current, stageHeightRef.current);
                                    }
                                }}
                                onSwitchPage={handleSwitchPage}
                                onOpenPageModal={handleOpenPageModal}
                                onOpenCarousel={handleOpenCarousel}
                                onNavigateBack={handleNavigateBack}
                                isSwiper={isSwiper}
                                useSlaveId={useSlaveId}
                            />
                        ))}
                        {imagesdata.map((shape) => (
                            <PreviewElement
                                id={shape.id}
                                key={`${currentTitle}:${shape.id}`}
                                layerIndex={shape.__layerIndex}
                                aboveHtmlOverlay={Boolean(shape.__aboveHtmlOverlay)}
                                shapeProps={shape}
                                wheight={stageDimensions.height}
                                wwidth={stageDimensions.width}
                                wscale={stageDimensions.scalex}
                                wscaley={stageDimensions.scaley}
                                onhandleResize={() => {}}
                                onSwitchPage={handleSwitchPage}
                                onOpenPageModal={handleOpenPageModal}
                                onOpenCarousel={handleOpenCarousel}
                                onNavigateBack={handleNavigateBack}
                                isSwiper={isSwiper}
                                useSlaveId={useSlaveId}
                            />
                        ))}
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
