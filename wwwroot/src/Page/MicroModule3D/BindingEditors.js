import React, { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';
import { capacityRangeLabel, normalizeCabinetConfig } from '../cabinetAssets';
import {
    ALARM_LEVEL_VISUALS,
    COMMAND_CONTROL_TONES,
    LIGHT_STRIP_NORMAL_COLORS,
    SCREEN_DATA_MODES,
    THERMAL_SENSOR_POSITIONS,
    autoMatchTelemetryMetrics,
    fetchMicroModuleAreaCatalog,
    fetchMicroModuleVideoChannels,
    fetchTelemetryDeviceCatalog,
    fetchTelemetryDevicePoints,
    isValidOptionalSourceHost,
    loadMicroModuleCabinetCatalog,
    normalizeAlarmLightStripConfig,
    normalizeCommandControlConfig,
    normalizeRackAssetBinding,
    normalizeThermalOverlayConfig,
    normalizeVideoMonitorConfig,
    safeNormalizeHost,
} from './telemetry';

const V2_SCALE_CONFIG = normalizeCabinetConfig({ capacityScaleVersion: 2 });

/**
 * Cabinet Asset Binding Editor for IT Server Racks (type === 'it').
 * Uses GetCabinetListKey via loadMicroModuleCabinetCatalog() and enforces VIBuilder v2 4-color capacity scale.
 */
export function RackAssetBindingEditor({ value, onChange }) {
    const draft = useMemo(
        () => normalizeRackAssetBinding(value, { keepDraftScope: true }) || {
            cabinetId: '',
            cabinetName: '',
            serverId: '',
            areaId: '',
            column: '',
            capacityScaleVersion: 2,
        },
        [value]
    );

    const [catalog, setCatalog] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setLoadError(false);
        loadMicroModuleCabinetCatalog()
            .then((rows) => {
                if (active) {
                    setCatalog(Array.isArray(rows) ? rows : []);
                }
            })
            .catch(() => {
                if (active) {
                    setLoadError(true);
                }
            })
            .finally(() => {
                if (active) {
                    setLoading(false);
                }
            });
        return () => {
            active = false;
        };
    }, [reloadTick]);

    const servers = useMemo(
        () => Array.from(
            new Map(
                catalog
                    .filter((row) => row && row.serverId)
                    .map((row) => [row.serverId, row.serverName || row.serverId])
            )
        ),
        [catalog]
    );
    const byServer = useMemo(
        () => catalog.filter((row) => !draft.serverId || row.serverId === draft.serverId),
        [catalog, draft.serverId]
    );
    const areas = useMemo(
        () => Array.from(
            new Map(
                byServer
                    .filter((row) => row && row.areaId)
                    .map((row) => [row.areaId, row.areaName || row.areaId])
            )
        ),
        [byServer]
    );
    const byArea = useMemo(
        () => byServer.filter((row) => !draft.areaId || row.areaId === draft.areaId),
        [byServer, draft.areaId]
    );
    const columns = useMemo(
        () => Array.from(new Set(byArea.map((row) => row && row.column).filter(Boolean))).sort(),
        [byArea]
    );
    const available = useMemo(
        () => byArea.filter((row) => !draft.column || row.column === draft.column),
        [byArea, draft.column]
    );

    const emitChange = (nextPatch) => {
        const merged = {
            ...draft,
            ...nextPatch,
            capacityScaleVersion: 2,
        };
        const normalized = normalizeRackAssetBinding(merged, { keepDraftScope: true });
        onChange(normalized || undefined);
    };

    const hasAnyState = Boolean(draft.cabinetId || draft.serverId || draft.areaId || draft.column);

    return (
        <div className="mm3d-binding-card" data-testid="mm3d-rack-asset-editor">
            <div className="mm3d-binding-head">
                <span className="mm3d-binding-title">{t('microModule3D.assetBindingSection')}</span>
                <div className="mm3d-binding-actions">
                    <button
                        type="button"
                        className="mm3d-mini-btn"
                        aria-label={t('microModule3D.assetRefreshCatalog')}
                        disabled={loading}
                        onClick={() => setReloadTick((n) => n + 1)}
                    >
                        {t('microModule3D.assetRefreshCatalog')}
                    </button>
                    {hasAnyState && (
                        <button
                            type="button"
                            className="mm3d-mini-btn is-clear"
                            aria-label={t('microModule3D.assetClearBinding')}
                            onClick={() => onChange(undefined)}
                        >
                            {t('microModule3D.assetClearBinding')}
                        </button>
                    )}
                </div>
            </div>

            {loading && (
                <div className="mm3d-binding-hint" role="status">
                    {t('microModule3D.assetLoading')}
                </div>
            )}
            {!loading && loadError && (
                <div className="mm3d-inline-error" role="alert">
                    {t('microModule3D.assetLoadFailed')}
                </div>
            )}

            <div className="mm3d-field-row-2">
                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.assetServerFilter')}</span>
                    <select
                        aria-label={t('microModule3D.assetServerFilter')}
                        className="mm3d-select"
                        value={draft.serverId}
                        onChange={(e) => emitChange({
                            serverId: e.target.value,
                            areaId: '',
                            column: '',
                            cabinetId: '',
                            cabinetName: '',
                        })}
                    >
                        <option value="">{t('microModule3D.assetAllFilter')}</option>
                        {draft.serverId && !servers.some(([id]) => id === draft.serverId) && (
                            <option value={draft.serverId}>{draft.serverId}</option>
                        )}
                        {servers.map(([id, name]) => (
                            <option key={id} value={id}>{name}</option>
                        ))}
                    </select>
                </label>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.assetAreaFilter')}</span>
                    <select
                        aria-label={t('microModule3D.assetAreaFilter')}
                        className="mm3d-select"
                        value={draft.areaId}
                        onChange={(e) => emitChange({
                            areaId: e.target.value,
                            column: '',
                            cabinetId: '',
                            cabinetName: '',
                        })}
                    >
                        <option value="">{t('microModule3D.assetAllFilter')}</option>
                        {draft.areaId && !areas.some(([id]) => id === draft.areaId) && (
                            <option value={draft.areaId}>{draft.areaId}</option>
                        )}
                        {areas.map(([id, name]) => (
                            <option key={id} value={id}>{name}</option>
                        ))}
                    </select>
                </label>
            </div>

            {(columns.length > 0 || Boolean(draft.column)) && (
                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.assetColumnFilter')}</span>
                    <select
                        aria-label={t('microModule3D.assetColumnFilter')}
                        className="mm3d-select"
                        value={draft.column}
                        onChange={(e) => emitChange({
                            column: e.target.value,
                            cabinetId: '',
                            cabinetName: '',
                        })}
                    >
                        <option value="">{t('microModule3D.assetAllFilter')}</option>
                        {draft.column && !columns.includes(draft.column) && (
                            <option value={draft.column}>{draft.column}</option>
                        )}
                        {columns.map((col) => (
                            <option key={col} value={col}>{col}</option>
                        ))}
                    </select>
                </label>
            )}

            <label className="mm3d-field">
                <span className="mm3d-field-label">{t('microModule3D.assetCabinetSelect')}</span>
                <select
                    aria-label={t('microModule3D.assetCabinetSelect')}
                    className="mm3d-select"
                    value={draft.cabinetId}
                    onChange={(e) => {
                        const nextId = e.target.value;
                        if (!nextId) {
                            emitChange({ cabinetId: '', cabinetName: '' });
                            return;
                        }
                        const matched = available.find((row) => row.id === nextId)
                            || catalog.find((row) => row.id === nextId);
                        emitChange({
                            cabinetId: nextId,
                            cabinetName: matched ? matched.name : '',
                            serverId: draft.serverId || (matched ? matched.serverId : ''),
                            areaId: draft.areaId || (matched ? matched.areaId : ''),
                            column: draft.column || (matched ? matched.column : ''),
                        });
                    }}
                >
                    <option value="">{t('microModule3D.assetUnbound')}</option>
                    {draft.cabinetId && !available.some((row) => row.id === draft.cabinetId) && (
                        <option value={draft.cabinetId}>{draft.cabinetName || draft.cabinetId}</option>
                    )}
                    {available.map((row) => (
                        <option key={row.id} value={row.id}>
                            {[row.name, row.areaName, row.serverName].filter(Boolean).join(' / ')}
                        </option>
                    ))}
                </select>
            </label>

            {draft.cabinetId && (
                <div className="mm3d-v2-scale-legend" aria-hidden="true">
                    {V2_SCALE_CONFIG.colors.map((color, idx) => (
                        <span key={color} className="mm3d-v2-scale-chip">
                            <i style={{ background: color }} />
                            <span>{capacityRangeLabel(V2_SCALE_CONFIG.thresholds, idx)}</span>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}

/**
 * DCIM Telemetry Device & Metrics Binding Editor for:
 * - In-Row Cooling (targetType === 'cooling')
 * - Power Cabinets / PDU (targetType === 'power')
 * - End-Door Screens (isScreen === true, targetType === 'screen')
 */
export function TelemetryDeviceBindingEditor({
    value,
    targetType = 'cooling',
    isScreen = false,
    slotId = '',
    onChange,
    sourceHostError = null,
}) {
    const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    const mode = isScreen
        ? (raw && SCREEN_DATA_MODES.includes(raw.mode) ? raw.mode : (raw && raw.deviceId ? 'device' : 'none'))
        : 'device';
    const title = raw && typeof raw.title === 'string' ? raw.title : '';
    const sourceHost = raw && typeof raw.sourceHost === 'string' ? raw.sourceHost : '';
    const deviceId = raw && raw.deviceId != null ? String(raw.deviceId).trim() : '';
    const deviceName = raw && typeof raw.deviceName === 'string' ? raw.deviceName : '';
    const linkMode = raw && typeof raw.linkMode === 'string' ? raw.linkMode : '';
    const metrics = useMemo(
        () => (raw && Array.isArray(raw.metrics) ? raw.metrics : []),
        [raw]
    );

    const hostValid = isValidOptionalSourceHost(sourceHost);
    const normalizedHostKey = hostValid ? safeNormalizeHost(sourceHost) : '__invalid__';
    const needsDeviceCatalog = (!isScreen || mode === 'device') && hostValid;

    const [devices, setDevices] = useState([]);
    const [loadingDevices, setLoadingDevices] = useState(false);
    const [extraPoints, setExtraPoints] = useState([]);
    const [reloadTick, setReloadTick] = useState(0);

    const latestBindingRef = useRef({
        mode,
        title,
        sourceHost,
        deviceId,
        deviceName,
        linkMode,
        metrics,
    });
    latestBindingRef.current = {
        mode,
        title,
        sourceHost,
        deviceId,
        deviceName,
        linkMode,
        metrics,
    };

    useEffect(() => {
        if (!needsDeviceCatalog) {
            setDevices([]);
            setLoadingDevices(false);
            return undefined;
        }
        let active = true;
        setLoadingDevices(true);
        fetchTelemetryDeviceCatalog(normalizedHostKey)
            .then((rows) => {
                if (active) {
                    setDevices(rows);
                }
            })
            .catch(() => {
                if (active) {
                    setDevices([]);
                }
            })
            .finally(() => {
                if (active) {
                    setLoadingDevices(false);
                }
            });
        return () => {
            active = false;
        };
    }, [needsDeviceCatalog, normalizedHostKey, reloadTick]);

    const selectedCatalogDevice = useMemo(
        () => devices.find((d) => d.id === deviceId) || null,
        [devices, deviceId]
    );

    // Fetch live command points when selected device has no embedded DeviceLastDataArr points in catalog
    useEffect(() => {
        if (!needsDeviceCatalog || !deviceId) {
            setExtraPoints([]);
            return undefined;
        }
        if (selectedCatalogDevice && selectedCatalogDevice.points && selectedCatalogDevice.points.length > 0) {
            setExtraPoints([]);
            return undefined;
        }
        let active = true;
        fetchTelemetryDevicePoints(normalizedHostKey, deviceId)
            .then((pts) => {
                if (active) {
                    setExtraPoints(pts);
                }
            })
            .catch(() => {
                if (active) {
                    setExtraPoints([]);
                }
            });
        return () => {
            active = false;
        };
    }, [needsDeviceCatalog, normalizedHostKey, deviceId, selectedCatalogDevice]);

    const availablePoints = useMemo(() => {
        if (selectedCatalogDevice && selectedCatalogDevice.points && selectedCatalogDevice.points.length > 0) {
            return selectedCatalogDevice.points;
        }
        return extraPoints;
    }, [selectedCatalogDevice, extraPoints]);

    const emitDraft = (patch) => {
        const curr = latestBindingRef.current;
        const next = {
            ...curr,
            ...patch,
        };
        if (isScreen) {
            if (next.mode === 'none') {
                onChange(undefined);
                return;
            }
            if (next.mode === 'summary') {
                onChange({
                    mode: 'summary',
                    title: next.title,
                    sourceHost: '',
                    deviceId: '',
                    deviceName: '',
                    linkMode: '',
                    metrics: [],
                });
                return;
            }
            onChange({
                mode: 'device',
                title: next.title,
                sourceHost: next.sourceHost,
                deviceId: next.deviceId,
                deviceName: next.deviceName,
                linkMode: next.linkMode,
                metrics: next.metrics,
            });
            return;
        }

        if (!next.deviceId && !String(next.sourceHost || '').trim() && (!next.metrics || next.metrics.length === 0)) {
            onChange(undefined);
            return;
        }
        onChange({
            sourceHost: next.sourceHost,
            deviceId: next.deviceId,
            deviceName: next.deviceName,
            linkMode: next.linkMode,
            metrics: next.metrics,
        });
    };

    const handleDeviceSelect = async (nextDevId) => {
        if (!nextDevId) {
            emitDraft({
                deviceId: '',
                deviceName: '',
                linkMode: '',
                metrics: [],
            });
            return;
        }
        const matched = devices.find((d) => d.id === nextDevId);
        const maxAuto = isScreen ? 5 : 6;
        let pts = matched && Array.isArray(matched.points) ? matched.points : [];
        const initialAuto = pts.length > 0 ? autoMatchTelemetryMetrics(pts, targetType, maxAuto) : [];

        emitDraft({
            deviceId: nextDevId,
            deviceName: matched ? matched.name : nextDevId,
            linkMode: matched ? matched.linkMode : '',
            metrics: initialAuto,
        });

        if (pts.length === 0 && hostValid) {
            try {
                pts = await fetchTelemetryDevicePoints(normalizedHostKey, nextDevId);
                if (pts.length > 0
                    && latestBindingRef.current.deviceId === nextDevId
                    && latestBindingRef.current.metrics.length === 0) {
                    emitDraft({
                        metrics: autoMatchTelemetryMetrics(pts, targetType, maxAuto),
                    });
                }
            } catch (err) {
                // Keep empty metrics list if point discovery fails
            }
        }
    };

    const handleAutoMatchClick = async () => {
        if (!deviceId) return;
        const maxAuto = isScreen ? 5 : 6;
        let pts = availablePoints;
        if (pts.length === 0 && hostValid) {
            pts = await fetchTelemetryDevicePoints(normalizedHostKey, deviceId);
            setExtraPoints(pts);
        }
        if (pts.length > 0) {
            emitDraft({
                metrics: autoMatchTelemetryMetrics(pts, targetType, maxAuto),
            });
        }
    };

    const handleAddMetricRow = () => {
        const usedKeys = new Set(metrics.map((m) => m && m.pointKey).filter(Boolean));
        const unusedPoint = availablePoints.find((pt) => pt && pt.pointKey && !usedKeys.has(pt.pointKey));
        const nextRow = {
            id: `m-${metrics.length + 1}-${Date.now() % 10000}`,
            pointKey: unusedPoint ? unusedPoint.pointKey : '',
            cmdType: unusedPoint ? (unusedPoint.cmdType || '') : '',
            label: unusedPoint ? unusedPoint.pointKey : '',
            unit: unusedPoint ? (unusedPoint.unit || '') : '',
        };
        emitDraft({
            metrics: metrics.concat([nextRow]),
        });
    };

    const handleUpdateMetricRow = (rowIndex, field, fieldVal) => {
        const nextMetrics = metrics.map((row, idx) => {
            if (idx !== rowIndex) return row;
            if (field === 'pointKey') {
                const pt = availablePoints.find((p) => p.pointKey === fieldVal);
                const shouldSyncLabel = !row.label || row.label === row.pointKey;
                return {
                    ...row,
                    pointKey: fieldVal,
                    cmdType: pt ? (pt.cmdType || '') : (row.cmdType || ''),
                    label: shouldSyncLabel ? fieldVal : row.label,
                    unit: pt && pt.unit && !row.unit ? pt.unit : row.unit,
                };
            }
            return {
                ...row,
                [field]: fieldVal,
            };
        });
        emitDraft({ metrics: nextMetrics });
    };

    const handleRemoveMetricRow = (rowIndex) => {
        emitDraft({
            metrics: metrics.filter((_, idx) => idx !== rowIndex),
        });
    };

    const datalistId = `mm3d-pts-${isScreen ? `scr-${slotId || 'x'}` : targetType}-${deviceId || 'none'}`;
    const hasClearableDevice = isScreen
        ? mode !== 'none'
        : Boolean(deviceId || sourceHost || metrics.length > 0);

    return (
        <div
            className="mm3d-binding-card"
            data-testid={isScreen ? `mm3d-screen-binding-editor-${slotId || 'slot'}` : 'mm3d-telemetry-binding-editor'}
        >
            <div className="mm3d-binding-head">
                <span className="mm3d-binding-title">
                    {isScreen ? t('microModule3D.screenDataMode') : t('microModule3D.telemetrySection')}
                </span>
                <div className="mm3d-binding-actions">
                    {(!isScreen || mode === 'device') && (
                        <button
                            type="button"
                            className="mm3d-mini-btn"
                            aria-label={t('microModule3D.telemetryRefreshDevices')}
                            disabled={loadingDevices || !hostValid}
                            onClick={() => setReloadTick((n) => n + 1)}
                        >
                            {t('microModule3D.telemetryRefreshDevices')}
                        </button>
                    )}
                    {hasClearableDevice && (
                        <button
                            type="button"
                            className="mm3d-mini-btn is-clear"
                            aria-label={t('microModule3D.telemetryClearBinding')}
                            onClick={() => onChange(undefined)}
                        >
                            {t('microModule3D.telemetryClearBinding')}
                        </button>
                    )}
                </div>
            </div>

            {isScreen && (
                <label className="mm3d-field">
                    <select
                        aria-label={t('microModule3D.screenDataMode')}
                        className="mm3d-select"
                        value={mode}
                        onChange={(e) => emitDraft({ mode: e.target.value })}
                    >
                        {SCREEN_DATA_MODES.map((m) => (
                            <option key={m} value={m}>
                                {t(`microModule3D.screenData_${m}`)}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            {isScreen && mode !== 'none' && (
                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.screenTitleLabel')}</span>
                    <input
                        type="text"
                        aria-label={t('microModule3D.screenTitleLabel')}
                        className="mm3d-input"
                        placeholder={t('microModule3D.screenTitlePlaceholder')}
                        value={title}
                        onChange={(e) => emitDraft({ title: e.target.value })}
                    />
                </label>
            )}

            {(!isScreen || mode === 'device') && (
                <>
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.telemetrySourceHost')}</span>
                        <input
                            type="text"
                            aria-label={t('microModule3D.telemetrySourceHost')}
                            className={`mm3d-input${(!hostValid || sourceHostError) ? ' is-invalid' : ''}`}
                            placeholder={t('microModule3D.telemetrySourcePlaceholder')}
                            value={sourceHost}
                            onChange={(e) => emitDraft({ sourceHost: e.target.value })}
                        />
                        {sourceHostError && (
                            <span className="mm3d-inline-error" role="alert">
                                {sourceHostError.message}
                            </span>
                        )}
                    </label>

                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.telemetryDeviceSelect')}</span>
                        <select
                            aria-label={t('microModule3D.telemetryDeviceSelect')}
                            className="mm3d-select"
                            value={deviceId}
                            onChange={(e) => {
                                void handleDeviceSelect(e.target.value);
                            }}
                        >
                            <option value="">{t('microModule3D.telemetryUnbound')}</option>
                            {deviceId && !devices.some((d) => d.id === deviceId) && (
                                <option value={deviceId}>{deviceName || deviceId}</option>
                            )}
                            {devices.map((d) => (
                                <option key={d.id} value={d.id}>{d.name}</option>
                            ))}
                        </select>
                    </label>

                    {loadingDevices && (
                        <div className="mm3d-binding-hint" role="status">
                            {t('microModule3D.telemetryLoading')}
                        </div>
                    )}

                    {deviceId && (
                        <div className="mm3d-metrics-box">
                            <div className="mm3d-metrics-toolbar">
                                <span className="mm3d-field-label">{t('microModule3D.telemetryMetricsLabel')}</span>
                                <div className="mm3d-binding-actions">
                                    <button
                                        type="button"
                                        className="mm3d-mini-btn"
                                        aria-label={t('microModule3D.telemetryAutoMatch')}
                                        onClick={() => {
                                            void handleAutoMatchClick();
                                        }}
                                    >
                                        {t('microModule3D.telemetryAutoMatch')}
                                    </button>
                                    <button
                                        type="button"
                                        className="mm3d-mini-btn is-accent"
                                        aria-label={t('microModule3D.telemetryAddMetric')}
                                        onClick={handleAddMetricRow}
                                    >
                                        {t('microModule3D.telemetryAddMetric')}
                                    </button>
                                </div>
                            </div>

                            {availablePoints.length > 0 && (
                                <datalist id={datalistId}>
                                    {availablePoints.map((pt) => (
                                        <option key={pt.pointKey} value={pt.pointKey}>
                                            {pt.unit ? `${pt.pointKey} (${pt.unit})` : pt.pointKey}
                                        </option>
                                    ))}
                                </datalist>
                            )}

                            {metrics.length === 0 ? (
                                <div className="mm3d-binding-hint">
                                    {t('microModule3D.telemetryNoMetricsHint')}
                                </div>
                            ) : (
                                <div className="mm3d-metric-list">
                                    {metrics.map((row, idx) => (
                                        <div
                                            key={row.id || `metric-${idx}`}
                                            className="mm3d-metric-row"
                                            data-testid="mm3d-metric-row"
                                        >
                                            <input
                                                type="text"
                                                list={availablePoints.length > 0 ? datalistId : undefined}
                                                aria-label={t('microModule3D.telemetryPointPlaceholder')}
                                                className="mm3d-input is-compact mm3d-metric-point"
                                                placeholder={t('microModule3D.telemetryPointPlaceholder')}
                                                value={row.pointKey || ''}
                                                onChange={(e) => handleUpdateMetricRow(idx, 'pointKey', e.target.value)}
                                            />
                                            <input
                                                type="text"
                                                aria-label={t('microModule3D.telemetryLabelPlaceholder')}
                                                className="mm3d-input is-compact mm3d-metric-label"
                                                placeholder={t('microModule3D.telemetryLabelPlaceholder')}
                                                value={row.label || ''}
                                                onChange={(e) => handleUpdateMetricRow(idx, 'label', e.target.value)}
                                            />
                                            <input
                                                type="text"
                                                aria-label={t('microModule3D.telemetryUnitPlaceholder')}
                                                className="mm3d-input is-compact mm3d-metric-unit"
                                                placeholder={t('microModule3D.telemetryUnitPlaceholder')}
                                                value={row.unit || ''}
                                                onChange={(e) => handleUpdateMetricRow(idx, 'unit', e.target.value)}
                                            />
                                            <button
                                                type="button"
                                                className="mm3d-metric-del"
                                                aria-label={t('microModule3D.telemetryRemoveMetric')}
                                                title={t('microModule3D.telemetryRemoveMetric')}
                                                onClick={() => handleRemoveMetricRow(idx)}
                                            >
                                                {'\u00d7'}
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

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

/**
 * Remote Command Control Config Editor for 3D Editor "Command Control" tab.
 * Lets designers toggle command control on/off and bind DCIM device commands from GetDeviceListKey (CommandData).
 */
export function CommandControlEditor({ value, onChange }) {
    const cfg = useMemo(() => normalizeCommandControlConfig(value), [value]);
    const commands = useMemo(() => (Array.isArray(cfg.commands) ? cfg.commands : []), [cfg.commands]);

    const [catalog, setCatalog] = useState([]);
    const [loadingCatalog, setLoadingCatalog] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        let active = true;
        setLoadingCatalog(true);
        fetchTelemetryDeviceCatalog('')
            .then((list) => {
                if (!active) return;
                const safeList = Array.isArray(list) ? list : [];
                // Put devices with preset CommandData at the top for easier binding
                const ordered = safeList.slice().sort((a, b) => {
                    const ca = Array.isArray(a.commands) ? a.commands.length : 0;
                    const cb = Array.isArray(b.commands) ? b.commands.length : 0;
                    if (ca > 0 && cb === 0) return -1;
                    if (ca === 0 && cb > 0) return 1;
                    return 0;
                });
                setCatalog(ordered);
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
    }, [reloadTick]);

    const emitNext = (patch) => {
        if (!onChange) return;
        const merged = { ...cfg, ...patch };
        const nextCmds = Array.isArray(merged.commands) ? merged.commands : [];
        if (!merged.enabled && !merged.title && merged.requireConfirm !== false && nextCmds.length === 0) {
            onChange(null);
            return;
        }
        onChange(normalizeCommandControlConfig(merged));
    };

    const handleAddCommand = () => {
        if (commands.length >= 24) return;
        const nextId = `cc-${Date.now().toString(36)}-${commands.length + 1}`;
        emitNext({
            commands: [
                ...commands,
                {
                    id: nextId,
                    label: '',
                    group: '',
                    sourceHost: '',
                    deviceId: '',
                    deviceName: '',
                    commandLabel: '',
                    command: '',
                    tone: 'primary',
                },
            ],
        });
    };

    const handleUpdateCommand = (cmdId, patch) => {
        emitNext({
            commands: commands.map((item) => (item.id === cmdId ? { ...item, ...patch } : item)),
        });
    };

    const handleSelectDevice = (cmdId, nextDevId) => {
        const cleanId = String(nextDevId || '').trim();
        const foundDev = catalog.find((d) => String(d.id) === cleanId);
        const devCommands = foundDev && Array.isArray(foundDev.commands) ? foundDev.commands : [];
        const firstCmd = devCommands.length > 0 ? devCommands[0] : null;
        const current = commands.find((c) => c.id === cmdId);
        const shouldAutoLabel = !current || !current.label || current.label === `${current.deviceName} ${current.commandLabel}`.trim() || current.label === current.commandLabel;
        handleUpdateCommand(cmdId, {
            deviceId: cleanId,
            deviceName: foundDev ? foundDev.name : '',
            commandLabel: firstCmd ? firstCmd.label : '',
            command: firstCmd ? firstCmd.value : '',
            label: shouldAutoLabel
                ? (firstCmd ? `${foundDev ? foundDev.name : ''} ${firstCmd.label}`.trim() : '')
                : current.label,
        });
    };

    const handleSelectPresetCommand = (cmdId, nextVal) => {
        const current = commands.find((c) => c.id === cmdId);
        if (!current) return;
        const foundDev = catalog.find((d) => String(d.id) === String(current.deviceId));
        const devCommands = foundDev && Array.isArray(foundDev.commands) ? foundDev.commands : [];
        const matched = devCommands.find((c) => c.value === nextVal);
        const prevAuto = `${current.deviceName} ${current.commandLabel}`.trim();
        const shouldAutoLabel = !current.label || current.label === prevAuto || current.label === current.commandLabel;
        handleUpdateCommand(cmdId, {
            command: nextVal,
            commandLabel: matched ? matched.label : '',
            label: shouldAutoLabel
                ? (matched ? `${current.deviceName} ${matched.label}`.trim() : current.label)
                : current.label,
        });
    };

    const handleMoveCommand = (idx, delta) => {
        const target = idx + delta;
        if (target < 0 || target >= commands.length) return;
        const nextList = commands.slice();
        const [moved] = nextList.splice(idx, 1);
        nextList.splice(target, 0, moved);
        emitNext({ commands: nextList });
    };

    const handleRemoveCommand = (cmdId) => {
        emitNext({ commands: commands.filter((c) => c.id !== cmdId) });
    };

    return (
        <div className="mm3d-binding-section" data-testid="mm3d-command-control-editor">
            <div className="mm3d-binding-head">
                <span className="mm3d-binding-title">{t('microModule3D.commandControlSection')}</span>
            </div>

            <div className="mm3d-binding-hint">
                {t('microModule3D.commandControlHint')}
            </div>

            <label className="mm3d-check-row">
                <span>{t('microModule3D.commandControlEnable')}</span>
                <input
                    type="checkbox"
                    aria-label={t('microModule3D.commandControlEnable')}
                    data-testid="mm3d-command-control-enable"
                    checked={cfg.enabled}
                    onChange={(e) => emitNext({ enabled: e.target.checked })}
                />
            </label>

            {cfg.enabled && (
                <>
                    <label className="mm3d-check-row">
                        <span>{t('microModule3D.commandControlRequireConfirm')}</span>
                        <input
                            type="checkbox"
                            aria-label={t('microModule3D.commandControlRequireConfirm')}
                            checked={cfg.requireConfirm}
                            onChange={(e) => emitNext({ requireConfirm: e.target.checked })}
                        />
                    </label>

                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.commandControlTitleLabel')}</span>
                        <input
                            type="text"
                            className="mm3d-input is-compact"
                            placeholder={t('microModule3D.commandControlTitlePlaceholder')}
                            value={cfg.title || ''}
                            onChange={(e) => emitNext({ title: e.target.value })}
                        />
                    </label>

                    <div className="mm3d-thermal-sensors-box" data-testid="mm3d-command-control-list">
                        <div className="mm3d-metrics-toolbar">
                            <span className="mm3d-field-label">
                                {`${t('microModule3D.commandControlListTitle')} (${commands.length})`}
                            </span>
                            <div className="mm3d-binding-actions">
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={loadingCatalog}
                                    onClick={() => setReloadTick((n) => n + 1)}
                                >
                                    {t('microModule3D.commandControlRefresh')}
                                </button>
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={commands.length >= 24}
                                    data-testid="mm3d-command-control-add"
                                    onClick={handleAddCommand}
                                >
                                    {t('microModule3D.commandControlAdd')}
                                </button>
                            </div>
                        </div>

                        {commands.length === 0 ? (
                            <div className="mm3d-binding-hint">
                                {t('microModule3D.commandControlEmpty')}
                            </div>
                        ) : (
                            <div className="mm3d-thermal-sensor-list">
                                {commands.map((item, idx) => {
                                    const foundDev = catalog.find((d) => String(d.id) === String(item.deviceId));
                                    const devCommands = foundDev && Array.isArray(foundDev.commands) ? foundDev.commands : [];
                                    const presetMatches = item.command && devCommands.some((c) => c.value === item.command);
                                    return (
                                        <div key={item.id} className="mm3d-thermal-sensor-card" data-testid={`mm3d-cmd-item-${idx}`}>
                                            <div className="mm3d-thermal-sensor-head">
                                                <input
                                                    type="text"
                                                    className="mm3d-input is-compact"
                                                    placeholder={t('microModule3D.commandControlLabelPlaceholder')}
                                                    value={item.label || ''}
                                                    onChange={(e) => handleUpdateCommand(item.id, { label: e.target.value })}
                                                />
                                                <div className="mm3d-binding-actions">
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn"
                                                        disabled={idx === 0}
                                                        aria-label="Move up"
                                                        onClick={() => handleMoveCommand(idx, -1)}
                                                    >
                                                        {'\u2191'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn"
                                                        disabled={idx === commands.length - 1}
                                                        aria-label="Move down"
                                                        onClick={() => handleMoveCommand(idx, 1)}
                                                    >
                                                        {'\u2193'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn is-clear"
                                                        onClick={() => handleRemoveCommand(item.id)}
                                                    >
                                                        {t('microModule3D.thermalSensorRemove')}
                                                    </button>
                                                </div>
                                            </div>

                                            <select
                                                className="mm3d-select is-compact"
                                                aria-label={t('microModule3D.commandControlDevice')}
                                                value={item.deviceId || ''}
                                                onChange={(e) => handleSelectDevice(item.id, e.target.value)}
                                            >
                                                <option value="">{t('microModule3D.commandControlDevicePlaceholder')}</option>
                                                {item.deviceId && !foundDev && (
                                                    <option value={item.deviceId}>{item.deviceName || item.deviceId}</option>
                                                )}
                                                {catalog.map((dev) => {
                                                    const cnt = Array.isArray(dev.commands) ? dev.commands.length : 0;
                                                    return (
                                                        <option key={dev.id} value={dev.id}>
                                                            {cnt > 0
                                                                ? `${dev.name} (${t('microModule3D.commandControlCmdCountTag').replace('{count}', String(cnt))})`
                                                                : dev.name}
                                                        </option>
                                                    );
                                                })}
                                            </select>

                                            {devCommands.length > 0 && (
                                                <select
                                                    className="mm3d-select is-compact"
                                                    aria-label={t('microModule3D.commandControlCmd')}
                                                    value={presetMatches ? item.command : ''}
                                                    disabled={!item.deviceId}
                                                    onChange={(e) => {
                                                        if (e.target.value) {
                                                            handleSelectPresetCommand(item.id, e.target.value);
                                                        }
                                                    }}
                                                >
                                                    <option value="">{t('microModule3D.commandControlCmdPlaceholder')}</option>
                                                    {devCommands.map((cmd, cIdx) => (
                                                        <option key={`${cmd.value}-${cIdx}`} value={cmd.value}>
                                                            {cmd.label}
                                                        </option>
                                                    ))}
                                                </select>
                                            )}

                                            <input
                                                type="text"
                                                className="mm3d-input is-compact"
                                                placeholder={t('microModule3D.commandControlRawCmdPlaceholder')}
                                                value={item.command || ''}
                                                onChange={(e) => handleUpdateCommand(item.id, { command: e.target.value })}
                                            />

                                            <div className="mm3d-field-row-2">
                                                <input
                                                    type="text"
                                                    className="mm3d-input is-compact"
                                                    placeholder={t('microModule3D.commandControlGroupPlaceholder')}
                                                    value={item.group || ''}
                                                    onChange={(e) => handleUpdateCommand(item.id, { group: e.target.value })}
                                                />
                                                <select
                                                    className="mm3d-select is-compact"
                                                    value={item.tone || 'primary'}
                                                    onChange={(e) => handleUpdateCommand(item.id, { tone: e.target.value })}
                                                >
                                                    {COMMAND_CONTROL_TONES.map((toneKey) => (
                                                        <option key={toneKey} value={toneKey}>
                                                            {t(`microModule3D.commandControlTone_${toneKey}`)}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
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

/**
 * Video Monitor Channel Binding Editor for 3D Editor "Video Monitor" tab.
 * Fetches camera channels from the existing DCIM video API (18080) and binds them for preview playback.
 */
export function VideoMonitorEditor({ value, onChange }) {
    const cfg = useMemo(() => normalizeVideoMonitorConfig(value), [value]);
    const channels = useMemo(() => (Array.isArray(cfg.channels) ? cfg.channels : []), [cfg.channels]);

    const [videoOptions, setVideoOptions] = useState([]);
    const [loadingChannels, setLoadingChannels] = useState(false);
    const [loadedOnce, setLoadedOnce] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        if (!cfg.enabled && channels.length === 0) return undefined;
        let active = true;
        setLoadingChannels(true);
        fetchMicroModuleVideoChannels()
            .then((list) => {
                if (!active) return;
                setVideoOptions(Array.isArray(list) ? list : []);
                setLoadingChannels(false);
                setLoadedOnce(true);
            })
            .catch(() => {
                if (!active) return;
                setVideoOptions([]);
                setLoadingChannels(false);
                setLoadedOnce(true);
            });
        return () => {
            active = false;
        };
    }, [cfg.enabled, channels.length, reloadTick]);

    const emitNext = (patch) => {
        if (!onChange) return;
        const merged = { ...cfg, ...patch };
        const nextChannels = Array.isArray(merged.channels) ? merged.channels : [];
        if (!merged.enabled && !merged.title && nextChannels.length === 0) {
            onChange(null);
            return;
        }
        onChange(normalizeVideoMonitorConfig(merged));
    };

    const handleAddChannel = () => {
        if (channels.length >= 16) return;
        const usedIds = new Set(channels.map((c) => c.channelId).filter(Boolean));
        const firstUnused = videoOptions.find((opt) => opt && opt.value && !usedIds.has(opt.value));
        const nextId = `vc-${Date.now().toString(36)}-${channels.length + 1}`;
        emitNext({
            channels: [
                ...channels,
                {
                    id: nextId,
                    channelId: firstUnused ? firstUnused.value : '',
                    label: firstUnused ? firstUnused.label : '',
                },
            ],
        });
    };

    const handleUpdateChannel = (itemId, patch) => {
        emitNext({
            channels: channels.map((c) => (c.id === itemId ? { ...c, ...patch } : c)),
        });
    };

    const handleSelectChannelOption = (itemId, nextChannelId) => {
        const current = channels.find((c) => c.id === itemId);
        const matched = videoOptions.find((opt) => opt.value === nextChannelId);
        const prevOpt = current ? videoOptions.find((opt) => opt.value === current.channelId) : null;
        const shouldAutoLabel = !current || !current.label || (prevOpt && current.label === prevOpt.label);
        handleUpdateChannel(itemId, {
            channelId: nextChannelId,
            label: shouldAutoLabel ? (matched ? matched.label : '') : current.label,
        });
    };

    const handleMoveChannel = (idx, delta) => {
        const target = idx + delta;
        if (target < 0 || target >= channels.length) return;
        const nextList = channels.slice();
        const [moved] = nextList.splice(idx, 1);
        nextList.splice(target, 0, moved);
        emitNext({ channels: nextList });
    };

    const handleRemoveChannel = (itemId) => {
        emitNext({ channels: channels.filter((c) => c.id !== itemId) });
    };

    return (
        <div className="mm3d-binding-section" data-testid="mm3d-video-monitor-editor">
            <div className="mm3d-binding-head">
                <span className="mm3d-binding-title">{t('microModule3D.videoMonitorSection')}</span>
            </div>

            <div className="mm3d-binding-hint">
                {t('microModule3D.videoMonitorHint')}
            </div>

            <label className="mm3d-check-row">
                <span>{t('microModule3D.videoMonitorEnable')}</span>
                <input
                    type="checkbox"
                    aria-label={t('microModule3D.videoMonitorEnable')}
                    data-testid="mm3d-video-monitor-enable"
                    checked={cfg.enabled}
                    onChange={(e) => emitNext({ enabled: e.target.checked })}
                />
            </label>

            {cfg.enabled && (
                <>
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.videoMonitorTitleLabel')}</span>
                        <input
                            type="text"
                            className="mm3d-input is-compact"
                            placeholder={t('microModule3D.videoMonitorTitlePlaceholder')}
                            value={cfg.title || ''}
                            onChange={(e) => emitNext({ title: e.target.value })}
                        />
                    </label>

                    <div className="mm3d-thermal-sensors-box" data-testid="mm3d-video-monitor-list">
                        <div className="mm3d-metrics-toolbar">
                            <span className="mm3d-field-label">
                                {`${t('microModule3D.videoMonitorListTitle')} (${channels.length})`}
                            </span>
                            <div className="mm3d-binding-actions">
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={loadingChannels}
                                    onClick={() => setReloadTick((n) => n + 1)}
                                >
                                    {t('microModule3D.videoMonitorRefresh')}
                                </button>
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={channels.length >= 16}
                                    data-testid="mm3d-video-monitor-add"
                                    onClick={handleAddChannel}
                                >
                                    {t('microModule3D.videoMonitorAdd')}
                                </button>
                            </div>
                        </div>

                        {loadingChannels && (
                            <div className="mm3d-binding-hint" role="status">
                                {t('microModule3D.videoMonitorLoading')}
                            </div>
                        )}
                        {!loadingChannels && loadedOnce && videoOptions.length === 0 && (
                            <div className="mm3d-binding-hint">
                                {t('microModule3D.videoMonitorLoadEmpty')}
                            </div>
                        )}

                        {channels.length === 0 ? (
                            <div className="mm3d-binding-hint">
                                {t('microModule3D.videoMonitorEmpty')}
                            </div>
                        ) : (
                            <div className="mm3d-thermal-sensor-list">
                                {channels.map((item, idx) => {
                                    const hasInOptions = item.channelId && videoOptions.some((o) => o.value === item.channelId);
                                    return (
                                        <div key={item.id} className="mm3d-thermal-sensor-card" data-testid={`mm3d-video-item-${idx}`}>
                                            <div className="mm3d-thermal-sensor-head">
                                                <input
                                                    type="text"
                                                    className="mm3d-input is-compact"
                                                    placeholder={t('microModule3D.videoMonitorChannelLabelPlaceholder')}
                                                    value={item.label || ''}
                                                    onChange={(e) => handleUpdateChannel(item.id, { label: e.target.value })}
                                                />
                                                <div className="mm3d-binding-actions">
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn"
                                                        disabled={idx === 0}
                                                        aria-label="Move up"
                                                        onClick={() => handleMoveChannel(idx, -1)}
                                                    >
                                                        {'\u2191'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn"
                                                        disabled={idx === channels.length - 1}
                                                        aria-label="Move down"
                                                        onClick={() => handleMoveChannel(idx, 1)}
                                                    >
                                                        {'\u2193'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn is-clear"
                                                        onClick={() => handleRemoveChannel(item.id)}
                                                    >
                                                        {t('microModule3D.thermalSensorRemove')}
                                                    </button>
                                                </div>
                                            </div>

                                            <select
                                                className="mm3d-select is-compact"
                                                aria-label={t('microModule3D.videoMonitorChannelSelect')}
                                                value={hasInOptions ? item.channelId : ''}
                                                onChange={(e) => {
                                                    if (e.target.value) {
                                                        handleSelectChannelOption(item.id, e.target.value);
                                                    }
                                                }}
                                            >
                                                <option value="">{t('microModule3D.videoMonitorChannelPlaceholder')}</option>
                                                {videoOptions.map((opt) => (
                                                    <option key={opt.value} value={opt.value}>
                                                        {opt.label}
                                                    </option>
                                                ))}
                                            </select>

                                            <input
                                                type="text"
                                                className="mm3d-input is-compact"
                                                placeholder={t('microModule3D.videoMonitorChannelIdPlaceholder')}
                                                value={item.channelId || ''}
                                                onChange={(e) => handleUpdateChannel(item.id, { channelId: e.target.value })}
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


