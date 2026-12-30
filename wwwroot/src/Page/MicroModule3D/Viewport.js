import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';
import { isFrameActive, subscribeFrameActivity } from '../frameActivity';
import { normalizeAssetOverlayConfig, parseMicroModule3DSource } from './model';
import { computeMicroModuleLayout } from './layout';
import { createViewportGestureController, resolveLocalNormalizedPoint } from './controls';
import { createMicroModuleScene } from './scene';
import {
    buildMicroModuleVideoUrl,
    buildThermalFieldFromSnapshot,
    countMicroModuleBindings,
    formatLightStripAreaSummary,
    normalizeAlarmLightStripConfig,
    normalizeCommandControlConfig,
    normalizeThermalOverlayConfig,
    normalizeVideoMonitorConfig,
    sendMicroModuleControlCommand,
    useMicroModuleTelemetry,
} from './telemetry';
import MicroModule3DDetails from './Details';
import MicroModule3DFallback from './Fallback';
import { DcimCockpitCard, DcimKpiStrip } from './DcimCockpitPanel';
import './styles.css';

const AssetKpiStrip = lazy(() => import('../AssetKpiStrip'));
const AssetCapacityChart = lazy(() => import('../AssetCapacityChart'));

const stopUiEvent = (event) => {
    event.stopPropagation();
};

/**
 * Lightweight zero-WebGL design-canvas preview rendered inside Konva ConElement.
 * Keeps pointerEvents: none so Konva handles drag, resize, lock, group, and double-click.
 */
export function MicroModule3DCanvasPreview({ config, width = 960, height = 540 }) {
    const parsed = useMemo(() => parseMicroModule3DSource(config), [config]);
    const layout = useMemo(() => computeMicroModuleLayout(parsed.draft), [parsed.draft]);
    const bindingCounts = useMemo(() => countMicroModuleBindings(parsed.draft), [parsed.draft]);
    const safeW = Math.max(180, Number(width) || 960);
    const safeH = Math.max(120, Number(height) || 540);
    const bgMode = parsed.draft && parsed.draft.appearance ? parsed.draft.appearance.background : 'light';
    const isTransparent = bgMode === 'transparent';
    const isDarkBlue = bgMode === 'darkBlue';
    const bgClass = isTransparent ? ' is-transparent' : (isDarkBlue ? ' is-dark-blue' : '');

    if (parsed.readOnly) {
        return (
            <div
                className={`mm3d-canvas-card${bgClass}`}
                style={{ width: safeW, height: safeH }}
            >
                <div className="mm3d-canvas-header">
                    <span className="mm3d-cube-badge">3D</span>
                    <strong>{String((parsed.draft && parsed.draft.name) || t('microModule3D.title'))}</strong>
                </div>
                <div className="mm3d-readonly-banner">
                    {t('microModule3D.readOnlyVersionNotice').replace('{version}', String(parsed.unknownVersion))}
                </div>
            </div>
        );
    }

    const maxLen = Math.max(600, layout.maxLengthMm || 4500);
    const statsText = t('microModule3D.summaryStats')
        .replace('{it}', String(layout.stats.it))
        .replace('{cooling}', String(layout.stats.cooling))
        .replace('{power}', String(layout.stats.power));
    const totalTeleCount = bindingCounts.telemetry + bindingCounts.screens;
    const hasBindings = bindingCounts.assets > 0 || totalTeleCount > 0;

    const renderMiniRow = (rowObj, label) => {
        if (!rowObj || !rowObj.visible) return null;
        const gapPct = layout.rowMode === 'double' && rowObj.lengthMm < maxLen
            ? ((maxLen - rowObj.lengthMm) / maxLen) * 100
            : 0;
        return (
            <div className="mm3d-mini-row">
                <span className="mm3d-mini-row-label">{label}</span>
                <div className="mm3d-mini-track">
                    {gapPct > 0 && (
                        <div className="mm3d-mini-gap" style={{ width: `${gapPct}%` }} />
                    )}
                    {rowObj.items.map((item) => (
                        <div
                            key={item.uid}
                            className={`mm3d-mini-cell is-${item.type}`}
                            style={{ width: `${(item.widthMm / maxLen) * 100}%` }}
                        >
                            <span>{item.code}</span>
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div
            className={`mm3d-canvas-card${bgClass}`}
            style={{ width: safeW, height: safeH }}
            data-testid="micromodule3d-canvas-preview"
        >
            <div className="mm3d-canvas-header">
                <div className="mm3d-canvas-title-wrap">
                    <span className="mm3d-cube-badge">3D</span>
                    <div>
                        <div className="mm3d-canvas-title">
                            {parsed.draft.name || t('microModule3D.defaultModuleName')}
                            <span className="mm3d-dcim-tag">{t('microModule3D.dcimBadge')}</span>
                        </div>
                        <div className="mm3d-canvas-subtitle">{statsText}</div>
                    </div>
                </div>
                <div className="mm3d-canvas-pills">
                    {bindingCounts.lightStrip && (
                        <span className="mm3d-pill is-lightstrip" data-testid="mm3d-canvas-lightstrip-pill">
                            {t('microModule3D.lightStripSummaryBadge')
                                .replace('{area}', bindingCounts.lightStripAreaText)}
                        </span>
                    )}
                    {hasBindings && (
                        <span className="mm3d-pill is-bound">
                            {t('microModule3D.summaryBindingsBadge')
                                .replace('{assets}', String(bindingCounts.assets))
                                .replace('{telemetry}', String(totalTeleCount))}
                        </span>
                    )}
                    <span className="mm3d-pill">
                        {layout.rowMode === 'single'
                            ? t('microModule3D.summaryRowModeSingle')
                            : t('microModule3D.summaryRowModeDouble')}
                    </span>
                    <span className="mm3d-pill">
                        {t('microModule3D.summaryScreens').replace('{count}', String(layout.stats.activeScreens))}
                    </span>
                </div>
            </div>

            <div className="mm3d-canvas-schematic">
                {layout.visibility.rearDoor && (
                    <div className="mm3d-mini-door is-rear">
                        <span>{t('microModule3D.rearEndLabel')}</span>
                    </div>
                )}
                <div className="mm3d-mini-body">
                    {layout.rowMode === 'double' && renderMiniRow(layout.rows.B, t('microModule3D.rowB'))}
                    <div className="mm3d-mini-aisle">
                        <span>
                            {layout.rowMode === 'double'
                                ? t('microModule3D.aisleBadge').replace('{width}', layout.aisleWidthMm.toLocaleString())
                                : t('microModule3D.singleRowBadge')}
                        </span>
                    </div>
                    {renderMiniRow(layout.rows.A, t('microModule3D.rowA'))}
                </div>
                {layout.visibility.frontDoor && (
                    <div className="mm3d-mini-door is-front">
                        <span>{t('microModule3D.frontEndLabel')}</span>
                    </div>
                )}
            </div>

            <div className="mm3d-canvas-footer">
                <span>
                    {layout.gap.hasGap
                        ? t('microModule3D.summaryLengthMismatch')
                            .replace('{lenA}', String(layout.lengthAMm))
                            .replace('{lenB}', String(layout.lengthBMm))
                            .replace('{row}', layout.gap.shortRow)
                            .replace('{gap}', String(layout.gap.gapMm))
                        : t('microModule3D.summaryLength').replace('{length}', String(layout.maxLengthMm))}
                </span>
                <span className="mm3d-canvas-hint">{t('microModule3D.doubleClickHint')}</span>
            </div>
        </div>
    );
}

/**
 * Shared real-3D interactive viewport used by both PreviewElement and Designer Editor modal.
 * Isolates camera, pointer gestures, timers, and WebGL fallback strictly per mounted instance.
 */
export default function MicroModule3DViewport({
    config,
    width,
    height,
    editorMode = false,
    showCockpitPreview = false,
    selectedUid: controlledSelectedUid,
    onSelectDevice,
    sceneApiRef,
    rendererFactory,
}) {
    const parsed = useMemo(() => parseMicroModule3DSource(config), [config]);
    const layout = useMemo(() => computeMicroModuleLayout(parsed.draft), [parsed.draft]);
    const telemetrySnapshot = useMicroModuleTelemetry(parsed.draft, { enabled: !parsed.readOnly });
    const telemetryRef = useRef(telemetrySnapshot);
    telemetryRef.current = telemetrySnapshot;

    const rootRef = useRef(null);
    const stageMountRef = useRef(null);
    const p00Ref = useRef(null);
    const p10Ref = useRef(null);
    const p01Ref = useRef(null);
    const sceneRef = useRef(null);
    const gestureRef = useRef(null);

    const [measuredSize, setMeasuredSize] = useState(() => ({
        w: Math.max(120, Number(width) || 800),
        h: Math.max(120, Number(height) || 480),
    }));
    const [uncontrolledUid, setUncontrolledUid] = useState(null);
    const [selectedAssetId, setSelectedAssetId] = useState(null);
    const selectedAssetIdRef = useRef(null);
    selectedAssetIdRef.current = selectedAssetId;
    const [stripPopoverOpen, setStripPopoverOpen] = useState(false);
    const cfgAssetOverlay = useMemo(
        () => normalizeAssetOverlayConfig(parsed.draft && parsed.draft.assetOverlay),
        [parsed.draft]
    );
    const cfgCommandControl = useMemo(
        () => normalizeCommandControlConfig(parsed.draft && parsed.draft.commandControl),
        [parsed.draft]
    );
    const cfgVideoMonitor = useMemo(
        () => normalizeVideoMonitorConfig(parsed.draft && parsed.draft.videoMonitor),
        [parsed.draft]
    );
    const [panelsHidden, setPanelsHidden] = useState(() => Boolean(cfgAssetOverlay.defaultHidden));
    const [commandPanelOpen, setCommandPanelOpen] = useState(false);
    const [videoPanelOpen, setVideoPanelOpen] = useState(false);
    const [videoPanelExpanded, setVideoPanelExpanded] = useState(false);
    const [activeVideoChannelId, setActiveVideoChannelId] = useState('__all__');
    const [confirmCmdId, setConfirmCmdId] = useState('');
    const [sendingCmdId, setSendingCmdId] = useState('');
    const [cmdFeedback, setCmdFeedback] = useState(null); // { type: 'info'|'success'|'error', text: string }

    useEffect(() => {
        if (!cfgCommandControl.enabled) {
            setCommandPanelOpen(false);
            setConfirmCmdId('');
        }
    }, [cfgCommandControl.enabled]);

    useEffect(() => {
        if (!cfgVideoMonitor.enabled) {
            setVideoPanelOpen(false);
            setVideoPanelExpanded(false);
        }
    }, [cfgVideoMonitor.enabled]);

    const validVideoChannels = useMemo(
        () => (Array.isArray(cfgVideoMonitor.channels)
            ? cfgVideoMonitor.channels.filter((c) => c && c.channelId)
            : []),
        [cfgVideoMonitor.channels]
    );

    const activeVideoUrl = useMemo(() => {
        if (validVideoChannels.length === 0) return '';
        if (activeVideoChannelId && activeVideoChannelId !== '__all__') {
            const matched = validVideoChannels.find((c) => c.channelId === activeVideoChannelId);
            if (matched) return buildMicroModuleVideoUrl([matched.channelId]);
        }
        return buildMicroModuleVideoUrl([validVideoChannels[0].channelId]);
    }, [validVideoChannels, activeVideoChannelId]);

    const handleVideoIframeLoad = useCallback((event) => {
        try {
            const doc = event && event.target && event.target.contentDocument;
            if (!doc || !doc.head) return;
            ['.x-nav', '.video-preview-nav', '.video-preview-channels', '.video-num'].forEach((sel) => {
                const nodes = doc.querySelectorAll(sel);
                nodes.forEach((node) => {
                    node.style.setProperty('display', 'none', 'important');
                });
            });
            if (doc.getElementById('mm3d-video-embed-style')) return;
            const styleEl = doc.createElement('style');
            styleEl.id = 'mm3d-video-embed-style';
            styleEl.textContent = [
                'html.video-preview-page, html.video-preview-page body { margin: 0 !important; padding: 0 !important; background: #020617 !important; overflow: hidden !important; width: 100% !important; height: 100% !important; }',
                'html.video-preview-page .x-nav, html.video-preview-page .video-preview-nav, html.video-preview-page nav.video-preview-nav, html.video-preview-page .video-preview-channels, html.video-preview-page .video-num { display: none !important; }',
                'html.video-preview-page .layui-fluid, html.video-preview-page .layui-row, html.video-preview-page .layui-col-md12, html.video-preview-page .layui-card, html.video-preview-page .layui-card-body { margin: 0 !important; padding: 0 !important; border: none !important; border-radius: 0 !important; box-shadow: none !important; background: #020617 !important; width: 100% !important; height: 100% !important; max-width: none !important; }',
                'html.video-preview-page .video-preview-workspace { --video-wall-height: 100vh !important; display: block !important; width: 100% !important; height: 100vh !important; padding: 0 !important; margin: 0 !important; gap: 0 !important; }',
                'html.video-preview-page .video-preview-wall, html.video-preview-page .video-list, html.video-preview-page .video-list-one { width: 100% !important; height: 100vh !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; border: none !important; }',
                'html.video-preview-page .video-preview-workspace .video-list > div, html.video-preview-page .video-preview-workspace .video-list > .video-js-check { width: 100% !important; height: 100vh !important; min-height: 0 !important; border: none !important; border-radius: 0 !important; background: #020617 !important; }',
            ].join('\n');
            doc.head.appendChild(styleEl);
        } catch (err) {
            // Cross-origin iframe: leave player chrome untouched
        }
    }, []);

    const handleDispatchCommand = useCallback(async (item) => {
        if (!item || !item.deviceId || !item.command || sendingCmdId) return;
        const displayLabel = item.label || item.commandLabel || item.deviceName || item.id;
        setConfirmCmdId('');
        setSendingCmdId(item.id);
        setCmdFeedback({
            type: 'info',
            text: t('microModule3D.commandControlSending').replace('{label}', displayLabel),
        });
        try {
            await sendMicroModuleControlCommand(item);
            setCmdFeedback({
                type: 'success',
                text: t('microModule3D.commandControlSuccess').replace('{label}', displayLabel),
            });
        } catch (err) {
            setCmdFeedback({
                type: 'error',
                text: t('microModule3D.commandControlFailed').replace('{label}', displayLabel),
            });
        } finally {
            setSendingCmdId('');
        }
    }, [sendingCmdId]);

    const groupedControlCommands = useMemo(() => {
        const list = Array.isArray(cfgCommandControl.commands)
            ? cfgCommandControl.commands.filter((c) => c && c.deviceId && c.command)
            : [];
        const groups = [];
        const byName = new Map();
        const fallbackGroup = t('microModule3D.commandControlDefaultGroup');
        list.forEach((item) => {
            const gName = item.group || fallbackGroup;
            if (!byName.has(gName)) {
                const entry = { name: gName, items: [] };
                byName.set(gName, entry);
                groups.push(entry);
            }
            byName.get(gName).items.push(item);
        });
        return groups;
    }, [cfgCommandControl.commands]);

    useEffect(() => {
        setPanelsHidden(Boolean(cfgAssetOverlay.defaultHidden));
    }, [cfgAssetOverlay.defaultHidden]);
    const [anchor, setAnchor] = useState(null);
    const [fallbackError, setFallbackError] = useState('');
    const [retryCount, setRetryCount] = useState(0);
    const [sceneState, setSceneState] = useState(() => ({
        viewMode: 'orbit',
        autoRotateEnabled: !editorMode && Boolean(parsed.draft && parsed.draft.view && parsed.draft.view.autoRotate !== false),
        isRotating: false,
        ready: false,
    }));

    const isControlledSelection = controlledSelectedUid !== undefined;
    const activeSelectedUid = isControlledSelection ? controlledSelectedUid : uncontrolledUid;
    const activeSelectedUidRef = useRef(activeSelectedUid);
    activeSelectedUidRef.current = activeSelectedUid;

    const updateSelection = useCallback((nextUid) => {
        const validUid = nextUid && layout.allByUid[nextUid] && layout.allByUid[nextUid].visible
            ? nextUid
            : null;
        if (validUid !== activeSelectedUidRef.current) {
            setSelectedAssetId(null);
        }
        if (!isControlledSelection) {
            setUncontrolledUid(validUid);
        }
        if (typeof onSelectDevice === 'function') {
            onSelectDevice(validUid);
        }
        if (sceneRef.current) {
            sceneRef.current.setSelectedUid(validUid);
        }
        if (!validUid) {
            setSelectedAssetId(null);
            setAnchor(null);
        }
    }, [isControlledSelection, layout.allByUid, onSelectDevice]);

    const onSelectRef = useRef(updateSelection);
    onSelectRef.current = updateSelection;

    // Keep container size synchronized via explicit props or ResizeObserver
    useEffect(() => {
        if (Number(width) > 0 && Number(height) > 0) {
            const nextW = Math.max(120, Math.round(Number(width)));
            const nextH = Math.max(120, Math.round(Number(height)));
            setMeasuredSize({ w: nextW, h: nextH });
            if (sceneRef.current) {
                sceneRef.current.resize(nextW, nextH);
            }
            return undefined;
        }
        const el = rootRef.current;
        if (!el) return undefined;
        const measure = () => {
            const rect = el.getBoundingClientRect();
            const nextW = Math.max(120, Math.round(el.clientWidth || rect.width || 640));
            const nextH = Math.max(120, Math.round(el.clientHeight || rect.height || 380));
            setMeasuredSize((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }));
            if (sceneRef.current) {
                sceneRef.current.resize(nextW, nextH);
            }
        };
        measure();
        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(measure);
            observer.observe(el);
            return () => observer.disconnect();
        }
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [width, height]);

    // Mount / retry isolated Three.js scene instance
    useEffect(() => {
        if (parsed.readOnly) return undefined;
        const mountNode = stageMountRef.current;
        if (!mountNode) return undefined;

        setFallbackError('');
        const instance = createMicroModuleScene(mountNode, {
            enableRackInspection: !editorMode,
            editorMode,
            onSelect: (uid) => {
                onSelectRef.current(uid);
            },
            onSelectAsset: ({ uid, assetId }) => {
                if (uid && uid !== activeSelectedUidRef.current) {
                    onSelectRef.current(uid);
                }
                setSelectedAssetId(assetId || null);
            },
            onAnchorChange: (nextAnchor) => {
                setAnchor(nextAnchor);
            },
            onStateChange: (st) => {
                setSceneState(st);
            },
            onError: (code) => {
                setFallbackError(code || 'webgl-unavailable');
            },
            rendererFactory,
        });

        sceneRef.current = instance;
        if (sceneApiRef) {
            sceneApiRef.current = instance;
        }

        instance.resize(measuredSize.w, measuredSize.h);
        instance.setConfig(parsed.draft, { preserveCamera: false });
        if (telemetryRef.current && telemetryRef.current.hasAnyBinding) {
            instance.setTelemetry(telemetryRef.current);
        }
        if (editorMode) {
            instance.setAutoRotatePreference(false);
        }
        if (activeSelectedUidRef.current) {
            instance.setSelectedUid(activeSelectedUidRef.current);
        }
        if (selectedAssetIdRef.current && typeof instance.setSelectedAssetId === 'function') {
            instance.setSelectedAssetId(selectedAssetIdRef.current);
        }
        instance.setActive(editorMode ? true : isFrameActive());

        const unsubscribeActivity = editorMode
            ? () => {}
            : subscribeFrameActivity((active) => {
                instance.setActive(active);
            });

        return () => {
            unsubscribeActivity();
            if (sceneApiRef && sceneApiRef.current === instance) {
                sceneApiRef.current = null;
            }
            sceneRef.current = null;
            instance.dispose();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [parsed.readOnly, retryCount, editorMode]);

    // Dispose any active WebGL scene immediately when entering 2D fallback mode
    useEffect(() => {
        if (!fallbackError) return;
        const stale = sceneRef.current;
        if (stale) {
            sceneRef.current = null;
            if (sceneApiRef && sceneApiRef.current === stale) {
                sceneApiRef.current = null;
            }
            stale.dispose();
        }
    }, [fallbackError, sceneApiRef]);

    // Push config updates into existing scene without recreating WebGL context
    useEffect(() => {
        if (!sceneRef.current || parsed.readOnly || fallbackError) return;
        sceneRef.current.setConfig(parsed.draft, { preserveCamera: editorMode });
    }, [parsed.draft, parsed.readOnly, editorMode, fallbackError]);

    // Push live telemetry & cabinet asset overlays into existing scene without rebuilding cabinet meshes
    useEffect(() => {
        if (!sceneRef.current || parsed.readOnly || fallbackError) return;
        sceneRef.current.setTelemetry(telemetrySnapshot);
    }, [telemetrySnapshot, parsed.readOnly, fallbackError]);

    // Push controlled selection into scene and reset per-asset focus on rack switch
    const prevSelectedUidRef = useRef(activeSelectedUid);
    useEffect(() => {
        if (prevSelectedUidRef.current !== activeSelectedUid) {
            prevSelectedUidRef.current = activeSelectedUid;
            setSelectedAssetId(null);
        }
        if (!sceneRef.current) return;
        sceneRef.current.setSelectedUid(activeSelectedUid || null);
    }, [activeSelectedUid]);

    // Synchronize selectedAssetId (from UI U-slot click or 3D raycast) with 3D server chassis pull-out
    useEffect(() => {
        if (!sceneRef.current || typeof sceneRef.current.setSelectedAssetId !== 'function') return;
        sceneRef.current.setSelectedAssetId(selectedAssetId || null);
    }, [selectedAssetId]);

    // Setup per-instance pointer/touch/wheel gesture state machine
    useEffect(() => {
        const controller = createViewportGestureController({
            onInteractionStart: () => {
                if (sceneRef.current) sceneRef.current.onInteractionStart();
            },
            onOrbitDelta: (dx, dy) => {
                if (sceneRef.current) sceneRef.current.applyOrbitDelta(dx, dy);
            },
            onZoomFactor: (factor) => {
                if (sceneRef.current) sceneRef.current.applyZoomFactor(factor);
            },
            onTapPoint: (clientX, clientY) => {
                if (!sceneRef.current || !stageMountRef.current) return;
                const cornerRects = (p00Ref.current && p10Ref.current && p01Ref.current)
                    ? {
                        p00: p00Ref.current.getBoundingClientRect(),
                        p10: p10Ref.current.getBoundingClientRect(),
                        p01: p01Ref.current.getBoundingClientRect(),
                    }
                    : null;
                const fallbackRect = stageMountRef.current.getBoundingClientRect();
                const norm = resolveLocalNormalizedPoint(clientX, clientY, cornerRects, fallbackRect);
                if (norm.inside) {
                    sceneRef.current.pickAtNormalized(norm.u, norm.v);
                }
            },
            onInteractionEnd: () => {
                if (sceneRef.current) sceneRef.current.onInteractionEnd();
            },
        });
        gestureRef.current = controller;
        return () => {
            gestureRef.current = null;
            controller.dispose();
        };
    }, []);

    // Close area-alarm popover, asset detail, or cabinet detail card on Escape
    const handleKeyDown = (event) => {
        if (event.key === 'Escape' && !editorMode) {
            if (stripPopoverOpen) {
                event.stopPropagation();
                setStripPopoverOpen(false);
                return;
            }
            if (activeSelectedUid) {
                event.stopPropagation();
                if (selectedAssetId) {
                    setSelectedAssetId(null);
                } else {
                    updateSelection(null);
                }
            }
        }
    };

    const handleRetry3D = () => {
        setFallbackError('');
        setRetryCount((n) => n + 1);
    };

    const handleLocateInside = (uid) => {
        if (sceneRef.current) {
            sceneRef.current.focusDevice(uid, { enterInside: true });
        }
    };

    const handleExitInside = () => {
        if (sceneRef.current) {
            sceneRef.current.exitInsideView();
        }
    };

    const bgMode = parsed.draft && parsed.draft.appearance ? parsed.draft.appearance.background : 'light';
    const isTransparent = bgMode === 'transparent';
    const isDarkBlue = bgMode === 'darkBlue';
    const bgClass = isTransparent ? ' is-transparent' : (isDarkBlue ? ' is-dark-blue' : '');
    const selectedDevice = activeSelectedUid && layout.allByUid[activeSelectedUid] && layout.allByUid[activeSelectedUid].visible
        ? layout.allByUid[activeSelectedUid]
        : null;
    const selectedNeighbors = selectedDevice ? layout.neighborsByUid[selectedDevice.uid] : null;
    const alarmUidSet = useMemo(
        () => new Set(Array.isArray(telemetrySnapshot.alarmUids) ? telemetrySnapshot.alarmUids : []),
        [telemetrySnapshot.alarmUids]
    );

    const cfgLightStrip = useMemo(
        () => normalizeAlarmLightStripConfig(parsed.draft && parsed.draft.alarmLightStrip),
        [parsed.draft]
    );
    const effectiveLightStrip = useMemo(() => {
        if (!cfgLightStrip || !cfgLightStrip.enabled) return null;
        if (telemetrySnapshot && telemetrySnapshot.lightStrip && telemetrySnapshot.lightStrip.enabled) {
            return telemetrySnapshot.lightStrip;
        }
        return {
            enabled: true,
            hasAreaBinding: cfgLightStrip.areaIds.length > 0,
            areaIds: cfgLightStrip.areaIds,
            areaLabel: formatLightStripAreaSummary(cfgLightStrip),
            normalColor: cfgLightStrip.normalColor,
            pulseAnimation: cfgLightStrip.pulseAnimation,
            isAlarm: false,
            alarmCount: 0,
            maxLevel: 0,
            levelName: '',
            colorHex: cfgLightStrip.normalColor,
            pulseHz: 0,
            alarms: [],
        };
    }, [cfgLightStrip, telemetrySnapshot]);

    useEffect(() => {
        if (!effectiveLightStrip && stripPopoverOpen) {
            setStripPopoverOpen(false);
        }
    }, [effectiveLightStrip, stripPopoverOpen]);

    const cfgThermal = useMemo(
        () => normalizeThermalOverlayConfig(parsed.draft && parsed.draft.thermalOverlay),
        [parsed.draft]
    );
    const [thermalState, setThermalState] = useState(() => ({
        enabled: cfgThermal.enabled,
        showHeatmap: cfgThermal.showHeatmap,
        showAirflow: cfgThermal.showAirflow,
    }));

    useEffect(() => {
        setThermalState({
            enabled: cfgThermal.enabled,
            showHeatmap: cfgThermal.showHeatmap,
            showAirflow: cfgThermal.showAirflow,
        });
    }, [cfgThermal.enabled, cfgThermal.showHeatmap, cfgThermal.showAirflow]);

    useEffect(() => {
        if (sceneRef.current && typeof sceneRef.current.setThermalOverlay === 'function') {
            sceneRef.current.setThermalOverlay(thermalState);
        }
    }, [thermalState, sceneState.ready]);

    const leftSlotValues = cfgAssetOverlay.showLeft
        ? [cfgAssetOverlay.slots.leftTop, cfgAssetOverlay.slots.leftMid, cfgAssetOverlay.slots.leftBottom]
        : ['none', 'none', 'none'];
    const rightSlotValues = cfgAssetOverlay.showRight
        ? [cfgAssetOverlay.slots.rightTop, cfgAssetOverlay.slots.rightMid, cfgAssetOverlay.slots.rightBottom]
        : ['none', 'none', 'none'];
    const hasTopSlot = cfgAssetOverlay.showTop && cfgAssetOverlay.topKind !== 'none';
    const hasLeftColumn = leftSlotValues.some((v) => v && v !== 'none');
    const hasRightColumn = rightSlotValues.some((v) => v && v !== 'none');

    const cockpitLayoutMode = (!editorMode && cfgAssetOverlay.enabled && !panelsHidden)
        ? ((hasLeftColumn || hasRightColumn) ? 'sidePanels' : (hasTopSlot ? 'topOnly' : 'none'))
        : 'none';
    useEffect(() => {
        if (sceneRef.current && typeof sceneRef.current.setCockpitPanelsVisible === 'function') {
            sceneRef.current.setCockpitPanelsVisible(cockpitLayoutMode);
        }
    }, [cockpitLayoutMode, sceneState.ready]);

    const effectiveThermalField = useMemo(() => (
        (telemetrySnapshot && telemetrySnapshot.thermal)
        || buildThermalFieldFromSnapshot(parsed.draft, (telemetrySnapshot && telemetrySnapshot.byUid) || {})
    ), [parsed.draft, telemetrySnapshot]);

    if (parsed.readOnly) {
        return (
            <div
                ref={rootRef}
                className={`mm3d-viewport${bgClass}`}
                style={width && height ? { width, height } : undefined}
            >
                <div className="mm3d-readonly-screen" role="status">
                    <strong>{String((parsed.draft && parsed.draft.name) || t('microModule3D.title'))}</strong>
                    <p>{t('microModule3D.readOnlyVersionNotice').replace('{version}', String(parsed.unknownVersion))}</p>
                </div>
            </div>
        );
    }

    const statsSubtitle = sceneState.viewMode === 'top'
        ? t('microModule3D.viewTop')
        : (sceneState.viewMode === 'inside'
            ? t('microModule3D.viewInside')
            : t('microModule3D.summaryStats')
                .replace('{it}', String(layout.stats.it))
                .replace('{cooling}', String(layout.stats.cooling))
                .replace('{power}', String(layout.stats.power)));

    const sidePanelWidth = Math.round(Math.min(444, Math.max(280, measuredSize.w * 0.23)));
    const overlayInsets = (cfgAssetOverlay.enabled && !panelsHidden)
        ? {
            left: hasLeftColumn ? sidePanelWidth + 28 : 16,
            right: hasRightColumn ? sidePanelWidth + 28 : 16,
            top: hasTopSlot ? 136 : 14,
        }
        : { left: 16, right: 16, top: 14 };

    const renderCockpitSlot = (slotValue, slotKey) => {
        if (!slotValue || slotValue === 'none') {
            return <div key={slotKey} className="mm3d-cockpit-card-slot is-empty" />;
        }
        if (slotValue.startsWith('dcim:')) {
            const dcimKind = slotValue.slice(5);
            return (
                <div key={slotKey} className="mm3d-cockpit-card-slot">
                    <DcimCockpitCard
                        kind={dcimKind}
                        slotConfig={cfgAssetOverlay.slotConfigs && cfgAssetOverlay.slotConfigs[slotKey]}
                        layout={layout}
                        telemetrySnapshot={telemetrySnapshot}
                        effectiveLightStrip={effectiveLightStrip}
                        effectiveThermalField={effectiveThermalField}
                        onFocusDevice={(uid) => {
                            if (sceneRef.current && typeof sceneRef.current.focusDevice === 'function') {
                                sceneRef.current.focusDevice(uid, { enterInside: false });
                            }
                        }}
                    />
                </div>
            );
        }
        if (slotValue.startsWith('asset:')) {
            const assetKind = slotValue.slice(6);
            const isCab = ['cabinetRank', 'columnCapacity', 'cabinetPower', 'cabinetWeight'].includes(assetKind);
            return (
                <div key={slotKey} className="mm3d-cockpit-card-slot">
                    <AssetCapacityChart
                        designMode={editorMode}
                        kind={assetKind}
                        config={isCab ? { capacityScaleVersion: 2, includeAllCabinets: true } : { capacityScaleVersion: 2 }}
                        width="100%"
                        height="100%"
                    />
                </div>
            );
        }
        return <div key={slotKey} className="mm3d-cockpit-card-slot is-empty" />;
    };

    return (
        <div
            ref={rootRef}
            tabIndex={0}
            className={`mm3d-viewport${bgClass}${editorMode ? ' is-editor' : ''}`}
            style={width && height ? { width, height } : undefined}
            data-testid="micromodule3d-viewport"
            data-view-mode={sceneState.viewMode}
            onKeyDown={handleKeyDown}
            onBlur={(event) => {
                // A canvas pointerdown can move focus from a toolbar button back to this viewport.
                const next = event.relatedTarget;
                if (next && next.nodeType && event.currentTarget.contains(next)) return;
                if (gestureRef.current) gestureRef.current.handleBlur();
            }}
        >
            {/* Three zero-size corner anchors for CSS-transform / rotated-canvas exact affine inversion */}
            <span ref={p00Ref} className="mm3d-corner-probe is-p00" aria-hidden="true" />
            <span ref={p10Ref} className="mm3d-corner-probe is-p10" aria-hidden="true" />
            <span ref={p01Ref} className="mm3d-corner-probe is-p01" aria-hidden="true" />

            {fallbackError ? (
                <MicroModule3DFallback
                    config={parsed.draft}
                    layout={layout}
                    selectedUid={activeSelectedUid}
                    telemetrySnapshot={telemetrySnapshot}
                    onSelectDevice={updateSelection}
                    onRetry3D={handleRetry3D}
                    showFallbackNotice
                />
            ) : (
                <div
                    ref={stageMountRef}
                    className="mm3d-stage-mount"
                    onPointerDown={(e) => {
                        e.stopPropagation();
                        if (e.currentTarget.setPointerCapture) {
                            try {
                                e.currentTarget.setPointerCapture(e.pointerId);
                            } catch (err) {
                                // Ignore synthetic test events without active pointerId
                            }
                        }
                        if (gestureRef.current) gestureRef.current.handlePointerDown(e);
                    }}
                    onPointerMove={(e) => {
                        e.stopPropagation();
                        if (gestureRef.current) gestureRef.current.handlePointerMove(e);
                    }}
                    onPointerUp={(e) => {
                        e.stopPropagation();
                        if (gestureRef.current) gestureRef.current.handlePointerUp(e);
                    }}
                    onPointerCancel={(e) => {
                        e.stopPropagation();
                        if (gestureRef.current) gestureRef.current.handlePointerCancel(e);
                    }}
                    onWheel={(e) => {
                        e.stopPropagation();
                        if (gestureRef.current) gestureRef.current.handleWheel(e);
                    }}
                    onClick={stopUiEvent}
                />
            )}

            {/* Top HUD header (Preview mode) or Compact View Switcher (Editor mode) */}
            {!editorMode ? (
                <>
                    <div
                        className="mm3d-hud-top"
                        aria-hidden="false"
                        style={{
                            top: `${overlayInsets.top}px`,
                            left: `${overlayInsets.left}px`,
                            right: `${overlayInsets.right}px`,
                        }}
                    >
                        <div className="mm3d-hud-brand">
                            <span className="mm3d-cube-badge">3D</span>
                            <div>
                                <div className="mm3d-hud-title">
                                    <span>{parsed.draft.name || t('microModule3D.defaultModuleName')}</span>
                                    <span className="mm3d-dcim-tag">{t('microModule3D.dcimBadge')}</span>
                                </div>
                                <div className="mm3d-hud-sub">{statsSubtitle}</div>
                            </div>
                        </div>
                        <div className="mm3d-hud-right">
                            {effectiveLightStrip && (
                                <button
                                    type="button"
                                    data-testid="mm3d-lightstrip-hud-pill"
                                    data-alarm={effectiveLightStrip.isAlarm ? 'true' : 'false'}
                                    data-strip-color={effectiveLightStrip.colorHex}
                                    aria-expanded={stripPopoverOpen}
                                    className={`mm3d-lightstrip-hud-pill${effectiveLightStrip.isAlarm ? ' is-alarm' : ''}`}
                                    style={{
                                        borderColor: effectiveLightStrip.colorHex,
                                    }}
                                    onPointerDown={stopUiEvent}
                                    onMouseDown={stopUiEvent}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setStripPopoverOpen((prev) => !prev);
                                    }}
                                >
                                    <span
                                        className="mm3d-lightstrip-hud-dot"
                                        style={{
                                            background: effectiveLightStrip.colorHex,
                                            boxShadow: `0 0 8px ${effectiveLightStrip.colorHex}`,
                                        }}
                                    />
                                    <span>
                                        {effectiveLightStrip.isAlarm
                                            ? t('microModule3D.lightStripHudAlarm')
                                                .replace('{area}', effectiveLightStrip.areaLabel)
                                                .replace('{level}', effectiveLightStrip.levelName)
                                                .replace('{count}', String(effectiveLightStrip.alarmCount))
                                            : t('microModule3D.lightStripHudNormal')
                                                .replace('{area}', effectiveLightStrip.areaLabel)}
                                    </span>
                                </button>
                            )}
                            <div className="mm3d-hud-badge">
                                <span className={`mm3d-live-dot${sceneState.isRotating ? ' is-rotating' : ''}`} />
                                <span>{t('microModule3D.previewModeBadge')}</span>
                            </div>
                        </div>
                    </div>

                    {effectiveLightStrip && stripPopoverOpen && (
                        <div
                            className={`mm3d-lightstrip-popover${effectiveLightStrip.isAlarm ? ' is-alarm' : ''}`}
                            data-testid="mm3d-lightstrip-popover"
                            role="dialog"
                            aria-label={t('microModule3D.lightStripSection')}
                            style={{
                                top: `${overlayInsets.top + 38}px`,
                                ...((isDarkBlue || isTransparent)
                                    ? { left: `${overlayInsets.left}px`, right: 'auto' }
                                    : { right: `${overlayInsets.right}px` }),
                            }}
                            onPointerDown={stopUiEvent}
                            onMouseDown={stopUiEvent}
                            onWheel={stopUiEvent}
                            onClick={stopUiEvent}
                        >
                            <div className="mm3d-lightstrip-popover-head">
                                <div className="mm3d-lightstrip-popover-title">
                                    <span
                                        className="mm3d-lightstrip-hud-dot"
                                        style={{
                                            background: effectiveLightStrip.colorHex,
                                            boxShadow: `0 0 8px ${effectiveLightStrip.colorHex}`,
                                        }}
                                    />
                                    <span>
                                        {t('microModule3D.lightStripPopoverTitle')
                                            .replace('{area}', effectiveLightStrip.areaLabel)
                                            .replace('{count}', String(effectiveLightStrip.alarmCount))}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="mm3d-detail-close"
                                    aria-label={t('microModule3D.close')}
                                    onClick={() => setStripPopoverOpen(false)}
                                >
                                    {'\u00d7'}
                                </button>
                            </div>
                            <div className="mm3d-lightstrip-popover-body">
                                {effectiveLightStrip.alarms.length === 0 ? (
                                    <div className="mm3d-lightstrip-empty" data-testid="mm3d-lightstrip-popover-empty">
                                        {t('microModule3D.lightStripPopoverEmpty')}
                                    </div>
                                ) : (
                                    effectiveLightStrip.alarms.map((al) => {
                                        const canLocate = Boolean(
                                            al.matchedUid
                                            && layout.allByUid[al.matchedUid]
                                            && layout.allByUid[al.matchedUid].visible
                                        );
                                        return (
                                            <div
                                                key={al.id}
                                                className="mm3d-lightstrip-alarm-card"
                                                data-testid="mm3d-lightstrip-alarm-item"
                                            >
                                                <div className="mm3d-lightstrip-alarm-top">
                                                    <span
                                                        className="mm3d-lightstrip-level-tag"
                                                        style={{ background: al.colorHex }}
                                                    >
                                                        {`Lv${al.level} \u00b7 ${al.levelName}`}
                                                    </span>
                                                    {canLocate && (
                                                        <button
                                                            type="button"
                                                            className="mm3d-lightstrip-locate-btn"
                                                            data-testid={`mm3d-locate-alarm-${al.matchedUid}`}
                                                            onClick={() => {
                                                                setStripPopoverOpen(false);
                                                                updateSelection(al.matchedUid);
                                                                if (!fallbackError && sceneRef.current) {
                                                                    sceneRef.current.focusDevice(al.matchedUid, {
                                                                        enterInside: layout.rowMode === 'double',
                                                                    });
                                                                }
                                                            }}
                                                        >
                                                            {t('microModule3D.lightStripLocateDevice')}
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="mm3d-lightstrip-alarm-dev">
                                                    <span>
                                                        {al.matchedCode
                                                            ? `[${al.matchedCode}] ${al.deviceName}`
                                                            : al.deviceName}
                                                    </span>
                                                    {al.areaName && (
                                                        <span className="mm3d-lightstrip-alarm-area">
                                                            {al.areaName}
                                                        </span>
                                                    )}
                                                </div>
                                                {al.message && (
                                                    <div className="mm3d-lightstrip-alarm-msg">{al.message}</div>
                                                )}
                                                {al.time && (
                                                    <div className="mm3d-lightstrip-alarm-time">{al.time}</div>
                                                )}
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    )}
                </>
            ) : (
                <div
                    className="mm3d-editor-overlay-bar"
                    onPointerDown={stopUiEvent}
                    onMouseDown={stopUiEvent}
                    onClick={stopUiEvent}
                >
                    <button
                        type="button"
                        className={`mm3d-seg-btn${sceneState.viewMode === 'orbit' ? ' is-active' : ''}`}
                        onClick={() => sceneRef.current && sceneRef.current.setViewMode('orbit')}
                    >
                        {t('microModule3D.view3d')}
                    </button>
                    <button
                        type="button"
                        className={`mm3d-seg-btn${sceneState.viewMode === 'top' ? ' is-active' : ''}`}
                        onClick={() => sceneRef.current && sceneRef.current.setViewMode('top')}
                    >
                        {t('microModule3D.viewTopShort')}
                    </button>
                    {layout.rowMode === 'double' && (
                        <button
                            type="button"
                            className={`mm3d-seg-btn${sceneState.viewMode === 'inside' ? ' is-active' : ''}`}
                            onClick={() => (
                                sceneState.viewMode === 'inside'
                                    ? handleExitInside()
                                    : (sceneRef.current && sceneRef.current.setViewMode('inside'))
                            )}
                        >
                            {t('microModule3D.viewInside')}
                        </button>
                    )}
                    <button
                        type="button"
                        className="mm3d-icon-btn"
                        title={t('microModule3D.resetView')}
                        aria-label={t('microModule3D.resetView')}
                        onClick={() => sceneRef.current && sceneRef.current.reset()}
                    >
                        {'\u21bb'}
                    </button>
                </div>
            )}

            {/* Top View Center Aisle Badge + Quick Device Selector Strip for occluded rear racks */}
            {!fallbackError && sceneState.viewMode === 'top' && (
                <>
                    <div className="mm3d-top-aisle-pill" aria-hidden="true">
                        {layout.rowMode === 'double'
                            ? t('microModule3D.aisleBadge').replace('{width}', layout.aisleWidthMm.toLocaleString())
                            : t('microModule3D.singleRowBadge')}
                    </div>
                    {!editorMode && (
                        <div
                            className="mm3d-top-quick-picker"
                            onPointerDown={stopUiEvent}
                            onMouseDown={stopUiEvent}
                            onClick={stopUiEvent}
                        >
                            {(layout.rowMode === 'double' ? ['B', 'A'] : ['A']).map((rk) => (
                                <div key={rk} className="mm3d-top-quick-row">
                                    <span className="mm3d-top-quick-tag">
                                        {rk === 'B' ? t('microModule3D.rowB') : t('microModule3D.rowA')}
                                    </span>
                                    {layout.rows[rk].items.filter((it) => it.type !== 'blank').map((it) => {
                                        const isChipAlarm = alarmUidSet.has(it.uid);
                                        const chipAlarmMeta = isChipAlarm
                                            ? ((telemetrySnapshot.alarmByUid && telemetrySnapshot.alarmByUid[it.uid])
                                                || { maxLevel: 4, colorHex: '#ef4444' })
                                            : null;
                                        return (
                                            <button
                                                key={it.uid}
                                                type="button"
                                                data-alarm-level={chipAlarmMeta ? String(chipAlarmMeta.maxLevel) : undefined}
                                                style={chipAlarmMeta ? {
                                                    '--mm3d-chip-alarm-color': chipAlarmMeta.colorHex,
                                                    borderColor: chipAlarmMeta.colorHex,
                                                } : undefined}
                                                className={`mm3d-top-chip is-${it.type}${activeSelectedUid === it.uid ? ' is-selected' : ''}${isChipAlarm ? ' is-alarm' : ''}`}
                                                onClick={() => updateSelection(it.uid)}
                                            >
                                                {chipAlarmMeta && (
                                                    <span
                                                        className="mm3d-top-chip-beacon"
                                                        style={{ backgroundColor: chipAlarmMeta.colorHex }}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                {it.code}
                                            </button>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}

            {/* Single-device detail card & angled leader polyline in Preview mode */}
            {!editorMode && selectedDevice && (
                <MicroModule3DDetails
                    device={selectedDevice}
                    neighbors={selectedNeighbors}
                    anchor={fallbackError ? null : anchor}
                    viewportWidth={measuredSize.w}
                    viewportHeight={measuredSize.h}
                    viewMode={fallbackError ? 'fallback' : sceneState.viewMode}
                    telemetrySnapshot={telemetrySnapshot}
                    selectedAssetId={selectedAssetId}
                    onSelectAsset={setSelectedAssetId}
                    onClose={() => updateSelection(null)}
                    onLocateInside={!fallbackError && layout.rowMode === 'double' ? handleLocateInside : null}
                    onExitInside={!fallbackError && sceneState.viewMode === 'inside' ? handleExitInside : null}
                    overlayInsets={overlayInsets}
                />
            )}

            {/* Floating Cold-Aisle Thermal Heatmap & 3D Airflow Legend HUD */}
            {!editorMode && !fallbackError && thermalState.enabled && (
                <div
                    className="mm3d-thermal-legend"
                    data-testid="mm3d-thermal-legend"
                    style={{ left: `${overlayInsets.left}px` }}
                    onPointerDown={stopUiEvent}
                    onMouseDown={stopUiEvent}
                    onClick={stopUiEvent}
                >
                    <div className="mm3d-thermal-legend-head">
                        <span>{t('microModule3D.thermalLegendTitle')}</span>
                        <span className="mm3d-thermal-source-tag">
                            {effectiveThermalField.sourceMode === 'live'
                                ? t('microModule3D.thermalSourceLive')
                                : t('microModule3D.thermalSourceSimulated')}
                        </span>
                    </div>
                    <div className="mm3d-thermal-bar" aria-hidden="true" />
                    <div className="mm3d-thermal-scale-row">
                        <span>{`${cfgThermal.minTempC}\u00b0C`}</span>
                        <span>{`${Math.round((cfgThermal.minTempC + cfgThermal.maxTempC) * 5) / 10}\u00b0C`}</span>
                        <span>{`${cfgThermal.maxTempC}\u00b0C`}</span>
                    </div>
                    <div className="mm3d-thermal-stats-row">
                        <span>{`${t('microModule3D.thermalAvgLabel')} ${effectiveThermalField.avgTempC}\u00b0C`}</span>
                        <span>{`${t('microModule3D.thermalMaxLabel')} ${effectiveThermalField.peakTempC}\u00b0C`}</span>
                    </div>
                    <div className="mm3d-thermal-toggles">
                        <button
                            type="button"
                            className={`mm3d-thermal-chip${thermalState.showHeatmap ? ' is-active' : ''}`}
                            aria-pressed={thermalState.showHeatmap}
                            onClick={() => setThermalState((prev) => ({
                                ...prev,
                                showHeatmap: !prev.showHeatmap,
                                enabled: !prev.showHeatmap || prev.showAirflow,
                            }))}
                        >
                            {t('microModule3D.thermalShowHeatmap')}
                        </button>
                        <button
                            type="button"
                            className={`mm3d-thermal-chip${thermalState.showAirflow ? ' is-active' : ''}`}
                            aria-pressed={thermalState.showAirflow}
                            onClick={() => setThermalState((prev) => ({
                                ...prev,
                                showAirflow: !prev.showAirflow,
                                enabled: prev.showHeatmap || !prev.showAirflow,
                            }))}
                        >
                            {t('microModule3D.thermalShowAirflow')}
                        </button>
                    </div>
                </div>
            )}

            {/* Integrated Cockpit Floating Overlay (Customizable Asset & DCIM Panels) */}
            {(!editorMode || showCockpitPreview) && !fallbackError && cfgAssetOverlay.enabled && (
                <Suspense fallback={null}>
                    <div
                        className={`mm3d-cockpit-overlay${(!editorMode && panelsHidden) ? ' is-hidden' : ''}${editorMode ? ' is-editor-preview' : ''}`}
                        data-testid="mm3d-cockpit-overlay"
                    >
                        {hasTopSlot && (
                            <div
                                className={`mm3d-cockpit-top${(!hasLeftColumn && !hasRightColumn) ? ' is-top-only' : ''}`}
                                style={(!hasLeftColumn || !hasRightColumn) && (hasLeftColumn || hasRightColumn) ? {
                                    left: hasLeftColumn ? '24.5%' : '14px',
                                    right: hasRightColumn ? '24.5%' : '14px',
                                } : undefined}
                                onPointerDown={stopUiEvent}
                                onMouseDown={stopUiEvent}
                                onWheel={stopUiEvent}
                                onClick={stopUiEvent}
                            >
                                {cfgAssetOverlay.topKind === 'assetKpi' ? (
                                    <AssetKpiStrip designMode={editorMode} width="100%" height="100%" />
                                ) : (
                                    <DcimKpiStrip
                                        topKind={cfgAssetOverlay.topKind}
                                        topBindings={cfgAssetOverlay.topBindings}
                                        moduleName={parsed.draft && parsed.draft.name}
                                        layout={layout}
                                        telemetrySnapshot={telemetrySnapshot}
                                        effectiveLightStrip={effectiveLightStrip}
                                        effectiveThermalField={effectiveThermalField}
                                    />
                                )}
                            </div>
                        )}
                        {hasLeftColumn && (
                            <div
                                className="mm3d-cockpit-side is-left"
                                onPointerDown={stopUiEvent}
                                onMouseDown={stopUiEvent}
                                onWheel={stopUiEvent}
                                onClick={stopUiEvent}
                            >
                                {renderCockpitSlot(cfgAssetOverlay.slots.leftTop, 'leftTop')}
                                {renderCockpitSlot(cfgAssetOverlay.slots.leftMid, 'leftMid')}
                                {renderCockpitSlot(cfgAssetOverlay.slots.leftBottom, 'leftBottom')}
                            </div>
                        )}
                        {hasRightColumn && (
                            <div
                                className="mm3d-cockpit-side is-right"
                                onPointerDown={stopUiEvent}
                                onMouseDown={stopUiEvent}
                                onWheel={stopUiEvent}
                                onClick={stopUiEvent}
                            >
                                {renderCockpitSlot(cfgAssetOverlay.slots.rightTop, 'rightTop')}
                                {renderCockpitSlot(cfgAssetOverlay.slots.rightMid, 'rightMid')}
                                {renderCockpitSlot(cfgAssetOverlay.slots.rightBottom, 'rightBottom')}
                            </div>
                        )}
                    </div>
                </Suspense>
            )}

            {/* Floating Command Control Panel above Bottom Control Bar */}
            {!editorMode && !fallbackError && cfgCommandControl.enabled && commandPanelOpen && (
                <div
                    className="mm3d-cmd-panel"
                    data-testid="mm3d-command-control-panel"
                    role="dialog"
                    aria-label={cfgCommandControl.title || t('microModule3D.commandControlBtn')}
                    onPointerDown={stopUiEvent}
                    onMouseDown={stopUiEvent}
                    onWheel={stopUiEvent}
                    onClick={stopUiEvent}
                >
                    <div className="mm3d-cmd-panel-head">
                        <div className="mm3d-cmd-panel-title">
                            <span className="mm3d-cmd-panel-icon">{'\u26a1'}</span>
                            <span>{cfgCommandControl.title || t('microModule3D.commandControlBtn')}</span>
                        </div>
                        <button
                            type="button"
                            className="mm3d-detail-close"
                            aria-label={t('microModule3D.close')}
                            onClick={() => {
                                setCommandPanelOpen(false);
                                setConfirmCmdId('');
                            }}
                        >
                            {'\u00d7'}
                        </button>
                    </div>
                    {cmdFeedback && (
                        <div
                            className={`mm3d-cmd-feedback is-${cmdFeedback.type}`}
                            data-testid="mm3d-command-control-feedback"
                            role="status"
                        >
                            {cmdFeedback.text}
                        </div>
                    )}
                    <div className="mm3d-cmd-panel-body">
                        {groupedControlCommands.length === 0 ? (
                            <div className="mm3d-cmd-empty">{t('microModule3D.commandControlPreviewEmpty')}</div>
                        ) : (
                            groupedControlCommands.map((grp) => (
                                <div key={grp.name} className="mm3d-cmd-group">
                                    {groupedControlCommands.length > 1 && (
                                        <div className="mm3d-cmd-group-title">{grp.name}</div>
                                    )}
                                    <div className="mm3d-cmd-grid">
                                        {grp.items.map((item) => {
                                            const isConfirming = confirmCmdId === item.id;
                                            const isSending = sendingCmdId === item.id;
                                            const btnLabel = item.label || item.commandLabel || item.deviceName;
                                            const subText = item.deviceName && item.commandLabel && btnLabel !== `${item.deviceName} ${item.commandLabel}`
                                                ? `${item.deviceName} \u00b7 ${item.commandLabel}`
                                                : (item.deviceName || item.commandLabel || '');
                                            if (isConfirming) {
                                                return (
                                                    <div
                                                        key={item.id}
                                                        className={`mm3d-cmd-btn is-confirming is-tone-${item.tone || 'primary'}`}
                                                        data-testid={`mm3d-cmd-confirm-${item.id}`}
                                                    >
                                                        <div className="mm3d-cmd-confirm-text">
                                                            {`${t('microModule3D.commandControlConfirmPrompt')} (${btnLabel})`}
                                                        </div>
                                                        <div className="mm3d-cmd-confirm-actions">
                                                            <button
                                                                type="button"
                                                                className="mm3d-cmd-confirm-ok"
                                                                data-testid={`mm3d-cmd-confirm-ok-${item.id}`}
                                                                disabled={Boolean(sendingCmdId)}
                                                                onClick={() => handleDispatchCommand(item)}
                                                            >
                                                                {t('microModule3D.commandControlConfirmOk')}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="mm3d-cmd-confirm-cancel"
                                                                onClick={() => setConfirmCmdId('')}
                                                            >
                                                                {t('microModule3D.commandControlConfirmCancel')}
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            }
                                            return (
                                                <button
                                                    key={item.id}
                                                    type="button"
                                                    data-testid={`mm3d-cmd-exec-${item.id}`}
                                                    disabled={Boolean(sendingCmdId)}
                                                    className={`mm3d-cmd-btn is-tone-${item.tone || 'primary'}${isSending ? ' is-sending' : ''}`}
                                                    onClick={() => {
                                                        if (cfgCommandControl.requireConfirm) {
                                                            setConfirmCmdId(item.id);
                                                        } else {
                                                            handleDispatchCommand(item);
                                                        }
                                                    }}
                                                >
                                                    <span className="mm3d-cmd-btn-label">{btnLabel}</span>
                                                    {subText && <span className="mm3d-cmd-btn-sub">{subText}</span>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}

            {/* Floating Video Monitor Panel above Bottom Control Bar */}
            {!editorMode && !fallbackError && cfgVideoMonitor.enabled && videoPanelOpen && (
                <div
                    className={`mm3d-video-panel${videoPanelExpanded ? ' is-expanded' : ''}`}
                    data-testid="mm3d-video-monitor-panel"
                    role="dialog"
                    aria-label={cfgVideoMonitor.title || t('microModule3D.videoMonitorBtn')}
                    onPointerDown={stopUiEvent}
                    onMouseDown={stopUiEvent}
                    onWheel={stopUiEvent}
                    onClick={stopUiEvent}
                >
                    <div className="mm3d-cmd-panel-head mm3d-video-panel-head">
                        <div className="mm3d-cmd-panel-title">
                            <span className="mm3d-video-live-dot" aria-hidden="true" />
                            <span>{cfgVideoMonitor.title || t('microModule3D.videoMonitorBtn')}</span>
                            {validVideoChannels.length === 1 && (
                                <span className="mm3d-video-single-tag">
                                    {validVideoChannels[0].label || validVideoChannels[0].channelId}
                                </span>
                            )}
                        </div>
                        <div className="mm3d-video-panel-actions">
                            <button
                                type="button"
                                className="mm3d-video-size-btn"
                                onClick={() => setVideoPanelExpanded((prev) => !prev)}
                            >
                                {videoPanelExpanded
                                    ? t('microModule3D.videoMonitorRestore')
                                    : t('microModule3D.videoMonitorExpand')}
                            </button>
                            <button
                                type="button"
                                className="mm3d-detail-close"
                                aria-label={t('microModule3D.close')}
                                onClick={() => {
                                    setVideoPanelOpen(false);
                                    setVideoPanelExpanded(false);
                                }}
                            >
                                {'\u00d7'}
                            </button>
                        </div>
                    </div>
                    {validVideoChannels.length > 1 && (
                        <div className="mm3d-video-channel-bar" data-testid="mm3d-video-channel-bar">
                            {validVideoChannels.map((ch, idx) => {
                                const isActive = activeVideoChannelId === ch.channelId
                                    || (activeVideoChannelId === '__all__' && idx === 0);
                                return (
                                    <button
                                        key={ch.id}
                                        type="button"
                                        data-testid={`mm3d-video-ch-${ch.id}`}
                                        className={`mm3d-video-ch-chip${isActive ? ' is-active' : ''}`}
                                        onClick={() => setActiveVideoChannelId(ch.channelId)}
                                    >
                                        {ch.label || ch.channelId}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    <div className="mm3d-video-panel-body">
                        {!activeVideoUrl ? (
                            <div className="mm3d-cmd-empty">{t('microModule3D.videoMonitorPreviewEmpty')}</div>
                        ) : (
                            <iframe
                                key={activeVideoUrl}
                                title={cfgVideoMonitor.title || t('microModule3D.videoMonitorBtn')}
                                data-testid="mm3d-video-monitor-iframe"
                                className="mm3d-video-iframe"
                                src={activeVideoUrl}
                                frameBorder="0"
                                allowFullScreen
                                onLoad={handleVideoIframeLoad}
                            />
                        )}
                    </div>
                </div>
            )}

            {/* Preview Floating Bottom Control Pill */}
            {!editorMode && !fallbackError && (
                <div
                    className="mm3d-control-bar"
                    onPointerDown={stopUiEvent}
                    onMouseDown={stopUiEvent}
                    onClick={stopUiEvent}
                >
                    <button
                        type="button"
                        className={`mm3d-ctrl-btn${sceneState.autoRotateEnabled ? ' is-active' : ''}`}
                        aria-pressed={sceneState.autoRotateEnabled}
                        onClick={() => (
                            sceneRef.current
                            && sceneRef.current.setAutoRotatePreference(!sceneState.autoRotateEnabled)
                        )}
                    >
                        <span>⟳</span>
                        <span>{t('microModule3D.autoRotate')}</span>
                    </button>
                    <button
                        type="button"
                        className={`mm3d-ctrl-btn${sceneState.viewMode === 'orbit' ? ' is-active' : ''}`}
                        onClick={() => sceneRef.current && sceneRef.current.setViewMode('orbit')}
                    >
                        {t('microModule3D.viewOverview')}
                    </button>
                    <button
                        type="button"
                        className={`mm3d-ctrl-btn${sceneState.viewMode === 'top' ? ' is-active' : ''}`}
                        onClick={() => sceneRef.current && sceneRef.current.setViewMode('top')}
                    >
                        {t('microModule3D.viewTop')}
                    </button>
                    {layout.rowMode === 'double' && (
                        <button
                            type="button"
                            className={`mm3d-ctrl-btn${sceneState.viewMode === 'inside' ? ' is-active' : ''}`}
                            onClick={() => (
                                sceneState.viewMode === 'inside'
                                    ? handleExitInside()
                                    : (sceneRef.current && sceneRef.current.setViewMode('inside'))
                            )}
                        >
                            {t('microModule3D.viewInside')}
                        </button>
                    )}
                    <button
                        type="button"
                        data-testid="mm3d-thermal-toggle-btn"
                        className={`mm3d-ctrl-btn${thermalState.enabled ? ' is-active' : ''}`}
                        aria-pressed={thermalState.enabled}
                        onClick={() => setThermalState((prev) => ({
                            enabled: !prev.enabled,
                            showHeatmap: !prev.enabled ? true : prev.showHeatmap,
                            showAirflow: !prev.enabled ? true : prev.showAirflow,
                        }))}
                    >
                        {t('microModule3D.thermalToggleBtn')}
                    </button>
                    {cfgCommandControl.enabled && (
                        <button
                            type="button"
                            data-testid="mm3d-command-control-btn"
                            className={`mm3d-ctrl-btn${commandPanelOpen ? ' is-active' : ''}`}
                            aria-pressed={commandPanelOpen}
                            onClick={() => {
                                setCommandPanelOpen((prev) => {
                                    const next = !prev;
                                    if (next) setVideoPanelOpen(false);
                                    return next;
                                });
                                setConfirmCmdId('');
                            }}
                        >
                            <span>{'\u26a1'}</span>
                            <span>{t('microModule3D.commandControlBtn')}</span>
                        </button>
                    )}
                    {cfgVideoMonitor.enabled && (
                        <button
                            type="button"
                            data-testid="mm3d-video-monitor-btn"
                            className={`mm3d-ctrl-btn${videoPanelOpen ? ' is-active' : ''}`}
                            aria-pressed={videoPanelOpen}
                            onClick={() => {
                                setVideoPanelOpen((prev) => {
                                    const next = !prev;
                                    if (next) {
                                        setCommandPanelOpen(false);
                                        setConfirmCmdId('');
                                        setActiveVideoChannelId('__all__');
                                    }
                                    return next;
                                });
                            }}
                        >
                            <span>{'\ud83c\udfa5'}</span>
                            <span>{t('microModule3D.videoMonitorBtn')}</span>
                        </button>
                    )}
                    {cfgAssetOverlay.enabled && (
                        <button
                            type="button"
                            data-testid="mm3d-toggle-panels-btn"
                            className={`mm3d-ctrl-btn${panelsHidden ? ' is-active' : ''}`}
                            aria-pressed={panelsHidden}
                            onClick={() => setPanelsHidden((prev) => !prev)}
                        >
                            <span>{panelsHidden ? '⊞' : '⊡'}</span>
                            <span>{panelsHidden ? t('microModule3D.showPanels') : t('microModule3D.hidePanels')}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        className="mm3d-ctrl-btn"
                        onClick={() => sceneRef.current && sceneRef.current.reset()}
                    >
                        <span>↺</span>
                        <span>{t('microModule3D.resetView')}</span>
                    </button>
                </div>
            )}

            {!editorMode && !fallbackError && measuredSize.w >= 680 && (
                <div className="mm3d-gesture-hint" aria-hidden="true">
                    {t('microModule3D.dragHint')}
                </div>
            )}
        </div>
    );
}
