import React, { useEffect, useMemo, useState } from 'react';
import { Button, ConfigProvider, Select, Checkbox, message, theme } from 'antd';
import Close from '@mui/icons-material/Close';
import { t } from '../i18n';
import {
    applyBatchDeviceBinding,
    collectTemplateBindTargets,
    replaceDeviceAcrossShapes,
} from './dataEnhancements';
import { collectIndustrialWidgetBindings } from './industrialWidgets';
import { loadPickerDevicePoints, loadPickerDevices } from './PointBindPicker';

const batchDialogTheme = {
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

const collectBoundDeviceIds = (shapes, scopeIds) => {
    const scopeSet = Array.isArray(scopeIds) && scopeIds.length > 0 ? new Set(scopeIds) : null;
    const ids = new Set();
    (Array.isArray(shapes) ? shapes : []).forEach((shape) => {
        if (!shape || !shape.moduleJson) return;
        if (scopeSet && !scopeSet.has(shape.id)) return;
        const mAttrs = shape.moduleJson.attrs || {};
        const list = [
            ...(Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey : []),
            ...collectIndustrialWidgetBindings(shape),
        ];
        list.forEach((b) => {
            if (!b || typeof b !== 'object') return;
            const id = b.key || b.devkey || b.deveventskey;
            if (id !== undefined && id !== null && String(id).trim()) {
                ids.add(String(id));
            }
        });
        if (mAttrs.alarmListFilter && Array.isArray(mAttrs.alarmListFilter.deviceIds)) {
            mAttrs.alarmListFilter.deviceIds.forEach((id) => {
                if (id !== undefined && id !== null && String(id).trim()) ids.add(String(id));
            });
        }
    });
    return [...ids];
};

export default function BatchBindDialog({ open, shapes, scopeIds, sourceHost, onClose, onApply }) {
    const [tab, setTab] = useState('template');
    const [devices, setDevices] = useState([]);
    const [loadingDevices, setLoadingDevices] = useState(false);
    const [targetDeviceId, setTargetDeviceId] = useState('');
    const [pointResult, setPointResult] = useState(null);
    const [displayCount, setDisplayCount] = useState(30);
    const [overrides, setOverrides] = useState({});
    const [loadingPoints, setLoadingPoints] = useState(false);
    const [bindAlarmScope, setBindAlarmScope] = useState(true);
    const [replacePairs, setReplacePairs] = useState({});

    const scopedShapes = useMemo(() => {
        if (!Array.isArray(scopeIds) || scopeIds.length === 0) return shapes || [];
        const set = new Set(scopeIds);
        return (shapes || []).filter((s) => s && set.has(s.id));
    }, [shapes, scopeIds]);

    const templateTargets = useMemo(() => collectTemplateBindTargets(scopedShapes), [scopedShapes]);
    const boundDeviceIds = useMemo(() => collectBoundDeviceIds(shapes, scopeIds), [shapes, scopeIds]);

    useEffect(() => {
        if (!open) return;
        setTab('template');
        setTargetDeviceId('');
        setReplacePairs({});
        let active = true;
        setDevices([]);
        setLoadingDevices(true);
        loadPickerDevices(sourceHost || '')
            .then((list) => {
                if (active) setDevices(list);
            })
            .catch(() => {
                if (active) setDevices([]);
            })
            .finally(() => {
                if (active) setLoadingDevices(false);
            });
        return () => { active = false; };
    }, [open, sourceHost]);

    const selectedDevice = useMemo(() => (
        devices.find((d) => String(d.id) === String(targetDeviceId)) || null
    ), [devices, targetDeviceId]);

    useEffect(() => {
        setPointResult(null);
        setDisplayCount(30);
        setOverrides({});
        setLoadingPoints(false);
        if (!open || !selectedDevice) {
            return;
        }
        let active = true;
        setLoadingPoints(true);
        loadPickerDevicePoints(selectedDevice, sourceHost || '')
            .then((list) => {
                if (active) setPointResult({ device: selectedDevice, sourceHost, list });
            })
            .catch(() => {
                if (active) setPointResult(null);
            })
            .finally(() => {
                if (active) setLoadingPoints(false);
            });
        return () => { active = false; };
    }, [open, selectedDevice, sourceHost]);

    const deviceOptions = useMemo(() => devices.map((d) => ({
        value: String(d.id),
        label: `${d.DeviceName || d.id} (#${d.id})`,
    })), [devices]);

    const devicePoints = pointResult && pointResult.device === selectedDevice && pointResult.sourceHost === sourceHost
        ? pointResult.list : null;
    const previewMatch = useMemo(() => {
        if (!open || loadingDevices || loadingPoints || !selectedDevice || !devicePoints || devicePoints.length === 0) return null;
        return applyBatchDeviceBinding(shapes, { ...selectedDevice, sourceHost: sourceHost || '' }, devicePoints, {
            scopeIds,
            bindAlarmScope, overrides,
        });
    }, [open, loadingDevices, loadingPoints, selectedDevice, devicePoints, shapes, scopeIds, sourceHost, bindAlarmScope, overrides]);

    const pointOptions = useMemo(() => (devicePoints || []).map((pt, index) => ({
        label: pt.name + (pt.cmdtype ? ' [' + pt.cmdtype + ']' : ''), value: index,
    })), [devicePoints]);
    if (!open) return null;

    const handleApplyTemplateBind = () => {
        if (!selectedDevice || !previewMatch) return;
        onApply(previewMatch.shapes);
        message.success(
            t('batchBind.appliedSummary')
                .replace('{matched}', String(previewMatch.matchedCount))
                .replace('{unmatched}', String(previewMatch.unmatchedCount))
        );
        onClose();
    };

    const handleApplyReplace = () => {
        const scopedSet = new Set(boundDeviceIds.map(String));
        const replacements = Object.keys(replacePairs)
            .filter((oldId) => scopedSet.has(String(oldId)) && replacePairs[oldId] && String(replacePairs[oldId]) !== String(oldId))
            .map((oldId) => {
                const newDev = devices.find((d) => String(d.id) === String(replacePairs[oldId]));
                return {
                    oldId,
                    newId: replacePairs[oldId],
                    newName: newDev ? newDev.DeviceName : '',
                };
            });
        if (replacements.length === 0) {
            onClose();
            return;
        }
        const res = replaceDeviceAcrossShapes(shapes, replacements, scopeIds);
        onApply(res.shapes);
        message.success(t('batchBind.replacedSummary').replace('{count}', String(res.updatedCount)));
        onClose();
    };

    return (
        <ConfigProvider theme={batchDialogTheme}>
        <div
            className="iw-batch-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={t('batchBind.title')}
            onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
        >
            <div className="iw-batch-modal">
                <div className="iw-batch-modal-header">
                    <span>{t('batchBind.title')}</span>
                    <button type="button" className="iw-editor-mini-btn" aria-label={t('common.close')} onClick={onClose}>
                        <Close fontSize="small" />
                    </button>
                </div>
                <div className="iw-batch-modal-body">
                    <div className="iw-batch-tabs">
                        <button
                            type="button"
                            className={`iw-batch-tab${tab === 'template' ? ' is-active' : ''}`}
                            onClick={() => setTab('template')}
                        >
                            {t('batchBind.tabTemplate')} ({templateTargets.length})
                        </button>
                        <button
                            type="button"
                            className={`iw-batch-tab${tab === 'replace' ? ' is-active' : ''}`}
                            onClick={() => setTab('replace')}
                        >
                            {t('batchBind.tabReplace')} ({boundDeviceIds.length})
                        </button>
                    </div>

                    {tab === 'template' ? (
                        <div>
                            <div style={{ marginBottom: 8, fontSize: 12, color: '#9DBCE8' }}>
                                {t('batchBind.templateHint')}
                            </div>
                            <div className="iw-editor-row">
                                <label style={{ width: 92, fontSize: 13 }}>{t('batchBind.targetDevice')}</label>
                                <Select
                                    showSearch
                                    allowClear
                                    loading={loadingDevices}
                                    style={{ flex: 1 }}
                                    popupClassName="iw-batch-select-dropdown"
                                    dropdownStyle={{ zIndex: 100100 }}
                                    placeholder={t('batchBind.selectDevice')}
                                    value={targetDeviceId || undefined}
                                    onChange={(val) => setTargetDeviceId(val || '')}
                                    optionFilterProp="label"
                                    options={deviceOptions}
                                />
                            </div>
                            <div style={{ marginTop: 8 }}>
                                <Checkbox checked={bindAlarmScope} onChange={(e) => setBindAlarmScope(e.target.checked)}>
                                    <span style={{ color: '#DCEBFF', fontSize: 12 }}>{t('batchBind.bindAlarmScope')}</span>
                                </Checkbox>
                            </div>
                            <div className="iw-batch-summary">
                                <div>{t('batchBind.detectedTargets').replace('{count}', String(templateTargets.length))}</div>
                                {loadingPoints && <div>{t('batchBind.loadingPoints')}</div>}
                                {!loadingPoints && selectedDevice && (
                                    <div>{t('batchBind.devicePointsCount').replace('{count}', String(devicePoints ? devicePoints.length : 0))}</div>
                                )}
                                {previewMatch && (
                                    <>
                                        <div style={{ color: '#34E5B8', marginTop: 4 }}>
                                            {t('batchBind.matchPreview')
                                                .replace('{matched}', String(previewMatch.matchedCount))
                                                .replace('{unmatched}', String(previewMatch.unmatchedCount))}
                                        </div>
                                        <div className="vi-match-list">
                                            {previewMatch.details.slice(0, displayCount).map((row, i) => (
                                                <div key={i} className="vi-match-row">
                                                    <span title={String(row.id)}>{row.name}<small> #{row.id}</small></span>
                                                    <span style={{color: row.hit && !row.retained ? '#5eead4' : '#ffbf69'}}>
                                                        {t('assist.' + row.status)}{row.retained ? ' / ' + t('assist.retained') : ''}
                                                    </span>
                                                    <Select popupClassName="iw-batch-select-dropdown" showSearch allowClear size="small" optionFilterProp="label"
                                                        placeholder={t('assist.choose')} value={row.hit ? devicePoints.indexOf(row.hit) : undefined}
                                                        options={pointOptions}
                                                        onChange={value => setOverrides(old => ({ ...old, [row.token]: value }))} />
                                                </div>
                                            ))}
                                            {previewMatch.details.length > displayCount && <Button size="small"
                                                onClick={() => setDisplayCount(n => n + 30)}>{t('assist.more')}</Button>}
                                        </div>
                                        {previewMatch.unmatchedNames.length > 0 && (
                                            <div style={{ color: '#F7B955', marginTop: 4 }}>
                                                {t('batchBind.unmatchedList')}: {previewMatch.unmatchedNames.slice(0, 12).join(', ')}
                                                {previewMatch.unmatchedNames.length > 12 ? ` (+${previewMatch.unmatchedNames.length - 12})` : ''}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div>
                            <div style={{ marginBottom: 8, fontSize: 12, color: '#9DBCE8' }}>
                                {t('batchBind.replaceHint')}
                            </div>
                            {boundDeviceIds.length === 0 ? (
                                <div className="iw-batch-summary">{t('batchBind.noBoundDevices')}</div>
                            ) : (
                                boundDeviceIds.map((oldId) => {
                                    const oldDev = devices.find((d) => String(d.id) === String(oldId));
                                    const oldLabel = oldDev ? `${oldDev.DeviceName} (#${oldId})` : `#${oldId}`;
                                    return (
                                        <div key={oldId} className="iw-editor-row">
                                            <input readOnly value={oldLabel} style={{ background: '#141B23', color: '#B4C3D4', border: '1px solid #323D4B', padding: '5px 8px', borderRadius: 4 }} />
                                            <span>→</span>
                                            <Select
                                                showSearch
                                                allowClear
                                                loading={loadingDevices}
                                                style={{ flex: 1 }}
                                                popupClassName="iw-batch-select-dropdown"
                                                dropdownStyle={{ zIndex: 100100 }}
                                                placeholder={t('batchBind.selectReplacement')}
                                                value={replacePairs[oldId] || undefined}
                                                onChange={(val) => setReplacePairs((prev) => ({ ...prev, [oldId]: val }))}
                                                optionFilterProp="label"
                                                options={deviceOptions}
                                            />
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}
                </div>
                <div className="iw-batch-modal-footer">
                    <Button onClick={onClose}>{t('common.close')}</Button>
                    {tab === 'template' ? (
                        <Button
                            type="primary"
                            disabled={!previewMatch || previewMatch.matchedCount === 0}
                            onClick={handleApplyTemplateBind}
                        >
                            {t('batchBind.applyBind')}
                        </Button>
                    ) : (
                        <Button
                            type="primary"
                            disabled={boundDeviceIds.length === 0}
                            onClick={handleApplyReplace}
                        >
                            {t('batchBind.applyReplace')}
                        </Button>
                    )}
                </div>
            </div>
        </div>
        </ConfigProvider>
    );
}
