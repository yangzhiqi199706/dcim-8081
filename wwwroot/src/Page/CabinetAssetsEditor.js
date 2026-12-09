import React, { useEffect, useState } from 'react';
import { t } from '../i18n';
import { cabinetAppearances, capacityRangeLabel, normalizeCabinetConfig } from './cabinetAssets';
import { loadCabinetCatalog } from './cabinetAssetsApi';
import './CabinetAssets.css';
import CabinetBatchDialog from './CabinetBatchDialog';

export default function CabinetAssetsEditor({ value, onChange, onResize, batchSource, batchContext, onBatchCreate }) {
    const config = normalizeCabinetConfig(value);
    const [catalog, setCatalog] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
    const [reload, setReload] = useState(0), [thresholds, setThresholds] = useState(config.thresholds.map(String));
    const [thresholdError, setThresholdError] = useState(false);
    const [batchOpen, setBatchOpen] = useState(false);
    const thresholdKey = JSON.stringify(config.thresholds);
    useEffect(() => { setThresholds(JSON.parse(thresholdKey).map(String)); }, [thresholdKey]);
    useEffect(() => {
        let active = true;setLoading(true);setError('');
        loadCabinetCatalog().then(rows => { if (active) setCatalog(rows); })
            .catch(failure => { if (active) setError(failure.message === 'cabinetAssets.authRequired' ? failure.message : 'cabinetAssets.loadFailed'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [reload]);
    const update = patch => onChange({ ...config, ...patch });
    const changeScope = patch => update({ ...patch, cabinetId: '', cabinetName: '' });
    const servers = Array.from(new Map(catalog.filter(row => row.serverId).map(row => [row.serverId, row.serverName || row.serverId])));
    const byServer = catalog.filter(row => !config.serverId || row.serverId === config.serverId);
    const areas = Array.from(new Map(byServer.filter(row => row.areaId).map(row => [row.areaId, row.areaName || row.areaId])));
    const byArea = byServer.filter(row => !config.areaId || row.areaId === config.areaId);
    const columns = Array.from(new Set(byArea.map(row => row.column))).sort();
    const available = byArea.filter(row => !config.column || row.column === config.column);
    const field = (key, content) => <label key={key} className="ca-editor-field">{t('cabinetAssets.' + key)}{content}</label>;
    const select = (key, current, options, change) => field(key, <select aria-label={t('cabinetAssets.' + key)} value={current}
        onChange={event => change(event.target.value)}><option value="">{t('cabinetAssets.all')}</option>
        {current && !options.some(([id]) => id === current) && <option value={current}>{current}</option>}
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>);
    const commitThresholds = () => {
        const values = thresholds.map(value => value.trim() ? Number(value) : NaN);
        const valid = values.every((n, i) => Number.isFinite(n) && n > 0 && n < 100 && (!i || n > values[i - 1]));
        setThresholdError(!valid);if (valid) update({ thresholds: values });
    };
    return <section className="ca-editor">
        <p className="ca-hint">{t('cabinetAssets.bindingHint')}</p>
        {onBatchCreate && batchSource && batchContext && <button type="button" aria-label={t('cabinetAssets.batchTitle')} onClick={() => setBatchOpen(true)}>{t('cabinetAssets.batchTitle')}</button>}
        <button type="button" aria-label={t('cabinetAssets.refreshCatalog')} disabled={loading} onClick={() => setReload(n => n + 1)}>{t('cabinetAssets.refreshCatalog')}</button>
        {loading && <p role="status">{t('cabinetAssets.loading')}</p>}
        {error && <p role="alert" className="ca-warning">{t(error)}</p>}
        {select('server', config.serverId, servers, serverId => changeScope({ serverId, areaId: '', column: '' }))}
        {select('area', config.areaId, areas, areaId => changeScope({ areaId, column: '' }))}
        {select('column', config.column, columns.filter(Boolean).map(column => [column, column]), column => changeScope({ column }))}
        {field('cabinet', <select aria-label={t('cabinetAssets.cabinet')} value={config.cabinetId} onChange={event => {
            const cabinet = available.find(row => row.id === event.target.value);
            update({ cabinetId: cabinet ? cabinet.id : '', cabinetName: cabinet ? cabinet.name : '' });
        }}><option value="">{t('cabinetAssets.unbound')}</option>
            {config.cabinetId && !available.some(row => row.id === config.cabinetId) && <option value={config.cabinetId}>{config.cabinetName || config.cabinetId}</option>}
            {available.map(row => <option key={row.id} value={row.id}>{[row.name, row.areaName, row.serverName].filter(Boolean).join(' / ')}</option>)}
        </select>)}
        {!loading && !error && !catalog.length && <p className="ca-hint">{t('cabinetAssets.noCabinets')}</p>}
        {field('refreshSeconds', <select aria-label={t('cabinetAssets.refreshSeconds')} value={config.refreshSeconds}
            onChange={event => update({ refreshSeconds: Number(event.target.value) })}>
            {[0, 15, 30, 60].map(n => <option key={n} value={n}>{n ? `${n} ${t('cabinetAssets.seconds')}` : t('cabinetAssets.manual')}</option>)}
        </select>)}
        {field('appearance', <select aria-label={t('cabinetAssets.appearance')} value={config.appearance}
            onChange={event => update({ appearance: event.target.value })}>
            {cabinetAppearances.map(key => <option key={key} value={key}>{t('cabinetAssets.appearance_' + key)}</option>)}
        </select>)}
        {['showCapacity', 'showLocation', 'compact'].map(key => field(key, <input key={key} type="checkbox" checked={config[key]}
            aria-label={t('cabinetAssets.' + key)} onChange={event => update({ [key]: event.target.checked })} />))}
        <p className="ca-hint">{t('cabinetAssets.layoutHint')}</p>
        {onResize && <div className="ca-size-presets">{[['standard', 220, 132], ['compact', 180, 96], ['25', 70, 96]].map(([key, width, height]) =>
            <button key={key} type="button" aria-label={t('cabinetAssets.preset_' + key)}
                onClick={() => onResize(width, height, {
                    compact: key !== 'standard',
                    ...(key === '25' ? { appearance: config.appearance === 'fill' ? 'dark' : config.appearance } : {}),
                })}>{t('cabinetAssets.preset_' + key)}</button>)}
        </div>}
        <fieldset><legend>{t('cabinetAssets.thresholds')}</legend>
            {thresholds.map((value, i) => <label className="ca-threshold" key={i}>
                <span>{t('cabinetAssets.threshold').replace('{n}', String(i + 1))}</span>
                <input type="number" min="1" max="99" aria-label={t('cabinetAssets.threshold').replace('{n}', String(i + 1))} value={value}
                    onChange={event => setThresholds(previous => previous.map((item, n) => n === i ? event.target.value : item))}
                    onBlur={commitThresholds} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault();commitThresholds(); } }} /><span>%</span>
            </label>)}
            {thresholdError && <p role="alert" className="ca-warning">{t('cabinetAssets.invalidThresholds')}</p>}
            {config.colors.map((color, i) => <label key={i} className="ca-threshold"><span>{capacityRangeLabel(config.thresholds, i)}</span>
                <input type="color" aria-label={t('cabinetAssets.color').replace('{n}', String(i + 1))} value={color}
                    onChange={event => update({ colors: config.colors.map((item, n) => n === i ? event.target.value : item) })} />
            </label>)}
            <button type="button" onClick={() => {
                const { thresholds: defaults, colors } = normalizeCabinetConfig();
                setThresholdError(false);
                setThresholds(defaults.map(String));
                update({ thresholds: defaults, colors });
            }}>{t('cabinetAssets.resetCapacityScale')}</button>
        </fieldset>
        <p className="ca-hint">{t('cabinetAssets.capacityHint')}</p>
        {batchOpen && <CabinetBatchDialog source={batchSource} context={batchContext} onCreate={onBatchCreate} onClose={() => setBatchOpen(false)}/>}
    </section>;
}
