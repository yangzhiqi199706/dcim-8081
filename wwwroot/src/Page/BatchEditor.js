import React, { useMemo, useState } from 'react';
import { t } from '../i18n';
import { batchKind, differingFields, planBatchEdit, ruleContent, sameBatchSnapshot } from './batchFunctions';
import { applyBatchGeometry, applyBatchRotation, getBatchGeometry } from './batchGeometry';
import { normalizeDataFormatConfig } from './dataEnhancements';
import './BatchEditor.css';

const label = key => t('bulk.' + key);
const count = (key, n) => label(key).replace('{n}', n);
const nameOf = shape => {
    const c = shape.moduleJson.children[0].attrs;
    const m = shape.moduleJson.attrs || {};
    const firstBinding = (m.dataKey || [])[0] || {};
    const name = shape.name || firstBinding.deviceName || firstBinding.name || c.title || c.text;
    return (name ? String(name).slice(0,40) + ' · ' : '') + '#' + shape.id;
};

export function BatchTypeFilter({ groups, total, active, onSelect }) {
    return <div className="vi-bulk-filter" role="group" aria-label={label('filter')}>
        <strong>{label('filter')}</strong>
        <div className="vi-bulk-types">
            <button type="button" aria-pressed={!active} onClick={() => onSelect('')}>
                {label('all')} <b>{total}</b>
            </button>
            {Array.from(groups.values()).map(({ type, name, shapes }) =>
                <button type="button" key={type} aria-pressed={type === active}
                    onClick={() => onSelect(type)}>
                    {name} <b>{shapes.length}</b>
                </button>)}
        </div>
        {active && <div className="vi-bulk-hint">{label('filterHint')}</div>}
    </div>;
}

export function QuickDataFormat({ shapes, onPatch }) {
    const formats = shapes.map(s => normalizeDataFormatConfig(s.moduleJson.attrs.dataFormat));
    const first = formats[0];
    const mixedUnit = formats.some(f => f.suffix !== first.suffix);
    const mixedDecimals = formats.some(f => f.decimals !== first.decimals);
    const unit = mixedUnit ? '' : first.suffix;
    const update = (field, value) => onPatch(shape => {
        const mod = shape.moduleJson;
        const format = mod.attrs.dataFormat;
        if (normalizeDataFormatConfig(format)[field] === value) return shape;
        const dataFormat = { ...format, [field]: value };
        return { ...shape, moduleJson: { ...mod, attrs: { ...mod.attrs, dataFormat } } };
    });
    return <details className="inspector-section vi-bulk-format" open>
        <summary>{label('quickFormat')}<span className="inspector-chevron" aria-hidden="true" /></summary>
        <div className="inspector-section-body">
            <div className="attrBox">
                <label>{t('dataEnhance.unit')}</label>
                <div className="vi-bulk-unit">
                    <input type="text" aria-label={t('dataEnhance.unit')} key={JSON.stringify([mixedUnit,unit])}
                        defaultValue={unit} placeholder={mixedUnit ? label('mixed') : 'V / A / kW'}
                        onKeyDown={e => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === 'Escape') e.target.value = unit;
                            if (e.key === 'Enter' || e.key === 'Escape') e.target.blur();
                        }}
                        onBlur={e => { if (e.target.value !== unit) update('suffix', e.target.value); }} />
                    <button type="button" title={label('clearUnit')} aria-label={label('clearUnit')}
                        disabled={!mixedUnit && !unit} onMouseDown={e => e.preventDefault()}
                        onClick={() => update('suffix', '')}>×</button>
                </div>
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.decimals')}</label>
                <select aria-label={t('dataEnhance.decimals')}
                    value={mixedDecimals ? 'mixed' : first.decimals === null ? 'auto' : first.decimals}
                    onChange={e => update('decimals', e.target.value === 'auto' ? null : Number(e.target.value))}>
                    {mixedDecimals && <option value="mixed" disabled>{label('mixed')}</option>}
                    <option value="auto">{t('dataEnhance.autoDecimals')}</option>
                    {[0,1,2,3,4,5,6].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
            </div>
            <div className="vi-bulk-hint">{label('formatHint')}</div>
        </div>
    </details>;
}

export function SizeControls({ shapes, onPatch }) {
    const sizes = shapes.map(getBatchGeometry);
    if (!sizes.every(Boolean)) return null;
    return <details className="inspector-section vi-bulk-size" open>
        <summary>{label('size')}<span className="inspector-chevron" aria-hidden="true" /></summary>
        <div className="inspector-section-body">
            {['width','height','rotation','scaleX','scaleY'].map(field => {
                const values = shapes.map((shape,i) => sizes[i][field] || Number(shape[field]) || (field === 'rotation' ? 0 : 1));
                const mixed = values.some(v=>v!==values[0]);
                const value = mixed ? '' : values[0];
                return <div className="attrBox" key={field}>
                    <label>{label(field)}</label>
                    <input type="number" step="any" aria-label={label(field)} key={String(value)} defaultValue={value}
                        placeholder={mixed ? label('mixed') : ''} onKeyDown={e=>{if(e.key==='Enter') e.target.blur();}}
                        onBlur={e=>{
                            const v = Number(e.target.value);
                            if (!e.target.value.trim() || !Number.isFinite(v) || (field!=='rotation' && v<=0) || v===value) {
                                e.target.value = value;
                                return;
                            }
                            onPatch(shape => {
                                if (field==='rotation') return applyBatchRotation(shape,v);
                                if (field==='width' || field==='height') return applyBatchGeometry(shape,field,v);
                                return { ...shape,[field]:v };
                            });
                        }} />
                </div>;
            })}
        </div>
    </details>;
}

const valueText = (v,path) => {
    if (path.some(k=>/password|credential|secret|token/i.test(k))) return label('secret');
    if (v == null || v==='') return label('empty');
    if (Array.isArray(v.added) && Array.isArray(v.removed)) {
        const names = { open:'doorAccess.actionOpen', unalarm:'doorAccess.actionUnalarm',
            zkt:'bulk.brandZkt', hik:'bulk.brandHik' };
        const list = values => values.map(id=>names[id]?t(names[id]):'#'+id).join(', ');
        return [v.added.length && '+ ' + list(v.added),v.removed.length && '− ' + list(v.removed)]
            .filter(Boolean).join(' / ');
    }
    if (Array.isArray(v)) {
        if (!v.length) return label('removed');
        const items = v.map(item => {
            if (!item || typeof item!=='object') return String(item);
            return [item.sourceHost,item.deviceName || item.devname || item.key || item.devkey,
                item.name || item.alias || item.weblink || item.link || item.newlink || item.desc ||
                (item.command && label('command')) || (item.backPage && t('pageSwitch.backPage'))].filter(Boolean).join(' / ');
        }).filter(Boolean);
        return items.length ? items.slice(0,4).join(', ').slice(0,130) + (items.length>4 ? ' ...' : '') : count('count',v.length);
    }
    if (typeof v==='boolean') return label(v?'enabled':'disabled');
    if (typeof v==='object') return String(v.deviceName || v.name || v.key || label('config')).slice(0,60);
    return String(v).slice(0,70);
};

const pathName = (shape,path) => {
    const groups = shape.moduleJson.attrs.moduleAttr || [];
    const field = path[path.length-1];
    if (/password|credential/i.test(field)) return label('secret');
    if (field==='clickEvnt') return label('event');
    if (field==='dataKey') return label('binding');
    if (path[1]==='dataKey' && path.length===3 && typeof field==='string') {
        return t(field==='distance' ? 'rope.distance' : 'rope.point');
    }
    if (field==='tipsVal') return t('auto.k0476');
    for(const group of groups){
        const attr = (group.attrGroupContent || []).find(a=>a.attrCode===field);
        if (attr) return attr.attrName;
    }
    const names = { suffix:'dataEnhance.unit', unit:'dataEnhance.unit', valueUnit:'dataEnhance.unit',
        decimals:'dataEnhance.decimals', infoCardEnabled:'dataText.infoCard', thickness:'industrialWidgets.strokeWidth' };
    return path.filter(k=>k!=='config' && k!=='data').map(k=>{
        if (typeof k==='number') return '#' + (k+1);
        if (names[k]) return t(names[k]);
        for(const prefix of ['bulk','dataEnhance','industrialWidgets','textBox','alarmListTools','alarmListPlayback',
            'doorAccess','doorAttendance','pageCarousel','cabinetAssets','assetCharts','regulator','rope','connection','ops']) {
            const key = prefix + '.' + k, result = t(key);
            if (result !== key) return result;
        }
        return k;
    }).join(' / ');
};

export function BatchDraft({ shapes, Editor, onPatch, close, scope, referenceId, useSlaveId, globalDataSourceHost, diagramShapes }) {
    const [selection] = useState(shapes);
    const [reference,setReference] = useState(() => Math.max(0, selection.findIndex(s => s.id === referenceId)));
    const original = useMemo(()=>[selection[reference], ...selection.filter((_,i)=>i!==reference)],[selection,reference]);
    const [draft,setDraft] = useState(original[0]);
    const [chosen,setChosen] = useState([]);
    const [review,setReview] = useState(false);
    const [version,setVersion] = useState(0);
    const mixed = useMemo(()=>differingFields(original),[original]);
    const useReference = useMemo(()=>{
        const fields = [];
        const different = (get) => original.some(s=>JSON.stringify(get(s))!==JSON.stringify(get(original[0])));
        const keys = s=>Array.isArray(s.moduleJson.attrs.dataKey) ? s.moduleJson.attrs.dataKey : [];
        if (different(s=>s.clickEvnt || '')) fields.push({key:'event',label:'useAction',path:['clickEvnt'],value:original[0].clickEvnt || ''});
        if (batchKind(original[0])==='pageCarousel') {
            const pages = s => (s.moduleJson.attrs.pageCarousel || {}).pages || [];
            if (different(pages)) fields.push({ key:'playlist',label:'usePlaylist',
                path:['config','pageCarousel','pages'],value:pages(original[0]) });
        }
        if (!['wetRows','locatingRope'].includes(batchKind(original[0])) && different(keys)
            && original.every(s=>keys(s).every(k=>k && !k.commandId && !k.rowId && !k.ropeRole))) {
            fields.push({key:'binding',label:'useBinding',path:['config','dataKey'],value:keys(original[0])});
        }
        const rules = [
            ['config','where'],['data','markLines'],['data','barThresholds'],
            ['config','dataFormat','thresholds'],['config','kpiCard','thresholds']
        ];
        rules.forEach(path=>{
            const get = s => {
                const obj = path[0]==='data' ? s.moduleJson.children[0].attrs : s.moduleJson.attrs;
                return path.slice(1).reduce((v,key)=>v && v[key],obj) || [];
            };
            if (different(s=>ruleContent(get(s)))) {
                fields.push({key:path.join('.'),label:'useRules',path,value:get(original[0])});
            }
        });
        return fields;
    },[original]);
    const plan = useMemo(()=>{
        const changed = mixed.filter(item=>chosen.includes(item.key));
        useReference.filter(item=>chosen.includes(item.key)).forEach(item=>{
            changed.push({...item,replace:true});
        });
        return planBatchEdit(original,draft,changed);
    },[original,draft,chosen,mixed,useReference]);
    const stale = selection.length!==shapes.length || selection.some((s,i)=>!sameBatchSnapshot(s,shapes[i]));
    const error = stale ? 'bulk.stale' : plan.error;
    const onChange = (shape,refresh) => {
        setDraft(shape);
        setReview(false);
        if (refresh===true) setVersion(n=>n+1);
    };
    const commit = () => {
        if (error || !plan.targets.length) return;
        if (!review && plan.sensitive) { setReview(true); return; }
        if (onPatch(plan.apply,selection)!==false) close();
    };
    return <div className="vi-bulk-draft">
        <div className="vi-bulk-toolbar">
            <strong>{scope || label('functions')}</strong>
            <div className="vi-bulk-actions">
                <button type="button" className="vi-bulk-apply" disabled={!!error || !plan.targets.length}
                    onClick={commit}>{review ? label('confirm') : count('apply', plan.targets.length || selection.length)}</button>
                <button type="button" onClick={review ? ()=>setReview(false) : close}>
                    {label(review?'back':plan.changes.length?'discard':'close')}</button>
            </div>
            {error && <div role="alert">{t(error)}</div>}
            {plan.changes.length>0 && <details open={review || undefined}>
                <summary>{label('changed')} · {plan.changes.length}</summary>
                <div className="vi-bulk-summary">{plan.changes.map(e=><div key={e.key}>
                    {pathName(draft,e.path)} → {valueText(e.value,e.path)}
                </div>)}</div>
            </details>}
            {review && <div role="alert">{label('sensitive')}
                {plan.changes.some(e=>e.path[0]==='clickEvnt') && <div>{label('eventHelp')}</div>}
                <div className="vi-bulk-summary">{label('targets')}{plan.targets.map(s=><div key={s.id}>{nameOf(s)}</div>)}</div>
            </div>}
        </div>
        <div className="vi-bulk-explain">
            <label>{label('reference')}
                <select aria-label={label('displayReference')} value={reference}
                    disabled={!!plan.changes.length} onChange={e=>{
                        const i=Number(e.target.value);
                        setReference(i);
                        setDraft(selection[i]);
                        setChosen([]);
                        setReview(false);
                        setVersion(n=>n+1);
                    }}>
                    {selection.map((s,i)=><option key={s.id} value={i}>{nameOf(s)}</option>)}
                </select>
            </label>
            <div>{label('help')}</div>
            {useReference.map(item=><label key={item.key} className="vi-bulk-check">
                <input type="checkbox" checked={chosen.includes(item.key)} onChange={event=>{
                    setReview(false);
                    setChosen(event.target.checked ? chosen.concat(item.key) : chosen.filter(k=>k!==item.key));
                }}/>
                <span>{label(item.label)} · {item.label==='useRules' ? pathName(draft,item.path)+' · ' : ''}{valueText(item.value,item.path)}</span>
            </label>)}
            {mixed.length>0 && <details>
                <summary>{label('mixed')} · {mixed.length}</summary>
                <div>{label('keep')}</div>
                {mixed.map(e=><label className="vi-bulk-check" key={e.key}>
                    <input type="checkbox" checked={chosen.includes(e.key)} onChange={event=>{
                        setReview(false);
                        setChosen(event.target.checked ? chosen.concat(e.key) : chosen.filter(k=>k!==e.key));
                    }}/>
                    <span>{pathName(draft,e.path)} · {valueText(e.value,e.path)}</span>
                </label>)}
            </details>}
        </div>
            <Editor key={version} batchDraft dragShape={draft} onChange={onChange} diagramShapes={diagramShapes}
            selectedShapes={original} useSlaveId={useSlaveId} globalDataSourceHost={globalDataSourceHost} />
    </div>;
}
