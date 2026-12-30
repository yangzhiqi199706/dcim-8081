import { t } from '../i18n';

// The legacy sensor uses a fixed grid of floated numbers and unit labels.
// Scale the complete grid; Konva applies the independent group scale outside it.
export function sensorFaceStyle(attrs) {
    const factor = (value, base) => {
        const n = Number(value);
        return Number.isFinite(n) && n > 0 ? n / base : 1;
    };
    return {
        boxSizing: 'border-box',
        transformOrigin: 'top left',
        transform: `scale(${factor(attrs.width, 78)}, ${factor(attrs.height, 48)})`,
    };
}

export function waterBallTitle(child, bindings) {
    if (child.attrs.cat !== 'waterBall' || !Array.isArray(bindings)) return undefined;
    return bindings.map(point => {
        const alias = String((point && point.alias) || '').trim();
        if (!alias) return '';
        const name = String(point.name || '').trim();
        return name && name !== alias ? `${alias} (${name})` : alias;
    }).filter(Boolean).join('\n') || undefined;
}

export function chartNotice(child, bindings) {
    if (child.attrs.connection) return child.attrs.connection;
    if (child.className !== 'pueHtml' || (Array.isArray(bindings) && bindings.length)) return null;
    // The preset has a design sample, not a measured PUE.
    return { reason: 'unbound', label: t('connection.pueUnbound'), color: '#ffbe55' };
}

// Keep the cable and other live readings visible underneath a partial outage.
export function inlineConnectionNotice(child, attrs) {
    if (!child) return null;
    if (child.className === 'leakRope') return child.attrs && child.attrs.connection;
    return attrs && attrs.analysisNotice;
}
