import React, { useEffect, useState } from 'react';
import { Select } from 'antd';
import { attendanceText as label, useAttendanceSession } from './DoorAttendanceControl';
import {
    ATTENDANCE_BRANDS,
    ATTENDANCE_INTERVALS,
    ATTENDANCE_ROW_COUNTS,
    DOOR_APPEARANCES,
    DOOR_EVENT_FILTERS,
    normalizeAttendance,
} from './doorAttendance';
import { readAttendance } from './doorAttendanceApi';

export default function DoorAttendanceEditor({ value, onChange }) {
    const config = normalizeAttendance(value);
    const [catalog, setCatalog] = useState(null);
    const [reload, setReload] = useState(0);
    const token = useAttendanceSession();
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
    const choices = state && state.data ? state.data.devices.filter(device => config.brands.includes(device.brand)) : [];
    const deviceOptions = choices.map(device => ({ value: device.id, label: `${device.name || device.id} · ${label(device.brand)} · #${device.id}` }));
    config.devices.filter(device => !choices.some(option => option.id === device.id)).forEach(device => {
        deviceOptions.push({ value: device.id, label: `${device.name || device.id} · #${device.id}` });
    });
    const update = patch => onChange(normalizeAttendance({ ...config, ...patch }));
    const setting = (key, values, display, parse = value => value, labelKey = null) => <label className="door-attendance-setting">
        <span>{label(labelKey || (key === 'refresh' ? 'refreshInterval' : key))}</span>
        <select value={config[key]} onChange={event => update({ [key]: parse(event.target.value) })}>
            {values.map(option => <option key={option} value={option}>{display(option)}</option>)}
        </select>
    </label>;
    const message = !token ? 'auth' : !state ? 'loading' : state.error || (!choices.length ? 'noDevices' : '');
    return <div className="door-attendance-editor">
        <fieldset><legend>{label('sources')}</legend>
            {ATTENDANCE_BRANDS.map(brand => <label key={brand}>
                <input type="checkbox" checked={config.brands.includes(brand)} onChange={event => {
                    update({ brands: event.target.checked ? [...config.brands, brand] : config.brands.filter(item => item !== brand) });
                }} />{label(brand)}
            </label>)}
        </fieldset>
        <div className="door-attendance-binding">
            <span>{label('binding')}</span>
            <Select mode="multiple" size="small" aria-label={label('binding')} placeholder={label('selectDevices')}
                optionFilterProp="label" options={deviceOptions} value={config.devices.map(device => device.id)}
                disabled={!config.brands.length} loading={!!token && !state} maxTagCount={3}
                onChange={ids => update({ devices: ids.map(id => choices.find(device => device.id === id)
                    || config.devices.find(device => device.id === id)).filter(Boolean) })} />
            {message && <div role="status" className="door-attendance-editor-message">{label(message)}
                {state && state.error && <button type="button" onClick={() => setReload(i => i + 1)}>{label('refresh')}</button>}
            </div>}
        </div>
        {setting('eventFilter', DOOR_EVENT_FILTERS, mode => label('filter_' + mode), String, 'eventFilter')}
        {setting('appearance', DOOR_APPEARANCES, mode => label('appearance_' + mode), String, 'appearance')}
        {setting('range', ['today', 'week'], label)}
        {setting('refresh', ATTENDANCE_INTERVALS, n => n ? label('seconds').replace('{n}', n) : label('off'), Number)}
        {setting('rows', ATTENDANCE_ROW_COUNTS, String, Number)}
        <label className="door-attendance-setting"><span>{label('autoSyncHik')}</span>
            <input type="checkbox" checked={config.autoSyncHik} onChange={event => update({ autoSyncHik: event.target.checked })} />
        </label>
        <label className="door-attendance-setting"><span>{label('showMethod')}</span>
            <input type="checkbox" checked={config.showMethod} onChange={event => update({ showMethod: event.target.checked })} />
        </label>
        <label className="door-attendance-setting"><span>{label('showDetails')}</span>
            <input type="checkbox" checked={config.details} onChange={event => update({ details: event.target.checked })} />
        </label>
    </div>;
}
