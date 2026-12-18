import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';
import { isFrameActive, subscribeFrameActivity } from '../frameActivity';
import { parseMicroModule3DSource } from './model';
import { computeMicroModuleLayout } from './layout';
import { createViewportGestureController, resolveLocalNormalizedPoint } from './controls';
import { createMicroModuleScene } from './scene';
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
            onSelect: (uid) => {
                onSelectRef.current(uid);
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
        if (editorMode) {
            instance.setAutoRotatePreference(false);
        }
        if (activeSelectedUidRef.current) {
            instance.setSelectedUid(activeSelectedUidRef.current);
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

    // Push controlled selection into scene
    useEffect(() => {
        if (!sceneRef.current) return;
        sceneRef.current.setSelectedUid(activeSelectedUid || null);
    }, [activeSelectedUid]);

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

    // Close detail card on Escape when this viewport has focus or active card in preview
    const handleKeyDown = (event) => {
        if (event.key === 'Escape' && activeSelectedUid && !editorMode) {
            event.stopPropagation();
            updateSelection(null);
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
                    <div className="mm3d-hud-badge">
                        <span className={`mm3d-live-dot${sceneState.isRotating ? ' is-rotating' : ''}`} />
                        <span>{t('microModule3D.previewModeBadge')}</span>
                    </div>
                </div>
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
                        ↻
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
                                    {layout.rows[rk].items.filter((it) => it.type !== 'blank').map((it) => (
                                        <button
                                            key={it.uid}
                                            type="button"
                                            className={`mm3d-top-chip is-${it.type}${activeSelectedUid === it.uid ? ' is-selected' : ''}`}
                                            onClick={() => updateSelection(it.uid)}
                                        >
                                            {it.code}
                                        </button>
                                    ))}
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
                    onClose={() => updateSelection(null)}
                    onLocateInside={!fallbackError && layout.rowMode === 'double' ? handleLocateInside : null}
                    onExitInside={!fallbackError && sceneState.viewMode === 'inside' ? handleExitInside : null}
                />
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
