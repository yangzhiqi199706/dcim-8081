export const normalizeStageSize = (value, fallback) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return fallback;
    }
    return Math.round(parsed);
};

// A DCIM shell can itself be framed. The immediate owner is the one that
// can register this tab. A rotating display has no per-tab toolbar.
export const previewContainer = win => {
    const outside = { owner:null, fit:false, embedded:false };
    if (win === win.parent) return outside;
    try {
        const parent = win.parent.DcimAppearance;
        const owner = parent || win.top.DcimAppearance;
        if (!owner || typeof owner.read !== 'function' || typeof owner.subscribe !== 'function') return outside;
        const frame = win.frameElement;
        const fit = Boolean(parent && frame && frame.matches('iframe.x-iframe'));
        const embedded = Boolean(fit && typeof parent.bindPreview === 'function' &&
            frame.matches('.page-content .layui-tab-item iframe.x-iframe'));
        return { owner, fit, embedded };
    } catch (_) {
        // The sign-in page can serve VIBuilder on a different port.
        return outside;
    }
};

export const computePreviewStageDimensions = (stageWidth, stageHeight, viewportWidth, viewportHeight, fit = false) => {
    const normalizedWidth = normalizeStageSize(stageWidth, 1920);
    const normalizedHeight = normalizeStageSize(stageHeight, 1080);
    const sceneWidth = Number(viewportWidth) > 0 ? Number(viewportWidth) : normalizedWidth;
    const sceneHeight = Number(viewportHeight) > 0 ? Number(viewportHeight) : 0;
    if (fit && Number(viewportWidth) > 0 && sceneHeight > 0) {
        const scale = Math.min(sceneWidth / normalizedWidth, sceneHeight / normalizedHeight);
        return {
            width:Math.min(sceneWidth, normalizedWidth * scale),
            height:Math.min(sceneHeight, normalizedHeight * scale),
            scalex:scale, scaley:scale,
        };
    }
    const scalex = sceneWidth / normalizedWidth;
    const proportionalHeight = normalizedHeight * scalex;
    const stretchToFillHeight = sceneHeight > proportionalHeight;
    const finalHeight = stretchToFillHeight ? sceneHeight : proportionalHeight;
    const scaley = stretchToFillHeight ? (sceneHeight / normalizedHeight) : scalex;
    return {
        width: sceneWidth,
        height: finalHeight,
        scalex,
        scaley,
    };
};
