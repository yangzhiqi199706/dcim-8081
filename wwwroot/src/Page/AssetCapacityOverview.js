import React, { useEffect, useState } from 'react';
import AssetCapacityChart from './AssetCapacityChart';
import RackCheck from './operations/RackCheckPanel';
import { o } from './operations/shared';
import { cabinetSession, loadCabinetCatalog } from './cabinetAssetsApi';
import { normalizeAssetChartConfig } from './assetCapacityCharts';
import { capacityLevel, capacityRangeLabel } from './cabinetAssets';
import { chartText, sampleChartRows } from './assetCapacityChartOptions';

const chartKinds = ['assetType', 'assetStatus', 'columnCapacity', 'cabinetRank'];
const display = value => value == null ? '\u2014' : value;
const choices = (rows, key, label) => [...new Map(rows.filter(row => row[key]).map(row => [row[key], row[label] || row[key]]))];

export default function AssetCapacityOverview({ config: input, width, height, designMode }) {
    const config = normalizeAssetChartConfig('columnCapacity', input);
    const configuredScope = JSON.stringify([config.serverId, config.areaId, config.column, config.cabinetIds]);
    const [override, setOverride] = useState(null);
    const [planning, setPlanning] = useState(false);
    const scope = !designMode && override && override.key === configuredScope ? override.value : config;
    const [catalog, setCatalog] = useState([]);
    const [catalogError, setCatalogError] = useState('');
    const [requestCount, setRequestCount] = useState(0);
    const [status, setStatus] = useState(null);
    const [capacity, setCapacity] = useState(null);
    useEffect(() => {
        if (designMode) return undefined;
        let active = true;
        const session = cabinetSession();
        setCatalogError('');
        loadCabinetCatalog().then(rows => {
            if (active && cabinetSession() === session) setCatalog(rows);
        }).catch(() => { if (active) setCatalogError(chartText('catalogLoadFailed')); });
        return () => { active = false; };
    }, [designMode, requestCount]);
    const assetRows = designMode ? sampleChartRows('assetStatus') : status && status.rows;
    const capacityRows = designMode ? sampleChartRows('cabinetRank') : capacity && capacity.rows.filter(row => row.valid);
    const assets = codes => assetRows && assetRows.reduce((sum, row) => !codes || codes.includes(row.key) ? sum + row.value : sum, 0);
    const cabinetValue = getter => capacityRows && capacityRows.length ? getter(capacityRows) : null;
    const metrics = [
        ['assetsTotal', assets()], ['status_F', assets(['F'])], ['status_W', assets(['W'])],
        ['inRepair', assets(['FR', 'IR', 'DF', 'DI'])],
        ['free', cabinetValue(rows => rows.reduce((sum, row) => sum + row.free, 0)), ' U'],
        ['highRacks', cabinetValue(rows => rows.filter(row => row.rate > config.thresholds[2]).length)],
    ];
    const levels = cabinetValue(rows => rows.reduce((counts, row) => {
        const level = capacityLevel(row.rate, config.thresholds);
        if (level >= 0) counts[level] += 1;
        return counts;
    }, [0, 0, 0, 0]));
    const update = patch => {
        setCapacity(null);
        setOverride({ key: configuredScope, value: { ...scope, ...patch, cabinetIds: [] } });
    };
    const scopedServers = choices(catalog, 'serverId', 'serverName');
    const scopedAreas = catalog.filter(row => row.serverId === scope.serverId);
    const scopedColumns = scopedAreas.filter(row => row.areaId === scope.areaId);
    const select = (key, name, options, change) => <label>{chartText(name)}<select aria-label={chartText(name)} value={scope[key]} onChange={event => change(event.target.value)}>
        <option value="">{chartText('unselected')}</option>
        {scope[key] && !options.some(([id]) => id === scope[key]) && <option value={scope[key]}>{scope[key]}</option>}
        {options.map(([value, text]) => <option value={value} key={value}>{text}</option>)}
    </select></label>;
    const title = config.title || chartText('overview');
    return <section className="asset-capacity-overview" style={{ width, height }} aria-label={title}
        onPointerDown={designMode ? undefined : event => event.stopPropagation()}
        onClick={designMode ? undefined : event => event.stopPropagation()}>
        <header><strong>{title}</strong>{designMode && <small>{chartText('sample')}{config.rackCheck && ' · ' + o('rackCheck')}</small>}
            {!designMode && <div className="asset-capacity-scope">
                {config.rackCheck && <button type="button" className="ops-plan-action" onClick={() => setPlanning(true)}>{o('rackCheck')}</button>}
                {select('serverId', 'server', scopedServers, serverId => update({ serverId, areaId: '', column: '' }))}
                {select('areaId', 'area', choices(scopedAreas, 'areaId', 'areaName'), areaId => update({ areaId, column: '' }))}
                {select('column', 'column', choices(scopedColumns, 'column', 'column'), column => update({ column }))}
                {override && <button type="button" onClick={() => { setCapacity(null); setOverride(null); }}>{chartText('restoreScope')}</button>}
                {catalogError && <button type="button" title={catalogError} onClick={() => setRequestCount(n => n + 1)}>{chartText('refreshCatalog')}</button>}
            </div>}
        </header>
        {config.rackCheck && !designMode && planning && <RackCheck scope={scope} onClose={() => setPlanning(false)} />}
        <div className="asset-capacity-overview-metrics">
            {metrics.map(([key, value, unit]) => <div key={key}><small>{chartText(key)}</small>
                <strong>{display(value)}{value == null ? '' : unit}</strong></div>)}
        </div>
        <div className="asset-capacity-overview-note">
            {chartText('overviewScope')}
            {capacity && ` · ${chartText('coverage')} ${capacity.verifiedCount} / ${capacity.requestedCount}`}
        </div>
        {levels && <div className="asset-capacity-overview-levels" role="group" aria-label={chartText('level')}>
            {levels.map((value, index) => <span key={index}><i aria-hidden="true" style={{ backgroundColor: config.capacityColors[index] }} />
                {capacityRangeLabel(config.thresholds, index)} <strong>{value}</strong></span>)}
        </div>}
        <div className="asset-capacity-overview-grid">
            {chartKinds.map(kind => <AssetCapacityChart key={kind} kind={kind} designMode={designMode} width="100%" height="100%"
                onData={kind === 'assetStatus' ? setStatus : kind === 'cabinetRank' ? setCapacity : undefined}
                config={{ ...config, serverId: scope.serverId, areaId: scope.areaId, column: scope.column, cabinetIds: scope.cabinetIds,
                    title: '', variant: undefined }} />)}
        </div>
    </section>;
}
