import React from 'react';
import { t } from '../i18n';
import { DETAIL_COLUMNS, DETAIL_FONT_SIZES } from './dataDetailsView';

export default function DataDetailsDisplaySettings({ value, mode, onChange, onReset }) {
    return <div id="data-details-display-settings" className="data-details-display-settings" role="group" aria-label={t('dataDetails.display.title')}>
        <fieldset><legend>{t('dataDetails.display.columns')}</legend><div className="data-details-column-options">
            {DETAIL_COLUMNS.filter(column => column.key !== 'deviceName' || mode === 'parameters').map(column => <label key={column.key}>
                <input type="checkbox" data-column={column.key} checked={value.columns.includes(column.key)} disabled={column.key === 'name'}
                    onChange={event => onChange({ columns: event.target.checked ? [...value.columns, column.key] : value.columns.filter(key => key !== column.key) })} />
                {t('dataDetails.' + column.label)}{column.key === 'name' && <small>{t('dataDetails.display.required')}</small>}
            </label>)}
        </div></fieldset>
        <div className="data-details-display-controls">
            <label>{t('dataDetails.display.decimals')}<select className="data-details-decimals" value={value.decimals} onChange={event => onChange({ decimals: event.target.value })}>
                <option value="auto">{t('dataDetails.display.auto')}</option>{[0, 1, 2, 3, 4, 5, 6].map(number => <option key={number} value={number}>{t('dataDetails.display.digits').replace('{count}', String(number))}</option>)}
            </select></label>
            <label>{t('dataDetails.display.fontSize')}<select className="data-details-font-size" value={value.fontSize} onChange={event => onChange({ fontSize: event.target.value })}>
                {DETAIL_FONT_SIZES.map(size => <option key={size} value={size}>{size} px</option>)}
            </select></label>
            <label>{t('dataDetails.display.size')}<select className="data-details-size" value={value.size} onChange={event => onChange({ size: event.target.value })}>
                {['compact', 'standard', 'large'].map(size => <option key={size} value={size}>{t('dataDetails.display.sizes.' + size)}</option>)}
            </select></label>
            <button type="button" className="data-details-settings-reset" onClick={onReset}>{t('dataDetails.display.reset')}</button>
        </div>
        <p className="data-details-settings-hint">{t('dataDetails.display.hint')}</p>
    </div>;
}
