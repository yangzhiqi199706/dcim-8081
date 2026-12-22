import React, { useState } from 'react';
import { t } from '../i18n';
import { notice } from './deviceConnection';
import './connectionNotice.css';

export function ConnectionNotice({ child, state, width, height }) {
    const a = child.attrs;
    const bubble = child.className === 'paoHtml';
    const sensor = child.className === 'wetHtml';
    const image = child.className === 'Image';
    const chart = child.className === 'Echart' || child.className === 'pueHtml';
    const title = chart && a.titleSwitch === '2' ? a.title : ((bubble || sensor) && a.text ? a.text : '');
    const w = Number(width) || 72;
    const h = Number(height) || 32;
    const size = Math.max(10, Math.min(Number(a.fontSize) || 14, (h - 3) / (title ? 2.3 : 1.15), (w - 2) / state.label.length));
    return <div className={'vi-connection-notice' + (bubble ? ' is-bubble' : '')}
        data-state={state.reason} style={{ width:w, height:h, color:state.color, fontSize:size }}>
        {title && <span>{title}</span>}
        {image && h >= 30 && <b aria-hidden="true">×</b>}
        <strong>{state.label}</strong>
    </div>;
}

export function ConnectionSettings({ shape, change }) {
    const [preview, setPreview] = useState(false);
    const m = shape.moduleJson;
    const child = m.children[0];
    const cfg = m.attrs.connectionStyle || {};
    const state = notice('offline', cfg);
    function patch(values) {
        change({ ...shape, moduleJson:{ ...m, attrs:{ ...m.attrs, connectionStyle:{ ...cfg, ...values } } } });
    }
    return <div className="vi-bubble-controls">
        <small>{t('connection.hint')}</small>
        <label>{t('connection.label')}
            <input type="text" style={{width:110}} maxLength={8} placeholder={t('connection.offline')}
                defaultValue={cfg.label || ''} onBlur={e => {
                    if (e.target.value.trim() !== (cfg.label || '')) patch({ label:e.target.value.trim() });
                }} />
        </label>
        <label>{t('connection.color')}<input type="color" value={state.color} onChange={e => patch({ color:e.target.value })} /></label>
        {child.className !== 'paoHtml' && <label>{t('connection.timeout')}
            <input type="number" min="10" max="86400" defaultValue={cfg.timeout || (m.attrs.dataTextFallback || {}).timeoutSeconds || 120}
                onBlur={e => {
                    const timeout = Math.max(10, Math.min(86400, Number(e.target.value) || 120));
                    e.target.value = timeout;
                    if (timeout !== (cfg.timeout || (m.attrs.dataTextFallback || {}).timeoutSeconds || 120)) patch({ timeout });
                }} />
        </label>}
        <button type="button" aria-pressed={preview} onClick={() => setPreview(!preview)}>
            {t(preview ? 'connection.reset' : 'connection.simulate')}
        </button>
        {preview && <ConnectionNotice child={child} state={state} width={Math.min(210, child.attrs.width || m.width)}
            height={Math.min(90, child.attrs.height || m.height)} />}
    </div>;
}
