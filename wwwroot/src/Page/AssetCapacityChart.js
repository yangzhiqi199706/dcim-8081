import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { getLocale } from '../i18n';
import { cabinetSession } from './cabinetAssetsApi';
import { normalizeAssetChartConfig } from './assetCapacityCharts';
import { assetReportKind, equipmentCapacityKind } from './assetCapacityAnalysis';
import { readAssetChartData } from './assetCapacityChartsApi';
import { chartRowLabel, chartText, isCabinetChart, makeAssetCapacityOption, sampleChartRows, chartCsv } from './assetCapacityChartOptions';
import { downloadCsv, exportFilename } from './dataDetailsExport';
import AssetCapacityDrilldown from './AssetCapacityDrilldown';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import './AssetCapacityChart.css';

export const chartErrorKey = error => error && error.message === 'cabinetAssets.authRequired' ? 'authRequired' : 'loadFailed';
const emptyRows = [];

function Plot({ option, title, onSelect }) {
    const element = useRef(null);
    const chart = useRef(null);
    const select = useRef(onSelect);
    select.current = onSelect;
    useEffect(() => {
        const instance = echarts.init(element.current, null, { renderer: /firefox/i.test(navigator.userAgent) ? 'svg' : 'canvas' });
        const onClick = event => {
            if (event.componentType === 'series' && event.data && select.current) select.current(event.data.rowKey);
        };
        const resize = () => instance.resize();
        chart.current = instance;
        instance.on('click', onClick);
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
        if (observer) observer.observe(element.current);
        window.addEventListener('resize', resize);
        return () => {
            if (observer) observer.disconnect();
            window.removeEventListener('resize', resize);
            instance.off('click', onClick);
            instance.dispose();
            chart.current = null;
        };
    }, []);
    useEffect(() => { chart.current.setOption(option, { notMerge: true, silent: true }); }, [option]);
    return <div ref={element} className="asset-capacity-plot" role="img" aria-label={title} />;
}

const renderScope = (kind, config, data) => {
    if (!isCabinetChart(kind)) return assetReportKind(kind) && config.assetCategory !== 'all'
        ? chartText(config.assetCategory) : chartText('allAssets');
    const rows = data && (kind === 'columnCapacity' ? data.rows.flatMap(row => row.cabinets) : data.rows);
    const server = config.serverId && ((rows || []).find(row => row.serverId === config.serverId) || {}).serverName;
    const area = config.areaId && ((rows || []).find(row => row.areaId === config.areaId) || {}).areaName;
    return [server || config.serverId, area || config.areaId, config.column,
        config.cabinetIds.length ? chartText('selectedCabinets').replace('{n}', config.cabinetIds.length) : ''].filter(Boolean).join(' / ');
};

export default function AssetCapacityChart({ kind, config: input, width, height, designMode = false, onData }) {
    const config = normalizeAssetChartConfig(kind, input);
    const [state, setState] = useState(null), [target, setTarget] = useState('');
    const [exportFailed, setExportFailed] = useState(false);
    const [reload, setReload] = useState(0);
    const refreshed = useRef(0);
    const [visible, setVisible] = useState(() => isFrameActive());
    const [session, setSession] = useState(cabinetSession);
    const cabinetChart = isCabinetChart(kind);
    const scoped = !cabinetChart || config.includeAllCabinets || config.cabinetIds.length > 0 || Boolean(config.serverId && config.areaId);
    const request = JSON.stringify(cabinetChart ? { serverId: config.serverId, areaId: config.areaId,
        column: config.column, cabinetIds: config.cabinetIds, includeAllCabinets: config.includeAllCabinets } : { assetCategory: config.assetCategory });
    const currentSession = cabinetSession();
    const key = JSON.stringify([kind, request, currentSession]);
    const ready = scoped && currentSession;
    const interval = config.refreshSeconds;
    const dataRef = useRef(null);
    useEffect(() => {
        if (designMode) return undefined;
        const visibilityChanged = () => {
            setVisible(isFrameActive());
            setSession(cabinetSession());
        };
        const unsubscribeActivity = subscribeFrameActivity((active) => {
            setVisible(active);
            if (active) setSession(cabinetSession());
        });
        window.addEventListener('storage', visibilityChanged);
        window.addEventListener('focus', visibilityChanged);
        const watcher = setInterval(() => {
            if (isFrameActive()) setSession(cabinetSession());
        }, 1000);
        return () => {
            clearInterval(watcher);
            unsubscribeActivity();
            window.removeEventListener('storage', visibilityChanged);
            window.removeEventListener('focus', visibilityChanged);
        };
    }, [designMode]);
    useEffect(() => { setTarget(''); setExportFailed(false); }, [key, designMode, config.drilldown]);
    useEffect(() => {
        if (designMode) return undefined;
        const changed = event => {
            const id = event.detail && event.detail.cabinetId;
            const { cabinetIds = [] } = JSON.parse(request);
            const current = dataRef.current;
            const affected = !cabinetChart || (cabinetIds.length ? cabinetIds.includes(id) :
                !current || current.rows.some(row => row.key === id || (row.cabinets || []).some(row => row.key === id)));
            if (affected) {
                setReload(value => value + 1);
            }
        };
        window.addEventListener('cabinet-assets-changed', changed);
        return () => window.removeEventListener('cabinet-assets-changed', changed);
    }, [designMode, cabinetChart, request]);
    useEffect(() => {
        if (designMode || !ready || !visible || currentSession !== cabinetSession()) return undefined;
        let active = true;
        let timer;
        const update = async () => {
            const force = refreshed.current !== reload;
            refreshed.current = reload;
            setState(previous => ({ key, data: previous && previous.key === key ? previous.data : null,
                error: previous && previous.key === key ? previous.error : '', loading: true }));
            try {
                const data = await readAssetChartData(kind, JSON.parse(request), force);
                if (active && currentSession === cabinetSession()) setState({ key, data, error: '', loading: false });
            } catch (error) {
                if (active && currentSession === cabinetSession()) {
                    const errorKey = chartErrorKey(error);
                    setState(previous => ({ key, data: errorKey !== 'authRequired' && previous && previous.key === key ? previous.data : null,
                        error: errorKey, loading: false }));
                }
            } finally {
                if (active && interval) timer = setTimeout(update, interval * 1000);
            }
        };
        update();
        return () => { active = false; clearTimeout(timer); };
    }, [kind, request, key, designMode, currentSession, session, visible, interval, ready, reload]);
    const current = state && state.key === key ? state : null;
    const data = current && current.data;
    const freshData = current && !current.error ? data : null;
    useEffect(() => { if (onData) onData(freshData); }, [onData, freshData]);
    dataRef.current = data;
    const source = designMode ? sampleChartRows(kind) : data ? data.rows : emptyRows;
    let rows = source;
    if (kind === 'assetType' || kind === 'assetModel') {
        // Keep every detail key in the combined bucket.
        const tail = source.slice(config.topN);
        if (tail.length) rows = [...source.slice(0, config.topN), {
            key: 'other', name: 'other', value: tail.reduce((sum, row) => sum + row.value, 0),
            detailKeys: tail.every(row => row.detailKeys && row.detailKeys.length) ? tail.flatMap(row => row.detailKeys) : [],
            parts: tail,
        }];
    } else if (kind === 'cabinetRank') {
        rows = source.filter(row => row.valid).sort((a, b) => b[config.metric] - a[config.metric] ||
            a.name.localeCompare(b.name, getLocale(), { numeric: true })).slice(0, config.topN);
    } else if (kind === 'columnCapacity' || equipmentCapacityKind(kind)) rows = source.filter(row => row.valid !== false);
    else rows = source.filter(row => row.value > 0);
    const title = config.title || chartText(kind);
    const canOpen = !designMode && config.drilldown && Boolean(data) && !current.error;
    const selectable = row => cabinetChart || Boolean(row.detailKeys && row.detailKeys.length);
    const choices = canOpen ? (kind === 'columnCapacity' ? source : rows).filter(selectable) : emptyRows;
    const selected = choices.find(row => row.key === target);
    const coverage = cabinetChart && data && data.requestedCount > 0;
    const partial = coverage && data.verifiedCount < data.requestedCount;
    const status = designMode ? 'sample' : !scoped ? 'scopeRequired' : !currentSession ? 'authRequired' :
        current && current.error ? current.error : data ? (!rows.length && (coverage ? 'unknown' : 'noResults')) :
            visible ? 'loading' : 'paused';
    const scope = renderScope(kind, config, data);
    const exportData = () => {
        try {
            const checked = data.checkedAt ? new Date(data.checkedAt).toLocaleString(getLocale(), { hour12: false }) : '';
            downloadCsv(exportFilename('asset-capacity', title), chartCsv(kind, rows, scope, checked, data));
            setExportFailed(false);
        } catch (error) {
            setExportFailed(true);
        }
    };
    const select = id => {
        if (choices.some(row => row.key === id)) setTarget(id);
    };
    return <section className="asset-capacity-chart" style={{ width, height }} aria-label={title}
        onClick={designMode ? undefined : event => event.stopPropagation()}
        onPointerDown={designMode ? undefined : event => event.stopPropagation()}>
        <header><div><strong title={title}>{title}</strong>{scope && <small title={scope}>{scope}</small>}</div>
            {!designMode && ready && <div className="asset-capacity-actions">
                <button type="button" aria-label={chartText('refresh')} disabled={Boolean(current && current.loading)}
                    onClick={() => setReload(value => value + 1)}>{chartText('refresh')}</button>
                <button type="button" disabled={!data || Boolean(current.error) || !rows.length}
                    onClick={exportData}>{chartText('exportCsv')}</button>
            </div>}
        </header>
        {rows.length > 0 && <Plot option={makeAssetCapacityOption(kind, config, rows, canOpen)} title={title} onSelect={select} />}
        {status && <div className={'asset-capacity-status' + (rows.length ? '' : ' asset-capacity-empty')} role="status">
            {chartText(status)}{current && current.error && data ? ' · ' + chartText('lastResult') : ''}
        </div>}
        {equipmentCapacityKind(kind) && <div className="asset-capacity-meta">{chartText(kind === 'cabinetPower' ? 'ratedPowerSource' : 'ratedWeightSource')}</div>}
        {data && data.modelBrandsUnavailable && <div className="asset-capacity-warning">{chartText('modelBrandsUnavailable')}</div>}
        {coverage && <div className={partial ? 'asset-capacity-warning' : 'asset-capacity-meta'}>
            {chartText('coverage')} {data.verifiedCount} / {data.requestedCount}
            {partial && ' · ' + chartText('partial')}
        </div>}
        {exportFailed && <div className="asset-capacity-warning" role="alert">{chartText('exportFailed')}</div>}
        {data && <footer><span>{chartText('checkedAt')} {data.checkedAt ? new Date(data.checkedAt).toLocaleString(getLocale(), { hour12: false }) : '\u2014'}</span>
            {choices.length > 0 && <select aria-label={chartText('viewDetails')} value="" onChange={event => select(event.target.value)}>
                <option value="">{chartText('viewDetails')}</option>
                {choices.map(row => <option key={row.key} value={row.key}>{chartRowLabel(kind, row)}</option>)}
            </select>}
        </footer>}
        {selected && <AssetCapacityDrilldown key={JSON.stringify([key, target])} kind={kind}
            config={config} row={selected} onClose={() => setTarget('')} />}
    </section>;
}
