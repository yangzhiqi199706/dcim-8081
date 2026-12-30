import React, { useEffect, useState } from 'react';
import { Button, Select } from 'antd';
import { normalizeDataSourceHost } from '../Assets/dataSource';
import httpsend from '../Assets/httpsend';
import { t } from '../i18n';
import { PropertySection } from './PropertySection';
import { getBatchHostBindingState, getBatchHostDataSourceState, planHostBinding } from './bulkHostBinding';

const optionKey = host => JSON.stringify([host.key, host.type, host.src]);

const createOptions = (devices, useSlaveId, sourceHost) => (
    (Array.isArray(devices) ? devices : []).filter(device => device && device.id != null).map(device => {
        const host = {
            key: String(device.id), type: String(device.LinkMode || device.type || '1'),
            src: useSlaveId && device.SlaveID && device.ServerIP ? device.ServerIP + '@' + device.SlaveID : '1',
            sourceHost, deviceName: device.DeviceName || String(device.id),
        };
        return { value: optionKey(host), label: host.deviceName + ' (#' + host.key + ')', host };
    })
);

const hint = { fontSize: 12, lineHeight: 1.55, color: 'var(--inspector-muted)', overflowWrap: 'anywhere' };

function HostPicker({ shapes, current, mixed, sourceHost, useSlaveId, onApply }) {
    const [options, setOptions] = useState(null);
    const [value, setValue] = useState();
    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const res = await httpsend.getDataFrom(sourceHost, 'GetDeviceListKey', { ComboBox: 'all' });
                if (active) setOptions(createOptions(res && res.data, useSlaveId, sourceHost));
            } catch (error) {
                if (active) setOptions([]);
            }
        };
        load();
        return () => { active = false; };
    }, [sourceHost, useSlaveId]);
    const ids = shapes.map(shape => shape.id);
    const activeOption = options && options.find(o => o.value === value);
    const plan = activeOption && planHostBinding(shapes, ids, activeOption.host);
    const currentLabel = current && ((current.sourceHost || t('bulkHost.local')) + ' / #' + current.key);
    return <>
        <div style={hint}>
            {mixed ? t('designer.batchHost.mixedHost')
                : t('bulkHost.current').replace('{name}', currentLabel || t('inspector.unbound'))}
        </div>
        <div style={hint}>{t('bulkHost.source').replace('{host}', sourceHost || t('bulkHost.local'))}</div>
        <div className="attrBox">
            <label>{t('designer.batchHost.host')}</label>
            <Select showSearch allowClear loading={!options} disabled={!options || !options.length}
                aria-label={t('designer.batchHost.selectHost')} value={activeOption ? value : undefined}
                placeholder={t(options && !options.length ? 'bulkHost.unavailable' : 'designer.batchHost.selectHost')}
                optionFilterProp="label" onChange={setValue} options={options || []} />
        </div>
        <div style={hint}>{t('bulkHost.retained')}</div>
        {plan && <div style={hint} role="status">{plan.changed
            ? t('bulkHost.preview').replace('{count}', plan.changed).replace('{points}', plan.points)
                .replace('{name}', activeOption.label)
            : t('bulkHost.unchanged')}</div>}
        <div className="attrBox batchHostApply">
            <Button type="primary" disabled={!plan || !plan.changed || !onApply}
                onClick={() => {
                    if (plan && plan.changed && onApply) onApply(activeOption.host, ids);
                }}>{t('designer.batchHost.apply')}</Button>
        </div>
    </>;
}

export default function BatchHostAttributes({ selectedShapes, useSlaveId, globalDataSourceHost, onBatchHostBindingChange }) {
    const shapes = (selectedShapes || []).filter(shape => shape && shape.draggable !== false);
    const state = getBatchHostBindingState(shapes);
    if (!state.available) return null;
    const source = getBatchHostDataSourceState(shapes);
    let sourceHost;
    try {
        sourceHost = normalizeDataSourceHost(globalDataSourceHost || source.sourceHost);
    } catch (error) {
        sourceHost = null;
    }
    // Reset unsaved choices synchronously on selection or source changes.
    const scope = JSON.stringify([sourceHost, useSlaveId, shapes.map(s => [s.id, s.moduleJson.attrs.dataKey])]);
    return <PropertySection title={t('designer.batchHost.title')}>
        <div className="attrBox batchHostSelectionCount">{t('designer.batchHost.selectedElements').replace('{count}', String(shapes.length))}</div>
        {source.mixed || sourceHost === null
            ? <div style={hint} role="alert">{t(source.invalid || sourceHost === null ? 'bulkHost.invalid' : 'bulkHost.mixed')}</div>
            : <HostPicker key={scope} shapes={shapes} sourceHost={sourceHost} current={state.binding}
                mixed={state.mixed} useSlaveId={!!useSlaveId} onApply={onBatchHostBindingChange} />}
    </PropertySection>;
}
