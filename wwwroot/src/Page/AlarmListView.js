import React, { useEffect, useMemo, useState } from 'react';
import { t } from '../i18n';
import { loadAlarmCatalog } from './alarmListCatalog';
import { alarmDeviceId, filterAlarmListRows, normalizeAlarmListScope } from './alarmListScope';
import './AlarmListScope.css';
import AlarmDetailsDialog from './AlarmDetailsDialog';
import { alarmDeviceName, normalizeAlarmDetails } from './alarmDetails';
import { useAlarmListPlayback } from './alarmListPlayback';
import './AlarmListPlayback.css';
import AlarmListTools from './AlarmListTools';
import { normalizeAlarmListTools, selectAlarmListRows } from './alarmListQuery';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';

const EMPTY_CATALOG = {};

export default function AlarmListView({ attrs = {}, scope: value, playback, tools, backgroundColor }) {
    const scope = normalizeAlarmListScope(value);
    const sourceHost = scope.sourceHost || '';
    const needsAreas = scope.areaIds.length > 0;
    const [metadata, setMetadata] = useState({ host: null, catalog: {}, loading: false, failed: false });
    const [reload, setReload] = useState(0);
    const [details, setDetails] = useState(null);
    const settings = normalizeAlarmListTools(tools);
    const needsDeviceNames = useMemo(() => Array.isArray(attrs.data) &&
        attrs.data.some(row => row && alarmDeviceId(row) && !alarmDeviceName(row)), [attrs.data]);
    const needsMetadata = needsAreas || needsDeviceNames || Boolean(details) || settings.quickFilter;
    useEffect(() => {
        if (!details) return undefined;
        // Refresh can remove the focused button; keep Escape available on the preview body.
        const closeOnEscape = event => {
            if (event.key !== 'Escape') return;
            event.stopPropagation(); setDetails(null);
        };
        document.addEventListener('keydown', closeOnEscape, true);
        return () => document.removeEventListener('keydown', closeOnEscape, true);
    }, [details]);
    useEffect(() => {
        if (!needsMetadata) return undefined;
        let active = true, busy = false;
        setMetadata(previous => ({ host: sourceHost, catalog: previous.host === sourceHost ? previous.catalog : {}, loading: true, failed: false }));
        const update = () => {
            if (busy) return;
            busy = true;
            loadAlarmCatalog(sourceHost, { force: reload > 0 }).then(catalog => {
                if (active) setMetadata({ host: sourceHost, catalog, loading: false, failed: catalog.partial });
            }).catch(() => {
                if (active) setMetadata(previous => ({ ...previous, loading: false, failed: true }));
            }).finally(() => { busy = false; });
        };
        update();
        const timer = setInterval(() => {
            if (isFrameActive()) update();
        }, 30000);
        const unsubscribeActivity = subscribeFrameActivity((frameActive) => {
            if (frameActive && active) update();
        });
        return () => { active = false; clearInterval(timer); unsubscribeActivity(); };
    }, [sourceHost, needsMetadata, reload]);
    const current = metadata.host === sourceHost ? metadata : { catalog: EMPTY_CATALOG, loading: needsMetadata, failed: false };
    const deviceNames = useMemo(() => new Map((current.catalog.devices || [])
        .map(device => [String(device.id), device.name])), [current.catalog]);
    const deviceText = row => {
        const id = alarmDeviceId(row);
        return alarmDeviceName(row, deviceNames.get(id)) || id || '\u2014';
    };
    const scopeKey = JSON.stringify({ sourceHost, areaIds: scope.areaIds, deviceIds: scope.deviceIds });
    const toolsKey = JSON.stringify([scopeKey, settings.quickFilter, settings.severeFirst]);
    const [temporary, setTemporary] = useState(null);
    useEffect(() => { setTemporary(null); }, [toolsKey]);
    const filters = temporary && temporary.key === toolsKey ? temporary : { key: toolsKey, query: '', level: '', severeFirst: settings.severeFirst };
    const changeFilters = update => setTemporary({ ...filters, ...update });
    const filterKey = JSON.stringify([filters.query, filters.level, filters.severeFirst]);
    const scopedRows = useMemo(() => filterAlarmListRows(attrs.data, JSON.parse(scopeKey), current.catalog), [attrs.data, scopeKey, current.catalog]);
    const liveRows = useMemo(() => selectAlarmListRows(scopedRows, current.catalog, {
        query: filters.query, level: filters.level, severeFirst: filters.severeFirst,
    }), [scopedRows, current.catalog, filters.query, filters.level, filters.severeFirst]);
    const { rows, viewportRef, pending, events } = useAlarmListPlayback(liveRows, playback, toolsKey + filterKey, Boolean(details));
    const openDetails = (event, row) => {
        event.stopPropagation();
        if (event.button && event.button !== 0) return;
        setDetails({ initialRow: row ? normalizeAlarmDetails([row])[0].key : '' });
    };
    const openWithKeyboard = event => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); openDetails(event); }
    };
    const isFilteredEmpty = Boolean(filters.query.trim() || filters.level);
    const showNormalEmpty = !rows.length && !(needsAreas && current.loading) && !isFilteredEmpty && (settings.compactCard || Boolean(settings.emptyNormalText));
    const normalEmptyLabel = settings.emptyNormalText || t('alarmListTools.emptyNormalDefault');
    return <><div className={'alarmList alarm-list-playback' + (settings.quickFilter ? ' alarm-list-has-tools' : '') + (settings.compactCard ? ' alarm-list-compact' : '')}
        role={settings.quickFilter ? 'group' : 'button'} tabIndex={settings.quickFilter ? undefined : 0}
        aria-label={t(settings.quickFilter ? 'alarmDetails.title' : 'alarmDetails.open')} aria-haspopup={settings.quickFilter ? undefined : 'dialog'}
        {...events}
        onClick={event => openDetails(event)} onKeyDown={settings.quickFilter ? undefined : openWithKeyboard}
        style={{ width: attrs.width, height: attrs.height, backgroundColor: 'transparent' }}>
        {settings.showCountBadge && (
            <span className={'alarm-list-count-badge ' + (liveRows.length > 0 ? 'is-alert' : 'is-normal')}>
                {liveRows.length > 0
                    ? t('alarmListTools.badgeCount').replace('{count}', String(liveRows.length))
                    : t('alarmListTools.badgeNormal')}
            </span>
        )}
        {settings.quickFilter && <AlarmListTools filters={filters} onChange={changeFilters} count={liveRows.length} appearance={settings} />}
        <div className="alarm-list-viewport" ref={viewportRef} role={settings.quickFilter ? 'button' : undefined}
            tabIndex={settings.quickFilter ? 0 : undefined} aria-label={settings.quickFilter ? t('alarmDetails.open') : undefined}
            aria-haspopup={settings.quickFilter ? 'dialog' : undefined} onKeyDown={settings.quickFilter ? openWithKeyboard : undefined}>
            {settings.compactCard ? (
                <div className="alarm-list-compact-list" style={{ fontSize: attrs.tbodySize || 12 }}>
                    {rows.length ? rows.map((row, index) => {
                        const device = deviceText(row);
                        return <div key={index} className={'alarm-list-compact-item ' + (row.colorName || '')} onClick={event => openDetails(event, row)}>
                            <span className="alarm-list-compact-device" title={device}>{device}</span>
                            <span className="alarm-list-compact-name" title={row.AlarmName}>{row.AlarmName}</span>
                            <span className="alarm-list-compact-meta">
                                {row.LevelName && <span className="alarm-list-compact-level">{row.LevelName}</span>}
                                {row.AlarmTime && <span>{String(row.AlarmTime).slice(-8)}</span>}
                            </span>
                        </div>;
                    }) : showNormalEmpty ? (
                        <div className="alarm-list-normal-empty">
                            <span className="alarm-list-normal-dot" />
                            <span>{normalEmptyLabel}</span>
                        </div>
                    ) : (
                        <div style={{ textAlign: 'center', padding: 12, color: attrs.tbodyColor || attrs.theadColor }}>
                            {t(needsAreas && current.loading ? 'alarmListFilter.loading' : 'alarmListTools.noMatches')}
                        </div>
                    )}
                </div>
            ) : (
                <table>
                    <thead style={{ fontSize: attrs.theadSize, color: attrs.theadColor, lineHeight: attrs.theadlineHeight, backgroundColor: attrs.theadbgColor }}>
                        <tr style={{ backgroundImage: attrs.theadbgColor ? 'none' : undefined }}>
                            <th scope="col">{t('alarmDetails.alarmDevice')}</th><th scope="col">{t('auto.k0214')}</th>
                            <th scope="col">{t('auto.k0215')}</th><th scope="col">{t('auto.k0216')}</th>
                        </tr>
                    </thead>
                    <tbody style={{ fontSize: attrs.tbodySize, lineHeight: attrs.lineHeight }}>
                        {(needsAreas || settings.quickFilter) && current.failed && <tr className="alarmList-scope-error"><td colSpan={4} role="alert"
                            style={{ color: attrs.tbodyColor || attrs.theadColor, textAlign: 'center' }}>
                            {t('alarmListFilter.loadFailed')}<button type="button" className="alarm-list-catalog-retry"
                                onClick={event => { event.stopPropagation(); setReload(reload + 1); }}>{t('alarmListFilter.retry')}</button>
                        </td></tr>}
                        {rows.length ? rows.map((row, index) => {
                            const device = deviceText(row);
                            return <tr key={index} className={'alarm-list-row ' + (row.colorName || '')} onClick={event => openDetails(event, row)}>
                                <td title={device}>{device}</td><td className="alarm-list-event" title={row.AlarmName}>{row.AlarmName}</td>
                                <td title={row.LevelName}>{row.LevelName}</td><td title={row.AlarmTime}>{row.AlarmTime}</td>
                            </tr>;
                        }) : showNormalEmpty ? <tr className="alarmList-empty"><td colSpan={4}>
                            <div className="alarm-list-normal-empty">
                                <span className="alarm-list-normal-dot" />
                                <span>{normalEmptyLabel}</span>
                            </div>
                        </td></tr> : <tr className="alarmList-empty"><td colSpan={4}
                            style={{ textAlign: 'center', color: attrs.tbodyColor || attrs.theadColor }}>
                            {t(needsAreas && current.loading ? 'alarmListFilter.loading' : isFilteredEmpty ? 'alarmListTools.noMatches' : 'chart.noData')}
                        </td></tr>}
                    </tbody>
                </table>
            )}
        </div>
        {pending > 0 && <span className="alarm-list-pending" role="status">{t('alarmListPlayback.pending').replace('{count}', String(pending))}</span>}
    </div>{details && <AlarmDetailsDialog key={JSON.stringify(scope)} rawRows={attrs.data} scope={scope} catalog={current.catalog} backgroundColor={backgroundColor}
        metadataLoading={current.loading} metadataFailed={current.failed} initialRow={details.initialRow} initialFilters={filters}
        onReloadCatalog={() => setReload(value => value + 1)} onClose={() => setDetails(null)} />}</>;
}
