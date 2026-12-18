import { t } from '../../i18n';
import { computeMicroModuleLayout } from './layout';
import {
    ELEVATION_MAX_DEG,
    ELEVATION_MIN_DEG,
    ZOOM_MAX,
    ZOOM_MIN,
    clampNumber,
    normalizeAzimuthDeg,
    shouldAutoRotateRun,
} from './controls';

const MM_TO_M = 0.001;
const DEG_TO_RAD = Math.PI / 180;

// Reference-counted shared procedural textures across active instances.
let sharedCache = null;
let sharedRefCount = 0;

const createCanvas2D = (w, h) => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    return ctx ? { canvas, ctx } : null;
};

const buildItDoorCanvas = () => {
    const pair = createCanvas2D(256, 512);
    if (!pair) return null;
    const { canvas, ctx } = pair;

    // Outer metallic frame
    ctx.fillStyle = '#1b2636';
    ctx.fillRect(0, 0, 256, 512);
    ctx.strokeStyle = '#334459';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 506);

    // Recessed mesh bay
    ctx.fillStyle = '#0f1724';
    ctx.fillRect(22, 46, 212, 444);

    // Server rack trays behind perforated door
    for (let y = 58; y < 476; y += 22) {
        ctx.fillStyle = (y / 22) % 3 === 0 ? '#1e2c40' : '#162131';
        ctx.fillRect(30, y, 196, 16);
        ctx.fillStyle = '#2d4059';
        ctx.fillRect(34, y + 3, 140, 3);
        // Server status LEDs
        ctx.fillStyle = (y / 22) % 5 === 0 ? '#38bdf8' : '#22c55e';
        ctx.fillRect(198, y + 5, 6, 4);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(210, y + 5, 5, 4);
    }

    // Fine perforation grid overlay
    ctx.fillStyle = 'rgba(10, 15, 24, 0.42)';
    for (let py = 50; py < 486; py += 6) {
        for (let px = 26; px < 230; px += 6) {
            ctx.fillRect(px, py, 2, 2);
        }
    }

    // Dual vertical electric-blue LED light strips (Section 04 requirement)
    const drawLedStrip = (x) => {
        const grad = ctx.createLinearGradient(0, 52, 0, 484);
        grad.addColorStop(0, '#0284c7');
        grad.addColorStop(0.5, '#38bdf8');
        grad.addColorStop(1, '#0284c7');
        ctx.fillStyle = grad;
        ctx.fillRect(x, 52, 5, 432);
    };
    drawLedStrip(23);
    drawLedStrip(228);

    // Door latch handle aligned proportionally to cabinet height
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(236, 224, 7, 64);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(237, 232, 4, 48);

    return canvas;
};

const buildCoolingDoorCanvas = () => {
    const pair = createCanvas2D(160, 512);
    if (!pair) return null;
    const { canvas, ctx } = pair;

    // Distinct narrow brushed blue-steel body (NOT a squished server texture)
    ctx.fillStyle = '#203042';
    ctx.fillRect(0, 0, 160, 512);
    ctx.strokeStyle = '#3b526b';
    ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, 155, 507);

    // Horizontal louver grille helper
    const drawLouvers = (topY, bottomY) => {
        ctx.fillStyle = '#111c28';
        ctx.fillRect(16, topY, 128, bottomY - topY);
        for (let y = topY + 5; y < bottomY - 4; y += 9) {
            ctx.fillStyle = '#384e66';
            ctx.fillRect(20, y, 120, 4);
            ctx.fillStyle = '#0b131d';
            ctx.fillRect(20, y + 4, 120, 3);
        }
    };
    drawLouvers(54, 206);
    drawLouvers(284, 484);

    // Small cyan-teal precision AC control panel in middle section
    ctx.fillStyle = '#0d1824';
    ctx.fillRect(26, 218, 108, 52);
    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 220, 104, 48);

    const screenGrad = ctx.createLinearGradient(30, 222, 130, 266);
    screenGrad.addColorStop(0, '#0f766e');
    screenGrad.addColorStop(1, '#115e59');
    ctx.fillStyle = screenGrad;
    ctx.fillRect(31, 223, 98, 42);

    // Graphic bars & wave inside cyan LCD (no fictional numeric temperature)
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(38, 248);
    ctx.quadraticCurveTo(56, 232, 74, 246);
    ctx.quadraticCurveTo(94, 260, 120, 240);
    ctx.stroke();

    ctx.fillStyle = '#99f6e4';
    ctx.fillRect(38, 229, 32, 5);
    ctx.fillStyle = '#2dd4bf';
    ctx.beginPath();
    ctx.arc(116, 232, 4, 0, Math.PI * 2);
    ctx.fill();

    // Door handle
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(144, 230, 5, 48);

    return canvas;
};

const buildPowerDoorCanvas = () => {
    const pair = createCanvas2D(256, 512);
    if (!pair) return null;
    const { canvas, ctx } = pair;

    // Solid metallic cabinet door
    const metalGrad = ctx.createLinearGradient(0, 0, 256, 512);
    metalGrad.addColorStop(0, '#2a394c');
    metalGrad.addColorStop(0.5, '#233142');
    metalGrad.addColorStop(1, '#1c2736');
    ctx.fillStyle = metalGrad;
    ctx.fillRect(0, 0, 256, 512);

    ctx.strokeStyle = '#41556e';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 506);

    // Recessed solid inner door seam
    ctx.strokeStyle = '#15202e';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 46, 220, 444);

    // Digital power meter instrument bezel
    ctx.fillStyle = '#0c1624';
    ctx.fillRect(58, 96, 140, 82);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(60, 98, 136, 78);

    const meterGrad = ctx.createLinearGradient(62, 100, 62, 174);
    meterGrad.addColorStop(0, '#075985');
    meterGrad.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = meterGrad;
    ctx.fillRect(63, 101, 130, 72);

    // Three phase bar indicators inside meter (symbolic graphic, no fictional kW numbers)
    ['#38bdf8', '#22d3ee', '#34d399'].forEach((col, idx) => {
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(76, 114 + idx * 18, 104, 8);
        ctx.fillStyle = col;
        ctx.fillRect(76, 114 + idx * 18, 72 + (idx % 2) * 16, 8);
    });

    // Yellow high-voltage warning triangle sign
    const cx = 128;
    const ty = 222;
    ctx.beginPath();
    ctx.moveTo(cx, ty);
    ctx.lineTo(cx + 28, ty + 48);
    ctx.lineTo(cx - 28, ty + 48);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    // Lightning bolt inside triangle
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(cx + 3, ty + 14);
    ctx.lineTo(cx - 8, ty + 30);
    ctx.lineTo(cx + 1, ty + 30);
    ctx.lineTo(cx - 4, ty + 43);
    ctx.lineTo(cx + 9, ty + 26);
    ctx.lineTo(cx, ty + 26);
    ctx.closePath();
    ctx.fill();

    // Lower solid door ventilation slots & rotary breaker handle
    ctx.fillStyle = '#111a26';
    ctx.fillRect(198, 236, 16, 44);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(202, 244, 8, 28);

    for (let y = 370; y < 445; y += 12) {
        ctx.fillStyle = '#15202e';
        ctx.fillRect(64, y, 128, 5);
    }

    return canvas;
};

const buildBlankPanelCanvas = () => {
    const pair = createCanvas2D(128, 512);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    const grad = ctx.createLinearGradient(0, 0, 128, 512);
    grad.addColorStop(0, '#475569');
    grad.addColorStop(0.5, '#3b495c');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 512);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 508);
    return canvas;
};

const buildFloorGridCanvas = () => {
    const pair = createCanvas2D(256, 256);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    ctx.fillStyle = '#edf2f8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#d7e2ee';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 256, 256);
    ctx.strokeStyle = '#e3ebf4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 256);
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.stroke();
    return canvas;
};

const acquireSharedTextures = (THREE) => {
    sharedRefCount += 1;
    if (sharedCache) {
        return sharedCache;
    }
    const makeTex = (canvas, repeat = false) => {
        if (!canvas) return null;
        const tex = new THREE.CanvasTexture(canvas);
        if (repeat) {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(18, 18);
        }
        tex.needsUpdate = true;
        return tex;
    };
    sharedCache = {
        itDoor: makeTex(buildItDoorCanvas()),
        coolingDoor: makeTex(buildCoolingDoorCanvas()),
        powerDoor: makeTex(buildPowerDoorCanvas()),
        blankDoor: makeTex(buildBlankPanelCanvas()),
        floorGrid: makeTex(buildFloorGridCanvas(), true),
    };
    return sharedCache;
};

const releaseSharedTextures = () => {
    sharedRefCount = Math.max(0, sharedRefCount - 1);
    if (sharedRefCount === 0 && sharedCache) {
        Object.values(sharedCache).forEach((tex) => {
            if (tex && typeof tex.dispose === 'function') {
                tex.dispose();
            }
        });
        sharedCache = null;
    }
};

const createNameplateTexture = (THREE, code, type) => {
    const pair = createCanvas2D(256, 72);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    const accentMap = {
        it: '#38bdf8',
        cooling: '#2dd4bf',
        power: '#facc15',
        blank: '#94a3b8',
    };
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 72);
    ctx.strokeStyle = accentMap[type] || '#38bdf8';
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, 250, 66);

    ctx.fillStyle = accentMap[type] || '#38bdf8';
    ctx.fillRect(10, 14, 8, 44);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(code || '').slice(0, 12), 132, 37);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
};

const createHeaderStripTexture = (THREE, text) => {
    const pair = createCanvas2D(512, 96);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    const grad = ctx.createLinearGradient(0, 0, 512, 96);
    grad.addColorStop(0, '#072a4f');
    grad.addColorStop(0.5, '#0b4a84');
    grad.addColorStop(1, '#072a4f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 96);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 506, 90);

    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 38px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(text || '').slice(0, 22), 256, 49);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
};

const createSideScreenTexture = (THREE, kind, moduleName) => {
    const isPortrait = kind === 'smallPortrait' || kind === 'largePortrait';
    const w = isPortrait ? 256 : 384;
    const h = isPortrait ? 512 : 224;
    const pair = createCanvas2D(w, h);
    if (!pair) return null;
    const { canvas, ctx } = pair;

    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#062345');
    bg.addColorStop(0.55, '#0a3a6e');
    bg.addColorStop(1, '#051b36');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    // Header bar inside screen
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.fillRect(14, 14, w - 28, 36);
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(t('microModule3D.dcimBadge'), 24, 32);

    ctx.fillStyle = '#e0f2fe';
    ctx.font = '15px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(moduleName || '').slice(0, 12), w - 22, 32);

    // Three circular gauge rings
    const ringY = isPortrait ? 128 : 108;
    const ringCount = 3;
    for (let i = 0; i < ringCount; i += 1) {
        const cx = ((w - 40) / ringCount) * (i + 0.5) + 20;
        const r = isPortrait ? 26 : 24;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, ringY, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = i === 1 ? '#2dd4bf' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx, ringY, r, -Math.PI * 0.75, Math.PI * (0.25 + i * 0.25));
        ctx.stroke();
    }

    // Sparkline wave & bar chart on portrait / large landscape
    const waveStartY = isPortrait ? 220 : 172;
    const waves = isPortrait ? 3 : 1;
    for (let row = 0; row < waves; row += 1) {
        const wy = waveStartY + row * 68;
        ctx.strokeStyle = row % 2 === 0 ? '#38bdf8' : '#2dd4bf';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let x = 22; x <= w - 22; x += 14) {
            const y = wy + Math.sin((x / 24) + row * 1.4) * 12;
            if (x === 22) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }

    if (isPortrait) {
        const barBaseY = 468;
        for (let b = 0; b < 9; b += 1) {
            const bx = 26 + b * 23;
            const bh = 28 + ((b * 17) % 52);
            ctx.fillStyle = b % 3 === 0 ? '#2dd4bf' : '#38bdf8';
            ctx.fillRect(bx, barBaseY - bh, 14, bh);
        }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
};

const disposeObjectTree = (root, ownedTextures) => {
    if (!root) return;
    root.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') {
            obj.geometry.dispose();
        }
        if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((mat) => {
                if (mat && typeof mat.dispose === 'function') {
                    mat.dispose();
                }
            });
        }
    });
    if (Array.isArray(ownedTextures)) {
        ownedTextures.forEach((tex) => {
            if (tex && typeof tex.dispose === 'function') {
                tex.dispose();
            }
        });
        ownedTextures.length = 0;
    }
};

export const createMicroModuleScene = (container, callbacks = {}) => {
    const {
        onSelect,
        onAnchorChange,
        onStateChange,
        onError,
    } = callbacks;

    let disposed = false;
    let THREE = null;
    let renderer = null;
    let scene = null;
    let perspCamera = null;
    let orthoCamera = null;
    let activeCamera = null;
    let modelRoot = null;
    let floorMesh = null;
    let sharedTextures = null;
    const ownedTextures = [];

    // Structured sub-groups for instant visibility / inside-view cutaway updates
    let roofGroup = null;
    let traysGroup = null;
    let labelsGroup = null;
    let selectionGroup = null;
    const rowVisualBuckets = { A: [], B: [] };
    let pickableMeshes = [];

    let currentConfig = null;
    let currentLayout = null;
    let viewportW = Math.max(1, (container && container.clientWidth) || 640);
    let viewportH = Math.max(1, (container && container.clientHeight) || 380);

    // Camera & session state (strictly per-instance!)
    let viewMode = 'orbit'; // 'orbit' | 'top' | 'inside'
    let savedPreInsideState = null;
    let azimuthDeg = 40;
    let elevationDeg = 20;
    let zoom = 1;
    let initialViewConfig = {
        azimuthDeg: 40,
        elevationDeg: 20,
        zoom: 1,
        autoRotate: true,
        direction: 'cw',
        speedDegPerSec: 6,
        resumeDelayMs: 5000,
    };
    let userAutoRotateEnabled = true;
    let frameActive = true;
    let isPointerInteracting = false;
    let selectedUid = null;
    let idleReady = true;
    let resumeTimerId = null;

    let rafId = null;
    let lastFrameTimeMs = 0;
    let needsRender = true;
    let lastAnchorKey = '';
    let isSoftwareWebGL = false;

    const clearResumeTimer = () => {
        if (resumeTimerId !== null) {
            clearTimeout(resumeTimerId);
            resumeTimerId = null;
        }
    };

    const scheduleIdleResume = () => {
        clearResumeTimer();
        if (!userAutoRotateEnabled || viewMode !== 'orbit' || selectedUid || isPointerInteracting || !frameActive) {
            idleReady = false;
            return;
        }
        const delay = Math.max(0, Number(initialViewConfig.resumeDelayMs) || 0);
        if (delay === 0) {
            idleReady = true;
            requestLoop();
            return;
        }
        idleReady = false;
        resumeTimerId = setTimeout(() => {
            resumeTimerId = null;
            if (disposed) return;
            idleReady = true;
            emitState();
            requestLoop();
        }, delay);
    };

    const computeAutoRotatingNow = () => shouldAutoRotateRun({
        userAutoRotateEnabled,
        frameActive,
        viewportValid: viewportW > 16 && viewportH > 16,
        viewMode,
        isPointerInteracting,
        hasOpenDetailCard: Boolean(selectedUid),
        idleReady,
    });

    const emitState = () => {
        if (disposed || typeof onStateChange !== 'function') return;
        onStateChange({
            viewMode,
            autoRotateEnabled: userAutoRotateEnabled,
            isRotating: computeAutoRotatingNow(),
            azimuthDeg: Math.round(azimuthDeg * 10) / 10,
            elevationDeg: Math.round(elevationDeg * 10) / 10,
            zoom: Math.round(zoom * 100) / 100,
            ready: Boolean(renderer),
        });
    };

    const determineOccludingRowKey = () => {
        if (viewMode !== 'inside' || !currentLayout || currentLayout.rowMode !== 'double') {
            return null;
        }
        const centerZ = currentLayout.boundsMm.center.z * MM_TO_M;
        const camZ = activeCamera ? activeCamera.position.z : 1;
        const cameraOnPositiveZ = camZ >= centerZ;
        if (selectedUid && currentLayout.allByUid[selectedUid]) {
            const targetRow = currentLayout.allByUid[selectedUid].rowKey;
            if (targetRow === 'B' && cameraOnPositiveZ) return 'A';
            if (targetRow === 'A' && !cameraOnPositiveZ) return 'B';
        }
        return cameraOnPositiveZ ? 'A' : 'B';
    };

    const applyInsideCutawayAndSelection = () => {
        if (!THREE || !modelRoot || !currentLayout) return;

        const isInside = viewMode === 'inside';
        if (roofGroup) {
            roofGroup.visible = currentLayout.visibility.roof && !isInside && viewMode !== 'top';
        }
        if (traysGroup) {
            traysGroup.visible = currentLayout.visibility.trays && !isInside && viewMode !== 'top';
        }
        if (labelsGroup) {
            labelsGroup.visible = currentLayout.visibility.labels;
        }

        const occludingRow = determineOccludingRowKey();
        ['A', 'B'].forEach((rk) => {
            const translucent = isInside && occludingRow === rk;
            rowVisualBuckets[rk].forEach((entry) => {
                if (entry.isLine) {
                    entry.material.transparent = true;
                    entry.material.opacity = translucent ? 0.14 : entry.baseOpacity;
                } else if (entry.isLabel) {
                    entry.mesh.visible = currentLayout.visibility.labels && !translucent;
                } else {
                    const mats = Array.isArray(entry.mesh.material) ? entry.mesh.material : [entry.mesh.material];
                    mats.forEach((mat) => {
                        if (!mat) return;
                        mat.transparent = translucent;
                        mat.opacity = translucent ? 0.20 : 1.0;
                        mat.depthWrite = !translucent;
                        mat.needsUpdate = true;
                    });
                }
            });
        });

        // Rebuild cyan highlight box around selectedUid
        if (selectionGroup) {
            disposeObjectTree(selectionGroup, []);
            while (selectionGroup.children.length > 0) {
                selectionGroup.remove(selectionGroup.children[0]);
            }
            const target = selectedUid && currentLayout.allByUid[selectedUid];
            if (target && target.visible) {
                const w = target.widthMm * MM_TO_M + 0.022;
                const h = target.heightMm * MM_TO_M + 0.022;
                const d = target.depthMm * MM_TO_M + 0.022;
                const boxGeo = new THREE.BoxGeometry(w, h, d);
                const edgesGeo = new THREE.EdgesGeometry(boxGeo);
                boxGeo.dispose();
                const outlineMat = new THREE.LineBasicMaterial({
                    color: 0x06b6d4,
                    linewidth: 2,
                });
                const outline = new THREE.LineSegments(edgesGeo, outlineMat);
                outline.position.set(
                    target.centerMm.x * MM_TO_M,
                    target.centerMm.y * MM_TO_M,
                    target.centerMm.z * MM_TO_M
                );

                // Top glow cap for crisp visibility from both 3D and Top views
                const capGeo = new THREE.PlaneGeometry(w, d);
                const capMat = new THREE.MeshBasicMaterial({
                    color: 0x22d3ee,
                    transparent: true,
                    opacity: 0.24,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                });
                const capMesh = new THREE.Mesh(capGeo, capMat);
                capMesh.rotation.x = -Math.PI / 2;
                capMesh.position.set(
                    target.centerMm.x * MM_TO_M,
                    target.boxMm.maxY * MM_TO_M + 0.016,
                    target.centerMm.z * MM_TO_M
                );

                selectionGroup.add(outline);
                selectionGroup.add(capMesh);
            }
        }
    };

    const updateCameras = () => {
        if (!THREE || !perspCamera || !orthoCamera || !currentLayout) return;
        const aspect = Math.max(0.2, viewportW / Math.max(1, viewportH));
        const bounds = currentLayout.boundsMm;
        const cx = bounds.center.x * MM_TO_M;
        const cy = bounds.center.y * MM_TO_M;
        const cz = bounds.center.z * MM_TO_M;
        const radiusM = Math.max(1.5, bounds.radius * MM_TO_M);
        const safeZoom = clampNumber(zoom, ZOOM_MIN, ZOOM_MAX);

        if (viewMode === 'top') {
            const spanX = Math.max(2.4, bounds.size.x * MM_TO_M * 1.24) / safeZoom;
            const spanZ = Math.max(2.0, bounds.size.z * MM_TO_M * 1.38) / safeZoom;
            let halfW = spanX / 2;
            let halfH = spanZ / 2;
            if (halfW / halfH > aspect) {
                halfH = halfW / aspect;
            } else {
                halfW = halfH * aspect;
            }
            orthoCamera.left = -halfW;
            orthoCamera.right = halfW;
            orthoCamera.top = halfH;
            orthoCamera.bottom = -halfH;
            orthoCamera.near = 0.1;
            orthoCamera.far = 40;
            // Looking down from +Y with up=(0, 0, -1) puts Row B (-Z) on top, Row A (+Z) on bottom, and Front (X=0) on right!
            orthoCamera.position.set(cx, (bounds.maxY * MM_TO_M) + 10, cz);
            orthoCamera.up.set(0, 0, -1);
            orthoCamera.lookAt(cx, 0, cz);
            orthoCamera.updateProjectionMatrix();
            activeCamera = orthoCamera;
        } else {
            const fovRad = perspCamera.fov * DEG_TO_RAD;
            const halfV = Math.tan(fovRad / 2);
            const halfH = halfV * aspect;
            const limitingHalfTan = Math.max(0.18, Math.min(halfV, halfH * 0.95));
            const fitDist = (radiusM / limitingHalfTan) * 1.08;
            const dist = fitDist / safeZoom;

            const azRad = azimuthDeg * DEG_TO_RAD;
            const elRad = clampNumber(elevationDeg, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG) * DEG_TO_RAD;

            const camX = cx + dist * Math.cos(elRad) * Math.sin(azRad);
            const camY = cy + dist * Math.sin(elRad);
            const camZ = cz + dist * Math.cos(elRad) * Math.cos(azRad);

            perspCamera.aspect = aspect;
            perspCamera.near = 0.08;
            perspCamera.far = Math.max(60, dist * 5);
            perspCamera.position.set(camX, camY, camZ);
            perspCamera.up.set(0, 1, 0);
            perspCamera.lookAt(cx, cy * 0.92, cz);
            perspCamera.updateProjectionMatrix();
            activeCamera = perspCamera;
        }
    };

    const publishSelectedAnchor = () => {
        if (!onAnchorChange) return;
        if (!selectedUid || !currentLayout || !currentLayout.allByUid[selectedUid] || !activeCamera) {
            if (lastAnchorKey !== 'none') {
                lastAnchorKey = 'none';
                onAnchorChange(null);
            }
            return;
        }
        const target = currentLayout.allByUid[selectedUid];
        if (!target.visible) {
            if (lastAnchorKey !== 'none') {
                lastAnchorKey = 'none';
                onAnchorChange(null);
            }
            return;
        }
        const anchorWorld = new THREE.Vector3(
            target.centerMm.x * MM_TO_M,
            viewMode === 'top' ? (target.boxMm.maxY * MM_TO_M + 0.02) : (target.boxMm.maxY * MM_TO_M * 0.92),
            target.centerMm.z * MM_TO_M
        );
        anchorWorld.project(activeCamera);
        const sx = (anchorWorld.x * 0.5 + 0.5) * viewportW;
        const sy = (-anchorWorld.y * 0.5 + 0.5) * viewportH;
        const visible = anchorWorld.z >= -1 && anchorWorld.z <= 1;
        const key = `${selectedUid}:${visible}:${Math.round(sx)}:${Math.round(sy)}`;
        if (key !== lastAnchorKey) {
            lastAnchorKey = key;
            onAnchorChange({
                uid: selectedUid,
                visible,
                x: sx,
                y: sy,
            });
        }
    };

    const buildSceneFromConfig = () => {
        if (!THREE || !scene || !currentConfig) return;
        currentLayout = computeMicroModuleLayout(currentConfig);

        if (modelRoot) {
            scene.remove(modelRoot);
            disposeObjectTree(modelRoot, ownedTextures);
            modelRoot = null;
        }
        rowVisualBuckets.A = [];
        rowVisualBuckets.B = [];
        pickableMeshes = [];

        modelRoot = new THREE.Group();
        roofGroup = new THREE.Group();
        traysGroup = new THREE.Group();
        labelsGroup = new THREE.Group();
        selectionGroup = new THREE.Group();

        const isTransparentBg = currentConfig.appearance && currentConfig.appearance.background === 'transparent';
        if (floorMesh) {
            floorMesh.visible = !isTransparentBg;
        }
        if (renderer) {
            if (isTransparentBg) {
                renderer.setClearColor(0x000000, 0);
            } else {
                renderer.setClearColor(0xeef3f9, 1);
            }
        }

        // 1. Raised architectural base plinth
        const plinthMat = new THREE.MeshStandardMaterial({
            color: 0xcbd5e1,
            roughness: 0.45,
            metalness: 0.25,
        });
        const plinthTrimMat = new THREE.MeshStandardMaterial({
            color: 0x94a3b8,
            roughness: 0.4,
            metalness: 0.35,
        });
        const b = currentLayout.boundsMm;
        const plinthW = (b.maxX - b.minX) * MM_TO_M + 0.22;
        const plinthD = (b.maxZ - b.minZ) * MM_TO_M + 0.22;
        const plinthGeo = new THREE.BoxGeometry(plinthW, 0.076, plinthD);
        const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
        plinthMesh.position.set(b.center.x * MM_TO_M, -0.038, b.center.z * MM_TO_M);
        modelRoot.add(plinthMesh);

        const plinthStepGeo = new THREE.BoxGeometry(plinthW + 0.08, 0.022, plinthD + 0.08);
        const plinthStep = new THREE.Mesh(plinthStepGeo, plinthTrimMat);
        plinthStep.position.set(b.center.x * MM_TO_M, -0.07, b.center.z * MM_TO_M);
        modelRoot.add(plinthStep);

        // 2. Devices in Row A & Row B
        const getDoorTex = (type) => {
            if (type === 'cooling') return sharedTextures.coolingDoor;
            if (type === 'power') return sharedTextures.powerDoor;
            if (type === 'blank') return sharedTextures.blankDoor;
            return sharedTextures.itDoor;
        };
        const sideColorByType = {
            it: 0x1e293b,
            cooling: 0x223346,
            power: 0x263547,
            blank: 0x475569,
        };
        const geoPool = new Map();
        const edgeGeoPool = new Map();
        const matPool = new Map();
        const edgeMatPool = new Map();

        const createSurfaceMat = (opts) => (
            isSoftwareWebGL
                ? new THREE.MeshLambertMaterial({ color: opts.color, map: opts.map || null })
                : new THREE.MeshStandardMaterial(opts)
        );

        currentLayout.visibleItems.forEach((item) => {
            const w = item.widthMm * MM_TO_M;
            const h = item.heightMm * MM_TO_M;
            const d = item.depthMm * MM_TO_M;
            const cx = item.centerMm.x * MM_TO_M;
            const cy = item.centerMm.y * MM_TO_M;
            const cz = item.centerMm.z * MM_TO_M;

            const geoKey = `${item.widthMm}x${item.heightMm}x${item.depthMm}`;
            let bodyGeo = geoPool.get(geoKey);
            let edgeGeo = edgeGeoPool.get(geoKey);
            if (!bodyGeo) {
                bodyGeo = new THREE.BoxGeometry(Math.max(0.05, w - 0.004), h, d);
                edgeGeo = new THREE.EdgesGeometry(bodyGeo);
                geoPool.set(geoKey, bodyGeo);
                edgeGeoPool.set(geoKey, edgeGeo);
            }

            const matKey = `${item.rowKey}:${item.type}`;
            let materials = matPool.get(matKey);
            if (!materials) {
                const sideMat = createSurfaceMat({
                    color: sideColorByType[item.type] || 0x1e293b,
                    roughness: 0.55,
                    metalness: 0.3,
                });
                const topMat = createSurfaceMat({
                    color: item.type === 'blank' ? 0x475569 : 0x283649,
                    roughness: 0.5,
                    metalness: 0.32,
                });
                const doorMat = createSurfaceMat({
                    color: 0xffffff,
                    map: getDoorTex(item.type),
                    roughness: 0.42,
                    metalness: 0.24,
                });
                // BoxGeometry material order: [+X, -X, +Y, -Y, +Z, -Z]
                materials = [sideMat, sideMat, topMat, sideMat, doorMat, doorMat];
                matPool.set(matKey, materials);
            }

            const mesh = new THREE.Mesh(bodyGeo, materials);
            mesh.position.set(cx, cy, cz);
            mesh.userData = {
                uid: item.uid,
                code: item.code,
                rowKey: item.rowKey,
                type: item.type,
            };
            modelRoot.add(mesh);
            pickableMeshes.push(mesh);
            rowVisualBuckets[item.rowKey].push({ mesh, isLine: false });

            let edgeMat = edgeMatPool.get(matKey);
            if (!edgeMat) {
                edgeMat = new THREE.LineBasicMaterial({
                    color: item.type === 'cooling' ? 0x38bdf8 : 0x475569,
                    transparent: true,
                    opacity: item.type === 'cooling' ? 0.42 : 0.35,
                });
                edgeMatPool.set(matKey, edgeMat);
            }
            const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
            edgeLines.position.set(cx, cy, cz);
            modelRoot.add(edgeLines);
            rowVisualBuckets[item.rowKey].push({
                mesh: edgeLines,
                material: edgeMat,
                baseOpacity: item.type === 'cooling' ? 0.42 : 0.35,
                isLine: true,
            });

            // Nameplate labels on outer face, inner aisle face, and top roof (for crisp Top View)
            if (item.code) {
                const labelTex = createNameplateTexture(THREE, item.code, item.type);
                if (labelTex) {
                    ownedTextures.push(labelTex);
                    const labelW = Math.min(w * 0.82, 0.34);
                    const labelH = labelW * 0.28;
                    const labelMat = new THREE.MeshBasicMaterial({
                        map: labelTex,
                        side: THREE.FrontSide,
                    });

                    // +Z face nameplate
                    const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(labelW, labelH), labelMat);
                    frontPlate.position.set(cx, item.boxMm.maxY * MM_TO_M - 0.09, cz + d / 2 + 0.004);
                    labelsGroup.add(frontPlate);
                    rowVisualBuckets[item.rowKey].push({ mesh: frontPlate, isLabel: true });

                    // -Z face nameplate
                    const backPlate = new THREE.Mesh(new THREE.PlaneGeometry(labelW, labelH), labelMat);
                    backPlate.rotation.y = Math.PI;
                    backPlate.position.set(cx, item.boxMm.maxY * MM_TO_M - 0.09, cz - d / 2 - 0.004);
                    labelsGroup.add(backPlate);
                    rowVisualBuckets[item.rowKey].push({ mesh: backPlate, isLabel: true });

                    // Top roof nameplate oriented left-to-right (+X right, -Z up) for Top View!
                    const topLabelW = Math.min(w * 0.88, 0.46);
                    const topLabelH = topLabelW * 0.30;
                    const topPlate = new THREE.Mesh(new THREE.PlaneGeometry(topLabelW, topLabelH), labelMat);
                    topPlate.rotation.x = -Math.PI / 2;
                    topPlate.position.set(cx, item.boxMm.maxY * MM_TO_M + 0.006, cz);
                    labelsGroup.add(topPlate);
                    rowVisualBuckets[item.rowKey].push({ mesh: topPlate, isLabel: true });
                }
            }
        });

        // 3. Rear gap indicator when double rows have unequal lengths
        if (currentLayout.gap.hasGap && currentLayout.gap.rangeX) {
            const [gx0, gx1] = currentLayout.gap.rangeX;
            const gapW = (gx1 - gx0) * MM_TO_M;
            const gapSide = currentLayout.gap.shortRow === 'A' ? 1 : -1;
            const gapZ = gapSide * (currentLayout.aisleWidthMm / 2 + 550) * MM_TO_M;
            const gapBox = new THREE.BoxGeometry(gapW, currentLayout.structureHeightMm * MM_TO_M, 1.1);
            const gapEdges = new THREE.EdgesGeometry(gapBox);
            gapBox.dispose();
            const gapLine = new THREE.LineSegments(
                gapEdges,
                new THREE.LineBasicMaterial({ color: 0xf59e0b })
            );
            gapLine.position.set(((gx0 + gx1) / 2) * MM_TO_M, (currentLayout.structureHeightMm / 2) * MM_TO_M, gapZ);
            modelRoot.add(gapLine);
        }

        // 4. End Doors & 6 Independent Screen Slots
        const buildEndDoorAssembly = (endKey) => {
            const surf = currentLayout.endSurfaces[endKey];
            const normalX = surf.normalX; // +1 front, -1 rear
            const frameThicknessM = 0.064;
            const doorPlaneX = surf.planeX * MM_TO_M + normalX * (frameThicknessM / 2);

            const panelMat = new THREE.MeshStandardMaterial({
                color: 0x223042,
                roughness: 0.46,
                metalness: 0.32,
            });
            const frameMat = new THREE.MeshStandardMaterial({
                color: 0x182332,
                roughness: 0.4,
                metalness: 0.4,
            });
            const glassMat = new THREE.MeshPhysicalMaterial({
                color: 0xbae6fd,
                transparent: true,
                opacity: 0.26,
                roughness: 0.12,
                metalness: 0.05,
                depthWrite: false,
            });
            const handleMat = new THREE.MeshStandardMaterial({
                color: 0xe2e8f0,
                roughness: 0.25,
                metalness: 0.75,
            });

            // Left & right solid metallic side panels
            ['left', 'right'].forEach((sideKey) => {
                const s = surf[sideKey];
                const pw = s.widthMm * MM_TO_M;
                const ph = s.heightMm * MM_TO_M;
                const panelGeo = new THREE.BoxGeometry(frameThicknessM, ph, pw);
                const panelMesh = new THREE.Mesh(panelGeo, panelMat);
                panelMesh.position.set(doorPlaneX, s.centerMm.y * MM_TO_M, s.centerMm.z * MM_TO_M);
                modelRoot.add(panelMesh);

                const pEdges = new THREE.EdgesGeometry(panelGeo);
                const pLine = new THREE.LineSegments(
                    pEdges,
                    new THREE.LineBasicMaterial({ color: 0x3b4f68, transparent: true, opacity: 0.5 })
                );
                pLine.position.copy(panelMesh.position);
                modelRoot.add(pLine);
            });

            // Solid metallic top header lintel beam (preserved even when header screen is 'none'!)
            const hSurf = surf.header;
            const beamGeo = new THREE.BoxGeometry(
                frameThicknessM + 0.012,
                hSurf.heightMm * MM_TO_M,
                hSurf.widthMm * MM_TO_M
            );
            const beamMesh = new THREE.Mesh(beamGeo, frameMat);
            beamMesh.position.set(doorPlaneX, hSurf.centerMm.y * MM_TO_M, 0);
            modelRoot.add(beamMesh);

            // Central double framed glass doors below header lintel
            const doorH = surf.doorClearHeightMm * MM_TO_M;
            const halfAisle = (currentLayout.aisleWidthMm * MM_TO_M) / 2;
            [-1, 1].forEach((leafSign) => {
                const leafW = halfAisle - 0.006;
                const leafCenterZ = leafSign * (halfAisle / 2);

                // Glass pane
                const paneGeo = new THREE.BoxGeometry(0.016, doorH - 0.08, Math.max(0.1, leafW - 0.08));
                const paneMesh = new THREE.Mesh(paneGeo, glassMat);
                paneMesh.position.set(doorPlaneX, doorH / 2, leafCenterZ);
                modelRoot.add(paneMesh);

                // Top/bottom/left/right door frame stiles
                const stileVGeo = new THREE.BoxGeometry(0.036, doorH, 0.042);
                const outerStile = new THREE.Mesh(stileVGeo, frameMat);
                outerStile.position.set(doorPlaneX, doorH / 2, leafSign * (halfAisle - 0.022));
                const innerStile = new THREE.Mesh(stileVGeo, frameMat);
                innerStile.position.set(doorPlaneX, doorH / 2, leafSign * 0.022);
                modelRoot.add(outerStile);
                modelRoot.add(innerStile);

                // Stainless vertical handle near center seam
                const handleGeo = new THREE.BoxGeometry(0.024, 0.34, 0.016);
                const handleMesh = new THREE.Mesh(handleGeo, handleMat);
                handleMesh.position.set(
                    doorPlaneX + normalX * 0.028,
                    doorH * 0.52,
                    leafSign * 0.068
                );
                modelRoot.add(handleMesh);
            });

            // Mount active screens on left, right, header
            ['left', 'right', 'header'].forEach((slotKey) => {
                const sc = currentLayout.screens[endKey][slotKey];
                if (!sc || !sc.active || sc.widthMm <= 0 || sc.heightMm <= 0) {
                    return;
                }
                const sw = sc.widthMm * MM_TO_M;
                const sh = sc.heightMm * MM_TO_M;
                const bezelDepth = 0.024;
                const screenX = doorPlaneX + normalX * (frameThicknessM / 2 + bezelDepth / 2 + 0.003);
                const screenY = sc.worldCenterMm.y * MM_TO_M;
                const screenZ = sc.worldCenterMm.z * MM_TO_M;

                const bezelGeo = new THREE.BoxGeometry(bezelDepth, sh, sw);
                const bezelMat = new THREE.MeshStandardMaterial({
                    color: 0x070d18,
                    roughness: 0.3,
                    metalness: 0.5,
                });
                const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
                bezelMesh.position.set(screenX, screenY, screenZ);
                modelRoot.add(bezelMesh);

                const tex = slotKey === 'header'
                    ? createHeaderStripTexture(THREE, sc.text)
                    : createSideScreenTexture(THREE, sc.kind, currentConfig.name);
                if (tex) {
                    ownedTextures.push(tex);
                    const faceGeo = new THREE.PlaneGeometry(Math.max(0.04, sw - 0.024), Math.max(0.04, sh - 0.024));
                    const faceMat = new THREE.MeshBasicMaterial({ map: tex });
                    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
                    faceMesh.rotation.y = normalX > 0 ? (Math.PI / 2) : (-Math.PI / 2);
                    faceMesh.position.set(
                        screenX + normalX * (bezelDepth / 2 + 0.002),
                        screenY,
                        screenZ
                    );
                    modelRoot.add(faceMesh);
                }
            });
        };

        if (currentLayout.visibility.frontDoor) {
            buildEndDoorAssembly('front');
        }
        if (currentLayout.visibility.rearDoor) {
            buildEndDoorAssembly('rear');
        }

        // 5. Glass Skylight Roof over contained aisle overlap zone
        if (currentLayout.rowMode === 'double' && currentLayout.overlapLengthMm > 0) {
            const roofLen = currentLayout.overlapLengthMm * MM_TO_M;
            const aisleW = currentLayout.aisleWidthMm * MM_TO_M;
            const roofY = currentLayout.structureHeightMm * MM_TO_M - 0.015;
            const roofCenterX = -roofLen / 2;

            const skylightGeo = new THREE.BoxGeometry(roofLen, 0.018, aisleW);
            const skylightMat = new THREE.MeshPhysicalMaterial({
                color: 0xdbeafe,
                transparent: true,
                opacity: 0.24,
                roughness: 0.1,
                depthWrite: false,
            });
            const skylightMesh = new THREE.Mesh(skylightGeo, skylightMat);
            skylightMesh.position.set(roofCenterX, roofY, 0);
            roofGroup.add(skylightMesh);

            const mullionMat = new THREE.MeshStandardMaterial({
                color: 0x1e293b,
                roughness: 0.45,
                metalness: 0.35,
            });
            const stepCount = Math.max(2, Math.round(roofLen / 0.6));
            for (let i = 0; i <= stepCount; i += 1) {
                const mx = -roofLen + (roofLen / stepCount) * i;
                const mGeo = new THREE.BoxGeometry(0.032, 0.03, aisleW + 0.04);
                const mMesh = new THREE.Mesh(mGeo, mullionMat);
                mMesh.position.set(mx, roofY + 0.005, 0);
                roofGroup.add(mMesh);
            }
        }

        // 6. Overhead Amber-Yellow Ladder Cable Trays
        const buildRowCableTray = (rowObj) => {
            if (!rowObj || !rowObj.visible || rowObj.lengthMm <= 0 || rowObj.items.length === 0) return;
            const trayLen = rowObj.lengthMm * MM_TO_M;
            const sampleZ = rowObj.items[0].centerMm.z * MM_TO_M;
            const baseTopY = currentLayout.structureHeightMm * MM_TO_M;
            const trayMat = new THREE.MeshStandardMaterial({
                color: 0xf59e0b,
                roughness: 0.36,
                metalness: 0.25,
            });
            const bracketMat = new THREE.MeshStandardMaterial({
                color: 0x64748b,
                roughness: 0.5,
                metalness: 0.4,
            });

            // Dual parallel cable tray channels per row (matching PDF visual reference)
            [-0.22, 0.18].forEach((zOffset, tierIdx) => {
                const trayZ = sampleZ + zOffset;
                const trayY = baseTopY + 0.085 + tierIdx * 0.035;
                const trayWidth = 0.22;

                // Left & right longitudinal rails
                [-trayWidth / 2, trayWidth / 2].forEach((railDz) => {
                    const rail = new THREE.Mesh(
                        new THREE.BoxGeometry(trayLen, 0.028, 0.022),
                        trayMat
                    );
                    rail.position.set(-trayLen / 2, trayY, trayZ + railDz);
                    traysGroup.add(rail);
                });

                // Transverse ladder rungs
                const rungs = Math.max(3, Math.floor(trayLen / 0.35));
                for (let r = 0; r <= rungs; r += 1) {
                    const rx = -trayLen + (trayLen / rungs) * r;
                    const rung = new THREE.Mesh(
                        new THREE.BoxGeometry(0.018, 0.014, trayWidth),
                        trayMat
                    );
                    rung.position.set(rx, trayY - 0.006, trayZ);
                    traysGroup.add(rung);
                }

                // Support pedestals
                const posts = Math.max(2, Math.floor(trayLen / 0.9));
                for (let p = 0; p <= posts; p += 1) {
                    const px = -trayLen + 0.12 + ((trayLen - 0.24) / Math.max(1, posts)) * p;
                    const postH = trayY - baseTopY;
                    const post = new THREE.Mesh(
                        new THREE.BoxGeometry(0.024, postH, 0.024),
                        bracketMat
                    );
                    post.position.set(px, baseTopY + postH / 2, trayZ);
                    traysGroup.add(post);
                }
            });
        };
        buildRowCableTray(currentLayout.rows.A);
        if (currentLayout.rowMode === 'double') {
            buildRowCableTray(currentLayout.rows.B);
        }

        modelRoot.add(roofGroup);
        modelRoot.add(traysGroup);
        modelRoot.add(labelsGroup);
        modelRoot.add(selectionGroup);
        scene.add(modelRoot);

        // If selectedUid was removed from config, clear selection cleanly
        if (selectedUid && !currentLayout.allByUid[selectedUid]) {
            selectedUid = null;
            if (onSelect) onSelect(null);
        }

        updateCameras();
        applyInsideCutawayAndSelection();
        needsRender = true;
        requestLoop();
    };

    const renderFrame = (timestampMs) => {
        rafId = null;
        if (disposed || !renderer || !scene || !activeCamera) return;
        if (!frameActive) return;

        const rotating = computeAutoRotatingNow();
        if (rotating) {
            if (lastFrameTimeMs > 0) {
                const dtSec = Math.min(0.1, Math.max(0, (timestampMs - lastFrameTimeMs) / 1000));
                const speed = clampNumber(Number(initialViewConfig.speedDegPerSec) || 6, 1, 30);
                // Looking down from +Y onto XZ plane, decreasing azimuth moves camera clockwise.
                const sign = initialViewConfig.direction === 'ccw' ? 1 : -1;
                azimuthDeg = normalizeAzimuthDeg(azimuthDeg + sign * speed * dtSec);
                updateCameras();
                needsRender = true;
            }
            lastFrameTimeMs = timestampMs;
        } else {
            lastFrameTimeMs = 0;
        }

        if (needsRender) {
            needsRender = false;
            renderer.render(scene, activeCamera);
            publishSelectedAnchor();
        }

        if (rotating || needsRender) {
            requestLoop();
        }
    };

    function requestLoop() {
        if (disposed || !renderer || !frameActive || rafId !== null) return;
        rafId = window.requestAnimationFrame(renderFrame);
    }

    const stopLoop = () => {
        if (rafId !== null) {
            window.cancelAnimationFrame(rafId);
            rafId = null;
        }
        lastFrameTimeMs = 0;
    };

    const handleContextLost = (event) => {
        if (event && typeof event.preventDefault === 'function') {
            event.preventDefault();
        }
        stopLoop();
        if (!disposed && typeof onError === 'function') {
            onError('webgl-context-lost');
        }
    };

    // Asynchronously load Three.js chunk & initialize WebGLRenderer
    const initialize = async () => {
        if (typeof window !== 'undefined' && window.__DISABLE_MICROMODULE_WEBGL__ === true) {
            if (!disposed && typeof onError === 'function') {
                onError('webgl-unavailable');
            }
            return;
        }
        let loadedThree = null;
        try {
            const mod = await import('three');
            loadedThree = mod.default || mod;
        } catch (err) {
            if (!disposed && typeof onError === 'function') {
                onError('three-load-failed');
            }
            return;
        }
        if (disposed) return;

        THREE = loadedThree;
        try {
            if (typeof document !== 'undefined') {
                const probe = document.createElement('canvas');
                const pgl = probe.getContext('webgl2') || probe.getContext('webgl');
                if (pgl) {
                    const ext = pgl.getExtension('WEBGL_debug_renderer_info');
                    const rName = ext ? String(pgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
                    isSoftwareWebGL = /SwiftShader|llvmpipe|Software/i.test(rName);
                    const lose = pgl.getExtension('WEBGL_lose_context');
                    if (lose) lose.loseContext();
                }
            }
            renderer = new THREE.WebGLRenderer({
                antialias: !isSoftwareWebGL,
                alpha: true,
                powerPreference: 'high-performance',
            });
        } catch (err) {
            renderer = null;
            if (!disposed && typeof onError === 'function') {
                onError('webgl-unavailable');
            }
            return;
        }

        const dpr = isSoftwareWebGL
            ? 1
            : (typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1);
        renderer.setPixelRatio(dpr);
        renderer.setSize(viewportW, viewportH, false);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

        if (container) {
            while (container.firstChild) {
                container.removeChild(container.firstChild);
            }
            container.appendChild(renderer.domElement);
        }

        sharedTextures = acquireSharedTextures(THREE);
        scene = new THREE.Scene();

        // Balanced three-point studio lighting
        const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.96);
        hemiLight.position.set(0, 12, 0);
        scene.add(hemiLight);

        const keyLight = new THREE.DirectionalLight(0xffffff, 0.82);
        keyLight.position.set(6, 11, 8);
        scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
        fillLight.position.set(-8, 7, -6);
        scene.add(fillLight);

        const floorGeo = new THREE.PlaneGeometry(36, 36);
        const floorMat = new THREE.MeshBasicMaterial({
            map: sharedTextures.floorGrid,
        });
        floorMesh = new THREE.Mesh(floorGeo, floorMat);
        floorMesh.rotation.x = -Math.PI / 2;
        floorMesh.position.set(-2.2, -0.082, 0);
        scene.add(floorMesh);

        perspCamera = new THREE.PerspectiveCamera(36, Math.max(0.2, viewportW / Math.max(1, viewportH)), 0.1, 100);
        orthoCamera = new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 50);
        activeCamera = perspCamera;

        if (currentConfig) {
            buildSceneFromConfig();
        }
        emitState();
    };

    initialize();

    return {
        setConfig(nextConfig, { preserveCamera = false } = {}) {
            if (disposed || !nextConfig) return;
            const isFirstConfig = !currentConfig;
            currentConfig = nextConfig;
            const v = nextConfig.view && typeof nextConfig.view === 'object' ? nextConfig.view : {};
            const nextInitial = {
                azimuthDeg: Number.isFinite(Number(v.azimuthDeg)) ? normalizeAzimuthDeg(Number(v.azimuthDeg)) : 40,
                elevationDeg: Number.isFinite(Number(v.elevationDeg)) ? clampNumber(Number(v.elevationDeg), ELEVATION_MIN_DEG, ELEVATION_MAX_DEG) : 20,
                zoom: Number.isFinite(Number(v.zoom)) ? clampNumber(Number(v.zoom), ZOOM_MIN, ZOOM_MAX) : 1,
                autoRotate: v.autoRotate !== false,
                direction: v.direction === 'ccw' ? 'ccw' : 'cw',
                speedDegPerSec: Number.isFinite(Number(v.speedDegPerSec)) ? clampNumber(Number(v.speedDegPerSec), 1, 30) : 6,
                resumeDelayMs: Number.isInteger(Number(v.resumeDelayMs)) ? clampNumber(Number(v.resumeDelayMs), 0, 60000) : 5000,
            };
            const initialChanged = JSON.stringify(initialViewConfig) !== JSON.stringify(nextInitial);
            initialViewConfig = nextInitial;

            if (isFirstConfig || (!preserveCamera && initialChanged)) {
                azimuthDeg = initialViewConfig.azimuthDeg;
                elevationDeg = initialViewConfig.elevationDeg;
                zoom = initialViewConfig.zoom;
                if (isFirstConfig) {
                    userAutoRotateEnabled = initialViewConfig.autoRotate;
                    idleReady = true;
                }
            }

            if (THREE && scene) {
                buildSceneFromConfig();
                emitState();
            }
        },

        resize(width, height) {
            if (disposed) return;
            const nextW = Math.max(1, Math.round(Number(width) || 1));
            const nextH = Math.max(1, Math.round(Number(height) || 1));
            if (nextW === viewportW && nextH === viewportH) return;
            viewportW = nextW;
            viewportH = nextH;
            if (renderer) {
                renderer.setSize(viewportW, viewportH, false);
                updateCameras();
                needsRender = true;
                requestLoop();
            }
            emitState();
        },

        setActive(active) {
            if (disposed) return;
            const nextActive = Boolean(active);
            if (frameActive === nextActive) return;
            frameActive = nextActive;
            if (!frameActive) {
                stopLoop();
                clearResumeTimer();
            } else {
                lastFrameTimeMs = 0;
                if (userAutoRotateEnabled && viewMode === 'orbit' && !selectedUid && !isPointerInteracting) {
                    idleReady = true;
                }
                needsRender = true;
                requestLoop();
            }
            emitState();
        },

        onInteractionStart() {
            if (disposed) return;
            isPointerInteracting = true;
            idleReady = false;
            clearResumeTimer();
            emitState();
        },

        onInteractionEnd() {
            if (disposed) return;
            isPointerInteracting = false;
            scheduleIdleResume();
            emitState();
            requestLoop();
        },

        applyOrbitDelta(dx, dy) {
            if (disposed || viewMode === 'top') return;
            azimuthDeg = normalizeAzimuthDeg(azimuthDeg - dx * 0.42);
            elevationDeg = clampNumber(elevationDeg + dy * 0.32, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG);
            updateCameras();
            if (viewMode === 'inside') {
                applyInsideCutawayAndSelection();
            }
            needsRender = true;
            requestLoop();
            emitState();
        },

        applyZoomFactor(factor) {
            if (disposed || !Number.isFinite(factor) || factor <= 0) return;
            zoom = clampNumber(zoom * factor, ZOOM_MIN, ZOOM_MAX);
            updateCameras();
            needsRender = true;
            requestLoop();
            emitState();
        },

        setAutoRotatePreference(enabled) {
            if (disposed) return;
            userAutoRotateEnabled = Boolean(enabled);
            clearResumeTimer();
            idleReady = userAutoRotateEnabled;
            emitState();
            if (userAutoRotateEnabled) {
                needsRender = true;
                requestLoop();
            }
        },

        setSelectedUid(uid) {
            if (disposed) return;
            const normalized = uid && currentLayout && currentLayout.allByUid[uid] ? uid : null;
            if (selectedUid === normalized) return;
            selectedUid = normalized;
            clearResumeTimer();
            if (selectedUid) {
                idleReady = false;
            } else {
                scheduleIdleResume();
            }
            applyInsideCutawayAndSelection();
            needsRender = true;
            requestLoop();
            emitState();
        },

        setViewMode(nextMode) {
            if (disposed) return;
            const targetMode = ['orbit', 'top', 'inside'].includes(nextMode) ? nextMode : 'orbit';
            if (targetMode === viewMode) return;

            if (targetMode === 'inside' && viewMode !== 'inside') {
                savedPreInsideState = {
                    viewMode,
                    azimuthDeg,
                    elevationDeg,
                    zoom,
                };
                // Position camera so aisle direction & target row are unobstructed
                const selItem = selectedUid && currentLayout && currentLayout.allByUid[selectedUid];
                if (selItem && selItem.rowKey === 'A' && currentLayout.rowMode === 'double') {
                    azimuthDeg = 142;
                    elevationDeg = 26;
                } else {
                    azimuthDeg = 38;
                    elevationDeg = 26;
                }
                zoom = Math.max(zoom, 1.04);
            }

            viewMode = targetMode;
            clearResumeTimer();
            if (viewMode === 'orbit') {
                scheduleIdleResume();
            } else {
                idleReady = false;
            }
            updateCameras();
            applyInsideCutawayAndSelection();
            needsRender = true;
            requestLoop();
            emitState();
        },

        exitInsideView() {
            if (disposed || viewMode !== 'inside') return;
            if (savedPreInsideState) {
                viewMode = savedPreInsideState.viewMode === 'top' ? 'top' : 'orbit';
                azimuthDeg = savedPreInsideState.azimuthDeg;
                elevationDeg = savedPreInsideState.elevationDeg;
                zoom = savedPreInsideState.zoom;
                savedPreInsideState = null;
            } else {
                viewMode = 'orbit';
            }
            if (viewMode === 'orbit') {
                scheduleIdleResume();
            }
            updateCameras();
            applyInsideCutawayAndSelection();
            needsRender = true;
            requestLoop();
            emitState();
        },

        focusDevice(uid, { enterInside = false } = {}) {
            if (disposed || !currentLayout) return;
            const item = uid && currentLayout.allByUid[uid];
            if (!item || !item.visible) return;
            selectedUid = item.uid;
            clearResumeTimer();
            idleReady = false;

            if (enterInside && currentLayout.rowMode === 'double') {
                if (viewMode !== 'inside') {
                    savedPreInsideState = {
                        viewMode,
                        azimuthDeg,
                        elevationDeg,
                        zoom,
                    };
                }
                viewMode = 'inside';
                azimuthDeg = item.rowKey === 'A' ? 142 : 38;
                elevationDeg = 26;
                zoom = 1.06;
            }
            updateCameras();
            applyInsideCutawayAndSelection();
            needsRender = true;
            requestLoop();
            emitState();
            if (typeof onSelect === 'function') {
                onSelect(selectedUid);
            }
        },

        pickAtNormalized(u, v) {
            if (disposed || !THREE || !activeCamera || !pickableMeshes.length) return null;
            const ndcX = u * 2 - 1;
            const ndcY = -(v * 2 - 1);
            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), activeCamera);

            const occludingRow = determineOccludingRowKey();
            const candidates = occludingRow
                ? pickableMeshes.filter((m) => m.userData && m.userData.rowKey !== occludingRow)
                : pickableMeshes;

            const hits = raycaster.intersectObjects(candidates, false);
            const hitUid = hits.length > 0 && hits[0].object && hits[0].object.userData
                ? hits[0].object.userData.uid
                : null;
            this.setSelectedUid(hitUid);
            if (typeof onSelect === 'function') {
                onSelect(hitUid);
            }
            return hitUid;
        },

        getCameraAngles() {
            return {
                azimuthDeg: Math.round(azimuthDeg),
                elevationDeg: Math.round(elevationDeg),
                zoom: Math.round(zoom * 100) / 100,
            };
        },

        reset() {
            if (disposed) return;
            savedPreInsideState = null;
            viewMode = 'orbit';
            selectedUid = null;
            azimuthDeg = initialViewConfig.azimuthDeg;
            elevationDeg = initialViewConfig.elevationDeg;
            zoom = initialViewConfig.zoom;
            // Preserve user's manual pause preference per Section 07.
            clearResumeTimer();
            idleReady = userAutoRotateEnabled;
            updateCameras();
            applyInsideCutawayAndSelection();
            if (typeof onSelect === 'function') {
                onSelect(null);
            }
            needsRender = true;
            requestLoop();
            emitState();
        },

        dispose() {
            if (disposed) return;
            disposed = true;
            stopLoop();
            clearResumeTimer();
            if (renderer && renderer.domElement) {
                renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
                if (renderer.domElement.parentNode) {
                    renderer.domElement.parentNode.removeChild(renderer.domElement);
                }
            }
            if (modelRoot && scene) {
                scene.remove(modelRoot);
                disposeObjectTree(modelRoot, ownedTextures);
                modelRoot = null;
            }
            if (floorMesh && scene) {
                scene.remove(floorMesh);
                disposeObjectTree(floorMesh, []);
                floorMesh = null;
            }
            if (renderer) {
                if (typeof renderer.dispose === 'function') {
                    renderer.dispose();
                }
                renderer = null;
            }
            if (sharedTextures) {
                releaseSharedTextures();
                sharedTextures = null;
            }
            scene = null;
            perspCamera = null;
            orthoCamera = null;
            activeCamera = null;
            pickableMeshes = [];
        },
    };
};
