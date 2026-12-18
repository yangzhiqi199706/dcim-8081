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

const estimateCanvasTextWidth = (ctx, str, fontPx) => {
    const text = String(str || '');
    if (!text) return 0;
    if (ctx && typeof ctx.measureText === 'function') {
        const m = ctx.measureText(text);
        if (m && Number.isFinite(m.width) && m.width > 0) {
            return m.width;
        }
    }
    return text.length * fontPx * 0.62;
};

const middleEllipsizePreserveTail = (text, maxChars) => {
    const str = String(text || '');
    if (str.length <= maxChars) return str;
    const tailLen = Math.max(6, Math.floor((maxChars - 1) * 0.62));
    const headLen = Math.max(3, maxChars - 1 - tailLen);
    return `${str.slice(0, headLen)}...${str.slice(-tailLen)}`;
};

const splitCodeIntoTwoLines = (text) => {
    const str = String(text || '').trim();
    const mid = Math.floor(str.length / 2);
    const minIdx = Math.max(2, Math.floor(str.length * 0.28));
    const maxIdx = Math.min(str.length - 2, Math.ceil(str.length * 0.72));
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = minIdx; i <= maxIdx; i += 1) {
        const ch = str[i];
        if (ch === '-' || ch === '_' || ch === '/' || ch === '.' || ch === ':' || ch === ' ') {
            const dist = Math.abs(i - mid);
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = i;
            }
        }
    }
    if (bestIdx !== -1) {
        const splitPos = str[bestIdx] === ' ' ? bestIdx : bestIdx + 1;
        return [str.slice(0, splitPos).trim(), str.slice(splitPos).trim()];
    }
    return [str.slice(0, mid), str.slice(mid)];
};

const createNameplateTexture = (THREE, code, type) => {
    const W = 384;
    const H = 112;
    const pair = createCanvas2D(W, H);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    const accentMap = {
        it: '#38bdf8',
        cooling: '#2dd4bf',
        power: '#facc15',
        blank: '#94a3b8',
    };
    const accent = accentMap[type] || '#38bdf8';
    ctx.fillStyle = '#0b1324';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    ctx.fillStyle = accent;
    ctx.fillRect(14, 18, 10, H - 36);

    const rawText = String(code || '').trim();
    const maxTextW = W - 52;
    const centerX = 200;

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let fittedSinglePx = 0;
    for (let px = 46; px >= 20; px -= 2) {
        ctx.font = `bold ${px}px Arial, sans-serif`;
        if (estimateCanvasTextWidth(ctx, rawText, px) <= maxTextW) {
            fittedSinglePx = px;
            break;
        }
    }

    if (fittedSinglePx > 0) {
        ctx.font = `bold ${fittedSinglePx}px Arial, sans-serif`;
        ctx.fillText(rawText, centerX, H / 2 + 1);
    } else {
        const [rawL1, rawL2] = splitCodeIntoTwoLines(rawText);
        let fittedTwoPx = 16;
        for (let px = 30; px >= 16; px -= 2) {
            ctx.font = `bold ${px}px Arial, sans-serif`;
            const w1 = estimateCanvasTextWidth(ctx, rawL1, px);
            const w2 = estimateCanvasTextWidth(ctx, rawL2, px);
            if (w1 <= maxTextW && w2 <= maxTextW) {
                fittedTwoPx = px;
                break;
            }
        }
        ctx.font = `bold ${fittedTwoPx}px Arial, sans-serif`;
        const maxCharsPerLine = Math.max(16, Math.floor(maxTextW / (fittedTwoPx * 0.62)));
        const line1 = estimateCanvasTextWidth(ctx, rawL1, fittedTwoPx) <= maxTextW
            ? rawL1
            : middleEllipsizePreserveTail(rawL1, maxCharsPerLine);
        const line2 = estimateCanvasTextWidth(ctx, rawL2, fittedTwoPx) <= maxTextW
            ? rawL2
            : middleEllipsizePreserveTail(rawL2, maxCharsPerLine);
        ctx.fillText(line1, centerX, H * 0.34);
        ctx.fillText(line2, centerX, H * 0.68);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.__mm3dText = rawText;
    tex.needsUpdate = true;
    return tex;
};

const createHeaderStripTexture = (THREE, text) => {
    const W = 768;
    const H = 128;
    const pair = createCanvas2D(W, H);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#072a4f');
    grad.addColorStop(0.5, '#0b4a84');
    grad.addColorStop(1, '#072a4f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    const rawText = String(text || '').trim();
    const maxW = W - 56;
    let fontPx = 20;
    for (let px = 48; px >= 20; px -= 2) {
        ctx.font = `bold ${px}px Arial, sans-serif`;
        if (estimateCanvasTextWidth(ctx, rawText, px) <= maxW) {
            fontPx = px;
            break;
        }
    }
    ctx.fillStyle = '#e0f2fe';
    ctx.font = `bold ${fontPx}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const shown = estimateCanvasTextWidth(ctx, rawText, fontPx) <= maxW
        ? rawText
        : middleEllipsizePreserveTail(rawText, 42);
    ctx.fillText(shown, W / 2, H / 2 + 1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.__mm3dText = rawText;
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

    const rawTitle = String(moduleName || '').trim();
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '14px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(middleEllipsizePreserveTail(rawTitle, isPortrait ? 14 : 22), w - 22, 32);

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
    tex.__mm3dText = `${kind}:${rawTitle}`;
    tex.needsUpdate = true;
    return tex;
};

const createContactShadowTexture = (THREE) => {
    const pair = createCanvas2D(256, 256);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    const grad = ctx.createRadialGradient(128, 128, 36, 128, 128, 126);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.22)');
    grad.addColorStop(0.68, 'rgba(15, 23, 42, 0.10)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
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
        rendererFactory,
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
    let contactShadowTexture = null;
    let sharedTextures = null;
    const dynamicTextureCache = new Map();
    let structureBuildCount = 0;
    let textureCreateCount = 0;
    let lastStructureSig = '';
    let lastAppearanceSig = '';

    // Structured sub-groups for instant visibility / inside-view cutaway updates
    let roofGroup = null;
    let traysGroup = null;
    let labelsGroup = null;
    let selectionGroup = null;
    const rowVisualBuckets = { A: [], B: [] };
    const endVisualBuckets = { front: [], rear: [] };
    let raycastObjects = [];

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
    let pendingSelectedUid;
    let idleReady = true;
    let resumeTimerId = null;

    let rafId = null;
    let lastFrameTimeMs = 0;
    let needsRender = true;
    let lastAnchorKey = '';
    let isSoftwareWebGL = false;

    const acquireDynamicTexture = (cacheKey, builder) => {
        if (dynamicTextureCache.has(cacheKey)) {
            return dynamicTextureCache.get(cacheKey);
        }
        const created = builder();
        if (created) {
            dynamicTextureCache.set(cacheKey, created);
            textureCreateCount += 1;
        }
        return created;
    };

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

    const segmentIntersectsAabbM = (p0, p1, boxM) => {
        let tMin = 0;
        let tMax = 1;
        const axes = ['x', 'y', 'z'];
        for (let i = 0; i < 3; i += 1) {
            const ax = axes[i];
            const d = p1[ax] - p0[ax];
            if (Math.abs(d) < 1e-8) {
                if (p0[ax] < boxM.min[ax] || p0[ax] > boxM.max[ax]) {
                    return false;
                }
            } else {
                const inv = 1 / d;
                let t1 = (boxM.min[ax] - p0[ax]) * inv;
                let t2 = (boxM.max[ax] - p0[ax]) * inv;
                if (t1 > t2) {
                    const tmp = t1;
                    t1 = t2;
                    t2 = tmp;
                }
                if (t1 > tMin) tMin = t1;
                if (t2 < tMax) tMax = t2;
                if (tMin > tMax) return false;
            }
        }
        return tMax > 0.001 && tMin < 0.999;
    };

    const buildSamplePointsForBoxMm = (boxMm) => {
        const minX = boxMm.minX * MM_TO_M;
        const maxX = boxMm.maxX * MM_TO_M;
        const minY = boxMm.minY * MM_TO_M;
        const maxY = boxMm.maxY * MM_TO_M;
        const minZ = boxMm.minZ * MM_TO_M;
        const maxZ = boxMm.maxZ * MM_TO_M;
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const ix0 = minX + (maxX - minX) * 0.12;
        const ix1 = maxX - (maxX - minX) * 0.12;
        const iy0 = minY + (maxY - minY) * 0.12;
        const iy1 = maxY - (maxY - minY) * 0.12;
        const iz0 = minZ + (maxZ - minZ) * 0.12;
        const iz1 = maxZ - (maxZ - minZ) * 0.12;
        return [
            { x: cx, y: cy, z: cz },
            { x: cx, y: cy, z: minZ },
            { x: cx, y: cy, z: maxZ },
            { x: minX, y: cy, z: cz },
            { x: maxX, y: cy, z: cz },
            { x: cx, y: iy0, z: minZ },
            { x: cx, y: iy0, z: maxZ },
            { x: ix0, y: iy0, z: iz0 },
            { x: ix1, y: iy0, z: iz0 },
            { x: ix0, y: iy1, z: iz0 },
            { x: ix1, y: iy1, z: iz0 },
            { x: ix0, y: iy0, z: iz1 },
            { x: ix1, y: iy0, z: iz1 },
            { x: ix0, y: iy1, z: iz1 },
            { x: ix1, y: iy1, z: iz1 },
        ];
    };

    const computeRowAabbM = (rowObj) => {
        if (!rowObj || !Array.isArray(rowObj.items) || rowObj.items.length === 0) {
            return null;
        }
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        rowObj.items.forEach((it) => {
            if (it.boxMm.minX < minX) minX = it.boxMm.minX;
            if (it.boxMm.maxX > maxX) maxX = it.boxMm.maxX;
            if (it.boxMm.minY < minY) minY = it.boxMm.minY;
            if (it.boxMm.maxY > maxY) maxY = it.boxMm.maxY;
            if (it.boxMm.minZ < minZ) minZ = it.boxMm.minZ;
            if (it.boxMm.maxZ > maxZ) maxZ = it.boxMm.maxZ;
        });
        return {
            min: { x: minX * MM_TO_M, y: minY * MM_TO_M, z: minZ * MM_TO_M },
            max: { x: maxX * MM_TO_M, y: maxY * MM_TO_M, z: maxZ * MM_TO_M },
        };
    };

    const determineOccludingRowKey = () => {
        if (viewMode !== 'inside' || !currentLayout || currentLayout.rowMode !== 'double') {
            return null;
        }
        const camPos = activeCamera
            ? activeCamera.position
            : { x: 2, y: 2.5, z: 3 };

        // Target-centric cutaway (P1-02): NEVER fade the target device's own row;
        // fade the opposite row ONLY while it physically occludes line-of-sight to target.
        if (selectedUid && currentLayout.allByUid[selectedUid] && currentLayout.allByUid[selectedUid].visible) {
            const target = currentLayout.allByUid[selectedUid];
            const otherRowKey = target.rowKey === 'A' ? 'B' : 'A';
            const otherRowBoxM = computeRowAabbM(currentLayout.rows[otherRowKey]);
            if (!otherRowBoxM) return null;
            const samples = buildSamplePointsForBoxMm(target.boxMm);
            const occluded = samples.some((pt) => segmentIntersectsAabbM(camPos, pt, otherRowBoxM));
            return occluded ? otherRowKey : null;
        }

        const centerZ = currentLayout.boundsMm.center.z * MM_TO_M;
        return camPos.z >= centerZ ? 'A' : 'B';
    };

    const determineOccludingEndKeys = () => {
        if (viewMode !== 'inside' || !currentLayout || currentLayout.rowMode !== 'double') {
            return [];
        }
        const camPos = activeCamera
            ? activeCamera.position
            : { x: 2, y: 2.5, z: 3 };
        const result = [];
        const b = currentLayout.boundsMm;
        const target = selectedUid && currentLayout.allByUid[selectedUid] && currentLayout.allByUid[selectedUid].visible
            ? currentLayout.allByUid[selectedUid]
            : null;
        const targetSamples = target ? buildSamplePointsForBoxMm(target.boxMm) : null;

        ['front', 'rear'].forEach((endKey) => {
            const isVisible = endKey === 'front'
                ? currentLayout.visibility.frontDoor
                : currentLayout.visibility.rearDoor;
            if (!isVisible) return;
            const surf = currentLayout.endSurfaces[endKey];
            const planeXM = surf.planeX * MM_TO_M;
            const endBoxM = {
                min: {
                    x: planeXM - 0.14,
                    y: 0,
                    z: b.minZ * MM_TO_M - 0.04,
                },
                max: {
                    x: planeXM + 0.14,
                    y: (surf.envelopeHeightMm || currentLayout.structureHeightMm) * MM_TO_M + 0.04,
                    z: b.maxZ * MM_TO_M + 0.04,
                },
            };
            const cameraOutsideEnd = endKey === 'front'
                ? camPos.x > planeXM - 0.08
                : camPos.x < planeXM + 0.08;
            if (targetSamples) {
                const blocksTarget = targetSamples.some((pt) => segmentIntersectsAabbM(camPos, pt, endBoxM));
                if (blocksTarget || cameraOutsideEnd) {
                    result.push(endKey);
                }
            } else if (cameraOutsideEnd) {
                result.push(endKey);
            }
        });
        return result;
    };

    const applyBackgroundMode = () => {
        const isTransparentBg = Boolean(currentConfig && currentConfig.appearance && currentConfig.appearance.background === 'transparent');
        if (floorMesh) {
            floorMesh.visible = !isTransparentBg;
        }
        if (renderer && typeof renderer.setClearColor === 'function') {
            if (isTransparentBg) {
                renderer.setClearColor(0x000000, 0);
            } else {
                renderer.setClearColor(0xeef3f9, 1);
            }
        }
    };

    const applyInsideCutawayAndSelection = () => {
        if (!THREE || !modelRoot || !currentLayout) return;

        if (currentLayout.rowMode === 'single' && viewMode === 'inside') {
            viewMode = 'orbit';
            savedPreInsideState = null;
        }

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

        const occludingEnds = determineOccludingEndKeys();
        ['front', 'rear'].forEach((ek) => {
            const translucent = isInside && occludingEnds.includes(ek);
            endVisualBuckets[ek].forEach((entry) => {
                if (entry.isLine) {
                    entry.material.transparent = true;
                    entry.material.opacity = translucent ? 0.12 : entry.baseOpacity;
                } else if (entry.isGlass) {
                    entry.material.opacity = translucent ? 0.06 : entry.baseOpacity;
                } else {
                    const mats = Array.isArray(entry.mesh.material) ? entry.mesh.material : [entry.mesh.material];
                    mats.forEach((mat) => {
                        if (!mat) return;
                        mat.transparent = translucent;
                        mat.opacity = translucent ? 0.15 : 1.0;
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
        const aspect = Math.max(0.05, viewportW / Math.max(1, viewportH));
        const bounds = currentLayout.boundsMm;
        const cx = bounds.center.x * MM_TO_M;
        const cy = bounds.center.y * MM_TO_M;
        const cz = bounds.center.z * MM_TO_M;
        const radiusM = Math.max(1.5, (bounds.visualRadius || bounds.radius) * MM_TO_M);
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
            orthoCamera.updateMatrixWorld(true);
            activeCamera = orthoCamera;
        } else {
            const fovRad = perspCamera.fov * DEG_TO_RAD;
            const halfV = Math.tan(fovRad / 2);
            const halfH = Math.max(0.02, halfV * aspect);
            const minHalfTan = Math.min(halfV, halfH);
            const sinHalfAngle = minHalfTan / Math.sqrt(1 + minHalfTan * minHalfTan);
            const fitDist = (radiusM / sinHalfAngle) * 1.08;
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
            perspCamera.lookAt(cx, cy * 0.94, cz);
            perspCamera.updateProjectionMatrix();
            perspCamera.updateMatrixWorld(true);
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
        activeCamera.updateMatrixWorld(true);
        const anchorWorld = new THREE.Vector3(
            target.centerMm.x * MM_TO_M,
            viewMode === 'top' ? (target.boxMm.maxY * MM_TO_M + 0.02) : (target.boxMm.maxY * MM_TO_M * 0.92),
            target.centerMm.z * MM_TO_M
        );
        anchorWorld.project(activeCamera);
        const sx = (anchorWorld.x * 0.5 + 0.5) * viewportW;
        const sy = (-anchorWorld.y * 0.5 + 0.5) * viewportH;
        const inNdc = anchorWorld.x >= -1 && anchorWorld.x <= 1
            && anchorWorld.y >= -1 && anchorWorld.y <= 1
            && anchorWorld.z >= -1 && anchorWorld.z <= 1;
        const inPixels = sx >= 0 && sx <= viewportW && sy >= 0 && sy <= viewportH;
        const visible = inNdc && inPixels;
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
        structureBuildCount += 1;
        currentLayout = computeMicroModuleLayout(currentConfig);

        if (currentLayout.rowMode === 'single' && viewMode === 'inside') {
            viewMode = 'orbit';
            savedPreInsideState = null;
        }

        if (modelRoot) {
            scene.remove(modelRoot);
            disposeObjectTree(modelRoot, null);
            modelRoot = null;
        }
        rowVisualBuckets.A = [];
        rowVisualBuckets.B = [];
        endVisualBuckets.front = [];
        endVisualBuckets.rear = [];
        raycastObjects = [];

        modelRoot = new THREE.Group();
        roofGroup = new THREE.Group();
        traysGroup = new THREE.Group();
        labelsGroup = new THREE.Group();
        selectionGroup = new THREE.Group();

        applyBackgroundMode();

        // 1. Raised architectural base plinth + soft contact shadow
        const b = currentLayout.boundsMm;
        const plinthW = (b.maxX - b.minX) * MM_TO_M + 0.22;
        const plinthD = (b.maxZ - b.minZ) * MM_TO_M + 0.22;

        if (!contactShadowTexture) {
            contactShadowTexture = createContactShadowTexture(THREE);
        }
        if (contactShadowTexture) {
            const shadowGeo = new THREE.PlaneGeometry(plinthW + 0.72, plinthD + 0.72);
            const shadowMat = new THREE.MeshBasicMaterial({
                map: contactShadowTexture,
                transparent: true,
                depthWrite: false,
            });
            const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
            shadowMesh.rotation.x = -Math.PI / 2;
            shadowMesh.position.set(b.center.x * MM_TO_M, -0.080, b.center.z * MM_TO_M);
            shadowMesh.userData = { kind: 'decor', part: 'contactShadow', excludeFromBounds: true };
            modelRoot.add(shadowMesh);
        }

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
        const plinthGeo = new THREE.BoxGeometry(plinthW, 0.076, plinthD);
        const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
        plinthMesh.position.set(b.center.x * MM_TO_M, -0.038, b.center.z * MM_TO_M);
        plinthMesh.userData = { kind: 'occluder', part: 'plinth' };
        modelRoot.add(plinthMesh);
        raycastObjects.push(plinthMesh);

        const plinthStepGeo = new THREE.BoxGeometry(plinthW + 0.08, 0.022, plinthD + 0.08);
        const plinthStep = new THREE.Mesh(plinthStepGeo, plinthTrimMat);
        plinthStep.position.set(b.center.x * MM_TO_M, -0.07, b.center.z * MM_TO_M);
        plinthStep.userData = { kind: 'occluder', part: 'plinthStep' };
        modelRoot.add(plinthStep);
        raycastObjects.push(plinthStep);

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
                kind: 'device',
                uid: item.uid,
                code: item.code,
                rowKey: item.rowKey,
                type: item.type,
            };
            modelRoot.add(mesh);
            raycastObjects.push(mesh);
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
                const labelCacheKey = `label:${item.type}:${item.code}`;
                const labelTex = acquireDynamicTexture(labelCacheKey, () => createNameplateTexture(THREE, item.code, item.type));
                if (labelTex) {
                    const labelW = Math.min(w * 0.84, 0.36);
                    const labelH = labelW * 0.29;
                    const labelMat = new THREE.MeshBasicMaterial({
                        map: labelTex,
                        side: THREE.FrontSide,
                    });
                    const plateUserData = {
                        kind: 'device',
                        uid: item.uid,
                        code: item.code,
                        rowKey: item.rowKey,
                        type: item.type,
                        isLabel: true,
                        group: 'labels',
                    };

                    // +Z face nameplate
                    const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(labelW, labelH), labelMat);
                    frontPlate.position.set(cx, item.boxMm.maxY * MM_TO_M - 0.09, cz + d / 2 + 0.004);
                    frontPlate.userData = plateUserData;
                    labelsGroup.add(frontPlate);
                    raycastObjects.push(frontPlate);
                    rowVisualBuckets[item.rowKey].push({ mesh: frontPlate, isLabel: true });

                    // -Z face nameplate
                    const backPlate = new THREE.Mesh(new THREE.PlaneGeometry(labelW, labelH), labelMat);
                    backPlate.rotation.y = Math.PI;
                    backPlate.position.set(cx, item.boxMm.maxY * MM_TO_M - 0.09, cz - d / 2 - 0.004);
                    backPlate.userData = plateUserData;
                    labelsGroup.add(backPlate);
                    raycastObjects.push(backPlate);
                    rowVisualBuckets[item.rowKey].push({ mesh: backPlate, isLabel: true });

                    // Top roof nameplate oriented left-to-right (+X right, -Z up) for Top View!
                    const topLabelW = Math.min(w * 0.88, 0.46);
                    const topLabelH = topLabelW * 0.30;
                    const topPlate = new THREE.Mesh(new THREE.PlaneGeometry(topLabelW, topLabelH), labelMat);
                    topPlate.rotation.x = -Math.PI / 2;
                    topPlate.position.set(cx, item.boxMm.maxY * MM_TO_M + 0.006, cz);
                    topPlate.userData = plateUserData;
                    labelsGroup.add(topPlate);
                    raycastObjects.push(topPlate);
                    rowVisualBuckets[item.rowKey].push({ mesh: topPlate, isLabel: true });
                }
            }
        });

        // 3. Rear length-gap & vertical height-gap indicators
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

        if (Array.isArray(currentLayout.heightGaps) && currentLayout.heightGaps.length > 0) {
            currentLayout.heightGaps.forEach((hg) => {
                const bx = hg.boxMm;
                const gw = Math.max(0.05, (bx.maxX - bx.minX) * MM_TO_M);
                const gh = Math.max(0.02, (bx.maxY - bx.minY) * MM_TO_M);
                const gd = Math.max(0.05, (bx.maxZ - bx.minZ) * MM_TO_M);
                const hgGeo = new THREE.BoxGeometry(gw, gh, gd);
                const hgEdges = new THREE.EdgesGeometry(hgGeo);
                hgGeo.dispose();
                const hgMat = new THREE.LineBasicMaterial({
                    color: 0xf59e0b,
                    transparent: true,
                    opacity: 0.85,
                });
                const hgLine = new THREE.LineSegments(hgEdges, hgMat);
                hgLine.position.set(
                    ((bx.minX + bx.maxX) * 0.5) * MM_TO_M,
                    ((bx.minY + bx.maxY) * 0.5) * MM_TO_M,
                    ((bx.minZ + bx.maxZ) * 0.5) * MM_TO_M
                );
                modelRoot.add(hgLine);
                rowVisualBuckets[hg.rowKey].push({
                    mesh: hgLine,
                    material: hgMat,
                    baseOpacity: 0.85,
                    isLine: true,
                });
            });
        }

        // 4. End Doors & 6 Independent Screen Slots
        const registerEndOpaqueMesh = (endKey, mesh, part) => {
            mesh.userData = { kind: 'occluder', endKey, part };
            modelRoot.add(mesh);
            raycastObjects.push(mesh);
            endVisualBuckets[endKey].push({ mesh, isLine: false });
        };

        const buildEndDoorAssembly = (endKey) => {
            const surf = currentLayout.endSurfaces[endKey];
            const normalX = surf.normalX; // +1 front, -1 rear
            const frameThicknessM = 0.064;
            const doorPlaneX = surf.planeX * MM_TO_M + normalX * (frameThicknessM / 2);

            const panelMat = createSurfaceMat({
                color: 0x223042,
                roughness: 0.46,
                metalness: 0.32,
            });
            const frameMat = createSurfaceMat({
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
            const handleMat = createSurfaceMat({
                color: 0xe2e8f0,
                roughness: 0.25,
                metalness: 0.75,
            });

            // Left & right solid metallic side panels (using actual per-end cabinet height & depth!)
            ['left', 'right'].forEach((sideKey) => {
                const s = surf[sideKey];
                const pw = s.widthMm * MM_TO_M;
                const ph = s.heightMm * MM_TO_M;
                const panelGeo = new THREE.BoxGeometry(frameThicknessM, ph, pw);
                const panelMesh = new THREE.Mesh(panelGeo, panelMat);
                panelMesh.position.set(doorPlaneX, s.centerMm.y * MM_TO_M, s.centerMm.z * MM_TO_M);
                registerEndOpaqueMesh(endKey, panelMesh, `sidePanel:${sideKey}`);

                const pEdges = new THREE.EdgesGeometry(panelGeo);
                const pLineMat = new THREE.LineBasicMaterial({ color: 0x3b4f68, transparent: true, opacity: 0.5 });
                const pLine = new THREE.LineSegments(pEdges, pLineMat);
                pLine.position.copy(panelMesh.position);
                modelRoot.add(pLine);
                endVisualBuckets[endKey].push({
                    mesh: pLine,
                    material: pLineMat,
                    baseOpacity: 0.5,
                    isLine: true,
                });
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
            registerEndOpaqueMesh(endKey, beamMesh, 'headerBeam');

            // Central double framed glass doors below header lintel
            const doorH = surf.doorClearHeightMm * MM_TO_M;
            const halfAisle = (currentLayout.aisleWidthMm * MM_TO_M) / 2;
            [-1, 1].forEach((leafSign) => {
                const leafW = halfAisle - 0.006;
                const leafCenterZ = leafSign * (halfAisle / 2);

                // Transparent glass pane (fades further in cutaway; does not act as opaque blocker)
                const paneGeo = new THREE.BoxGeometry(0.016, doorH - 0.08, Math.max(0.1, leafW - 0.08));
                const paneMesh = new THREE.Mesh(paneGeo, glassMat);
                paneMesh.position.set(doorPlaneX, doorH / 2, leafCenterZ);
                modelRoot.add(paneMesh);
                endVisualBuckets[endKey].push({
                    mesh: paneMesh,
                    material: glassMat,
                    baseOpacity: 0.26,
                    isGlass: true,
                });

                // Top/bottom/left/right opaque door frame stiles
                const stileVGeo = new THREE.BoxGeometry(0.036, doorH, 0.042);
                const outerStile = new THREE.Mesh(stileVGeo, frameMat);
                outerStile.position.set(doorPlaneX, doorH / 2, leafSign * (halfAisle - 0.022));
                const innerStile = new THREE.Mesh(stileVGeo, frameMat);
                innerStile.position.set(doorPlaneX, doorH / 2, leafSign * 0.022);
                registerEndOpaqueMesh(endKey, outerStile, 'doorFrame');
                registerEndOpaqueMesh(endKey, innerStile, 'doorFrame');

                // Stainless vertical handle near center seam
                const handleGeo = new THREE.BoxGeometry(0.024, 0.34, 0.016);
                const handleMesh = new THREE.Mesh(handleGeo, handleMat);
                handleMesh.position.set(
                    doorPlaneX + normalX * 0.028,
                    doorH * 0.52,
                    leafSign * 0.068
                );
                registerEndOpaqueMesh(endKey, handleMesh, 'doorHandle');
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
                const bezelMat = createSurfaceMat({
                    color: 0x070d18,
                    roughness: 0.3,
                    metalness: 0.5,
                });
                const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
                bezelMesh.position.set(screenX, screenY, screenZ);
                registerEndOpaqueMesh(endKey, bezelMesh, `screenBezel:${slotKey}`);

                const texCacheKey = slotKey === 'header'
                    ? `header:${sc.text}`
                    : `side:${sc.kind}:${currentConfig.name || ''}`;
                const tex = acquireDynamicTexture(texCacheKey, () => (
                    slotKey === 'header'
                        ? createHeaderStripTexture(THREE, sc.text)
                        : createSideScreenTexture(THREE, sc.kind, currentConfig.name)
                ));
                if (tex) {
                    const faceGeo = new THREE.PlaneGeometry(Math.max(0.04, sw - 0.024), Math.max(0.04, sh - 0.024));
                    const faceMat = new THREE.MeshBasicMaterial({
                        map: tex,
                        side: THREE.DoubleSide,
                    });
                    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
                    faceMesh.rotation.y = normalX > 0 ? (Math.PI / 2) : (-Math.PI / 2);
                    faceMesh.position.set(
                        screenX + normalX * (bezelDepth / 2 + 0.002),
                        screenY,
                        screenZ
                    );
                    registerEndOpaqueMesh(endKey, faceMesh, `screenFace:${slotKey}`);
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

            const mullionMat = createSurfaceMat({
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
                mMesh.userData = { kind: 'occluder', part: 'roofMullion', group: 'roof' };
                roofGroup.add(mMesh);
                raycastObjects.push(mMesh);
            }
        }

        // 6. Overhead Amber-Yellow Ladder Cable Trays
        const buildRowCableTray = (rowObj) => {
            if (!rowObj || !rowObj.visible || rowObj.lengthMm <= 0 || rowObj.items.length === 0) return;
            const trayLen = rowObj.lengthMm * MM_TO_M;
            const sampleZ = rowObj.items[0].centerMm.z * MM_TO_M;
            const baseTopY = currentLayout.structureHeightMm * MM_TO_M;
            const trayMat = createSurfaceMat({
                color: 0xf59e0b,
                roughness: 0.36,
                metalness: 0.25,
            });
            const bracketMat = createSurfaceMat({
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
                    rail.userData = { kind: 'occluder', part: 'cableTray', group: 'trays' };
                    traysGroup.add(rail);
                    raycastObjects.push(rail);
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
                    rung.userData = { kind: 'occluder', part: 'cableTray', group: 'trays' };
                    traysGroup.add(rung);
                    raycastObjects.push(rung);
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
                    post.userData = { kind: 'occluder', part: 'cableTray', group: 'trays' };
                    traysGroup.add(post);
                    raycastObjects.push(post);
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

        // Resolve any pre-selected device queued before async Three.js initialization (P2-06).
        if (pendingSelectedUid !== undefined) {
            selectedUid = pendingSelectedUid;
            pendingSelectedUid = undefined;
        }
        if (selectedUid && (!currentLayout.allByUid[selectedUid] || !currentLayout.allByUid[selectedUid].visible)) {
            selectedUid = null;
            if (onSelect) onSelect(null);
        }
        if (selectedUid) {
            clearResumeTimer();
            idleReady = false;
        }

        updateCameras();
        applyInsideCutawayAndSelection();
        scene.updateMatrixWorld(true);
        publishSelectedAnchor();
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
            if (typeof rendererFactory === 'function') {
                renderer = rendererFactory(THREE, { viewportW, viewportH });
            } else {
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
            }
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
        if (typeof renderer.setPixelRatio === 'function') {
            renderer.setPixelRatio(dpr);
        }
        if (typeof renderer.setSize === 'function') {
            renderer.setSize(viewportW, viewportH, false);
        }
        if (renderer.domElement) {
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

        perspCamera = new THREE.PerspectiveCamera(36, Math.max(0.05, viewportW / Math.max(1, viewportH)), 0.1, 100);
        orthoCamera = new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 50);
        activeCamera = perspCamera;

        if (currentConfig) {
            lastStructureSig = JSON.stringify({
                name: currentConfig.name,
                rowMode: currentConfig.rowMode,
                aisleWidthMm: currentConfig.aisleWidthMm,
                rows: currentConfig.rows,
                ends: currentConfig.ends,
            });
            lastAppearanceSig = JSON.stringify(currentConfig.appearance || {});
            buildSceneFromConfig();
        }
        emitState();
    };

    const initializationPromise = initialize();

    const isHierarchyVisible = (obj) => {
        let cur = obj;
        while (cur) {
            if (cur.visible === false) return false;
            cur = cur.parent;
        }
        return true;
    };

    return {
        whenReady() {
            return initializationPromise;
        },

        setConfig(nextConfig, { preserveCamera = false } = {}) {
            if (disposed || !nextConfig) return;
            const isFirstConfig = !currentConfig;
            currentConfig = nextConfig;
            currentLayout = computeMicroModuleLayout(nextConfig);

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
            const anglesChanged = initialViewConfig.azimuthDeg !== nextInitial.azimuthDeg
                || initialViewConfig.elevationDeg !== nextInitial.elevationDeg
                || initialViewConfig.zoom !== nextInitial.zoom;
            const delayChanged = initialViewConfig.resumeDelayMs !== nextInitial.resumeDelayMs;
            initialViewConfig = nextInitial;

            if (isFirstConfig || (!preserveCamera && anglesChanged)) {
                azimuthDeg = initialViewConfig.azimuthDeg;
                elevationDeg = initialViewConfig.elevationDeg;
                zoom = initialViewConfig.zoom;
                if (isFirstConfig) {
                    userAutoRotateEnabled = initialViewConfig.autoRotate;
                    idleReady = true;
                }
            } else if (delayChanged && resumeTimerId !== null) {
                scheduleIdleResume();
            }

            const nextStructureSig = JSON.stringify({
                name: nextConfig.name,
                rowMode: nextConfig.rowMode,
                aisleWidthMm: nextConfig.aisleWidthMm,
                rows: nextConfig.rows,
                ends: nextConfig.ends,
            });
            const nextAppearanceSig = JSON.stringify(nextConfig.appearance || {});

            if (THREE && scene) {
                if (!modelRoot || nextStructureSig !== lastStructureSig) {
                    lastStructureSig = nextStructureSig;
                    lastAppearanceSig = nextAppearanceSig;
                    buildSceneFromConfig();
                } else if (nextAppearanceSig !== lastAppearanceSig) {
                    lastAppearanceSig = nextAppearanceSig;
                    applyBackgroundMode();
                    updateCameras();
                    applyInsideCutawayAndSelection();
                    scene.updateMatrixWorld(true);
                    publishSelectedAnchor();
                    needsRender = true;
                    requestLoop();
                } else {
                    updateCameras();
                    scene.updateMatrixWorld(true);
                    publishSelectedAnchor();
                    needsRender = true;
                    requestLoop();
                }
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
                if (typeof renderer.setSize === 'function') {
                    renderer.setSize(viewportW, viewportH, false);
                }
                updateCameras();
                if (scene) scene.updateMatrixWorld(true);
                publishSelectedAnchor();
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
            if (scene) scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            needsRender = true;
            requestLoop();
            emitState();
        },

        applyZoomFactor(factor) {
            if (disposed || !Number.isFinite(factor) || factor <= 0) return;
            zoom = clampNumber(zoom * factor, ZOOM_MIN, ZOOM_MAX);
            updateCameras();
            if (viewMode === 'inside') {
                applyInsideCutawayAndSelection();
            }
            if (scene) scene.updateMatrixWorld(true);
            publishSelectedAnchor();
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
            const rawDesired = uid ? String(uid) : null;

            // Preserve pre-selected UID when Three.js or config has not finished initializing yet (P2-06).
            if (!currentLayout || !THREE || !scene) {
                pendingSelectedUid = rawDesired;
                if (currentLayout) {
                    selectedUid = rawDesired && currentLayout.allByUid[rawDesired] && currentLayout.allByUid[rawDesired].visible
                        ? rawDesired
                        : null;
                } else {
                    selectedUid = rawDesired;
                }
                if (selectedUid) {
                    clearResumeTimer();
                    idleReady = false;
                }
                return;
            }

            pendingSelectedUid = undefined;
            const normalized = rawDesired && currentLayout.allByUid[rawDesired] && currentLayout.allByUid[rawDesired].visible
                ? rawDesired
                : null;
            if (selectedUid === normalized) {
                publishSelectedAnchor();
                return;
            }
            selectedUid = normalized;
            clearResumeTimer();
            if (selectedUid) {
                idleReady = false;
            } else {
                scheduleIdleResume();
            }
            applyInsideCutawayAndSelection();
            scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            needsRender = true;
            requestLoop();
            emitState();
        },

        setViewMode(nextMode) {
            if (disposed) return;
            let targetMode = ['orbit', 'top', 'inside'].includes(nextMode) ? nextMode : 'orbit';
            if (targetMode === 'inside' && currentLayout && currentLayout.rowMode === 'single') {
                targetMode = 'orbit';
            }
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
            } else if (targetMode !== 'inside') {
                // Direct switch to 'orbit' or 'top' enters that mode directly (P2-05).
                savedPreInsideState = null;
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
            if (scene) scene.updateMatrixWorld(true);
            publishSelectedAnchor();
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
            if (scene) scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            needsRender = true;
            requestLoop();
            emitState();
        },

        focusDevice(uid, { enterInside = false } = {}) {
            if (disposed || !currentLayout) return;
            const item = uid && currentLayout.allByUid[uid];
            if (!item || !item.visible) return;
            selectedUid = item.uid;
            pendingSelectedUid = undefined;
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
            if (scene) scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            needsRender = true;
            requestLoop();
            emitState();
            if (typeof onSelect === 'function') {
                onSelect(selectedUid);
            }
        },

        pickAtNormalized(u, v) {
            if (disposed || !THREE || !activeCamera || !scene || !raycastObjects.length) return null;
            scene.updateMatrixWorld(true);
            activeCamera.updateMatrixWorld(true);

            const ndcX = u * 2 - 1;
            const ndcY = -(v * 2 - 1);
            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), activeCamera);

            const occludingRow = determineOccludingRowKey();
            const occludingEnds = determineOccludingEndKeys();
            const candidates = raycastObjects.filter((m) => {
                if (!isHierarchyVisible(m)) return false;
                const ud = m.userData;
                if (!ud) return true;
                if (occludingRow && ud.rowKey === occludingRow) return false;
                if (occludingEnds.length > 0 && ud.endKey && occludingEnds.includes(ud.endKey)) return false;
                return true;
            });

            const hits = raycaster.intersectObjects(candidates, false);
            const firstObj = hits.length > 0 ? hits[0].object : null;
            const hitUid = firstObj && firstObj.userData && firstObj.userData.kind === 'device'
                ? firstObj.userData.uid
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

        projectWorldPoint(xM, yM, zM) {
            if (disposed || !THREE || !activeCamera || !scene) return null;
            scene.updateMatrixWorld(true);
            activeCamera.updateMatrixWorld(true);
            const projected = new THREE.Vector3(
                Number(xM) || 0,
                Number(yM) || 0,
                Number(zM) || 0
            ).project(activeCamera);
            const u = projected.x * 0.5 + 0.5;
            const v = -projected.y * 0.5 + 0.5;
            return {
                u,
                v,
                x: u * viewportW,
                y: v * viewportH,
                ndcZ: projected.z,
            };
        },

        getDebugStats() {
            const readRowOpacity = (rk) => {
                const body = rowVisualBuckets[rk].find((e) => !e.isLine && !e.isLabel);
                if (!body || !body.mesh) return null;
                const mat = Array.isArray(body.mesh.material) ? body.mesh.material[0] : body.mesh.material;
                return mat ? mat.opacity : null;
            };
            let projectedBounds = null;
            if (THREE && modelRoot && activeCamera) {
                scene.updateMatrixWorld(true);
                activeCamera.updateMatrixWorld(true);
                const box = new THREE.Box3();
                modelRoot.traverse((node) => {
                    if (!node || !node.isMesh || !isHierarchyVisible(node)) return;
                    if (node.userData && node.userData.excludeFromBounds) return;
                    box.expandByObject(node);
                });
                if (!box.isEmpty()) {
                    let minX = Infinity;
                    let maxX = -Infinity;
                    let minY = Infinity;
                    let maxY = -Infinity;
                    const xs = [box.min.x, box.max.x];
                    const ys = [box.min.y, box.max.y];
                    const zs = [box.min.z, box.max.z];
                    xs.forEach((px) => {
                        ys.forEach((py) => {
                            zs.forEach((pz) => {
                                const v = new THREE.Vector3(px, py, pz).project(activeCamera);
                                const sx = (v.x * 0.5 + 0.5) * viewportW;
                                const sy = (-v.y * 0.5 + 0.5) * viewportH;
                                if (sx < minX) minX = sx;
                                if (sx > maxX) maxX = sx;
                                if (sy < minY) minY = sy;
                                if (sy > maxY) maxY = sy;
                            });
                        });
                    });
                    projectedBounds = { minX, maxX, minY, maxY };
                }
            }
            const nameplateTexts = {};
            dynamicTextureCache.forEach((tex, key) => {
                if (key.startsWith('label:')) {
                    nameplateTexts[key] = tex && tex.__mm3dText;
                }
            });
            return {
                ready: Boolean(renderer && scene),
                viewMode,
                selectedUid,
                viewportW,
                viewportH,
                structureBuildCount,
                textureCreateCount,
                cachedTextureCount: dynamicTextureCache.size,
                selectionChildCount: selectionGroup ? selectionGroup.children.length : 0,
                traysVisible: traysGroup ? traysGroup.visible : false,
                roofVisible: roofGroup ? roofGroup.visible : false,
                occludingRow: determineOccludingRowKey(),
                occludingEnds: determineOccludingEndKeys(),
                rowOpacity: {
                    A: readRowOpacity('A'),
                    B: readRowOpacity('B'),
                },
                projectedBounds,
                nameplateTexts,
            };
        },

        reset() {
            if (disposed) return;
            savedPreInsideState = null;
            viewMode = 'orbit';
            selectedUid = null;
            pendingSelectedUid = undefined;
            azimuthDeg = initialViewConfig.azimuthDeg;
            elevationDeg = initialViewConfig.elevationDeg;
            zoom = initialViewConfig.zoom;
            // Preserve user's manual pause preference per Section 07.
            clearResumeTimer();
            idleReady = userAutoRotateEnabled;
            updateCameras();
            applyInsideCutawayAndSelection();
            if (scene) scene.updateMatrixWorld(true);
            publishSelectedAnchor();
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
                disposeObjectTree(modelRoot, null);
                modelRoot = null;
            }
            if (floorMesh && scene) {
                scene.remove(floorMesh);
                disposeObjectTree(floorMesh, []);
                floorMesh = null;
            }
            if (contactShadowTexture && typeof contactShadowTexture.dispose === 'function') {
                contactShadowTexture.dispose();
                contactShadowTexture = null;
            }
            dynamicTextureCache.forEach((tex) => {
                if (tex && typeof tex.dispose === 'function') {
                    tex.dispose();
                }
            });
            dynamicTextureCache.clear();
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
            raycastObjects = [];
        },
    };
};
