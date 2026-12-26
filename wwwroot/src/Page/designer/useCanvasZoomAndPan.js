import { useCallback, useEffect } from 'react';
import { flushSync } from 'react-dom';
import {
    ZOOM_MAX_PERCENT,
    ZOOM_MIN_PERCENT,
    ZOOM_WHEEL_STEP_PERCENT,
} from './designerGeometryAndSnap';

export function useCanvasZoomAndPan({
    isPreview,
    savePageId,
    containerRef,
    stageDimensionsRef,
    canvasScaleRef,
    setStageDimensions,
    setcanvasScale,
}) {
    const applyZoom = useCallback((nextPercent, anchorClient) => {
        const scroller = containerRef.current ? containerRef.current.querySelector('.canvasStage') : null;
        const canvasEl = scroller ? scroller.querySelector('canvas') : null;
        const clamped = Math.max(ZOOM_MIN_PERCENT, Math.min(ZOOM_MAX_PERCENT, nextPercent));
        const oldScale = (stageDimensionsRef.current && stageDimensionsRef.current.scalex) || 1;
        const newScale = clamped / 100;
        if (Math.abs(newScale - oldScale) < 1e-4) return;

        let contentX = 0;
        let contentY = 0;
        let anchorViewportX = 0;
        let anchorViewportY = 0;
        let canMeasure = false;
        if (scroller && canvasEl) {
            const scrollerRect = scroller.getBoundingClientRect();
            const canvasRect = canvasEl.getBoundingClientRect();
            anchorViewportX = anchorClient ? anchorClient.x : (scrollerRect.left + scrollerRect.clientWidth / 2);
            anchorViewportY = anchorClient ? anchorClient.y : (scrollerRect.top + scrollerRect.clientHeight / 2);
            contentX = (anchorViewportX - canvasRect.left) / oldScale;
            contentY = (anchorViewportY - canvasRect.top) / oldScale;
            canMeasure = true;
        }

        flushSync(() => {
            setStageDimensions({
                scalex: newScale,
                scaley: newScale,
            });
            setcanvasScale(clamped);
        });

        if (scroller && canvasEl && canMeasure) {
            const newCanvasRect = canvasEl.getBoundingClientRect();
            const dx = (newCanvasRect.left + contentX * newScale) - anchorViewportX;
            const dy = (newCanvasRect.top + contentY * newScale) - anchorViewportY;
            const targetScrollLeft = scroller.scrollLeft + dx;
            const targetScrollTop = scroller.scrollTop + dy;
            const maxScrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
            const maxScrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
            scroller.scrollLeft = Math.max(0, Math.min(maxScrollLeft, targetScrollLeft));
            scroller.scrollTop = Math.max(0, Math.min(maxScrollTop, targetScrollTop));
        }
    }, [containerRef, setStageDimensions, setcanvasScale, stageDimensionsRef]);

    const handleCanvasChange = useCallback((val) => {
        const next = Math.max(ZOOM_MIN_PERCENT, Math.min(ZOOM_MAX_PERCENT, Number(val) || 100));
        applyZoom(next, null);
    }, [applyZoom]);

    const handleResetView = useCallback(() => {
        const scroller = containerRef.current ? containerRef.current.querySelector('.canvasStage') : null;
        flushSync(() => {
            setStageDimensions({ scalex: 1, scaley: 1 });
            setcanvasScale(100);
        });
        if (scroller) {
            scroller.scrollLeft = 0;
            scroller.scrollTop = 0;
        }
    }, [containerRef, setStageDimensions, setcanvasScale]);

    useEffect(() => {
        if (isPreview) return undefined;
        const container = containerRef.current;
        if (!container) return undefined;
        const onWheel = (e) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            const scroller = container.querySelector('.canvasStage');
            if (!scroller || !scroller.contains(e.target)) return;
            e.preventDefault();
            const delta = e.deltaY || e.wheelDelta || 0;
            if (!delta) return;
            const direction = delta > 0 ? -1 : 1;
            const cur = canvasScaleRef.current || 100;
            const next = cur + direction * ZOOM_WHEEL_STEP_PERCENT;
            applyZoom(next, { x: e.clientX, y: e.clientY });
        };
        container.addEventListener('wheel', onWheel, { passive: false });
        return () => container.removeEventListener('wheel', onWheel);
    }, [applyZoom, canvasScaleRef, containerRef, isPreview]);

    useEffect(() => {
        if (isPreview) return undefined;
        const container = containerRef.current;
        if (!container) return undefined;
        const scroller = container.querySelector('.canvasStage');
        if (!scroller) return undefined;

        let panning = false;
        let lastClientX = 0;
        let lastClientY = 0;
        let prevCursor = '';

        const onMouseMove = (e) => {
            if (!panning) return;
            const dx = e.clientX - lastClientX;
            const dy = e.clientY - lastClientY;
            lastClientX = e.clientX;
            lastClientY = e.clientY;
            scroller.scrollLeft -= dx;
            scroller.scrollTop -= dy;
            e.preventDefault();
        };

        const stopPan = () => {
            if (!panning) return;
            panning = false;
            scroller.style.cursor = prevCursor || '';
            window.removeEventListener('mousemove', onMouseMove, true);
            window.removeEventListener('mouseup', onMouseUp, true);
        };

        function onMouseUp(e) {
            if (e.button === 1) {
                e.preventDefault();
                stopPan();
            }
        }

        const onMouseDown = (e) => {
            if (e.button !== 1) return;
            if (!scroller.contains(e.target)) return;
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
            panning = true;
            lastClientX = e.clientX;
            lastClientY = e.clientY;
            prevCursor = scroller.style.cursor;
            scroller.style.cursor = 'grabbing';
            window.addEventListener('mousemove', onMouseMove, true);
            window.addEventListener('mouseup', onMouseUp, true);
        };

        const onAuxClick = (e) => {
            if (e.button === 1 && scroller.contains(e.target)) e.preventDefault();
        };

        scroller.addEventListener('mousedown', onMouseDown, true);
        scroller.addEventListener('auxclick', onAuxClick);
        return () => {
            scroller.removeEventListener('mousedown', onMouseDown, true);
            scroller.removeEventListener('auxclick', onAuxClick);
            stopPan();
        };
    }, [containerRef, isPreview, savePageId]);

    return {
        applyZoom,
        handleCanvasChange,
        handleResetView,
    };
}
