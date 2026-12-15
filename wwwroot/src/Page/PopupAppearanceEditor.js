import React from 'react';
import { t } from '../i18n';
import { normalizePopupColor } from './popupAppearance';

export default function PopupAppearanceEditor({ value, onChange, defaultColor = '#111f30' }) {
    const color = normalizePopupColor(value);
    return <>
        <div className="attrTitle">{t('popupAppearance.title')}</div>
        <div className="attrBox"><label htmlFor="popup-background-color">{t('popupAppearance.backgroundColor')}</label>
            <input id="popup-background-color" type="color" aria-label={t('popupAppearance.backgroundColor')}
                value={color || defaultColor} onChange={event => onChange(event.target.value)} />
        </div>
        <div className="attrBox"><button type="button" className="popup-appearance-reset" disabled={!color}
            onClick={() => onChange('')}>{t('popupAppearance.reset')}</button></div>
        <p className="alarm-list-scope-hint">{t('popupAppearance.hint')}</p>
    </>;
}
