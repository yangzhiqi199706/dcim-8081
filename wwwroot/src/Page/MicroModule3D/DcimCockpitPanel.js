import React, { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';
import {
    ALARM_LEVEL_VISUALS,
    fetchTelemetryDeviceCatalog,
    fetchTelemetryDevicePoints,
} from './telemetry';

const COCKPIT_LIMIT_EXCLUDE_RE = /\u9ad8\u9650|\u4f4e\u9650|\u4e0a\u9650|\u4e0b\u9650|\u8bbe\u5b9a|\u8bbe\u7f6e|\u9608\u503c|\u62a5\u8b66|\u544a\u8b66|\u4fdd\u62a4|\u7d22\u5f15|limit|setpoint|alarm|thresh/i;

const getMetricRawText = (metric) => {
    if (!metric) return '';
    if (metric.valueText !== undefined && metric.valueText !== null && metric.valueText !== '') {
        return String(metric.valueText);
    }
    if (metric.value !== undefined && metric.value !== null && metric.value !== '') {
        return String(metric.value);
    }
    return '';
};

const findMetric = (metrics, keywords, { excludeRe = null } = {}) => {
    if (!Array.isArray(metrics)) return null;
    return metrics.find((m) => {
        if (!m || m.isEnum === true) return false;
        const name = String(m.label || m.pointKey || m.name || m.key || '').toLowerCase();
        if (COCKPIT_LIMIT_EXCLUDE_RE.test(name)) return false;
        if (excludeRe && excludeRe.test(name)) return false;
        return keywords.some((kw) => name.includes(kw));
    }) || null;
};

const formatMetricVal = (metric) => {
    const val = getMetricRawText(metric);
    if (!val || val === '--') return '--';
    const unit = metric.unit ? ` ${metric.unit}` : '';
    return `${val}${unit}`;
};

const collectLiveSummary = (layout, telemetrySnapshot, effectiveLightStrip, effectiveThermalField) => {
    const devices = layout && layout.allByUid ? Object.values(layout.allByUid).filter((d) => d && d.visible) : [];
    const byUid = (telemetrySnapshot && telemetrySnapshot.byUid) || {};
    const alarmByUid = (telemetrySnapshot && telemetrySnapshot.alarmByUid) || {};

    let boundCount = 0;
    let onlineCount = 0;
    let totalPowerKw = 0;
    let hasPowerKw = false;
    const coolingDevices = [];
    const powerDevices = [];

    devices.forEach((dev) => {
        const entry = byUid[dev.uid] || null;
        if (entry) {
            boundCount += 1;
            if (!entry.error && entry.status !== 'offline') onlineCount += 1;
        }
        const metrics = (entry && Array.isArray(entry.allMetrics) && entry.allMetrics.length > 0)
            ? entry.allMetrics
            : ((entry && Array.isArray(entry.metrics)) ? entry.metrics : []);
        if (dev.type === 'cooling') {
            coolingDevices.push({ dev, entry, metrics, alarm: alarmByUid[dev.uid] || null });
        } else if (dev.type === 'power') {
            powerDevices.push({ dev, entry, metrics, alarm: alarmByUid[dev.uid] || null });
            const pMetric = findMetric(metrics, ['\u603b\u6709\u529f', '\u6709\u529f\u529f\u7387', '\u603b\u529f\u7387', '\u529f\u7387', 'power', 'kw'], { excludeRe: /\u529f\u7387\u56e0\u6570|power\s*factor|\bpf\b/i });
            const num = pMetric ? parseFloat(getMetricRawText(pMetric)) : NaN;
            if (Number.isFinite(num)) {
                totalPowerKw += num;
                hasPowerKw = true;
            }
        }
    });

    const stripAlarms = (effectiveLightStrip && Array.isArray(effectiveLightStrip.alarms)) ? effectiveLightStrip.alarms : [];
    const deviceAlarms = Object.keys(alarmByUid).map((uid) => {
        const al = alarmByUid[uid];
        const dev = layout && layout.allByUid ? layout.allByUid[uid] : null;
        return {
            id: `dev-${uid}`,
            matchedUid: uid,
            deviceName: (dev && (dev.name || dev.code)) || uid,
            level: Number(al && al.maxLevel) || 4,
            levelName: (al && al.levelName) || `Lv${Number(al && al.maxLevel) || 4}`,
            colorHex: (al && al.colorHex) || (ALARM_LEVEL_VISUALS[Number(al && al.maxLevel) || 4] || ALARM_LEVEL_VISUALS[4]).colorHex,
            message: (al && (al.summary || al.message || al.title)) || t('microModule3D.dcimAlarmActive'),
            time: (al && al.time) || '',
        };
    });

    const mergedAlarms = stripAlarms.length > 0 ? stripAlarms : deviceAlarms;
    const avgTemp = effectiveThermalField && Number.isFinite(Number(effectiveThermalField.avgTempC))
        ? Number(effectiveThermalField.avgTempC)
        : null;
    const peakTemp = effectiveThermalField && Number.isFinite(Number(effectiveThermalField.peakTempC))
        ? Number(effectiveThermalField.peakTempC)
        : null;

    return {
        devices,
        boundCount,
        onlineCount,
        coolingDevices,
        powerDevices,
        mergedAlarms,
        alarmCount: mergedAlarms.length,
        avgTemp,
        peakTemp,
        totalPowerKw: hasPowerKw ? Math.round(totalPowerKw * 10) / 10 : null,
    };
};

export function CockpitPointBindingEditor({
    bindings = [],
    onChange,
    fixedCount = 0,
    slotLabels = null,
}) {
    const [devices, setDevices] = useState([]);
    const [loadingDevices, setLoadingDevices] = useState(false);
    const [pointsByDevId, setPointsByDevId] = useState({});
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        let active = true;
        setLoadingDevices(true);
        fetchTelemetryDeviceCatalog('')
            .then((rows) => {
                if (!active) return;
                setDevices(Array.isArray(rows) ? rows : []);
                const initialPts = {};
                (rows || []).forEach((d) => {
                    if (d && d.id && Array.isArray(d.points) && d.points.length > 0) {
                        initialPts[d.id] = d.points;
                    }
                });
                if (Object.keys(initialPts).length > 0) {
                    setPointsByDevId((prev) => ({ ...initialPts, ...prev }));
                }
            })
            .catch(() => {
                if (active) setDevices([]);
            })
            .finally(() => {
                if (active) setLoadingDevices(false);
            });
        return () => {
            active = false;
        };
    }, [reloadTick]);

    const list = fixedCount > 0
        ? Array.from({ length: fixedCount }, (_, i) => (bindings[i] || { label: '', deviceId: '', deviceName: '', pointKey: '', pointLabel: '', unit: '' }))
        : (Array.isArray(bindings) ? bindings : []);

    const inFlightDevIdsRef = useRef(new Set());
    const ensurePointsLoaded = (devId) => {
        const key = String(devId || '').trim();
        if (!key) return;
        if (Object.prototype.hasOwnProperty.call(pointsByDevId, key)) return;
        if (inFlightDevIdsRef.current.has(key)) return;
        inFlightDevIdsRef.current.add(key);
        fetchTelemetryDevicePoints('', key)
            .then((pts) => {
                setPointsByDevId((prev) => ({
                    ...prev,
                    [key]: Array.isArray(pts) ? pts : [],
                }));
            })
            .catch(() => {
                // Keep uncached on network failure so manual retry can recover
            })
            .finally(() => {
                inFlightDevIdsRef.current.delete(key);
            });
    };

    useEffect(() => {
        list.forEach((b) => {
            if (b && b.deviceId) ensurePointsLoaded(b.deviceId);
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bindings]);

    const updateRow = (idx, patch) => {
        const next = list.map((row, i) => (i === idx ? { ...row, ...patch } : row));
        onChange(next);
    };

    const removeRow = (idx) => {
        if (fixedCount > 0) {
            updateRow(idx, { label: '', deviceId: '', deviceName: '', pointKey: '', pointLabel: '', unit: '' });
            return;
        }
        onChange(list.filter((_, i) => i !== idx));
    };

    const addRow = () => {
        onChange([...list, { label: '', deviceId: '', deviceName: '', pointKey: '', pointLabel: '', unit: '' }]);
    };

    return (
        <div className="mm3d-cockpit-bind-editor">
            <div className="mm3d-cockpit-bind-head">
                <span>{loadingDevices ? t('microModule3D.cockpitLoadingDevices') : `${t('microModule3D.cockpitManualBindHint')} (${devices.length})`}</span>
                <button type="button" className="mm3d-mini-btn" onClick={() => setReloadTick((n) => n + 1)}>
                    {t('microModule3D.cockpitRefreshDevices')}
                </button>
            </div>
            {list.map((row, idx) => {
                const pts = row.deviceId ? (pointsByDevId[row.deviceId] || []) : [];
                return (
                    <div key={idx} className="mm3d-cockpit-bind-row">
                        <div className="mm3d-cockpit-bind-row-top">
                            <span className="mm3d-cockpit-bind-idx">
                                {(slotLabels && slotLabels[idx]) || `#${idx + 1}`}
                            </span>
                            <input
                                type="text"
                                className="mm3d-input"
                                placeholder={t('microModule3D.cockpitLabelPlaceholder')}
                                value={row.label || ''}
                                onChange={(e) => updateRow(idx, { label: e.target.value })}
                            />
                            <input
                                type="text"
                                className="mm3d-input"
                                style={{ width: 64, flex: '0 0 64px' }}
                                placeholder={t('microModule3D.cockpitUnitPlaceholder')}
                                value={row.unit || ''}
                                onChange={(e) => updateRow(idx, { unit: e.target.value })}
                            />
                            <button
                                type="button"
                                className="mm3d-mini-btn"
                                onClick={() => removeRow(idx)}
                                title={t('microModule3D.cockpitClearRow')}
                            >
                                ×
                            </button>
                        </div>
                        <div className="mm3d-cockpit-bind-row-selects">
                            <select
                                className="mm3d-select"
                                value={row.deviceId || ''}
                                onChange={(e) => {
                                    const devId = e.target.value;
                                    const dev = devices.find((d) => d.id === devId);
                                    ensurePointsLoaded(devId);
                                    updateRow(idx, {
                                        deviceId: devId,
                                        deviceName: dev ? dev.name : '',
                                        pointKey: '',
                                        pointLabel: '',
                                    });
                                }}
                            >
                                <option value="">{t('microModule3D.cockpitSelectDevice')}</option>
                                {devices.map((d) => (
                                    <option key={d.id} value={d.id}>{d.name}</option>
                                ))}
                            </select>
                            <select
                                className="mm3d-select"
                                value={row.pointKey || ''}
                                disabled={!row.deviceId}
                                onChange={(e) => {
                                    const ptKey = e.target.value;
                                    const pt = pts.find((p) => p.pointKey === ptKey);
                                    updateRow(idx, {
                                        pointKey: ptKey,
                                        pointLabel: pt ? (pt.label || pt.pointKey) : ptKey,
                                        label: row.label || (pt ? (pt.label || pt.pointKey) : ''),
                                        unit: row.unit || (pt ? (pt.unit || '') : ''),
                                    });
                                }}
                            >
                                <option value="">{t('microModule3D.cockpitSelectPoint')}</option>
                                {pts.map((p) => (
                                    <option key={p.pointKey} value={p.pointKey}>
                                        {p.label || p.pointKey}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                );
            })}
            {fixedCount === 0 && list.length < 8 && (
                <button type="button" className="mm3d-btn" style={{ width: '100%' }} onClick={addRow}>
                    {t('microModule3D.cockpitAddPoint')}
                </button>
            )}
        </div>
    );
}

export function DcimKpiStrip({
    topKind = 'dcimKpi',
    topBindings = [],
    moduleName = '',
    layout,
    telemetrySnapshot,
    effectiveLightStrip,
    effectiveThermalField,
}) {
    const summary = useMemo(
        () => collectLiveSummary(layout, telemetrySnapshot, effectiveLightStrip, effectiveThermalField),
        [layout, telemetrySnapshot, effectiveLightStrip, effectiveThermalField]
    );

    const alarmAccent = summary.alarmCount > 0 ? '#f42e2e' : '#44d560';
    const tempAccent = '#38bdf8';
    const stats = (layout && layout.stats) || { it: 0, cooling: 0, power: 0 };

    if (topKind === 'moduleTitle') {
        const stripColor = (effectiveLightStrip && effectiveLightStrip.colorHex) || '#38bdf8';
        return (
            <div className="mm3d-top-banner is-title" data-testid="mm3d-top-banner-title">
                <div className="mm3d-top-banner-side">
                    <span className="mm3d-top-pill">{`${t('microModule3D.type_it')} ${stats.it}`}</span>
                    <span className="mm3d-top-pill">{`${t('microModule3D.type_cooling')} ${stats.cooling}`}</span>
                    <span className="mm3d-top-pill">{`${t('microModule3D.type_power')} ${stats.power}`}</span>
                </div>
                <div className="mm3d-top-banner-center">
                    <strong>{moduleName || t('microModule3D.defaultModuleName')}</strong>
                    <small>{t('microModule3D.topTitleSubtitle')}</small>
                </div>
                <div className="mm3d-top-banner-side is-right">
                    <span className="mm3d-top-status-pill" style={{ borderColor: alarmAccent, color: alarmAccent }}>
                        <span className="mm3d-dcim-lvl-dot" style={{ background: stripColor, boxShadow: `0 0 8px ${stripColor}` }} />
                        <span>{summary.alarmCount > 0 ? `${summary.alarmCount} ${t('microModule3D.dcimKpiAlarms')}` : t('microModule3D.dcimNormal')}</span>
                    </span>
                </div>
            </div>
        );
    }

    if (topKind === 'alarmTicker') {
        const topAlarm = summary.mergedAlarms[0] || null;
        const stripColor = (effectiveLightStrip && effectiveLightStrip.colorHex) || (topAlarm ? topAlarm.colorHex : '#44d560');
        return (
            <div className={`mm3d-top-banner is-ticker${summary.alarmCount > 0 ? ' is-alarm' : ''}`} data-testid="mm3d-top-banner-ticker">
                <span className="mm3d-top-status-pill" style={{ borderColor: stripColor, color: stripColor }}>
                    <span className="mm3d-dcim-lvl-dot" style={{ background: stripColor, boxShadow: `0 0 8px ${stripColor}` }} />
                    <span>{summary.alarmCount > 0 ? `${t('microModule3D.dcimKpiAlarms')} (${summary.alarmCount})` : t('microModule3D.dcimKpiAllNormal')}</span>
                </span>
                <div className="mm3d-top-ticker-text">
                    {topAlarm
                        ? `${topAlarm.deviceName || ''} · ${topAlarm.message || topAlarm.levelName || t('microModule3D.dcimAlarmActive')}`
                        : `${moduleName || t('microModule3D.defaultModuleName')} · ${t('microModule3D.dcimNoAlarms')}`}
                </div>
                <span className="mm3d-top-pill">
                    {`${t('microModule3D.thermalAvgLabel')} ${summary.avgTemp !== null ? `${summary.avgTemp}°C` : '--'}`}
                </span>
            </div>
        );
    }

    let cards;
    if (topKind === 'hybridKpi') {
        cards = [
            {
                key: 'racks',
                label: t('microModule3D.type_it'),
                value: String(stats.it),
                unit: t('assetKpiStrip.unitCount'),
                sub: `${t('microModule3D.dcimKpiDevices')} ${summary.devices.length}`,
                accent: '#38bdf8',
            },
            {
                key: 'bound',
                label: t('microModule3D.dcimKpiBoundPrefix'),
                value: String(summary.boundCount),
                unit: t('assetKpiStrip.unitCount'),
                sub: `${t('microModule3D.type_cooling')} ${stats.cooling} · ${t('microModule3D.type_power')} ${stats.power}`,
                accent: '#44d560',
            },
            {
                key: 'alarms',
                label: t('microModule3D.dcimKpiAlarms'),
                value: String(summary.alarmCount),
                unit: t('microModule3D.dcimUnitItem'),
                sub: summary.alarmCount > 0 ? t('microModule3D.dcimKpiAlarmActive') : t('microModule3D.dcimKpiAllNormal'),
                accent: alarmAccent,
            },
            {
                key: 'temp',
                label: t('microModule3D.dcimKpiAvgTemp'),
                value: summary.avgTemp !== null ? String(summary.avgTemp) : '--',
                unit: '°C',
                sub: summary.peakTemp !== null ? `${t('microModule3D.thermalMaxLabel')} ${summary.peakTemp}°C` : t('microModule3D.dcimKpiThermalSub'),
                accent: tempAccent,
            },
        ];
    } else if (topKind === 'energyKpi') {
        cards = [
            {
                key: 'power',
                label: t('microModule3D.dcimKpiPower'),
                value: summary.totalPowerKw !== null ? String(summary.totalPowerKw) : '--',
                unit: 'kW',
                sub: `${t('microModule3D.type_power')} ${stats.power}`,
                accent: '#a78bfa',
            },
            {
                key: 'avgTemp',
                label: t('microModule3D.dcimKpiAvgTemp'),
                value: summary.avgTemp !== null ? String(summary.avgTemp) : '--',
                unit: '°C',
                sub: t('microModule3D.dcimKpiThermalSub'),
                accent: tempAccent,
            },
            {
                key: 'peakTemp',
                label: t('microModule3D.thermalMaxLabel'),
                value: summary.peakTemp !== null ? String(summary.peakTemp) : '--',
                unit: '°C',
                sub: t('microModule3D.thermalLegendTitle'),
                accent: '#f3af2c',
            },
            {
                key: 'cooling',
                label: t('microModule3D.type_cooling'),
                value: String(stats.cooling),
                unit: t('assetKpiStrip.unitCount'),
                sub: summary.alarmCount > 0 ? t('microModule3D.dcimKpiAlarmActive') : t('microModule3D.dcimNormal'),
                accent: '#44d560',
            },
        ];
    } else {
        cards = [
            {
                key: 'online',
                label: t('microModule3D.dcimKpiDevices'),
                value: String(summary.devices.length),
                unit: t('assetKpiStrip.unitCount'),
                sub: `${t('microModule3D.dcimKpiBoundPrefix')} ${summary.boundCount}`,
                accent: '#38bdf8',
            },
            {
                key: 'alarms',
                label: t('microModule3D.dcimKpiAlarms'),
                value: String(summary.alarmCount),
                unit: t('microModule3D.dcimUnitItem'),
                sub: summary.alarmCount > 0 ? t('microModule3D.dcimKpiAlarmActive') : t('microModule3D.dcimKpiAllNormal'),
                accent: alarmAccent,
            },
            {
                key: 'temp',
                label: t('microModule3D.dcimKpiAvgTemp'),
                value: summary.avgTemp !== null ? String(summary.avgTemp) : '--',
                unit: '°C',
                sub: summary.peakTemp !== null ? `${t('microModule3D.thermalMaxLabel')} ${summary.peakTemp}°C` : t('microModule3D.dcimKpiThermalSub'),
                accent: tempAccent,
            },
            {
                key: 'power',
                label: t('microModule3D.dcimKpiPower'),
                value: summary.totalPowerKw !== null ? String(summary.totalPowerKw) : '--',
                unit: 'kW',
                sub: `${t('microModule3D.type_power')} ${summary.powerDevices.length} · ${t('microModule3D.type_cooling')} ${summary.coolingDevices.length}`,
                accent: '#a78bfa',
            },
        ];
    }

    const cockpitPoints = (telemetrySnapshot && telemetrySnapshot.cockpitPointsByKey) || {};
    const finalCards = cards.map((card, idx) => {
        const manual = Array.isArray(topBindings) ? topBindings[idx] : null;
        if (!manual || !manual.deviceId || !manual.pointKey) return card;
        const live = cockpitPoints[`${manual.deviceId}::${manual.pointKey}`];
        return {
            ...card,
            label: manual.label || manual.pointLabel || card.label,
            value: (live && live.valueText !== '') ? live.valueText : '--',
            unit: manual.unit || (live && live.unit) || '',
            sub: `${manual.deviceName || manual.deviceId} · ${manual.pointLabel || manual.pointKey}`,
            accent: (live && live.hasAlarm) ? '#f42e2e' : card.accent,
        };
    });

    return (
        <div className="asset-kpi-strip" style={{ width: '100%', height: '100%' }} data-testid="mm3d-dcim-kpi-strip">
            {finalCards.map((card) => (
                <div key={card.key} className="asset-kpi-card" style={{ '--kpi-accent': card.accent }}>
                    <div className="asset-kpi-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="8" />
                            <path d="M12 8v4l2.5 2.5" />
                        </svg>
                    </div>
                    <div className="asset-kpi-body">
                        <div className="asset-kpi-label">{card.label}</div>
                        <div className="asset-kpi-value-row">
                            <span className="asset-kpi-value">{card.value}</span>
                            <span className="asset-kpi-unit">{card.unit}</span>
                        </div>
                        <div className="asset-kpi-sub">{card.sub}</div>
                    </div>
                </div>
            ))}
        </div>
    );
}

export function DcimCockpitCard({
    kind,
    slotConfig = null,
    layout,
    telemetrySnapshot,
    effectiveLightStrip,
    effectiveThermalField,
    onFocusDevice,
}) {
    const summary = useMemo(
        () => collectLiveSummary(layout, telemetrySnapshot, effectiveLightStrip, effectiveThermalField),
        [layout, telemetrySnapshot, effectiveLightStrip, effectiveThermalField]
    );

    const titleMap = {
        customTelemetry: (slotConfig && slotConfig.title) || t('microModule3D.slot_dcim_customTelemetry'),
        alarmList: t('microModule3D.slot_dcim_alarmList'),
        coolingTelemetry: t('microModule3D.slot_dcim_coolingTelemetry'),
        powerTelemetry: t('microModule3D.slot_dcim_powerTelemetry'),
        thermalProfile: t('microModule3D.slot_dcim_thermalProfile'),
        deviceStatus: t('microModule3D.slot_dcim_deviceStatus'),
        lightStripStatus: t('microModule3D.slot_dcim_lightStripStatus'),
    };

    const renderBody = () => {
        if (kind === 'customTelemetry') {
            const bindings = (slotConfig && Array.isArray(slotConfig.bindings))
                ? slotConfig.bindings.filter((b) => b && (b.deviceId || b.label))
                : [];
            const cockpitPoints = (telemetrySnapshot && telemetrySnapshot.cockpitPointsByKey) || {};
            if (bindings.length === 0) {
                return <div className="mm3d-dcim-empty">{t('microModule3D.cockpitNoManualPoints')}</div>;
            }
            return (
                <div className="mm3d-dcim-custom-grid">
                    {bindings.map((b, idx) => {
                        const live = (b.deviceId && b.pointKey) ? cockpitPoints[`${b.deviceId}::${b.pointKey}`] : null;
                        const val = (live && live.valueText !== '') ? live.valueText : '--';
                        const unit = (live && live.isEnum) ? '' : (b.unit || (live && live.unit) || '');
                        return (
                            <div key={idx} className={`mm3d-dcim-custom-cell${live && live.hasAlarm ? ' is-alarm' : ''}`}>
                                <div className="mm3d-dcim-custom-label">{b.label || b.pointLabel || `#${idx + 1}`}</div>
                                <div className="mm3d-dcim-custom-val">
                                    <strong>{val}</strong>
                                    {unit && <span>{unit}</span>}
                                </div>
                                <div className="mm3d-dcim-row-sub">{b.deviceName || b.deviceId || '--'}</div>
                            </div>
                        );
                    })}
                </div>
            );
        }
        if (kind === 'alarmList') {
            if (summary.mergedAlarms.length === 0) {
                return (
                    <div className="mm3d-dcim-empty">
                        <span className="mm3d-dcim-ok-dot" />
                        <span>{t('microModule3D.dcimNoAlarms')}</span>
                    </div>
                );
            }
            return (
                <div className="mm3d-dcim-list">
                    {summary.mergedAlarms.slice(0, 6).map((al, idx) => (
                        <div key={al.id || idx} className="mm3d-dcim-alarm-row">
                            <span className="mm3d-dcim-lvl-pill" style={{ background: al.colorHex || '#f42e2e' }}>
                                {`Lv${al.level || 4}`}
                            </span>
                            <div className="mm3d-dcim-row-main">
                                <div className="mm3d-dcim-row-title">{al.deviceName || al.areaName || t('microModule3D.lightStripAreaDirectAlarm')}</div>
                                <div className="mm3d-dcim-row-sub">{al.message || al.content || al.levelName || '--'}</div>
                            </div>
                            {al.matchedUid && onFocusDevice && (
                                <button
                                    type="button"
                                    className="mm3d-dcim-locate-btn"
                                    onClick={() => onFocusDevice(al.matchedUid)}
                                >
                                    {t('microModule3D.lightStripLocateDevice')}
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            );
        }

        if (kind === 'coolingTelemetry') {
            if (summary.coolingDevices.length === 0) {
                return <div className="mm3d-dcim-empty">{t('microModule3D.dcimNoCooling')}</div>;
            }
            return (
                <div className="mm3d-dcim-list">
                    {summary.coolingDevices.map(({ dev, metrics, alarm }) => {
                        const retTemp = findMetric(metrics, ['\u56de\u98ce\u6e29', 'return temp', '\u6e29\u5ea6', 'temp']);
                        const supTemp = findMetric(metrics, ['\u9001\u98ce\u6e29', 'supply temp']);
                        const hum = findMetric(metrics, ['\u6e7f', 'hum']);
                        return (
                            <div
                                key={dev.uid}
                                className={`mm3d-dcim-dev-row${alarm ? ' is-alarm' : ''}`}
                                onClick={() => onFocusDevice && onFocusDevice(dev.uid)}
                            >
                                <div className="mm3d-dcim-row-head">
                                    <strong>{dev.name || dev.code}</strong>
                                    <span className={`mm3d-dcim-tag${alarm ? ' is-alarm' : ''}`}>
                                        {alarm ? (alarm.levelName || 'ALARM') : t('microModule3D.dcimNormal')}
                                    </span>
                                </div>
                                <div className="mm3d-dcim-kv-grid">
                                    <div><span>{t('microModule3D.dcimReturnTemp')}</span><b>{formatMetricVal(retTemp)}</b></div>
                                    <div><span>{t('microModule3D.dcimSupplyTemp')}</span><b>{formatMetricVal(supTemp)}</b></div>
                                    <div><span>{t('microModule3D.dcimHumidity')}</span><b>{formatMetricVal(hum)}</b></div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            );
        }

        if (kind === 'powerTelemetry') {
            if (summary.powerDevices.length === 0) {
                return <div className="mm3d-dcim-empty">{t('microModule3D.dcimNoPower')}</div>;
            }
            return (
                <div className="mm3d-dcim-list">
                    {summary.powerDevices.map(({ dev, metrics, alarm }) => {
                        const volt = findMetric(metrics, ['\u7535\u538b', 'volt']);
                        const curr = findMetric(metrics, ['\u7535\u6d41', 'curr']);
                        const pwr = findMetric(metrics, ['\u603b\u6709\u529f', '\u6709\u529f\u529f\u7387', '\u603b\u529f\u7387', '\u529f\u7387', 'power', 'kw'], { excludeRe: /\u529f\u7387\u56e0\u6570|power\s*factor|\bpf\b/i });
                        return (
                            <div
                                key={dev.uid}
                                className={`mm3d-dcim-dev-row${alarm ? ' is-alarm' : ''}`}
                                onClick={() => onFocusDevice && onFocusDevice(dev.uid)}
                            >
                                <div className="mm3d-dcim-row-head">
                                    <strong>{dev.name || dev.code}</strong>
                                    <span className={`mm3d-dcim-tag${alarm ? ' is-alarm' : ''}`}>
                                        {alarm ? (alarm.levelName || 'ALARM') : t('microModule3D.dcimNormal')}
                                    </span>
                                </div>
                                <div className="mm3d-dcim-kv-grid">
                                    <div><span>{t('microModule3D.dcimVoltage')}</span><b>{formatMetricVal(volt)}</b></div>
                                    <div><span>{t('microModule3D.dcimCurrent')}</span><b>{formatMetricVal(curr)}</b></div>
                                    <div><span>{t('microModule3D.dcimPower')}</span><b>{formatMetricVal(pwr)}</b></div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            );
        }

        if (kind === 'thermalProfile') {
            return (
                <div className="mm3d-dcim-thermal-box">
                    <div className="mm3d-dcim-stat-pair">
                        <div className="mm3d-dcim-stat-pill">
                            <span>{t('microModule3D.thermalAvgLabel')}</span>
                            <strong>{summary.avgTemp !== null ? `${summary.avgTemp}°C` : '--'}</strong>
                        </div>
                        <div className="mm3d-dcim-stat-pill">
                            <span>{t('microModule3D.thermalMaxLabel')}</span>
                            <strong style={{ color: '#fbbf24' }}>{summary.peakTemp !== null ? `${summary.peakTemp}°C` : '--'}</strong>
                        </div>
                    </div>
                    <div className="mm3d-thermal-bar" style={{ height: 10, margin: '6px 0' }} aria-hidden="true" />
                    <div className="mm3d-dcim-row-sub">
                        {effectiveThermalField && effectiveThermalField.sourceMode === 'live'
                            ? t('microModule3D.thermalSourceLive')
                            : t('microModule3D.thermalSourceSimulated')}
                    </div>
                </div>
            );
        }

        if (kind === 'lightStripStatus') {
            const color = (effectiveLightStrip && effectiveLightStrip.colorHex) || '#38bdf8';
            const isAlarm = Boolean(effectiveLightStrip && effectiveLightStrip.isAlarm);
            return (
                <div className="mm3d-dcim-strip-box">
                    <div className="mm3d-dcim-strip-banner" style={{ borderColor: color }}>
                        <span className="mm3d-lightstrip-hud-dot" style={{ background: color, boxShadow: `0 0 10px ${color}` }} />
                        <span>
                            {effectiveLightStrip
                                ? (isAlarm
                                    ? `${effectiveLightStrip.areaLabel} · ${effectiveLightStrip.levelName} (${effectiveLightStrip.alarmCount})`
                                    : `${effectiveLightStrip.areaLabel} · ${t('microModule3D.dcimNormal')}`)
                                : t('microModule3D.dcimStripUnconfigured')}
                        </span>
                    </div>
                    <div className="mm3d-dcim-level-grid">
                        {[1, 2, 3, 4, 5].map((lvl) => {
                            const vis = ALARM_LEVEL_VISUALS[lvl];
                            const cnt = summary.mergedAlarms.filter((a) => Number(a.level) === lvl).length;
                            return (
                                <div key={lvl} className="mm3d-dcim-level-cell">
                                    <span className="mm3d-dcim-lvl-dot" style={{ background: vis.colorHex }} />
                                    <small>{`Lv${lvl}`}</small>
                                    <b>{cnt}</b>
                                </div>
                            );
                        })}
                    </div>
                </div>
            );
        }

        // deviceStatus
        const stats = (layout && layout.stats) || { it: 0, cooling: 0, power: 0 };
        return (
            <div className="mm3d-dcim-device-stats">
                <div className="mm3d-dcim-stat-pair">
                    <div className="mm3d-dcim-stat-pill"><span>{t('microModule3D.type_it')}</span><strong>{stats.it}</strong></div>
                    <div className="mm3d-dcim-stat-pill"><span>{t('microModule3D.type_cooling')}</span><strong>{stats.cooling}</strong></div>
                    <div className="mm3d-dcim-stat-pill"><span>{t('microModule3D.type_power')}</span><strong>{stats.power}</strong></div>
                </div>
                <div className="mm3d-dcim-row-sub" style={{ marginTop: 8 }}>
                    {`${t('microModule3D.dcimKpiBoundPrefix')} ${summary.boundCount} / ${summary.devices.length}`}
                </div>
            </div>
        );
    };

    return (
        <section className="asset-capacity-chart mm3d-dcim-card" data-testid={`mm3d-dcim-card-${kind}`}>
            <header>
                <div>
                    <strong>{titleMap[kind] || kind}</strong>
                    <small>{t('microModule3D.dcimCardSubtitle')}</small>
                </div>
            </header>
            <div className="mm3d-dcim-card-body">{renderBody()}</div>
        </section>
    );
}
