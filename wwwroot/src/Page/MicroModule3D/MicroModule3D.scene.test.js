import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { t } from '../../i18n';
import { applyEndPreset, createDefaultMicroModule3DConfig, swapEndSideScreens } from './model';
import { computeMicroModuleLayout } from './layout';
import { createMicroModuleScene } from './scene';
import MicroModule3DViewport from './Viewport';

const MM_TO_M = 0.001;

const installMock2DCanvasContext = () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function mockGetContext(contextType, ...args) {
        if (contextType === '2d') {
            if (!this.__mock2dCtx) {
                const canvas = this;
                canvas.__drawnTexts = [];
                let currentFont = 'bold 24px Arial';
                const parseFontPx = () => {
                    const m = String(currentFont).match(/(\d+(?:\.\d+)?)px/);
                    return m ? Number(m[1]) : 24;
                };
                const makeGrad = () => ({ addColorStop: () => {} });
                const noop = () => {};
                const baseCtx = {
                    fillStyle: '#000000',
                    strokeStyle: '#000000',
                    lineWidth: 1,
                    globalAlpha: 1,
                    textAlign: 'left',
                    textBaseline: 'alphabetic',
                    get font() {
                        return currentFont;
                    },
                    set font(val) {
                        currentFont = String(val);
                    },
                    createLinearGradient: makeGrad,
                    createRadialGradient: makeGrad,
                    measureText: (str) => ({
                        width: String(str || '').length * parseFontPx() * 0.56,
                    }),
                    fillText: (str, x, y) => {
                        canvas.__drawnTexts.push({
                            text: String(str),
                            font: currentFont,
                            x,
                            y,
                        });
                    },
                };
                this.__mock2dCtx = new Proxy(baseCtx, {
                    get(target, prop) {
                        if (prop in target) {
                            return target[prop];
                        }
                        return noop;
                    },
                });
            }
            return this.__mock2dCtx;
        }
        return originalGetContext ? originalGetContext.call(this, contextType, ...args) : null;
    };
    return () => {
        HTMLCanvasElement.prototype.getContext = originalGetContext;
    };
};

const createHeadlessRendererFactory = () => {
    const renderers = [];
    const factory = () => {
        const domElement = document.createElement('canvas');
        const mockRenderer = {
            domElement,
            renderCalls: 0,
            disposed: false,
            contextLost: false,
            setPixelRatio: () => {},
            setSize: (w, h) => {
                domElement.width = w;
                domElement.height = h;
            },
            render: (sceneObj, camObj) => {
                mockRenderer.renderCalls += 1;
                if (sceneObj) sceneObj.updateMatrixWorld(true);
                if (camObj) camObj.updateMatrixWorld(true);
            },
            forceContextLoss: () => {
                mockRenderer.contextLost = true;
            },
            dispose: () => {
                mockRenderer.disposed = true;
            },
        };
        renderers.push(mockRenderer);
        return mockRenderer;
    };
    factory.renderers = renderers;
    return factory;
};

jest.setTimeout(30000);

const runAsync = (fn) => async () => {
    try {
        await fn();
    } catch (err) {
        process.stderr.write(`\n[SCENE_TEST_ERROR] ${err && err.stack ? err.stack : err}\n`);
        throw err;
    }
};

describe('MicroModule3D real Three.js r128 geometry, raycast occlusion, cutaway, framing, and recovery', () => {
    let restoreCanvas2D = null;
    let host = null;

    beforeEach(() => {
        global.IS_REACT_ACT_ENVIRONMENT = true;
        delete window.__DISABLE_MICROMODULE_WEBGL__;
        restoreCanvas2D = installMock2DCanvasContext();
        host = document.createElement('div');
        document.body.appendChild(host);
    });

    afterEach(() => {
        if (restoreCanvas2D) {
            restoreCanvas2D();
            restoreCanvas2D = null;
        }
        if (host && host.parentNode) {
            host.parentNode.removeChild(host);
        }
        delete window.__DISABLE_MICROMODULE_WEBGL__;
    });

    test('first drag survives control-to-viewport focus transfer but stops on external blur', runAsync(async () => {
        const root = createRoot(host);
        const scene = { current: null };
        const cfg = createDefaultMicroModule3DConfig();
        cfg.view.autoRotate = false;
        try {
            act(() => {
                root.render(<MicroModule3DViewport config={cfg} width={960} height={540}
                    sceneApiRef={scene} rendererFactory={createHeadlessRendererFactory()} />);
            });
            await act(async () => { await scene.current.whenReady(); });
            const viewport = host.querySelector('.mm3d-viewport');
            const button = host.querySelector('.mm3d-control-bar button');
            const mount = host.querySelector('.mm3d-stage-mount');
            const pointer = (type, x) => mount.dispatchEvent(new MouseEvent(type, {
                bubbles: true, clientX: x, clientY: 200, button: 0,
            }));
            const blur = (from, to) => from.dispatchEvent(new FocusEvent('focusout', {
                bubbles: true, relatedTarget: to,
            }));
            const azimuth = () => scene.current.getCameraAngles().azimuthDeg;
            const before = azimuth();
            act(() => {
                pointer('pointerdown', 200);
                blur(button, viewport);
                pointer('pointermove', 250);
            });
            expect(azimuth()).toBe(before - 21);
            act(() => {
                blur(viewport, document.body);
                pointer('pointermove', 300);
                pointer('pointerup', 300);
            });
            expect(azimuth()).toBe(before - 21);
        } finally {
            act(() => { root.unmount(); });
        }
    }));

    test('P1-01: end-door screens, solid panels, and frames occlude cabinets behind them while visible A03 still picks 42 U', runAsync(async () => {
        const cfg = createDefaultMicroModule3DConfig();
        const layout = computeMicroModuleLayout(cfg);
        const rendererFactory = createHeadlessRendererFactory();
        const selections = [];

        const scene = createMicroModuleScene(host, {
            onSelect: (uid) => selections.push(uid),
            rendererFactory,
        });
        scene.resize(960, 540);
        scene.setConfig(cfg);
        await scene.whenReady();

        // Exact audit pixel coordinates on 960x540 default overview (40 deg / 20 deg):
        // Front left screen (589, 326), front right screen (700, 288), front header (656, 236)
        expect(scene.pickAtNormalized(589 / 960, 326 / 540)).toBeNull();
        expect(scene.pickAtNormalized(700 / 960, 288 / 540)).toBeNull();
        expect(scene.pickAtNormalized(656 / 960, 236 / 540)).toBeNull();

        // Also test projected world centers of front left/right/header mounting surfaces directly
        const frontLeftPt = scene.projectWorldPoint(0.056, 1.05, 1.19);
        const frontRightPt = scene.projectWorldPoint(0.056, 1.05, -1.19);
        const frontHeaderPt = scene.projectWorldPoint(0.056, 1.98, 0);
        expect(scene.pickAtNormalized(frontLeftPt.u, frontLeftPt.v)).toBeNull();
        expect(scene.pickAtNormalized(frontRightPt.u, frontRightPt.v)).toBeNull();
        expect(scene.pickAtNormalized(frontHeaderPt.u, frontHeaderPt.v)).toBeNull();

        // Directly visible A03 outer cabinet wall picks d-a03 cleanly
        const a03 = layout.allByUid['d-a03'];
        const a03Outer = scene.projectWorldPoint(
            a03.centerMm.x * MM_TO_M,
            a03.centerMm.y * MM_TO_M,
            (a03.centerMm.z + a03.depthMm / 2) * MM_TO_M
        );
        expect(scene.pickAtNormalized(a03Outer.u, a03Outer.v)).toBe('d-a03');

        // Turn off all front screens (solid metal panels) -> still blocks click-through to A06 / B-PDU
        const closedCfg = createDefaultMicroModule3DConfig();
        closedCfg.ends.front = {
            left: { kind: 'none' },
            right: { kind: 'none' },
            header: { kind: 'none' },
        };
        scene.setConfig(closedCfg, { preserveCamera: true });
        expect(scene.pickAtNormalized(589 / 960, 326 / 540)).toBeNull();
        expect(scene.pickAtNormalized(700 / 960, 288 / 540)).toBeNull();

        // Rotate to rear end-door (all 'none' solid panels) -> clicking rear solid side panels also returns null
        const curAz = scene.getCameraAngles().azimuthDeg;
        scene.applyOrbitDelta((curAz - (-140)) / 0.42, 0);
        const rearLeftPt = scene.projectWorldPoint(-4.53, 1.05, -1.19);
        const rearRightPt = scene.projectWorldPoint(-4.53, 1.05, 1.19);
        expect(scene.pickAtNormalized(rearLeftPt.u, rearLeftPt.v)).toBeNull();
        expect(scene.pickAtNormalized(rearRightPt.u, rearRightPt.v)).toBeNull();

        // Top view: clicking each of the 16 cabinet roof centers selects the exact device
        scene.setConfig(cfg);
        scene.setViewMode('top');
        const allItems = [...layout.rows.A.items, ...layout.rows.B.items];
        expect(allItems).toHaveLength(16);
        allItems.forEach((item) => {
            const topPt = scene.projectWorldPoint(
                item.centerMm.x * MM_TO_M,
                item.heightMm * MM_TO_M,
                item.centerMm.z * MM_TO_M
            );
            expect(scene.pickAtNormalized(topPt.u, topPt.v)).toBe(item.uid);
        });

        scene.dispose();
    }));

    test('P1-02: inside cutaway never fades target row across 360 deg rotation, keeps B-AC outer face pickable at 180 deg, and fades near end-door so A05 & B06 aisle faces pick', runAsync(async () => {
        const cfg = createDefaultMicroModule3DConfig();
        const layout = computeMicroModuleLayout(cfg);
        const scene = createMicroModuleScene(host, {
            rendererFactory: createHeadlessRendererFactory(),
        });
        scene.resize(960, 540);
        scene.setConfig(cfg);
        await scene.whenReady();

        // Enter inside view focused on B-AC (Row B, Z < 0; initial azimuth = 38 deg on +Z side)
        scene.setViewMode('top');
        scene.focusDevice('d-b-ac', { enterInside: true });
        let stats = scene.getDebugStats();
        expect(stats.viewMode).toBe('inside');
        expect(stats.rowOpacity.B).toBe(1);
        expect(stats.rowOpacity.A).toBeCloseTo(0.2, 2);

        // Rotate horizontally by 180 deg -> camera is now behind Row B (-Z side), so neither row occludes B-AC!
        scene.applyOrbitDelta(-180 / 0.42, 0);
        stats = scene.getDebugStats();
        expect(stats.occludingRow).toBeNull();
        expect(stats.rowOpacity.B).toBe(1);
        expect(stats.rowOpacity.A).toBe(1);

        // Clicking B-AC outer cabinet face center MUST pick d-b-ac (not null!)
        const bAc = layout.allByUid['d-b-ac'];
        const bAcOuterFace = scene.projectWorldPoint(
            bAc.centerMm.x * MM_TO_M,
            bAc.centerMm.y * MM_TO_M,
            (bAc.centerMm.z - bAc.depthMm / 2) * MM_TO_M
        );
        expect(scene.pickAtNormalized(bAcOuterFace.u, bAcOuterFace.v)).toBe('d-b-ac');

        // Rotate continuously through a full 360 deg circle -> B-AC's own row B NEVER drops below 1.0
        for (let step = 0; step < 18; step += 1) {
            scene.applyOrbitDelta(-20 / 0.42, 0);
            const stepStats = scene.getDebugStats();
            expect(stepStats.rowOpacity.B).toBe(1);
            expect(stepStats.selectedUid).toBe('d-b-ac');
            expect(stepStats.selectionChildCount).toBeGreaterThan(0);
        }

        // End-cabinet aisle faces: A05 (Row A, near front end) and B06 (Row B, near front end)
        // Front end-door must fade & stop blocking aisle-side cabinet face centers in inside mode
        scene.focusDevice('d-b06', { enterInside: true });
        expect(scene.getDebugStats().occludingEnds).toContain('front');
        const b06 = layout.allByUid['d-b06'];
        const b06AisleFace = scene.projectWorldPoint(
            b06.centerMm.x * MM_TO_M,
            b06.centerMm.y * MM_TO_M,
            (b06.centerMm.z + b06.depthMm / 2) * MM_TO_M
        );
        expect(scene.pickAtNormalized(b06AisleFace.u, b06AisleFace.v)).toBe('d-b06');

        scene.focusDevice('d-a05', { enterInside: true });
        expect(scene.getDebugStats().occludingEnds).toContain('front');
        const a05 = layout.allByUid['d-a05'];
        const a05AisleFace = scene.projectWorldPoint(
            a05.centerMm.x * MM_TO_M,
            a05.centerMm.y * MM_TO_M,
            (a05.centerMm.z - a05.depthMm / 2) * MM_TO_M
        );
        expect(scene.pickAtNormalized(a05AisleFace.u, a05AisleFace.v)).toBe('d-a05');

        scene.dispose();
    }));

    test('P2-01, P2-02, P2-03, P2-05, P2-06 & Selective Refresh: narrow 360x800 framing, 3x top zoom anchor bounds, distinct long nameplates, pre-selection queue, direct orbit switch, and zero rebuild on resumeDelayMs', runAsync(async () => {
        const cfg = createDefaultMicroModule3DConfig();
        cfg.rows.A[1].code = 'DC01-A-ROW01-01';
        cfg.rows.A[2].code = 'DC01-A-ROW01-02';

        let latestAnchor = null;
        const scene = createMicroModuleScene(host, {
            onAnchorChange: (a) => { latestAnchor = a; },
            rendererFactory: createHeadlessRendererFactory(),
        });

        // P2-06: Call setConfig and setSelectedUid('d-a-pdu') BEFORE async import('three') resolves!
        scene.resize(960, 540);
        scene.setConfig(cfg);
        scene.setSelectedUid('d-a-pdu');
        await scene.whenReady();

        const initStats = scene.getDebugStats();
        expect(initStats.selectedUid).toBe('d-a-pdu');
        expect(initStats.selectionChildCount).toBeGreaterThan(0);
        expect(latestAnchor).toBeTruthy();
        expect(latestAnchor.uid).toBe('d-a-pdu');
        expect(latestAnchor.visible).toBe(true);

        // P2-02: Distinct long codes render distinct full nameplate text without 12-char truncation
        expect(initStats.nameplateTexts['label:it:DC01-A-ROW01-01']).toBe('DC01-A-ROW01-01');
        expect(initStats.nameplateTexts['label:it:DC01-A-ROW01-02']).toBe('DC01-A-ROW01-02');
        expect(initStats.nameplateTexts['label:it:DC01-A-ROW01-01']).not.toBe(
            initStats.nameplateTexts['label:it:DC01-A-ROW01-02']
        );

        // Selective Refresh: changing only view.resumeDelayMs (5000 -> 4000) rebuilds 0 meshes and draws 0 textures
        const buildsBefore = initStats.structureBuildCount;
        const texturesBefore = initStats.textureCreateCount;
        const updatedViewCfg = {
            ...cfg,
            view: {
                ...cfg.view,
                resumeDelayMs: 4000,
            },
        };
        scene.setConfig(updatedViewCfg, { preserveCamera: true });
        const afterViewStats = scene.getDebugStats();
        expect(afterViewStats.structureBuildCount).toBe(buildsBefore);
        expect(afterViewStats.textureCreateCount).toBe(texturesBefore);

        // P2-01 (Anchor 3-axis + viewport bounds): 960x540 Top view zoomed 3x -> off-screen B-PDU anchor is marked visible: false
        scene.setViewMode('top');
        scene.setSelectedUid('d-b-pdu');
        scene.applyZoomFactor(3);
        expect(latestAnchor).toBeTruthy();
        expect(latestAnchor.uid).toBe('d-b-pdu');
        expect(latestAnchor.visible).toBe(false);

        // P2-05: Entering inside view from Top view, then calling setViewMode('orbit') ("Overview") enters 'orbit' directly;
        // whereas exitInsideView() ("Restore Previous View") returns to 'top'.
        scene.applyZoomFactor(1 / 3);
        scene.focusDevice('d-b-ac', { enterInside: true });
        expect(scene.getDebugStats().viewMode).toBe('inside');
        scene.exitInsideView();
        expect(scene.getDebugStats().viewMode).toBe('top');

        scene.focusDevice('d-b-ac', { enterInside: true });
        expect(scene.getDebugStats().viewMode).toBe('inside');
        scene.setViewMode('orbit');
        expect(scene.getDebugStats().viewMode).toBe('orbit');

        // P2-03 (Scene level): Switching config to single-row while inside view is active auto-exits inside and restores trays
        scene.focusDevice('d-a03', { enterInside: true });
        expect(scene.getDebugStats().viewMode).toBe('inside');
        expect(scene.getDebugStats().traysVisible).toBe(false);
        scene.setConfig({ ...cfg, rowMode: 'single' }, { preserveCamera: true });
        const singleStats = scene.getDebugStats();
        expect(singleStats.viewMode).toBe('orbit');
        expect(singleStats.traysVisible).toBe(true);

        // P2-01 (Narrow 360x800 framing): entire dual-row module including plinth fits horizontally within [0, 360]
        scene.setConfig(cfg, { preserveCamera: false });
        scene.setSelectedUid(null);
        scene.resize(360, 800);
        const narrowBounds = scene.getDebugStats().projectedBounds;
        expect(narrowBounds).toBeTruthy();
        expect(narrowBounds.minX).toBeGreaterThanOrEqual(0);
        expect(narrowBounds.maxX).toBeLessThanOrEqual(360);
        expect(narrowBounds.minY).toBeGreaterThanOrEqual(0);
        expect(narrowBounds.maxY).toBeLessThanOrEqual(800);

        scene.dispose();
    }));

    test('V11 & P2-06 fault recovery: MicroModule3DViewport preserves selected A03 across 2D fallback -> 3D retry and recovers cleanly from webglcontextlost', runAsync(async () => {
        const cfg = createDefaultMicroModule3DConfig();
        const rendererFactory = createHeadlessRendererFactory();
        const sceneApiRef = { current: null };
        const root = createRoot(host);

        // Start with WebGL disabled -> 2D fallback renders
        window.__DISABLE_MICROMODULE_WEBGL__ = true;
        act(() => {
            root.render(
                <MicroModule3DViewport
                    config={cfg}
                    width={960}
                    height={540}
                    sceneApiRef={sceneApiRef}
                    rendererFactory={rendererFactory}
                />
            );
        });
        expect(host.textContent).toContain(t('microModule3D.fallbackTitle'));

        // Select A03 in 2D fallback -> detail card shows A03 (42 U) without 3D locateInside button
        act(() => {
            host.querySelector('button[data-code="A03"]').click();
        });
        expect(host.querySelector('.mm3d-detail-card').textContent).toContain('42 U');
        expect(host.querySelector('.mm3d-detail-card').textContent).not.toContain(t('microModule3D.locateInside'));

        // Re-enable WebGL and click "Retry 3D Render" -> 3D scene mounts and preserves d-a03 selection + outline!
        delete window.__DISABLE_MICROMODULE_WEBGL__;
        act(() => {
            host.querySelector('.mm3d-fallback-retry').click();
        });
        expect(sceneApiRef.current).toBeTruthy();
        await act(async () => {
            await sceneApiRef.current.whenReady();
        });

        expect(host.querySelector('.mm3d-fallback')).toBeNull();
        expect(sceneApiRef.current).toBeTruthy();
        const recoveredStats = sceneApiRef.current.getDebugStats();
        expect(recoveredStats.ready).toBe(true);
        expect(recoveredStats.selectedUid).toBe('d-a03');
        expect(recoveredStats.selectionChildCount).toBeGreaterThan(0);
        expect(host.querySelector('.mm3d-detail-card').textContent).toContain('42 U');
        expect(host.querySelector('.mm3d-detail-card').textContent).toContain(t('microModule3D.locateInside'));

        // Dispatch webglcontextlost on active canvas -> falls back cleanly to 2D without throwing
        const activeCanvas = rendererFactory.renderers[rendererFactory.renderers.length - 1].domElement;
        act(() => {
            activeCanvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
        });
        expect(host.textContent).toContain(t('microModule3D.fallbackTitle'));

        act(() => {
            root.unmount();
        });
    }));

    test('disposes superseded live screen textures so cache stays bounded, computes finite innerFaceZMm for thermal airflow, and preserves end logo across presets', runAsync(async () => {
        const cfg = createDefaultMicroModule3DConfig();
        const doubleLayout = computeMicroModuleLayout(cfg);
        expect(Number.isFinite(doubleLayout.rows.A.innerFaceZMm)).toBe(true);
        expect(Number.isFinite(doubleLayout.rows.B.innerFaceZMm)).toBe(true);
        expect(doubleLayout.maxHeightMm).toBe(doubleLayout.structureHeightMm);

        const singleLayout = computeMicroModuleLayout({ ...cfg, rowMode: 'single' });
        expect(Number.isFinite(singleLayout.rows.A.innerFaceZMm)).toBe(true);

        const endWithLogo = {
            ...cfg.ends.front,
            logo: { enabled: true, mode: 'text', text: 'DCIM' },
        };
        expect(applyEndPreset(endWithLogo, 'headerOnly', cfg.name, cfg.aisleWidthMm).logo).toEqual({
            enabled: true,
            mode: 'text',
            text: 'DCIM',
        });
        expect(applyEndPreset(endWithLogo, 'allNone', cfg.name, cfg.aisleWidthMm).logo).toEqual({
            enabled: true,
            mode: 'text',
            text: 'DCIM',
        });
        expect(swapEndSideScreens(endWithLogo).logo).toEqual({
            enabled: true,
            mode: 'text',
            text: 'DCIM',
        });

        const rendererFactory = createHeadlessRendererFactory();
        const scene = createMicroModuleScene(host, { rendererFactory });
        scene.resize(960, 540);
        scene.setConfig(cfg, { preserveCamera: false });
        await scene.whenReady();
        scene.setThermalOverlay({ enabled: true, showHeatmap: true, showAirflow: true });

        const baselineCached = scene.getDebugStats().cachedTextureCount;
        for (let i = 0; i < 20; i += 1) {
            scene.setTelemetry({
                hasAnyBinding: true,
                byUid: {},
                alarmUids: [],
                screens: {
                    front: {
                        left: {
                            title: 'Env',
                            hasAlarm: false,
                            lines: [{ label: 'Temp', value: `${(22 + i * 0.1).toFixed(1)} C` }],
                        },
                        header: {
                            headerText: `Live Load ${(40 + i * 0.3).toFixed(1)}%`,
                            hasAlarm: false,
                        },
                    },
                },
            });
        }
        const afterStats = scene.getDebugStats();
        expect(afterStats.cachedTextureCount).toBeLessThanOrEqual(baselineCached + 4);
        expect(afterStats.screenTexts['front.header']).toContain('Live Load');

        // Screen-only telemetry update refreshes screen texture without disturbing alarm/rack overlay counts
        const overlayBefore = afterStats.telemetryChildCount;
        scene.setTelemetry({
            hasAnyBinding: true,
            byUid: {},
            alarmUids: [],
            screens: {
                front: {
                    left: {
                        title: 'Env',
                        hasAlarm: false,
                        lines: [{ label: 'Temp', value: '25.5 C' }],
                    },
                    header: {
                        headerText: 'Screen Only Update 55.0%',
                        hasAlarm: false,
                    },
                },
            },
        });
        const afterScreenOnly = scene.getDebugStats();
        expect(afterScreenOnly.screenTexts['front.header']).toContain('Screen Only Update 55.0%');
        expect(afterScreenOnly.telemetryChildCount).toBe(overlayBefore);

        scene.setConfig({ ...cfg, rowMode: 'single' }, { preserveCamera: true });
        scene.setThermalOverlay({ enabled: true, showHeatmap: true, showAirflow: true });
        scene.dispose();
        const lastRenderer = rendererFactory.renderers[rendererFactory.renderers.length - 1];
        expect(lastRenderer.contextLost).toBe(true);
        expect(lastRenderer.disposed).toBe(true);
    }));
});
