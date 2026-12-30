// These views own their pointer interactions (drag, drill-down, paging or
// control). Keep the configured action separate from those interactions.
const interactive = new Set([
    'thermalMap', 'pageCarousel', 'alarmList', 'cabinetAssets', 'assetCapacityChart',
    'assetKpiStrip', 'blenderRoom', 'microModule3D', 'setpointRegulator', 'paraHtml',
    'doorAttendance', 'doorStatsChart', 'doorRemoteControl', 'doorStatusCard',
    'faultTimeline', 'energyRanking', 'cellArray', 'tabPanel', 'signalGrid',
]);

export function actionSurface(child, events, powerTrace) {
    if (!child || !Array.isArray(events) || !events.length) return 'stage';
    const type = child.className;
    const attrs = child.attrs || {};
    if (interactive.has(type) || powerTrace ||
        (type === 'Image' && attrs.name === 'pageIn' && attrs.URL)) return 'button';
    if (type === 'Echart' || type === 'pueHtml' || type === 'dataMatrix' ||
        (type === 'wetHtml' && !attrs.hoverOnly)) {
        return events.some(e => e && e.command) ? 'button' : 'html';
    }
    return 'stage';
}

// Html assigns divProps directly to the container DOM node. Clear its native
// handler when the event is removed, even if React reuses the node.
export function overlayProps(zIndex, activate) {
    return {
        style: { zIndex, cursor: activate ? 'pointer' : '' },
        onclick: activate ? event => {
            if (event.defaultPrevented || event.button !== 0) return;
            if (event.target.closest('button,a,input,select,textarea,[role="button"],[role="dialog"]')) return;
            activate(event);
        } : null,
    };
}
