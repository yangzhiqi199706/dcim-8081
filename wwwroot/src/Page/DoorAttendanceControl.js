import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import {
    ATTENDANCE_PAGE_SIZE,
    DOOR_EVENT_FILTERS,
    describeDoorEvent,
    filterDoorEvents,
    normalizeAttendance,
    validAttendanceDates,
} from './doorAttendance';
import { attendanceSession, readAttendance } from './doorAttendanceApi';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import './DoorAttendance.css';

export const attendanceText = key => t('doorAttendance.' + key);

export function useAttendanceSession() {
    const [value, setValue] = useState(attendanceSession);
    useEffect(() => {
        const update = () => setValue(attendanceSession());
        const timer = setInterval(() => {
            if (isFrameActive()) update();
        }, 1000);
        const unsubscribeActivity = subscribeFrameActivity((active) => {
            if (active) update();
        });
        window.addEventListener('storage', update);
        window.addEventListener('focus', update);
        return () => {
            clearInterval(timer);
            unsubscribeActivity();
            window.removeEventListener('storage', update);
            window.removeEventListener('focus', update);
        };
    }, []);
    return value === attendanceSession() ? value : '';
}

function useRecords(query, token, refreshSeconds = 0) {
    const key = query && JSON.stringify(query);
    const [state, setState] = useState(null);
    const [reload, setReload] = useState(0);
    useEffect(() => {
        if (!key || !token) return undefined;
        let stopped = false;
        let timer;
        let unsubscribeResume = null;
        const controller = new AbortController();
        const clearResume = () => {
            if (unsubscribeResume) {
                unsubscribeResume();
                unsubscribeResume = null;
            }
        };
        const waitForActive = () => {
            clearResume();
            unsubscribeResume = subscribeFrameActivity((active) => {
                if (!stopped && active) {
                    clearResume();
                    void request();
                }
            });
        };
        const request = async () => {
            try {
                const data = await readAttendance('records', JSON.parse(key), token, controller.signal);
                if (!stopped) setState({ key, token, data });
            } catch (error) {
                if (!stopped) setState({ key, token, error: error.message });
            } finally {
                if (!stopped && refreshSeconds) timer = setTimeout(() => {
                    if (stopped) return;
                    if (!isFrameActive()) {
                        waitForActive();
                    } else {
                        void request();
                    }
                }, refreshSeconds * 1000);
            }
        };
        if (refreshSeconds && !isFrameActive()) waitForActive();
        else void request();
        return () => {
            stopped = true;
            controller.abort();
            clearTimeout(timer);
            clearResume();
        };
    }, [key, token, refreshSeconds, reload]);
    return [state && state.key === key && state.token === token ? state : null, () => setReload(i => i + 1)];
}

export function formatEventLabel(row, info) {
    const resolved = info || describeDoorEvent(row);
    if (resolved.labelKey === 'eventCode') {
        return attendanceText('eventCode').replace('{code}', `${row.major}/${row.minor}`);
    }
    return attendanceText(resolved.labelKey);
}

const DESIGN_SAMPLE_ROWS = [
    { id: 's1', recordedAt: '2026-12-07 10:39:16', personName: 'Demo User A', pin: '101', deviceName: 'Rear Door #43', protocol: '14001', major: 5, minor: 75 },
    { id: 's2', recordedAt: '2026-12-07 10:32:53', personName: 'Demo User B', pin: '102', cardNo: '2699460509', deviceName: 'Rear Door #43', protocol: '14001', major: 5, minor: 1 },
    { id: 's3', recordedAt: '2026-12-07 10:05:49', personName: '', pin: '', deviceName: 'Rear Door #43', protocol: '14001', major: 5, minor: 76 },
];

function RecordsTable({ rows, detailed = false, showDate = false, showMethod = true }) {
    const columns = detailed
        ? ['time', 'person', 'brand', 'device', 'method', 'result']
        : (showMethod ? ['time', 'person', 'device', 'result'] : ['time', 'person', 'device']);
    return <table className="door-attendance-table">
        <thead><tr>{columns.map(key => <th scope="col" key={key}>{attendanceText(key)}</th>)}</tr></thead>
        <tbody>{rows.map(row => {
            const info = describeDoorEvent(row);
            const unknownPerson = String(row.protocol) === '14002' && String(row.status) === '201' && String(row.pin) === '0';
            const person = unknownPerson
                ? attendanceText('unmatched')
                : (row.personName || row.pin || (info.isDoorMotion ? attendanceText('doorMotionActor') : '—'));
            const statusText = formatEventLabel(row, info);
            const methodLabel = attendanceText('method_' + info.method);
            const time = detailed ? row.recordedAt : String(row.recordedAt || '').slice(showDate ? 5 : 11, 19);
            return <tr key={row.id}>
                <td title={row.recordedAt}>{time || '—'}</td>
                <td title={person}>
                    <span>{person}</span>
                    {detailed && !unknownPerson && row.personName && row.pin && <small>{row.pin}</small>}
                    {detailed && row.cardNo && <small>{attendanceText('cardNo')}: {row.cardNo}</small>}
                </td>
                {detailed && <td>{attendanceText(String(row.protocol) === '14001' ? 'hik' : 'zkt')}</td>}
                <td title={row.deviceName}>{row.deviceName || '—'}</td>
                {detailed && <td><span className={'door-method-badge method-' + info.method}>{methodLabel}</span></td>}
                {(detailed || showMethod) && <td>
                    <span className={'door-attendance-result ' + info.tone}>{statusText}</span>
                </td>}
            </tr>;
        })}</tbody>
    </table>;
}

const resultMessage = state => !state ? 'loading' : state.error || 'empty';

export function AttendanceDetails({ config, token, onClose, initialDeviceId = '' }) {
    const [range, setRange] = useState(config.range || 'today');
    const [start, setStart] = useState('');
    const [end, setEnd] = useState('');
    const [brand, setBrand] = useState('');
    const [deviceId, setDeviceId] = useState(initialDeviceId);
    const [eventFilter, setEventFilter] = useState(config.eventFilter || 'access');
    const [keyword, setKeyword] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const devices = (config.devices || []).filter(device => !brand || device.brand === brand);
    const invalid = range === 'custom' && !validAttendanceDates(start, end);
    const query = !invalid && {
        deviceIds: deviceId ? [deviceId] : devices.map(device => device.id),
        brand, range, start, end, search, page, size: ATTENDANCE_PAGE_SIZE,
        eventFilter,
    };
    const [state, reload] = useRecords(query, token);
    const choose = (update, value) => { update(value); setPage(1); };
    const runSearch = event => {
        event.preventDefault();
        const next = keyword.trim();
        if (next === search && page === 1) reload();
        else choose(setSearch, next);
    };
    const rawRows = state && state.data ? state.data.rows : [];
    const filteredRows = useMemo(() => filterDoorEvents(rawRows, eventFilter), [rawRows, eventFilter]);
    const message = !token ? 'auth' : invalid ? 'invalidDate' : resultMessage(state);
    const brandOptions = (config.brands || ['zkt', 'hik']).filter(option => (config.devices || []).some(device => device.brand === option));
    return <Modal open centered title={attendanceText('detailTitle')} onCancel={onClose} footer={null} width={1040}
        wrapClassName="door-attendance-modal">
        <div className="door-attendance-filters">
            <div className="door-attendance-range">
                {['today', 'week', 'custom'].map(option => <button type="button" key={option}
                    aria-pressed={range === option} onClick={() => choose(setRange, option)}>{attendanceText(option)}</button>)}
                {range === 'custom' && <div className="door-attendance-dates">
                    <input type="date" aria-label={attendanceText('start')} value={start} max={end || undefined}
                        onChange={event => choose(setStart, event.target.value)} />
                    <input type="date" aria-label={attendanceText('end')} value={end} min={start || undefined}
                        onChange={event => choose(setEnd, event.target.value)} />
                </div>}
                <span className="door-filter-divider" aria-hidden="true" />
                {DOOR_EVENT_FILTERS.map(mode => <button type="button" key={mode}
                    aria-pressed={eventFilter === mode} onClick={() => choose(setEventFilter, mode)}>
                    {attendanceText('filter_' + mode)}
                </button>)}
            </div>
            <form className="door-attendance-query" onSubmit={runSearch}>
                <select aria-label={attendanceText('brand')} value={brand} onChange={event => {
                    choose(setBrand, event.target.value);
                    setDeviceId('');
                }}>
                    <option value="">{attendanceText('allBrands')}</option>
                    {brandOptions.map(option => <option key={option} value={option}>{attendanceText(option)}</option>)}
                </select>
                <select aria-label={attendanceText('device')} value={deviceId}
                    onChange={event => choose(setDeviceId, event.target.value)}>
                    <option value="">{attendanceText('allDevices')}</option>
                    {devices.map(device => <option key={device.id} value={device.id}>{device.name || device.id}</option>)}
                </select>
                <input type="search" aria-label={attendanceText('keyword')} placeholder={attendanceText('keyword')}
                    maxLength={64} value={keyword} onChange={event => setKeyword(event.target.value)} />
                <button type="submit" disabled={invalid || !token}>{attendanceText('search')}</button>
                <button type="button" disabled={invalid || !token} onClick={reload}>{attendanceText('refresh')}</button>
            </form>
        </div>
        <div className="door-attendance-records" aria-busy={!invalid && !!token && !state}>
            <RecordsTable detailed rows={filteredRows} />
            {!filteredRows.length && <p role="status">{attendanceText(message)}</p>}
        </div>
        <div className="door-attendance-pages">
            <button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{attendanceText('previous')}</button>
            <span aria-live="polite">{attendanceText('page').replace('{n}', page)}</span>
            <button type="button" disabled={!state || !state.data || !state.data.hasNext}
                onClick={() => setPage(p => p + 1)}>{attendanceText('next')}</button>
        </div>
    </Modal>;
}

function Card({ config, width, height, designMode, state, onOpen }) {
    const rawRows = state && state.data ? state.data.rows : [];
    const filtered = useMemo(() => {
        if (designMode) return DESIGN_SAMPLE_ROWS.slice(0, config.rows);
        return filterDoorEvents(rawRows, config.eventFilter).slice(0, config.rows);
    }, [designMode, rawRows, config.eventFilter, config.rows]);
    const message = designMode ? 'design' : !config.devices.length ? 'unbound' : resultMessage(state);
    const cardClass = `door-attendance-card appearance-${config.appearance || 'dark'}`;
    return <section className={cardClass} aria-label={attendanceText('title')} style={{ width, height }}>
        <header>
            <strong>{attendanceText('title')}</strong>
            <div className="door-header-tags">
                <span className="door-tag">{attendanceText('filter_' + config.eventFilter)}</span>
                <span>{attendanceText(config.range)}</span>
            </div>
        </header>
        <div className="door-attendance-card-records">
            <RecordsTable rows={filtered} showDate={config.range === 'week'} showMethod={config.showMethod} />
            {!filtered.length && <p role="status">{attendanceText(message)}</p>}
        </div>
        {config.details && <footer>
            <span className="door-footer-hint">
                {designMode ? attendanceText('design') : `${config.devices.length} ${attendanceText('deviceCountUnit')}`}
            </span>
            <button type="button" disabled={designMode || !config.devices.length}
                onClick={onOpen}>{attendanceText('showDetails')}</button>
        </footer>}
    </section>;
}

function RuntimeCard({ config, width, height }) {
    const token = useAttendanceSession();
    const [open, setOpen] = useState(false);
    const query = config.devices.length ? {
        deviceIds: config.devices.map(device => device.id),
        range: config.range,
        page: 1,
        size: config.rows,
        eventFilter: config.eventFilter,
        autoSyncHik: config.autoSyncHik,
        syncGapSec: config.refresh || 5,
    } : null;
    const [state] = useRecords(query, token, config.refresh);
    return <>
        <Card config={config} width={width} height={height} state={token ? state : { error: 'auth' }} onOpen={() => setOpen(true)} />
        {open && config.details && query && <AttendanceDetails config={config} token={token} onClose={() => setOpen(false)} />}
    </>;
}

export default function DoorAttendanceControl({ config: input, designMode = false, width, height }) {
    const config = normalizeAttendance(input);
    return designMode ? <Card config={config} width={width} height={height} designMode />
        : <RuntimeCard key={JSON.stringify(config)} config={config} width={width} height={height} />;
}
