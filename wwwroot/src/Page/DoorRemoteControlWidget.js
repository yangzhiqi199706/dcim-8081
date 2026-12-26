import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import { normalizeDoorRemoteConfig } from './doorAttendance';
import { readDoorDevicesLive, readDoorRemoteHistory, sendDoorRemoteCommand } from './doorAttendanceApi';
import { attendanceText, useAttendanceSession } from './DoorAttendanceControl';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import { hasCommandPassword } from './commandPassword';
import CommandPasswordDialog from './CommandPasswordDialog';
import './DoorAttendance.css';

const doorText = key => t('doorAccess.' + key);

const DESIGN_AUDIT = [
    { id: 'a1', time: '2026-12-07 10:15:02', operator: 'admin', action: 'open', state: 'done', result: 'OK' },
    { id: 'a2', time: '2026-12-07 09:40:18', operator: 'admin', action: 'open', state: 'done', result: 'OK' },
];

function RemoteShell({
    config,
    width,
    height,
    designMode,
    device,
    online,
    busy,
    feedback,
    auditRows,
    onAction,
    onRefresh,
}) {
    const bound = device || config.device;
    const isZkt = bound && String(bound.protocol) === '14002';
    const canOperate = !designMode && !!bound && !busy && online !== 'offline';

    return (
        <section
            className={`door-remote-widget appearance-${config.appearance}`}
            aria-label={config.title || doorText('remoteTitle')}
            style={{ width, height }}
        >
            <header>
                <strong>{config.title || doorText('remoteTitle')}</strong>
                <div className="door-header-tags">
                    {bound && <span className={`door-online-pill ${online}`}>{doorText('status_' + online)}</span>}
                    {!designMode && bound && (
                        <button type="button" disabled={busy} onClick={onRefresh}>{attendanceText('refresh')}</button>
                    )}
                </div>
            </header>

            <div className="door-remote-body">
                {bound ? (
                    <>
                        <div className="door-remote-device-bar">
                            <div className="door-remote-device-info">
                                <strong>{bound.name || `#${bound.id}`}</strong>
                                <small>
                                    {attendanceText(bound.brand || 'hik')} · #{bound.id}
                                    {bound.ip ? ` · ${bound.ip}` : ''}
                                </small>
                            </div>
                            <span className="door-tag">
                                {config.requirePassword && hasCommandPassword(config.passwordCredential)
                                    ? doorText('passwordProtected')
                                    : (config.requireConfirm ? doorText('confirmProtected') : doorText('directMode'))}
                            </span>
                        </div>

                        <div className="door-remote-actions">
                            {config.controls.includes('open') && (
                                <button
                                    type="button"
                                    className="door-remote-btn"
                                    disabled={!canOperate}
                                    onClick={() => onAction && onAction('open')}
                                >
                                    <span>{busy ? doorText('executing') : doorText('actionOpen')}</span>
                                </button>
                            )}
                            {config.controls.includes('unalarm') && isZkt && (
                                <button
                                    type="button"
                                    className="door-remote-btn secondary"
                                    disabled={!canOperate}
                                    onClick={() => onAction && onAction('unalarm')}
                                >
                                    <span>{doorText('actionUnalarm')}</span>
                                </button>
                            )}
                        </div>

                        {feedback && feedback.text && (
                            <div role="status" className={`door-remote-feedback tone-${feedback.tone || 'info'}`}>
                                {feedback.text}
                            </div>
                        )}

                        {config.showAuditLog && (
                            <div className="door-remote-audit">
                                <table className="door-attendance-table">
                                    <thead>
                                        <tr>
                                            <th>{attendanceText('time')}</th>
                                            <th>{doorText('operator')}</th>
                                            <th>{doorText('action')}</th>
                                            <th>{attendanceText('result')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {auditRows.length ? auditRows.map(row => (
                                            <tr key={row.id}>
                                                <td>{String(row.time || '').slice(5, 19) || '—'}</td>
                                                <td>{row.operator || '—'}</td>
                                                <td>{doorText(row.action === 'unalarm' ? 'actionUnalarm' : 'actionOpen')}</td>
                                                <td>{row.result || row.state || '—'}</td>
                                            </tr>
                                        )) : (
                                            <tr>
                                                <td colSpan={4} style={{ textAlign: 'center', color: 'var(--attendance-muted)' }}>
                                                    {doorText('noAuditRecords')}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </>
                ) : (
                    <p role="status" style={{ textAlign: 'center', color: 'var(--attendance-muted)', margin: '28px 0' }}>
                        {doorText('bindSingleDoor')}
                    </p>
                )}
            </div>
        </section>
    );
}

function RuntimeDoorRemoteControl({ config, width, height }) {
    const token = useAttendanceSession();
    const [liveDevice, setLiveDevice] = useState(config.device);
    const [online, setOnline] = useState('unknown');
    const [auditRows, setAuditRows] = useState([]);
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const [pendingAction, setPendingAction] = useState('');
    const [showPwdDialog, setShowPwdDialog] = useState(false);
    const [showConfirmDialog, setShowConfirmDialog] = useState(false);
    const abortRef = useRef(null);
    const refreshAbortRef = useRef(null);
    const deviceRef = useRef(config.device);
    deviceRef.current = config.device;
    const deviceId = config.device ? String(config.device.id || '') : '';
    const deviceProtocol = config.device ? String(config.device.protocol || '') : '';

    const refreshData = useCallback(async () => {
        const activeDevice = deviceRef.current;
        if (!token || !activeDevice || !deviceId) return;
        if (refreshAbortRef.current) refreshAbortRef.current.abort();
        const controller = new AbortController();
        refreshAbortRef.current = controller;
        try {
            const [devices, history] = await Promise.all([
                readDoorDevicesLive(token, controller.signal).catch(() => []),
                config.showAuditLog
                    ? readDoorRemoteHistory({ device: activeDevice, size: config.auditRows, token, signal: controller.signal }).catch(() => [])
                    : Promise.resolve([]),
            ]);
            if (controller.signal.aborted) return;
            const matched = devices.find(d => String(d.id) === deviceId);
            if (matched) {
                setLiveDevice({ ...activeDevice, ...matched });
                setOnline(matched.deviceStatus === '1' ? 'online' : (matched.deviceStatus === '0' ? 'offline' : 'unknown'));
            }
            if (config.showAuditLog) setAuditRows(history);
        } catch (e) {
            // Keep last known state
        }
    }, [token, deviceId, deviceProtocol, config.showAuditLog, config.auditRows]);

    useEffect(() => {
        void refreshData();
        const intervalSec = Number(config.refresh);
        if (!intervalSec) {
            return () => {
                if (refreshAbortRef.current) refreshAbortRef.current.abort();
            };
        }
        const timer = setInterval(() => {
            if (isFrameActive()) void refreshData();
        }, intervalSec * 1000);
        const unsubscribeActivity = subscribeFrameActivity((active) => {
            if (active) void refreshData();
        });
        return () => {
            clearInterval(timer);
            unsubscribeActivity();
            if (refreshAbortRef.current) refreshAbortRef.current.abort();
        };
    }, [refreshData, config.refresh]);

    // Only abort an in-flight door command on component unmount, never on polling/prop re-renders.
    useEffect(() => () => {
        if (abortRef.current) abortRef.current.abort();
    }, []);

    const executeAction = async (action) => {
        if (!token) {
            setFeedback({ tone: 'warning', text: attendanceText('auth') });
            return;
        }
        const target = liveDevice || config.device;
        if (!target) return;
        setBusy(true);
        setFeedback({ tone: 'info', text: doorText('sendingCommand') });
        const controller = new AbortController();
        abortRef.current = controller;
        try {
            const res = await sendDoorRemoteCommand({ device: target, action, token, signal: controller.signal });
            if (res.state === 'succeeded') {
                setFeedback({ tone: 'success', text: doorText('commandSucceeded') });
            } else if (res.state === 'timeout') {
                setFeedback({ tone: 'warning', text: doorText('commandTimeout') });
            } else {
                setFeedback({ tone: 'success', text: doorText('commandDispatched') });
            }
            void refreshData();
        } catch (err) {
            if (err && err.message !== 'aborted') {
                const msg = err.message === 'auth'
                    ? attendanceText('auth')
                    : (err.message === 'failed' ? doorText('commandFailed') : err.message);
                setFeedback({ tone: 'danger', text: msg });
            }
        } finally {
            setBusy(false);
            abortRef.current = null;
        }
    };

    const requestAction = (action) => {
        if (!token) {
            setFeedback({ tone: 'warning', text: attendanceText('auth') });
            return;
        }
        setPendingAction(action);
        if (config.requirePassword) {
            if (!hasCommandPassword(config.passwordCredential)) {
                setPendingAction(null);
                setFeedback({ tone: 'error', text: doorText('passwordNotConfigured') });
                return;
            }
            setShowPwdDialog(true);
        } else if (config.requireConfirm) {
            setShowConfirmDialog(true);
        } else {
            void executeAction(action);
        }
    };

    const handlePwdVerified = () => {
        setShowPwdDialog(false);
        if (config.requireConfirm) {
            setShowConfirmDialog(true);
        } else {
            const action = pendingAction;
            setPendingAction('');
            void executeAction(action);
        }
    };

    const handleConfirmOk = () => {
        const action = pendingAction;
        setShowConfirmDialog(false);
        setPendingAction('');
        void executeAction(action);
    };

    const target = liveDevice || config.device;

    return (
        <>
            <RemoteShell
                config={config}
                width={width}
                height={height}
                device={target}
                online={online}
                busy={busy}
                feedback={feedback}
                auditRows={auditRows}
                onAction={requestAction}
                onRefresh={() => void refreshData()}
            />
            {showPwdDialog && (
                <CommandPasswordDialog
                    credential={config.passwordCredential}
                    onVerified={handlePwdVerified}
                    onCancel={() => { setShowPwdDialog(false); setPendingAction(''); }}
                />
            )}
            <Modal
                open={showConfirmDialog}
                centered
                title={doorText('confirmTitle')}
                okText={doorText('confirmExecute')}
                cancelText={t('commandPassword.cancel')}
                onOk={handleConfirmOk}
                onCancel={() => { setShowConfirmDialog(false); setPendingAction(''); }}
                wrapClassName="door-attendance-modal"
            >
                <p style={{ margin: '8px 0' }}>
                    {doorText('confirmMessage')
                        .replace('{action}', doorText(pendingAction === 'unalarm' ? 'actionUnalarm' : 'actionOpen'))
                        .replace('{device}', target ? `${target.name || target.id} (#${target.id})` : '')}
                </p>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#9eb6cc' }}>
                    {doorText('confirmSafetyHint')}
                </p>
            </Modal>
        </>
    );
}

export default function DoorRemoteControlWidget({ config: input, designMode = false, width, height }) {
    const config = normalizeDoorRemoteConfig(input);
    if (designMode) {
        const previewDevice = config.device || { id: '43', name: 'Rear Door #43', brand: 'hik', protocol: '14001', ip: '10.164.97.234' };
        return (
            <RemoteShell
                config={config}
                width={width}
                height={height}
                designMode
                device={previewDevice}
                online="online"
                busy={false}
                feedback={{ tone: 'info', text: doorText('designHint') }}
                auditRows={DESIGN_AUDIT.slice(0, config.auditRows)}
            />
        );
    }
    return <RuntimeDoorRemoteControl key={JSON.stringify(config)} config={config} width={width} height={height} />;
}
