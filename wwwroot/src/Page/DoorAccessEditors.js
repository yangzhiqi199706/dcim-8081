import React, { useEffect, useState } from 'react';
import { Select } from 'antd';
import { t } from '../i18n';
import { attendanceText as label, useAttendanceSession } from './DoorAttendanceControl';
import {
    ATTENDANCE_BRANDS,
    ATTENDANCE_INTERVALS,
    DOOR_APPEARANCES,
    DOOR_STATS_CHART_TYPES,
    DOOR_STATUS_LAYOUTS,
    normalizeDoorRemoteConfig,
    normalizeDoorStatsConfig,
    normalizeDoorStatusConfig,
} from './doorAttendance';
import { readAttendance } from './doorAttendanceApi';
import { hasCommandPassword, prepareCommandPassword } from './commandPassword';

const doorLabel = key => t('doorAccess.' + key);

function useDoorCatalog(token) {
    const [catalog, setCatalog] = useState(null);
    const [reload, setReload] = useState(0);
    useEffect(() => {
        if (!token) return undefined;
        const controller = new AbortController();
        readAttendance('devices', {}, token, controller.signal).then(data => {
            if (!controller.signal.aborted) setCatalog({ token, data });
        }).catch(error => {
            if (!controller.signal.aborted) setCatalog({ token, error: error.message });
        });
        return () => controller.abort();
    }, [token, reload]);
    const state = catalog && catalog.token === token ? catalog : null;
    return [state, () => setReload(i => i + 1)];
}

export function DoorStatusCardEditor({ value, onChange }) {
    const config = normalizeDoorStatusConfig(value);
    const token = useAttendanceSession();
    const [state, reload] = useDoorCatalog(token);
    const choices = state && state.data ? state.data.devices.filter(d => config.brands.includes(d.brand)) : [];
    const options = choices.map(d => ({ value: d.id, label: `${d.name || d.id} · ${label(d.brand)} · #${d.id}` }));
    config.devices.filter(d => !choices.some(o => o.id === d.id)).forEach(d => {
        options.push({ value: d.id, label: `${d.name || d.id} · #${d.id}` });
    });
    const update = patch => onChange(normalizeDoorStatusConfig({ ...config, ...patch }));
    const message = !token ? 'auth' : !state ? 'loading' : state.error || (!choices.length ? 'noDevices' : '');

    return (
        <div className="door-attendance-editor">
            <label className="door-attendance-setting">
                <span>{doorLabel('cardTitle')}</span>
                <input
                    type="text"
                    maxLength={80}
                    placeholder={doorLabel('statusTitle')}
                    value={config.title}
                    onChange={e => update({ title: e.target.value })}
                />
            </label>
            <fieldset>
                <legend>{label('sources')}</legend>
                {ATTENDANCE_BRANDS.map(brand => (
                    <label key={brand}>
                        <input
                            type="checkbox"
                            checked={config.brands.includes(brand)}
                            onChange={e => update({
                                brands: e.target.checked
                                    ? [...config.brands, brand]
                                    : config.brands.filter(item => item !== brand),
                            })}
                        />
                        {label(brand)}
                    </label>
                ))}
            </fieldset>
            <div className="door-attendance-binding">
                <span>{label('binding')}</span>
                <Select
                    mode="multiple"
                    size="small"
                    placeholder={label('selectDevices')}
                    optionFilterProp="label"
                    options={options}
                    value={config.devices.map(d => d.id)}
                    disabled={!config.brands.length}
                    loading={!!token && !state}
                    maxTagCount={3}
                    onChange={ids => update({
                        devices: ids.map(id => choices.find(d => d.id === id)
                            || config.devices.find(d => d.id === id)).filter(Boolean),
                    })}
                />
                {message && (
                    <div role="status" className="door-attendance-editor-message">
                        {label(message)}
                        {state && state.error && <button type="button" onClick={reload}>{label('refresh')}</button>}
                    </div>
                )}
            </div>
            <label className="door-attendance-setting">
                <span>{doorLabel('layoutMode')}</span>
                <select value={config.layout} onChange={e => update({ layout: e.target.value })}>
                    {DOOR_STATUS_LAYOUTS.map(opt => <option key={opt} value={opt}>{doorLabel('layout_' + opt)}</option>)}
                </select>
            </label>
            <label className="door-attendance-setting">
                <span>{label('appearance')}</span>
                <select value={config.appearance} onChange={e => update({ appearance: e.target.value })}>
                    {DOOR_APPEARANCES.map(opt => <option key={opt} value={opt}>{label('appearance_' + opt)}</option>)}
                </select>
            </label>
            <label className="door-attendance-setting">
                <span>{label('refreshInterval')}</span>
                <select value={config.refresh} onChange={e => update({ refresh: Number(e.target.value) })}>
                    {ATTENDANCE_INTERVALS.map(n => (
                        <option key={n} value={n}>{n ? label('seconds').replace('{n}', n) : label('off')}</option>
                    ))}
                </select>
            </label>
            <label className="door-attendance-setting">
                <span>{label('autoSyncHik')}</span>
                <input type="checkbox" checked={config.autoSyncHik} onChange={e => update({ autoSyncHik: e.target.checked })} />
            </label>
            <label className="door-attendance-setting">
                <span>{doorLabel('showStats')}</span>
                <input type="checkbox" checked={config.showStats} onChange={e => update({ showStats: e.target.checked })} />
            </label>
            <label className="door-attendance-setting">
                <span>{doorLabel('showLastAccess')}</span>
                <input type="checkbox" checked={config.showLastAccess} onChange={e => update({ showLastAccess: e.target.checked })} />
            </label>
            <label className="door-attendance-setting">
                <span>{doorLabel('showActions')}</span>
                <input type="checkbox" checked={config.showActions} onChange={e => update({ showActions: e.target.checked })} />
            </label>
        </div>
    );
}

export function DoorRemoteControlEditor({ value, onChange }) {
    const config = normalizeDoorRemoteConfig(value);
    const token = useAttendanceSession();
    const [state, reload] = useDoorCatalog(token);
    const [pwdInput, setPwdInput] = useState('');
    const [pwdStatus, setPwdStatus] = useState('');
    const choices = state && state.data ? state.data.devices : [];
    const options = choices.map(d => ({ value: d.id, label: `${d.name || d.id} · ${label(d.brand)} · #${d.id}` }));
    if (config.device && !choices.some(o => o.id === config.device.id)) {
        options.push({ value: config.device.id, label: `${config.device.name || config.device.id} · #${config.device.id}` });
    }
    const update = patch => onChange(normalizeDoorRemoteConfig({ ...config, ...patch }));
    const message = !token ? 'auth' : !state ? 'loading' : state.error || (!choices.length ? 'noDevices' : '');

    const savePassword = async () => {
        if (!pwdInput.trim()) return;
        try {
            const credential = await prepareCommandPassword(pwdInput.trim(), config.passwordCredential);
            update({ requirePassword: true, passwordCredential: credential });
            setPwdInput('');
            setPwdStatus(doorLabel('passwordSaved'));
        } catch (err) {
            setPwdStatus(t(err.message || 'commandPassword.tooLong'));
        }
    };

    const clearPassword = () => {
        update({ requirePassword: false, passwordCredential: null });
        setPwdInput('');
        setPwdStatus(doorLabel('passwordCleared'));
    };

    const toggleControl = (key, checked) => {
        const next = checked
            ? Array.from(new Set([...config.controls, key]))
            : config.controls.filter(item => item !== key);
        if (next.length) update({ controls: next });
    };

    return (
        <div className="door-attendance-editor">
            <label className="door-attendance-setting">
                <span>{doorLabel('cardTitle')}</span>
                <input
                    type="text"
                    maxLength={80}
                    placeholder={doorLabel('remoteTitle')}
                    value={config.title}
                    onChange={e => update({ title: e.target.value })}
                />
            </label>
            <div className="door-attendance-binding">
                <span>{doorLabel('targetDoor')}</span>
                <Select
                    allowClear
                    showSearch
                    size="small"
                    placeholder={label('selectDevices')}
                    optionFilterProp="label"
                    options={options}
                    value={config.device ? config.device.id : undefined}
                    loading={!!token && !state}
                    onChange={id => {
                        const found = choices.find(d => d.id === id) || (config.device && config.device.id === id ? config.device : null);
                        update({ device: found });
                    }}
                />
                {message && (
                    <div role="status" className="door-attendance-editor-message">
                        {label(message)}
                        {state && state.error && <button type="button" onClick={reload}>{label('refresh')}</button>}
                    </div>
                )}
            </div>
            <fieldset>
                <legend>{doorLabel('enabledActions')}</legend>
                <label>
                    <input
                        type="checkbox"
                        checked={config.controls.includes('open')}
                        disabled={config.controls.length === 1 && config.controls[0] === 'open'}
                        onChange={e => toggleControl('open', e.target.checked)}
                    />
                    {doorLabel('actionOpen')}
                </label>
                <label>
                    <input
                        type="checkbox"
                        checked={config.controls.includes('unalarm')}
                        disabled={config.controls.length === 1 && config.controls[0] === 'unalarm'}
                        onChange={e => toggleControl('unalarm', e.target.checked)}
                    />
                    {doorLabel('actionUnalarm')}
                </label>
                {config.controls.length === 1 && <small>{t('bulk.keepAction')}</small>}
            </fieldset>
            <label className="door-attendance-setting">
                <span>{doorLabel('requireConfirm')}</span>
                <input
                    type="checkbox"
                    checked={config.requireConfirm}
                    onChange={e => update({ requireConfirm: e.target.checked })}
                />
            </label>
            <label className="door-attendance-setting">
                <span>{doorLabel('requirePassword')}</span>
                <input
                    type="checkbox"
                    checked={config.requirePassword}
                    onChange={e => update({ requirePassword: e.target.checked })}
                />
            </label>
            <div className="door-attendance-binding">
                <span>{doorLabel('setPassword')}</span>
                <div className="door-password-row">
                    <input
                        type="password"
                        maxLength={64}
                        placeholder={hasCommandPassword(config.passwordCredential) ? doorLabel('passwordConfigured') : doorLabel('enterNewPassword')}
                        value={pwdInput}
                        onChange={e => { setPwdInput(e.target.value); setPwdStatus(''); }}
                    />
                    <button type="button" onClick={savePassword}>{doorLabel('apply')}</button>
                    {hasCommandPassword(config.passwordCredential) && (
                        <button type="button" onClick={clearPassword}>{doorLabel('clear')}</button>
                    )}
                </div>
                {pwdStatus && <div className="door-attendance-editor-message">{pwdStatus}</div>}
            </div>
            <label className="door-attendance-setting">
                <span>{doorLabel('showAuditLog')}</span>
                <input
                    type="checkbox"
                    checked={config.showAuditLog}
                    onChange={e => update({ showAuditLog: e.target.checked })}
                />
            </label>
            <label className="door-attendance-setting">
                <span>{label('refreshInterval')}</span>
                <select value={config.refresh} onChange={e => update({ refresh: Number(e.target.value) })}>
                    {ATTENDANCE_INTERVALS.map(n => (
                        <option key={n} value={n}>{n ? label('seconds').replace('{n}', n) : label('off')}</option>
                    ))}
                </select>
            </label>
            <label className="door-attendance-setting">
                <span>{label('appearance')}</span>
                <select value={config.appearance} onChange={e => update({ appearance: e.target.value })}>
                    {DOOR_APPEARANCES.map(opt => <option key={opt} value={opt}>{label('appearance_' + opt)}</option>)}
                </select>
            </label>
        </div>
    );
}

export function DoorStatsChartEditor({ value, onChange }) {
    const config = normalizeDoorStatsConfig(value);
    const token = useAttendanceSession();
    const [state, reload] = useDoorCatalog(token);
    const choices = state && state.data ? state.data.devices.filter(d => config.brands.includes(d.brand)) : [];
    const options = choices.map(d => ({ value: d.id, label: `${d.name || d.id} · ${label(d.brand)} · #${d.id}` }));
    config.devices.filter(d => !choices.some(o => o.id === d.id)).forEach(d => {
        options.push({ value: d.id, label: `${d.name || d.id} · #${d.id}` });
    });
    const update = patch => onChange(normalizeDoorStatsConfig({ ...config, ...patch }));
    const message = !token ? 'auth' : !state ? 'loading' : state.error || (!choices.length ? 'noDevices' : '');

    return (
        <div className="door-attendance-editor">
            <label className="door-attendance-setting">
                <span>{doorLabel('cardTitle')}</span>
                <input
                    type="text"
                    maxLength={80}
                    placeholder={doorLabel('statsTitle')}
                    value={config.title}
                    onChange={e => update({ title: e.target.value })}
                />
            </label>
            <fieldset>
                <legend>{label('sources')}</legend>
                {ATTENDANCE_BRANDS.map(brand => (
                    <label key={brand}>
                        <input
                            type="checkbox"
                            checked={config.brands.includes(brand)}
                            onChange={e => update({
                                brands: e.target.checked
                                    ? [...config.brands, brand]
                                    : config.brands.filter(item => item !== brand),
                            })}
                        />
                        {label(brand)}
                    </label>
                ))}
            </fieldset>
            <div className="door-attendance-binding">
                <span>{label('binding')}</span>
                <Select
                    mode="multiple"
                    size="small"
                    placeholder={label('selectDevices')}
                    optionFilterProp="label"
                    options={options}
                    value={config.devices.map(d => d.id)}
                    disabled={!config.brands.length}
                    loading={!!token && !state}
                    maxTagCount={3}
                    onChange={ids => update({
                        devices: ids.map(id => choices.find(d => d.id === id)
                            || config.devices.find(d => d.id === id)).filter(Boolean),
                    })}
                />
                {message && (
                    <div role="status" className="door-attendance-editor-message">
                        {label(message)}
                        {state && state.error && <button type="button" onClick={reload}>{label('refresh')}</button>}
                    </div>
                )}
            </div>
            <label className="door-attendance-setting">
                <span>{doorLabel('defaultChart')}</span>
                <select value={config.chartType} onChange={e => update({ chartType: e.target.value })}>
                    {DOOR_STATS_CHART_TYPES.map(opt => <option key={opt} value={opt}>{doorLabel('chart_' + opt)}</option>)}
                </select>
            </label>
            <label className="door-attendance-setting">
                <span>{label('range')}</span>
                <select value={config.range} onChange={e => update({ range: e.target.value })}>
                    <option value="today">{label('today')}</option>
                    <option value="week">{label('week')}</option>
                </select>
            </label>
            <label className="door-attendance-setting">
                <span>{label('autoSyncHik')}</span>
                <input type="checkbox" checked={config.autoSyncHik} onChange={e => update({ autoSyncHik: e.target.checked })} />
            </label>
            <label className="door-attendance-setting">
                <span>{label('refreshInterval')}</span>
                <select value={config.refresh} onChange={e => update({ refresh: Number(e.target.value) })}>
                    {ATTENDANCE_INTERVALS.map(n => (
                        <option key={n} value={n}>{n ? label('seconds').replace('{n}', n) : label('off')}</option>
                    ))}
                </select>
            </label>
            <label className="door-attendance-setting">
                <span>{label('appearance')}</span>
                <select value={config.appearance} onChange={e => update({ appearance: e.target.value })}>
                    {DOOR_APPEARANCES.map(opt => <option key={opt} value={opt}>{label('appearance_' + opt)}</option>)}
                </select>
            </label>
        </div>
    );
}
