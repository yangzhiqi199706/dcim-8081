import React, { useEffect, useState } from 'react';
import { Select } from 'antd';
import httpsend from '../Assets/httpsend';
import { t } from '../i18n';
import { detailDeviceKey, detailParameterKey, loadDetailCatalog } from './dataDetails';
import './DataDetails.css';

const request = (host, route, payload) => httpsend.getDataFrom(host, route, payload);
const parameterLabel = parameter => parameter.kind === 'custom'
    ? `${t('dataDetails.customParameter')} / ${parameter.name}`
    : `${parameter.deviceName} / ${parameter.name}${parameter.cmdtype ? ` (${parameter.cmdtype})` : ''}`;
const CUSTOM_PARAMETER_FILTER = 'custom-parameters';

function ParameterSelection({ group, parameterMap, deviceOptions, loading, onChange }) {
    const [deviceKeys, setDeviceKeys] = useState([]);
    const [query, setQuery] = useState('');
    const keyword = query.trim().toLocaleLowerCase();
    const deviceSet = new Set(deviceKeys);
    const filtered = Array.from(parameterMap.values()).filter(parameter => {
        const deviceKey = parameter.kind === 'custom' ? CUSTOM_PARAMETER_FILTER
            : detailDeviceKey({ id: parameter.deviceId, sourceHost: parameter.sourceHost });
        return (!deviceSet.size || deviceSet.has(deviceKey)) && (!keyword || parameter.name.toLocaleLowerCase().includes(keyword));
    });
    const selectedKeys = new Set(group.parameters.map(detailParameterKey));
    const canSelectAll = !loading && filtered.some(parameter => !selectedKeys.has(detailParameterKey(parameter)));
    const selectAll = () => {
        if (!canSelectAll) return;
        onChange(Array.from(new Map(group.parameters.concat(filtered).map(parameter => [detailParameterKey(parameter), parameter])).values()));
    };
    return <>
        <div className="data-details-parameter-filters">
            <label className="data-details-filter">{t('dataDetails.filterDevices')}
                <Select mode="multiple" showSearch allowClear maxTagCount="responsive" loading={loading} optionFilterProp="label"
                    aria-label={t('dataDetails.filterDevices')} placeholder={t('dataDetails.allDevices')}
                    value={deviceKeys} onChange={setDeviceKeys} options={deviceOptions} />
            </label>
            <label className="data-details-filter">{t('dataDetails.searchParameters')}
                <input type="search" aria-label={t('dataDetails.searchParameters')} placeholder={t('dataDetails.parameterNameKeyword')}
                    value={query} onChange={event => setQuery(event.target.value)} />
            </label>
        </div>
        <div className="data-details-parameter-toolbar">
            <label className="data-details-parameter-label">{t('dataDetails.parameters')}</label>
            <button type="button" className="data-details-select-all" disabled={!canSelectAll} onClick={selectAll}>
                {t('dataDetails.selectAllFiltered').replace('{count}', String(filtered.length))}
            </button>
        </div>
        <Select mode="multiple" labelInValue showSearch={false} allowClear maxTagCount="responsive" loading={loading}
            aria-label={t('dataDetails.parameters')} placeholder={t('dataDetails.selectFilteredParameters')}
            value={group.parameters.map(parameter => ({ value: detailParameterKey(parameter), label: parameterLabel(parameterMap.get(detailParameterKey(parameter)) || parameter) }))}
            onChange={items => onChange(items.map(item => parameterMap.get(item.value)).filter(Boolean))}
            options={filtered.map(parameter => ({ value: detailParameterKey(parameter), label: parameterLabel(parameter) }))} />
    </>;
}

export default function DataDetailsEditor({ value, onChange, sourceHost }) {
    const [catalog, setCatalog] = useState({ devices: [], parameters: [] });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [reload, setReload] = useState(0);
    useEffect(() => {
        let active = true;
        setCatalog({ devices: [], parameters: [] });
        setLoading(true); setError('');
        loadDetailCatalog(sourceHost, request).then(result => {
            if (!active) return;
            setCatalog(result);
            setError(result.partial ? 'dataDetails.catalogPartial' : '');
        }).catch(() => { if (active) setError('dataDetails.loadFailed'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [sourceHost, reload]);

    // Retain saved bindings even if a source is temporarily unavailable.
    const deviceMap = new Map(value.devices.concat(catalog.devices).map(device => [detailDeviceKey(device), device]));
    const savedParameters = value.groups.reduce((parameters, group) => parameters.concat(group.parameters), []);
    const parameterMap = new Map(savedParameters.concat(catalog.parameters).map(parameter => [detailParameterKey(parameter), parameter]));
    savedParameters.filter(parameter => parameter.kind === 'device').forEach(parameter => {
        const device = { id: parameter.deviceId, name: parameter.deviceName, sourceHost: parameter.sourceHost };
        if (!deviceMap.has(detailDeviceKey(device))) deviceMap.set(detailDeviceKey(device), device);
    });
    const deviceOptions = Array.from(deviceMap, ([key, device]) => ({ value: key, label: device.name }));
    if (Array.from(parameterMap.values()).some(parameter => parameter.kind === 'custom')) {
        deviceOptions.push({ value: CUSTOM_PARAMETER_FILTER, label: t('dataDetails.customParameter') });
    }
    const setGroup = (id, patch) => onChange({ ...value, groups: value.groups.map(group => group.id === id ? { ...group, ...patch } : group) });

    return <section className="data-details-editor">
        <div className="attrBox">
            <label htmlFor="data-details-mode">{t('dataDetails.mode')}</label>
            <select id="data-details-mode" value={value.mode} onChange={event => onChange({ ...value, mode: event.target.value })}>
                <option value="devices">{t('dataDetails.devices')}</option>
                <option value="parameters">{t('dataDetails.parameters')}</option>
            </select>
        </div>
        {error && <div className="data-details-editor-message" role="alert">{t(error)} <button type="button" onClick={() => setReload(reload + 1)}>{t('dataDetails.retry')}</button></div>}
        {value.mode === 'devices' ? <div className="attrBox data-details-device-select">
            <label>{t('dataDetails.devices')}</label>
            <Select mode="multiple" showSearch loading={loading} optionFilterProp="label"
                aria-label={t('dataDetails.devices')} placeholder={t('dataDetails.selectDevices')}
                value={value.devices.map(detailDeviceKey)}
                onChange={keys => onChange({ ...value, devices: keys.map(key => deviceMap.get(key)).filter(Boolean) })}
                options={Array.from(deviceMap, ([key, device]) => ({ value: key, label: device.name }))} />
            <p className="data-details-editor-hint">{t('dataDetails.deviceHint')}</p>
        </div> : <>
            {value.groups.map((group, index) => <div className="data-details-group-editor" key={group.id}>
                <div className="data-details-group-heading">
                    <span>{t('dataDetails.groupNumber').replace('{number}', String(index + 1))}</span>
                    <button type="button" className="data-details-remove-group" onClick={() => onChange({ ...value, groups: value.groups.filter(item => item.id !== group.id) })}>{t('dataDetails.removeGroup')}</button>
                </div>
                <label className="data-details-group-name">{t('dataDetails.groupName')}
                    <input aria-label={t('dataDetails.groupName')} placeholder={t('dataDetails.groupNameExample')}
                        value={group.name} onChange={event => setGroup(group.id, { name: event.target.value })} />
                </label>
                <ParameterSelection key={`${group.id}:${sourceHost || ''}`} group={group} parameterMap={parameterMap}
                    deviceOptions={deviceOptions} loading={loading} onChange={parameters => setGroup(group.id, { parameters })} />
            </div>)}
            <button type="button" className="data-details-add-group" onClick={() => onChange({ ...value, groups: value.groups.concat({
                id: 'group-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
                name: t('dataDetails.groupNumber').replace('{number}', String(value.groups.length + 1)), parameters: [],
            }) })}>＋ {t('dataDetails.addGroup')}</button>
            <p className="data-details-editor-hint">{t('dataDetails.parameterHint')}</p>
        </>}
    </section>;
}
