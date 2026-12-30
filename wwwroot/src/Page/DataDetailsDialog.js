import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from 'antd';
import httpsend from '../Assets/httpsend';
import { getLocale, t } from '../i18n';
import { detailDeviceKey, filterDetailRows, isDetailRowStale, loadDetailRows, normalizeDetailConfig } from './dataDetails';
import './DataDetails.css';
import DataDetailsHistoryDialog from './DataDetailsHistoryDialog';
import { DETAIL_FAVORITES_KEY, detailFavoriteKey, readDetailFavorites, writeDetailFavorites } from './dataDetailsFavorites';
import { createDetailsCsv, downloadCsv, exportFilename } from './dataDetailsExport';
import { DEFAULT_DETAIL_VIEW, DETAIL_VIEW_KEY, DETAIL_VIEW_SIZES, normalizeDetailView, readDetailView, writeDetailView, sortDetailRows, formatDetailValue } from './dataDetailsView';
import DataDetailsDisplaySettings from './DataDetailsDisplaySettings';
import DataDetailsCardView from './DataDetailsCardView';
import { buildSmartCardModel } from './dataDetailsCards';
import { popupAppearanceProps } from './popupAppearance';

const request = (host, route, payload) => httpsend.getDataFrom(host, route, payload, { timeout: 15000 });
const formatTime = timestamp => timestamp ? new Date(timestamp).toLocaleString(getLocale(), { hour12: false }) : t('dataDetails.unknownTime');

export default function DataDetailsDialog({ config, onClose, backgroundColor }) {
    const appearance = popupAppearanceProps(backgroundColor);
    const configKey = JSON.stringify(config);
    const normalized = useMemo(() => normalizeDetailConfig(JSON.parse(configKey)), [configKey]);
    const tabs = useMemo(() => normalized.mode === 'devices'
        ? normalized.devices.map(device => ({ ...device, tabKey: detailDeviceKey(device) }))
        : normalized.groups.map(group => ({ ...group, tabKey: group.id })), [normalized]);
    const [selectedTab, setSelectedTab] = useState('');
    const tab = tabs.find(item => item.tabKey === selectedTab) || tabs[0];
    const tabKey = tab ? tab.tabKey : '';
    const [query, setQuery] = useState('');
    const [reload, setReload] = useState(0);
    const [interval, setIntervalSeconds] = useState(10);
    const [paused, setPaused] = useState(false);
    const [visible, setVisible] = useState(() => !document.hidden);
    const [statusFilter, setStatusFilter] = useState('all');
    const [staleMinutes, setStaleMinutes] = useState(5);
    const [now, setNow] = useState(Date.now);
    const [state, setState] = useState({ rows: [], loading: true, error: '', partial: false });
    const [historyTarget, setHistoryTarget] = useState(null);
    const [favorites, setFavorites] = useState(readDetailFavorites);
    const [favoritesOnly, setFavoritesOnly] = useState(false);
    const [exportState, setExportState] = useState(null);
    const [viewState, setViewState] = useState(readDetailView);
    const [showSettings, setShowSettings] = useState(false);
    const [cardFilterResetTick, setCardFilterResetTick] = useState(0);
    const [cardSubFiltered, setCardSubFiltered] = useState(false);
    const view = viewState.value;
    const alarmFirst = view.alarmFirst;
    const size = DETAIL_VIEW_SIZES[view.size];
    const hasColumn = key => view.columns.includes(key);
    const updateView = changes => {
        const value = normalizeDetailView({ ...view, ...changes });
        setViewState({ value, failed: !writeDetailView(value) });
        setExportState(null);
    };
    const chooseSort = sortBy => updateView({ sortBy, direction: view.sortBy === sortBy && view.direction === 'asc' ? 'desc' : 'asc' });
    const sortHeader = (key, label) => <th scope="col" data-column={key} aria-sort={view.sortBy === key ? view.direction === 'asc' ? 'ascending' : 'descending' : 'none'}>
        <button type="button" className="data-details-sort-header" onClick={() => chooseSort(key)}>{t('dataDetails.' + label)}<span aria-hidden="true">{view.sortBy === key ? view.direction === 'asc' ? ' ↑' : ' ↓' : ' ↕'}</span></button>
    </th>;

    useEffect(() => {
        const syncFavorites = event => {
            if (event.key === DETAIL_FAVORITES_KEY || event.key === null) setFavorites(readDetailFavorites());
            if (event.key === DETAIL_VIEW_KEY || event.key === null) { setViewState(readDetailView()); setExportState(null); }
        };
        window.addEventListener('storage', syncFavorites);
        return () => window.removeEventListener('storage', syncFavorites);
    }, []);

    const toggleFavorite = target => {
        const key = detailFavoriteKey(target);
        if (!key) return;
        const latest = readDetailFavorites();
        const keys = latest.failed ? favorites.keys : latest.keys;
        const next = keys.includes(key) ? keys.filter(item => item !== key) : [...keys, key];
        setFavorites(writeDetailFavorites(next) ? { keys: next, failed: false } : { ...favorites, failed: true });
    };

    useEffect(() => { setHistoryTarget(null); setExportState(null); }, [normalized, tabKey]);

    useEffect(() => {
        const handleVisibility = () => setVisible(!document.hidden);
        document.addEventListener('visibilitychange', handleVisibility);
        return () => document.removeEventListener('visibilitychange', handleVisibility);
    }, []);

    useEffect(() => {
        if (!visible) return undefined;
        // Keep freshness labels current even when network polling is paused.
        const timer = window.setInterval(() => setNow(Date.now()), 10000);
        return () => window.clearInterval(timer);
    }, [visible]);

    useEffect(() => {
        let active = true;
        setState(previous => previous.tabKey === tabKey
            ? { ...previous, loading: true, error: '' }
            : { rows: [], loading: true, error: '', partial: false, tabKey });
        if (!tab) {
            setState({ rows: [], loading: false, error: '', partial: false });
            return () => { active = false; };
        }
        loadDetailRows(normalized.mode, tab, request).then(result => {
            if (active) {
                const refreshedAt = Date.now();
                setNow(refreshedAt);
                setState({ ...result, tabKey, refreshedAt, loading: false, error: '' });
            }
        }).catch(() => {
            if (active) setState(previous => ({ ...previous, rows: [], deviceSummaries: [], loading: false, error: 'dataDetails.loadFailed', partial: false }));
        });
        return () => { active = false; };
    }, [normalized, tabKey, reload]); // The normalized configuration owns the tab data.

    useEffect(() => {
        if (paused || !visible || state.loading || !tabKey || historyTarget) return undefined;
        // Schedule after completion so slow responses cannot overlap.
        const timer = window.setTimeout(() => setReload(value => value + 1), interval * 1000);
        return () => window.clearTimeout(timer);
    }, [paused, visible, state.loading, interval, tabKey, reload, normalized, historyTarget]);

    const favoriteKeys = useMemo(() => new Set(favorites.keys), [favorites.keys]);
    const rows = useMemo(() => sortDetailRows(filterDetailRows(favoritesOnly ? state.rows.filter(row => favoriteKeys.has(detailFavoriteKey(row.history))) : state.rows, query, {
        status: statusFilter, staleAfterMs: staleMinutes * 60000, now,
    }), view, favoriteKeys, { alarmFirst, staleAfterMs: staleMinutes * 60000, now }), [state.rows, query, statusFilter, staleMinutes, now, alarmFirst, favoritesOnly, favoriteKeys, view]);

    const smartModel = useMemo(() => buildSmartCardModel(rows, {
        favoriteKeys,
        now,
        staleAfterMs: staleMinutes * 60000,
        alarmFirst,
        favoritesFirst: view.favoritesFirst,
    }), [rows, favoriteKeys, now, staleMinutes, alarmFirst, view.favoritesFirst]);

    const totalSummaryModel = useMemo(() => buildSmartCardModel(state.rows, {
        favoriteKeys,
        now,
        staleAfterMs: staleMinutes * 60000,
        alarmFirst: true,
        favoritesFirst: false,
    }), [state.rows, favoriteKeys, now, staleMinutes]);

    const exportDetails = () => {
        try {
            const exportedAt = new Date();
            downloadCsv(exportFilename('details', tab.name, exportedAt), createDetailsCsv(rows, { now, staleAfterMs: staleMinutes * 60000, exportedAt: exportedAt.getTime(), view }));
            setExportState({ count: rows.length, failed: false });
        } catch (error) { setExportState({ failed: true }); }
    };
    const summaries = state.deviceSummaries || [];
    const overview = tab && summaries.find(item => detailDeviceKey(item) === tabKey);
    const repeatedNames = useMemo(() => {
        const counts = new Map();
        state.rows.forEach(row => counts.set(row.name, (counts.get(row.name) || 0) + 1));
        return counts;
    }, [state.rows]);

    const emptyKey = query.trim() || statusFilter !== 'all' || favoritesOnly ? 'dataDetails.noMatches' : 'dataDetails.noData';
    const activeAlarmCount = overview && overview.alarmCount != null ? overview.alarmCount : totalSummaryModel.summary.alarmCount;
    const isAllParametersSelected = statusFilter === 'all' && !favoritesOnly && !(view.layout === 'cards' && cardSubFiltered);
    const showAllParameters = () => {
        setStatusFilter('all');
        setFavoritesOnly(false);
        setCardSubFiltered(false);
        setCardFilterResetTick(value => value + 1);
    };
    const toggleAlarmFilter = () => setStatusFilter(current => (current === 'alarm' ? 'all' : 'alarm'));

    return <Modal open centered title={t('dataDetails.title')} footer={null} onCancel={onClose}
        width={size.width} className={'data-details-dialog ' + appearance.className} style={appearance.style} wrapClassName="data-details-wrap" zIndex={2000}>
        <div className="data-details-panel data-details-view" style={{ fontSize: view.fontSize, '--detail-font-size': `${view.fontSize}px`, '--detail-table-height': `${size.tableHeight}px` }} onWheel={event => event.stopPropagation()} onKeyDown={event => { if (event.key !== 'Escape') event.stopPropagation(); }}>
            <div className="data-details-topbar">
                <div className="data-details-tabs" role="tablist" aria-label={t(normalized.mode === 'devices' ? 'dataDetails.devices' : 'dataDetails.groups')}>
                    {tabs.map((item, index) => <button type="button" role="tab" aria-selected={item.tabKey === tabKey}
                        key={item.tabKey} onClick={() => { setQuery(''); setSelectedTab(item.tabKey); }}
                        onKeyDown={event => {
                            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                            event.preventDefault();
                            const next = (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
                            setQuery(''); setSelectedTab(tabs[next].tabKey);
                            event.currentTarget.parentNode.children[next].focus();
                        }}>{item.name}{normalized.mode === 'devices' && summaries.some(summary => detailDeviceKey(summary) === item.tabKey && summary.alarmCount > 0)
                            && <span className="data-details-tab-count" aria-label={t('dataDetails.alarmCount')}>{summaries.find(summary => detailDeviceKey(summary) === item.tabKey).alarmCount}</span>}</button>)}
                </div>
                <div className="data-details-layout-switch" role="group" aria-label={t('dataDetails.layout')}>
                    <button type="button" className="data-details-layout-btn" data-layout="cards" aria-pressed={view.layout === 'cards'}
                        onClick={() => updateView({ layout: 'cards' })}>{t('dataDetails.views.cards')}</button>
                    <button type="button" className="data-details-layout-btn" data-layout="table" aria-pressed={view.layout === 'table'}
                        onClick={() => updateView({ layout: 'table' })}>{t('dataDetails.views.table')}</button>
                </div>
            </div>

            {normalized.mode === 'devices' ? <div className="data-details-overview">
                <div className="data-details-ribbon-chip"><span>{t('dataDetails.deviceState')}</span><strong className={`data-details-online-${overview ? overview.online : 'unknown'}`}>{t('dataDetails.onlineLabels.' + (overview ? overview.online : 'unknown'))}</strong></div>
                <div className={`data-details-ribbon-chip data-details-ribbon-action data-details-ribbon-all${isAllParametersSelected ? ' is-selected' : ''}`}
                    onClick={showAllParameters} role="button" tabIndex={0} aria-pressed={isAllParametersSelected}
                    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); showAllParameters(); } }}>
                    <span>{t('dataDetails.parameterCount')}</span>
                    <strong>{overview ? overview.parameterCount : (state.rows.length || '—')}</strong>
                </div>
                <div className={`data-details-ribbon-chip data-details-ribbon-alarm${activeAlarmCount > 0 ? ' has-alarms' : ''}${statusFilter === 'alarm' ? ' is-selected' : ''}`}
                    onClick={toggleAlarmFilter} role="button" tabIndex={0} aria-pressed={statusFilter === 'alarm'}
                    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleAlarmFilter(); } }}>
                    <span>{t('dataDetails.alarmCount')}</span>
                    <strong className={overview && overview.alarmCount > 0 ? 'data-details-online-offline' : ''}>{overview && overview.alarmCount != null ? overview.alarmCount : '—'}</strong>
                </div>
                {totalSummaryModel.summary.switchSummary && <div className="data-details-ribbon-chip">
                    <span>{t('dataDetails.switchClosed')}</span>
                    <strong className="data-details-ribbon-info">{totalSummaryModel.summary.switchSummary.closed} / {totalSummaryModel.summary.switchSummary.total}</strong>
                </div>}
                {totalSummaryModel.summary.peakLoad && <div className="data-details-ribbon-chip data-details-ribbon-peak">
                    <span>{t('dataDetails.peakLoad')}</span>
                    <strong className={totalSummaryModel.summary.peakLoad.numericValue >= 85 ? 'data-details-online-offline' : totalSummaryModel.summary.peakLoad.numericValue >= 70 ? 'data-details-ribbon-warn' : 'data-details-online-online'}>
                        {totalSummaryModel.summary.peakLoad.name} · {formatDetailValue(totalSummaryModel.summary.peakLoad.value, view.decimals)}{totalSummaryModel.summary.peakLoad.unit}
                    </strong>
                </div>}
            </div> : state.rows.length > 0 && <div className="data-details-overview data-details-overview-params">
                <div className={`data-details-ribbon-chip data-details-ribbon-action data-details-ribbon-all${isAllParametersSelected ? ' is-selected' : ''}`}
                    onClick={showAllParameters} role="button" tabIndex={0} aria-pressed={isAllParametersSelected}
                    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); showAllParameters(); } }}>
                    <span>{t('dataDetails.parameterCount')}</span>
                    <strong>{state.rows.length}</strong>
                </div>
                <div className={`data-details-ribbon-chip data-details-ribbon-alarm${activeAlarmCount > 0 ? ' has-alarms' : ''}${statusFilter === 'alarm' ? ' is-selected' : ''}`}
                    onClick={toggleAlarmFilter} role="button" tabIndex={0} aria-pressed={statusFilter === 'alarm'}
                    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleAlarmFilter(); } }}>
                    <span>{t('dataDetails.alarmCount')}</span>
                    <strong className={activeAlarmCount > 0 ? 'data-details-online-offline' : ''}>{activeAlarmCount}</strong>
                </div>
                {totalSummaryModel.summary.peakLoad && <div className="data-details-ribbon-chip data-details-ribbon-peak">
                    <span>{t('dataDetails.peakLoad')}</span>
                    <strong className={totalSummaryModel.summary.peakLoad.numericValue >= 85 ? 'data-details-online-offline' : totalSummaryModel.summary.peakLoad.numericValue >= 70 ? 'data-details-ribbon-warn' : 'data-details-online-online'}>
                        {totalSummaryModel.summary.peakLoad.name} · {formatDetailValue(totalSummaryModel.summary.peakLoad.value, view.decimals)}{totalSummaryModel.summary.peakLoad.unit}
                    </strong>
                </div>}
            </div>}

            <div className="data-details-tools">
                <input type="search" aria-label={t('dataDetails.search')} placeholder={t('dataDetails.search')}
                    value={query} onChange={event => setQuery(event.target.value)} />
                <button type="button" className="data-details-refresh" disabled={state.loading || !tab}
                    onClick={() => setReload(value => value + 1)}>↻ {t(state.loading ? 'dataDetails.refreshing' : 'dataDetails.refresh')}</button>
                <button type="button" className="data-details-refresh data-details-export" disabled={state.loading || !rows.length} title={t('dataDetails.export.currentHint')}
                    onClick={exportDetails}>{t('dataDetails.export.current')}</button>
                <button type="button" className="data-details-settings-toggle" aria-expanded={showSettings} aria-controls="data-details-display-settings" onClick={() => setShowSettings(value => !value)}>{t('dataDetails.display.title')}</button>
            </div>
            {showSettings && <DataDetailsDisplaySettings value={view} mode={normalized.mode} onChange={updateView} onReset={() => updateView(DEFAULT_DETAIL_VIEW)} />}
            <div className="data-details-controls">
                <label>{t('dataDetails.autoRefresh')}<select className="data-details-interval" value={interval} onChange={event => setIntervalSeconds(Number(event.target.value))}>
                    {[5, 10, 30].map(seconds => <option key={seconds} value={seconds}>{t('dataDetails.seconds').replace('{seconds}', String(seconds))}</option>)}
                </select></label>
                <button type="button" className="data-details-pause" onClick={() => setPaused(value => !value)}>{t(paused ? 'dataDetails.resume' : 'dataDetails.pause')}</button>
                <label>{t('dataDetails.statusFilter')}<select className="data-details-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
                    {['all', 'alarm', 'noData', 'stale'].map(value => <option key={value} value={value}>{t(value === 'all' ? 'dataDetails.all' : 'dataDetails.statusLabels.' + value)}</option>)}
                </select></label>
                <label className="data-details-alarm-first"><input type="checkbox" checked={alarmFirst} onChange={event => updateView({ alarmFirst: event.target.checked })} />{t('dataDetails.alarmFirst')}</label>
                <label className="data-details-favorites-only"><input type="checkbox" checked={favoritesOnly} onChange={event => setFavoritesOnly(event.target.checked)} />{t('dataDetails.favorites.only')}</label>
                <label className="data-details-favorites-first"><input type="checkbox" checked={view.favoritesFirst} onChange={event => updateView({ favoritesFirst: event.target.checked })} />{t('dataDetails.display.favoritesFirst')}</label>
            </div>
            <div className="data-details-meta-strip">
                <div className="data-details-sort-controls">
                    <label>{t('dataDetails.display.sortBy')}<select className="data-details-sort-by" value={view.sortBy} onChange={event => updateView({ sortBy: event.target.value })}>
                        {['none', 'name', 'value', 'status'].map(key => <option key={key} value={key}>{t('dataDetails.display.sortFields.' + key)}</option>)}
                    </select></label>
                    <label>{t('dataDetails.display.direction')}<select className="data-details-sort-direction" value={view.direction} disabled={view.sortBy === 'none'} onChange={event => updateView({ direction: event.target.value })}>
                        <option value="asc">{t('dataDetails.display.ascending')}</option><option value="desc">{t('dataDetails.display.descending')}</option>
                    </select></label>
                    <span className="data-details-sort-hint">{t(view.sortBy === 'status' ? 'dataDetails.display.statusOrder' : 'dataDetails.display.pinOrder')}</span>
                </div>
                <div className="data-details-freshness">
                    <span className="data-details-last-refresh">{t('dataDetails.lastRefresh')}：{state.refreshedAt ? formatTime(state.refreshedAt) : '—'}</span>
                    <label>{t('dataDetails.staleAfter')}<select value={staleMinutes} onChange={event => { setNow(Date.now()); setStaleMinutes(Number(event.target.value)); }}>
                        {[1, 5, 10, 30].map(minutes => <option key={minutes} value={minutes}>{t('dataDetails.minutes').replace('{minutes}', String(minutes))}</option>)}
                    </select></label>
                </div>
            </div>
            {state.partial && <p className="data-details-notice" role="status">{t('dataDetails.partial')}</p>}
            {state.error && <p className="data-details-error" role="alert">{t(state.error)}</p>}
            {favorites.failed && <p className="data-details-error" role="alert">{t('dataDetails.favorites.saveFailed')}</p>}
            {viewState.failed && <p className="data-details-error" role="alert">{t('dataDetails.display.saveFailed')}</p>}
            {exportState && <p className={exportState.failed ? 'data-details-error' : 'data-details-notice'} role={exportState.failed ? 'alert' : 'status'}>{t(exportState.failed ? 'dataDetails.export.failed' : 'dataDetails.export.generated').replace('{count}', String(exportState.count))}</p>}

            {view.layout === 'cards' ? <DataDetailsCardView
                model={smartModel}
                rowsCount={rows.length}
                view={view}
                favoriteKeys={favoriteKeys}
                onToggleFavorite={toggleFavorite}
                onOpenHistory={setHistoryTarget}
                loading={state.loading}
                hasError={Boolean(state.error)}
                emptyKey={emptyKey}
                tabName={tab ? tab.name : ''}
                resetTick={cardFilterResetTick}
                onSubFilterChange={setCardSubFiltered}
            /> : <div className="data-details-table-scroll" role="tabpanel" aria-label={tab ? tab.name : t('dataDetails.title')} aria-busy={state.loading}>
                <table className="data-details-table">
                    <thead><tr>
                        <th scope="col" className="data-details-favorite-cell">{t('dataDetails.favorites.title')}</th>
                        {sortHeader('name', 'dataName')}
                        {normalized.mode === 'parameters' && hasColumn('deviceName') && <th scope="col" data-column="deviceName">{t('dataDetails.deviceName')}</th>}
                        {hasColumn('value') && sortHeader('value', 'value')}
                        {hasColumn('unit') && <th scope="col" data-column="unit">{t('dataDetails.unit')}</th>}
                        {hasColumn('status') && sortHeader('status', 'status')}
                        {hasColumn('updatedAt') && <th scope="col" data-column="updatedAt">{t('dataDetails.dataUpdatedAt')}</th>}
                    </tr></thead>
                    <tbody>{rows.map(row => <tr key={row.id}>
                        <td className="data-details-favorite-cell"><button type="button" className="data-details-favorite" disabled={!detailFavoriteKey(row.history)} aria-pressed={favoriteKeys.has(detailFavoriteKey(row.history))}
                            title={t(favoriteKeys.has(detailFavoriteKey(row.history)) ? 'dataDetails.favorites.remove' : 'dataDetails.favorites.add').replace('{name}', row.name)}
                            aria-label={t(favoriteKeys.has(detailFavoriteKey(row.history)) ? 'dataDetails.favorites.remove' : 'dataDetails.favorites.add').replace('{name}', row.name)}
                            onClick={() => toggleFavorite(row.history)}>{favoriteKeys.has(detailFavoriteKey(row.history)) ? '★' : '☆'}</button></td>
                        <td>{row.history ? <button type="button" className="data-details-history-open" onClick={() => setHistoryTarget(row.history)} aria-label={t('dataDetails.history.openFor').replace('{name}', row.name)}>{row.name}<small>{t('dataDetails.history.title')}</small></button> : row.name}
                            {row.cmdtype && repeatedNames.get(row.name) > 1 && <small className="data-details-command">{row.cmdtype}</small>}</td>
                        {normalized.mode === 'parameters' && hasColumn('deviceName') && <td>{row.deviceName || t('dataDetails.customParameter')}</td>}
                        {hasColumn('value') && <td className="data-details-value">{row.history ? <button type="button" className="data-details-history-open data-details-value-history" onClick={() => setHistoryTarget(row.history)}
                            title={t('dataDetails.history.openValueFor').replace('{name}', row.name)} aria-label={t('dataDetails.history.openValueFor').replace('{name}', row.name)}>{formatDetailValue(row.value, view.decimals)}</button> : formatDetailValue(row.value, view.decimals)}</td>}
                        {hasColumn('unit') && <td>{row.unit || '—'}</td>}
                        {hasColumn('status') && <td><span className={`data-details-status data-details-status-${row.status}`}><i />{t('dataDetails.statusLabels.' + row.status)}</span>
                            {isDetailRowStale(row, now, staleMinutes * 60000) && <span className="data-details-status data-details-status-stale">{t('dataDetails.statusLabels.stale')}</span>}</td>}
                        {hasColumn('updatedAt') && <td className="data-details-time">{formatTime(row.updatedAt)}</td>}
                    </tr>)}</tbody>
                </table>
                {!state.error && !rows.length && <div className="data-details-empty" role="status">{t(state.loading ? 'dataDetails.loading' : emptyKey)}</div>}
            </div>}
            <div className="data-details-footer">
                <span>{t('dataDetails.filteredCount').replace('{count}', String(rows.length)).replace('{total}', String(state.rows.length))}</span>
                <span>{t('dataDetails.clickHistoryHint')} · {t('dataDetails.scrollHint')}</span>
            </div>
            {historyTarget && <DataDetailsHistoryDialog target={historyTarget} view={view} backgroundColor={backgroundColor} onClose={() => setHistoryTarget(null)} />}
        </div>
    </Modal>;
}
