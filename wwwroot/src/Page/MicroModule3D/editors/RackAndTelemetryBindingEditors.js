import React, { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../../i18n';
import { capacityRangeLabel, normalizeCabinetConfig } from '../../cabinetAssets';
import {
    SCREEN_DATA_MODES,
    autoMatchTelemetryMetrics,
    fetchTelemetryDeviceCatalog,
    fetchTelemetryDevicePoints,
    isValidOptionalSourceHost,
    loadMicroModuleCabinetCatalog,
    normalizeRackAssetBinding,
    safeNormalizeHost,
} from '../telemetry';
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

