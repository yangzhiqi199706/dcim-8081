import { t } from '../../../i18n';
import { clampNumber } from '../controls';

export const MM_TO_M = 0.001;
export const DEG_TO_RAD = Math.PI / 180;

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

export const createURailScaleTexture = (THREE, totalU = 42) => {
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

export const createRackAssetFaceplateTexture = (THREE, asset, isSelected = false) => {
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

export const acquireSharedTextures = (THREE) => {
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

export const releaseSharedTextures = () => {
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

export const createNameplateTexture = (THREE, code, type) => {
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

export const createHeaderStripTexture = (THREE, text, liveScreen = null) => {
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

export const createSideScreenTexture = (THREE, kind, moduleName, liveScreen = null) => {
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

export const createContactShadowTexture = (THREE) => {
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

export const disposeObjectTree = (root, ownedTextures) => {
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

export const computeStructureGeometrySig = (cfg) => {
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

