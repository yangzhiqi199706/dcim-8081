export const arePreviewElementPropsEqual = (previous, next) => (
    previous.shapeProps === next.shapeProps
    && previous.traceMarker === next.traceMarker
    && previous.selectPower === next.selectPower
    && previous.id === next.id
    && previous.layerIndex === next.layerIndex
    && previous.aboveHtmlOverlay === next.aboveHtmlOverlay
    && previous.wheight === next.wheight
    && previous.wwidth === next.wwidth
    && previous.wscale === next.wscale
    && (previous.wscaley || previous.wscale) === (next.wscaley || next.wscale)
    && previous.isSwiper === next.isSwiper
    && previous.useSlaveId === next.useSlaveId
    && previous.onSwitchPage === next.onSwitchPage
    && previous.onOpenPageModal === next.onOpenPageModal
    && previous.onOpenCarousel === next.onOpenCarousel
    && previous.onNavigateBack === next.onNavigateBack
);

export const getAlarmListRows = (data) => (
    Array.isArray(data) ? data.filter(Boolean) : []
);
