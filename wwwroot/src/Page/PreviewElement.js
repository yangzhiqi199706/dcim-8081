import { isArming, armingUrl } from './armingControl';
import WetHtml2 from './WetHtml2';
import { chartNotice, inlineConnectionNotice, sensorFaceStyle, waterBallTitle } from './sensorPresentation';
import { actionSurface, overlayProps } from './previewActions';
import TextBox from './TextBox';
import RegulatorControl from './RegulatorControl';
import CabinetAssetsControl from './CabinetAssetsControl';
import RoomView from './BlenderRoom/View';
import MicroModule3DViewport from './MicroModule3D/Viewport';
import DoorAttendanceControl from './DoorAttendanceControl';
import DoorStatusCardControl from './DoorStatusCardControl';
import DoorRemoteControlWidget from './DoorRemoteControlWidget';
import DoorStatsChartControl from './DoorStatsChartControl';
import BubbleWidget from './BubbleWidget';
import { ConnectionNotice } from './ConnectionNotice';
import ThermalMap from './thermal/ThermalMap';
import PageCarouselControl from './PageCarouselControl';
import {
    CAROUSEL_FULLSCREEN_MESSAGE_TYPE,
    buildCarouselConfigFromLegacyPlay,
} from './pageCarousel';
import AssetCapacityChart from './AssetCapacityChart';
import AssetCapacityOverview from './AssetCapacityOverview';
import AssetKpiStrip from './AssetKpiStrip';
import { LeakRopeView } from './LeakRopeView';
import IndustrialWidgetView, { EnhancedRectView, FormattedDataTextView, StatusBadgeView } from './IndustrialWidgetRenderer';
import { INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES, hasEnhancedRectStyle, isIndustrialWidgetClass } from './industrialWidgets';
import { buildPromotedRectStyle, computeElementHtmlZIndex } from './layerOrder';
import { hasCustomUnitStyle } from './dataEnhancements';
import { isTextBoxShape } from './textBoxModel';
import DataDetailsDialog from './DataDetailsDialog';
import DataTextInfoCardDialog from './DataTextInfoCardDialog';
import AlarmListView from './AlarmListView';
import AnalysisWidget from './operations/AnalysisWidget';
import FaultTimeline from './operations/FaultTimeline';
import CommandPasswordDialog from './CommandPasswordDialog';
import { hasCommandPassword } from './commandPassword';
import { getDataTextHistoryTarget } from './dataTextInfoCard';
import { normalizeDetailConfig } from './dataDetails';
import { readGlobalDataSource } from '../Assets/globalDataSource';
import React, { useRef, useState, Fragment, useEffect } from 'react';
import { t } from '../i18n';
// import { Group, Image, Rect } from "react-konva";
import { Group, Rect } from "react-konva";
import { Html } from "react-konva-utils";
import httpsend from '../Assets/httpsend';
import Close from '@mui/icons-material/Close';
import { message, Button } from 'antd';
import PreviewImage from "./PreviewImage";
import PreviewGif from "./PreviewGif.js";
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import { arePreviewElementPropsEqual } from './previewElementMemo';
import {
    PAGE_MODAL_CLOSE_MESSAGE,
    PAGE_MODAL_NAVIGATE_MESSAGE,
    PAGE_SWITCH_MODE_MODAL,
    PAGE_SWITCH_MODE_NEW_TAB,
    isBackPageEvent,
    isEmbeddedModalSearch,
    isExternalPageTarget,
    normalizeWeblinkEvent,
    resolveWeblinkTarget,
} from './pageNavigation';

const PreviewElement = ({ shapeProps, prepared, traceMarker, selectPower, id, layerIndex = 0, aboveHtmlOverlay = false, wheight, wwidth, wscale, wscaley, onhandleResize, onSwitchPage, onOpenPageModal, onOpenCarousel, onNavigateBack, currentPageTitle = '', isSwiper, useSlaveId }) => {
    const effectiveScaleY = Number(wscaley) > 0 ? wscaley : wscale;
    // console.log(shapeProps);
    const clickEvnt = isArming(shapeProps) ? [{ link: armingUrl(shapeProps.id) }] :
        shapeProps.clickEvnt || (shapeProps.moduleJson && shapeProps.moduleJson.clickEvnt) || [];
    const clickEventFirst = clickEvnt.length > 0 ? clickEvnt[0] : null;
    const isFirefox = typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent || '');
    const htmlZIndex = computeElementHtmlZIndex(layerIndex, 0);
    const htmlNoPointerProps = { style: { pointerEvents: 'none', zIndex: htmlZIndex } };
    const hasInteractiveClick = clickEvnt.length > 0;
    const getChildPromotedProps = (childIndex = 0) => ({
        style: {
            pointerEvents: hasInteractiveClick ? 'auto' : 'none',
            cursor: hasInteractiveClick ? 'pointer' : undefined,
            zIndex: computeElementHtmlZIndex(layerIndex, childIndex),
        },
    });
    const htmlPromotedProps = getChildPromotedProps(0);
    const groupRef = useRef();
    const [divTab, setdivTab] = useState(0);
    const [wetHovered, setWetHovered] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [passwordChallenge, setPasswordChallenge] = useState(null);
    const commandFlowRef = useRef(null);
    const commandSignature = JSON.stringify([id, clickEvnt, shapeProps.commandPassword, shapeProps.tipsVal]);
    useEffect(() => {
        commandFlowRef.current = null;
        setPasswordChallenge(null);
        setIsModalOpen(false);
        return () => { commandFlowRef.current = null; };
    }, [commandSignature]);
    const [isDataDetailsOpen, setIsDataDetailsOpen] = useState(false);
    const [activeDetailConfig, setActiveDetailConfig] = useState(null);
    const [infoCardTarget, setInfoCardTarget] = useState(null);
    // const [imgurl, setimgurl] = useState((shapeProps.moduleJson.children.length > 0 && shapeProps.moduleJson.children[0].className === 'Image') ? shapeProps.moduleJson.children[0].attrs.image : (shapeProps.src.indexOf('http') > -1 ? '../Images/' + shapeProps.src.split('/Images/')[0] : shapeProps.src));
    const [imgurl, setimgurl] = useState('Images/icon/full.png');// Comment translated to English.
    // Comment translated to English.
    const curTimeNodeRef = useRef(null);
    const curTimeTextRef = useRef('');
    const [curTimeInitText, setCurTimeInitText] = useState('');
    // Comment translated to English.
    const [backBtn, setbackBtn] = useState(false);
    const [dealweblink, setdealweblink] = useState();// Comment translated to English.
    const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);// Comment translated to English.
    const [dealVideo, setdealVideo] = useState();// Comment translated to English.

    const pad2 = (value) => {
        const num = Number(value);
        return num < 10 ? ('0' + num) : String(num);
    };

    const sanitizeCanvasText = (value) => {
        const raw = value == null ? '' : String(value);
        return raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
    };

    const getCurTimeTextByType = (type) => {
        let date = new Date();
        let y = date.getFullYear();
        let m = pad2(date.getMonth() + 1);
        let d = pad2(date.getDate());
        let hh = pad2(date.getHours());
        let mm = pad2(date.getMinutes());
        let ss = pad2(date.getSeconds());
        let dateSlash = y + '/' + m + '/' + d;
        let dateDash = y + '-' + m + '-' + d;
        let time = hh + ':' + mm + ':' + ss;
        switch (String(type)) {
            case '1': return sanitizeCanvasText(dateSlash + ' ' + time); // y/m/d h:m:s
            case '2': return sanitizeCanvasText(dateDash + ' ' + time); // y-m-d h:m:s
            case '3': return sanitizeCanvasText(dateSlash); // y/m/d
            case '4': return sanitizeCanvasText(dateDash); // y-m-d
            case '5': return sanitizeCanvasText(time); // h:m:s
            default: return sanitizeCanvasText(dateSlash + ' ' + time);
        }
    };

    const normalizeTextAttrs = (attrs) => {
        if (!attrs || !Object.prototype.hasOwnProperty.call(attrs, 'text')) {
            return attrs;
        }
        return {
            ...attrs,
            text: attrs.text == null ? '' : String(attrs.text),
        };
    };

    const toPositiveNumber = (value, fallback) => {
        const num = Number(value);
        if (!Number.isFinite(num) || num <= 0) {
            return fallback;
        }
        return num;
    };

    const toNonNegativeNumber = (value, fallback) => {
        const num = Number(value);
        if (!Number.isFinite(num) || num < 0) {
            return fallback;
        }
        return num;
    };

    const sanitizeKonvaAttrs = (nodeType, attrs) => {
        if (!attrs) {
            return attrs;
        }
        if (nodeType !== 'Text') {
            return attrs;
        }
        const next = {
            ...attrs,
            text: attrs.text == null ? '' : String(attrs.text),
            fontSize: toPositiveNumber(attrs.fontSize, 18),
            lineHeight: toPositiveNumber(attrs.lineHeight, 1),
            padding: toNonNegativeNumber(attrs.padding, 0),
            letterSpacing: Number.isFinite(Number(attrs.letterSpacing)) ? Number(attrs.letterSpacing) : 0,
        };
        next.fontFamily = (typeof attrs.fontFamily === 'string' && attrs.fontFamily.trim()) ? attrs.fontFamily : 'Arial';
        next.fontStyle = (typeof attrs.fontStyle === 'string' && attrs.fontStyle.trim()) ? attrs.fontStyle : 'normal';
        next.fontVariant = (typeof attrs.fontVariant === 'string' && attrs.fontVariant.trim()) ? attrs.fontVariant : 'normal';
        if (attrs.width !== undefined) {
            next.width = toPositiveNumber(attrs.width, 1);
        }
        if (attrs.height !== undefined) {
            next.height = toPositiveNumber(attrs.height, 1);
        }
        if (attrs.wrap !== undefined && attrs.wrap !== 'word' && attrs.wrap !== 'char' && attrs.wrap !== 'none') {
            next.wrap = 'word';
        }
        return next;
    };

    const getFirstModuleChild = (moduleJson) => {
        if (!moduleJson || !Array.isArray(moduleJson.children) || moduleJson.children.length === 0) return null;
        return moduleJson.children[0];
    };

    const renderFirefoxTextFallback = (attrs, key, overrideText, childIndex = 0) => {
        const textValue = sanitizeCanvasText(overrideText == null ? attrs.text : overrideText);
        const fontSize = toPositiveNumber(attrs.fontSize, 18);
        const lineHeight = toPositiveNumber(attrs.lineHeight, 1);
        const padding = toNonNegativeNumber(attrs.padding, 0);
        const left = Number.isFinite(Number(attrs.x)) ? Number(attrs.x) : 0;
        const top = Number.isFinite(Number(attrs.y)) ? Number(attrs.y) : 0;
        const width = attrs.width !== undefined ? toPositiveNumber(attrs.width, 1) : undefined;
        const height = attrs.height !== undefined ? toPositiveNumber(attrs.height, 1) : undefined;
        const wrap = attrs.wrap || 'word';
        const align = attrs.align || 'left';
        const verticalAlign = attrs.verticalAlign || 'top';
        const textColor = attrs.fill || '#000';
        const fontStyleStr = String(attrs.fontStyle || 'normal');
        const fontWeight = /bold/i.test(fontStyleStr) ? 'bold' : 'normal';
        const fontStyle = /italic/i.test(fontStyleStr) ? 'italic' : 'normal';

        const textStyle = {
            fontFamily: attrs.fontFamily || 'Arial',
            fontSize: fontSize + 'px',
            fontWeight,
            fontStyle,
            lineHeight: lineHeight,
            letterSpacing: attrs.letterSpacing ? `${attrs.letterSpacing}px` : undefined,
            textDecoration: attrs.textDecoration || undefined,
            textAlign: align === 'justify' ? 'justify' : align,
            color: textColor,
            whiteSpace: wrap === 'none' ? 'pre' : 'pre-wrap',
            wordBreak: wrap === 'char' ? 'break-all' : 'break-word',
            overflow: 'hidden',
            padding: padding + 'px',
            boxSizing: 'border-box',
            width: width ? (width + 'px') : 'auto',
            height: height ? (height + 'px') : 'auto',
            display: height ? 'flex' : 'block',
            flexDirection: 'column',
            justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[verticalAlign] || 'flex-start',
            opacity: attrs.opacity !== undefined ? attrs.opacity : 1,
        };

        return <Html
            key={key}
            transform
            groupProps={{
                x: left,
                y: top,
                rotation: Number.isFinite(Number(attrs.rotation)) ? Number(attrs.rotation) : 0,
                scaleX: Number.isFinite(Number(attrs.scaleX)) ? Number(attrs.scaleX) : 1,
                scaleY: Number.isFinite(Number(attrs.scaleY)) ? Number(attrs.scaleY) : 1,
                skewX: Number.isFinite(Number(attrs.skewX)) ? Number(attrs.skewX) : 0,
                skewY: Number.isFinite(Number(attrs.skewY)) ? Number(attrs.skewY) : 0,
            }}
            divProps={getChildPromotedProps(childIndex)}
        >
            <div style={textStyle} onClick={hasInteractiveClick ? () => dealClick() : undefined}><span>{textValue}</span></div>
        </Html>;
    };

    const renderPromotedVectorFallback = (className, attrs, key, childIndex = 0) => {
        const left = Number.isFinite(Number(attrs.x)) ? Number(attrs.x) : 0;
        const top = Number.isFinite(Number(attrs.y)) ? Number(attrs.y) : 0;
        const opacity = attrs.opacity !== undefined ? attrs.opacity : 1;
        const strokeWidth = toNonNegativeNumber(attrs.strokeWidth, 1);
        const divProps = getChildPromotedProps(childIndex);

        if (className === 'Circle') {
            const radius = toPositiveNumber(attrs.radius, 8);
            const pad = strokeWidth + 1;
            const size = radius * 2 + pad * 2;
            return <Fragment key={key}>
                <Html transform groupProps={{ x: left - radius - pad, y: top - radius - pad, rotation: Number(attrs.rotation) || 0 }} divProps={divProps}>
                    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: 'block', overflow: 'visible', opacity }} onClick={hasInteractiveClick ? () => dealClick() : undefined}>
                        <circle cx={radius + pad} cy={radius + pad} r={radius} fill={attrs.fill || 'none'} stroke={attrs.stroke || 'none'} strokeWidth={strokeWidth} />
                    </svg>
                </Html>
                <Rect width={size} height={size} x={left - radius - pad} y={top - radius - pad} opacity={0} />
            </Fragment>;
        }

        if (className === 'Ellipse') {
            const rx = toPositiveNumber(attrs.radiusX, 16);
            const ry = toPositiveNumber(attrs.radiusY, 10);
            const pad = strokeWidth + 1;
            const w = rx * 2 + pad * 2;
            const h = ry * 2 + pad * 2;
            return <Fragment key={key}>
                <Html transform groupProps={{ x: left - rx - pad, y: top - ry - pad, rotation: Number(attrs.rotation) || 0 }} divProps={divProps}>
                    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block', overflow: 'visible', opacity }} onClick={hasInteractiveClick ? () => dealClick() : undefined}>
                        <ellipse cx={rx + pad} cy={ry + pad} rx={rx} ry={ry} fill={attrs.fill || 'none'} stroke={attrs.stroke || 'none'} strokeWidth={strokeWidth} />
                    </svg>
                </Html>
                <Rect width={w} height={h} x={left - rx - pad} y={top - ry - pad} opacity={0} />
            </Fragment>;
        }

        if ((className === 'Line' || className === 'Arrow') && Array.isArray(attrs.points) && attrs.points.length >= 4) {
            const pts = attrs.points.map((v) => Number(v) || 0);
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            const pairs = [];
            for (let idx = 0; idx + 1 < pts.length; idx += 2) {
                minX = Math.min(minX, pts[idx]);
                maxX = Math.max(maxX, pts[idx]);
                minY = Math.min(minY, pts[idx + 1]);
                maxY = Math.max(maxY, pts[idx + 1]);
                pairs.push([pts[idx], pts[idx + 1]]);
            }
            const pad = Math.max(4, strokeWidth * 2);
            const w = Math.max(2, maxX - minX + pad * 2);
            const h = Math.max(2, maxY - minY + pad * 2);
            const poly = pairs.map(([px, py]) => `${px - minX + pad},${py - minY + pad}`).join(' ');
            const dash = Array.isArray(attrs.dash) && attrs.dash.length ? attrs.dash.join(' ') : undefined;
            return <Fragment key={key}>
                <Html transform groupProps={{ x: left + minX - pad, y: top + minY - pad, rotation: Number(attrs.rotation) || 0 }} divProps={divProps}>
                    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block', overflow: 'visible', opacity }} onClick={hasInteractiveClick ? () => dealClick() : undefined}>
                        {attrs.closed
                            ? <polygon points={poly} fill={attrs.fill || 'none'} stroke={attrs.stroke || 'none'} strokeWidth={strokeWidth} strokeDasharray={dash} />
                            : <polyline points={poly} fill="none" stroke={attrs.stroke || '#47DCFF'} strokeWidth={strokeWidth} strokeDasharray={dash} strokeLinecap={attrs.lineCap || 'round'} strokeLinejoin={attrs.lineJoin || 'round'} />}
                    </svg>
                </Html>
                <Rect width={w} height={h} x={left + minX - pad} y={top + minY - pad} opacity={0} />
            </Fragment>;
        }
        return null;
    };

    useEffect(() => {
        let newshapeProps = JSON.parse(JSON.stringify(shapeProps));
        const firstChild = getFirstModuleChild(newshapeProps && newshapeProps.moduleJson);
        if (!firstChild || !firstChild.attrs) return;
        if (firstChild.attrs.alarmSwitch === '2') {
            setdivTab(2)
        }
        if (firstChild.attrs.stateSwitch === '2') {
            setdivTab(1)
        }
        if (firstChild.attrs.dataSwitch === '2') {
            setdivTab(0)
        }
    }, [])

    useEffect(() => {
        const children = (shapeProps && shapeProps.moduleJson && shapeProps.moduleJson.children) ? shapeProps.moduleJson.children : [];
        const curTimeNode = children.find((item) => item && item.attrs && item.attrs.name === 'curTime');
        if (!curTimeNode) {
            curTimeTextRef.current = '';
            setCurTimeInitText('');
            return undefined;
        }

        const tick = () => {
            const nextText = getCurTimeTextByType(curTimeNode.attrs.type);
            curTimeTextRef.current = nextText;
            if (isFirefox || aboveHtmlOverlay) {
                setCurTimeInitText((prev) => (prev === nextText ? prev : nextText));
                return;
            }
            if (curTimeNodeRef.current) {
                try {
                    curTimeNodeRef.current.text(nextText);
                    const layer = curTimeNodeRef.current.getLayer();
                    if (layer) {
                        layer.batchDraw();
                    }
                } catch (e) {
                    console.error('curTime update failed', e);
                }
            }
        };
        tick();

        const timerId = setInterval(() => {
            if (isFrameActive()) {
                tick();
            }
        }, 1000);
        const unsubscribeActivity = subscribeFrameActivity((active) => {
            if (active) {
                tick();
            }
        });
        return () => {
            clearInterval(timerId);
            unsubscribeActivity();
        };
    }, [shapeProps, isFirefox, aboveHtmlOverlay]);

    const isGifPath = (src) => typeof src === 'string' && src.toLowerCase().includes('.gif');
    const sanitizeNavigationUrl = (rawUrl) => {
        const text = String(rawUrl || '').trim();
        if (!text) return '';
        if (/^(?:javascript|vbscript|data):/i.test(text)) return '';
        return text;
    };
    const modalHtmlDivProps = { style: { zIndex: 50000 } };

    useEffect(() => {
        if (!clickEventFirst || !clickEventFirst.full || typeof document === 'undefined') return undefined;
        const onFsChange = () => {
            setimgurl(document.fullscreenElement ? 'Images/icon/exitfull.png' : 'Images/icon/full.png');
        };
        document.addEventListener('fullscreenchange', onFsChange);
        return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, [clickEventFirst]);

    const dealClick = async () => {
        // Comment translated to English.
        // Comment translated to English.
        // Comment translated to English.
        // Comment translated to English.
        if (!clickEventFirst) return;
        if (clickEventFirst.dataDetails) {
            const globalSource = readGlobalDataSource();
            setActiveDetailConfig(normalizeDetailConfig(clickEventFirst.dataDetails, globalSource.enabled ? globalSource.host : ''));
            setIsDataDetailsOpen(true);
            return;
        }
        if (isBackPageEvent(clickEventFirst)) {
            if (typeof onNavigateBack === 'function') {
                onNavigateBack();
            } else if (isEmbeddedModalSearch(window.location.search) && window.parent && window.parent !== window) {
                window.parent.postMessage({ type: PAGE_MODAL_CLOSE_MESSAGE }, window.location.origin);
            } else if (window.history.length > 1) {
                window.history.back();
            }
            return;
        }
        if (clickEventFirst['weblink']) {
            const weblinkConfig = normalizeWeblinkEvent(clickEventFirst);
            const newTabWindow = weblinkConfig.openMode === PAGE_SWITCH_MODE_NEW_TAB
                ? window.open('about:blank')
                : null;
            let pageDetail = null;
            try {
                if (isExternalPageTarget(weblinkConfig.weblink)) {
                    pageDetail = { PageTxt: weblinkConfig.weblink, PageName: weblinkConfig.weblink, PageType: '3' };
                } else {
                    const conres = await httpsend.getData('GetDmpageDetailKey', { id: weblinkConfig.weblink });
                    pageDetail = conres && conres.data ? conres.data : null;
                }
            } catch (error) {
                if (newTabWindow && !newTabWindow.closed) {
                    newTabWindow.close();
                }
                message.error(t('auto.k0203'));
                return;
            }
            const resolvedTarget = resolveWeblinkTarget(httpsend.mainURL(), pageDetail, {
                embeddedModal: weblinkConfig.openMode === PAGE_SWITCH_MODE_MODAL,
            });
            if (!resolvedTarget.pageTxt || !resolvedTarget.url) {
                if (newTabWindow && !newTabWindow.closed) {
                    newTabWindow.close();
                }
                message.error(t('auto.k0203'));
                return;
            }
            const { isExternal, url: resolvedUrl, pageTxt, pageName, pageType } = resolvedTarget;
            if (weblinkConfig.openMode === PAGE_SWITCH_MODE_NEW_TAB) {
                if (newTabWindow && !newTabWindow.closed) {
                    newTabWindow.location.href = resolvedUrl;
                } else {
                    window.open(resolvedUrl, '_blank', 'noopener,noreferrer');
                }
                return;
            }
            if (weblinkConfig.openMode === PAGE_SWITCH_MODE_MODAL) {
                if (isEmbeddedModalSearch(window.location.search) && window.parent && window.parent !== window) {
                    window.parent.postMessage({
                        type: PAGE_MODAL_NAVIGATE_MESSAGE,
                        url: resolvedUrl,
                        title: pageName,
                        width: weblinkConfig.modalWidth,
                        height: weblinkConfig.modalHeight,
                    }, window.location.origin);
                    return;
                }
                if (typeof onOpenPageModal === 'function') {
                    onOpenPageModal({
                        url: resolvedUrl,
                        title: pageName,
                        width: weblinkConfig.modalWidth,
                        height: weblinkConfig.modalHeight,
                    });
                    return;
                }
                setbackBtn(true);
                setdealweblink(resolvedUrl);
                return;
            }
            if (isExternal) {
                window.location.href = resolvedUrl;
                return;
            }
            if (typeof onSwitchPage === 'function') {
                onSwitchPage({
                    pageId: weblinkConfig.weblink,
                    pageTitle: pageTxt,
                    pageName,
                    pageType,
                });
                return;
            }
            window.location.href = resolvedUrl;
            return;
        }
        if (clickEventFirst['pagekey']) {
            if (isSwiper) return;
            const legacyCarousel = buildCarouselConfigFromLegacyPlay(shapeProps, clickEvnt);
            if (!legacyCarousel.pages.length) {
                message.warning(t('pageCarousel.emptyHint'));
                return;
            }
            if (typeof onOpenCarousel === 'function') {
                onOpenCarousel(legacyCarousel);
                return;
            }
            setbackBtn(true);
            const firstChild = getFirstModuleChild(shapeProps && shapeProps.moduleJson);
            const firstAttrs = firstChild && firstChild.attrs ? firstChild.attrs : {};
            const ani = firstAttrs.ani || '';
            const anitime = firstAttrs.anitime || '';
            const anispeed = firstAttrs.anispeed || '';
            const textIds = legacyCarousel.pages.map((item) => item.id);
            const baseViewUrl = String(httpsend.viewURL() || '').replace(/\/+$/, '');
            setdealweblink(baseViewUrl + '/donghuan-dcim-swiper.html?ids=' + textIds.join(',') + '&ani=' + ani + '&anitime=' + anitime + '&anispeed=' + anispeed);
            return;
        }
        if (clickEventFirst['link']) {
            if (sanitizeNavigationUrl(clickEventFirst['link'])) {
                setbackBtn(true);
            }
        } else if (clickEventFirst['newlink']) {
            const safeNewLink = sanitizeNavigationUrl(clickEventFirst['newlink']);
            if (!safeNewLink) return;
            const w = window.open('about:blank');
            if (w) {
                w.location.href = safeNewLink;
            }
            // Comment translated to English.
        } else if (clickEventFirst['full']) {
            if (isSwiper && typeof window !== 'undefined' && window.parent && window.parent !== window) {
                try {
                    window.parent.postMessage({ type: CAROUSEL_FULLSCREEN_MESSAGE_TYPE }, '*');
                } catch (error) {
                    // Ignore cross-origin postMessage errors.
                }
                return;
            }
            if (!document.fullscreenElement) {
                // Comment translated to English.
                document.documentElement.requestFullscreen().then(() => {
                    onhandleResize('full');
                    setimgurl('Images/icon/exitfull.png');
                }).catch(() => {});
            } else {
                // Comment translated to English.
                if (document.exitFullscreen) {
                    document.exitFullscreen().then(() => {
                        onhandleResize('full');
                        setimgurl('Images/icon/full.png');
                    }).catch(() => {});
                }
            }
        } else if (clickEventFirst['videoChannel']) {
            let videoIds = [];
            clickEvnt.forEach((item, index) => {
                videoIds.push(item['videoChannel']);
            })
            showVideoModal(httpsend.viewURL() + 'donghuan-dcim-video.html?ids=' + videoIds.join(','));
            // setdealweblink(httpsend.viewURL() + 'donghuan-dcim-video.html?ids=' + videoIds.join(','));
        } else {
            // Comment translated to English.
            if (commandFlowRef.current) return;
            const flow = { signature: commandSignature, stage: 'requested' };
            commandFlowRef.current = flow;
            if (hasCommandPassword(shapeProps.commandPassword)) {
                flow.stage = 'password';
                setPasswordChallenge(flow);
            } else continueCommand(flow);
        }
    }

    const cancelCommand = () => {
        commandFlowRef.current = null;
        setPasswordChallenge(null);
        setIsModalOpen(false);
    };

    const continueCommand = flow => {
        if (commandFlowRef.current !== flow || flow.signature !== commandSignature) return;
        setPasswordChallenge(null);
        if (shapeProps.tipsVal === '2') executeCommand(flow);
        else { flow.stage = 'confirmation'; setIsModalOpen(true); }
    };

    const executeCommand = async flow => {
        if (!flow || commandFlowRef.current !== flow || flow.signature !== commandSignature || flow.stage === 'sending') return;
        flow.stage = 'sending';
        setIsModalOpen(false);
        try { await dealCommandSend(flow); }
        catch (error) { message.error(t('http.requestFailed')); }
        finally { if (commandFlowRef.current === flow) commandFlowRef.current = null; }
    };

    const dealCommandSend = async flow => {
        if (clickEvnt.length > 0) {
            for (let i = 0; i < clickEvnt.length; i++) {
                if (commandFlowRef.current !== flow) return;
                // clickEvnt.forEach(async (element, n) => {
                let element = clickEvnt[i];
                // Keep the platform session on the two lookups, never on the forwarded command.
                const token = localStorage.getItem('token') || localStorage.getItem('wl') || '';
                let onlycode = await httpsend.getData('GetDeviceDetailKey', {
                    id: element.devkey,
                    token
                });
                if (commandFlowRef.current !== flow || !onlycode || onlycode.code !== 100) return;
                let paramCommand = {
                    DevID: element.devkey,
                    Command: element.command,
                    RecvData: '',
                    SendState: '0'
                }
                if (useSlaveId && onlycode.data && onlycode.data.SlaveID) {
                    paramCommand.RecvData = t('auto.k0204')
                    paramCommand.SendState = '1'
                    let serverip = await httpsend.getData('GetServerListKey', {
                        ComboBox: 'all',
                        token
                    });
                    if (commandFlowRef.current !== flow || !serverip || serverip.code !== 100) return;
                    if (Array.isArray(serverip.data)) {
                        let serveripindex = serverip.data.findIndex(v => v && v.ServerCode === onlycode.data.ServerCode);
                        if (serveripindex === -1 || !serverip.data[serveripindex].ServerIP) {
                            throw new Error('ServerIP not found for ServerCode');
                        }
                        let sendip = serverip.data[serveripindex]['ServerIP'];
                        const data = {
                            'DevID': onlycode.data.SlaveID,
                            'Command': element.command
                        };
                        await httpsend.getDataFrom(sendip, 'CreateDeviceCommandSendKey', data, { timeout: 15000 });
                        // Remote command already executed; audit-log failure must not trigger duplicate resend.
                        try {
                            await httpsend.getData('CreateDeviceCommandSendKey', paramCommand);
                        } catch (recordErr) {
                            console.warn('Slave command sent, but local audit record failed:', recordErr);
                        }
                    } else {
                        throw new Error('Server list unavailable');
                    }
                } else {
                    await httpsend.getData('CreateDeviceCommandSendKey', paramCommand);
                }
                if (i + 1 === clickEvnt.length) {
                    console.log(t('auto.k0205'))
                    message.success(t('auto.k0205'));
                }
                // });
            }
        } else {
            console.error('Error:', t('auto.k0447'));
        }
    }
    // Comment translated to English.
    const getcalculateDays = () => {
        let date = new Date();
        let newdate = date.toLocaleString('chinese', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) // Comment translated to English.
        let endTime = newdate.split(' ')[0];
        let startTime = localStorage.getItem('SystemStartTime') ? localStorage.getItem('SystemStartTime').split(' ')[0] : endTime;// Comment translated to English.
        let days = calculateDays(startTime, endTime);
        // console.log(days);
        let daysTxt = days.toString();// Comment translated to English.
        // console.log(daysTxt)
        if (daysTxt.length === 1) {
            daysTxt = '00000' + daysTxt;
        } else if (daysTxt.length === 2) {
            daysTxt = '0000' + daysTxt;
        } else if (daysTxt.length === 3) {
            daysTxt = '000' + daysTxt
        } else if (daysTxt.length === 4) {
            daysTxt = '00' + daysTxt
        } else if (daysTxt.length === 5) {
            daysTxt = '0' + daysTxt
        };
        // console.log(daysTxt)
        return daysTxt;
    }

    // Comment translated to English.
    const calculateDays = (start, end) => {
        let oneDay = 24 * 60 * 60 * 1000; // Comment translated to English.
        let startDate = new Date(start);
        let endDate = new Date(end);
        let diff = endDate - startDate; // Comment translated to English.
        return Math.round(diff / oneDay); // Comment translated to English.
    };

    // Comment translated to English.
    const showVideoModal = (url) => {
        setdealVideo(url);
        setIsVideoModalOpen(true);
    };
    // Comment translated to English.
    const handleVideoCancel = () => {
        setIsVideoModalOpen(false);
        setdealVideo('');
    };

    const actionChild = getFirstModuleChild(shapeProps.moduleJson);
    const issue = inlineConnectionNotice(actionChild, shapeProps.moduleJson && shapeProps.moduleJson.attrs);
    const surface = actionSurface(actionChild, clickEvnt, !!(traceMarker && traceMarker.node));
    const activateElement = event => {
        if (surface === 'button') return;
        const pointer = event && (event.evt || event);
        const globalSource = readGlobalDataSource();
        const target = getDataTextHistoryTarget(shapeProps, globalSource.enabled ? globalSource.host : '');
        if (target) {
            if (pointer && typeof pointer.button === 'number' && pointer.button !== 0) return;
            setInfoCardTarget(target); return;
        }
        if (clickEvnt && clickEvnt.length) dealClick();
    };

    const htmlLayerProps = overlayProps(htmlZIndex, surface === 'html' ? activateElement : null);
    const actionLabel = t(clickEvnt && Array.isArray(clickEvnt) && clickEvnt.some(e => e && e.command)
        ? 'connection.commandAction' : 'connection.widgetAction');
    return (
        <Fragment>
            {shapeProps && <Group
                id={id}
                {...shapeProps}
                ref={groupRef}
                name="group"
                draggable={false}
                // onClick={() => clickEvnt ? setIsModalOpen(true) : null}
                onClick={activateElement}
                onTap={activateElement}
            >
                {(Array.isArray(shapeProps.moduleJson.children) ? shapeProps.moduleJson.children : []).map((img, i) => {
                    const Ele = img.className;
                    if (Ele === 'leakRope') return <LeakRopeView key={i} moduleJson={shapeProps.moduleJson} preview />;
                    if (img.attrs && img.attrs.connection && Ele !== 'Echart' && Ele !== 'pueHtml') {
                        const width = Number(img.attrs.width || shapeProps.moduleJson.width || shapeProps.width) || 72;
                        const height = Number(img.attrs.height || shapeProps.moduleJson.height || shapeProps.height) || 32;
                        return <Fragment key={i}>
                            <Html divProps={htmlNoPointerProps}>
                                <ConnectionNotice child={img} state={img.attrs.connection} width={width} height={height} />
                            </Html>
                            <Rect width={width} height={height} />
                        </Fragment>;
                    }
                    let typearr = [];
                    let type = '';
                    const moduleAttr = shapeProps.moduleJson.attrs && Array.isArray(shapeProps.moduleJson.attrs.moduleAttr)
                        ? shapeProps.moduleJson.attrs.moduleAttr
                        : [];
                    if (moduleAttr[0] && moduleAttr[0]['attrGroupContent']) {
                        typearr = moduleAttr[0]['attrGroupContent'];
                        let findtypeindex = typearr.findIndex(v => v.attrType === "rotateTableNewNew");// Comment translated to English.
                        if (findtypeindex > -1) {
                            type = 'rotate';
                        }
                    }
                    if (Ele === 'Image') {
                        if (clickEvnt && clickEvnt.length > 0 && clickEvnt[0].full) {// Comment translated to English.
                            if (aboveHtmlOverlay) {
                                return <Fragment key={i}>
                                    <Html divProps={getChildPromotedProps(i)}>
                                        <img
                                            style={{
                                                display: 'block',
                                                width: img.attrs.width,
                                                height: img.attrs.height,
                                                opacity: img.attrs.opacity !== undefined ? img.attrs.opacity : 1,
                                            }}
                                            src={imgurl}
                                            alt=""
                                            onClick={() => dealClick()}
                                        />
                                    </Html>
                                    <Rect width={img.attrs.width} height={img.attrs.height} opacity={0} />
                                </Fragment>;
                            }
                            return <PreviewImage key={i} width={img.attrs.width} height={img.attrs.height} imgSRC={imgurl} /> // Comment translated to English.
                        } else if (img.attrs.name === 'pageIn') {
                            const rawPageInUrl = sanitizeNavigationUrl(img.attrs.URL);
                            if (rawPageInUrl) {
                                const resolvedPageInSrc = /^https?:\/\//i.test(rawPageInUrl)
                                    ? rawPageInUrl
                                    : `${String(httpsend.viewURL() || '').replace(/\/+$/, '')}/3d/${rawPageInUrl.replace(/^\/+/, '')}`;
                                return <Fragment key={i}>
                                    <Html divProps={htmlLayerProps}>
                                        <iframe
                                            title="Myiframe"
                                            src={resolvedPageInSrc}
                                            width={img.attrs.width + 'px'}
                                            height={img.attrs.height + 'px'}
                                            frameBorder="0"
                                            allowFullScreen
                                            scrolling='no'
                                        ></iframe>
                                    </Html>
                                </Fragment>
                            } else {
                                return <PreviewImage key={i} width={img.attrs.width} height={img.attrs.height} imgSRC={img.attrs.image} />
                            }
                        } else if (img.attrs.name === 'ipImage') {
                            const ipSrc = img.attrs.haveAlarm === '1' ? img.attrs.alarmImage : img.attrs.image;
                            if (aboveHtmlOverlay) {
                                return <Fragment key={i}>
                                    <Html divProps={getChildPromotedProps(i)}>
                                        <img
                                            style={{
                                                display: 'block',
                                                width: img.attrs.width,
                                                height: img.attrs.height,
                                                opacity: img.attrs.opacity !== undefined ? img.attrs.opacity : 1,
                                            }}
                                            src={ipSrc}
                                            alt=""
                                            onClick={hasInteractiveClick ? () => dealClick() : undefined}
                                        />
                                    </Html>
                                    <Rect width={img.attrs.width} height={img.attrs.height} opacity={0} />
                                </Fragment>;
                            }
                            if (isGifPath(ipSrc)) {
                                return <PreviewGif key={i} width={img.attrs.width} height={img.attrs.height} imgSRC={ipSrc} />
                            } else {
                                return <PreviewImage key={i} width={img.attrs.width} height={img.attrs.height} imgSRC={ipSrc} />
                            }
                        } else {
                            if (type || aboveHtmlOverlay) {
                                return <Fragment key={i}>
                                    <Html divProps={htmlPromotedProps}>
                                        <img
                                            style={{
                                                display: 'block',
                                                width: img.attrs.width,
                                                height: img.attrs.height,
                                                opacity: img.attrs.opacity !== undefined ? img.attrs.opacity : 1,
                                            }}
                                            src={img.attrs.image}
                                            alt={img.attrs.image}
                                            onClick={hasInteractiveClick ? () => dealClick() : undefined}
                                        />
                                    </Html>
                                    <Rect width={img.attrs.width} height={img.attrs.height} opacity={0} />
                                </Fragment>
                            } else {
                                if (isGifPath(img.attrs.image)) {
                                    return <PreviewGif key={i} width={img.attrs.width} height={img.attrs.height} imgSRC={img.attrs.image} />
                                } else {
                                    return <PreviewImage key={i} width={img.attrs.width} height={img.attrs.height} imgSRC={img.attrs.image} />
                                }
                            }
                        }
                    } else if (Ele === 'Echart' || Ele === 'pueHtml') {// Comment translated to English.
                        let htmlId = 'Echart' + id;
                        const bindings = (shapeProps.moduleJson.attrs || {}).dataKey;
                        const state = chartNotice(img, bindings);
                        const title = waterBallTitle(img, bindings);
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <div className="chart" id={htmlId} title={title} style={{ width: img.attrs.width, height: img.attrs.height,
                                    visibility: state ? 'hidden' : 'visible' }} />
                                {state && <div title={title} style={{position:'absolute', top:0, left:0}}>
                                    <ConnectionNotice child={img} state={state} width={img.attrs.width} height={img.attrs.height} />
                                </div>}
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'wetHtml') {// Comment translated to English.
                        if (img.attrs.hoverOnly) {
                            return <Fragment key={i}>
                                <Html divProps={{ style: { pointerEvents: "auto", zIndex: wetHovered ? 900 : htmlZIndex } }}>
                                    <WetHtml2 attrs={img.attrs} onHoverChange={setWetHovered}
                                        onActivate={() => { if (clickEvnt.length > 0) dealClick(); }} />
                                </Html>
                                <Rect width={img.attrs.width} height={img.attrs.height} />
                            </Fragment>;
                        }
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <div className="numstatus" style={sensorFaceStyle(img.attrs)}>
                                    <div>{img.attrs.text}</div>
                                    <span style={{ 'color': img.attrs.fill1 }}>{img.attrs.dataWen}</span>
                                    <span>℃</span>
                                    <span style={{ 'color': img.attrs.fill2 }}>{img.attrs.dataWet}</span>
                                    <span>%</span>
                                </div>
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'leakWater') {// Comment translated to English.
                        // Comment translated to English.
                        // console.log(img)
                        let alarmPos = 0;
                        let ropeAlarmRange = 1;
                        let realarmPos = 0;
                        let ropeAlarmRangeTxt = '';
                        let leakHaveAlarm = img.attrs.haveAlarm;
                        // A non-locating sensor reports a wet contact, never a distance.
                        if (String(img.attrs.ropePos) === '2') {
                            return <Fragment key={i}>
                                <Html divProps={htmlNoPointerProps}>
                                    <div className="rope" style={{ width: img.attrs.width, height: img.attrs.height }}>
                                        {leakHaveAlarm === '1' && <div className="ropeRed" style={{ width: '100%', left: 0 }} />}
                                    </div>
                                </Html>
                                <Rect width={img.attrs.width} height={img.attrs.height} />
                            </Fragment>;
                        }
                        const dataRaw = img.attrs.data;
                        const hasDataText = dataRaw !== undefined && dataRaw !== null && String(dataRaw).trim() !== '';
                        const dataNum = hasDataText ? Number(dataRaw) : NaN;
                        const startNum = Number(img.attrs.ropeStart);
                        const endNum = Number(img.attrs.ropeEnd);
                        const rangeNum = Number(img.attrs.ropeAlarmRange);
                        const totalW = endNum - startNum;
                        const zuW = parseFloat(img.attrs.width);
                        if (
                            Number.isFinite(dataNum)
                            && Number.isFinite(startNum)
                            && Number.isFinite(endNum)
                            && Number.isFinite(zuW)
                            && totalW > 0
                            && dataNum >= startNum
                            && dataNum <= endNum
                        ) {
                            const newData = dataNum - startNum;
                            const calcW = zuW / totalW;
                            const safeRange = Number.isFinite(rangeNum) ? rangeNum : 1;
                            ropeAlarmRange = calcW * safeRange;
                            alarmPos = newData * calcW - ropeAlarmRange / 2;
                            realarmPos = zuW - alarmPos;
                            const ropeAlarmRangeS = Number(dataNum - safeRange / 2).toFixed(2).toString();
                            const ropeAlarmRangeE = Number(dataNum + safeRange / 2).toFixed(2).toString();
                            ropeAlarmRangeTxt = ropeAlarmRangeS + '-' + ropeAlarmRangeE;
                        } else {
                            leakHaveAlarm = '0';
                        }
                        return <Fragment key={i}>
                            <Html divProps={htmlNoPointerProps}>
                                <div className="rope" style={{ width: img.attrs.width, height: img.attrs.height }}>
                                    {/* Comment translated to English. */}
                                    {leakHaveAlarm === '1' && img.attrs.ropeDirection === '2' && <div className="ropeRed ropeRev" style={{ width: ropeAlarmRange, right: alarmPos }}>
                                        <img src="Images/icon/water.gif" className="ropeIcon" alt="" /></div>}
                                    {leakHaveAlarm === '1' && img.attrs.ropeDirection === '1' && <div className="ropeRed" style={{ width: ropeAlarmRange, left: alarmPos }}>
                                        <img src="Images/icon/water.gif" className="ropeIcon" alt="" /></div>}
                                    {/* Comment translated to English. */}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '1' && <div className="ropeNumTop ropeNumS ropeRev" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '2' && <div className="ropeNumBottom ropeNumS ropeRev" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '3' && <div className="ropeNumLeft ropeNumS ropeRev" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '4' && <div className="ropeNumRight ropeNumS ropeRev" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '1' && <div className="ropeNumTop ropeNumE ropeRev" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '2' && <div className="ropeNumBottom ropeNumE ropeRev" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '3' && <div className="ropeNumLeft ropeNumE ropeRev" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '4' && <div className="ropeNumRight ropeNumE ropeRev" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '1' && <div className="ropeNumTop ropeNumS" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '2' && <div className="ropeNumBottom ropeNumS" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '3' && <div className="ropeNumLeft ropeNumS" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '4' && <div className="ropeNumRight ropeNumS" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '1' && <div className="ropeNumTop ropeNumE" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '2' && <div className="ropeNumBottom ropeNumE" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '3' && <div className="ropeNumLeft ropeNumE" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '4' && <div className="ropeNumRight ropeNumE" style={{ color: img.attrs.ropeDataColor, fontSize: img.attrs.ropeDataSize }}>{img.attrs.ropeEnd}</div>}

                                    {leakHaveAlarm === '1' && img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '1' && img.attrs.ropeDirection === '1' && <div className="bubble bubbleTop" style={{ left: alarmPos - 22 }}>
                                        <div>
                                            <label>{t('auto.k0206')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('auto.k0207')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {leakHaveAlarm === '1' && img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '2' && img.attrs.ropeDirection === '1' && <div className="bubble bubbleBottom" style={{ left: alarmPos - 22 }}>
                                        <div>
                                            <label>{t('auto.k0206')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('auto.k0207')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {leakHaveAlarm === '1' && img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '1' && img.attrs.ropeDirection === '2' && <div className="bubble bubbleTop" style={{ left: realarmPos - 38 }}>
                                        <div>
                                            <label>{t('auto.k0206')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('auto.k0207')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {leakHaveAlarm === '1' && img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '2' && img.attrs.ropeDirection === '2' && <div className="bubble bubbleBottom" style={{ left: realarmPos - 38 }}>
                                        <div>
                                            <label>{t('auto.k0206')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('auto.k0207')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {leakHaveAlarm === '1' && img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '3' && <div className="bubble bubbleLeft">
                                        <div>
                                            <label>{t('auto.k0206')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('auto.k0207')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {leakHaveAlarm === '1' && img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '4' && <div className="bubble bubbleRight">
                                        <div>
                                            <label>{t('auto.k0206')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('auto.k0207')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                </div>
                            </Html>
                            <Rect width={img.attrs.width + 400} height={img.attrs.height + 160} />
                        </Fragment>
                    } else if (Ele === 'paoHtml') {// Comment translated to English.
                        return <Fragment key={i}>
                            <Html divProps={htmlNoPointerProps}>
                                <BubbleWidget attrs={img.attrs} id={shapeProps.id} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'paraHtml') {// Comment translated to English.
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <div className="param-status" style={{ width: img.attrs.width, height: img.attrs.height, opacity: img.attrs.opacity, backgroundColor: img.attrs.background }}>
                                    <div className="param-statustitle" style={{ fontSize: img.attrs.tabSize, color: img.attrs.tabColor }}>
                                        {img.attrs.dataSwitch === '2' && <div className={divTab === 0 ? "param-statustitle-check" : ""} onClick={() => setdivTab(0)} style={{ borderColor: img.attrs.tabshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.tabshadowColor + " inset" }}><label>{t('auto.k0119')}</label></div>}
                                        {img.attrs.stateSwitch === '2' && <div className={divTab === 1 ? "param-statustitle-check" : ""} onClick={() => setdivTab(1)} style={{ borderColor: img.attrs.tabshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.tabshadowColor + " inset" }}><label>{t('auto.k0208')}</label></div>}
                                        {img.attrs.alarmSwitch === '2' && <div className={divTab === 2 ? "param-statustitle-check" : ""} onClick={() => setdivTab(2)} style={{ borderColor: img.attrs.tabshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.tabshadowColor + " inset" }}><label>{t('auto.k0209')}</label></div>}
                                    </div>
                                    <div className="param-statusbox" style={{ height: img.attrs.height - 64 }}>
                                        <table style={divTab === 0 ? { 'display': 'table' } : { 'display': 'none' }}>
                                            <thead>
                                                <tr style={{ fontSize: img.attrs.theadSize, color: img.attrs.theadColor }}>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('auto.k0210')}</th>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('auto.k0211')}</th>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('auto.k0212')}</th>
                                                </tr>
                                            </thead>
                                            <tbody style={{ fontSize: img.attrs.tbodySize, color: img.attrs.tbodyColor, lineHeight: img.attrs.lineHeight }}>
                                                {img.attrs.data1 && img.attrs.data1.map((val, n) => {
                                                    return <tr key={i + n + 0}>
                                                        <td>{val.name}</td>
                                                        <td>{val.value}</td>
                                                        <td>{val.unit}</td>
                                                    </tr>
                                                })}
                                            </tbody>
                                        </table>
                                        <table style={divTab === 1 ? { 'display': 'table' } : { 'display': 'none' }}>
                                            <thead>
                                                <tr style={{ fontSize: img.attrs.theadSize, color: img.attrs.theadColor }}>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('auto.k0210')}</th>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('auto.k0213')}</th>
                                                </tr>
                                            </thead>
                                            <tbody style={{ fontSize: img.attrs.tbodySize, color: img.attrs.tbodyColor, lineHeight: img.attrs.lineHeight }}>
                                                {img.attrs.data2 && img.attrs.data2.map((val, n) => {
                                                    return <tr key={i + n + 1}>
                                                        <td>{val.name}</td>
                                                        <td>{val.value}</td>
                                                    </tr>
                                                })}
                                            </tbody>
                                        </table>
                                        <table style={divTab === 2 ? { 'display': 'table' } : { 'display': 'none' }}>
                                            <thead>
                                                <tr style={{ fontSize: img.attrs.theadSize, color: img.attrs.theadColor }}>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('auto.k0210')}</th>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('auto.k0213')}</th>
                                                </tr>
                                            </thead>
                                            <tbody style={{ fontSize: img.attrs.tbodySize, color: img.attrs.tbodyColor, lineHeight: img.attrs.lineHeight }}>
                                                {img.attrs.data3 && img.attrs.data3.map((val, n) => {
                                                    return <tr key={i + n + 2}>
                                                        <td>{val.name}</td>
                                                        <td>{val.value}</td>
                                                    </tr>
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'assetCapacityChart') {
                        const ChartWidget = img.attrs.kind === 'overview' ? AssetCapacityOverview : AssetCapacityChart;
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <ChartWidget kind={img.attrs.kind} config={shapeProps.moduleJson.attrs.assetCapacityChart}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'faultTimeline' || Ele === 'energyRanking') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <AnalysisWidget kind={Ele} module={shapeProps.moduleJson} attrs={img.attrs} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'doorAttendance') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <DoorAttendanceControl config={shapeProps.moduleJson.attrs.doorAttendance}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'doorStatusCard') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <DoorStatusCardControl config={shapeProps.moduleJson.attrs.doorStatusCard}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'doorRemoteControl') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <DoorRemoteControlWidget config={shapeProps.moduleJson.attrs.doorRemoteControl}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'doorStatsChart') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <DoorStatsChartControl config={shapeProps.moduleJson.attrs.doorStatsChart}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'thermalMap') {
                        return <ThermalMap
                            key={i}
                            shape={shapeProps}
                            prepared={prepared}
                            aboveHtmlOverlay={aboveHtmlOverlay}
                            HtmlContainer={aboveHtmlOverlay ? Html : null}
                            htmlDivProps={htmlLayerProps}
                        />;
                    } else if (Ele === 'pageCarousel') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <PageCarouselControl config={shapeProps.moduleJson.attrs.pageCarousel}
                                    width={img.attrs.width} height={img.attrs.height}
                                    isSwiper={isSwiper} onOpenCarousel={onOpenCarousel} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'cabinetAssets') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <CabinetAssetsControl config={shapeProps.moduleJson.attrs.cabinetAssets}
                                    backgroundColor={shapeProps.moduleJson.attrs.popupBackgroundColor}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'assetKpiStrip') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <AssetKpiStrip config={shapeProps.moduleJson.attrs.assetKpiStrip}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'blenderRoom') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <RoomView attrs={shapeProps.moduleJson.attrs}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} fill="#000000" opacity={0} />
                        </Fragment>
                    } else if (Ele === 'microModule3D') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <MicroModule3DViewport config={shapeProps.moduleJson.attrs.microModule3D}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (isIndustrialWidgetClass(Ele)) {
                        const isInteractive = INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES.has(Ele) || !!(traceMarker && traceMarker.node);
                        return <Fragment key={i}>
                            <Html divProps={{ ...htmlLayerProps, style: { ...htmlLayerProps.style, pointerEvents: isInteractive ? "auto" : "none", zIndex: computeElementHtmlZIndex(layerIndex, i) } }}>
                                <IndustrialWidgetView
                                    className={Ele}
                                    shapeProps={shapeProps}
                                    childAttrs={img.attrs}
                                    interactive={isInteractive} traceMarker={traceMarker} selectPower={selectPower}
                                    onSwitchPage={onSwitchPage}
                                    onNavigateBack={onNavigateBack}
                                    onOpenPageModal={onOpenPageModal}
                                    currentPageTitle={currentPageTitle}
                                />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'setpointRegulator') {
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <RegulatorControl kind={img.attrs.kind} config={shapeProps.moduleJson.attrs.regulator}
                                    width={img.attrs.width} height={img.attrs.height} useSlaveId={useSlaveId} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'alarmList') {// Comment translated to English.
                        return <Fragment key={i}>
                            <Html divProps={htmlLayerProps}>
                                <AlarmListView attrs={img.attrs} scope={shapeProps.moduleJson.attrs.alarmListFilter}
                                    Timeline={FaultTimeline}
                                    correlation={shapeProps.moduleJson.attrs.alarmCorrelation}
                                    backgroundColor={shapeProps.moduleJson.attrs.popupBackgroundColor}
                                    playback={shapeProps.moduleJson.attrs.alarmListPlayback} tools={shapeProps.moduleJson.attrs.alarmListTools} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else {
                        // console.log(Ele);
                        const safeAttrs = sanitizeKonvaAttrs(Ele, img.attrs);
                        let textForRender = safeAttrs.text;
                        if (img.attrs.name === 'curTime') {
                            textForRender = String((isFirefox ? curTimeInitText : curTimeTextRef.current) || getCurTimeTextByType(img.attrs.type) || '');
                        } else if (img.attrs.name === 'runDay') {
                            textForRender = getcalculateDays();
                        } else if (safeAttrs.text === t('auto.k0012')) {
                            textForRender = t('auto.k0217');
                        }
                        if (Ele === 'Text' && img.attrs.name === 'complexTextValue' && shapeProps.moduleJson.attrs && ((shapeProps.moduleJson.attrs.statusBadge && shapeProps.moduleJson.attrs.statusBadge.enabled) || shapeProps.moduleJson.attrs.statusBadgeRuntime)) {
                            const badgeW = safeAttrs.width || shapeProps.width || 120;
                            const badgeH = safeAttrs.height || shapeProps.height || 32;
                            const badgeStyle = shapeProps.moduleJson.attrs.statusBadgeRuntime || shapeProps.moduleJson.attrs.statusBadge;
                            return <Fragment key={i}>
                                <Html divProps={htmlNoPointerProps}>
                                    <StatusBadgeView textAttrs={{ ...safeAttrs, text: textForRender }} statusStyle={badgeStyle} width={badgeW} height={badgeH} />
                                </Html>
                                <Rect width={badgeW} height={badgeH} />
                            </Fragment>;
                        }
                        if (Ele === 'Rect' && img.attrs.name === 'myShape' && shapeProps.moduleJson.attrs && hasEnhancedRectStyle(shapeProps.moduleJson.attrs.rectStyle)) {
                            return <Fragment key={i}>
                                <Html divProps={htmlNoPointerProps}>
                                    <EnhancedRectView rectAttrs={safeAttrs} rectStyle={shapeProps.moduleJson.attrs.rectStyle} />
                                </Html>
                                <Rect width={safeAttrs.width} height={safeAttrs.height} />
                            </Fragment>;
                        }
                        if (Ele === 'Text' && isTextBoxShape(shapeProps) && shapeProps.moduleJson.attrs && hasCustomUnitStyle(shapeProps.moduleJson.attrs.dataFormat)) {
                            const rawVal = shapeProps.moduleJson.attrs.rawDataValue !== undefined ? shapeProps.moduleJson.attrs.rawDataValue : textForRender;
                            return <Fragment key={i}>
                                <Html divProps={htmlNoPointerProps}>
                                    <FormattedDataTextView shape={shapeProps} textAttrs={safeAttrs} dataFormat={shapeProps.moduleJson.attrs.dataFormat} rawValue={rawVal} />
                                </Html>
                                <Rect width={safeAttrs.width || shapeProps.width || 120} height={safeAttrs.height || shapeProps.height || 38} />
                            </Fragment>;
                        }
                        if (Ele === 'Text' && isTextBoxShape(shapeProps) && shapeProps.moduleJson.attrs && shapeProps.moduleJson.attrs.textBox) {
                            return <TextBox
                                key={i}
                                shape={shapeProps}
                                attrs={{ ...safeAttrs, text: textForRender }}
                                isFirefox={isFirefox}
                                renderAsHtmlOverlay={aboveHtmlOverlay}
                                htmlZIndex={htmlZIndex}
                                onOverlayClick={hasInteractiveClick ? () => dealClick() : undefined}
                            />;
                        }
                        if ((isFirefox || aboveHtmlOverlay) && (Ele === 'Text' || Ele === 'TextPath')) {
                            return renderFirefoxTextFallback(safeAttrs, i, textForRender, i);
                        }
                        if (aboveHtmlOverlay && Ele === 'Rect') {
                            const rectW = toPositiveNumber(safeAttrs.width, 100);
                            const rectH = toPositiveNumber(safeAttrs.height, 60);
                            const left = Number.isFinite(Number(safeAttrs.x)) ? Number(safeAttrs.x) : 0;
                            const top = Number.isFinite(Number(safeAttrs.y)) ? Number(safeAttrs.y) : 0;
                            return <Fragment key={i}>
                                <Html
                                    transform
                                    groupProps={{
                                        x: left,
                                        y: top,
                                        rotation: Number.isFinite(Number(safeAttrs.rotation)) ? Number(safeAttrs.rotation) : 0,
                                    }}
                                    divProps={getChildPromotedProps(i)}
                                >
                                    <div
                                        onClick={hasInteractiveClick ? () => dealClick() : undefined}
                                        style={buildPromotedRectStyle(safeAttrs, rectW, rectH)}
                                    />
                                </Html>
                                <Rect x={left} y={top} width={rectW} height={rectH} opacity={0} />
                            </Fragment>;
                        }
                        if (aboveHtmlOverlay && (Ele === 'Circle' || Ele === 'Ellipse' || Ele === 'Line' || Ele === 'Arrow')) {
                            const promotedVector = renderPromotedVectorFallback(Ele, safeAttrs, i, i);
                            if (promotedVector) return promotedVector;
                        }
                        if (img.attrs.name === 'curTime') {// Comment translated to English.
                            return <Ele
                                key={i}
                                ref={(node) => {
                                    if (node && !isFirefox) {
                                        curTimeNodeRef.current = node;
                                    }
                                }}
                                {...safeAttrs}
                                text={textForRender}
                            />
                        } else if (img.attrs.name === 'runDay') {// Comment translated to English.
                            const runDayAttrs = {
                                ...safeAttrs,
                                text: textForRender,
                            };
                            return <Ele
                                key={i}
                                {...normalizeTextAttrs(runDayAttrs)}
                            />
                        } else {
                            if (safeAttrs.text === t('auto.k0012')) {
                                const pendingAttrs = {
                                    ...safeAttrs,
                                    text: textForRender,
                                };
                                return <Ele
                                    key={i}
                                    {...normalizeTextAttrs(pendingAttrs)}
                                />
                            } else {
                                return <Ele
                                    key={i}
                                    {...normalizeTextAttrs(safeAttrs)}
                                />
                            }
                        }
                    }
                })}
                {issue && actionChild && <Html divProps={htmlNoPointerProps}>
                    <strong className="vi-analysis-notice" data-state={issue.reason}
                        style={{ color: issue.color, top: Math.max(0, Number(actionChild.attrs.height || shapeProps.height) - 22) }}>
                        {issue.label}
                    </strong>
                </Html>}
                {surface === 'button' && <Html divProps={{ style: { zIndex: htmlZIndex, pointerEvents: 'none' } }}>
                    <button type="button" className="vi-preview-action" aria-label={actionLabel}
                        title={actionLabel} style={{ left: Math.max(0, Number(actionChild.attrs.width || shapeProps.width) - 26) }}
                        onClick={e => { e.stopPropagation(); dealClick(); }}>
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                            <path d="M6 3H2v11h11v-4M6 10l8-8M7 2h7v7" />
                        </svg>
                    </button>
                </Html>}
            </Group>}
            {isDataDetailsOpen && activeDetailConfig && <Html>
                <DataDetailsDialog config={activeDetailConfig} backgroundColor={shapeProps.moduleJson.attrs.popupBackgroundColor} onClose={() => setIsDataDetailsOpen(false)} />
            </Html>}
            {infoCardTarget && <Html>
                <DataTextInfoCardDialog target={infoCardTarget} backgroundColor={shapeProps.moduleJson.attrs.popupBackgroundColor} onClose={() => setInfoCardTarget(null)} />
            </Html>}
            {passwordChallenge && passwordChallenge.signature === commandSignature && <Html>
                <CommandPasswordDialog key={commandSignature} credential={shapeProps.commandPassword}
                    onVerified={() => continueCommand(passwordChallenge)} onCancel={cancelCommand} />
            </Html>}
            {isModalOpen && <Fragment key='0002'>
                <Html divProps={modalHtmlDivProps}>
                    <div className="layui-layer" style={isModalOpen ? { 'display': 'block', 'width': '300px', 'left': 'calc(50vw - 150px)' } : { 'display': 'none' }}>
                        <div className="layui-layer-title">{t('auto.k0218')}</div>
                        <div className="layui-layer-content">{t('auto.k0219')}</div>
                        <span className="layui-layer-setwin" onClick={cancelCommand}>
                            <Close />
                        </span>
                        <div className="layui-layer-btn">
                            <Button type="primary" onClick={() => executeCommand(commandFlowRef.current)}>{t('auto.k0202')}</Button>
                        </div>
                    </div>
                </Html>
            </Fragment>
            }
            {backBtn &&
                <Fragment key='0003'>
                    <Html divProps={modalHtmlDivProps}>
                        <Close className="closeBtn" onClick={() => { setbackBtn(false); }} />
                        {backBtn && clickEventFirst && sanitizeNavigationUrl(clickEventFirst['link']) && <iframe
                            title="Myiframe"
                            src={sanitizeNavigationUrl(clickEventFirst['link'])}
                            width={((wwidth / wscale)) + 'px'}
                            height={((wheight / effectiveScaleY) - 5) + 'px'}
                            frameBorder="0"
                            allowFullScreen
                        ></iframe>}
                        {backBtn && clickEventFirst && (clickEventFirst['weblink'] || clickEventFirst['pagekey']) && <iframe
                            title="Myiframe"
                            src={dealweblink}
                            width={((wwidth / wscale)) + 'px'}
                            height={((wheight / effectiveScaleY) - 5) + 'px'}
                            frameBorder="0"
                            allowFullScreen
                        ></iframe>}
                    </Html>
                </Fragment>
            }
            {isVideoModalOpen && <Fragment key='0004'>
                <Html divProps={modalHtmlDivProps}>
                    <div className="layui-layer" style={isVideoModalOpen ? { 'display': 'block', 'width': (500 / wscale) + 'px', 'height': ((380 / wscale)) + 'px', 'left': 'calc(50vw - ' + (250 / wscale) + 'px)', 'top': 'calc(50vh - ' + (190 / wscale) + 'px)' } : { 'display': 'none' }}>
                        <div className="layui-layer-title" style={{ 'paddingRight': '10px' }}>
                            {t('auto.k0389')}
                            {/* <Close className="closeVideoBtn" onClick={() => { handleVideoCancel(); }} style={{ 'color': '#333'}}/> */}
                        </div>
                        <span className="layui-layer-setwin" onClick={() => { handleVideoCancel(); }} style={{ 'color': '#333' }}>
                            <Close />
                        </span>
                        <iframe
                            title="Myiframe"
                            src={dealVideo}
                            width={((500 / wscale) - 0.5) + 'px'}
                            height={((350 / wscale) - 1) + 'px'}
                            frameBorder="0"
                            allowFullScreen
                        ></iframe>
                    </div>
                </Html>
            </Fragment>
            }
        </Fragment>
    );
};

export default React.memo(PreviewElement, arePreviewElementPropsEqual);
