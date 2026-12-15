import React, { useState, useEffect, useRef } from 'react';
import { t } from '../i18n';
import { getWetRows, initializeWetRows } from './wetRows';
import './WetHtml2.css';

function RowTextInput({ value, label, onCommit }) {
    const text = value == null ? '' : String(value);
    const [draft, setDraft] = useState(text);
    const dirty = useRef(false);
    useEffect(() => {
        if (!dirty.current) setDraft(text);
    }, [text]);
    return <input aria-label={label} value={draft}
        onChange={event => { dirty.current = true; setDraft(event.target.value); }}
        onBlur={() => {
            if (!dirty.current) return;
            dirty.current = false;
            if (draft !== text) onCommit(draft);
        }} />;
}

export default function WetRowsEditor({ moduleJson, onChange, onBind }) {
    const latestModule = useRef(moduleJson);
    useEffect(() => { latestModule.current = moduleJson; }, [moduleJson]);
    const editable = JSON.parse(JSON.stringify(moduleJson));
    initializeWetRows(editable);
    const rows = getWetRows(editable.children[0].attrs);
    const update = (action) => {
        const next = JSON.parse(JSON.stringify(latestModule.current));
        initializeWetRows(next);
        action(next.children[0].attrs.rows, next.attrs);
        latestModule.current = next;
        onChange(next);
    };
    return <section className="wet-rows-editor">
        <div className="attrTitle">{t('temperatureHumidity2.rows')}</div>
        {rows.map((row, index) => {
            const binding = (editable.attrs.dataKey || []).find(item => item.rowId === row.id);
            const bindingText = binding ? [binding.sourceHost, binding.key, binding.name || binding.parkey].filter(Boolean).join(' / ') : t('inspector.unbound');
            return <div className="wet-row-editor" key={row.id}>
                <div className="inspector-parameter-heading" title={row.label}>
                    <span>{t('inspector.parameter')} {String(index + 1).padStart(2, '0')}</span><strong>{row.label}</strong>
                </div>
                <div className="inspector-parameter-fields">
                {['label', 'value', 'unit'].map(field => <label key={field} className={`inspector-parameter-${field}`}>
                    {t('temperatureHumidity2.' + field)}
                    <RowTextInput label={t('temperatureHumidity2.' + field)} value={row[field]}
                        onCommit={value => {
                            update(nextRows => { nextRows.find(item => item.id === row.id)[field] = value; });
                        }} />
                </label>)}
                </div>
                <div className={`inspector-binding-state ${binding ? 'bound' : ''}`} title={bindingText}>
                    <span aria-hidden="true" className="inspector-binding-dot" />
                    <span>{binding ? t('inspector.bound') + ' · ' + (bindingText || t('inspector.bound')) : bindingText}</span>
                </div>
                <div className="wet-row-actions">
                    <button type="button" onClick={() => onBind(row.id)}>{t(binding ? 'inspector.changeBinding' : 'temperatureHumidity2.bind')}</button>
                    <button type="button" disabled={!binding} onClick={() => update((_, attrs) => {
                        attrs.dataKey = attrs.dataKey.filter(item => item.rowId !== row.id);
                    })}>{t('temperatureHumidity2.unbind')}</button>
                    <button type="button" disabled={rows.length <= 1} onClick={() => update((nextRows, attrs) => {
                        nextRows.splice(nextRows.findIndex(item => item.id === row.id), 1);
                        attrs.dataKey = attrs.dataKey.filter(item => item.rowId !== row.id);
                    })}>{t('temperatureHumidity2.remove')}</button>
                </div>
            </div>;
        })}
        <button type="button" className="wet-row-add" onClick={() => update(nextRows => nextRows.push({
            id: 'row-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
            label: t('temperatureHumidity2.newLabel'), value: '22.3', unit: '℃', color: '#03DFFB'
        }))}>＋ {t('temperatureHumidity2.add')}</button>
    </section>;
}
