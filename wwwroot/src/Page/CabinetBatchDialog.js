import React, {useEffect, useRef, useState} from 'react';
import {Modal} from 'antd';
import {t} from '../i18n';
import {normalizeCabinetConfig} from './cabinetAssets';
import {loadCabinetCatalog} from './cabinetAssetsApi';
import {cabinetBatchPresets, planCabinetBatch} from './cabinetBatch';
import {popupAppearanceProps} from './popupAppearance';

const text = key => t('cabinetAssets.' + key);
const failureKey = error => error && /^cabinetAssets\.[a-zA-Z]+$/.test(error.message) ? error.message : 'cabinetAssets.loadFailed';

export default function CabinetBatchDialog({source, context, onCreate, onClose}) {
    const config = normalizeCabinetConfig(source.moduleJson.attrs.cabinetAssets);
    const [catalog, setCatalog] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [reload, setReload] = useState(0);
    const [ids, setIds] = useState([]), [search, setSearch] = useState(''), [review, setReview] = useState(false), [busy, setBusy] = useState(false);
    const [options, setOptions] = useState({serverId: config.serverId, areaId: config.areaId, column: config.column,
        preset: 'dense', columns: Math.max(1, Math.min(25, Math.floor((context.stageWidth - 60) / 74))), x: 32,
        y: Math.max(0, Math.round((Number(source.y) || 0) + (Number(source.height) || 96) * (Number(source.scaleY) || 1) + 12)), gapX: 4, gapY: 12});
    const gate = useRef(false), appearance = popupAppearanceProps(source.moduleJson.attrs.popupBackgroundColor);
    useEffect(() => {
        let active = true; setLoading(true); setError(''); setIds([]); setReview(false);
        loadCabinetCatalog().then(rows => {
            if (!active) return;
            setCatalog(rows); setLoading(false);
            const bound = rows.find(row => row.id === config.cabinetId);
            const servers = Array.from(new Set(rows.map(row => row.serverId).filter(Boolean)));
            setOptions(previous => {
                const serverId = previous.serverId || (bound && bound.serverId) || (servers.length === 1 ? servers[0] : '');
                const areas = Array.from(new Set(rows.filter(row => row.serverId === serverId).map(row => row.areaId).filter(Boolean)));
                return {...previous, serverId, areaId: previous.areaId || (bound && bound.serverId === serverId && bound.areaId) || (areas.length === 1 ? areas[0] : '')};
            });
        }).catch(failure => {if (active) {setError(failureKey(failure)); setLoading(false); setCatalog([]);}});
        return () => {active = false;};
        // Only the source identity and explicit catalogue refresh start a request.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [source.id, reload]);
    const change = (patch, scope = false) => {setOptions(previous => ({...previous, ...patch})); setReview(false); setError(''); if (scope) setIds([]);};
    const existing = new Set(context.existingCabinetIds || []);
    const filtered = catalog.filter(row => options.serverId && options.areaId && row.serverId === options.serverId && row.areaId === options.areaId
        && (!options.column || row.column === options.column) && row.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
    const eligible = filtered.filter(row => !existing.has(row.id));
    let plan = null, reason = '';
    try {if (!loading && !error) plan = planCabinetBatch(catalog, ids, options, context);} catch (failure) {reason = failureKey(failure);}
    const select = (key, value, rows, apply) => <label className="ca-operation-field"><span>{text(key)}</span><select aria-label={text(key)} value={value} disabled={loading || busy} onChange={event => apply(event.target.value)}>
        <option value="">{text(key === 'column' ? 'all' : 'operationChoose')}</option>{rows.map(([id, name]) => <option key={id} value={id}>{name || id}</option>)}</select></label>;
    const distinct = (rows, key, name) => Array.from(new Map(rows.filter(row => row[key]).map(row => [row[key], row[name] || row[key]])));
    const confirm = () => {
        if (gate.current || !plan || !review || busy) return;
        gate.current = true; setBusy(true);
        try {onCreate({sourceId: source.id, catalog, ids: ids.slice(), options: {...options}}); onClose();}
        catch (failure) {gate.current = false; setBusy(false); setError(failureKey(failure)); setReview(false);}
    };
    return <Modal open centered title={text('batchTitle')} width={1050} footer={null} maskClosable={false} onCancel={() => {if (!gate.current) onClose();}}
        closable={!busy} keyboard={!busy} className={`cabinet-assets-modal ${appearance.className}`} style={appearance.style}>
        <div className="ca-operation ca-batch" onKeyDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
            <p className="ca-hint">{text('batchHint')}</p>{loading && <p role="status">{text('loading')}</p>}{error && <p role="alert" className="ca-warning">{t(error)}</p>}
            {!review ? <>
                <div className="ca-operation-fields">
                    {select('server', options.serverId, distinct(catalog, 'serverId', 'serverName'), serverId => change({serverId, areaId: '', column: ''}, true))}
                    {select('area', options.areaId, distinct(catalog.filter(row => row.serverId === options.serverId), 'areaId', 'areaName'), areaId => change({areaId, column: ''}, true))}
                    {select('column', options.column, distinct(catalog.filter(row => row.serverId === options.serverId && row.areaId === options.areaId), 'column', 'column'), column => change({column}, true))}
                    <label className="ca-operation-field"><span>{text('batchSearch')}</span><input aria-label={text('batchSearch')} value={search} onChange={event => {setSearch(event.target.value); setIds([]);}}/></label>
                </div>
                <div className="ca-history-tabs"><button type="button" disabled={loading || !eligible.length || eligible.length > 100} onClick={() => {setIds(eligible.map(row => row.id)); setError('');}}>{text('batchSelectAll')}</button>
                    <button type="button" disabled={!ids.length} onClick={() => setIds([])}>{text('batchClear')}</button><button type="button" disabled={loading} onClick={() => setReload(n => n + 1)}>{text('refreshCatalog')}</button>
                    <span>{ids.length} / {filtered.length} · {text('batchLimit')}</span></div>
                <div className="ca-batch-list">{filtered.map(row => <label key={row.id}><input type="checkbox" data-batch-cabinet={row.id} checked={ids.includes(row.id)} disabled={existing.has(row.id) || (!ids.includes(row.id) && ids.length >= 100)}
                    onChange={event => {setIds(previous => event.target.checked ? [...previous, row.id] : previous.filter(id => id !== row.id)); setError('');}}/>
                    <span>{row.name}</span>{existing.has(row.id) && <small>{text('batchAlready')}</small>}</label>)}{!filtered.length && <p className="ca-hint">{text(options.serverId && options.areaId ? 'noCabinets' : 'batchScope')}</p>}</div>
                <div className="ca-operation-fields">{select('batchPreset', options.preset, Object.keys(cabinetBatchPresets).map(key => [key, text('batchPreset_' + key)]), preset => change({preset}))}
                    {['columns', 'x', 'y', 'gapX', 'gapY'].map(key => <label className="ca-operation-field" key={key}><span>{text('batch' + key[0].toUpperCase() + key.slice(1))}</span>
                        <input aria-label={text('batch' + key[0].toUpperCase() + key.slice(1))} inputMode="numeric" value={options[key]} onChange={event => change({[key]: event.target.value})}/></label>)}</div>
                {reason && ids.length > 0 && <p role="alert" className="ca-warning">{t(reason)}</p>}
            </> : plan && <><h3>{text('batchReview')}</h3><p>{plan.items.length} · {plan.columns} × {plan.rows} · {plan.width} × {plan.height} px · X {options.x} / Y {options.y}</p>
                <div className="ca-batch-preview-scroll"><div className="ca-batch-preview" style={{gridTemplateColumns: `repeat(${plan.columns}, minmax(48px, 1fr))`, minWidth: plan.columns * 52}}>
                    {plan.items.map(item => <div key={item.cabinet.id} data-batch-preview={item.cabinet.id} title={`${item.cabinet.name} · X ${item.x} / Y ${item.y}`}>{item.cabinet.name}</div>)}</div></div><p className="ca-hint">{text('batchReviewHint')}</p></>}
            <div className="ca-operation-buttons"><button type="button" disabled={busy} onClick={onClose}>{text('operationCancel')}</button>
                {review ? <><button type="button" disabled={busy} onClick={() => setReview(false)}>{text('operationBack')}</button><button type="button" className="ca-operation-primary" disabled={!plan || busy} onClick={confirm}>{text('batchConfirm')}</button></>
                    : <button type="button" className="ca-operation-primary" disabled={!plan || loading} onClick={() => setReview(true)}>{text('batchPreview')}</button>}</div>
        </div>
    </Modal>;
}
