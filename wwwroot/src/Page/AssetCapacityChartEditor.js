import React, { useEffect, useState } from 'react';
import { t } from '../i18n';
import { normalizeAssetChartConfig } from './assetCapacityCharts';
import { o } from './operations/shared';
import { capacityRangeLabel } from './cabinetAssets';
import { loadCabinetCatalog } from './cabinetAssetsApi';
import { assetReportKind, equipmentCapacityKind } from './assetCapacityAnalysis';
import './AssetCapacityChartEditor.css';

const label = key => t('assetCharts.' + key);
const distinguishOptions = options => {
    const counts = new Map();
    options.forEach(([, name]) => counts.set(name, (counts.get(name) || 0) + 1));
    return options.map(([id, name]) => [id, counts.get(name) > 1 ? `${name} (${id})` : name]);
};
const optionsFor = (rows, idKey, nameKey = idKey) => distinguishOptions(Array.from(new Map(rows
    .filter(row => row[idKey])
    .map(row => [row[idKey], row[nameKey] || row[idKey]]))));
const cabinetLabel = row => [row.name, row.areaName || row.areaId, row.serverName || row.serverId].filter(Boolean).join(' / ');

function ChartField({ name, children }) {
    return <label className="asset-chart-editor-field"><span>{label(name)}</span>{children}</label>;
}

function ChartSelect({ name, current, options, onChange }) {
    return <ChartField name={name}>
        <select aria-label={label(name)} value={current} onChange={event => onChange(event.target.value)}>
            {!options.some(([id]) => id === current) && <option value={current}>{current}</option>}
            {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
    </ChartField>;
}

function ChartCabinetScope({ config, update, locationOnly = false }) {
    const [catalog, setCatalog] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        setLoading(true);
        setCatalog([]);
        setError('');
        loadCabinetCatalog().then(rows => {
            if (active) setCatalog(rows);
        }).catch(failure => {
            if (active) setError(failure.message === 'cabinetAssets.authRequired' ? 'catalogAuthRequired' : 'catalogLoadFailed');
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [attempt]);

    const { serverId, areaId, column, cabinetIds = [] } = config;
    const byServer = catalog.filter(row => !serverId || row.serverId === serverId);
    const byArea = byServer.filter(row => !areaId || row.areaId === areaId);
    const available = byArea.filter(row => !column || row.column === column);
    const availableIds = new Set(available.map(row => row.id));
    const selection = new Set(cabinetIds);
    const cabinetOptions = distinguishOptions([
        ...available.map(row => [row.id, cabinetLabel(row)]),
        ...cabinetIds.filter(id => !availableIds.has(id)).map(id => [id, id]),
    ]);
    const hasLocation = Boolean(serverId && areaId);
    const changeScope = values => update(locationOnly ? values : { ...values, cabinetIds: [] });
    const toggleCabinet = (id, checked) => update({ cabinetIds: checked ? [...cabinetIds, id] : cabinetIds.filter(item => item !== id) });
    return <fieldset className="asset-chart-editor-group">
        <legend>{label('dataScope')}</legend>
        <div className="asset-chart-editor-grid">
            <ChartSelect name="server" current={serverId} options={[[ '', label('allServers') ], ...optionsFor(catalog, 'serverId', 'serverName')]}
                onChange={next => changeScope({ serverId: next, areaId: '', column: '' })} />
            <ChartSelect name="area" current={areaId} options={[[ '', label('allAreas') ], ...optionsFor(byServer, 'areaId', 'areaName')]}
                onChange={next => changeScope({ areaId: next, column: '' })} />
            <ChartSelect name="column" current={column} options={[[ '', label('allColumns') ], ...optionsFor(byArea, 'column')]}
                onChange={next => changeScope({ column: next })} />
        </div>
        <button aria-label={label('refreshCatalog')} type="button" disabled={loading} onClick={() => setAttempt(previous => previous + 1)}>{label('refreshCatalog')}</button>
        {loading && <p role="status">{label('catalogLoading')}</p>}
        {error && <p role="alert">{label(error)}</p>}
        {!loading && !error && !available.length && <p role="status">{label('noCabinets')}</p>}
        {!locationOnly && !cabinetIds.length && !hasLocation && <p>{label('cabinetScopeHint')}</p>}
        {!locationOnly && !!cabinetOptions.length && <details className="asset-chart-editor-cabinets">
            <summary>{[label('cabinets'), cabinetIds.length || (hasLocation ? label('allCabinets') : '')].filter(Boolean).join(' \u00b7 ')}</summary>
            <div className="asset-chart-editor-cabinet-list">
                {cabinetOptions.map(([id, name]) => <label className="asset-chart-editor-toggle" key={id}>
                    <input type="checkbox" checked={selection.has(id)} onChange={event => toggleCabinet(id, event.target.checked)} />
                    <span>{name}</span>
                </label>)}
            </div>
        </details>}
    </fieldset>;
}

function DraftField({ name, current, onCommit, ...props }) {
    const [draft, setDraft] = useState(String(current));
    useEffect(() => { setDraft(String(current)); }, [current]);
    return <ChartField name={name}>
        <input {...props} aria-label={label(name)} value={draft} onChange={event => setDraft(event.target.value)}
            onBlur={() => { setDraft(String(onCommit(draft))); }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />
    </ChartField>;
}

export function AssetStripEditor({ value, onChange }) {
    const config = { serverId:'', areaId:'', column:'', refreshSeconds:30, ...value };
    return <section className="asset-chart-editor">
        <DraftField name="refreshSeconds" type="number" min="10" step="1" current={config.refreshSeconds}
            onCommit={input=>{
                const n=Number(input);
                if (!Number.isFinite(n) || n<10) return config.refreshSeconds;
                const refreshSeconds=Math.round(n);
                onChange({ ...value, refreshSeconds });
                return refreshSeconds;
            }} />
        <ChartCabinetScope locationOnly config={config} update={patch=>onChange({ ...value,...patch })} />
    </section>;
}

function ChartColors({ colors, names, onChange }) {
    return <div className="asset-chart-editor-colors">
        {colors.map((color, index) => {
            const name = names[index] || label('colorNumber').replace('{n}', String(index + 1));
            return <label key={index} className="asset-chart-editor-field" title={name}>
                <span>{name}</span>
                <input type="color" aria-label={name} value={color}
                    onChange={event => onChange(colors.map((item, i) => i === index ? event.target.value : item))} />
            </label>;
        })}
    </div>;
}

function RankColors({ thresholds, colors, update }) {
    const source = JSON.stringify(thresholds);
    const [draft, setDraft] = useState(() => thresholds.map(String));
    const [invalid, setInvalid] = useState(false);
    useEffect(() => { setDraft(JSON.parse(source).map(String)); setInvalid(false); }, [source]);
    const save = () => {
        const values = draft.map(Number);
        const valid = values.every((value, index) => Number.isFinite(value) && value > 0 && value < 100 && (!index || value > values[index - 1]));
        setInvalid(!valid);
        if (valid && values.some((value, index) => value !== thresholds[index])) update({ thresholds: values });
    };
    const levels = colors.map((_, i) => capacityRangeLabel(thresholds, i));
    return <>
        <div className="asset-chart-editor-thresholds" role="group" aria-label={label('thresholds')}>
            {draft.map((value, index) => {
                const name = label('thresholdNumber').replace('{n}', String(index + 1));
                return <label key={index} className="asset-chart-editor-field">
                    <span>{name}</span>
                    <input type="number" min="1" max="99" step="any" aria-label={name} value={value}
                        onChange={event => setDraft(draft.map((item, i) => i === index ? event.target.value : item))}
                        onBlur={save} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); save(); } }} />
                </label>;
            })}
        </div>
        {invalid && <p role="alert">{label('invalidThresholds')}</p>}
        <ChartColors colors={colors} names={levels} onChange={capacityColors => update({ capacityColors })} />
    </>;
}

const namedOptions = keys => keys.map(key => [key, label(key)]);

export default function AssetCapacityChartEditor({ kind, value, onChange }) {
    const config = normalizeAssetChartConfig(kind, value);
    const update = patch => {
        const next = normalizeAssetChartConfig(kind, { ...config, ...patch });
        if (Object.keys(patch).some(key => JSON.stringify(config[key]) !== JSON.stringify(next[key]))) onChange(next);
        return next;
    };
    const equipment = equipmentCapacityKind(kind);
    const cabinetScoped = equipment || ['columnCapacity', 'cabinetRank', 'overview'].includes(kind);
    const variantOptions = ['assetStatus', 'assetWarranty'].includes(kind) ? ['ring', 'pie'] : ['vertical', 'horizontal'];
    const refreshOptions = Array.from(new Set([0, 15, 30, 60, config.refreshSeconds])).sort((a, b) => a - b);
    return <section className="asset-chart-editor">
        <fieldset className="asset-chart-editor-group">
            <legend>{label('displayOptions')}</legend>
            <DraftField name="chartTitle" placeholder={label(kind)} maxLength="500" current={config.title} onCommit={title => update({ title }).title} />
            <div className="asset-chart-editor-grid">
                {['assetType', 'assetModel', 'cabinetRank', 'overview'].includes(kind) && <DraftField name="topN" type="number" min="1" max="100" step="1"
                    current={config.topN} onCommit={topN => update({ topN: Number(topN) }).topN} />}
                {(equipment || ['assetStatus', 'assetWarranty', 'columnCapacity'].includes(kind)) && <ChartSelect name="variant" current={config.variant}
                    options={namedOptions(variantOptions)} onChange={variant => update({ variant })} />}
                {kind === 'cabinetRank' && <ChartSelect name="metric" current={config.metric}
                    options={namedOptions(['rate', 'free', 'longestFree'])} onChange={metric => update({ metric })} />}
                <ChartSelect name="refreshSeconds" current={String(config.refreshSeconds)} options={refreshOptions.map(seconds =>
                    [String(seconds), seconds ? label('refreshInterval').replace('{n}', String(seconds)) : label('manualRefresh')])}
                    onChange={seconds => update({ refreshSeconds: Number(seconds) })} />
            </div>
            <div className="asset-chart-editor-toggles">
                {['showLegend', 'showLabels', 'drilldown'].map(key => <label className="asset-chart-editor-toggle" key={key}>
                    <input type="checkbox" checked={config[key]} onChange={event => update({ [key]: event.target.checked })} />
                    <span>{label(key)}</span>
                </label>)}
            </div>
        </fieldset>
        {cabinetScoped ? <ChartCabinetScope config={config} update={update} /> : <fieldset className="asset-chart-editor-group">
            <legend>{label('dataScope')}</legend>
            {assetReportKind(kind) ? <ChartSelect name="assetCategory" current={config.assetCategory}
                options={[['all', label('allAssets')], ...namedOptions(['it', 'install'])]} onChange={assetCategory => update({ assetCategory })} /> : <p>{label('allAssets')}</p>}
        </fieldset>}
        {kind === 'overview' && <>
            <label className="asset-chart-editor-toggle">
                <input type="checkbox" checked={!!config.rackCheck} onChange={event => update({ rackCheck:event.target.checked })} />
                <span>{o('rackCheck')}</span>
            </label>
            {config.rackCheck && <p>{o('rackHelp')}</p>}
            <p>{label('overviewScope')}</p>
        </>}
        <fieldset className="asset-chart-editor-group">
            <legend>{label('chartColors')}</legend>
            {kind === 'cabinetRank' ? <RankColors thresholds={config.thresholds} colors={config.capacityColors} update={update} /> :
                <ChartColors colors={equipment || kind === 'columnCapacity' ? config.colors.slice(0, 3) : config.colors}
                    names={equipment ? ['occupied', 'reserved', 'remaining'].map(label) : kind === 'columnCapacity' ? ['occupied', 'unavailable', 'free'].map(label) : []}
                    onChange={colors => update({ colors: [...colors, ...config.colors.slice(colors.length)] })} />}
        </fieldset>
        {kind === 'overview' && <fieldset className="asset-chart-editor-group">
            <legend>{label('thresholds')}</legend>
            <RankColors thresholds={config.thresholds} colors={config.capacityColors} update={update} />
        </fieldset>}
    </section>;
}
