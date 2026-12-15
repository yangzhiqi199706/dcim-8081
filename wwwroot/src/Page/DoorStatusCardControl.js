import React, { useEffect, useState } from 'react';
import { t } from '../i18n';
import { deriveDoorState, normalizeDoorStatusConfig } from './doorAttendance';
import { readDoorDevicesLive, readDoorDeviceUsers, readDoorStatsRecords } from './doorAttendanceApi';
import { AttendanceDetails, attendanceText, formatEventLabel, useAttendanceSession } from './DoorAttendanceControl';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import './DoorAttendance.css';

const doorText = key => t('doorAccess.' + key);

function DoorVisualSvg({ lockState }) {
    if (lockState === 'open') {
        return (
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                <rect x="4" y="3" width="14" height="22" rx="1.5" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 2" opacity="0.5" />
                <path d="M5 4L18 6.5V23.5L5 25V4Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="14.5" cy="14.5" r="1.4" fill="currentColor" />
                <path d="M20.5 14H25M23 11.5L25.5 14L23 16.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        );
    }
    return (
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <rect x="6" y="3" width="16" height="22" rx="2" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="18.5" cy="14" r="1.5" fill="currentColor" />
            <path d="M11 13V11.2C11 9.7 12.1 8.5 13.5 8.5C14.9 8.5 16 9.7 16 11.2V13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <rect x="10" y="13" width="7" height="5.5" rx="1.2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
    );
}

const DESIGN_DOORS = [
    {
        device: { id: '43', name: 'Rear Door #43', brand: 'hik', protocol: '14001', ip: '10.164.97.234', deviceStatus: '1' },
        state: {
            online: 'online',
            lockState: 'closed',
            lockUpdatedAt: '2026-12-07 10:39:21',
            lastAccess: {
                personName: 'Demo User A',
                recordedAt: '2026-12-07 10:39:16',
                protocol: '14001',
                major: 5,
                minor: 75,
                eventInfo: { method: 'face', labelKey: 'facePassed', tone: 'success' },
            },
            todayStats: { accessCount: 18, passCount: 17, failCount: 1, alertCount: 1, openCount: 19 },
        },
        userCount: 9,
    },
    {
        device: { id: '44', name: 'Front Door #44', brand: 'hik', protocol: '14001', ip: '10.164.97.235', deviceStatus: '1' },
        state: {
            online: 'online',
            lockState: 'open',
            lockUpdatedAt: '2026-12-07 10:42:05',
            lastAccess: {
                personName: 'Demo User B',
                recordedAt: '2026-12-07 10:42:03',
                protocol: '14001',
                major: 5,
                minor: 1,
                eventInfo: { method: 'card', labelKey: 'cardPassed', tone: 'success' },
            },
            todayStats: { accessCount: 24, passCount: 24, failCount: 0, alertCount: 0, openCount: 25 },
        },
        userCount: 9,
    },
];

function DoorTile({ entry, config, designMode, onOpenDetails }) {
    const { device, state, userCount } = entry;
    const lockClass = `lock-${state.lockState}`;
    const onlineClass = `state-${state.online}`;
    const last = state.lastAccess;
    const lastInfo = last && last.eventInfo;

    return (
        <article className={`door-status-tile ${lockClass} ${onlineClass}`}>
            <div className="door-status-tile-top">
                <div className="door-status-title-group">
                    <strong title={device.name}>{device.name || `#${device.id}`}</strong>
                    <span className="door-tag">
                        {attendanceText(device.brand || 'hik')} {device.protocol || ''}
                    </span>
                </div>
                <span className={`door-online-pill ${state.online}`}>
                    {doorText('status_' + state.online)}
                </span>
            </div>

            <div className="door-status-main">
                <div className={`door-visual-badge ${lockClass}`}>
                    <DoorVisualSvg lockState={state.lockState} />
                </div>
                <div className="door-status-meta">
                    <div className="door-lock-line">
                        <span className={`door-lock-state ${lockClass}`}>
                            {doorText('lock_' + state.lockState)}
                        </span>
                        {state.lockUpdatedAt && (
                            <span className="door-lock-time">{state.lockUpdatedAt.slice(11, 19)}</span>
                        )}
                    </div>
                    {config.showLastAccess && (
                        <div className="door-last-access">
                            {last ? (
                                <>
                                    <span>{last.personName || last.pin || attendanceText('unmatched')}</span>
                                    <span className={`door-method-badge method-${lastInfo ? lastInfo.method : 'other'}`}>
                                        {attendanceText('method_' + (lastInfo ? lastInfo.method : 'other'))}
                                    </span>
                                    <span className={`door-attendance-result ${lastInfo ? lastInfo.tone : 'neutral'}`}>
                                        {formatEventLabel(last, lastInfo)}
                                    </span>
                                    <span className="door-lock-time">{String(last.recordedAt || '').slice(11, 19)}</span>
                                </>
                            ) : (
                                <span>{doorText('noRecentAccess')}</span>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {config.showStats && (
                <div className="door-status-kpis">
                    <div className="door-status-kpi">
                        <strong>{state.todayStats.accessCount}</strong>
                        <span>{doorText('todayAccess')}</span>
                    </div>
                    <div className="door-status-kpi ok">
                        <strong>{state.todayStats.passCount}</strong>
                        <span>{doorText('todayPassed')}</span>
                    </div>
                    <div className={`door-status-kpi ${state.todayStats.failCount > 0 ? 'warn' : ''}`}>
                        <strong>{state.todayStats.failCount}</strong>
                        <span>{doorText('todayFailed')}</span>
                    </div>
                    <div className="door-status-kpi">
                        <strong>{userCount !== null && userCount !== undefined ? userCount : '—'}</strong>
                        <span>{doorText('authorizedUsers')}</span>
                    </div>
                </div>
            )}

            {config.showActions && (
                <div className="door-status-tile-footer">
                    <span>{device.ip ? `${device.ip} · #${device.id}` : `#${device.id}`}</span>
                    <button
                        type="button"
                        disabled={designMode}
                        onClick={() => onOpenDetails && onOpenDetails(device.id)}
                    >
                        {attendanceText('showDetails')}
                    </button>
                </div>
            )}
        </article>
    );
}

function StatusCardShell({ config, width, height, designMode, entries, message, onRefresh, onOpenDetails }) {
    const layoutClass = config.layout === 'list'
        ? 'layout-list'
        : (config.layout === 'grid' || entries.length > 1 ? 'layout-grid' : 'layout-list');
    return (
        <section
            className={`door-status-widget appearance-${config.appearance}`}
            aria-label={config.title || doorText('statusTitle')}
            style={{ width, height }}
        >
            <header>
                <strong>{config.title || doorText('statusTitle')}</strong>
                <div className="door-header-tags">
                    <span>{entries.length} {attendanceText('deviceCountUnit')}</span>
                    {!designMode && (
                        <button type="button" onClick={onRefresh}>{attendanceText('refresh')}</button>
                    )}
                </div>
            </header>
            <div className={`door-status-body ${layoutClass}`}>
                {entries.length ? entries.map(entry => (
                    <DoorTile
                        key={entry.device.id}
                        entry={entry}
                        config={config}
                        designMode={designMode}
                        onOpenDetails={onOpenDetails}
                    />
                )) : (
                    <p role="status" style={{ textAlign: 'center', color: 'var(--attendance-muted)', margin: '24px 0' }}>
                        {message}
                    </p>
                )}
            </div>
        </section>
    );
}

function RuntimeDoorStatusCard({ config, width, height }) {
    const token = useAttendanceSession();
    const [state, setState] = useState({ loading: true, entries: [], error: '' });
    const [reloadTick, setReloadTick] = useState(0);
    const [detailDeviceId, setDetailDeviceId] = useState('');
    const deviceIdsKey = config.devices.map(d => d.id).join(',');

    useEffect(() => {
        if (!token || !config.devices.length) return undefined;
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

        const load = async () => {
            try {
                const ids = config.devices.map(d => d.id);
                const [liveDevices, rows, userCounts] = await Promise.all([
                    readDoorDevicesLive(token, controller.signal).catch(() => []),
                    readDoorStatsRecords({
                        deviceIds: ids,
                        range: 'today',
                        autoSyncHik: config.autoSyncHik,
                        syncGapSec: config.refresh || 5,
                        token,
                        signal: controller.signal,
                    }).catch(() => []),
                    Promise.all(config.devices.map(d => readDoorDeviceUsers(d.id, token, controller.signal, d.protocol).then(u => [d.id, u.count]).catch(() => [d.id, null]))),
                ]);
                if (stopped) return;
                const liveMap = new Map(liveDevices.map(d => [String(d.id), d]));
                const countMap = new Map(userCounts);
                const entries = config.devices.map(bound => {
                    const live = liveMap.get(String(bound.id));
                    const merged = { ...bound, ...(live || {}) };
                    return {
                        device: merged,
                        state: deriveDoorState(merged, rows),
                        userCount: countMap.get(String(bound.id)),
                    };
                });
                setState({ loading: false, entries, error: '' });
            } catch (err) {
                if (!stopped) setState(prev => ({ ...prev, loading: false, error: (err && err.message) || 'failed' }));
            } finally {
                if (!stopped && config.refresh) {
                    timer = setTimeout(() => {
                        if (stopped) return;
                        if (!isFrameActive()) {
                            clearResume();
                            unsubscribeResume = subscribeFrameActivity((active) => {
                                if (!stopped && active) {
                                    clearResume();
                                    void load();
                                }
                            });
                            return;
                        }
                        void load();
                    }, config.refresh * 1000);
                }
            }
        };

        void load();
        return () => {
            stopped = true;
            controller.abort();
            clearTimeout(timer);
            clearResume();
        };
    }, [token, deviceIdsKey, config.refresh, reloadTick]); // eslint-disable-line react-hooks/exhaustive-deps

    const message = !token
        ? attendanceText('auth')
        : !config.devices.length
            ? attendanceText('unbound')
            : state.loading
                ? attendanceText('loading')
                : state.error
                    ? attendanceText(state.error === 'denied' ? 'denied' : 'failed')
                    : attendanceText('empty');

    return (
        <>
            <StatusCardShell
                config={config}
                width={width}
                height={height}
                entries={state.entries}
                message={message}
                onRefresh={() => setReloadTick(n => n + 1)}
                onOpenDetails={id => setDetailDeviceId(id)}
            />
            {detailDeviceId && (
                <AttendanceDetails
                    config={{
                        brands: config.brands,
                        devices: config.devices,
                        range: 'today',
                        eventFilter: 'access',
                    }}
                    initialDeviceId={detailDeviceId}
                    token={token}
                    onClose={() => setDetailDeviceId('')}
                />
            )}
        </>
    );
}

export default function DoorStatusCardControl({ config: input, designMode = false, width, height }) {
    const config = normalizeDoorStatusConfig(input);
    if (designMode) {
        const sample = config.devices.length
            ? config.devices.map((dev, idx) => ({
                ...DESIGN_DOORS[idx % DESIGN_DOORS.length],
                device: { ...DESIGN_DOORS[idx % DESIGN_DOORS.length].device, ...dev },
            }))
            : DESIGN_DOORS;
        return <StatusCardShell config={config} width={width} height={height} designMode entries={sample} message="" />;
    }
    return <RuntimeDoorStatusCard key={JSON.stringify(config)} config={config} width={width} height={height} />;
}
