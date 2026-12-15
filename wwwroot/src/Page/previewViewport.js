export const normalizeStageSize = (value, fallback) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return fallback;
    }
    return Math.round(parsed);
};

export const computePreviewStageDimensions = (stageWidth, stageHeight, viewportWidth, viewportHeight) => {
    const normalizedWidth = normalizeStageSize(stageWidth, 1920);
    const normalizedHeight = normalizeStageSize(stageHeight, 1080);
    const sceneWidth = Number(viewportWidth) > 0 ? Number(viewportWidth) : normalizedWidth;
    const sceneHeight = Number(viewportHeight) > 0 ? Number(viewportHeight) : 0;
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
