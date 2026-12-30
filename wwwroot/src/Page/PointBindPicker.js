import React, { useEffect, useMemo, useState } from 'react';
import { Button, ConfigProvider, Select, theme } from 'antd';
import Close from '@mui/icons-material/Close';
import httpsend from '../Assets/httpsend';
import { readGlobalDataSource } from '../Assets/globalDataSource';
import { t } from '../i18n';

const pickerTheme = {
    ...(theme && theme.darkAlgorithm ? { algorithm: theme.darkAlgorithm } : {}),
    token: {
        colorPrimary: '#2DD4BF',
        colorBgContainer: '#141C26',
        colorBgElevated: '#1F2B38',
        colorText: '#E8EDF3',
        colorTextPlaceholder: '#7E93AB',
        colorBorder: '#3B4A5E',
        borderRadius: 6,
    },
};

const deviceListCache = new Map();
const devicePointsCache = new Map();
let lastSelectedDeviceId = '';

export function resetPointPickerCache() {
    deviceListCache.clear();
    devicePointsCache.clear();
    lastSelectedDeviceId = '';
}

const getActiveSourceHost = (explicitHost) => {
    if (explicitHost) return String(explicitHost);
    try {
        const globalCfg = readGlobalDataSource();
        return (globalCfg && globalCfg.host) ? String(globalCfg.host) : '';
    } catch (e) {
        return '';
    }
};

const safeParseJsonObject = (raw) => {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) return null;
    try {
        return JSON.parse(trimmed);
    } catch (e) {
        try {
            return JSON.parse(trimmed.replace(/'/g, '"'));
        } catch (e2) {
            return null;
        }
    }
};

export function extractPointsFromDeviceAndCommands(device, commandRows = []) {
    const map = new Map();
    const addPoint = (name, cmdtype = '', sampleValue = undefined) => {
        const trimmed = String(name || '').trim();
        if (!trimmed) return;
        const ct = String(cmdtype || '').trim();
        const key = `${trimmed}::${ct}`;
        const prev = map.get(key);
        if (!prev) {
            map.set(key, {
                name: trimmed,
                cmdtype: ct,
                sampleValue: sampleValue !== undefined && sampleValue !== null ? String(sampleValue) : '',
            });
        } else if (!prev.sampleValue && sampleValue !== undefined && sampleValue !== null) {
            prev.sampleValue = String(sampleValue);
        }
    };

    if (device && typeof device === 'object') {
        const lastArr = Array.isArray(device.DeviceLastDataArr) ? device.DeviceLastDataArr : [];
        lastArr.forEach((entry) => {
            if (!entry) return;
            const parsed = safeParseJsonObject(entry.data);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                Object.entries(parsed).forEach(([k, v]) => addPoint(k, entry.cmdType || entry.CommandType || '', v));
            }
        });
    }

    (Array.isArray(commandRows) ? commandRows : []).forEach((row) => {
        if (!row) return;
        const cmdtype = row.CommandType || row.cmdtype || '';
        if (row.ParamName) addPoint(row.ParamName, cmdtype);
        if (row.name) addPoint(row.name, cmdtype);
        const parsed = safeParseJsonObject(row.LastReceiveData);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            Object.entries(parsed).forEach(([k, v]) => addPoint(k, cmdtype, v));
        }
        if (row.collectData && typeof row.collectData === 'object') {
            Object.entries(row.collectData).forEach(([k, v]) => addPoint(k, cmdtype, v));
        }
        if (Array.isArray(row.Params)) {
            row.Params.forEach((p) => { if (p && p.ParamName) addPoint(p.ParamName, cmdtype); });
        }
    });

    // Index names that already have at least one typed command entry so flat
    // DeviceLastData does not create phantom empty-cmdtype duplicates.
    const typedByName = new Map();
    map.forEach((pt) => {
        if (pt.cmdtype) {
            const list = typedByName.get(pt.name) || [];
            list.push(pt);
            typedByName.set(pt.name, list);
        }
    });

    if (device && typeof device === 'object') {
        const directParsed = safeParseJsonObject(device.DeviceLastData);
        if (directParsed && typeof directParsed === 'object' && !Array.isArray(directParsed)) {
            Object.entries(directParsed).forEach(([k, v]) => {
                const trimmed = String(k || '').trim();
                if (!trimmed) return;
                const typedList = typedByName.get(trimmed);
                if (typedList && typedList.length > 0) {
                    if (v !== undefined && v !== null) {
                        const strVal = String(v);
                        typedList.forEach((pt) => {
                            if (!pt.sampleValue) pt.sampleValue = strVal;
                        });
                    }
                    return;
                }
                addPoint(trimmed, '', v);
            });
        }
    }

    // Also collapse any empty-cmdtype entry when a typed entry exists for the same name.
    const result = [];
    map.forEach((pt) => {
        if (!pt.cmdtype) {
            const typedList = typedByName.get(pt.name);
            if (typedList && typedList.length > 0) {
                if (pt.sampleValue) {
                    typedList.forEach((target) => {
                        if (!target.sampleValue) target.sampleValue = pt.sampleValue;
                    });
                }
                return;
            }
        }
        result.push(pt);
    });

    return result;
}

export function buildSinglePointBinding(device, point, sourceHost = '', options = {}) {
    const devId = String(device.id);
    const devName = String(device.DeviceName || device.name || devId);
    const type = String(device.LinkMode || device.type || '1');
    const useSlave = options && options.useSlaveId !== undefined
        ? Boolean(options.useSlaveId)
        : (typeof localStorage !== 'undefined' && localStorage.getItem('UseSlaveID') === '1');
    const src = useSlave && device.SlaveID && device.ServerIP
        ? `${device.ServerIP}@${device.SlaveID}`
        : (device.src || '1');
    const rec = {
        key: devId,
        name: point.name,
        type,
        src,
        cmdtype: point.cmdtype || '',
        devName,
    };
    if (sourceHost) rec.sourceHost = sourceHost;
    return rec;
}

export async function loadPickerDevices(explicitHost = '', force = false) {
    const host = getActiveSourceHost(explicitHost);
    const cached = deviceListCache.get(host);
    if (!force && cached && (Date.now() - cached.ts) < 30000) {
        return cached.devices;
    }
    let list = [];
    let succeeded = false;
    try {
        const res = await httpsend.getDataFrom(host, 'GetDeviceListKey', { ComboBox: 'all' });
        if (res && Array.isArray(res.data)) { list = res.data; succeeded = true; }
        else if (res && res.data && Array.isArray(res.data.info)) { list = res.data.info; succeeded = true; }
    } catch (e) {
        list = [];
    }
    if (!list.length) {
        try {
            const res = await httpsend.getDataFrom(host, 'GetDeviceListKey', { ComboBox: '1' });
            if (res && Array.isArray(res.data)) { list = res.data; succeeded = true; }
        } catch (e) {
            list = [];
        }
    }
    if (succeeded) {
        deviceListCache.set(host, { ts: Date.now(), devices: list });
    }
    return list;
}

export async function loadPickerDevicePoints(device, explicitHost = '', force = false) {
    if (!device || !device.id) return [];
    const host = getActiveSourceHost(explicitHost);
    const key = `${host}::${device.id}`;
    const cached = devicePointsCache.get(key);
    if (!force && cached && (Date.now() - cached.ts) < 30000) {
        return cached.points;
    }
    let commandRows = [];
    let succeeded = false;
    try {
        const res = await httpsend.getDataFrom(host, 'GetDeviceCommandListKey', {
            DevID: device.id,
            ComboBox: '1',
        });
        if (res && Array.isArray(res.data)) { commandRows = res.data; succeeded = true; }
        else if (res && res.data && Array.isArray(res.data.info)) { commandRows = res.data.info; succeeded = true; }
    } catch (e) {
        commandRows = [];
    }
    const points = extractPointsFromDeviceAndCommands(device, commandRows);
    if (succeeded) {
        devicePointsCache.set(key, { ts: Date.now(), points });
    }
    return points;
}

export function formatBoundPointBadge(dataKey) {
    if (!dataKey || typeof dataKey !== 'object') return '';
    const devId = dataKey.key || dataKey.devkey || '';
    const devLabel = dataKey.devName || dataKey.dev || (devId ? `#${devId}` : '');
    const pointName = dataKey.name || '';
    if (!devLabel && !pointName) return '';
    return devLabel && pointName ? `${devLabel} · ${pointName}` : (pointName || devLabel);
}

export function PointBindPickerModal({
    open,
    title,
    currentDataKey,
    currentTemplatePoint,
    sourceHost = '',
    onSelect,
    onClear,
    onClose,
}) {
    const [devices, setDevices] = useState([]);
    const [loadingDevices, setLoadingDevices] = useState(false);
    const [selectedDevId, setSelectedDevId] = useState('');
    const [points, setPoints] = useState([]);
    const [loadingPoints, setLoadingPoints] = useState(false);
    const [keyword, setKeyword] = useState('');
    const resolvedHost = getActiveSourceHost(sourceHost);

    const currentDevKey = (currentDataKey && (currentDataKey.key || currentDataKey.devkey))
        ? String(currentDataKey.key || currentDataKey.devkey)
        : '';
    useEffect(() => {
        if (!open) return undefined;
        let active = true;
        const initialDevId = currentDevKey || lastSelectedDeviceId;
        setSelectedDevId(initialDevId || '');
        setKeyword('');
        setLoadingDevices(true);
        loadPickerDevices(resolvedHost)
            .then((list) => {
                if (!active) return;
                setDevices(list);
                if (!initialDevId && list.length > 0 && lastSelectedDeviceId) {
                    setSelectedDevId(lastSelectedDeviceId);
                }
            })
            .finally(() => {
                if (active) setLoadingDevices(false);
            });
        return () => { active = false; };
    }, [open, currentDevKey, resolvedHost]);

    const selectedDevice = useMemo(() => (
        devices.find((d) => String(d.id) === String(selectedDevId)) || null
    ), [devices, selectedDevId]);

    useEffect(() => {
        if (!open || !selectedDevice) {
            setPoints([]);
            return undefined;
        }
        let active = true;
        setLoadingPoints(true);
        loadPickerDevicePoints(selectedDevice, resolvedHost)
            .then((list) => {
                if (active) setPoints(list);
            })
            .finally(() => {
                if (active) setLoadingPoints(false);
            });
        return () => { active = false; };
    }, [open, selectedDevice, resolvedHost]);

    const deviceOptions = useMemo(() => devices.map((d) => ({
        value: String(d.id),
        label: `${d.DeviceName || d.id} (#${d.id})`,
    })), [devices]);

    const filteredPoints = useMemo(() => {
        const q = keyword.trim().toLowerCase();
        if (!q) return points;
        return points.filter((p) => (
            p.name.toLowerCase().includes(q)
            || (p.cmdtype && p.cmdtype.toLowerCase().includes(q))
        ));
    }, [points, keyword]);

    if (!open) return null;

    const handleChoosePoint = (point) => {
        if (!selectedDevice || !point) return;
        lastSelectedDeviceId = String(selectedDevice.id);
        const dataKey = buildSinglePointBinding(selectedDevice, point, resolvedHost);
        onSelect({
            dataKey,
            templatePoint: point.name,
            device: selectedDevice,
            point,
        });
        onClose();
    };

    const currentPointName = (currentDataKey && currentDataKey.name) || currentTemplatePoint || '';

    return (
        <ConfigProvider theme={pickerTheme}>
            <div
                className="iw-batch-modal-backdrop iw-point-picker-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label={title || t('pointPicker.title')}
                onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
            >
                <div className="iw-batch-modal iw-point-picker-modal">
                    <div className="iw-batch-modal-header">
                        <span>{title || t('pointPicker.title')}</span>
                        <button type="button" className="iw-editor-mini-btn" aria-label={t('common.close')} onClick={onClose}>
                            <Close fontSize="small" />
                        </button>
                    </div>
                    <div className="iw-batch-modal-body">
                        <div className="iw-editor-row" style={{ marginBottom: 10 }}>
                            <label style={{ width: 74, fontSize: 13 }}>{t('pointPicker.device')}</label>
                            <Select
                                showSearch
                                allowClear
                                loading={loadingDevices}
                                style={{ flex: 1 }}
                                popupClassName="iw-batch-select-dropdown"
                                dropdownStyle={{ zIndex: 100200 }}
                                placeholder={t('batchBind.selectDevice')}
                                value={selectedDevId || undefined}
                                onChange={(val) => {
                                    const next = val ? String(val) : '';
                                    setSelectedDevId(next);
                                    if (next) lastSelectedDeviceId = next;
                                }}
                                optionFilterProp="label"
                                options={deviceOptions}
                            />
                        </div>

                        <div className="iw-editor-row" style={{ marginBottom: 10 }}>
                            <label style={{ width: 74, fontSize: 13 }}>{t('pointPicker.search')}</label>
                            <input
                                type="text"
                                className="iw-point-picker-search"
                                value={keyword}
                                placeholder={t('pointPicker.searchPlaceholder')}
                                onChange={(e) => setKeyword(e.target.value)}
                            />
                        </div>

                        <div className="iw-point-picker-list">
                            {!selectedDevId && (
                                <div className="iw-point-picker-empty">{t('pointPicker.selectDeviceFirst')}</div>
                            )}
                            {selectedDevId && loadingPoints && (
                                <div className="iw-point-picker-empty">{t('batchBind.loadingPoints')}</div>
                            )}
                            {selectedDevId && !loadingPoints && filteredPoints.length === 0 && (
                                <div className="iw-point-picker-empty">{t('pointPicker.noPoints')}</div>
                            )}
                            {selectedDevId && !loadingPoints && filteredPoints.map((pt) => {
                                const isCurrent = currentPointName && pt.name === currentPointName
                                    && currentDataKey && String(currentDataKey.key || currentDataKey.devkey || '') === String(selectedDevId);
                                return (
                                    <button
                                        key={`${pt.name}::${pt.cmdtype}`}
                                        type="button"
                                        className={`iw-point-picker-item${isCurrent ? ' is-selected' : ''}`}
                                        onClick={() => handleChoosePoint(pt)}
                                    >
                                        <span className="iw-point-picker-name" title={pt.name}>{pt.name}</span>
                                        <span className="iw-point-picker-meta">
                                            {pt.cmdtype && <span className="iw-point-picker-cmd">{pt.cmdtype}</span>}
                                            {pt.sampleValue !== '' && <span className="iw-point-picker-val">{pt.sampleValue}</span>}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="iw-batch-modal-footer">
                        {onClear && currentDataKey && (
                            <Button danger onClick={() => { onClear(); onClose(); }}>
                                {t('pointPicker.clearBinding')}
                            </Button>
                        )}
                        <Button onClick={onClose}>{t('common.close')}</Button>
                    </div>
                </div>
            </div>
        </ConfigProvider>
    );
}

export function PointBindControl({
    templatePoint = '',
    dataKey = null,
    placeholder,
    title,
    sourceHost = '',
    onTemplateChange,
    onPick,
    onClear,
    compact = false,
}) {
    const [open, setOpen] = useState(false);
    const boundBadge = formatBoundPointBadge(dataKey);

    return (
        <div className={`iw-point-bind-wrap${compact ? ' is-compact' : ''}`}>
            <div className="iw-point-bind-input-row">
                <input
                    type="text"
                    value={templatePoint || ''}
                    readOnly={!onTemplateChange}
                    placeholder={placeholder || t('dataEnhance.templatePointPlaceholder')}
                    onChange={(e) => onTemplateChange && onTemplateChange(e.target.value)}
                />
                <button
                    type="button"
                    className={`iw-editor-mini-btn iw-point-pick-btn${dataKey ? ' is-bound' : ''}`}
                    title={boundBadge || t('pointPicker.pickHint')}
                    onClick={() => setOpen(true)}
                >
                    {t('pointPicker.pick')}
                </button>
            </div>
            {boundBadge && (
                <div className="iw-point-bound-chip" title={boundBadge}>
                    <span>{boundBadge}</span>
                    {onClear && (
                        <button
                            type="button"
                            className="iw-point-clear-btn"
                            aria-label={t('pointPicker.clearBinding')}
                            onClick={onClear}
                        >
                            ×
                        </button>
                    )}
                </div>
            )}
            <PointBindPickerModal
                open={open}
                title={title}
                currentDataKey={dataKey}
                currentTemplatePoint={templatePoint}
                sourceHost={sourceHost}
                onSelect={onPick}
                onClear={onClear}
                onClose={() => setOpen(false)}
            />
        </div>
    );
}

const sameDataKey = (a, b) => {
    if (!a || !b) return false;
    return String(a.key || a.devkey || '') === String(b.key || b.devkey || '')
        && String(a.name || '') === String(b.name || '')
        && String(a.cmdtype || '') === String(b.cmdtype || '');
};

export function MultiPointBindControl({
    templatePoint = '',
    dataKey = null,
    dataKeys = [],
    aggregateMode = 'avg',
    placeholder,
    title,
    sourceHost = '',
    onTemplateChange,
    onChange,
    compact = false,
}) {
    const [addOpen, setAddOpen] = useState(false);
    const list = Array.isArray(dataKeys) && dataKeys.length > 0
        ? dataKeys.filter(Boolean)
        : (dataKey ? [dataKey] : []);

    const emitList = (nextList, nextTemplate, nextAgg) => {
        if (!onChange) return;
        const clean = (Array.isArray(nextList) ? nextList : []).filter(Boolean);
        onChange({
            dataKey: clean.length > 0 ? clean[0] : null,
            dataKeys: clean.length > 1 ? clean : [],
            templatePoint: nextTemplate !== undefined ? nextTemplate : templatePoint,
            aggregateMode: nextAgg !== undefined ? nextAgg : aggregateMode,
        });
    };

    const handleAddPick = ({ dataKey: picked, templatePoint: pickedName }) => {
        if (!picked) return;
        const exists = list.some((item) => sameDataKey(item, picked));
        const nextList = exists ? list : list.concat(picked);
        const nextTpl = templatePoint || pickedName || '';
        const nextAgg = nextList.length > 1 && (!aggregateMode || aggregateMode === 'first')
            ? 'avg'
            : (aggregateMode || 'avg');
        emitList(nextList, nextTpl, nextAgg);
    };

    const handleRemoveAt = (idx) => {
        const nextList = list.filter((_, i) => i !== idx);
        emitList(nextList, templatePoint, aggregateMode);
    };

    return (
        <div className="iw-multi-bind-wrap">
            {list.length <= 1 ? (
                <PointBindControl
                    compact={compact}
                    templatePoint={templatePoint}
                    dataKey={list[0] || null}
                    placeholder={placeholder}
                    title={title}
                    sourceHost={sourceHost}
                    onTemplateChange={(val) => {
                        if (onTemplateChange) onTemplateChange(val);
                        else emitList(list, val, aggregateMode);
                    }}
                    onPick={({ dataKey: picked, templatePoint: pickedName }) => {
                        emitList(picked ? [picked] : [], pickedName || templatePoint, aggregateMode);
                    }}
                    onClear={() => emitList([], templatePoint, aggregateMode)}
                />
            ) : (
                <div className="iw-multi-bind-list">
                    <div className="iw-multi-bind-agg-row">
                        <span className="iw-multi-bind-count">
                            {t('industrialWidgetsV6.boundCount').replace('{count}', String(list.length))}
                        </span>
                        <select
                            className="iw-multi-bind-agg-select"
                            value={aggregateMode || 'avg'}
                            onChange={(e) => emitList(list, templatePoint, e.target.value)}
                        >
                            <option value="avg">{t('industrialWidgetsV6.aggAvg')}</option>
                            <option value="max">{t('industrialWidgetsV6.aggMax')}</option>
                            <option value="min">{t('industrialWidgetsV6.aggMin')}</option>
                            <option value="sum">{t('industrialWidgetsV6.aggSum')}</option>
                        </select>
                    </div>
                    {list.map((dk, idx) => {
                        const badge = formatBoundPointBadge(dk) || `#${idx + 1}`;
                        return (
                            <div key={`${dk.key || dk.devkey || idx}_${dk.name || ''}_${idx}`} className="iw-point-bound-chip" title={badge}>
                                <span>{badge}</span>
                                <button
                                    type="button"
                                    className="iw-point-clear-btn"
                                    aria-label={t('pointPicker.clearBinding')}
                                    onClick={() => handleRemoveAt(idx)}
                                >
                                    ×
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
            <button
                type="button"
                className="iw-multi-bind-add-btn"
                onClick={() => setAddOpen(true)}
            >
                + {list.length === 0 ? t('industrialWidgetsV6.pickPoint') : t('industrialWidgetsV6.addAggPoint')}
            </button>
            <PointBindPickerModal
                open={addOpen}
                title={title}
                currentDataKey={null}
                currentTemplatePoint={templatePoint}
                sourceHost={sourceHost}
                onSelect={handleAddPick}
                onClose={() => setAddOpen(false)}
            />
        </div>
    );
}
