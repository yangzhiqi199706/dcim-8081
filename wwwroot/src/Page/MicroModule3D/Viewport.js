import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';
import { isFrameActive, subscribeFrameActivity } from '../frameActivity';
import { parseMicroModule3DSource } from './model';
import { computeMicroModuleLayout } from './layout';
import { createViewportGestureController, resolveLocalNormalizedPoint } from './controls';
import { createMicroModuleScene } from './scene';
import {
    buildThermalFieldFromSnapshot,
    countMicroModuleBindings,
    formatLightStripAreaSummary,
    normalizeAlarmLightStripConfig,
    normalizeThermalOverlayConfig,
    useMicroModuleTelemetry,
} from './telemetry';
import MicroModule3DDetails from './Details';
import MicroModule3DFallback from './Fallback';
import './styles.css';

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
    const isTransparent = parsed.draft && parsed.draft.appearance && parsed.draft.appearance.background === 'transparent';

    if (parsed.readOnly) {
        return (
            <div
                className={`mm3d-canvas-card${isTransparent ? ' is-transparent' : ''}`}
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
            className={`mm3d-canvas-card${isTransparent ? ' is-transparent' : ''}`}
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

    // Push config updates into existing scene without recreating WebGL context
    useEffect(() => {
        if (!sceneRef.current || parsed.readOnly) return;
        sceneRef.current.setConfig(parsed.draft, { preserveCamera: editorMode });
    }, [parsed.draft, parsed.readOnly, editorMode]);

    // Push live telemetry & cabinet asset overlays into existing scene without rebuilding cabinet meshes
    useEffect(() => {
        if (!sceneRef.current || parsed.readOnly) return;
        sceneRef.current.setTelemetry(telemetrySnapshot);
    }, [telemetrySnapshot, parsed.readOnly]);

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

    const isTransparent = parsed.draft && parsed.draft.appearance && parsed.draft.appearance.background === 'transparent';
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

    const effectiveThermalField = useMemo(() => (
        (telemetrySnapshot && telemetrySnapshot.thermal)
        || buildThermalFieldFromSnapshot(parsed.draft, (telemetrySnapshot && telemetrySnapshot.byUid) || {})
    ), [parsed.draft, telemetrySnapshot]);

    if (parsed.readOnly) {
        return (
            <div
                ref={rootRef}
                className={`mm3d-viewport${isTransparent ? ' is-transparent' : ''}`}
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

    return (
        <div
            ref={rootRef}
            tabIndex={0}
            className={`mm3d-viewport${isTransparent ? ' is-transparent' : ''}${editorMode ? ' is-editor' : ''}`}
            style={width && height ? { width, height } : undefined}
            data-testid="micromodule3d-viewport"
            data-view-mode={sceneState.viewMode}
            onKeyDown={handleKeyDown}
            onBlur={() => {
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
                    <div className="mm3d-hud-top" aria-hidden="false">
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
                />
            )}

            {/* Floating Cold-Aisle Thermal Heatmap & 3D Airflow Legend HUD */}
            {!editorMode && !fallbackError && thermalState.enabled && (
                <div
                    className="mm3d-thermal-legend"
                    data-testid="mm3d-thermal-legend"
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
