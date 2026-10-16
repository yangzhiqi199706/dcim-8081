import React, { useEffect, useState } from 'react';
import { Select } from 'antd';
import { t } from '../i18n';
import { loadAlarmCatalog } from './alarmListCatalog';
import { normalizeAlarmListScope, selectAlarmDevices } from './alarmListScope';
import './AlarmListScope.css';

export default function AlarmListScopeEditor({ value, sourceHost = '', onChange }) {
    const [catalog, setCatalog] = useState({ areas: [], devices: [] });
    const [loading, setLoading] = useState(true), [error, setError] = useState(false), [reload, setReload] = useState(0);
    useEffect(() => {
        let active = true;
        setCatalog({ areas: [], devices: [] }); setLoading(true); setError(false);
        loadAlarmCatalog(sourceHost, { force: reload > 0 }).then(result => {
            if (active) { setCatalog(result); setError(result.partial); }
        }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [sourceHost, reload]);
    const scope = normalizeAlarmListScope(value);
    const areas = new Map((Array.isArray(scope.areas) ? scope.areas : []).concat(catalog.areas).map(area => [area.id, area]));
    const devices = new Map((Array.isArray(scope.devices) ? scope.devices : []).concat(catalog.devices).map(device => [device.id, device]));
    const save = (areaIds, deviceIds) => onChange({ ...scope, areaIds, deviceIds, sourceHost,
        areas: areaIds.map(id => ({ id, name: (areas.get(id) || {}).name || id })),
        devices: deviceIds.map(id => ({ id, name: (devices.get(id) || {}).name || id })),
    });
    const selectAreas = items => {
        const areaIds = items.map(item => item.value);
        const allowed = new Set(selectAlarmDevices(catalog.devices, areaIds, catalog.areas).map(device => device.id));
        // Only remove incompatible selections when both catalogs are authoritative.
        const deviceIds = areaIds.length && catalog.devicesLoaded && catalog.areasLoaded
            ? scope.deviceIds.filter(id => allowed.has(id)) : scope.deviceIds;
        save(areaIds, deviceIds);
    };
    const optionDevices = selectAlarmDevices(catalog.devices, scope.areaIds, catalog.areas);
    return <div className="alarm-list-scope-editor">
        <label className="alarm-list-scope-field">{t('alarmListFilter.areas')}
            <Select mode="multiple" labelInValue showSearch allowClear maxTagCount="responsive" optionFilterProp="label"
                aria-label={t('alarmListFilter.areas')} placeholder={t('alarmListFilter.allAreas')} loading={loading}
                value={scope.areaIds.map(id => ({ value: id, label: (areas.get(id) || {}).name || id }))}
                onChange={selectAreas} options={catalog.areas.map(area => ({ value: area.id, label: area.name }))} />
        </label>
        <label className="alarm-list-scope-field">{t('alarmListFilter.devices')}
            <Select mode="multiple" labelInValue showSearch allowClear maxTagCount="responsive" optionFilterProp="label"
                aria-label={t('alarmListFilter.devices')} placeholder={t('alarmListFilter.allDevices')} loading={loading}
                value={scope.deviceIds.map(id => ({ value: id, label: (devices.get(id) || {}).name || id }))}
                onChange={items => save(scope.areaIds, items.map(item => item.value))}
                options={optionDevices.map(device => ({ value: device.id, label: device.name }))} />
        </label>
        <p className="alarm-list-scope-hint">{t('alarmListFilter.hint')}</p>
        {error && <div role="alert" className="alarm-list-scope-error">{t('alarmListFilter.loadFailed')}
            <button type="button" onClick={() => setReload(reload + 1)} disabled={loading}>{t('alarmListFilter.retry')}</button>
        </div>}
    </div>;
}
