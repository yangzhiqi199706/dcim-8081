import React from 'react';
import { t } from '../i18n';
import GeometryInput from './GeometryInput';
import { readTextBox, updateTextBox } from './textBoxModel';

export default function TextBoxEditor({ shape, onChange }) {
    const box = readTextBox(shape);
    const change = patch => onChange(updateTextBox(shape, patch));
    return <>
        <div className="attrTitle">{t('textBox.title')}</div>
        {['width', 'height', 'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map(field => <div className="attrBox" key={field}>
            <label>{t('textBox.' + field)}</label>
            <GeometryInput type="number" min={field.startsWith('padding') ? 0 : 1} max={field.startsWith('padding') ? 1000 : 10000}
                aria-label={t('textBox.' + field)} value={box[field]} onChange={event => {
                    const value = event.target.value;
                    if (value.trim() && Number.isFinite(Number(value)) && Number(value) >= (field.startsWith('padding') ? 0 : 1)) change({ [field]: Number(value) });
                }} />
        </div>)}
        {['align', 'verticalAlign'].map(field => <div className="attrBox" key={field}>
            <label>{t('textBox.' + field)}</label>
            <select aria-label={t('textBox.' + field)} value={box[field]} onChange={event => change({ [field]: event.target.value })}>
                {(field === 'align' ? ['left', 'center', 'right'] : ['top', 'middle', 'bottom']).map(value =>
                    <option key={value} value={value}>{t('textBox.' + value)}</option>)}
            </select>
        </div>)}
        <div className="attrBox"><label>{t('textBox.overflow')}</label>
            <select aria-label={t('textBox.overflow')} value={box.overflow} onChange={event => change({ overflow: event.target.value })}>
                {['wrap', 'clip', 'ellipsis'].map(value => <option key={value} value={value}>{t('textBox.' + value)}</option>)}
            </select>
        </div>
        <div className="attrBox"><label>{t('textBox.backgroundColor')}</label>
            <input type="color" aria-label={t('textBox.backgroundColor')} value={box.backgroundColor === 'transparent' ? '#21354a' : box.backgroundColor}
                onChange={event => change({ backgroundColor: event.target.value })} />
        </div>
        <label className="attrBox textBoxToggle"><span>{t('textBox.backgroundTransparent')}</span>
            <input type="checkbox" aria-label={t('textBox.backgroundTransparent')} checked={box.backgroundColor === 'transparent'}
                onChange={event => change({ backgroundColor: event.target.checked ? 'transparent' : '#21354a' })} />
        </label>
        <div className="attrBox"><label>{t('textBox.cornerRadius')}</label>
            <GeometryInput type="number" min={0} max={5000} step={1} aria-label={t('textBox.cornerRadius')} value={box.cornerRadius}
                onChange={event => { if (event.target.value.trim() && Number(event.target.value) >= 0) change({ cornerRadius: Number(event.target.value) }); }} />
        </div>
        <label className="attrBox textBoxToggle"><span>{t('textBox.borderEnabled')}</span>
            <input type="checkbox" aria-label={t('textBox.borderEnabled')} checked={box.borderEnabled}
                onChange={event => change({ borderEnabled: event.target.checked })} />
        </label>
        <div className="attrBox"><label>{t('textBox.borderColor')}</label>
            <input type="color" aria-label={t('textBox.borderColor')} value={box.borderColor === 'transparent' ? '#8a9baa' : box.borderColor}
                onChange={event => change({ borderColor: event.target.value })} />
        </div>
        <label className="attrBox textBoxToggle"><span>{t('textBox.borderTransparent')}</span>
            <input type="checkbox" aria-label={t('textBox.borderTransparent')} checked={box.borderColor === 'transparent'}
                onChange={event => change({ borderColor: event.target.checked ? 'transparent' : '#8a9baa' })} />
        </label>
        <div className="attrBox"><label>{t('textBox.borderWidth')}</label>
            <GeometryInput type="number" min={1} max={100} step={1} aria-label={t('textBox.borderWidth')} value={box.borderWidth}
                onChange={event => { if (event.target.value.trim() && Number(event.target.value) >= 1) change({ borderWidth: Number(event.target.value) }); }} />
        </div>
        <div className="attrBox"><label>{t('textBox.borderStyle')}</label>
            <select aria-label={t('textBox.borderStyle')} value={box.borderStyle} onChange={event => change({ borderStyle: event.target.value })}>
                {['solid', 'dashed', 'dotted'].map(value => <option key={value} value={value}>{t('textBox.' + value)}</option>)}
            </select>
        </div>
    </>;
}
