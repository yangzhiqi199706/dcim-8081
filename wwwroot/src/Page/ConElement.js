import WetHtml2 from './WetHtml2';
import { sensorFaceStyle } from './sensorPresentation';
import TextBox from './TextBox';
import RegulatorControl from './RegulatorControl';
import CabinetAssetsControl from './CabinetAssetsControl';
import DoorAttendanceControl from './DoorAttendanceControl';
import DoorStatusCardControl from './DoorStatusCardControl';
import DoorRemoteControlWidget from './DoorRemoteControlWidget';
import DoorStatsChartControl from './DoorStatsChartControl';
import BubbleWidget from './BubbleWidget';
import ThermalMap from './thermal/ThermalMap';
import PageCarouselControl from './PageCarouselControl';
import AssetCapacityChart from './AssetCapacityChart';
import AssetCapacityOverview from './AssetCapacityOverview';
import AssetKpiStrip from './AssetKpiStrip';
import { applyRouteEdit } from './ropeRoute';
import { LeakRopeView } from './LeakRopeView';
import IndustrialWidgetView, { EnhancedRectView, FormattedDataTextView, StatusBadgeView } from './IndustrialWidgetRenderer';
import { hasEnhancedRectStyle, isIndustrialWidgetClass } from './industrialWidgets';
import {
    buildPromotedRectStyle,
    computeElementHtmlZIndex,
    resolveLocalSelectionBox,
    resolveSelectionChromeState,
} from './layerOrder';
import { hasCustomUnitStyle } from './dataEnhancements';
import AlarmListName, { AlarmNameCells, AlarmNameHeaders, separateDeviceColumn } from './AlarmListName';
import { alarmDeviceName } from './alarmDetails';
import { normalizeAlarmListTools } from './alarmListQuery';
import { AlarmCardSample } from './operations/RelatedAlarms';
import AnalysisWidget from './operations/AnalysisWidget';
import { resizeCabinetAssetsShape } from './cabinetAssets';
import RoomView from './BlenderRoom/View';
import { isRoom, resizeRoom } from './BlenderRoom/model';
import { MicroModule3DCanvasPreview } from './MicroModule3D/Viewport';
import { isMicroModule3DShape, resizeMicroModule3DShape } from './MicroModule3D/model';
import useTextQuickEditGestures from './useTextQuickEditGestures';
import { isTextBoxShape, resizeTextBox } from './textBoxModel';
import React, { useRef, useState, useEffect, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { Group, Image, Transformer, Rect } from "react-konva";
import useImage from 'use-image';
// import debounce from 'lodash.debounce';
import { Html } from "react-konva-utils";
import { t } from '../i18n';
import { normalizeImageAssetSrc } from '../Assets/imageSource';
// import httpsend from '../Assets/httpsend';
// import * as echarts from "echarts";
const ConElement = ({ shapeProps, id, layerIndex = 0, aboveHtmlOverlay = false, isSelected, showSelectionFrame, isAlignmentAnchor, isHoverHighlighted, isElementHover, onHoverEnter, onHoverLeave, onSelect, onChange, onDragStart: onDragStartProp, onDragMove, isSimulationMode = false, editingRope = false, onEditRope, onTextQuickEdit, inlineEditor, onOpenMicroModuleEditor, onOpenRoomEditor }) => {

    const isFirefox = typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent || '');
    const htmlZIndex = computeElementHtmlZIndex(layerIndex, 0);
    const getChildOverlayDivProps = (childIndex = 0) => ({ style: { pointerEvents: 'none', zIndex: computeElementHtmlZIndex(layerIndex, childIndex) } });
    const htmlOverlayDivProps = getChildOverlayDivProps(0);
    
    const hasModuleJson = Boolean(shapeProps && shapeProps.moduleJson);
    const moduleChildren = hasModuleJson && Array.isArray(shapeProps.moduleJson.children) ? shapeProps.moduleJson.children : [];
    const firstModuleChild = moduleChildren.length > 0 ? moduleChildren[0] : null;
    const canEdit = Boolean(shapeProps) && shapeProps.draggable !== false && !isSimulationMode;
    const quickEditGestures = useTextQuickEditGestures(shapeProps || {}, canEdit, (shapeId, action) => {
        if (!onTextQuickEdit) return;
        const text = groupRef.current && groupRef.current.findOne && groupRef.current.findOne('Text');
        if (text) onTextQuickEdit(shapeId, action, { width: text.width(), height: text.height() });
        else onTextQuickEdit(shapeId, action);
    });
    const imageSource = (firstModuleChild && (firstModuleChild.className === 'Image' || firstModuleChild.className === 'videoSwiper') && firstModuleChild.attrs)
        ? firstModuleChild.attrs.image
        : (shapeProps && shapeProps.src);
    const [imgurl] = useImage(
        normalizeImageAssetSrc(imageSource)
    );
    const groupRef = useRef();
    const transformRef = useRef();
    const hoverTransformRef = useRef();
    const elementHoverTransformRef = useRef();
    const textBoxTransformRef = useRef(null);
    const [textBoxTransform, setTextBoxTransform] = useState(null);
    const [hoverPulseTick, setHoverPulseTick] = useState(0);
    const [divTab, setdivTab] = useState(0);

    useEffect(() => {
        if (!isHoverHighlighted) return undefined;
        const timer = window.setInterval(() => {
            setHoverPulseTick((prev) => prev + 1);
        }, 450);
        return () => window.clearInterval(timer);
    }, [isHoverHighlighted]);

    useEffect(() => {
        if (isHoverHighlighted && hoverTransformRef.current) {
            hoverTransformRef.current.nodes([groupRef.current]);
            hoverTransformRef.current.getLayer().batchDraw();
        }
    }, [isHoverHighlighted, shapeProps, hoverPulseTick]);

    useEffect(() => {
        if (isElementHover && elementHoverTransformRef.current && groupRef.current) {
            elementHoverTransformRef.current.nodes([groupRef.current]);
            elementHoverTransformRef.current.getLayer().batchDraw();
        }
    }, [isElementHover, shapeProps]);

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

    const sanitizeCanvasText = (value) => {
        const raw = value == null ? '' : String(value);
        return raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
    };

    const renderFirefoxTextFallback = (attrs, key, overrideText, childIndex = 0) => {
        const textValue = sanitizeCanvasText(overrideText == null ? attrs.text : overrideText);
        const fontSize = toPositiveNumber(attrs.fontSize, 18);
        const lineHeight = toPositiveNumber(attrs.lineHeight, 1);
        const padding = toNonNegativeNumber(attrs.padding, 0);
        const width = attrs.width !== undefined ? toPositiveNumber(attrs.width, 1) : undefined;
        const height = attrs.height !== undefined ? toPositiveNumber(attrs.height, 1) : undefined;
        const wrap = attrs.wrap || 'word';
        const align = attrs.align || 'left';
        const verticalAlign = attrs.verticalAlign || 'top';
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
            color: attrs.fill || '#000',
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
                x: Number.isFinite(Number(attrs.x)) ? Number(attrs.x) : 0,
                y: Number.isFinite(Number(attrs.y)) ? Number(attrs.y) : 0,
                rotation: Number.isFinite(Number(attrs.rotation)) ? Number(attrs.rotation) : 0,
                scaleX: Number.isFinite(Number(attrs.scaleX)) ? Number(attrs.scaleX) : 1,
                scaleY: Number.isFinite(Number(attrs.scaleY)) ? Number(attrs.scaleY) : 1,
                skewX: Number.isFinite(Number(attrs.skewX)) ? Number(attrs.skewX) : 0,
                skewY: Number.isFinite(Number(attrs.skewY)) ? Number(attrs.skewY) : 0,
            }}
            divProps={getChildOverlayDivProps(childIndex)}
        >
            <div style={textStyle}><span>{textValue}</span></div>
        </Html>;
    };

    useEffect(() => {
        if ((isSelected || showSelectionFrame) && transformRef.current) {
            transformRef.current.nodes([groupRef.current]);
            transformRef.current.getLayer().batchDraw();
        }
    }, [isSelected, showSelectionFrame, shapeProps, editingRope]);

    const handleDragStart = e => {
        if (!canEdit) return;
        quickEditGestures.reset();
        if (e && e.evt) {
            e.evt.__draggingSelection = true;
        }
        // \u5148\u8ba9\u7236\u7ea7\u6709\u673a\u4f1a\u9884\u521d\u59cb\u5316\u591a\u9009\u62d6\u52a8\u72b6\u6001，\u518d\u8d70 onSelect
        if (onDragStartProp) onDragStartProp(e, shapeProps);
        onSelect(e);
    };
    
    const handleDragEnd = e => {
        if (!canEdit) return;
        
        onChange({
            ...shapeProps,
            x: e.target.x(),
            y: e.target.y(),
        });
    };

    const handleTextBoxTransform = () => {
        if (!isSelected || !canEdit || !isTextBoxShape(shapeProps)
            || !shapeProps.moduleJson.attrs || !shapeProps.moduleJson.attrs.textBox) return;
        const group = groupRef.current;
        if (group.scaleX() <= 0 || group.scaleY() <= 0) return;
        const next = resizeTextBox({ ...(textBoxTransformRef.current || shapeProps),
            scaleX: group.scaleX(), scaleY: group.scaleY() });
        textBoxTransformRef.current = next;
        group.scaleX(next.scaleX);
        group.scaleY(next.scaleY);
        // Apply dimensions before Konva draws this frame; keep history for transformend.
        flushSync(() => setTextBoxTransform(next));
    };

    const handeleGroupTransformEnd = (newbox) => {
        if (!canEdit) return;
        const group = groupRef.current;
        const scaleX = group.scaleX();
        const scaleY = group.scaleY();
        const rotation = group.rotation();
        const skewX = group.skewX();
        const skewY = group.skewY();
        const newrxy = rotateAroundCenter(group, rotation);
        // shapeProps.moduleJson.children.forEach(element => {
        
        //         element.attrs.width = element.attrs.width * scaleX;
        //         element.attrs.height = element.attrs.height * scaleY;
        //     }
        // });
        let newshapeProps = {
            ...(textBoxTransformRef.current || shapeProps),
            scaleX: scaleX,
            scaleY: scaleY,
            rotation: newrxy[0],
            x: newrxy[1],
            y: newrxy[2],
            skewX: skewX,
            skewY: skewY
        }
        newshapeProps = resizeTextBox(newshapeProps);
        newshapeProps = resizeCabinetAssetsShape(newshapeProps);
        newshapeProps = resizeMicroModule3DShape(newshapeProps);
        newshapeProps = resizeRoom(newshapeProps);
        group.scaleX(newshapeProps.scaleX);
        group.scaleY(newshapeProps.scaleY);
        onChange(newshapeProps);
        textBoxTransformRef.current = null;
        setTextBoxTransform(null);
    }
    
    const rotatePoint = ({ x, y }, rad) => {
        const rcos = Math.cos(rad);
        const rsin = Math.sin(rad);
        return { x: x * rcos - y * rsin, y: y * rcos + x * rsin };
    };
    function rotateAroundCenter(node, rotation) {
        const topLeft = { x: -node.width() / 2, y: -node.height() / 2 };
        const current = rotatePoint(topLeft, node.rotation());
        const rotated = rotatePoint(topLeft, rotation);

        const dx = rotated.x - current.x,
            dy = rotated.y - current.y;
        return [rotation, node.x() + dx, node.y() + dy]
    }

    // const debounceHandleInfo = debounce((newBox) => {
    //     if (transformRef.current) {
    //         transformRef.current.forceUpdate();
    //         handeleGroupTransformEnd(newBox)
    //     }
    // }, 100)

    if (!hasModuleJson) {
        return false;
    }

    const renderSelectionChromeOverlay = () => {
        if (inlineEditor) return null;
        const chrome = resolveSelectionChromeState({
            isSelected,
            showSelectionFrame,
            isAlignmentAnchor,
            isHoverHighlighted,
            isElementHover,
            draggable: shapeProps.draggable,
            hoverPulseTick,
        });
        if (!chrome) return null;
        const localBox = resolveLocalSelectionBox(shapeProps, groupRef.current);
        if (!localBox) return null;

        const absScale = groupRef.current && typeof groupRef.current.getAbsoluteScale === 'function'
            ? groupRef.current.getAbsoluteScale()
            : { x: 1, y: 1 };
        const invX = 1 / Math.max(0.05, Math.abs(Number(absScale && absScale.x) || 1));
        const invY = 1 / Math.max(0.05, Math.abs(Number(absScale && absScale.y) || 1));
        const borderX = chrome.borderWidth * invX;
        const borderY = chrome.borderWidth * invY;
        const anchorW = 10 * invX;
        const anchorH = 10 * invY;
        const anchorPositions = [
            ['0%', '0%'],
            ['50%', '0%'],
            ['100%', '0%'],
            ['0%', '50%'],
            ['100%', '50%'],
            ['0%', '100%'],
            ['50%', '100%'],
            ['100%', '100%'],
        ];
        const anchorBaseStyle = {
            position: 'absolute',
            width: `${anchorW}px`,
            height: `${anchorH}px`,
            marginLeft: `${-anchorW / 2}px`,
            marginTop: `${-anchorH / 2}px`,
            backgroundColor: '#ffffff',
            borderLeft: `${1.5 * invX}px solid ${chrome.borderColor}`,
            borderRight: `${1.5 * invX}px solid ${chrome.borderColor}`,
            borderTop: `${1.5 * invY}px solid ${chrome.borderColor}`,
            borderBottom: `${1.5 * invY}px solid ${chrome.borderColor}`,
            boxSizing: 'border-box',
            pointerEvents: 'none',
        };
        const rotateOffsetY = 50 * invY;

        return (
            <Html
                groupProps={{ x: localBox.x, y: localBox.y }}
                divProps={{ style: { pointerEvents: 'none', zIndex: chrome.zIndex } }}
            >
                <div
                    data-selection-chrome={chrome.kind}
                    style={{
                        position: 'relative',
                        width: `${localBox.width}px`,
                        height: `${localBox.height}px`,
                        boxSizing: 'border-box',
                        borderLeft: `${borderX}px solid ${chrome.borderColor}`,
                        borderRight: `${borderX}px solid ${chrome.borderColor}`,
                        borderTop: `${borderY}px solid ${chrome.borderColor}`,
                        borderBottom: `${borderY}px solid ${chrome.borderColor}`,
                        boxShadow: `0 0 ${Math.max(borderX, borderY) * 2}px ${chrome.borderColor}66`,
                        pointerEvents: 'none',
                    }}
                >
                    {chrome.showAnchors && anchorPositions.map(([left, top], idx) => (
                        <span key={idx} style={{ ...anchorBaseStyle, left, top }} />
                    ))}
                    {chrome.showRotateAnchor && (
                        <>
                            <span
                                style={{
                                    position: 'absolute',
                                    left: '50%',
                                    top: `${-rotateOffsetY}px`,
                                    width: `${1.5 * invX}px`,
                                    height: `${rotateOffsetY}px`,
                                    marginLeft: `${-0.75 * invX}px`,
                                    backgroundColor: chrome.borderColor,
                                    pointerEvents: 'none',
                                }}
                            />
                            <span style={{ ...anchorBaseStyle, left: '50%', top: `${-rotateOffsetY}px` }} />
                        </>
                    )}
                </div>
            </Html>
        );
    };

    return (
        <Fragment>
            <Group
                id={id}
                onDragStart={handleDragStart}
                onDragMove={(e) => { if (onDragMove) onDragMove(e, shapeProps); }}
                onDragEnd={handleDragEnd}
                onMouseEnter={() => { if (onHoverEnter) onHoverEnter(shapeProps); }}
                onMouseLeave={() => { if (onHoverLeave) onHoverLeave(shapeProps); }}
                onClick={event => { if (!quickEditGestures.consumeClick(event)) onSelect(event); }}
                onTap={onSelect}
                onDblClick={(event) => {
                    if (canEdit && isRoom(shapeProps) && onOpenRoomEditor) {
                        event.cancelBubble = true;
                        onOpenRoomEditor(shapeProps.id);
                    } else if (canEdit && isMicroModule3DShape(shapeProps) && onOpenMicroModuleEditor) {
                        event.cancelBubble = true;
                        onOpenMicroModuleEditor(shapeProps.id);
                    }
                }}
                onDblTap={(event) => {
                    if (canEdit && isRoom(shapeProps) && onOpenRoomEditor) {
                        event.cancelBubble = true;
                        onOpenRoomEditor(shapeProps.id);
                    } else if (canEdit && isMicroModule3DShape(shapeProps) && onOpenMicroModuleEditor) {
                        event.cancelBubble = true;
                        onOpenMicroModuleEditor(shapeProps.id);
                    }
                }}
                {...shapeProps}
                draggable={canEdit && !inlineEditor && !editingRope}
                ref={groupRef}
                onMouseDown={quickEditGestures.onMouseDown}
                onMouseUp={quickEditGestures.onMouseUp}
                onContextMenu={quickEditGestures.onContextMenu}
                onTransform={handleTextBoxTransform}
                onTransformEnd={(newbox) => isSelected && canEdit && handeleGroupTransformEnd(newbox)}
                name="group"
            >
                {shapeProps.moduleJson.children.map((img, i) => {
                    const Ele = img.className;
                    if (Ele === 'leakRope') return <LeakRopeView key={i} moduleJson={shapeProps.moduleJson} preview={isSimulationMode}
                        onEditRoute={canEdit && onEditRope && !editingRope ? event => {
                            event.cancelBubble = true;
                            onEditRope(shapeProps.id);
                        } : undefined}
                        onRouteChange={editingRope && canEdit ? edit => {
                            const matrix = groupRef.current.getTransform().getMatrix();
                            onChange(applyRouteEdit(shapeProps, edit, matrix));
                        } : null}
                        onJointChange={isSelected && canEdit ? joints => {
                            const moduleJson = shapeProps.moduleJson;
                            const attrs = moduleJson.attrs;
                            onChange({ ...shapeProps, moduleJson: {
                                ...moduleJson, attrs: { ...attrs, leakRope: { ...attrs.leakRope, joints } },
                            } });
                        } : null} />;
                    if (Ele === 'Image' || Ele === 'videoSwiper') {
                        // console.log(imgurl);
                        if (imgurl) {
                            if (aboveHtmlOverlay && imgurl && imgurl.src) {
                                return <Fragment key={i}>
                                    <Html divProps={htmlOverlayDivProps}>
                                        <img
                                            src={imgurl.src}
                                            width={img.attrs.width}
                                            height={img.attrs.height}
                                            style={{
                                                display: 'block',
                                                width: img.attrs.width,
                                                height: img.attrs.height,
                                                opacity: img.attrs.opacity !== undefined ? img.attrs.opacity : 1,
                                            }}
                                            alt=""
                                        />
                                    </Html>
                                    <Rect width={img.attrs.width} height={img.attrs.height} opacity={0} />
                                </Fragment>;
                            }
                            return <Image
                                key={i}
                                {...img.attrs}
                                image={imgurl}
                            />
                        } else {
                            
                            return <Fragment key={i}>
                                <Html divProps={htmlOverlayDivProps}>
                                    <img src="Images/icon/error.png" width={img.attrs.width} height={img.attrs.height} alt=""/>
                                </Html>
                                <Rect width={img.attrs.width} height={img.attrs.height} />
                            </Fragment>
                        }
                    } else if (Ele === 'Echart') {
                        let htmlId = 'Echart' + id;
                        const chartW = toPositiveNumber(img.attrs.width, 350);
                        const chartH = toPositiveNumber(img.attrs.height, 250);
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <div className="chart notranslate" translate="no" id={htmlId} style={{ width: chartW, height: chartH }}></div>
                            </Html>
                            <Rect width={chartW} height={chartH} />
                        </Fragment>
                    } else if (Ele === 'wetHtml') {
                        if (img.attrs.hoverOnly) {
                            return <Fragment key={i}>
                                <Html divProps={{ style: { pointerEvents: "none", zIndex: isElementHover ? 500 : htmlZIndex } }}>
                                    <WetHtml2 attrs={img.attrs} hovered={!!isElementHover} />
                                </Html>
                                <Rect width={img.attrs.width} height={img.attrs.height} />
                            </Fragment>;
                        }
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <div className="numstatus" style={sensorFaceStyle(img.attrs)}>
                                    <div>{img.attrs.text}</div>
                                    <span>23.3</span>
                                    <span>℃</span>
                                    <span>23.3</span>
                                    <span>%</span>
                                </div>
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'leakWater') {
                        if (String(img.attrs.ropePos) === '2') {
                            return <Fragment key={i}>
                                <Html divProps={htmlOverlayDivProps}>
                                    <div className="rope" style={{ width: img.attrs.width, height: img.attrs.height }}>
                                        <div className="ropeRed" style={{ width: '100%', left: 0 }} />
                                    </div>
                                </Html>
                                <Rect width={img.attrs.width} height={img.attrs.height} />
                            </Fragment>;
                        }
                        let alarmPos = 0;
                        let ropeAlarmRange = 1;
                        let realarmPos = 0;
                        let ropeAlarmRangeTxt = '';
                        const dataNum = Number(img.attrs.data);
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
                            ropeAlarmRange = calcW * (Number.isFinite(rangeNum) ? rangeNum : 1);
                            alarmPos = newData * calcW - ropeAlarmRange / 2;
                            realarmPos = zuW - alarmPos;
                            const safeRange = Number.isFinite(rangeNum) ? rangeNum : 0;
                            const ropeAlarmRangeS = Number(dataNum - safeRange / 2).toFixed(2).toString();
                            const ropeAlarmRangeE = Number(dataNum + safeRange / 2).toFixed(2).toString();
                            ropeAlarmRangeTxt = ropeAlarmRangeS + '-' + ropeAlarmRangeE;
                        }
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <div className="rope" style={{ width: img.attrs.width, height: img.attrs.height }}>
                                    
                                    {img.attrs.ropeDirection === '2' && <div className="ropeRed ropeRev" style={{ width: ropeAlarmRange,right:alarmPos}}>
                                        <img src="Images/icon/water.gif" className="ropeIcon" alt=""/></div>}
                                    {img.attrs.ropeDirection === '1' && <div className="ropeRed" style={{ width: ropeAlarmRange,left:alarmPos}}>
                                        <img src="Images/icon/water.gif" className="ropeIcon" alt=""/></div>}
                                    
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '1' && <div className="ropeNumTop ropeNumS ropeRev" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '2' && <div className="ropeNumBottom ropeNumS ropeRev" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '3' && <div className="ropeNumLeft ropeNumS ropeRev" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '4' && <div className="ropeNumRight ropeNumS ropeRev" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '1' && <div className="ropeNumTop ropeNumE ropeRev" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '2' && <div className="ropeNumBottom ropeNumE ropeRev" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '3' && <div className="ropeNumLeft ropeNumE ropeRev" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '2' && img.attrs.ropeDataShowPos === '4' && <div className="ropeNumRight ropeNumE ropeRev" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '1' && <div className="ropeNumTop ropeNumS" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '2' && <div className="ropeNumBottom ropeNumS" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '3' && <div className="ropeNumLeft ropeNumS" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '4' && <div className="ropeNumRight ropeNumS" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeStart}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '1' && <div className="ropeNumTop ropeNumE" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '2' && <div className="ropeNumBottom ropeNumE" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '3' && <div className="ropeNumLeft ropeNumE" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeEnd}</div>}
                                    {img.attrs.ropeDataShow === '2' && img.attrs.ropeDirection === '1' && img.attrs.ropeDataShowPos === '4' && <div className="ropeNumRight ropeNumE" style={{ color: img.attrs.ropeDataColor,fontSize:img.attrs.ropeDataSize}}>{img.attrs.ropeEnd}</div>}
                                    
                                    {img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '1' && img.attrs.ropeDirection === '1' && <div className="bubble bubbleTop" style={{left:alarmPos-22}}>
                                        <div>
                                            <label>{t('preview.leakPointPosition')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('preview.alarmArea')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '2' && img.attrs.ropeDirection === '1' && <div className="bubble bubbleBottom" style={{left:alarmPos-22}}>
                                        <div>
                                            <label>{t('preview.leakPointPosition')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('preview.alarmArea')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '1' && img.attrs.ropeDirection === '2' && <div className="bubble bubbleTop" style={{left:realarmPos-38}}>
                                        <div>
                                            <label>{t('preview.leakPointPosition')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('preview.alarmArea')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '2' && img.attrs.ropeDirection === '2' && <div className="bubble bubbleBottom" style={{left:realarmPos-38}}>
                                        <div>
                                            <label>{t('preview.leakPointPosition')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('preview.alarmArea')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '3' && <div className="bubble bubbleLeft">
                                        <div>
                                            <label>{t('preview.leakPointPosition')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('preview.alarmArea')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                    {img.attrs.ropeAlarmBoxShow === '2' && img.attrs.ropeAlarmBoxPos === '4' && <div className="bubble bubbleRight">
                                        <div>
                                            <label>{t('preview.leakPointPosition')}</label>
                                            <span>{img.attrs.data}</span>m
                                        </div>
                                        <div>
                                            <label>{t('preview.alarmArea')}</label>
                                            <span>{ropeAlarmRangeTxt}</span>m
                                        </div>
                                    </div>
                                    }
                                </div>
                            </Html>
                            <Rect width={img.attrs.width+400} height={img.attrs.height+160} />
                        </Fragment>
                    } else if (Ele === 'assetCapacityChart') {
                        const ChartWidget = img.attrs.kind === 'overview' ? AssetCapacityOverview : AssetCapacityChart;
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <ChartWidget designMode kind={img.attrs.kind} config={shapeProps.moduleJson.attrs.assetCapacityChart}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'faultTimeline' || Ele === 'energyRanking') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <AnalysisWidget kind={Ele} module={shapeProps.moduleJson} attrs={img.attrs} designMode />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'doorAttendance') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <DoorAttendanceControl designMode config={shapeProps.moduleJson.attrs.doorAttendance}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'doorStatusCard') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <DoorStatusCardControl designMode config={shapeProps.moduleJson.attrs.doorStatusCard}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'doorRemoteControl') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <DoorRemoteControlWidget designMode config={shapeProps.moduleJson.attrs.doorRemoteControl}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'doorStatsChart') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <DoorStatsChartControl designMode config={shapeProps.moduleJson.attrs.doorStatsChart}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'thermalMap') {
                        return <ThermalMap
                            key={i}
                            shape={shapeProps}
                            editing
                            active={isSelected}
                            aboveHtmlOverlay={aboveHtmlOverlay}
                            HtmlContainer={aboveHtmlOverlay ? Html : null}
                            htmlDivProps={htmlOverlayDivProps}
                        />;
                    } else if (Ele === 'pageCarousel') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <PageCarouselControl designMode config={shapeProps.moduleJson.attrs.pageCarousel}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'cabinetAssets') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <CabinetAssetsControl designMode config={shapeProps.moduleJson.attrs.cabinetAssets}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'assetKpiStrip') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <AssetKpiStrip designMode config={shapeProps.moduleJson.attrs.assetKpiStrip}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'blenderRoom') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <RoomView design attrs={shapeProps.moduleJson.attrs}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} fill="#000000" opacity={0} />
                        </Fragment>
                    } else if (Ele === 'microModule3D') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <MicroModule3DCanvasPreview config={shapeProps.moduleJson.attrs.microModule3D}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} fill="#000000" opacity={0} />
                        </Fragment>
                    } else if (isIndustrialWidgetClass(Ele)) {
                        const handleWidgetConfigUpdate = (nextCfg) => {
                            if (!canEdit || !onChange) return;
                            const mj = shapeProps.moduleJson || {};
                            onChange({
                                ...shapeProps,
                                moduleJson: {
                                    ...mj,
                                    attrs: {
                                        ...(mj.attrs || {}),
                                        [Ele]: nextCfg,
                                    },
                                },
                            });
                        };
                        const handleWidgetSelect = () => {
                            if (!isSelected && onSelect) onSelect();
                        };
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <IndustrialWidgetView
                                    className={Ele}
                                    shapeProps={shapeProps}
                                    childAttrs={img.attrs}
                                    designEditable={canEdit && !inlineEditor}
                                    onUpdateConfig={handleWidgetConfigUpdate}
                                    onSelectShape={handleWidgetSelect}
                                />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'setpointRegulator') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <RegulatorControl designMode kind={img.attrs.kind} config={shapeProps.moduleJson.attrs.regulator}
                                    width={img.attrs.width} height={img.attrs.height} />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'paoHtml') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <BubbleWidget attrs={img.attrs} id={shapeProps.id} editing />
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'pueHtml') {
                        let chartId = 'Echart' + id;
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <div className="chart" id={chartId} style={{ width: img.attrs.width, height: img.attrs.height }}></div>
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'paraHtml') {
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <div className="param-status" style={{ width: img.attrs.width, height: img.attrs.height, opacity: img.attrs.opacity, backgroundColor: img.attrs.background }}>
                                    <div className="param-statustitle" style={{ fontSize: img.attrs.tabSize, color: img.attrs.tabColor }}>
                                        {img.attrs.dataSwitch === '2' && <div className={divTab === 0 ? "param-statustitle-check" : ""} onClick={() => setdivTab(0)} style={{ borderColor: img.attrs.tabshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.tabshadowColor + " inset" }}><label>{t('preview.parameter')}</label></div>}
                                        {img.attrs.stateSwitch === '2' && <div className={divTab === 1 ? "param-statustitle-check" : ""} onClick={() => setdivTab(1)} style={{ borderColor: img.attrs.tabshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.tabshadowColor + " inset" }}><label>{t('preview.status')}</label></div>}
                                        {img.attrs.alarmSwitch === '2' && <div className={divTab === 2 ? "param-statustitle-check" : ""} onClick={() => setdivTab(2)} style={{ borderColor: img.attrs.tabshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.tabshadowColor + " inset" }}><label>{t('preview.alarm')}</label></div>}
                                    </div>
                                    <div className="param-statusbox">
                                        <table style={divTab === 0 ? { 'display': 'table' } : { 'display': 'none' }}>
                                            <thead>
                                                <tr style={{ fontSize: img.attrs.theadSize, color: img.attrs.theadColor }}>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('preview.parameterName')}</th>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('preview.value')}</th>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('preview.unit')}</th>
                                                </tr>
                                            </thead>
                                            <tbody style={{ fontSize: img.attrs.tbodySize, color: img.attrs.tbodyColor, lineHeight: img.attrs.lineHeight }}>
                                                <tr>
                                                    <td>{t('preview.parameter')}</td>
                                                    <td>2.0</td>
                                                    <td>A</td>
                                                </tr>
                                                <tr>
                                                    <td>{t('preview.parameter')}</td>
                                                    <td>265</td>
                                                    <td>V</td>
                                                </tr>
                                            </tbody>
                                        </table>
                                        <table style={divTab === 1 ? { 'display': 'table' } : { 'display': 'none' }}>
                                            <thead>
                                                <tr style={{ fontSize: img.attrs.theadSize, color: img.attrs.theadColor }}>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('preview.parameterName')}</th>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('preview.valueDescription')}</th>
                                                </tr>
                                            </thead>
                                            <tbody style={{ fontSize: img.attrs.tbodySize, color: img.attrs.tbodyColor, lineHeight: img.attrs.lineHeight }}>
                                                <tr>
                                                    <td>{t('preview.parameter')}</td>
                                                    <td>{t('preview.normal')}</td>
                                                </tr>
                                                <tr>
                                                    <td>{t('preview.parameter')}</td>
                                                    <td>{t('preview.normal')}</td>
                                                </tr>
                                            </tbody>
                                        </table>
                                        <table style={divTab === 2 ? { 'display': 'table' } : { 'display': 'none' }}>
                                            <thead>
                                                <tr style={{ fontSize: img.attrs.theadSize, color: img.attrs.theadColor }}>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('preview.parameterName')}</th>
                                                    <th style={{ borderColor: img.attrs.theadshadowColor, boxShadow: "0 0 8px 5px " + img.attrs.theadshadowColor + " inset" }}>{t('preview.valueDescription')}</th>
                                                </tr>
                                            </thead>
                                            <tbody style={{ fontSize: img.attrs.tbodySize, color: img.attrs.tbodyColor, lineHeight: img.attrs.lineHeight }}>
                                                <tr>
                                                    <td>{t('preview.parameter')}</td>
                                                    <td>{t('preview.normal')}</td>
                                                </tr>
                                                <tr>
                                                    <td>{t('preview.parameter')}</td>
                                                    <td>{t('preview.alarm')}</td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else if (Ele === 'alarmList') {
                        const correlation = shapeProps.moduleJson.attrs && shapeProps.moduleJson.attrs.alarmCorrelation;
                        if (correlation && correlation.enabled) return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}><AlarmCardSample config={correlation} attrs={img.attrs} /></Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>;
                        const alarmTools = normalizeAlarmListTools(shapeProps.moduleJson.attrs && shapeProps.moduleJson.attrs.alarmListTools);
                        const separate = separateDeviceColumn(img.attrs.width);
                        const sampleRows = Array.isArray(img.attrs.data) ? img.attrs.data : [];
                        return <Fragment key={i}>
                            <Html divProps={htmlOverlayDivProps}>
                                <div className={'alarmList' + (alarmTools.compactCard ? ' alarm-list-compact' : '')} style={{ width: img.attrs.width, height: img.attrs.height, backgroundColor: 'transparent' }}>
                                    {alarmTools.showCountBadge && (
                                        <span className={'alarm-list-count-badge ' + (sampleRows.length > 0 ? 'is-alert' : 'is-normal')}>
                                            {sampleRows.length > 0
                                                ? t('alarmListTools.badgeCount').replace('{count}', String(sampleRows.length))
                                                : t('alarmListTools.badgeNormal')}
                                        </span>
                                    )}
                                    {alarmTools.compactCard ? (
                                        <div className="alarm-list-compact-list" style={{ fontSize: img.attrs.tbodySize || 12 }}>
                                            {sampleRows.length > 0 ? sampleRows.slice(0, 4).map((val, n) => (
                                                <div key={i + n} className={'alarm-list-compact-item ' + (val.colorName || '')}>
                                                    <span className="alarm-list-compact-name"><AlarmListName device={alarmDeviceName(val)} event={val.AlarmName} /></span>
                                                    <span className="alarm-list-compact-meta">
                                                        {val.LevelName && <span className="alarm-list-compact-level">{val.LevelName}</span>}
                                                        {val.AlarmTime && <span>{String(val.AlarmTime).slice(-8)}</span>}
                                                    </span>
                                                </div>
                                            )) : (
                                                <div className="alarm-list-normal-empty">
                                                    <span className="alarm-list-normal-dot" />
                                                    <span>{alarmTools.emptyNormalText || t('alarmListTools.emptyNormalDefault')}</span>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <table>
                                            <thead style={{ fontSize: img.attrs.theadSize, color: img.attrs.theadColor, lineHeight: img.attrs.theadlineHeight ,backgroundColor: img.attrs.theadbgColor}}>
                                                <tr style={{ backgroundImage: img.attrs.theadbgColor ? 'none' : undefined }}>
                                                    <AlarmNameHeaders separate={separate} />
                                                    <th>{t('preview.alarmLevel')}</th>
                                                    <th>{t('preview.alarmTime')}</th>
                                                </tr>
                                            </thead>
                                            <tbody style={{ fontSize: img.attrs.tbodySize, lineHeight: img.attrs.lineHeight }}>
                                                {sampleRows.map((val, n) => {
                                                    return <tr key={i + n + 0} className={val.colorName}>
                                                        <AlarmNameCells separate={separate} device={alarmDeviceName(val)} event={val.AlarmName} />
                                                        <td title={val.LevelName}>{val.LevelName}</td>
                                                        <td title={val.AlarmTime}>{val.AlarmTime}</td>
                                                    </tr>
                                                })}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                            </Html>
                            <Rect width={img.attrs.width} height={img.attrs.height} />
                        </Fragment>
                    } else {
                        const nextAttrs = { ...img.attrs };
                        if (img.attrs.name === 'curTime') {
                            let date = new Date();
                            let newdate = date.toLocaleString('zh-CN', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) 

                            switch (img.attrs.type) {
                                case '1': nextAttrs.text = newdate; break;
                                case '2': nextAttrs.text = newdate.replaceAll('/', '-'); break;
                                case '3': nextAttrs.text = newdate.split(' ')[0]; break;
                                case '4': nextAttrs.text = newdate.split(' ')[0].replaceAll('/', '-'); break;
                                case '5': nextAttrs.text = newdate.split(' ')[1]; break;//h:m:s
                                default: break;
                            }
                        }
                        if (Ele === 'Text' && img.attrs.name === 'complexTextValue' && shapeProps.moduleJson.attrs && shapeProps.moduleJson.attrs.statusBadge && shapeProps.moduleJson.attrs.statusBadge.enabled) {
                            const badgeW = nextAttrs.width || shapeProps.width || 120;
                            const badgeH = nextAttrs.height || shapeProps.height || 32;
                            return <Fragment key={i}>
                                <Html divProps={htmlOverlayDivProps}>
                                    <StatusBadgeView textAttrs={nextAttrs} statusStyle={shapeProps.moduleJson.attrs.statusBadge} width={badgeW} height={badgeH} />
                                </Html>
                                <Rect width={badgeW} height={badgeH} />
                            </Fragment>;
                        }
                        if (Ele === 'Rect' && img.attrs.name === 'myShape' && shapeProps.moduleJson.attrs && hasEnhancedRectStyle(shapeProps.moduleJson.attrs.rectStyle)) {
                            return <Fragment key={i}>
                                <Html divProps={htmlOverlayDivProps}>
                                    <EnhancedRectView rectAttrs={nextAttrs} rectStyle={shapeProps.moduleJson.attrs.rectStyle} />
                                </Html>
                                <Rect width={nextAttrs.width} height={nextAttrs.height} />
                            </Fragment>;
                        }
                        if (Ele === 'Text' && isTextBoxShape(shapeProps) && !inlineEditor && shapeProps.moduleJson.attrs && hasCustomUnitStyle(shapeProps.moduleJson.attrs.dataFormat)) {
                            const activeShape = textBoxTransform || shapeProps;
                            return <Fragment key={i}>
                                <Html divProps={htmlOverlayDivProps}>
                                    <FormattedDataTextView shape={activeShape} textAttrs={nextAttrs} dataFormat={shapeProps.moduleJson.attrs.dataFormat} />
                                </Html>
                                <Rect width={nextAttrs.width || activeShape.width || 120} height={nextAttrs.height || activeShape.height || 38} />
                            </Fragment>;
                        }
                        if (Ele === 'Text' && isTextBoxShape(shapeProps) && shapeProps.moduleJson.attrs && shapeProps.moduleJson.attrs.textBox) {
                            return <TextBox key={i} shape={textBoxTransform || shapeProps} attrs={nextAttrs} isFirefox={isFirefox} isEditing={!!inlineEditor} renderAsHtmlOverlay={aboveHtmlOverlay} htmlZIndex={htmlZIndex} />;
                        }
                        if (inlineEditor && Ele === 'Text' && isTextBoxShape(shapeProps)) return null;
                        if ((isFirefox || aboveHtmlOverlay) && (Ele === 'Text' || Ele === 'TextPath')) {
                            return <Fragment key={i}>
                                {renderFirefoxTextFallback(nextAttrs, `${i}-html`, nextAttrs.text, i)}
                                <Ele {...nextAttrs} opacity={0} />
                            </Fragment>;
                        }
                        if (aboveHtmlOverlay && Ele === 'Rect') {
                            const rectW = toPositiveNumber(nextAttrs.width, 100);
                            const rectH = toPositiveNumber(nextAttrs.height, 60);
                            const left = Number.isFinite(Number(nextAttrs.x)) ? Number(nextAttrs.x) : 0;
                            const top = Number.isFinite(Number(nextAttrs.y)) ? Number(nextAttrs.y) : 0;
                            return <Fragment key={i}>
                                <Html
                                    transform
                                    groupProps={{
                                        x: left,
                                        y: top,
                                        rotation: Number.isFinite(Number(nextAttrs.rotation)) ? Number(nextAttrs.rotation) : 0,
                                    }}
                                    divProps={getChildOverlayDivProps(i)}
                                >
                                    <div style={buildPromotedRectStyle(nextAttrs, rectW, rectH)} />
                                </Html>
                                <Rect x={left} y={top} width={rectW} height={rectH} opacity={0} />
                            </Fragment>;
                        }
                        return <Ele
                            key={i}
                            {...nextAttrs}
                        />
                    }

                })}
                {inlineEditor && <Html groupProps={{ x: firstModuleChild.attrs.x || 0, y: firstModuleChild.attrs.y || 0,
                    rotation: firstModuleChild.attrs.rotation || 0 }} divProps={{ style: { pointerEvents: 'auto', zIndex: Math.max(1000, htmlZIndex + 10) } }}>
                    {inlineEditor}
                </Html>}
                {renderSelectionChromeOverlay()}
            </Group>
            {isHoverHighlighted && (
                <Transformer
                    ref={hoverTransformRef}
                    borderStroke="#13c2c2"
                    borderStrokeWidth={hoverPulseTick % 2 === 0 ? 3 : 1}
                    anchorSize={0}
                    resizeEnabled={false}
                    rotateEnabled={false}
                    listening={false}
                />
            )}
            {(isElementHover && !isSelected && !showSelectionFrame && !isHoverHighlighted) && (
                <Transformer
                    ref={elementHoverTransformRef}
                    borderStroke={shapeProps.draggable === false ? '#ff7875' : '#13c2c2'}
                    borderStrokeWidth={1}
                    anchorSize={0}
                    resizeEnabled={false}
                    rotateEnabled={false}
                    listening={false}
                />
            )}
            {(isSelected && !editingRope && shapeProps.draggable !== false) && (
                <Transformer
                    ref={transformRef}
                    flipEnabled={false}
                    boundBoxFunc={(oldBox, newBox) => {
                        if (newBox.width < 5 || newBox.height < 5) {
                            return oldBox;
                        }
                        // debounceHandleInfo(newBox)
                        return newBox;
                    }}
                />
            )}
            {(!isSelected && showSelectionFrame && shapeProps.draggable !== false) && (
                <Transformer
                    ref={transformRef}
                    borderStroke={isAlignmentAnchor ? "#9254de" : "#52c41a"}
                    borderStrokeWidth={isAlignmentAnchor ? 2 : 1}
                    anchorSize={0}
                    resizeEnabled={false}
                    rotateEnabled={false}
                    listening={false}
                    flipEnabled={false}
                />
            )}
            {(isSelected && shapeProps.draggable === false) && (
                <Transformer
                    borderStroke='#CCC'
                    borderStrokeWidth={5}
                    resizeEnabled={false}
                    rotateEnabled={false}
                    ref={transformRef}
                />
            )}
        </Fragment>
    );
};

export default ConElement;
