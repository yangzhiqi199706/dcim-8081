import { t } from '../../i18n';
import { computeMicroModuleLayout } from './layout';
import {
    ALARM_LEVEL_VISUALS,
    buildThermalFieldFromSnapshot,
    interpolateThermalColorRgb,
    normalizeAlarmLightStripConfig,
    normalizeThermalOverlayConfig,
    parseAlarmLevelNumber,
} from './telemetry';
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

const buildPerforatedSwingDoorCanvas = () => {
    const pair = createCanvas2D(256, 512);
    if (!pair) return null;
    const { canvas, ctx } = pair;

    ctx.clearRect(0, 0, 256, 512);

    // Solid metallic outer door frame around semi-transparent perforated mesh center
    ctx.fillStyle = '#1b2636';
    ctx.fillRect(0, 0, 256, 48);
    ctx.fillRect(0, 486, 256, 26);
    ctx.fillRect(0, 48, 24, 438);
    ctx.fillRect(232, 48, 24, 438);

    ctx.strokeStyle = '#3b4f68';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 506);

    // Semi-transparent dark perforated mesh center so 3D servers remain faintly visible through swung door
    ctx.fillStyle = 'rgba(13, 21, 34, 0.72)';
    ctx.fillRect(24, 48, 208, 438);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.10)';
    for (let py = 54; py < 482; py += 8) {
        for (let px = 30; px < 226; px += 8) {
            ctx.fillRect(px, py, 3, 3);
        }
    }

    // Dual vertical electric-blue LED light strips on inner door frame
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

    // Door latch handle
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(236, 224, 7, 64);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(237, 232, 4, 48);

    return canvas;
};

const createURailScaleTexture = (THREE, totalU = 42) => {
    const safeU = Math.max(4, Math.min(60, Number(totalU) || 42));
    const W = 64;
    const H = 1024;
    const pair = createCanvas2D(W, H);
    if (!pair) return null;
    const { canvas, ctx } = pair;

    ctx.fillStyle = '#152030';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#253549';
    ctx.fillRect(0, 0, 8, H);
    ctx.fillRect(W - 6, 0, 6, H);

    const stepH = H / safeU;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let u = 1; u <= safeU; u += 1) {
        const centerY = H - (u - 0.5) * stepH;
        const topY = H - u * stepH;

        ctx.strokeStyle = u % 5 === 0 ? 'rgba(56, 189, 248, 0.55)' : 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = u % 5 === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(8, topY);
        ctx.lineTo(W - 6, topY);
        ctx.stroke();

        // Standard 3 EIA mounting square holes per U
        ctx.fillStyle = '#090f18';
        [-0.3, 0, 0.3].forEach((offset) => {
            ctx.fillRect(12, centerY + offset * stepH - 2, 5, 4);
        });

        if (u === 1 || u === safeU || u % 2 === 0) {
            ctx.fillStyle = u % 5 === 0 ? '#7dd3fc' : '#cbd5e1';
            ctx.font = 'bold 13px monospace';
            ctx.fillText(String(u).padStart(2, '0'), 40, centerY);
        }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
};

const createRackAssetFaceplateTexture = (THREE, asset, isSelected = false) => {
    const uSpan = Math.max(1, Number(asset && asset.uSpan) || 1);
    const W = 512;
    const H = clampNumber(Math.round(uSpan * 44), 92, 448);
    const pair = createCanvas2D(W, H);
    if (!pair) return null;
    const { canvas, ctx } = pair;

    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    if (isSelected) {
        bgGrad.addColorStop(0, '#1e293b');
        bgGrad.addColorStop(0.5, '#27364f');
        bgGrad.addColorStop(1, '#172234');
    } else {
        bgGrad.addColorStop(0, '#141e2e');
        bgGrad.addColorStop(0.5, '#1c2a3e');
        bgGrad.addColorStop(1, '#101826');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 19-inch mounting ears on left & right
    ctx.fillStyle = '#2b3b52';
    ctx.fillRect(0, 0, 22, H);
    ctx.fillRect(W - 22, 0, 22, H);
    ctx.fillStyle = '#94a3b8';
    const screwPositions = uSpan >= 6 ? [0.16, 0.5, 0.84] : [0.24, 0.76];
    screwPositions.forEach((ry) => {
        ctx.beginPath();
        ctx.arc(11, H * ry, 3.5, 0, Math.PI * 2);
        ctx.arc(W - 11, H * ry, 3.5, 0, Math.PI * 2);
        ctx.fill();
    });

    // Outer chassis bezel border
    ctx.strokeStyle = isSelected ? '#f59e0b' : '#38bdf8';
    ctx.lineWidth = isSelected ? 6 : 3;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    // Left U-range badge
    const uText = String((asset && asset.uRange) || 'U--');
    const badgeX = 30;
    const badgeW = 98;
    const badgeH = Math.min(38, H - 22);
    const badgeY = Math.round((H - badgeH) / 2);
    ctx.fillStyle = isSelected ? 'rgba(245, 158, 11, 0.24)' : 'rgba(56, 189, 248, 0.18)';
    ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
    ctx.strokeStyle = isSelected ? '#fbbf24' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(badgeX, badgeY, badgeW, badgeH);

    ctx.fillStyle = isSelected ? '#fde68a' : '#7dd3fc';
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(uText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

    // Equipment name & model/number centered cleanly without vertical stretching
    const rawName = String((asset && asset.name) || '').trim();
    const rawSub = String((asset && (asset.model || asset.ip || asset.number)) || '').trim();
    const textLeft = badgeX + badgeW + 14;
    const baysLeft = W - 126;
    const maxTextChars = 18;
    const centerY = H / 2;

    ctx.textAlign = 'left';
    if (rawSub && H >= 88) {
        const titlePx = uSpan >= 4 ? 22 : 18;
        const subPx = uSpan >= 4 ? 16 : 13;
        const lineOffset = uSpan >= 4 ? 17 : 12;
        ctx.fillStyle = '#f8fafc';
        ctx.font = `bold ${titlePx}px Arial, sans-serif`;
        ctx.fillText(middleEllipsizePreserveTail(rawName, maxTextChars), textLeft, centerY - lineOffset);

        ctx.fillStyle = '#94a3b8';
        ctx.font = `${subPx}px Arial, sans-serif`;
        ctx.fillText(middleEllipsizePreserveTail(rawSub, 24), textLeft, centerY + lineOffset + 2);
    } else {
        ctx.fillStyle = '#f8fafc';
        ctx.font = `bold ${uSpan >= 4 ? 22 : 18}px Arial, sans-serif`;
        ctx.fillText(middleEllipsizePreserveTail(rawName, maxTextChars), textLeft, centerY + 1);
    }

    // Right hot-swap drive bays & status LEDs proportional to U-height
    const bayCols = 4;
    const bayRows = uSpan >= 7 ? 3 : (uSpan >= 3 ? 2 : 1);
    const bayW = 19;
    const bayGap = 4;
    const totalBaysH = Math.min(H - 24, bayRows * 64);
    const baysTopY = Math.round((H - totalBaysH) / 2);
    const bayH = Math.max(18, Math.floor((totalBaysH - (bayRows - 1) * 6) / bayRows));
    for (let r = 0; r < bayRows; r += 1) {
        for (let c = 0; c < bayCols; c += 1) {
            const bx = baysLeft + c * (bayW + bayGap);
            const by = baysTopY + r * (bayH + 6);
            ctx.fillStyle = '#0b121e';
            ctx.fillRect(bx, by, bayW, bayH);
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(bx, by, bayW, bayH);
            ctx.fillStyle = (r + c) % 3 === 0 ? '#38bdf8' : '#22c55e';
            ctx.fillRect(bx + bayW - 6, by + 4, 4, 4);
        }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.__mm3dAssetId = asset ? String(asset.id) : '';
    tex.needsUpdate = true;
    return tex;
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
        itSwingDoor: makeTex(buildPerforatedSwingDoorCanvas()),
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

const createHeaderStripTexture = (THREE, text, liveScreen = null) => {
    const W = 768;
    const H = 128;
    const pair = createCanvas2D(W, H);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    const isAlarm = Boolean(liveScreen && liveScreen.hasAlarm);
    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (isAlarm) {
        grad.addColorStop(0, '#3b0a18');
        grad.addColorStop(0.5, '#691326');
        grad.addColorStop(1, '#3b0a18');
    } else {
        grad.addColorStop(0, '#072a4f');
        grad.addColorStop(0.5, '#0b4a84');
        grad.addColorStop(1, '#072a4f');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = isAlarm ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    const effectiveText = liveScreen && typeof liveScreen.headerText === 'string' && liveScreen.headerText.trim()
        ? liveScreen.headerText
        : text;
    const rawText = String(effectiveText || '').trim();
    const maxW = W - 56;
    let fontPx = 20;
    for (let px = 48; px >= 20; px -= 2) {
        ctx.font = `bold ${px}px Arial, sans-serif`;
        if (estimateCanvasTextWidth(ctx, rawText, px) <= maxW) {
            fontPx = px;
            break;
        }
    }
    ctx.fillStyle = isAlarm ? '#fecaca' : '#e0f2fe';
    ctx.font = `bold ${fontPx}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const shown = estimateCanvasTextWidth(ctx, rawText, fontPx) <= maxW
        ? rawText
        : middleEllipsizePreserveTail(rawText, 48);
    ctx.fillText(shown, W / 2, H / 2 + 1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.__mm3dText = rawText;
    tex.__mm3dLive = Boolean(liveScreen);
    tex.needsUpdate = true;
    return tex;
};

const createSideScreenTexture = (THREE, kind, moduleName, liveScreen = null) => {
    const isPortrait = kind === 'smallPortrait' || kind === 'largePortrait';
    const w = isPortrait ? 256 : 384;
    const h = isPortrait ? 512 : 224;
    const pair = createCanvas2D(w, h);
    if (!pair) return null;
    const { canvas, ctx } = pair;
    const hasLiveLines = Boolean(liveScreen && Array.isArray(liveScreen.lines) && liveScreen.lines.length > 0);
    const isAlarm = Boolean(liveScreen && liveScreen.hasAlarm);

    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (isAlarm) {
        bg.addColorStop(0, '#2a0915');
        bg.addColorStop(0.55, '#4c1022');
        bg.addColorStop(1, '#1f0710');
    } else {
        bg.addColorStop(0, '#062345');
        bg.addColorStop(0.55, '#0a3a6e');
        bg.addColorStop(1, '#051b36');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = isAlarm ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    // Header bar inside screen
    ctx.fillStyle = isAlarm ? 'rgba(239, 68, 68, 0.24)' : 'rgba(56, 189, 248, 0.18)';
    ctx.fillRect(14, 14, w - 28, 36);
    ctx.fillStyle = isAlarm ? '#fca5a5' : '#bae6fd';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(t('microModule3D.dcimBadge'), 24, 32);

    const rawTitle = String((liveScreen && liveScreen.title) || moduleName || '').trim();
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '14px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(middleEllipsizePreserveTail(rawTitle, isPortrait ? 14 : 22), w - 22, 32);

    if (hasLiveLines) {
        const maxRows = isPortrait ? 5 : 3;
        const rows = liveScreen.lines.slice(0, maxRows);
        const startY = 62;
        const availH = h - startY - 16;
        const rowGap = isPortrait ? 10 : 7;
        const rowH = Math.min(isPortrait ? 68 : 44, Math.floor((availH - rowGap * (maxRows - 1)) / maxRows));

        rows.forEach((line, idx) => {
            const ry = startY + idx * (rowH + rowGap);
            const rowAlarm = Boolean(line && line.isAlarm);
            ctx.fillStyle = rowAlarm ? 'rgba(239, 68, 68, 0.26)' : 'rgba(15, 23, 42, 0.50)';
            ctx.fillRect(14, ry, w - 28, rowH);
            ctx.strokeStyle = rowAlarm ? 'rgba(248, 113, 113, 0.65)' : 'rgba(56, 189, 248, 0.30)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(14, ry, w - 28, rowH);

            const labelStr = middleEllipsizePreserveTail(String((line && line.label) || ''), isPortrait ? 11 : 16);
            const valStr = middleEllipsizePreserveTail(String((line && line.value) || '--'), isPortrait ? 12 : 16);

            if (isPortrait && rowH >= 54) {
                ctx.fillStyle = '#bae6fd';
                ctx.font = '13px Arial, sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(labelStr, 24, ry + 18);

                ctx.fillStyle = rowAlarm ? '#fca5a5' : '#38bdf8';
                ctx.font = 'bold 20px Arial, sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText(valStr, w - 24, ry + rowH - 18);
            } else {
                const midY = ry + rowH / 2 + 1;
                ctx.fillStyle = '#bae6fd';
                ctx.font = '14px Arial, sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(labelStr, 22, midY);

                ctx.fillStyle = rowAlarm ? '#fca5a5' : '#38bdf8';
                ctx.font = 'bold 17px Arial, sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText(valStr, w - 22, midY);
            }
        });

        const summarySig = rows.map((r) => `${r.label}=${r.value}`).join(';');
        const tex = new THREE.CanvasTexture(canvas);
        tex.__mm3dText = `${kind}:${rawTitle}:${summarySig}`;
        tex.__mm3dLive = true;
        tex.needsUpdate = true;
        return tex;
    }

    // Default V1 graphic when screen data mode is 'none'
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
    tex.__mm3dLive = false;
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

const computeStructureGeometrySig = (cfg) => {
    if (!cfg || typeof cfg !== 'object') return '';
    const mapRow = (arr) => (Array.isArray(arr) ? arr : []).map((it) => (
        it && typeof it === 'object'
            ? {
                uid: it.uid,
                code: it.code,
                type: it.type,
                widthMm: it.widthMm,
                depthMm: it.depthMm,
                heightMm: it.heightMm,
            }
            : it
    ));
    const mapSlot = (sl) => (
        sl && typeof sl === 'object'
            ? {
                kind: sl.kind,
                widthMm: sl.widthMm,
                heightMm: sl.heightMm,
                offsetXMm: sl.offsetXMm,
                offsetYMm: sl.offsetYMm,
                text: sl.text,
            }
            : sl
    );
    const mapEnd = (en) => (
        en && typeof en === 'object'
            ? {
                left: mapSlot(en.left),
                right: mapSlot(en.right),
                header: mapSlot(en.header),
                logo: en.logo || null,
            }
            : en
    );
    return JSON.stringify({
        name: cfg.name,
        rowMode: cfg.rowMode,
        aisleWidthMm: cfg.aisleWidthMm,
        rows: {
            A: mapRow(cfg.rows && cfg.rows.A),
            B: mapRow(cfg.rows && cfg.rows.B),
        },
        ends: {
            front: mapEnd(cfg.ends && cfg.ends.front),
            rear: mapEnd(cfg.ends && cfg.ends.rear),
        },
    });
};

export const createMicroModuleScene = (container, callbacks = {}) => {
    const {
        onSelect,
        onSelectAsset,
        onAnchorChange,
        onStateChange,
        onError,
        rendererFactory,
        enableRackInspection = false,
        editorMode = false,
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
    const slotTextureKeys = new Map();
    const MAX_DYNAMIC_TEXTURES = 256;
    let structureBuildCount = 0;
    let textureCreateCount = 0;
    let lastStructureSig = '';
    let lastAppearanceSig = '';

    // Structured sub-groups for instant visibility / inside-view cutaway updates
    let roofGroup = null;
    let traysGroup = null;
    let labelsGroup = null;
    let selectionGroup = null;
    let telemetryOverlayGroup = null;
    let lightStripGroup = null;
    let thermalGroup = null;
    let openRackGroup = null;
    const screenMeshesBySlot = new Map();
    const deviceClosedVisualsByUid = new Map();
    const rowVisualBuckets = { A: [], B: [] };
    const endVisualBuckets = { front: [], rear: [] };
    let raycastObjects = [];
    let openRackRaycastObjects = [];

    // 3D Alarm-Linked Architectural LED Light Strip State
    let lightStripEntries = [];
    let lightStripGeometrySig = '';
    let lightStripVisualState = {
        active: false,
        isAlarm: false,
        level: 0,
        colorHex: '',
        pulseHz: 0,
    };

    // 3D Closed Cold-Aisle Thermal Heatmap & 3D Airflow Streamline Animation State
    let thermalOverlayOverride = null; // null | { enabled, showHeatmap, showAirflow }
    let thermalAirflowParticles = [];
    let thermalHeatmapTexture = null;
    let thermalLastSig = '';
    let thermalVisualState = {
        active: false,
        showHeatmap: false,
        showAirflow: false,
        minTempC: 18,
        maxTempC: 32,
        avgTempC: 22.5,
        peakTempC: 22.5,
        sourceMode: 'estimated',
    };

    // 3D Open-Cabinet Door Animation, Installed Server Pull-Out & Inspection Camera Tween
    let openRackUid = null;
    let openRackDoorPivots = null;
    let openRackAssetEntries = [];
    let selectedAssetId = null;
    let doorOpenProgress = 0;
    let doorAnim = null; // { from, to, startMs, durationMs }
    let pullAnim = null; // { assetId, from, to, startMs, durationMs }
    let assetPullProgressById = new Map();
    let focusOffsetM = { x: 0, y: 0, z: 0 };
    let cockpitLayoutMode = 'none';
    let savedPreRackCamera = null;
    let camTween = null;

    let currentConfig = null;
    let currentLayout = null;
    let currentTelemetry = null;
    let lastTelemetrySig = '';
    let lastOverlaySig = '';
    let lastLightStripSig = '';
    let lastThermalSig = '';
    let lastScreensSig = '';
    let lastOpenRackAssetsSig = '';
    let alarmOverlayCount = 0;
    let alarmBeaconEntries = [];
    let rackIndicatorCount = 0;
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

    const isTextureUsedInScene = (tex) => {
        if (!tex || !modelRoot || typeof modelRoot.traverse !== 'function') return false;
        let used = false;
        modelRoot.traverse((child) => {
            if (used || !child || !child.material) return;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            if (mats.some((m) => m && m.map === tex)) {
                used = true;
            }
        });
        return used;
    };

    const releaseDynamicTextureKeyIfUnreferenced = (oldKey) => {
        if (!oldKey || !dynamicTextureCache.has(oldKey)) return;
        for (const activeKey of slotTextureKeys.values()) {
            if (activeKey === oldKey) return;
        }
        const oldTex = dynamicTextureCache.get(oldKey);
        if (isTextureUsedInScene(oldTex)) return;
        dynamicTextureCache.delete(oldKey);
        if (oldTex && typeof oldTex.dispose === 'function') {
            oldTex.dispose();
        }
    };

    const trimDynamicTextureCache = () => {
        if (dynamicTextureCache.size <= MAX_DYNAMIC_TEXTURES) return;
        const protectedKeys = new Set(slotTextureKeys.values());
        for (const key of Array.from(dynamicTextureCache.keys())) {
            if (dynamicTextureCache.size <= MAX_DYNAMIC_TEXTURES) break;
            if (protectedKeys.has(key) || key.startsWith('label:')) continue;
            const tex = dynamicTextureCache.get(key);
            if (isTextureUsedInScene(tex)) continue;
            dynamicTextureCache.delete(key);
            if (tex && typeof tex.dispose === 'function') {
                tex.dispose();
            }
        }
    };

    const acquireDynamicTexture = (cacheKey, builder) => {
        if (dynamicTextureCache.has(cacheKey)) {
            return dynamicTextureCache.get(cacheKey);
        }
        const created = builder();
        if (created) {
            dynamicTextureCache.set(cacheKey, created);
            textureCreateCount += 1;
            trimDynamicTextureCache();
        }
        return created;
    };

    const acquireSlotDynamicTexture = (slotOwnerKey, cacheKey, builder) => {
        const prevKey = slotTextureKeys.get(slotOwnerKey);
        const nextTex = acquireDynamicTexture(cacheKey, builder);
        if (nextTex) {
            slotTextureKeys.set(slotOwnerKey, cacheKey);
        }
        return {
            texture: nextTex,
            releasePrevious: () => {
                if (prevKey && prevKey !== cacheKey) {
                    releaseDynamicTextureKeyIfUnreferenced(prevKey);
                }
            },
        };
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
        const bgMode = currentConfig && currentConfig.appearance && currentConfig.appearance.background;
        const useTransparentCanvas = bgMode === 'transparent' || bgMode === 'darkBlue';
        if (floorMesh) {
            floorMesh.visible = !useTransparentCanvas;
        }
        if (renderer && typeof renderer.setClearColor === 'function') {
            if (useTransparentCanvas) {
                renderer.setClearColor(0x000000, 0);
            } else {
                renderer.setClearColor(0xeef3f9, 1);
            }
        }
    };

    /**
     * Animates 1-5 level per-device 3D alarm outlines, roof caps, glowing industrial beacon towers,
     * and dual concentric horizontal expanding radar wave rings.
     */
    const applyAlarmBeaconPulses = (nowMs = 0) => {
        if (!THREE || !alarmBeaconEntries.length) return;
        const nowSec = (Number.isFinite(nowMs) ? nowMs : 0) / 1000;
        const isInside = viewMode === 'inside';
        const occludingRow = isInside ? determineOccludingRowKey() : null;
        const whiteCol = new THREE.Color(0xffffff);

        alarmBeaconEntries.forEach((entry) => {
            const faded = Boolean(isInside && occludingRow && entry.rowKey === occludingRow);
            const fadeFactor = faded ? 0.20 : 1.0;
            const pulseHz = entry.pulseHz > 0 ? entry.pulseHz : 2.1;
            const rawSin = 0.5 + 0.5 * Math.sin(nowSec * pulseHz * Math.PI * 2);
            const wave = entry.level >= 4 ? Math.pow(rawSin, 0.68) : rawSin;
            const hotCoreCol = entry.baseColor.clone().lerp(whiteCol, 0.34 * wave);

            if (entry.outlineMat) {
                entry.outlineMat.opacity = (0.48 + 0.50 * wave) * fadeFactor;
            }
            if (entry.capMat) {
                entry.capMat.opacity = (0.12 + 0.24 * wave) * fadeFactor;
            }
            if (entry.pedestalMat) {
                entry.pedestalMat.opacity = 0.96 * fadeFactor;
            }
            if (entry.collarMat) {
                entry.collarMat.opacity = 0.96 * fadeFactor;
            }
            if (entry.coreMat) {
                entry.coreMat.color.copy(hotCoreCol);
                entry.coreMat.opacity = (0.50 + 0.50 * wave) * fadeFactor;
            }
            if (entry.haloMat) {
                entry.haloMat.color.copy(entry.baseColor);
                entry.haloMat.opacity = (0.10 + 0.38 * wave) * fadeFactor;
            }
            entry.rings.forEach((ring) => {
                const cycle = (nowSec * pulseHz + ring.phaseOffset) % 1;
                const p = cycle < 0 ? cycle + 1 : cycle;
                const ringScale = 1 + p * 2.15;
                ring.mesh.scale.set(ringScale, ringScale, 1);
                ring.mat.opacity = Math.pow(1 - p, 1.75) * 0.88 * fadeFactor;
            });

            entry.lastWave = Math.round(wave * 1000) / 1000;
            entry.lastRingScales = entry.rings.map((r) => Math.round(r.mesh.scale.x * 1000) / 1000);
            entry.lastRingOpacities = entry.rings.map((r) => Math.round(r.mat.opacity * 1000) / 1000);
        });
    };

    /**
     * Rebuilds lightweight telemetry overlays (1-5 level 5-color 3D alarm wireframes, pulsing beacon towers
     * with radar rings, and VIBuilder v2 rack capacity bars) without rebuilding cabinet geometry.
     */
    const applyTelemetryOverlays = () => {
        if (!THREE || !modelRoot || !currentLayout) return;

        alarmOverlayCount = 0;
        alarmBeaconEntries = [];
        rackIndicatorCount = 0;

        if (telemetryOverlayGroup) {
            disposeObjectTree(telemetryOverlayGroup, []);
            while (telemetryOverlayGroup.children.length > 0) {
                telemetryOverlayGroup.remove(telemetryOverlayGroup.children[0]);
            }

            const alarmUids = currentTelemetry && Array.isArray(currentTelemetry.alarmUids)
                ? currentTelemetry.alarmUids
                : [];
            const alarmByUidMap = (currentTelemetry && currentTelemetry.alarmByUid) || {};

            alarmUids.forEach((uid) => {
                const target = uid && currentLayout.allByUid[uid];
                if (!target || !target.visible) return;

                const alarmMeta = alarmByUidMap[uid] || null;
                const parsedLevel = alarmMeta && alarmMeta.maxLevel
                    ? parseAlarmLevelNumber(alarmMeta.maxLevel)
                    : 4;
                const level = clampNumber(parsedLevel || 4, 1, 5);
                const levelVis = ALARM_LEVEL_VISUALS[level] || ALARM_LEVEL_VISUALS[4];
                const colorHex = (alarmMeta && alarmMeta.colorHex) || levelVis.colorHex;
                const pulseHz = Number((alarmMeta && alarmMeta.pulseHz) || levelVis.pulseHz) || 2.1;
                const baseColor = new THREE.Color(colorHex);

                const rawD = target.depthMm * MM_TO_M;
                const w = target.widthMm * MM_TO_M + 0.032;
                const h = target.heightMm * MM_TO_M + 0.032;
                const d = rawD + 0.032;
                const cx = target.centerMm.x * MM_TO_M;
                const cy = target.centerMm.y * MM_TO_M;
                const cz = target.centerMm.z * MM_TO_M;
                const topY = target.boxMm.maxY * MM_TO_M;

                const boxGeo = new THREE.BoxGeometry(w, h, d);
                const edgesGeo = new THREE.EdgesGeometry(boxGeo);
                boxGeo.dispose();
                const outlineMat = new THREE.LineBasicMaterial({
                    color: baseColor.clone(),
                    transparent: true,
                    opacity: 0.96,
                    linewidth: 2,
                });
                const outline = new THREE.LineSegments(edgesGeo, outlineMat);
                outline.position.set(cx, cy, cz);
                outline.userData = {
                    kind: 'decor',
                    part: 'alarmOutline',
                    uid: target.uid,
                    rowKey: target.rowKey,
                    level,
                    colorHex,
                    baseOpacity: 0.96,
                    isBeaconManaged: true,
                    excludeFromBounds: true,
                };

                const capGeo = new THREE.PlaneGeometry(w, d);
                const capMat = new THREE.MeshBasicMaterial({
                    color: baseColor.clone(),
                    transparent: true,
                    opacity: 0.28,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                });
                const capMesh = new THREE.Mesh(capGeo, capMat);
                capMesh.rotation.x = -Math.PI / 2;
                capMesh.position.set(cx, topY + 0.018, cz);
                capMesh.userData = {
                    kind: 'decor',
                    part: 'alarmCap',
                    uid: target.uid,
                    rowKey: target.rowKey,
                    level,
                    colorHex,
                    baseOpacity: 0.28,
                    isBeaconManaged: true,
                    excludeFromBounds: true,
                };

                // 3D Industrial Pulsing Beacon Tower + Dual Expanding Radar Wave Rings
                // Placed on outer cabinet roof shoulder so it stays clear of dual overhead cable trays.
                const outSign = target.rowKey === 'B' ? -1 : 1;
                const towerZ = cz + outSign * Math.min(0.41, Math.max(0.08, rawD * 0.37));
                const beaconTowerGroup = new THREE.Group();
                beaconTowerGroup.position.set(cx, topY + 0.020, towerZ);
                beaconTowerGroup.userData = {
                    kind: 'decor',
                    part: 'alarmBeacon',
                    uid: target.uid,
                    rowKey: target.rowKey,
                    level,
                    colorHex,
                    pulseHz,
                    isBeaconManaged: true,
                    excludeFromBounds: true,
                };

                const tagBeaconPart = (mesh, subPart) => {
                    mesh.userData = {
                        kind: 'decor',
                        part: 'alarmBeacon',
                        subPart,
                        uid: target.uid,
                        rowKey: target.rowKey,
                        level,
                        colorHex,
                        excludeFromBounds: true,
                    };
                    beaconTowerGroup.add(mesh);
                };

                const pedestalMat = new THREE.MeshBasicMaterial({
                    color: 0x1e293b,
                    transparent: true,
                    opacity: 0.96,
                });
                const pedestalMesh = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.066, 0.078, 0.032, 20),
                    pedestalMat
                );
                pedestalMesh.position.y = 0.016;
                tagBeaconPart(pedestalMesh, 'pedestal');

                const collarMat = new THREE.MeshBasicMaterial({
                    color: 0x475569,
                    transparent: true,
                    opacity: 0.96,
                });
                const collarMesh = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.054, 0.058, 0.014, 20),
                    collarMat
                );
                collarMesh.position.y = 0.038;
                tagBeaconPart(collarMesh, 'collar');

                const coreMat = new THREE.MeshBasicMaterial({
                    color: baseColor.clone(),
                    transparent: true,
                    opacity: 0.96,
                });
                const coreColumn = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.044, 0.046, 0.145, 20),
                    coreMat
                );
                coreColumn.position.y = 0.116;
                tagBeaconPart(coreColumn, 'lampCore');

                const coreDome = new THREE.Mesh(
                    new THREE.SphereGeometry(0.044, 16, 12),
                    coreMat
                );
                coreDome.position.y = 0.188;
                tagBeaconPart(coreDome, 'lampDome');

                const haloMat = new THREE.MeshBasicMaterial({
                    color: baseColor.clone(),
                    transparent: true,
                    opacity: 0.34,
                    depthWrite: false,
                });
                const haloShell = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.082, 0.090, 0.195, 20),
                    haloMat
                );
                haloShell.position.y = 0.122;
                tagBeaconPart(haloShell, 'lampHalo');

                const haloDome = new THREE.Mesh(
                    new THREE.SphereGeometry(0.082, 16, 12),
                    haloMat
                );
                haloDome.position.y = 0.218;
                tagBeaconPart(haloDome, 'lampHaloDome');

                const rings = [0, 0.5].map((phaseOffset, idx) => {
                    const ringMat = new THREE.MeshBasicMaterial({
                        color: baseColor.clone(),
                        transparent: true,
                        opacity: 0.75,
                        side: THREE.DoubleSide,
                        depthWrite: false,
                    });
                    const ringMesh = new THREE.Mesh(
                        new THREE.RingGeometry(0.076, 0.112, 32),
                        ringMat
                    );
                    ringMesh.rotation.x = -Math.PI / 2;
                    ringMesh.position.y = 0.008 + idx * 0.002;
                    tagBeaconPart(ringMesh, `radarRing${idx}`);
                    return {
                        mesh: ringMesh,
                        mat: ringMat,
                        phaseOffset,
                    };
                });

                telemetryOverlayGroup.add(outline);
                telemetryOverlayGroup.add(capMesh);
                telemetryOverlayGroup.add(beaconTowerGroup);

                alarmBeaconEntries.push({
                    uid: target.uid,
                    rowKey: target.rowKey,
                    level,
                    colorHex,
                    pulseHz,
                    baseColor,
                    outlineMat,
                    capMat,
                    pedestalMat,
                    collarMat,
                    coreMat,
                    haloMat,
                    rings,
                    lastWave: 1,
                    lastRingScales: [1, 1],
                    lastRingOpacities: [0.75, 0.35],
                });
                alarmOverlayCount += 1;
            });

            if (alarmBeaconEntries.length > 0) {
                applyAlarmBeaconPulses(getNowMs());
            }

            const rackColors = (currentTelemetry && currentTelemetry.rackColorByUid) || {};
            Object.keys(rackColors).forEach((uid) => {
                const target = currentLayout.allByUid[uid];
                const hexColor = rackColors[uid];
                if (!target || !target.visible || target.type !== 'it' || !hexColor) return;

                const w = target.widthMm * MM_TO_M;
                const d = target.depthMm * MM_TO_M;
                const cx = target.centerMm.x * MM_TO_M;
                const cz = target.centerMm.z * MM_TO_M;
                const topY = target.boxMm.maxY * MM_TO_M;
                const barW = Math.max(0.08, w * 0.84);
                const barColor = new THREE.Color(hexColor);

                // Front (+Z) & Rear (-Z) upper cabinet header VIBuilder v2 capacity LED bars
                [1, -1].forEach((zSign) => {
                    const headerBarGeo = new THREE.BoxGeometry(barW, 0.022, 0.012);
                    const headerBarMat = new THREE.MeshBasicMaterial({
                        color: barColor,
                        transparent: true,
                        opacity: 0.96,
                    });
                    const headerBar = new THREE.Mesh(headerBarGeo, headerBarMat);
                    headerBar.position.set(cx, topY - 0.024, cz + zSign * (d / 2 + 0.005));
                    headerBar.userData = {
                        kind: 'decor',
                        part: 'rackCapacityBar',
                        uid: target.uid,
                        rowKey: target.rowKey,
                        colorHex: hexColor,
                        baseOpacity: 0.96,
                        excludeFromBounds: true,
                    };
                    telemetryOverlayGroup.add(headerBar);
                });

                // Top roof aisle-side capacity indicator strip for Top Layout View
                const aisleSign = target.rowKey === 'B' ? 1 : -1;
                const roofStripGeo = new THREE.PlaneGeometry(barW, 0.065);
                const roofStripMat = new THREE.MeshBasicMaterial({
                    color: barColor,
                    transparent: true,
                    opacity: 0.95,
                    side: THREE.DoubleSide,
                });
                const roofStrip = new THREE.Mesh(roofStripGeo, roofStripMat);
                roofStrip.rotation.x = -Math.PI / 2;
                roofStrip.position.set(cx, topY + 0.008, cz + aisleSign * (d / 2 - 0.055));
                roofStrip.userData = {
                    kind: 'decor',
                    part: 'rackCapacityTopStrip',
                    uid: target.uid,
                    rowKey: target.rowKey,
                    colorHex: hexColor,
                    baseOpacity: 0.95,
                    excludeFromBounds: true,
                };
                telemetryOverlayGroup.add(roofStrip);
                rackIndicatorCount += 1;
            });
        }

        // Update active end-door screen textures in place
        applyLiveScreenTextures();
    };

    const applyLiveScreenTextures = () => {
        screenMeshesBySlot.forEach((info, slotId) => {
            if (!info || !info.mesh || !info.mesh.material) return;
            const [endKey, slotKey] = slotId.split('.');
            const liveScreen = currentTelemetry
                && currentTelemetry.screens
                && currentTelemetry.screens[endKey]
                ? currentTelemetry.screens[endKey][slotKey]
                : null;
            const moduleName = (currentConfig && currentConfig.name) || '';
            const texCacheKey = info.isHeader
                ? (liveScreen
                    ? `header-live:${liveScreen.hasAlarm ? 1 : 0}:${liveScreen.headerText}`
                    : `header:${info.text}`)
                : (liveScreen
                    ? `side-live:${info.kind}:${liveScreen.hasAlarm ? 1 : 0}:${liveScreen.title}:${JSON.stringify(liveScreen.lines || [])}`
                    : `side:${info.kind}:${moduleName}`);
            const { texture: nextTex, releasePrevious } = acquireSlotDynamicTexture(
                `screen:${endKey}.${slotKey}`,
                texCacheKey,
                () => (
                    info.isHeader
                        ? createHeaderStripTexture(THREE, info.text, liveScreen)
                        : createSideScreenTexture(THREE, info.kind, moduleName, liveScreen)
                )
            );
            if (nextTex && info.mesh.material.map !== nextTex) {
                info.mesh.material.map = nextTex;
                info.mesh.material.needsUpdate = true;
            }
            releasePrevious();
        });
    };

    const resolveEffectiveLightStripVisual = () => {
        const cfgStrip = normalizeAlarmLightStripConfig(currentConfig && currentConfig.alarmLightStrip);
        if (!cfgStrip || !cfgStrip.enabled) {
            return {
                active: false,
                isAlarm: false,
                level: 0,
                colorHex: '',
                pulseHz: 0,
            };
        }
        const live = !editorMode && currentTelemetry && currentTelemetry.lightStrip && currentTelemetry.lightStrip.enabled
            ? currentTelemetry.lightStrip
            : null;
        if (live) {
            const isAlarm = Boolean(live.isAlarm);
            const pulseHz = (isAlarm && cfgStrip.pulseAnimation !== false && Number(live.pulseHz) > 0)
                ? Number(live.pulseHz)
                : 0;
            return {
                active: true,
                isAlarm,
                level: isAlarm ? (Number(live.maxLevel) || 1) : 0,
                colorHex: live.colorHex || cfgStrip.normalColor,
                pulseHz,
            };
        }
        return {
            active: true,
            isAlarm: false,
            level: 0,
            colorHex: cfgStrip.normalColor,
            pulseHz: 0,
        };
    };

    const clearLightStripGroup = () => {
        lightStripEntries = [];
        lightStripGeometrySig = '';
        if (lightStripGroup) {
            disposeObjectTree(lightStripGroup, []);
            while (lightStripGroup.children.length > 0) {
                lightStripGroup.remove(lightStripGroup.children[0]);
            }
            lightStripGroup.visible = false;
        }
    };

    const applyLightStripWave = (wave = 1) => {
        if (!THREE || !lightStripGroup || !lightStripVisualState.active || !lightStripEntries.length) return;
        const clampedWave = clampNumber(wave, 0, 1);
        const baseCol = new THREE.Color(lightStripVisualState.colorHex || '#0ea5e9');
        const hotCoreCol = baseCol.clone().lerp(new THREE.Color(0xffffff), lightStripVisualState.isAlarm ? 0.16 * clampedWave : 0.08);
        const isPulsing = lightStripVisualState.pulseHz > 0;
        const coreOpacity = isPulsing ? (0.36 + 0.64 * clampedWave) : 0.96;
        const haloOpacity = isPulsing ? (0.08 + 0.40 * clampedWave) : 0.30;

        const isInside = viewMode === 'inside';
        const occludingRow = isInside ? determineOccludingRowKey() : null;
        const occludingEnds = isInside ? determineOccludingEndKeys() : [];

        lightStripEntries.forEach((entry) => {
            const faded = Boolean(
                isInside && (
                    (entry.rowKey && occludingRow === entry.rowKey)
                    || (entry.endKey && occludingEnds.includes(entry.endKey))
                )
            );
            const fadeFactor = faded ? 0.18 : 1.0;
            if (entry.coreMat) {
                entry.coreMat.color.copy(hotCoreCol);
                entry.coreMat.opacity = coreOpacity * fadeFactor;
            }
            if (entry.haloMat) {
                entry.haloMat.color.copy(baseCol);
                entry.haloMat.opacity = haloOpacity * fadeFactor;
            }
        });
    };

    const buildLightStripGeometry = () => {
        if (!THREE || !lightStripGroup || !currentLayout) return;
        clearLightStripGroup();

        const addDualStripBar = (coreSize, haloSize, pos, meta = {}) => {
            const coreMat = new THREE.MeshBasicMaterial({
                color: 0x0ea5e9,
                transparent: true,
                opacity: 0.96,
            });
            const haloMat = new THREE.MeshBasicMaterial({
                color: 0x0ea5e9,
                transparent: true,
                opacity: 0.30,
                depthWrite: false,
            });
            const coreMesh = new THREE.Mesh(
                new THREE.BoxGeometry(coreSize.x, coreSize.y, coreSize.z),
                coreMat
            );
            coreMesh.position.set(pos.x, pos.y, pos.z);
            coreMesh.userData = {
                kind: 'decor',
                part: 'alarmLightStripCore',
                rowKey: meta.rowKey || '',
                endKey: meta.endKey || '',
                excludeFromBounds: true,
            };

            const haloMesh = new THREE.Mesh(
                new THREE.BoxGeometry(haloSize.x, haloSize.y, haloSize.z),
                haloMat
            );
            haloMesh.position.set(pos.x, pos.y, pos.z);
            haloMesh.userData = {
                kind: 'decor',
                part: 'alarmLightStripHalo',
                rowKey: meta.rowKey || '',
                endKey: meta.endKey || '',
                excludeFromBounds: true,
            };

            lightStripGroup.add(coreMesh);
            lightStripGroup.add(haloMesh);
            lightStripEntries.push({
                coreMesh,
                haloMesh,
                coreMat,
                haloMat,
                rowKey: meta.rowKey || '',
                endKey: meta.endKey || '',
            });
        };

        const b = currentLayout.boundsMm;

        // 1. Longitudinal Row Top-Eave & Skylight Cornice LED Strips (Row A & Row B)
        const activeRowKeys = currentLayout.rowMode === 'single' ? ['A'] : ['A', 'B'];
        activeRowKeys.forEach((rk) => {
            const rowObj = currentLayout.rows[rk];
            if (!rowObj || !rowObj.visible || !Array.isArray(rowObj.items) || rowObj.items.length === 0) return;

            let minX = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            let minZ = Infinity;
            let maxZ = -Infinity;
            rowObj.items.forEach((it) => {
                if (it.boxMm.minX < minX) minX = it.boxMm.minX;
                if (it.boxMm.maxX > maxX) maxX = it.boxMm.maxX;
                if (it.boxMm.maxY > maxY) maxY = it.boxMm.maxY;
                if (it.boxMm.minZ < minZ) minZ = it.boxMm.minZ;
                if (it.boxMm.maxZ > maxZ) maxZ = it.boxMm.maxZ;
            });

            const rowLenM = Math.max(0.1, (maxX - minX) * MM_TO_M);
            const rowCenterXM = ((minX + maxX) * 0.5) * MM_TO_M;
            const rowTopYM = maxY * MM_TO_M;
            const outSign = rk === 'A' ? 1 : -1;
            const outerZM = (rk === 'A' ? maxZ : minZ) * MM_TO_M;
            const aisleZM = (rk === 'A' ? minZ : maxZ) * MM_TO_M;

            // Outer upper cornice LED bar
            addDualStripBar(
                { x: rowLenM + 0.016, y: 0.026, z: 0.020 },
                { x: rowLenM + 0.036, y: 0.062, z: 0.048 },
                { x: rowCenterXM, y: rowTopYM - 0.012, z: outerZM + outSign * 0.011 },
                { rowKey: rk }
            );
            // Top-edge skyline ribbon (crisply visible in both 3D Orbit and Top Orthographic View)
            addDualStripBar(
                { x: rowLenM + 0.016, y: 0.014, z: 0.038 },
                { x: rowLenM + 0.036, y: 0.026, z: 0.082 },
                { x: rowCenterXM, y: rowTopYM + 0.011, z: outerZM - outSign * 0.028 },
                { rowKey: rk }
            );
            // Aisle-side skylight cornice LED bar
            addDualStripBar(
                { x: rowLenM, y: 0.018, z: 0.018 },
                { x: rowLenM + 0.018, y: 0.044, z: 0.044 },
                { x: rowCenterXM, y: rowTopYM + 0.008, z: aisleZM - outSign * 0.011 },
                { rowKey: rk }
            );
        });

        // 2. Front & Rear End-Door Crown Lintel, Doorway Arch & Vertical Pillar LED Strips
        ['front', 'rear'].forEach((endKey) => {
            const visible = endKey === 'front'
                ? currentLayout.visibility.frontDoor
                : currentLayout.visibility.rearDoor;
            if (!visible) return;
            const surf = currentLayout.endSurfaces[endKey];
            const normalX = surf.normalX;
            const frameThicknessM = 0.064;
            const doorPlaneX = surf.planeX * MM_TO_M + normalX * (frameThicknessM / 2);
            const faceX = doorPlaneX + normalX * (frameThicknessM / 2 + 0.010);
            const minZM = b.minZ * MM_TO_M;
            const maxZM = b.maxZ * MM_TO_M;
            const spanZM = Math.max(0.2, maxZM - minZM);
            const centerZM = (minZM + maxZM) * 0.5;
            const topHM = (surf.envelopeHeightMm || currentLayout.structureHeightMm) * MM_TO_M;
            const doorClearHM = surf.doorClearHeightMm * MM_TO_M;
            const aisleWM = currentLayout.aisleWidthMm * MM_TO_M;

            // Full-width top crown LED bar across entire end-door facade
            addDualStripBar(
                { x: 0.022, y: 0.030, z: spanZM + 0.024 },
                { x: 0.050, y: 0.068, z: spanZM + 0.052 },
                { x: faceX, y: topHM - 0.014, z: centerZM },
                { endKey }
            );
            // Central aisle doorway lintel arch LED trim
            addDualStripBar(
                { x: 0.018, y: 0.020, z: aisleWM },
                { x: 0.042, y: 0.046, z: aisleWM + 0.024 },
                { x: faceX, y: doorClearHM + 0.010, z: 0 },
                { endKey }
            );
            // Left & right outer vertical frame pillar LED bars
            [minZM + 0.016, maxZM - 0.016].forEach((pillarZ) => {
                addDualStripBar(
                    { x: 0.022, y: Math.max(0.2, topHM - 0.024), z: 0.028 },
                    { x: 0.050, y: Math.max(0.2, topHM), z: 0.062 },
                    { x: faceX, y: topHM * 0.5, z: pillarZ },
                    { endKey }
                );
            });
        });

        // 3. Base Plinth Perimeter Under-Glow LED Trim
        const plinthW = (b.maxX - b.minX) * MM_TO_M + 0.22;
        const plinthD = (b.maxZ - b.minZ) * MM_TO_M + 0.22;
        const plinthCX = b.center.x * MM_TO_M;
        const plinthCZ = b.center.z * MM_TO_M;
        const plinthY = -0.050;

        [-1, 1].forEach((xSign) => {
            addDualStripBar(
                { x: 0.016, y: 0.018, z: plinthD + 0.016 },
                { x: 0.042, y: 0.044, z: plinthD + 0.042 },
                { x: plinthCX + xSign * (plinthW / 2 + 0.008), y: plinthY, z: plinthCZ },
                {}
            );
        });
        [-1, 1].forEach((zSign) => {
            addDualStripBar(
                { x: plinthW + 0.016, y: 0.018, z: 0.016 },
                { x: plinthW + 0.042, y: 0.044, z: 0.042 },
                { x: plinthCX, y: plinthY, z: plinthCZ + zSign * (plinthD / 2 + 0.008) },
                {}
            );
        });

        lightStripGroup.visible = true;
        lightStripGeometrySig = lastStructureSig || 'built';
    };

    const syncLightStripVisuals = () => {
        if (!THREE || !modelRoot || !lightStripGroup || !currentLayout) return;
        const nextVisual = resolveEffectiveLightStripVisual();
        lightStripVisualState = nextVisual;

        if (!nextVisual.active) {
            clearLightStripGroup();
            return;
        }

        const expectedSig = lastStructureSig || 'built';
        if (lightStripGeometrySig !== expectedSig || lightStripEntries.length === 0) {
            buildLightStripGeometry();
        } else {
            lightStripGroup.visible = true;
        }

        if (nextVisual.pulseHz > 0) {
            const nowSec = getNowMs() / 1000;
            const rawSin = 0.5 + 0.5 * Math.sin(nowSec * nextVisual.pulseHz * Math.PI * 2);
            const shaped = nextVisual.level >= 4 ? Math.pow(rawSin, 0.72) : rawSin;
            applyLightStripWave(shaped);
        } else {
            applyLightStripWave(1.0);
        }
    };

    const resolveEffectiveThermalState = () => {
        const cfgTherm = normalizeThermalOverlayConfig(currentConfig && currentConfig.thermalOverlay);
        const effEnabled = thermalOverlayOverride && typeof thermalOverlayOverride.enabled === 'boolean'
            ? thermalOverlayOverride.enabled
            : cfgTherm.enabled;
        const showHeatmap = thermalOverlayOverride && typeof thermalOverlayOverride.showHeatmap === 'boolean'
            ? thermalOverlayOverride.showHeatmap
            : cfgTherm.showHeatmap;
        const showAirflow = thermalOverlayOverride && typeof thermalOverlayOverride.showAirflow === 'boolean'
            ? thermalOverlayOverride.showAirflow
            : cfgTherm.showAirflow;
        const field = (currentTelemetry && currentTelemetry.thermal)
            || buildThermalFieldFromSnapshot(
                currentConfig,
                (currentTelemetry && currentTelemetry.byUid) || {},
                (currentTelemetry && currentTelemetry.thermalSensorReadings) || {}
            );
        return {
            active: Boolean(effEnabled && (showHeatmap || showAirflow)),
            showHeatmap: Boolean(effEnabled && showHeatmap),
            showAirflow: Boolean(effEnabled && showAirflow),
            minTempC: cfgTherm.minTempC,
            maxTempC: cfgTherm.maxTempC,
            avgTempC: field.avgTempC,
            peakTempC: field.peakTempC,
            peakCode: field.peakCode || '',
            sourceMode: field.sourceMode || 'estimated',
            points: Array.isArray(field.points) ? field.points : [],
        };
    };

    const clearThermalGroup = () => {
        thermalAirflowParticles = [];
        thermalLastSig = '';
        if (thermalHeatmapTexture) {
            if (typeof thermalHeatmapTexture.dispose === 'function') {
                thermalHeatmapTexture.dispose();
            }
            thermalHeatmapTexture = null;
        }
        if (thermalGroup) {
            disposeObjectTree(thermalGroup, []);
            while (thermalGroup.children.length > 0) {
                thermalGroup.remove(thermalGroup.children[0]);
            }
            thermalGroup.visible = false;
        }
    };

    const createThermalHeatmapTexture = (points, minTempC, maxTempC) => {
        if (!THREE) return null;
        const width = 160;
        const height = 80;
        const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
        if (!canvas) return null;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        const safePoints = Array.isArray(points) && points.length > 0
            ? points
            : [{ xNorm: 0.5, zNorm: 0.5, tempC: (minTempC + maxTempC) * 0.45 }];

        const imgData = typeof ctx.createImageData === 'function'
            ? ctx.createImageData(width, height)
            : null;

        if (imgData && imgData.data) {
            const data = imgData.data;
            for (let py = 0; py < height; py += 1) {
                const zn = (py + 0.5) / height;
                for (let px = 0; px < width; px += 1) {
                    const xn = (px + 0.5) / width;
                    let num = 0;
                    let den = 0;
                    for (let i = 0; i < safePoints.length; i += 1) {
                        const pt = safePoints[i];
                        const dx = (xn - pt.xNorm) * 1.35;
                        const dz = (zn - pt.zNorm) * 0.95;
                        const distSq = dx * dx + dz * dz + 0.0085;
                        const w = 1 / Math.pow(distSq, 1.25);
                        num += w * pt.tempC;
                        den += w;
                    }
                    const tempVal = den > 0 ? num / den : (minTempC + maxTempC) * 0.5;
                    const rgb = interpolateThermalColorRgb(tempVal, minTempC, maxTempC);
                    // Soft feathered edges near aisle doors while keeping interior rich
                    const edgeX = Math.min(1, Math.min(xn, 1 - xn) / 0.06);
                    const edgeZ = Math.min(1, Math.min(zn, 1 - zn) / 0.08);
                    const alpha = Math.round(212 * (0.45 + 0.55 * Math.min(edgeX, edgeZ)));
                    const idx = (py * width + px) * 4;
                    data[idx] = rgb.r;
                    data[idx + 1] = rgb.g;
                    data[idx + 2] = rgb.b;
                    data[idx + 3] = alpha;
                }
            }
            ctx.putImageData(imgData, 0, 0);
        } else {
            // Headless mock 2D canvas fallback in unit tests
            const grad = ctx.createLinearGradient(0, 0, width, 0);
            grad.addColorStop(0, '#0284c7');
            grad.addColorStop(0.5, '#22c55e');
            grad.addColorStop(1, '#ef4444');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, width, height);
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
    };

    const sampleQuadraticPoint = (p0, p1, p2, tVal) => {
        const inv = 1 - tVal;
        return {
            x: inv * inv * p0.x + 2 * inv * tVal * p1.x + tVal * tVal * p2.x,
            y: inv * inv * p0.y + 2 * inv * tVal * p1.y + tVal * tVal * p2.y,
            z: inv * inv * p0.z + 2 * inv * tVal * p1.z + tVal * tVal * p2.z,
        };
    };

    const sampleQuadraticTangent = (p0, p1, p2, tVal) => {
        const inv = 1 - tVal;
        return {
            x: 2 * inv * (p1.x - p0.x) + 2 * tVal * (p2.x - p1.x),
            y: 2 * inv * (p1.y - p0.y) + 2 * tVal * (p2.y - p1.y),
            z: 2 * inv * (p1.z - p0.z) + 2 * tVal * (p2.z - p1.z),
        };
    };

    const applyThermalAirflowStep = (nowMs = 0) => {
        if (!THREE || !thermalVisualState.active || !thermalAirflowParticles.length) return;
        const nowSec = (Number.isFinite(nowMs) ? nowMs : 0) / 1000;
        const upAxis = new THREE.Vector3(0, 1, 0);
        const dirVec = new THREE.Vector3();

        thermalAirflowParticles.forEach((entry) => {
            const raw = (nowSec * entry.speed + entry.phase) % 1;
            const tVal = raw < 0 ? raw + 1 : raw;
            const pos = sampleQuadraticPoint(entry.p0, entry.p1, entry.p2, tVal);
            const tan = sampleQuadraticTangent(entry.p0, entry.p1, entry.p2, tVal);
            entry.mesh.position.set(pos.x, pos.y, pos.z);
            dirVec.set(tan.x, tan.y, tan.z);
            if (dirVec.lengthSq() > 1e-6) {
                dirVec.normalize();
                entry.mesh.quaternion.setFromUnitVectors(upAxis, dirVec);
            }
            const envelope = Math.sin(tVal * Math.PI);
            if (entry.mat) {
                entry.mat.opacity = (0.28 + 0.68 * envelope) * entry.baseOpacity;
            }
            entry.lastT = Math.round(tVal * 1000) / 1000;
        });
    };

    const syncThermalVisuals = () => {
        if (!THREE || !modelRoot || !thermalGroup || !currentLayout) return;
        const nextState = resolveEffectiveThermalState();
        thermalVisualState = nextState;

        if (!nextState.active) {
            clearThermalGroup();
            return;
        }

        const nextSig = JSON.stringify({
            struct: lastStructureSig || 'built',
            showHeatmap: nextState.showHeatmap,
            showAirflow: nextState.showAirflow,
            minTempC: nextState.minTempC,
            maxTempC: nextState.maxTempC,
            points: nextState.points.map((p) => [p.xNorm, p.zNorm, p.tempC]),
        });
        if (nextSig === thermalLastSig && thermalGroup.children.length > 0) {
            thermalGroup.visible = true;
            return;
        }

        clearThermalGroup();
        thermalLastSig = nextSig;

        const isDouble = currentLayout.rowMode === 'double';
        const minX = currentLayout.boundsMm.minX * MM_TO_M;
        const maxX = currentLayout.boundsMm.maxX * MM_TO_M;
        const spanX = Math.max(0.6, maxX - minX);
        const centerX = (minX + maxX) * 0.5;
        const aisleW = isDouble
            ? Math.max(0.55, (currentLayout.aisleWidthMm || 1280) * MM_TO_M)
            : 1.05;
        const aisleCenterZ = isDouble
            ? 0
            : (currentLayout.rows.A.innerFaceZMm * MM_TO_M - aisleW * 0.5);
        const maxH = Math.max(1.8, (currentLayout.structureHeightMm || currentLayout.maxHeightMm || 2100) * MM_TO_M);

        const tagThermalObj = (obj, partName) => {
            obj.userData = {
                kind: 'decor',
                part: partName,
                excludeFromBounds: true,
            };
            thermalGroup.add(obj);
        };

        // 1. Layered 3D IDW Temperature Thermal Heatmap Clouds inside Cold Aisle
        if (nextState.showHeatmap) {
            thermalHeatmapTexture = createThermalHeatmapTexture(
                nextState.points,
                nextState.minTempC,
                nextState.maxTempC
            );
            if (thermalHeatmapTexture) {
                const floorMat = new THREE.MeshBasicMaterial({
                    map: thermalHeatmapTexture,
                    transparent: true,
                    opacity: 0.78,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                });
                const floorCloud = new THREE.Mesh(
                    new THREE.PlaneGeometry(spanX - 0.08, aisleW - 0.06),
                    floorMat
                );
                floorCloud.rotation.x = -Math.PI / 2;
                floorCloud.position.set(centerX, 0.026, aisleCenterZ);
                tagThermalObj(floorCloud, 'thermalFloorHeatmap');

                const midMat = new THREE.MeshBasicMaterial({
                    map: thermalHeatmapTexture,
                    transparent: true,
                    opacity: 0.34,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                });
                const midCloud = new THREE.Mesh(
                    new THREE.PlaneGeometry(spanX - 0.14, aisleW - 0.12),
                    midMat
                );
                midCloud.rotation.x = -Math.PI / 2;
                midCloud.position.set(centerX, maxH * 0.52, aisleCenterZ);
                tagThermalObj(midCloud, 'thermalMidHeatmap');
            }

            // Perimeter thermal containment border frame on cold-aisle floor
            const hx = (spanX - 0.08) * 0.5;
            const hz = (aisleW - 0.06) * 0.5;
            const rimGeo = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(centerX - hx, 0.032, aisleCenterZ - hz),
                new THREE.Vector3(centerX + hx, 0.032, aisleCenterZ - hz),
                new THREE.Vector3(centerX + hx, 0.032, aisleCenterZ + hz),
                new THREE.Vector3(centerX - hx, 0.032, aisleCenterZ + hz),
                new THREE.Vector3(centerX - hx, 0.032, aisleCenterZ - hz),
            ]);
            const rimLine = new THREE.Line(
                rimGeo,
                new THREE.LineBasicMaterial({
                    color: 0x38bdf8,
                    transparent: true,
                    opacity: 0.65,
                })
            );
            tagThermalObj(rimLine, 'thermalAisleRim');
        }

        // 2. 3D Closed Cold-Aisle Airflow Streamlines (Cold Supply Cyan + Hot Exhaust Warm Rising Plumes)
        if (nextState.showAirflow) {
            const addFlowStream = (p0, p1, p2, colorHex, speed, particleCount, baseOpacity = 0.92) => {
                const curvePts = [];
                for (let s = 0; s <= 14; s += 1) {
                    const pt = sampleQuadraticPoint(p0, p1, p2, s / 14);
                    curvePts.push(new THREE.Vector3(pt.x, pt.y, pt.z));
                }
                const lineGeo = new THREE.BufferGeometry().setFromPoints(curvePts);
                const lineMat = new THREE.LineBasicMaterial({
                    color: new THREE.Color(colorHex),
                    transparent: true,
                    opacity: 0.34,
                });
                const guideLine = new THREE.Line(lineGeo, lineMat);
                tagThermalObj(guideLine, 'thermalAirflowGuide');

                for (let k = 0; k < particleCount; k += 1) {
                    const coneGeo = new THREE.ConeGeometry(0.036, 0.145, 10);
                    const coneMat = new THREE.MeshBasicMaterial({
                        color: new THREE.Color(colorHex),
                        transparent: true,
                        opacity: baseOpacity,
                        depthWrite: false,
                    });
                    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
                    tagThermalObj(coneMesh, 'thermalAirflowParticle');
                    thermalAirflowParticles.push({
                        mesh: coneMesh,
                        mat: coneMat,
                        p0,
                        p1,
                        p2,
                        speed,
                        phase: k / Math.max(1, particleCount),
                        baseOpacity,
                        lastT: 0,
                    });
                }
            };

            const activeRows = isDouble ? ['A', 'B'] : ['A'];
            const coolingUnits = [];
            const itRacks = [];
            activeRows.forEach((rk) => {
                (currentLayout.rows[rk].items || []).forEach((it) => {
                    if (!it.visible) return;
                    if (it.type === 'cooling') coolingUnits.push(it);
                    else if (it.type === 'it') itRacks.push(it);
                });
            });

            // Cold supply airflow jets from precision ACs sweeping along cold aisle into IT rack intakes
            const sources = coolingUnits.length > 0
                ? coolingUnits
                : [{
                    rowKey: 'A',
                    centerMm: { x: (minX + maxX) * 500, z: currentLayout.rows.A.innerFaceZMm },
                }];
            sources.forEach((ac) => {
                const sx = ac.centerMm.x * MM_TO_M;
                const innerZ = ac.rowKey === 'B'
                    ? currentLayout.rows.B.innerFaceZMm * MM_TO_M + 0.06
                    : currentLayout.rows.A.innerFaceZMm * MM_TO_M - 0.06;
                const intoAisleSign = ac.rowKey === 'B' ? 1 : -1;
                const targetZ = isDouble
                    ? (ac.rowKey === 'B'
                        ? currentLayout.rows.A.innerFaceZMm * MM_TO_M - 0.08
                        : currentLayout.rows.B.innerFaceZMm * MM_TO_M + 0.08)
                    : (aisleCenterZ - aisleW * 0.25);

                [-1, 1].forEach((xDir) => {
                    [0.58, 1.28].forEach((tierY, tIdx) => {
                        const endX = clampNumber(sx + xDir * Math.min(1.65, spanX * 0.36), minX + 0.16, maxX - 0.16);
                        const midX = (sx + endX) * 0.5;
                        const midZ = aisleCenterZ + intoAisleSign * aisleW * 0.06;
                        const p0 = { x: sx, y: tierY, z: innerZ };
                        const p1 = { x: midX, y: tierY + 0.10, z: midZ };
                        const p2 = { x: endX, y: tierY + (tIdx === 0 ? 0.16 : 0.06), z: targetZ };
                        addFlowStream(p0, p1, p2, tIdx === 0 ? '#0ea5e9' : '#38bdf8', 0.44 + tIdx * 0.08, 3, 0.94);
                    });
                });
            });

            // Warm exhaust rising plumes behind IT rack rear faces (colored by local thermal load)
            const tempByUid = new Map(nextState.points.map((pt) => [pt.uid, pt.tempC]));
            const stride = itRacks.length > 8 ? 2 : 1;
            itRacks.forEach((rack, idx) => {
                if (idx % stride !== 0) return;
                const rx = rack.centerMm.x * MM_TO_M;
                const outSign = rack.rowKey === 'B' ? -1 : 1;
                const rearZ = (rack.centerMm.z + outSign * (rack.depthMm * 0.5)) * MM_TO_M + outSign * 0.06;
                const localTemp = tempByUid.get(rack.uid) || nextState.avgTempC;
                const isHot = localTemp >= nextState.minTempC + (nextState.maxTempC - nextState.minTempC) * 0.62;
                const plumeColor = isHot ? '#ef4444' : '#f97316';
                const p0 = { x: rx, y: 0.72, z: rearZ };
                const p1 = { x: rx, y: maxH * 0.76, z: rearZ + outSign * 0.24 };
                const p2 = { x: rx, y: maxH + 0.34, z: rearZ + outSign * 0.12 };
                addFlowStream(p0, p1, p2, plumeColor, isHot ? 0.62 : 0.42, 2, 0.88);
            });

            applyThermalAirflowStep(getNowMs());
        }

        thermalGroup.visible = true;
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
                    const hiddenByOpenRack = Boolean(
                        openRackUid && entry.hideWhenRackOpen && entry.uid === openRackUid
                    );
                    entry.mesh.visible = currentLayout.visibility.labels && !translucent && !hiddenByOpenRack;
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

        if (telemetryOverlayGroup) {
            telemetryOverlayGroup.children.forEach((child) => {
                if (!child || !child.material || !child.userData || child.userData.isBeaconManaged) return;
                const faded = Boolean(isInside && occludingRow && child.userData.rowKey === occludingRow);
                const baseOp = Number.isFinite(child.userData.baseOpacity) ? child.userData.baseOpacity : 1.0;
                child.material.transparent = true;
                child.material.opacity = faded ? Math.min(0.14, baseOp * 0.25) : baseOp;
                child.material.needsUpdate = true;
            });
        }
        if (alarmBeaconEntries.length > 0) {
            applyAlarmBeaconPulses(getNowMs());
        }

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

        if (lightStripVisualState.active && lightStripEntries.length > 0 && lightStripVisualState.pulseHz <= 0) {
            applyLightStripWave(1.0);
        }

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

    const DOOR_MAX_OPEN_RAD = 1.88;
    const ASSET_PULL_OUT_M = 0.125;

    const getNowMs = () => (
        typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : Date.now()
    );

    const easeOutCubic = (tVal) => {
        const clamped = clampNumber(tVal, 0, 1);
        return 1 - Math.pow(1 - clamped, 3);
    };

    const shortestAngleDeltaDeg = (fromDeg, toDeg) => (
        ((((toDeg - fromDeg) % 360) + 540) % 360) - 180
    );

    const setClosedRackVisualsVisible = (uid, visible) => {
        if (!uid) return;
        const closed = deviceClosedVisualsByUid.get(uid);
        if (!closed) return;
        if (closed.bodyMesh) closed.bodyMesh.visible = visible;
        if (closed.edgeLines) closed.edgeLines.visible = visible;
        const showLabels = visible && Boolean(currentLayout && currentLayout.visibility.labels);
        if (closed.frontPlate) closed.frontPlate.visible = showLabels;
        if (closed.backPlate) closed.backPlate.visible = showLabels;
    };

    const clearOpenRackVisuals = () => {
        if (openRackUid) {
            setClosedRackVisualsVisible(openRackUid, true);
        }
        openRackUid = null;
        openRackDoorPivots = null;
        openRackAssetEntries = [];
        openRackRaycastObjects = [];
        doorOpenProgress = 0;
        doorAnim = null;
        if (openRackGroup) {
            disposeObjectTree(openRackGroup, []);
            while (openRackGroup.children.length > 0) {
                openRackGroup.remove(openRackGroup.children[0]);
            }
        }
    };

    const applyDoorProgressToOpenRack = () => {
        if (!openRackDoorPivots) return;
        const angle = easeOutCubic(doorOpenProgress) * DOOR_MAX_OPEN_RAD;
        if (openRackDoorPivots.front) {
            openRackDoorPivots.front.rotation.y = -angle;
        }
        if (openRackDoorPivots.rear) {
            openRackDoorPivots.rear.rotation.y = -angle;
        }
    };

    const applyAssetPullToOpenRack = () => {
        if (!openRackAssetEntries.length || !openRackUid || !currentLayout) return;
        const item = currentLayout.allByUid[openRackUid];
        if (!item) return;
        const rackCenterZ = item.centerMm.z * MM_TO_M;
        const camZSign = activeCamera && activeCamera.position.z < rackCenterZ ? -1 : 1;
        openRackAssetEntries.forEach((entry) => {
            const rawP = assetPullProgressById.get(entry.assetId) || 0;
            const pullDist = easeOutCubic(rawP) * ASSET_PULL_OUT_M;
            entry.group.position.z = entry.baseZ + camZSign * pullDist;
        });
    };

    const rebuildOpenRackGeometry = (uid) => {
        if (!THREE || !openRackGroup || !currentLayout) return;
        disposeObjectTree(openRackGroup, []);
        while (openRackGroup.children.length > 0) {
            openRackGroup.remove(openRackGroup.children[0]);
        }
        openRackRaycastObjects = [];
        openRackDoorPivots = null;
        openRackAssetEntries = [];

        const item = uid && currentLayout.allByUid[uid];
        if (!item || !item.visible || item.type !== 'it') return;

        setClosedRackVisualsVisible(uid, false);

        const w = item.widthMm * MM_TO_M;
        const h = item.heightMm * MM_TO_M;
        const d = item.depthMm * MM_TO_M;
        const cx = item.centerMm.x * MM_TO_M;
        const cy = item.centerMm.y * MM_TO_M;
        const cz = item.centerMm.z * MM_TO_M;
        const minY = item.boxMm.minY * MM_TO_M;
        const maxY = item.boxMm.maxY * MM_TO_M;

        const wallT = Math.min(0.024, w * 0.06);
        const topT = 0.036;
        const botT = 0.044;
        const innerW = Math.max(0.08, w - wallT * 2);
        const innerH = Math.max(0.2, h - topT - botT);

        const makeMat = (opts) => (
            isSoftwareWebGL
                ? new THREE.MeshLambertMaterial({
                    color: opts.color,
                    map: opts.map || null,
                    transparent: Boolean(opts.transparent),
                    opacity: opts.opacity !== undefined ? opts.opacity : 1,
                })
                : new THREE.MeshStandardMaterial(opts)
        );

        const shellMat = makeMat({
            color: 0x1a2536,
            roughness: 0.52,
            metalness: 0.34,
        });
        const cavityMat = makeMat({
            color: 0x0b121e,
            roughness: 0.72,
            metalness: 0.22,
        });
        const railMat = makeMat({
            color: 0x334155,
            roughness: 0.42,
            metalness: 0.55,
        });

        const shellUserData = {
            kind: 'device',
            uid: item.uid,
            code: item.code,
            rowKey: item.rowKey,
            type: 'it',
            part: 'openRackShell',
        };

        const addShellPart = (geo, px, py, pz, mat = shellMat) => {
            const m = new THREE.Mesh(geo, mat);
            m.position.set(px, py, pz);
            m.userData = shellUserData;
            openRackGroup.add(m);
            openRackRaycastObjects.push(m);
            return m;
        };

        // Stationary outer walls keep identical AABB to closed rack body so projectedBounds never shifts
        addShellPart(new THREE.BoxGeometry(wallT, h, d), cx - w / 2 + wallT / 2, cy, cz);
        addShellPart(new THREE.BoxGeometry(wallT, h, d), cx + w / 2 - wallT / 2, cy, cz);
        addShellPart(new THREE.BoxGeometry(w, topT, d), cx, maxY - topT / 2, cz);
        addShellPart(new THREE.BoxGeometry(w, botT, d), cx, minY + botT / 2, cz);
        // Dark interior mounting backplane at center Z blocks empty-slot clicks from piercing through rack
        addShellPart(new THREE.BoxGeometry(innerW, innerH, 0.022), cx, cy, cz, cavityMat);

        // Outer frame wireframe
        const frameEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(Math.max(0.05, w - 0.004), h, d));
        const frameLine = new THREE.LineSegments(
            frameEdges,
            new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
        );
        frameLine.position.set(cx, cy, cz);
        frameLine.userData = { kind: 'decor', excludeFromBounds: true };
        openRackGroup.add(frameLine);

        const liveEntry = currentTelemetry && currentTelemetry.byUid
            ? currentTelemetry.byUid[uid] || null
            : null;
        const totalU = Math.max(
            4,
            Number((liveEntry && liveEntry.totalU) || item.uCapacity || 42)
        );
        const uBayBottomY = minY + botT + 0.032;
        const uBayTopY = maxY - topT - 0.058;
        const uBayH = Math.max(0.35, uBayTopY - uBayBottomY);
        const uBayCenterY = (uBayBottomY + uBayTopY) * 0.5;

        // 4 vertical 19-inch EIA mounting U-rails + U-number scale strips
        const railXOff = Math.max(0.03, w / 2 - wallT - 0.016);
        const railZOff = Math.max(0.04, d / 2 - 0.046);
        const railGeo = new THREE.BoxGeometry(0.022, uBayH, 0.022);
        [-1, 1].forEach((xSign) => {
            [-1, 1].forEach((zSign) => {
                const railMesh = new THREE.Mesh(railGeo, railMat);
                railMesh.position.set(cx + xSign * railXOff, uBayCenterY, cz + zSign * railZOff);
                railMesh.userData = { kind: 'decor', excludeFromBounds: true };
                openRackGroup.add(railMesh);
            });
        });

        const uScaleTex = acquireDynamicTexture(`u-rail:${totalU}`, () => createURailScaleTexture(THREE, totalU));
        if (uScaleTex) {
            const scaleMat = new THREE.MeshBasicMaterial({ map: uScaleTex, side: THREE.FrontSide });
            const scaleFront = new THREE.Mesh(new THREE.PlaneGeometry(0.032, uBayH), scaleMat);
            scaleFront.position.set(cx - railXOff + 0.004, uBayCenterY, cz + railZOff + 0.013);
            scaleFront.userData = { kind: 'decor', excludeFromBounds: true };
            openRackGroup.add(scaleFront);

            const scaleRear = new THREE.Mesh(new THREE.PlaneGeometry(0.032, uBayH), scaleMat);
            scaleRear.rotation.y = Math.PI;
            scaleRear.position.set(cx + railXOff - 0.004, uBayCenterY, cz - railZOff - 0.013);
            scaleRear.userData = { kind: 'decor', excludeFromBounds: true };
            openRackGroup.add(scaleRear);
        }

        // Interior ambient LED strips tinted with VIBuilder v2 capacity color
        const ledColorHex = (liveEntry && liveEntry.rateColor) || '#38bdf8';
        const ledMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(ledColorHex),
            transparent: true,
            opacity: 0.9,
        });
        const ledGeo = new THREE.BoxGeometry(0.008, uBayH, 0.010);
        [-1, 1].forEach((xSign) => {
            [-1, 1].forEach((zSign) => {
                const ledStrip = new THREE.Mesh(ledGeo, ledMat);
                ledStrip.position.set(
                    cx + xSign * (w / 2 - wallT - 0.005),
                    uBayCenterY,
                    cz + zSign * (d / 2 - 0.022)
                );
                ledStrip.userData = { kind: 'decor', excludeFromBounds: true };
                openRackGroup.add(ledStrip);
            });
        });

        // 3D Installed Rack-Mounted Equipment Chassis at exact 1U..totalU positions
        const installedAssets = liveEntry && liveEntry.kind === 'asset' && Array.isArray(liveEntry.assets)
            ? liveEntry.assets
            : [];
        if (installedAssets.length > 0) {
            const unitH = uBayH / totalU;
            const chassisW = Math.max(0.08, innerW - 0.044);
            const chassisD = Math.max(0.14, d - 0.088);
            const chassisSideMat = makeMat({
                color: 0x243247,
                roughness: 0.44,
                metalness: 0.45,
            });
            const chassisTopMat = makeMat({
                color: 0x334155,
                roughness: 0.38,
                metalness: 0.5,
            });

            installedAssets.forEach((asset) => {
                if (!asset || !asset.id) return;
                const assetIdStr = String(asset.id);
                const isAssetSel = selectedAssetId !== null && String(selectedAssetId) === assetIdStr;
                const uStart = clampNumber(Number(asset.uStart) || 1, 1, totalU);
                const uEnd = clampNumber(Number(asset.uEnd) || uStart, uStart, totalU);
                const uSpan = Math.max(1, uEnd - uStart + 1);
                const chassisH = Math.max(0.024, uSpan * unitH - 0.005);
                const chassisY = uBayBottomY + (uStart - 1 + uSpan * 0.5) * unitH;

                const faceCacheKey = `rack-asset:${assetIdStr}:${asset.uRange}:${asset.name}:${asset.model || ''}:${isAssetSel ? 1 : 0}`;
                const faceTex = acquireDynamicTexture(
                    faceCacheKey,
                    () => createRackAssetFaceplateTexture(THREE, asset, isAssetSel)
                );
                const faceMat = makeMat({
                    color: 0xffffff,
                    map: faceTex,
                    roughness: 0.35,
                    metalness: 0.25,
                });

                const assetGroup = new THREE.Group();
                assetGroup.position.set(cx, chassisY, cz);

                const chassisGeo = new THREE.BoxGeometry(chassisW, chassisH, chassisD);
                const chassisMesh = new THREE.Mesh(
                    chassisGeo,
                    [chassisSideMat, chassisSideMat, chassisTopMat, chassisSideMat, faceMat, faceMat]
                );
                chassisMesh.userData = {
                    kind: 'device',
                    subKind: 'rackAsset',
                    uid: item.uid,
                    assetId: assetIdStr,
                    assetName: asset.name,
                    uRange: asset.uRange,
                    rowKey: item.rowKey,
                    type: 'it',
                    excludeFromBounds: true,
                };
                assetGroup.add(chassisMesh);
                openRackRaycastObjects.push(chassisMesh);

                const outlineGeo = new THREE.EdgesGeometry(
                    new THREE.BoxGeometry(chassisW + 0.008, chassisH + 0.006, chassisD + 0.008)
                );
                const outlineMat = new THREE.LineBasicMaterial({
                    color: isAssetSel ? 0xf59e0b : 0x38bdf8,
                    transparent: true,
                    opacity: isAssetSel ? 0.98 : 0.36,
                });
                const outlineSegs = new THREE.LineSegments(outlineGeo, outlineMat);
                outlineSegs.userData = { kind: 'decor', excludeFromBounds: true };
                assetGroup.add(outlineSegs);

                openRackGroup.add(assetGroup);
                openRackAssetEntries.push({
                    assetId: assetIdStr,
                    group: assetGroup,
                    baseZ: cz,
                    isSelected: isAssetSel,
                });
            });
        }

        // Hinged Perforated Front (+Z) & Rear (-Z) Doors with Cabinet Nameplate
        const doorW = Math.max(0.06, w - 0.014);
        const doorH = Math.max(0.15, h - 0.016);
        const doorThick = 0.018;
        const swingDoorSideMat = makeMat({
            color: 0x1e293b,
            roughness: 0.45,
            metalness: 0.35,
        });
        const swingDoorFaceMat = makeMat({
            color: 0xffffff,
            map: (sharedTextures && sharedTextures.itSwingDoor) || (sharedTextures && sharedTextures.itDoor),
            transparent: true,
            opacity: 0.95,
            roughness: 0.4,
            metalness: 0.25,
        });
        const doorMaterials = [
            swingDoorSideMat,
            swingDoorSideMat,
            swingDoorSideMat,
            swingDoorSideMat,
            swingDoorFaceMat,
            swingDoorFaceMat,
        ];
        const doorUserData = {
            kind: 'device',
            uid: item.uid,
            code: item.code,
            rowKey: item.rowKey,
            type: 'it',
            part: 'swingDoor',
            excludeFromBounds: true,
        };

        const labelTex = item.code
            ? acquireDynamicTexture(`label:${item.type}:${item.code}`, () => createNameplateTexture(THREE, item.code, item.type))
            : null;
        const labelW = Math.min(w * 0.84, 0.36);
        const labelH = labelW * 0.29;

        // +Z door hinged on left (-X) edge, swinging outward (+Z) via rotation.y = -angle
        const frontPivot = new THREE.Group();
        frontPivot.position.set(cx - w / 2 + 0.008, cy, cz + d / 2 + 0.008);
        const frontDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, doorThick), doorMaterials);
        frontDoorLeaf.position.set(doorW / 2, 0, 0);
        frontDoorLeaf.userData = doorUserData;
        frontPivot.add(frontDoorLeaf);
        openRackRaycastObjects.push(frontDoorLeaf);

        if (labelTex && currentLayout.visibility.labels) {
            const fpLabel = new THREE.Mesh(
                new THREE.PlaneGeometry(labelW, labelH),
                new THREE.MeshBasicMaterial({ map: labelTex, side: THREE.DoubleSide })
            );
            fpLabel.position.set(doorW / 2, h / 2 - 0.09, doorThick / 2 + 0.004);
            fpLabel.userData = doorUserData;
            frontPivot.add(fpLabel);
            openRackRaycastObjects.push(fpLabel);
        }
        openRackGroup.add(frontPivot);

        // -Z door hinged on its left (+X) edge, swinging outward (-Z) via rotation.y = -angle
        const rearPivot = new THREE.Group();
        rearPivot.position.set(cx + w / 2 - 0.008, cy, cz - d / 2 - 0.008);
        const rearDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, doorThick), doorMaterials);
        rearDoorLeaf.rotation.y = Math.PI;
        rearDoorLeaf.position.set(-doorW / 2, 0, 0);
        rearDoorLeaf.userData = doorUserData;
        rearPivot.add(rearDoorLeaf);
        openRackRaycastObjects.push(rearDoorLeaf);

        if (labelTex && currentLayout.visibility.labels) {
            const rpLabel = new THREE.Mesh(
                new THREE.PlaneGeometry(labelW, labelH),
                new THREE.MeshBasicMaterial({ map: labelTex, side: THREE.DoubleSide })
            );
            rpLabel.rotation.y = Math.PI;
            rpLabel.position.set(-doorW / 2, h / 2 - 0.09, -doorThick / 2 - 0.004);
            rpLabel.userData = doorUserData;
            rearPivot.add(rpLabel);
            openRackRaycastObjects.push(rpLabel);
        }
        openRackGroup.add(rearPivot);

        openRackDoorPivots = {
            front: frontPivot,
            rear: rearPivot,
        };

        applyDoorProgressToOpenRack();
        applyAssetPullToOpenRack();
    };

    const startInspectionCameraTween = (targetRackItem) => {
        if (!enableRackInspection || viewMode !== 'orbit' || !currentLayout) return;
        const now = getNowMs();
        if (targetRackItem) {
            if (!savedPreRackCamera) {
                savedPreRackCamera = {
                    azimuthDeg,
                    elevationDeg,
                    zoom,
                };
            }
            const isRowB = currentLayout.rowMode === 'double' && targetRackItem.rowKey === 'B';
            const targetAz = isRowB ? 200 : 20;
            const isSide = cockpitLayoutMode === 'sidePanels';
            const isTopOnly = cockpitLayoutMode === 'topOnly';
            const targetEl = isSide ? 18 : (isTopOnly ? 17 : 15);
            const targetZoom = isSide ? 1.16 : (isTopOnly ? 1.45 : 2.42);
            const azRad = targetAz * DEG_TO_RAD;
            const rightShiftM = isSide ? 0 : (isTopOnly ? (viewportW >= 560 ? 0.22 : 0) : (viewportW >= 560 ? 0.46 : 0));
            const offsetScale = isSide ? 0.25 : (isTopOnly ? 0.45 : 1);
            const bounds = currentLayout.boundsMm;
            const targetOffset = {
                x: (targetRackItem.centerMm.x - bounds.center.x) * MM_TO_M * offsetScale + Math.cos(azRad) * rightShiftM,
                y: (targetRackItem.centerMm.y - bounds.center.y) * MM_TO_M * offsetScale,
                z: (targetRackItem.centerMm.z - bounds.center.z) * MM_TO_M * offsetScale - Math.sin(azRad) * rightShiftM,
            };
            camTween = {
                fromAz: azimuthDeg,
                deltaAz: shortestAngleDeltaDeg(azimuthDeg, targetAz),
                fromEl: elevationDeg,
                toEl: targetEl,
                fromZoom: zoom,
                toZoom: targetZoom,
                fromOffset: { ...focusOffsetM },
                toOffset: targetOffset,
                startMs: now,
                durationMs: 460,
            };
        } else if (savedPreRackCamera) {
            const restore = savedPreRackCamera;
            savedPreRackCamera = null;
            camTween = {
                fromAz: azimuthDeg,
                deltaAz: shortestAngleDeltaDeg(azimuthDeg, restore.azimuthDeg),
                fromEl: elevationDeg,
                toEl: restore.elevationDeg,
                fromZoom: zoom,
                toZoom: restore.zoom,
                fromOffset: { ...focusOffsetM },
                toOffset: { x: 0, y: 0, z: 0 },
                startMs: now,
                durationMs: 400,
            };
        }
    };

    const syncOpenRackSelection = ({ animate = true, adjustCamera = true } = {}) => {
        if (!THREE || !openRackGroup || !currentLayout) return;
        const targetItem = selectedUid && currentLayout.allByUid[selectedUid] && currentLayout.allByUid[selectedUid].visible
            ? currentLayout.allByUid[selectedUid]
            : null;
        const desiredRackUid = targetItem && targetItem.type === 'it' ? targetItem.uid : null;
        const now = getNowMs();

        if (desiredRackUid) {
            if (openRackUid !== desiredRackUid) {
                if (openRackUid) {
                    setClosedRackVisualsVisible(openRackUid, true);
                }
                openRackUid = desiredRackUid;
                selectedAssetId = null;
                assetPullProgressById.clear();
                pullAnim = null;
                doorOpenProgress = animate ? 0 : 1;
                rebuildOpenRackGeometry(openRackUid);
                doorAnim = animate
                    ? { from: 0, to: 1, startMs: now, durationMs: 440 }
                    : null;
            } else if (doorAnim && doorAnim.to === 0) {
                doorAnim = {
                    from: doorOpenProgress,
                    to: 1,
                    startMs: now,
                    durationMs: 360,
                };
            }
            if (adjustCamera) {
                startInspectionCameraTween(targetItem);
            }
        } else {
            selectedAssetId = null;
            assetPullProgressById.clear();
            pullAnim = null;
            if (openRackUid) {
                if (animate && doorOpenProgress > 0.02) {
                    doorAnim = {
                        from: doorOpenProgress,
                        to: 0,
                        startMs: now,
                        durationMs: 340,
                    };
                } else {
                    clearOpenRackVisuals();
                }
            }
            if (adjustCamera) {
                startInspectionCameraTween(null);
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

            const offX = viewMode === 'orbit' ? focusOffsetM.x : 0;
            const offY = viewMode === 'orbit' ? focusOffsetM.y : 0;
            const offZ = viewMode === 'orbit' ? focusOffsetM.z : 0;
            const targetX = cx + offX;
            const targetY = cy + offY;
            const targetZ = cz + offZ;

            const camX = targetX + dist * Math.cos(elRad) * Math.sin(azRad);
            const camY = targetY + dist * Math.sin(elRad);
            const camZ = targetZ + dist * Math.cos(elRad) * Math.cos(azRad);

            perspCamera.aspect = aspect;
            perspCamera.near = 0.08;
            perspCamera.far = Math.max(60, dist * 5);
            perspCamera.position.set(camX, camY, camZ);
            perspCamera.up.set(0, 1, 0);
            perspCamera.lookAt(targetX, cy * 0.94 + offY, targetZ);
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
        const matchedAssetEntry = (
            selectedAssetId !== null
            && openRackUid === selectedUid
            && openRackAssetEntries.find((e) => e.assetId === String(selectedAssetId))
        ) || null;
        const anchorWorld = matchedAssetEntry && viewMode !== 'top'
            ? new THREE.Vector3(
                target.centerMm.x * MM_TO_M,
                matchedAssetEntry.group.position.y,
                matchedAssetEntry.group.position.z
            )
            : new THREE.Vector3(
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
        const key = `${selectedUid}:${selectedAssetId || ''}:${visible}:${Math.round(sx)}:${Math.round(sy)}`;
        if (key !== lastAnchorKey) {
            lastAnchorKey = key;
            onAnchorChange({
                uid: selectedUid,
                assetId: selectedAssetId,
                visible,
                x: sx,
                y: sy,
            });
        }
    };

    const buildSceneFromConfig = () => {
        if (!THREE || !scene || !currentConfig) return;
        lastOverlaySig = '';
        lastLightStripSig = '';
        lastThermalSig = '';
        lastScreensSig = '';
        lastOpenRackAssetsSig = '';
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
        screenMeshesBySlot.clear();
        deviceClosedVisualsByUid.clear();
        raycastObjects = [];
        openRackRaycastObjects = [];
        openRackDoorPivots = null;
        openRackAssetEntries = [];
        alarmBeaconEntries = [];
        lightStripEntries = [];
        lightStripGeometrySig = '';
        thermalAirflowParticles = [];
        thermalLastSig = '';
        if (thermalHeatmapTexture) {
            if (typeof thermalHeatmapTexture.dispose === 'function') {
                thermalHeatmapTexture.dispose();
            }
            thermalHeatmapTexture = null;
        }

        modelRoot = new THREE.Group();
        roofGroup = new THREE.Group();
        traysGroup = new THREE.Group();
        labelsGroup = new THREE.Group();
        selectionGroup = new THREE.Group();
        telemetryOverlayGroup = new THREE.Group();
        lightStripGroup = new THREE.Group();
        thermalGroup = new THREE.Group();
        openRackGroup = new THREE.Group();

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

            let frontPlateRef = null;
            let backPlateRef = null;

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
                    rowVisualBuckets[item.rowKey].push({
                        mesh: frontPlate,
                        isLabel: true,
                        uid: item.uid,
                        hideWhenRackOpen: true,
                    });
                    frontPlateRef = frontPlate;

                    // -Z face nameplate
                    const backPlate = new THREE.Mesh(new THREE.PlaneGeometry(labelW, labelH), labelMat);
                    backPlate.rotation.y = Math.PI;
                    backPlate.position.set(cx, item.boxMm.maxY * MM_TO_M - 0.09, cz - d / 2 - 0.004);
                    backPlate.userData = plateUserData;
                    labelsGroup.add(backPlate);
                    raycastObjects.push(backPlate);
                    rowVisualBuckets[item.rowKey].push({
                        mesh: backPlate,
                        isLabel: true,
                        uid: item.uid,
                        hideWhenRackOpen: true,
                    });
                    backPlateRef = backPlate;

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

            if (item.type === 'it') {
                deviceClosedVisualsByUid.set(item.uid, {
                    bodyMesh: mesh,
                    edgeLines,
                    frontPlate: frontPlateRef,
                    backPlate: backPlateRef,
                });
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

            // Mount custom top-left Logo on left solid panel (Front & Rear independent)
            const endLogo = currentConfig && currentConfig.ends && currentConfig.ends[endKey]
                ? currentConfig.ends[endKey].logo
                : null;
            if (endLogo && endLogo.enabled && (endLogo.mode === 'text' ? Boolean(endLogo.text) : Boolean(endLogo.imageUrl))) {
                const leftSurf = surf.left;
                const logoWMm = Math.min(Math.max(120, Number(endLogo.widthMm) || 860), Math.max(120, leftSurf.widthMm - 60));
                const logoHMm = Math.min(Math.max(60, Number(endLogo.heightMm) || 220), Math.max(60, leftSurf.heightMm * 0.35));
                const logoW = logoWMm * MM_TO_M;
                const logoH = logoHMm * MM_TO_M;
                const logoY = (leftSurf.centerMm.y + leftSurf.heightMm / 2 - logoHMm / 2 - 48) * MM_TO_M;
                const logoZ = leftSurf.centerMm.z * MM_TO_M;
                const logoX = doorPlaneX + normalX * (frameThicknessM / 2 + 0.008);

                const logoKey = `endLogo:${endKey}:${endLogo.mode}:${endLogo.color || ''}:${endLogo.text || ''}:${(endLogo.imageUrl || '').slice(0, 80)}:${(endLogo.imageUrl || '').length}`;
                const { texture: logoTex, releasePrevious: releasePrevLogo } = acquireSlotDynamicTexture(`logo:${endKey}`, logoKey, () => {
                    if (typeof document === 'undefined') return null;
                    const canvas = document.createElement('canvas');
                    canvas.width = 512;
                    canvas.height = 160;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) return null;
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                    const tex = new THREE.CanvasTexture(canvas);
                    tex.minFilter = THREE.LinearFilter;
                    tex.magFilter = THREE.LinearFilter;

                    if (endLogo.mode === 'text') {
                        ctx.fillStyle = endLogo.color || '#e2f1ff';
                        ctx.font = '700 62px -apple-system, BlinkMacSystemFont, "Microsoft YaHei", sans-serif';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
                        ctx.shadowBlur = 12;
                        ctx.fillText(String(endLogo.text || '').slice(0, 24), canvas.width / 2, canvas.height / 2, canvas.width - 28);
                        tex.needsUpdate = true;
                    } else if (endLogo.imageUrl && typeof window !== 'undefined' && window.Image) {
                        const img = new window.Image();
                        img.crossOrigin = 'anonymous';
                        img.onload = () => {
                            if (disposed) return;
                            ctx.clearRect(0, 0, canvas.width, canvas.height);
                            const pad = 10;
                            const availW = canvas.width - pad * 2;
                            const availH = canvas.height - pad * 2;
                            const ratio = Math.min(availW / Math.max(1, img.width), availH / Math.max(1, img.height));
                            const dw = img.width * ratio;
                            const dh = img.height * ratio;
                            ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
                            tex.needsUpdate = true;
                            needsRender = true;
                            requestLoop();
                        };
                        img.src = endLogo.imageUrl;
                    }
                    return tex;
                });

                if (logoTex) {
                    const logoGeo = new THREE.PlaneGeometry(logoW, logoH);
                    const logoMat = new THREE.MeshBasicMaterial({
                        map: logoTex,
                        transparent: true,
                        alphaTest: 0.02,
                        side: THREE.DoubleSide,
                    });
                    const logoMesh = new THREE.Mesh(logoGeo, logoMat);
                    logoMesh.rotation.y = normalX > 0 ? (Math.PI / 2) : (-Math.PI / 2);
                    logoMesh.position.set(logoX, logoY, logoZ);
                    modelRoot.add(logoMesh);
                    endVisualBuckets[endKey].push({
                        mesh: logoMesh,
                        material: logoMat,
                        baseOpacity: 1,
                        isLine: false,
                    });
                }
                releasePrevLogo();
            }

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
                const { texture: tex, releasePrevious: releasePrevScreen } = acquireSlotDynamicTexture(
                    `screen:${endKey}.${slotKey}`,
                    texCacheKey,
                    () => (
                        slotKey === 'header'
                            ? createHeaderStripTexture(THREE, sc.text)
                            : createSideScreenTexture(THREE, sc.kind, currentConfig.name)
                    )
                );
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
                    screenMeshesBySlot.set(`${endKey}.${slotKey}`, {
                        mesh: faceMesh,
                        kind: sc.kind,
                        text: sc.text,
                        isHeader: slotKey === 'header',
                    });
                }
                releasePrevScreen();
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
        modelRoot.add(telemetryOverlayGroup);
        modelRoot.add(lightStripGroup);
        modelRoot.add(thermalGroup);
        modelRoot.add(openRackGroup);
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

        openRackUid = null;
        syncOpenRackSelection({ animate: false, adjustCamera: false });
        updateCameras();
        applyTelemetryOverlays();
        syncLightStripVisuals();
        syncThermalVisuals();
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

        const now = getNowMs();
        let hasActiveTweens = false;

        if (doorAnim) {
            const raw = clampNumber((now - doorAnim.startMs) / Math.max(1, doorAnim.durationMs), 0, 1);
            doorOpenProgress = doorAnim.from + (doorAnim.to - doorAnim.from) * raw;
            applyDoorProgressToOpenRack();
            needsRender = true;
            if (raw >= 1) {
                const targetVal = doorAnim.to;
                doorAnim = null;
                if (targetVal <= 0.001) {
                    clearOpenRackVisuals();
                    applyInsideCutawayAndSelection();
                }
            } else {
                hasActiveTweens = true;
            }
        }

        if (pullAnim) {
            const raw = clampNumber((now - pullAnim.startMs) / Math.max(1, pullAnim.durationMs), 0, 1);
            pullAnim.entries.forEach((pe) => {
                const cur = pe.from + (pe.to - pe.from) * raw;
                if (cur <= 0.001 && pe.to === 0) {
                    assetPullProgressById.delete(pe.assetId);
                } else {
                    assetPullProgressById.set(pe.assetId, cur);
                }
            });
            applyAssetPullToOpenRack();
            needsRender = true;
            if (raw >= 1) {
                pullAnim = null;
            } else {
                hasActiveTweens = true;
            }
        }

        if (camTween) {
            const raw = clampNumber((now - camTween.startMs) / Math.max(1, camTween.durationMs), 0, 1);
            const eased = easeOutCubic(raw);
            azimuthDeg = normalizeAzimuthDeg(camTween.fromAz + camTween.deltaAz * eased);
            elevationDeg = clampNumber(
                camTween.fromEl + (camTween.toEl - camTween.fromEl) * eased,
                ELEVATION_MIN_DEG,
                ELEVATION_MAX_DEG
            );
            zoom = clampNumber(
                camTween.fromZoom + (camTween.toZoom - camTween.fromZoom) * eased,
                ZOOM_MIN,
                ZOOM_MAX
            );
            focusOffsetM = {
                x: camTween.fromOffset.x + (camTween.toOffset.x - camTween.fromOffset.x) * eased,
                y: camTween.fromOffset.y + (camTween.toOffset.y - camTween.fromOffset.y) * eased,
                z: camTween.fromOffset.z + (camTween.toOffset.z - camTween.fromOffset.z) * eased,
            };
            updateCameras();
            applyAssetPullToOpenRack();
            needsRender = true;
            if (raw >= 1) {
                camTween = null;
                emitState();
            } else {
                hasActiveTweens = true;
            }
        }

        if (!editorMode && alarmBeaconEntries.length > 0) {
            applyAlarmBeaconPulses(now);
            needsRender = true;
            hasActiveTweens = true;
        }

        if (thermalVisualState.active && thermalAirflowParticles.length > 0) {
            applyThermalAirflowStep(now);
            needsRender = true;
            hasActiveTweens = true;
        }

        const pulsingLightStrip = Boolean(
            lightStripVisualState.active
            && lightStripVisualState.pulseHz > 0
            && lightStripEntries.length > 0
        );
        if (pulsingLightStrip) {
            const nowSec = now / 1000;
            const rawSin = 0.5 + 0.5 * Math.sin(nowSec * lightStripVisualState.pulseHz * Math.PI * 2);
            const shaped = lightStripVisualState.level >= 4 ? Math.pow(rawSin, 0.72) : rawSin;
            applyLightStripWave(shaped);
            needsRender = true;
            hasActiveTweens = true;
        }

        const rotating = !camTween && computeAutoRotatingNow();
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
            scene.updateMatrixWorld(true);
            renderer.render(scene, activeCamera);
            publishSelectedAnchor();
        }

        if (rotating || hasActiveTweens || needsRender) {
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
            lastStructureSig = computeStructureGeometrySig(currentConfig);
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

            const nextStructureSig = computeStructureGeometrySig(nextConfig);
            const nextAppearanceSig = JSON.stringify(nextConfig.appearance || {});

            if (THREE && scene) {
                if (!modelRoot || nextStructureSig !== lastStructureSig) {
                    lastStructureSig = nextStructureSig;
                    lastAppearanceSig = nextAppearanceSig;
                    buildSceneFromConfig();
                } else if (nextAppearanceSig !== lastAppearanceSig) {
                    lastAppearanceSig = nextAppearanceSig;
                    applyBackgroundMode();
                    syncLightStripVisuals();
                    syncThermalVisuals();
                    updateCameras();
                    applyInsideCutawayAndSelection();
                    scene.updateMatrixWorld(true);
                    publishSelectedAnchor();
                    needsRender = true;
                    requestLoop();
                } else {
                    syncLightStripVisuals();
                    syncThermalVisuals();
                    updateCameras();
                    scene.updateMatrixWorld(true);
                    publishSelectedAnchor();
                    needsRender = true;
                    requestLoop();
                }
                emitState();
            }
        },

        setThermalOverlay(override) {
            if (disposed) return;
            thermalOverlayOverride = override && typeof override === 'object'
                ? {
                    enabled: typeof override.enabled === 'boolean' ? override.enabled : undefined,
                    showHeatmap: typeof override.showHeatmap === 'boolean' ? override.showHeatmap : undefined,
                    showAirflow: typeof override.showAirflow === 'boolean' ? override.showAirflow : undefined,
                }
                : null;
            if (THREE && scene && modelRoot) {
                syncThermalVisuals();
                scene.updateMatrixWorld(true);
                needsRender = true;
                requestLoop();
            }
        },

        setTelemetry(nextSnapshot) {
            if (disposed) return;
            const safeSnap = nextSnapshot && typeof nextSnapshot === 'object' ? nextSnapshot : null;
            const rackAssetsSig = safeSnap && safeSnap.byUid
                ? Object.keys(safeSnap.byUid)
                    .filter((k) => safeSnap.byUid[k] && safeSnap.byUid[k].kind === 'asset')
                    .sort()
                    .map((k) => [
                        k,
                        safeSnap.byUid[k].totalU || 0,
                        (safeSnap.byUid[k].assets || []).map((a) => `${a.id}:${a.uRange}:${a.name}:${a.model || ''}`),
                    ])
                : [];
            const nextOverlaySig = safeSnap
                ? JSON.stringify({
                    alarmUids: safeSnap.alarmUids || [],
                    alarmByUid: safeSnap.alarmByUid || null,
                    rackColorByUid: safeSnap.rackColorByUid || {},
                })
                : '';
            const nextLightStripSig = safeSnap ? JSON.stringify(safeSnap.lightStrip || null) : '';
            const nextThermalSig = safeSnap ? JSON.stringify(safeSnap.thermal || null) : '';
            const nextScreensSig = safeSnap ? JSON.stringify(safeSnap.screens || null) : '';
            const nextOpenRackAssetsSig = JSON.stringify(rackAssetsSig);
            const nextSig = safeSnap
                ? `${nextOverlaySig}|${nextLightStripSig}|${nextThermalSig}|${nextScreensSig}|${nextOpenRackAssetsSig}`
                : '';
            if (nextSig === lastTelemetrySig) return;
            const overlayChanged = nextOverlaySig !== lastOverlaySig;
            const lightStripChanged = nextLightStripSig !== lastLightStripSig;
            const thermalChanged = nextThermalSig !== lastThermalSig;
            const screensChanged = nextScreensSig !== lastScreensSig;
            const openRackAssetsChanged = nextOpenRackAssetsSig !== lastOpenRackAssetsSig;
            lastTelemetrySig = nextSig;
            lastOverlaySig = nextOverlaySig;
            lastLightStripSig = nextLightStripSig;
            lastThermalSig = nextThermalSig;
            lastScreensSig = nextScreensSig;
            lastOpenRackAssetsSig = nextOpenRackAssetsSig;
            currentTelemetry = safeSnap;
            if (THREE && scene && modelRoot) {
                if (overlayChanged) {
                    applyTelemetryOverlays();
                } else if (screensChanged) {
                    applyLiveScreenTextures();
                }
                if (lightStripChanged) {
                    syncLightStripVisuals();
                }
                if (thermalChanged) {
                    syncThermalVisuals();
                }
                if (openRackUid && openRackAssetsChanged) {
                    rebuildOpenRackGeometry(openRackUid);
                }
                if (overlayChanged || openRackAssetsChanged) {
                    applyInsideCutawayAndSelection();
                }
                scene.updateMatrixWorld(true);
                if (overlayChanged || openRackAssetsChanged) {
                    publishSelectedAnchor();
                }
                needsRender = true;
                requestLoop();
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
            camTween = null;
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
            camTween = null;
            azimuthDeg = normalizeAzimuthDeg(azimuthDeg - dx * 0.42);
            elevationDeg = clampNumber(elevationDeg + dy * 0.32, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG);
            updateCameras();
            applyAssetPullToOpenRack();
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
            camTween = null;
            zoom = clampNumber(zoom * factor, ZOOM_MIN, ZOOM_MAX);
            updateCameras();
            applyAssetPullToOpenRack();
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

        setCockpitPanelsVisible(modeOrVisible) {
            if (disposed) return;
            if (modeOrVisible === 'sidePanels' || modeOrVisible === 'topOnly' || modeOrVisible === 'none') {
                cockpitLayoutMode = modeOrVisible;
            } else {
                cockpitLayoutMode = modeOrVisible ? 'sidePanels' : 'none';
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
            syncOpenRackSelection({ animate: true, adjustCamera: true });
            updateCameras();
            applyInsideCutawayAndSelection();
            scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            needsRender = true;
            requestLoop();
            emitState();
        },

        setSelectedAssetId(assetId) {
            if (disposed) return;
            const nextId = assetId !== undefined && assetId !== null && String(assetId).trim() !== ''
                ? String(assetId).trim()
                : null;
            if (selectedAssetId === nextId) return;

            const entries = [];
            const affectedIds = new Set(Array.from(assetPullProgressById.keys()));
            if (selectedAssetId) affectedIds.add(selectedAssetId);
            if (nextId) affectedIds.add(nextId);

            affectedIds.forEach((idStr) => {
                const fromVal = assetPullProgressById.get(idStr) || 0;
                const toVal = idStr === nextId ? 1 : 0;
                if (Math.abs(fromVal - toVal) > 0.001) {
                    entries.push({ assetId: idStr, from: fromVal, to: toVal });
                }
            });

            selectedAssetId = nextId;
            if (THREE && scene && modelRoot && openRackUid) {
                rebuildOpenRackGeometry(openRackUid);
                if (entries.length > 0) {
                    pullAnim = {
                        startMs: getNowMs(),
                        durationMs: 260,
                        entries,
                    };
                } else {
                    pullAnim = null;
                }
                scene.updateMatrixWorld(true);
                publishSelectedAnchor();
                needsRender = true;
                requestLoop();
            }
        },

        setViewMode(nextMode) {
            if (disposed) return;
            let targetMode = ['orbit', 'top', 'inside'].includes(nextMode) ? nextMode : 'orbit';
            if (targetMode === 'inside' && currentLayout && currentLayout.rowMode === 'single') {
                targetMode = 'orbit';
            }
            if (targetMode === viewMode) return;

            camTween = null;
            if (targetMode !== 'orbit') {
                savedPreRackCamera = null;
                focusOffsetM = { x: 0, y: 0, z: 0 };
            }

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
            applyAssetPullToOpenRack();
            applyInsideCutawayAndSelection();
            if (scene) scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            needsRender = true;
            requestLoop();
            emitState();
        },

        exitInsideView() {
            if (disposed || viewMode !== 'inside') return;
            camTween = null;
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
            applyAssetPullToOpenRack();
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
            camTween = null;

            if (enterInside && currentLayout.rowMode === 'double') {
                savedPreRackCamera = null;
                focusOffsetM = { x: 0, y: 0, z: 0 };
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
            syncOpenRackSelection({ animate: true, adjustCamera: !enterInside });
            updateCameras();
            applyAssetPullToOpenRack();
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
            const allTargets = openRackRaycastObjects.length > 0
                ? raycastObjects.concat(openRackRaycastObjects)
                : raycastObjects;
            const candidates = allTargets.filter((m) => {
                if (!isHierarchyVisible(m)) return false;
                const ud = m.userData;
                if (!ud) return true;
                if (occludingRow && ud.rowKey === occludingRow) return false;
                if (occludingEnds.length > 0 && ud.endKey && occludingEnds.includes(ud.endKey)) return false;
                return true;
            });

            const hits = raycaster.intersectObjects(candidates, false);
            const firstObj = hits.length > 0 ? hits[0].object : null;
            const firstUd = (firstObj && firstObj.userData) || null;

            if (firstUd && firstUd.kind === 'device' && firstUd.subKind === 'rackAsset') {
                const hitUid = firstUd.uid;
                const hitAssetId = String(firstUd.assetId);
                if (selectedUid !== hitUid) {
                    this.setSelectedUid(hitUid);
                    if (typeof onSelect === 'function') {
                        onSelect(hitUid);
                    }
                }
                this.setSelectedAssetId(hitAssetId);
                if (typeof onSelectAsset === 'function') {
                    onSelectAsset({ uid: hitUid, assetId: hitAssetId });
                }
                return hitUid;
            }

            const hitUid = firstUd && firstUd.kind === 'device'
                ? firstUd.uid
                : null;
            const hadSelectedAsset = selectedAssetId !== null;
            if (selectedUid === hitUid && hadSelectedAsset) {
                this.setSelectedAssetId(null);
                if (typeof onSelectAsset === 'function') {
                    onSelectAsset({ uid: hitUid, assetId: null });
                }
                return hitUid;
            }

            this.setSelectedUid(hitUid);
            if (hadSelectedAsset && typeof onSelectAsset === 'function') {
                onSelectAsset({ uid: hitUid, assetId: null });
            }
            if (typeof onSelect === 'function') {
                onSelect(hitUid);
            }
            return hitUid;
        },

        flushAnimations() {
            if (disposed) return;
            if (doorAnim) {
                doorOpenProgress = doorAnim.to;
                const finishedTo = doorAnim.to;
                doorAnim = null;
                if (finishedTo <= 0.001) {
                    clearOpenRackVisuals();
                } else {
                    applyDoorProgressToOpenRack();
                }
            }
            if (pullAnim) {
                pullAnim.entries.forEach((pe) => {
                    if (pe.to <= 0.001) {
                        assetPullProgressById.delete(pe.assetId);
                    } else {
                        assetPullProgressById.set(pe.assetId, pe.to);
                    }
                });
                pullAnim = null;
                applyAssetPullToOpenRack();
            }
            if (camTween) {
                azimuthDeg = normalizeAzimuthDeg(camTween.fromAz + camTween.deltaAz);
                elevationDeg = clampNumber(camTween.toEl, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG);
                zoom = clampNumber(camTween.toZoom, ZOOM_MIN, ZOOM_MAX);
                focusOffsetM = { ...camTween.toOffset };
                camTween = null;
                updateCameras();
                applyAssetPullToOpenRack();
            }
            if (THREE && scene && activeCamera) {
                applyInsideCutawayAndSelection();
                scene.updateMatrixWorld(true);
                if (renderer) {
                    renderer.render(scene, activeCamera);
                }
                publishSelectedAnchor();
                emitState();
            }
        },

        stepPulseAtMs(timestampMs = 0) {
            if (disposed || !THREE || !scene) return;
            const ts = Number.isFinite(timestampMs) ? timestampMs : 0;
            if (alarmBeaconEntries.length > 0) {
                applyAlarmBeaconPulses(ts);
            }
            if (thermalVisualState.active && thermalAirflowParticles.length > 0) {
                applyThermalAirflowStep(ts);
            }
            if (
                lightStripVisualState.active
                && lightStripVisualState.pulseHz > 0
                && lightStripEntries.length > 0
            ) {
                const nowSec = ts / 1000;
                const rawSin = 0.5 + 0.5 * Math.sin(nowSec * lightStripVisualState.pulseHz * Math.PI * 2);
                const shaped = lightStripVisualState.level >= 4 ? Math.pow(rawSin, 0.72) : rawSin;
                applyLightStripWave(shaped);
            }
            scene.updateMatrixWorld(true);
            if (renderer && activeCamera) {
                renderer.render(scene, activeCamera);
            }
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
            const screenTexts = {};
            screenMeshesBySlot.forEach((info, slotId) => {
                const mapTex = info && info.mesh && info.mesh.material && info.mesh.material.map;
                screenTexts[slotId] = mapTex ? mapTex.__mm3dText : null;
            });
            const selAssetEntry = selectedAssetId
                ? openRackAssetEntries.find((e) => e.assetId === String(selectedAssetId))
                : null;
            const pulledAssetOffsetZ = selAssetEntry
                ? Math.round((selAssetEntry.group.position.z - selAssetEntry.baseZ) * 1000) / 1000
                : 0;
            const alarmBeaconByUid = {};
            alarmBeaconEntries.forEach((entry) => {
                alarmBeaconByUid[entry.uid] = {
                    level: entry.level,
                    colorHex: entry.colorHex,
                    pulseHz: entry.pulseHz,
                    wave: entry.lastWave,
                    ringScales: entry.lastRingScales,
                    ringOpacities: entry.lastRingOpacities,
                };
            });
            return {
                ready: Boolean(renderer && scene),
                viewMode,
                selectedUid,
                selectedAssetId,
                openRackUid,
                doorOpenProgress: Math.round(doorOpenProgress * 1000) / 1000,
                openRackAssetCount: openRackAssetEntries.length,
                pulledAssetOffsetZ,
                viewportW,
                viewportH,
                structureBuildCount,
                textureCreateCount,
                cachedTextureCount: dynamicTextureCache.size,
                selectionChildCount: selectionGroup ? selectionGroup.children.length : 0,
                telemetryChildCount: telemetryOverlayGroup ? telemetryOverlayGroup.children.length : 0,
                alarmOverlayCount,
                alarmBeaconCount: alarmBeaconEntries.length,
                alarmBeaconByUid,
                rackIndicatorCount,
                lightStripActive: lightStripVisualState.active,
                lightStripIsAlarm: lightStripVisualState.isAlarm,
                lightStripAlarmLevel: lightStripVisualState.level,
                lightStripColorHex: lightStripVisualState.colorHex,
                lightStripPulseHz: lightStripVisualState.pulseHz,
                lightStripMeshCount: lightStripGroup ? lightStripGroup.children.length : 0,
                thermalActive: thermalVisualState.active,
                thermalShowHeatmap: thermalVisualState.showHeatmap,
                thermalShowAirflow: thermalVisualState.showAirflow,
                thermalMeshCount: thermalGroup ? thermalGroup.children.length : 0,
                thermalParticleCount: thermalAirflowParticles.length,
                thermalFirstParticleT: thermalAirflowParticles.length > 0 ? thermalAirflowParticles[0].lastT : 0,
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
                screenTexts,
            };
        },

        reset() {
            if (disposed) return;
            savedPreInsideState = null;
            savedPreRackCamera = null;
            camTween = null;
            focusOffsetM = { x: 0, y: 0, z: 0 };
            selectedAssetId = null;
            assetPullProgressById.clear();
            pullAnim = null;
            clearOpenRackVisuals();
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
            if (typeof onSelectAsset === 'function') {
                onSelectAsset({ uid: null, assetId: null });
            }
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
            camTween = null;
            doorAnim = null;
            pullAnim = null;
            assetPullProgressById.clear();
            deviceClosedVisualsByUid.clear();
            openRackRaycastObjects = [];
            openRackAssetEntries = [];
            openRackDoorPivots = null;
            alarmBeaconEntries = [];
            lightStripEntries = [];
            lightStripGeometrySig = '';
            clearThermalGroup();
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
            slotTextureKeys.clear();
            screenMeshesBySlot.clear();
            if (renderer) {
                if (typeof renderer.forceContextLoss === 'function') {
                    try {
                        renderer.forceContextLoss();
                    } catch (ctxErr) {
                        // Ignore context loss errors during teardown
                    }
                }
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
