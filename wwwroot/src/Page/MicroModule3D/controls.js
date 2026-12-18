export const DRAG_THRESHOLD_PX = 5;
export const ELEVATION_MIN_DEG = 5;
export const ELEVATION_MAX_DEG = 85;
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3.0;

export const clampNumber = (value, min, max) => {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
};

export const normalizeAzimuthDeg = (deg) => {
    if (!Number.isFinite(deg)) return 40;
    let wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
    if (wrapped === -180 && deg > 0) wrapped = 180;
    return wrapped;
};

/**
 * Pure predicate implementing Section 08 necessary & sufficient conditions for auto-rotation:
 * user preference enabled, page/frame active, viewport valid, standard 'orbit' viewMode,
 * not pressing/dragging/pinching/wheeling, no detail card open, and idle delay elapsed.
 */
export const shouldAutoRotateRun = ({
    userAutoRotateEnabled,
    frameActive,
    viewportValid,
    viewMode,
    isPointerInteracting,
    hasOpenDetailCard,
    idleReady,
}) => Boolean(
    userAutoRotateEnabled
    && frameActive
    && viewportValid
    && viewMode === 'orbit'
    && !isPointerInteracting
    && !hasOpenDetailCard
    && idleReady
);

/**
 * Resolves exact normalized [0..1] local coordinates inside a possibly scaled/rotated/skewed
 * container using 3 corner anchor rects (P00=top-left, P10=top-right, P01=bottom-left).
 */
export const resolveLocalNormalizedPoint = (clientX, clientY, cornerRects, fallbackRect) => {
    if (cornerRects && cornerRects.p00 && cornerRects.p10 && cornerRects.p01) {
        const x0 = cornerRects.p00.left;
        const y0 = cornerRects.p00.top;
        const ax = cornerRects.p10.left - x0;
        const ay = cornerRects.p10.top - y0;
        const bx = cornerRects.p01.left - x0;
        const by = cornerRects.p01.top - y0;
        const det = ax * by - ay * bx;
        if (Math.abs(det) > 1e-4) {
            const dx = clientX - x0;
            const dy = clientY - y0;
            const u = (dx * by - dy * bx) / det;
            const v = (ax * dy - ay * dx) / det;
            return { u, v, inside: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
        }
    }
    if (fallbackRect && fallbackRect.width > 0 && fallbackRect.height > 0) {
        const u = (clientX - fallbackRect.left) / fallbackRect.width;
        const v = (clientY - fallbackRect.top) / fallbackRect.height;
        return { u, v, inside: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
    }
    return { u: 0.5, v: 0.5, inside: false };
};

/**
 * Per-instance pointer/touch/wheel gesture controller.
 * - Distinguishes click vs drag (> 5 CSS px)
 * - Supports single-finger orbit and two-finger pinch zoom without emitting synthetic click
 * - Cleans up cleanly on pointercancel / blur / destroy
 */
export const createViewportGestureController = ({
    onInteractionStart,
    onOrbitDelta,
    onZoomFactor,
    onTapPoint,
    onInteractionEnd,
}) => {
    const pointers = new Map();
    let primaryId = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let dragged = false;
    let multiTouchSession = false;
    let lastPinchDist = 0;

    const getPinchDistance = () => {
        const pts = Array.from(pointers.values());
        if (pts.length < 2) return 0;
        return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    };

    const cancelAll = () => {
        const wasActive = pointers.size > 0;
        pointers.clear();
        primaryId = null;
        dragged = false;
        multiTouchSession = false;
        lastPinchDist = 0;
        if (wasActive && typeof onInteractionEnd === 'function') {
            onInteractionEnd({ canceled: true });
        }
    };

    const handlePointerDown = (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) {
            return;
        }
        const wasEmpty = pointers.size === 0;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

        if (wasEmpty) {
            primaryId = event.pointerId;
            startX = event.clientX;
            startY = event.clientY;
            lastX = event.clientX;
            lastY = event.clientY;
            dragged = false;
            multiTouchSession = false;
            if (typeof onInteractionStart === 'function') {
                onInteractionStart();
            }
        } else if (pointers.size >= 2) {
            multiTouchSession = true;
            dragged = true;
            lastPinchDist = getPinchDistance();
        }
    };

    const handlePointerMove = (event) => {
        if (!pointers.has(event.pointerId)) return;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

        if (pointers.size >= 2) {
            multiTouchSession = true;
            dragged = true;
            const dist = getPinchDistance();
            if (lastPinchDist > 8 && dist > 8 && typeof onZoomFactor === 'function') {
                onZoomFactor(dist / lastPinchDist);
            }
            lastPinchDist = dist;
            return;
        }

        if (event.pointerId !== primaryId || multiTouchSession) return;

        const totalMove = Math.hypot(event.clientX - startX, event.clientY - startY);
        if (!dragged && totalMove > DRAG_THRESHOLD_PX) {
            dragged = true;
        }
        if (dragged) {
            const dx = event.clientX - lastX;
            const dy = event.clientY - lastY;
            lastX = event.clientX;
            lastY = event.clientY;
            if (typeof onOrbitDelta === 'function') {
                onOrbitDelta(dx, dy);
            }
        }
    };

    const handlePointerUp = (event) => {
        if (!pointers.has(event.pointerId)) return;
        const isPrimary = event.pointerId === primaryId;
        const upX = event.clientX;
        const upY = event.clientY;
        pointers.delete(event.pointerId);

        if (pointers.size === 0) {
            const shouldTap = isPrimary && !dragged && !multiTouchSession;
            primaryId = null;
            dragged = false;
            multiTouchSession = false;
            lastPinchDist = 0;
            if (typeof onInteractionEnd === 'function') {
                onInteractionEnd({ canceled: false });
            }
            if (shouldTap && typeof onTapPoint === 'function') {
                onTapPoint(upX, upY);
            }
        } else {
            lastPinchDist = getPinchDistance();
        }
    };

    const handleWheel = (event) => {
        if (typeof onInteractionStart === 'function') {
            onInteractionStart();
        }
        const delta = Number(event.deltaY) || 0;
        if (delta !== 0 && typeof onZoomFactor === 'function') {
            const factor = delta < 0 ? 1.09 : (1 / 1.09);
            onZoomFactor(factor);
        }
        if (typeof onInteractionEnd === 'function') {
            onInteractionEnd({ canceled: false, fromWheel: true });
        }
    };

    return {
        isInteracting: () => pointers.size > 0,
        handlePointerDown,
        handlePointerMove,
        handlePointerUp,
        handlePointerCancel: cancelAll,
        handleBlur: cancelAll,
        handleWheel,
        dispose: cancelAll,
    };
};
