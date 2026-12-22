import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import httpsend from '../Assets/httpsend';
import { filterAlarmListRows } from './alarmListScope';
import { normalizeAlarmDetails, filterAlarmDetails, createAlarmDetailsCsv, alarmDetailsTableColumns } from './alarmDetails';
import { downloadCsv, exportFilename } from './dataDetailsExport';
import './AlarmDetails.css';
import { prioritizeSevereAlarms } from './alarmListQuery';
import { popupAppearanceProps } from './popupAppearance';

const label = key => t('alarmDetails.' + key);
const display = value => value === '' ? '—' : value;
const PAGE_SIZE = 20;

export default function AlarmDetailsDialog({ rawRows, scope, catalog, metadataLoading, metadataFailed, onReloadCatalog, initialRow, initialFilters = {}, onClose, backgroundColor }) {
    const appearance = popupAppearanceProps(backgroundColor);
    const [query, setQuery] = useState(initialFilters.query || ''), [level, setLevel] = useState(initialFilters.level || ''), [deviceId, setDeviceId] = useState('');
    const [severeFirst, setSevereFirst] = useState(Boolean(initialFilters.severeFirst));
    const [selected, setSelected] = useState(initialRow || ''), [page, setPage] = useState(1);
    const [snapshot, setSnapshot] = useState(null), [loading, setLoading] = useState(false), [error, setError] = useState('');
    const [exportState, setExportState] = useState('');
    const alive = useRef(false), busy = useRef(false);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const currentRows = snapshot && snapshot.input === rawRows ? snapshot.rows : rawRows;
    const rows = useMemo(() => normalizeAlarmDetails(filterAlarmListRows(currentRows, scope, catalog), catalog), [currentRows, scope, catalog]);
    const filtered = useMemo(() => prioritizeSevereAlarms(filterAlarmDetails(rows, { query, level, deviceId }), severeFirst), [rows, query, level, deviceId, severeFirst]);
    const devices = useMemo(() => Array.from(new Map(rows.filter(row => row.deviceId).map(row => [row.deviceId, row.deviceName])).entries()), [rows]);
    const selectedRow = filtered.find(row => row.key === selected) || filtered[0];
    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)), currentPage = Math.min(page, pageCount);
    const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const levels = ['5', '4', '3', '2', '1'];
    const scopeNames = (ids, saved, items) => ids.map(id => (items || []).find(item => String(item.id) === id) || (saved || []).find(item => String(item.id) === id) || { name: id }).map(item => item.name).join('、');
    const scopeText = [scope.areaIds.length ? scopeNames(scope.areaIds, scope.areas, catalog.areas) : t('alarmListFilter.allAreas'),
        scope.deviceIds.length ? scopeNames(scope.deviceIds, scope.devices, catalog.devices) : t('alarmListFilter.allDevices')].join(' / ');
    const refresh = async () => {
        if (busy.current) return;
        busy.current = true; setLoading(true); setError(''); setExportState(''); onReloadCatalog();
        try {
            const response = await httpsend.getDataFrom(scope.sourceHost || '', 'GetAlarmListKey', { type: '1', ComboBox: 'all' });
            if (!response || response.code !== 100 || !Array.isArray(response.data)) throw new Error('Invalid alarm response');
            if (alive.current) setSnapshot({ input: rawRows, rows: response.data });
        } catch (failure) { if (alive.current) setError('refreshFailed'); }
        finally { busy.current = false; if (alive.current) setLoading(false); }
    };
    const exportRows = () => {
        try {
            downloadCsv(exportFilename('alarms', label('title')), createAlarmDetailsCsv(filtered)); setExportState('exported');
        } catch (failure) { setExportState('exportFailed'); }
    };
    const changeFilter = setter => event => { setter(event.target.value); setPage(1); setExportState(''); };
    return <Modal open centered title={label('title')} footer={null} onCancel={onClose} width={1200}
        className={'alarm-details-dialog ' + appearance.className} style={appearance.style} zIndex={2100} maskClosable={false}>
        <div className="alarm-details-panel" onClick={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}
            onKeyDown={event => { if (event.key !== 'Escape') event.stopPropagation(); }}>
            <div className="alarm-details-context"><span>{label('scope')}{scopeText}</span><span>{label('liveHint')}</span></div>
            <div className="alarm-details-summary">
                <div><span>{label('total')}</span><strong>{rows.length}</strong></div>
                {levels.map(value => <div key={value} className={'alarm-details-level-' + value}><span>{t('auto.k060' + (Number(value) + 1))}</span><strong>{rows.filter(row => row.level === value).length}</strong></div>)}
            </div>
            <div className="alarm-details-tools">
                <label>{label('levelName')}<select className="alarm-details-level-filter" value={level} onChange={changeFilter(setLevel)}>
                    <option value="">{label('allLevels')}</option>{levels.map(value => <option key={value} value={value}>{t('auto.k060' + (Number(value) + 1))}</option>)}
                </select></label>
                <label>{label('deviceName')}<select value={deviceId} onChange={changeFilter(setDeviceId)}>
                    <option value="">{t('alarmListFilter.allDevices')}</option>{devices.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
                </select></label>
                <input type="search" value={query} aria-label={label('search')} placeholder={label('search')} onChange={changeFilter(setQuery)} />
                <button type="button" className="alarm-details-priority" aria-pressed={severeFirst}
                    onClick={() => { setSevereFirst(!severeFirst); setPage(1); setExportState(''); }}>{t('alarmListTools.severeFirst')}</button>
                <button type="button" className="alarm-details-refresh" disabled={loading} onClick={refresh}>{label(loading ? 'refreshing' : 'refresh')}</button>
                <button type="button" className="alarm-details-export" disabled={loading || !filtered.length} onClick={exportRows}>{label('export')}</button>
            </div>
            {metadataLoading && <p role="status">{t('alarmListFilter.loading')}</p>}
            {metadataFailed && <p role="alert">{t('alarmListFilter.loadFailed')}<button type="button" onClick={onReloadCatalog}>{t('alarmListFilter.retry')}</button></p>}
            {error && <p role="alert">{label(error)}</p>}
            {exportState && <p role={exportState === 'exportFailed' ? 'alert' : 'status'}>{label(exportState)}</p>}
            <div className="alarm-details-scroll">
                <table className="alarm-details-table"><thead><tr>{alarmDetailsTableColumns.map(key =>
                    <th key={key} scope="col">{label(key === 'deviceName' ? 'alarmDevice' : key)}</th>)}</tr></thead>
                    <tbody>{pageRows.length ? pageRows.map((row, index) => <tr key={row.key + ':' + index} aria-selected={selectedRow && row.key === selectedRow.key} onClick={() => setSelected(row.key)}>
                        <td title={row.deviceName}>{display(row.deviceName)}</td>
                        <td><button type="button" onClick={() => setSelected(row.key)} title={row.name}>{display(row.name)}</button></td>
                        <td><span className={'alarm-details-badge alarm-details-level-' + row.level}>{display(row.levelName)}</span></td>
                        <td>{display(row.areaName)}</td><td>{display(row.time)}</td>
                    </tr>) : <tr><td colSpan={alarmDetailsTableColumns.length} className="alarm-details-empty">{t('chart.noData')}</td></tr>}</tbody>
                </table>
            </div>
            <div className="alarm-details-pagination"><span>{label('matching').replace('{count}', String(filtered.length))}</span>
                <button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>{label('previous')}</button><span>{currentPage} / {pageCount}</span>
                <button type="button" className="alarm-details-next" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>{label('next')}</button>
            </div>
            {selectedRow && <section className="alarm-details-selected" aria-label={label('selected')}>
                <h3>{label('selected')}<span className={'alarm-details-badge alarm-details-level-' + selectedRow.level}>{display(selectedRow.levelName)}</span></h3>
                <dl>{['areaName', 'deviceName', 'time', 'value', 'threshold', 'deviceId'].map(key => <div key={key} data-field={key}><dt>{label(key)}</dt><dd>{display(selectedRow[key])}{key === 'value' && selectedRow.value !== '' ? selectedRow.unit : ''}</dd></div>)}</dl>
                <div className="alarm-details-content"><span>{label('content')}</span><p>{display(selectedRow.content)}</p></div>
            </section>}
        </div>
    </Modal>;
}
