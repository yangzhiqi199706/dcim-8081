import { t } from '../i18n';

export function isArming(shape) {
    if (!shape) return false;
    const module = shape.moduleJson || {};
    const events = shape.clickEvnt || module.clickEvnt;
    return !!(shape.armingControl || module.armingControl || shape.id === 'arming-control-20261204' ||
        (Array.isArray(events) && events.some(event => event && /(?:^|\/)arming-(?:control|groups)\.html(?:\?|$)/.test(event.link))));
}

export function armingUrl(id, editor = false) {
    return '/arming-control.html?' + (editor ? 'editor=1&' : '') + 'controlId=' + encodeURIComponent(id);
}

// A palette module gets its own id on drop. A Stage template would replace the whole page.
export function armingTemplate() {
    return {
        moduleName: t('arming.name'), iconBase64: '/arming-control.svg',
        moduleJson: {
            attrs: { moduleAttr: [] }, width: 208, height: 48, armingControl: true,
            children: [
                { className: 'Rect', attrs: { name: 'myShape', width: 208, height: 48, fill: '#103956', stroke: '#54cbe9', strokeWidth: 1.5, cornerRadius: 9 } },
                { className: 'Text', attrs: { name: 'myText', text: t('arming.label'), width: 208, height: 48, fontSize: 20, fontFamily: 'Microsoft YaHei', fill: '#e3fbff', align: 'center', verticalAlign: 'middle' } },
            ],
        },
    };
}
