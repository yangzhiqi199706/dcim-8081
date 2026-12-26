import React, { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../../i18n';
import {
    ALARM_LEVEL_VISUALS,
    LIGHT_STRIP_NORMAL_COLORS,
    THERMAL_SENSOR_POSITIONS,
    fetchMicroModuleAreaCatalog,
    fetchTelemetryDeviceCatalog,
    fetchTelemetryDevicePoints,
    isValidOptionalSourceHost,
    normalizeAlarmLightStripConfig,
    normalizeThermalOverlayConfig,
    safeNormalizeHost,
} from '../telemetry';
const NORMAL_COLOR_OPTIONS = [
    { color: '#0ea5e9', labelKey: 'microModule3D.lightStripColorTechBlue' },
    { color: '#22c55e', labelKey: 'microModule3D.lightStripColorRunGreen' },
    { color: '#38bdf8', labelKey: 'microModule3D.lightStripColorIceCyan' },
];

/**
 * DCIM Area-Bound Alarm-Linked Ambient Light Strip Editor mounted inside Editor.js Global Settings.
 * Allows binding one or more DCIM Areas (e.g. MicroModule Zone 1 vs MicroModule Zone 2) so each
 * 3D micro-module isolates and visualizes its own zone's active alarms via 5-level LED strips.
 */
export function AlarmLightStripEditor({
    value,
    onChange,
    sourceHostError = null,
}) {
    const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    const normalized = useMemo(
        () => normalizeAlarmLightStripConfig(raw, { keepDraftInvalidHost: true }),
        [raw]
    );
    const enabled = Boolean(normalized && normalized.enabled);
    const sourceHost = normalized ? normalized.sourceHost : '';
    const areaIds = useMemo(() => (normalized ? normalized.areaIds : []), [normalized]);
    const savedAreas = useMemo(() => (normalized ? normalized.areas : []), [normalized]);
    const minLevel = normalized ? normalized.minLevel : 1;
    const normalColor = normalized && LIGHT_STRIP_NORMAL_COLORS.includes(normalized.normalColor)
        ? normalized.normalColor
        : LIGHT_STRIP_NORMAL_COLORS[0];
    const pulseAnimation = normalized ? normalized.pulseAnimation !== false : true;

    const hostValid = isValidOptionalSourceHost(sourceHost);
    const normalizedHostKey = hostValid ? safeNormalizeHost(sourceHost) : '__invalid__';

    const [catalogAreas, setCatalogAreas] = useState([]);
    const [loadingAreas, setLoadingAreas] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);
    const [manualAreaId, setManualAreaId] = useState('');

    useEffect(() => {
        if (!enabled || !hostValid) {
            setCatalogAreas([]);
            setLoadingAreas(false);
            setLoadError(false);
            return undefined;
        }
        let active = true;
        setLoadingAreas(true);
        setLoadError(false);
        fetchMicroModuleAreaCatalog(normalizedHostKey, undefined, { force: reloadTick > 0 })
            .then((res) => {
                if (active) {
                    setCatalogAreas(res && Array.isArray(res.areas) ? res.areas : []);
                }
            })
            .catch(() => {
                if (active) {
                    setCatalogAreas([]);
                    setLoadError(true);
                }
            })
            .finally(() => {
                if (active) {
                    setLoadingAreas(false);
                }
            });
        return () => {
            active = false;
        };
    }, [enabled, hostValid, normalizedHostKey, reloadTick]);

    const catalogAreaById = useMemo(
        () => new Map(catalogAreas.map((a) => [a.id, a])),
        [catalogAreas]
    );

    const unselectedCatalogAreas = useMemo(
        () => catalogAreas.filter((a) => !areaIds.includes(a.id)),
        [catalogAreas, areaIds]
    );

    const emitNext = (patch) => {
        const nextObj = {
            enabled,
            sourceHost,
            areaIds,
            areas: savedAreas,
            minLevel,
            normalColor,
            pulseAnimation,
            ...patch,
        };
        if (!nextObj.enabled && (!nextObj.areaIds || nextObj.areaIds.length === 0) && !String(nextObj.sourceHost || '').trim()) {
            onChange(undefined);
            return;
        }
        onChange(nextObj);
    };

    const handleAddArea = (targetIdRaw) => {
        const cleanId = String(targetIdRaw || '').trim();
        if (!cleanId || areaIds.includes(cleanId)) return;
        const hit = catalogAreaById.get(cleanId);
        const resolvedName = (hit && hit.name) || cleanId;
        const nextAreaIds = [...areaIds, cleanId];
        const nextAreas = [...savedAreas, { id: cleanId, name: resolvedName }];
        emitNext({ areaIds: nextAreaIds, areas: nextAreas });
    };

    const handleRemoveArea = (targetId) => {
        const nextAreaIds = areaIds.filter((id) => id !== targetId);
        const nextAreas = savedAreas.filter((a) => a.id !== targetId);
        emitNext({ areaIds: nextAreaIds, areas: nextAreas });
    };

    return (
        <div className="mm3d-binding-card mm3d-lightstrip-editor" data-testid="mm3d-light-strip-editor">
            <div className="mm3d-binding-head">
                <span className="mm3d-binding-title">
                    <i
                        className="mm3d-lightstrip-title-dot"
                        style={{
                            background: enabled ? normalColor : '#94a3b8',
                            boxShadow: enabled ? `0 0 8px ${normalColor}` : 'none',
                        }}
                    />
                    {t('microModule3D.lightStripSection')}
                </span>
                {enabled && (
                    <div className="mm3d-binding-actions">
                        <button
                            type="button"
                            className="mm3d-mini-btn"
                            aria-label={t('microModule3D.lightStripRefreshAreas')}
                            disabled={loadingAreas || !hostValid}
                            onClick={() => setReloadTick((n) => n + 1)}
                        >
                            {t('microModule3D.lightStripRefreshAreas')}
                        </button>
                    </div>
                )}
            </div>

            <label className="mm3d-check-row">
                <span>{t('microModule3D.lightStripEnable')}</span>
                <input
                    type="checkbox"
                    aria-label={t('microModule3D.lightStripEnable')}
                    checked={enabled}
                    onChange={(e) => emitNext({ enabled: e.target.checked })}
                />
            </label>

            <div className="mm3d-binding-hint">
                {t('microModule3D.lightStripHint')}
            </div>

            {enabled && (
                <>
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.telemetrySourceHost')}</span>
                        <input
                            type="text"
                            aria-label={t('microModule3D.telemetrySourceHost')}
                            className={`mm3d-input${sourceHostError ? ' is-invalid' : ''}`}
                            placeholder={t('microModule3D.telemetrySourcePlaceholder')}
                            value={sourceHost}
                            onChange={(e) => emitNext({ sourceHost: e.target.value })}
                        />
                        {sourceHostError && (
                            <span className="mm3d-inline-error" role="alert">
                                {sourceHostError.message}
                            </span>
                        )}
                    </label>

                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.lightStripAreaSelect')}</span>
                        <select
                            aria-label={t('microModule3D.lightStripAreaSelect')}
                            className="mm3d-select"
                            value=""
                            disabled={!hostValid}
                            onChange={(e) => {
                                if (e.target.value) {
                                    handleAddArea(e.target.value);
                                }
                            }}
                        >
                            <option value="">{t('microModule3D.lightStripAreaPlaceholder')}</option>
                            {unselectedCatalogAreas.map((area) => (
                                <option key={area.id} value={area.id}>
                                    {area.pathLabel || area.name}
                                </option>
                            ))}
                        </select>
                    </label>

                    {loadingAreas && (
                        <div className="mm3d-binding-hint" role="status">
                            {t('microModule3D.lightStripLoadingAreas')}
                        </div>
                    )}
                    {!loadingAreas && loadError && (
                        <div className="mm3d-inline-error" role="alert">
                            {t('microModule3D.lightStripLoadAreasFailed')}
                        </div>
                    )}

                    {(loadError || (!loadingAreas && catalogAreas.length === 0)) && (
                        <div className="mm3d-manual-area-row">
                            <input
                                type="text"
                                aria-label={t('microModule3D.lightStripManualAreaPlaceholder')}
                                className="mm3d-input is-compact"
                                placeholder={t('microModule3D.lightStripManualAreaPlaceholder')}
                                value={manualAreaId}
                                onChange={(e) => setManualAreaId(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && manualAreaId.trim()) {
                                        e.preventDefault();
                                        handleAddArea(manualAreaId);
                                        setManualAreaId('');
                                    }
                                }}
                            />
                            <button
                                type="button"
                                className="mm3d-mini-btn"
                                onClick={() => {
                                    if (manualAreaId.trim()) {
                                        handleAddArea(manualAreaId);
                                        setManualAreaId('');
                                    }
                                }}
                            >
                                {t('microModule3D.lightStripAddArea')}
                            </button>
                        </div>
                    )}

                    {savedAreas.length > 0 ? (
                        <div className="mm3d-bound-areas-box" data-testid="mm3d-light-strip-bound-areas">
                            <div className="mm3d-metrics-toolbar">
                                <span className="mm3d-field-label">
                                    {t('microModule3D.lightStripSelectedAreas').replace('{count}', String(savedAreas.length))}
                                </span>
                                <button
                                    type="button"
                                    className="mm3d-mini-btn is-clear"
                                    onClick={() => emitNext({ areaIds: [], areas: [] })}
                                >
                                    {t('microModule3D.lightStripClearAreas')}
                                </button>
                            </div>
                            <div className="mm3d-area-chip-list">
                                {savedAreas.map((area) => {
                                    const liveArea = catalogAreaById.get(area.id);
                                    const displayLabel = (liveArea && (liveArea.pathLabel || liveArea.name))
                                        || area.name
                                        || area.id;
                                    return (
                                        <span
                                            key={area.id}
                                            className="mm3d-area-chip"
                                            data-testid={`mm3d-bound-area-${area.id}`}
                                        >
                                            <span className="mm3d-area-chip-text">{displayLabel}</span>
                                            <button
                                                type="button"
                                                className="mm3d-area-chip-del"
                                                aria-label={`${t('microModule3D.lightStripRemoveArea')} ${displayLabel}`}
                                                onClick={() => handleRemoveArea(area.id)}
                                            >
                                                {'\u00d7'}
                                            </button>
                                        </span>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <div className="mm3d-binding-hint" data-testid="mm3d-light-strip-fallback-hint">
                            {t('microModule3D.lightStripNoAreaFallbackHint')}
                        </div>
                    )}

                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.lightStripMinLevel')}</span>
                        <select
                            aria-label={t('microModule3D.lightStripMinLevel')}
                            className="mm3d-select"
                            value={String(minLevel)}
                            onChange={(e) => emitNext({ minLevel: Number(e.target.value) || 1 })}
                        >
                            {[1, 2, 3, 4, 5].map((lv) => (
                                <option key={lv} value={String(lv)}>
                                    {t(`microModule3D.alarmLevel_${lv}`)}
                                </option>
                            ))}
                        </select>
                    </label>

                    <div className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.lightStripNormalColor')}</span>
                        <div className="mm3d-lightstrip-swatches" role="group" aria-label={t('microModule3D.lightStripNormalColor')}>
                            {NORMAL_COLOR_OPTIONS.map((opt) => {
                                const active = normalColor === opt.color;
                                return (
                                    <button
                                        key={opt.color}
                                        type="button"
                                        className={`mm3d-lightstrip-swatch-btn${active ? ' is-active' : ''}`}
                                        aria-pressed={active}
                                        onClick={() => emitNext({ normalColor: opt.color })}
                                    >
                                        <i
                                            style={{
                                                background: opt.color,
                                                boxShadow: active ? `0 0 8px ${opt.color}` : 'none',
                                            }}
                                        />
                                        <span>{t(opt.labelKey)}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <label className="mm3d-check-row">
                        <span>{t('microModule3D.lightStripPulseToggle')}</span>
                        <input
                            type="checkbox"
                            aria-label={t('microModule3D.lightStripPulseToggle')}
                            checked={pulseAnimation}
                            onChange={(e) => emitNext({ pulseAnimation: e.target.checked })}
                        />
                    </label>

                    <div className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.lightStripLevelLegend')}</span>
                        <div className="mm3d-v2-scale-legend">
                            {[1, 2, 3, 4, 5].map((lv) => {
                                const vis = ALARM_LEVEL_VISUALS[lv];
                                return (
                                    <span key={lv} className="mm3d-v2-scale-chip">
                                        <i style={{ background: vis.colorHex }} />
                                        <span>{t(vis.shortKey)}</span>
                                    </span>
                                );
                            })}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

const THERMAL_LIMIT_EXCLUDE_RE = /\u9ad8\u9650|\u4f4e\u9650|\u4e0a\u9650|\u4e0b\u9650|\u8bbe\u5b9a|\u8bbe\u7f6e|\u9608\u503c|\u62a5\u8b66|\u544a\u8b66|\u4fdd\u62a4|\u504f\u5dee|\u56de\u5dee|\u6b7b\u533a|\u7d22\u5f15|limit|setpoint|alarm|thresh/i;
const THERMAL_TEMP_POINT_RE = /\u6e29\u5ea6|\u9001\u98ce\u6e29|\u56de\u98ce\u6e29|\u5ba4\u6e29|temp/i;
const THERMAL_POSITION_KEYS = ['front', 'middle', 'rear', 'rowA', 'rowB'];

/**
 * Global Thermal & Cold-Aisle 3D Airflow Overlay Editor for Editor Thermal tab.
 * Supports binding independent cold-aisle temperature sensors in addition to automatic AC/rack aggregation.
 */
export function ThermalOverlayEditor({ value, onChange }) {
    const cfg = useMemo(() => normalizeThermalOverlayConfig(value), [value]);
    const sensors = useMemo(() => (Array.isArray(cfg.sensors) ? cfg.sensors : []), [cfg.sensors]);

    const [catalog, setCatalog] = useState([]);
    const [loadingCatalog, setLoadingCatalog] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);
    const [pointsByDevId, setPointsByDevId] = useState({});
    const requestedDevRef = useRef(new Set());
    const [minTempDraft, setMinTempDraft] = useState(String(cfg.minTempC));
    const [maxTempDraft, setMaxTempDraft] = useState(String(cfg.maxTempC));

    useEffect(() => {
        setMinTempDraft(String(cfg.minTempC));
    }, [cfg.minTempC]);

    useEffect(() => {
        setMaxTempDraft(String(cfg.maxTempC));
    }, [cfg.maxTempC]);

    const commitTempDraft = (field, rawValue, fallbackValue) => {
        const trimmed = String(rawValue === undefined || rawValue === null ? '' : rawValue).trim();
        const num = Number(trimmed);
        if (trimmed === '' || !Number.isFinite(num)) {
            if (field === 'minTempC') setMinTempDraft(String(fallbackValue));
            else setMaxTempDraft(String(fallbackValue));
            return;
        }
        emitNext({ [field]: num });
    };

    useEffect(() => {
        if (!cfg.enabled && sensors.length === 0) return undefined;
        let active = true;
        setLoadingCatalog(true);
        fetchTelemetryDeviceCatalog('')
            .then((list) => {
                if (!active) return;
                setCatalog(Array.isArray(list) ? list : []);
                setLoadingCatalog(false);
            })
            .catch(() => {
                if (!active) return;
                setCatalog([]);
                setLoadingCatalog(false);
            });
        return () => {
            active = false;
        };
    }, [cfg.enabled, sensors.length, reloadTick]);

    useEffect(() => {
        const neededIds = Array.from(new Set(
            sensors.map((s) => String((s && s.deviceId) || '').trim()).filter(Boolean)
        ));
        neededIds.forEach((devId) => {
            if (requestedDevRef.current.has(devId)) return;
            requestedDevRef.current.add(devId);
            fetchTelemetryDevicePoints('', devId)
                .then((pts) => {
                    const list = Array.isArray(pts) ? pts : [];
                    setPointsByDevId((prev) => ({
                        ...prev,
                        [devId]: list,
                    }));
                    // Backfill default temperature point for sensors still missing pointKey after async load.
                    if (list.length > 0 && Array.isArray(cfg.sensors) && cfg.sensors.some((s) => s && String(s.deviceId) === devId && !s.pointKey)) {
                        const score = (pt) => {
                            const k = String((pt && pt.pointKey) || '');
                            if (THERMAL_TEMP_POINT_RE.test(k) && !THERMAL_LIMIT_EXCLUDE_RE.test(k)) return 0;
                            if (THERMAL_TEMP_POINT_RE.test(k)) return 1;
                            return 2;
                        };
                        const best = list.slice().sort((a, b) => score(a) - score(b))[0];
                        if (best && best.pointKey) {
                            const nextSensors = cfg.sensors.map((s) => (
                                s && String(s.deviceId) === devId && !s.pointKey
                                    ? { ...s, pointKey: best.pointKey, pointLabel: best.label || best.pointKey }
                                    : s
                            ));
                            emitNext({ sensors: nextSensors });
                        }
                    }
                })
                .catch(() => {
                    setPointsByDevId((prev) => ({ ...prev, [devId]: [] }));
                });
        });
    }, [sensors]);

    const emitNext = (patch) => {
        if (!onChange) return;
        const merged = { ...cfg, ...patch };
        const nextSensors = Array.isArray(merged.sensors) ? merged.sensors : [];
        if (
            !merged.enabled
            && merged.minTempC === 18
            && merged.maxTempC === 32
            && merged.showHeatmap
            && merged.showAirflow
            && nextSensors.length === 0
        ) {
            onChange(null);
            return;
        }
        onChange(normalizeThermalOverlayConfig(merged));
    };

    const getOrderedPointsForDevice = (devId) => {
        const devInCatalog = catalog.find((d) => String(d.id) === String(devId));
        const rawPts = (pointsByDevId[devId] && pointsByDevId[devId].length > 0)
            ? pointsByDevId[devId]
            : ((devInCatalog && Array.isArray(devInCatalog.points)) ? devInCatalog.points : []);
        const score = (pt) => {
            const k = String((pt && pt.pointKey) || '');
            if (THERMAL_TEMP_POINT_RE.test(k) && !THERMAL_LIMIT_EXCLUDE_RE.test(k)) return 0;
            if (THERMAL_TEMP_POINT_RE.test(k)) return 1;
            return 2;
        };
        return rawPts.slice().sort((a, b) => score(a) - score(b));
    };

    const handleAddSensor = () => {
        if (sensors.length >= 12) return;
        const nextPos = THERMAL_POSITION_KEYS[sensors.length % THERMAL_POSITION_KEYS.length];
        const preset = THERMAL_SENSOR_POSITIONS[nextPos] || THERMAL_SENSOR_POSITIONS.middle;
        const nextId = `ts-${Date.now().toString(36)}-${sensors.length + 1}`;
        emitNext({
            sensors: [
                ...sensors,
                {
                    id: nextId,
                    label: '',
                    position: nextPos,
                    xNorm: preset.xNorm,
                    zNorm: preset.zNorm,
                    sourceHost: '',
                    deviceId: '',
                    deviceName: '',
                    pointKey: '',
                },
            ],
        });
    };

    const handleUpdateSensor = (sensorId, patch) => {
        const nextList = sensors.map((s) => {
            if (s.id !== sensorId) return s;
            const updated = { ...s, ...patch };
            if (patch.position && THERMAL_SENSOR_POSITIONS[patch.position]) {
                updated.xNorm = THERMAL_SENSOR_POSITIONS[patch.position].xNorm;
                updated.zNorm = THERMAL_SENSOR_POSITIONS[patch.position].zNorm;
            }
            return updated;
        });
        emitNext({ sensors: nextList });
    };

    const handleSelectSensorDevice = (sensorId, nextDevId) => {
        const cleanDevId = String(nextDevId || '').trim();
        const foundDev = catalog.find((d) => String(d.id) === cleanDevId);
        const orderedPts = cleanDevId ? getOrderedPointsForDevice(cleanDevId) : [];
        const autoTempPt = orderedPts.find(
            (pt) => pt && THERMAL_TEMP_POINT_RE.test(pt.pointKey) && !THERMAL_LIMIT_EXCLUDE_RE.test(pt.pointKey)
        );
        handleUpdateSensor(sensorId, {
            deviceId: cleanDevId,
            deviceName: foundDev ? foundDev.name : '',
            pointKey: autoTempPt ? autoTempPt.pointKey : '',
        });
    };

    const handleRemoveSensor = (sensorId) => {
        emitNext({ sensors: sensors.filter((s) => s.id !== sensorId) });
    };

    return (
        <div className="mm3d-binding-section" data-testid="mm3d-thermal-editor">
            <div className="mm3d-binding-head">
                <span className="mm3d-binding-title">{t('microModule3D.thermalSection')}</span>
            </div>

            <div className="mm3d-binding-hint">
                {t('microModule3D.thermalDataSourceHint')}
            </div>

            <label className="mm3d-check-row">
                <span>{t('microModule3D.thermalEnableDefault')}</span>
                <input
                    type="checkbox"
                    aria-label={t('microModule3D.thermalEnableDefault')}
                    checked={cfg.enabled}
                    onChange={(e) => emitNext({ enabled: e.target.checked })}
                />
            </label>

            {cfg.enabled && (
                <>
                    <div className="mm3d-field-row-2">
                        <label className="mm3d-check-row">
                            <span>{t('microModule3D.thermalShowHeatmap')}</span>
                            <input
                                type="checkbox"
                                aria-label={t('microModule3D.thermalShowHeatmap')}
                                checked={cfg.showHeatmap}
                                onChange={(e) => emitNext({ showHeatmap: e.target.checked })}
                            />
                        </label>
                        <label className="mm3d-check-row">
                            <span>{t('microModule3D.thermalShowAirflow')}</span>
                            <input
                                type="checkbox"
                                aria-label={t('microModule3D.thermalShowAirflow')}
                                checked={cfg.showAirflow}
                                onChange={(e) => emitNext({ showAirflow: e.target.checked })}
                            />
                        </label>
                    </div>

                    <div className="mm3d-field-row-2">
                        <label className="mm3d-field">
                            <span className="mm3d-field-label">{t('microModule3D.thermalMinTemp')}</span>
                            <input
                                type="number"
                                className="mm3d-input"
                                value={minTempDraft}
                                min={0}
                                max={45}
                                onChange={(e) => setMinTempDraft(e.target.value)}
                                onBlur={() => commitTempDraft('minTempC', minTempDraft, cfg.minTempC)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        commitTempDraft('minTempC', minTempDraft, cfg.minTempC);
                                    }
                                }}
                            />
                        </label>
                        <label className="mm3d-field">
                            <span className="mm3d-field-label">{t('microModule3D.thermalMaxTemp')}</span>
                            <input
                                type="number"
                                className="mm3d-input"
                                value={maxTempDraft}
                                min={10}
                                max={60}
                                onChange={(e) => setMaxTempDraft(e.target.value)}
                                onBlur={() => commitTempDraft('maxTempC', maxTempDraft, cfg.maxTempC)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        commitTempDraft('maxTempC', maxTempDraft, cfg.maxTempC);
                                    }
                                }}
                            />
                        </label>
                    </div>

                    <div className="mm3d-thermal-sensors-box" data-testid="mm3d-thermal-sensors">
                        <div className="mm3d-metrics-toolbar">
                            <span className="mm3d-field-label">
                                {`${t('microModule3D.thermalSensorsTitle')} (${sensors.length})`}
                            </span>
                            <div className="mm3d-binding-actions">
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={loadingCatalog}
                                    onClick={() => {
                                        requestedDevRef.current.clear();
                                        setReloadTick((n) => n + 1);
                                    }}
                                >
                                    {t('microModule3D.thermalSensorRefresh')}
                                </button>
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={sensors.length >= 12}
                                    data-testid="mm3d-thermal-add-sensor"
                                    onClick={handleAddSensor}
                                >
                                    {t('microModule3D.thermalSensorAdd')}
                                </button>
                            </div>
                        </div>

                        {sensors.length === 0 ? (
                            <div className="mm3d-binding-hint">
                                {t('microModule3D.thermalSensorEmpty')}
                            </div>
                        ) : (
                            <div className="mm3d-thermal-sensor-list">
                                {sensors.map((sensor, idx) => {
                                    const orderedPts = sensor.deviceId ? getOrderedPointsForDevice(sensor.deviceId) : [];
                                    const hasCurrentPt = sensor.pointKey && orderedPts.some((p) => p.pointKey === sensor.pointKey);
                                    return (
                                        <div key={sensor.id} className="mm3d-thermal-sensor-card" data-testid={`mm3d-thermal-sensor-${idx}`}>
                                            <div className="mm3d-thermal-sensor-head">
                                                <select
                                                    className="mm3d-select is-compact"
                                                    aria-label={t('microModule3D.thermalSensorPos')}
                                                    value={sensor.position || 'middle'}
                                                    onChange={(e) => handleUpdateSensor(sensor.id, { position: e.target.value })}
                                                >
                                                    {THERMAL_POSITION_KEYS.map((pk) => (
                                                        <option key={pk} value={pk}>
                                                            {t(`microModule3D.thermalSensorPos_${pk}`)}
                                                        </option>
                                                    ))}
                                                </select>
                                                <button
                                                    type="button"
                                                    className="mm3d-mini-btn is-clear"
                                                    onClick={() => handleRemoveSensor(sensor.id)}
                                                >
                                                    {t('microModule3D.thermalSensorRemove')}
                                                </button>
                                            </div>
                                            <select
                                                className="mm3d-select is-compact"
                                                aria-label={t('microModule3D.thermalSensorDevice')}
                                                value={sensor.deviceId || ''}
                                                onChange={(e) => handleSelectSensorDevice(sensor.id, e.target.value)}
                                            >
                                                <option value="">{t('microModule3D.thermalSensorDevicePlaceholder')}</option>
                                                {sensor.deviceId && !catalog.some((d) => String(d.id) === String(sensor.deviceId)) && (
                                                    <option value={sensor.deviceId}>
                                                        {sensor.deviceName || sensor.deviceId}
                                                    </option>
                                                )}
                                                {catalog.map((dev) => (
                                                    <option key={dev.id} value={dev.id}>
                                                        {dev.name}
                                                    </option>
                                                ))}
                                            </select>
                                            <select
                                                className="mm3d-select is-compact"
                                                aria-label={t('microModule3D.thermalSensorPoint')}
                                                value={sensor.pointKey || ''}
                                                disabled={!sensor.deviceId}
                                                onChange={(e) => handleUpdateSensor(sensor.id, { pointKey: e.target.value })}
                                            >
                                                <option value="">{t('microModule3D.thermalSensorPointPlaceholder')}</option>
                                                {sensor.pointKey && !hasCurrentPt && (
                                                    <option value={sensor.pointKey}>{sensor.pointKey}</option>
                                                )}
                                                {orderedPts.map((pt) => (
                                                    <option key={pt.pointKey} value={pt.pointKey}>
                                                        {pt.sampleValue ? `${pt.pointKey} (${pt.sampleValue}${pt.unit || ''})` : pt.pointKey}
                                                    </option>
                                                ))}
                                            </select>
                                            <input
                                                type="text"
                                                className="mm3d-input is-compact"
                                                placeholder={t('microModule3D.thermalSensorLabelPlaceholder')}
                                                value={sensor.label || ''}
                                                onChange={(e) => handleUpdateSensor(sensor.id, { label: e.target.value })}
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}

