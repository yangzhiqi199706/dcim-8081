import React, { useEffect, useMemo, useState } from 'react';
import { t } from '../../i18n';
import { buildCabinetUBlocks } from '../cabinetAssets';
import {
    ALARM_LEVEL_VISUALS,
    classifyTelemetryMetricCategory,
    fetchMicroModuleCabinetAssetDetail,
    isTelemetryAlarmPointTriggered,
    parseAlarmLevelNumber,
} from './telemetry';

const formatNeighborText = (neighbors) => {
    const rear = neighbors && neighbors.rear ? neighbors.rear : null;
    const front = neighbors && neighbors.front ? neighbors.front : null;
    if (rear && front) {
        return t('microModule3D.neighborBetween')
            .replace('{rear}', rear)
            .replace('{front}', front);
    }
    if (rear) {
        return t('microModule3D.neighborRearOnly').replace('{rear}', rear);
    }
    if (front) {
        return t('microModule3D.neighborFrontOnly').replace('{front}', front);
    }
    return t('microModule3D.neighborSingle');
};

const formatURangeLabel = (uBottom, uTop) => (
    uBottom === uTop
        ? `U${String(uBottom).padStart(2, '0')}`
        : `U${String(uBottom).padStart(2, '0')}-U${String(uTop).padStart(2, '0')}`
);

const buildRackElevationRows = (liveEntry) => {
    if (!liveEntry || liveEntry.kind !== 'asset') return [];
    const assetsList = Array.isArray(liveEntry.assets) ? liveEntry.assets : [];
    const assetsById = new Map(assetsList.map((a) => [String(a.id), a]));
    const slots = Array.isArray(liveEntry.slots) ? liveEntry.slots : [];

    if (slots.length > 0) {
        const rawBlocks = buildCabinetUBlocks(slots);
        const rows = [];
        rawBlocks.forEach((block) => {
            if (block.assetId) {
                const assetIdStr = String(block.assetId);
                const meta = assetsById.get(assetIdStr);
                const sortedPos = block.positions.slice().sort((a, b) => a - b);
                const uRange = (meta && meta.uRange) || formatURangeLabel(sortedPos[0], sortedPos[sortedPos.length - 1]);
                rows.push({
                    kind: 'asset',
                    key: `asset-${assetIdStr}`,
                    id: assetIdStr,
                    uRange,
                    span: block.span,
                    name: (meta && meta.name) || block.name || assetIdStr,
                    subText: (meta && (meta.model || meta.ip || meta.number)) || block.model || block.ip || '',
                    status: (meta && meta.status) || block.status || 'installed',
                });
            } else {
                const prev = rows[rows.length - 1];
                const rowKind = block.free ? 'free' : 'other';
                if (
                    prev
                    && prev.kind === rowKind
                    && prev.status === block.status
                    && prev.uBottom === block.position + 1
                ) {
                    prev.uBottom = block.position;
                    prev.span += 1;
                    prev.uRange = formatURangeLabel(prev.uBottom, prev.uTop);
                } else {
                    rows.push({
                        kind: rowKind,
                        key: `slot-${block.position}`,
                        uTop: block.position,
                        uBottom: block.position,
                        span: 1,
                        uRange: formatURangeLabel(block.position, block.position),
                        status: block.status || 'free',
                    });
                }
            }
        });
        return rows;
    }

    return assetsList
        .slice()
        .sort((a, b) => (Number(b.uEnd || b.uStart) || 0) - (Number(a.uEnd || a.uStart) || 0))
        .map((a, idx) => ({
            kind: 'asset',
            key: `asset-${a.id || idx}`,
            id: String(a.id),
            uRange: a.uRange || 'U--',
            span: Number(a.uSpan) || 1,
            name: a.name || String(a.id),
            subText: a.model || a.ip || a.number || '',
            status: a.status || 'installed',
        }));
};

const displayCell = (val) => (
    val === undefined || val === null || String(val).trim() === '' ? '\u2014' : String(val)
);

const stopCardEvent = (event) => {
    event.stopPropagation();
};

/**
 * Single-device detail card + angled leader polyline overlay.
 * - Shows U capacity, interactive 42U->1U interior elevation, and full per-asset details for IT racks.
 * - Never invents temperature or power for unbound cooling/PDU units.
 * - Flips side near viewport edge and drops to bottom sheet in narrow viewports (< 520px).
 * - Renders all user text as escaped React plain text.
 */
export default function MicroModule3DDetails({
    device,
    neighbors,
    anchor,
    viewportWidth,
    viewportHeight,
    viewMode,
    telemetrySnapshot = null,
    selectedAssetId = null,
    onSelectAsset = null,
    onClose,
    onLocateInside,
    onExitInside,
    overlayInsets = null,
}) {
    const liveEntry = device && telemetrySnapshot && telemetrySnapshot.byUid
        ? telemetrySnapshot.byUid[device.uid] || null
        : null;

    const sortedAssets = useMemo(() => {
        if (!liveEntry || liveEntry.kind !== 'asset' || !Array.isArray(liveEntry.assets)) {
            return [];
        }
        return liveEntry.assets
            .slice()
            .sort((a, b) => (Number(b.uEnd || b.uStart) || 0) - (Number(a.uEnd || a.uStart) || 0));
    }, [liveEntry]);

    const elevationRows = useMemo(() => buildRackElevationRows(liveEntry), [liveEntry]);

    const selectedAsset = useMemo(() => {
        if (!selectedAssetId || !sortedAssets.length) return null;
        return sortedAssets.find((a) => String(a.id) === String(selectedAssetId)) || null;
    }, [selectedAssetId, sortedAssets]);

    const [assetDetailState, setAssetDetailState] = useState({
        key: '',
        loading: false,
        error: '',
        data: null,
    });
    const [telemetryTab, setTelemetryTab] = useState('status');

    const telemetryBuckets = useMemo(() => {
        const buckets = {
            status: [],
            param: [],
            activeAlarms: [],
            triggeredAlarmMetrics: [],
        };
        if (!liveEntry || liveEntry.kind !== 'telemetry') return buckets;
        if (Array.isArray(liveEntry.alarms) && liveEntry.alarms.length > 0) {
            buckets.activeAlarms = liveEntry.alarms;
        }
        const list = (Array.isArray(liveEntry.allMetrics) && liveEntry.allMetrics.length > 0)
            ? liveEntry.allMetrics
            : (Array.isArray(liveEntry.metrics) ? liveEntry.metrics : []);
        list.forEach((m) => {
            if (!m) return;
            const cat = m.category || classifyTelemetryMetricCategory({
                cmdType: m.cmdType,
                pointKey: m.pointKey,
                label: m.label,
                valueText: m.valueText,
                unit: m.unit,
            });
            if (cat === 'status') {
                buckets.status.push(m);
            } else if (cat === 'param') {
                buckets.param.push(m);
            }
            if (isTelemetryAlarmPointTriggered({ ...m, category: cat })) {
                buckets.triggeredAlarmMetrics.push(m);
            }
        });
        return buckets;
    }, [liveEntry]);

    const deviceUid = device ? device.uid : '';
    useEffect(() => {
        if (!deviceUid) return;
        if (telemetryBuckets.status.length > 0) {
            setTelemetryTab('status');
        } else if (telemetryBuckets.param.length > 0) {
            setTelemetryTab('param');
        } else if (telemetryBuckets.activeAlarms.length > 0 || telemetryBuckets.triggeredAlarmMetrics.length > 0) {
            setTelemetryTab('alarm');
        } else {
            setTelemetryTab('status');
        }
    // Reset to first populated tab only when switching selected device
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [deviceUid]);

    useEffect(() => {
        if (!selectedAsset || !liveEntry || liveEntry.kind !== 'asset') {
            setAssetDetailState({ key: '', loading: false, error: '', data: null });
            return undefined;
        }
        const reqKey = `${liveEntry.cabinetId}:${selectedAsset.id}`;
        const allowedIds = sortedAssets.map((a) => String(a.id));
        let active = true;
        setAssetDetailState((prev) => (
            prev.key === reqKey && prev.data
                ? prev
                : { key: reqKey, loading: true, error: '', data: null }
        ));
        fetchMicroModuleCabinetAssetDetail(liveEntry.cabinetId, selectedAsset.id, allowedIds)
            .then((detail) => {
                if (!active) return;
                setAssetDetailState({
                    key: reqKey,
                    loading: false,
                    error: '',
                    data: detail || null,
                });
            })
            .catch(() => {
                if (!active) return;
                setAssetDetailState({
                    key: reqKey,
                    loading: false,
                    error: t('microModule3D.assetDetailFailed'),
                    data: null,
                });
            });
        return () => {
            active = false;
        };
    }, [liveEntry, selectedAsset, sortedAssets]);

    if (!device) return null;

    const alarmMetaFromSnap = (
        telemetrySnapshot
        && telemetrySnapshot.alarmByUid
        && telemetrySnapshot.alarmByUid[device.uid]
    ) || null;
    const isAlarming = Boolean((liveEntry && liveEntry.hasAlarm) || alarmMetaFromSnap);
    const deviceAlarmLevel = isAlarming
        ? (Number((liveEntry && liveEntry.maxAlarmLevel) || (alarmMetaFromSnap && alarmMetaFromSnap.maxLevel)) || 4)
        : 0;
    const deviceAlarmVis = isAlarming
        ? (ALARM_LEVEL_VISUALS[deviceAlarmLevel] || ALARM_LEVEL_VISUALS[4])
        : null;
    const deviceAlarmColor = isAlarming
        ? ((liveEntry && liveEntry.alarmColorHex)
            || (alarmMetaFromSnap && alarmMetaFromSnap.colorHex)
            || deviceAlarmVis.colorHex)
        : '';
    const isRackDoorOpen = device.type === 'it' && viewMode !== 'fallback';

    const safeW = Math.max(120, Number(viewportWidth) || 640);
    const safeH = Math.max(120, Number(viewportHeight) || 380);
    const isCompactBottom = safeW < 520 || safeH < 320;

    const typeLabel = t(`microModule3D.type_${device.type}`) || device.type;
    const rowLabel = device.rowKey === 'B' ? t('microModule3D.rowB') : t('microModule3D.rowA');
    const neighborText = device.type === 'blank' ? null : formatNeighborText(neighbors);

    const hasValidAnchor = Boolean(
        anchor
        && anchor.visible
        && Number.isFinite(anchor.x)
        && Number.isFinite(anchor.y)
        && anchor.x >= 0
        && anchor.x <= safeW
        && anchor.y >= 0
        && anchor.y <= safeH
    );

    const insetLeft = Math.max(16, Number(overlayInsets && overlayInsets.left) || 16);
    const insetRight = Math.max(16, Number(overlayInsets && overlayInsets.right) || 16);
    const insetTop = Math.max(14, Number(overlayInsets && overlayInsets.top) || 14);
    const usableCenterW = Math.max(160, safeW - insetLeft - insetRight);

    const desktopCardW = selectedAsset
        ? 360
        : (device.type === 'it' && liveEntry ? 332 : (liveEntry ? 290 : 256));
    const cardWidth = isCompactBottom
        ? Math.max(120, Math.min(safeW - 20, 360))
        : Math.min(desktopCardW, Math.max(220, usableCenterW - 24));
    const safeMidX = insetLeft + usableCenterW * 0.54;
    const placeOnLeft = hasValidAnchor && anchor.x > safeMidX;

    const bottomReserve = viewMode === 'fallback'
        ? 10
        : (safeH <= 240 ? 42 : 52);
    const topReserve = safeH <= 240 ? 44 : 52;
    const compactMaxHeight = Math.max(72, safeH - bottomReserve - topReserve);
    const desktopBottomSafe = 76;
    const maxAllowedSpan = Math.max(180, safeH - insetTop - desktopBottomSafe);
    const estimatedCardH = Math.min(maxAllowedSpan, selectedAsset ? 420 : (liveEntry ? 380 : 240));
    const desktopTop = Math.round(
        Math.max(
            insetTop,
            Math.min(
                Math.max(insetTop, safeH - desktopBottomSafe - estimatedCardH),
                hasValidAnchor ? anchor.y - 44 : insetTop + 4
            )
        )
    );
    const desktopMaxHeight = Math.max(160, safeH - desktopTop - desktopBottomSafe);

    const alarmCssVarStyle = isAlarming && deviceAlarmColor
        ? { '--mm3d-alarm-color': deviceAlarmColor, borderColor: deviceAlarmColor }
        : {};

    const cardStyle = isCompactBottom
        ? {
            left: '10px',
            right: '10px',
            bottom: `${bottomReserve}px`,
            maxHeight: `${compactMaxHeight}px`,
            overflowY: 'auto',
            width: 'auto',
            ...alarmCssVarStyle,
        }
        : {
            top: `${desktopTop}px`,
            maxHeight: `${desktopMaxHeight}px`,
            overflowY: 'auto',
            width: `${cardWidth}px`,
            ...(placeOnLeft
                ? { left: `${insetLeft}px` }
                : { right: `${insetRight}px` }),
            ...alarmCssVarStyle,
        };

    let leaderPoints = null;
    if (hasValidAnchor && !isCompactBottom) {
        const targetY = desktopTop + 30;
        const cardEdgeX = placeOnLeft ? (insetLeft + cardWidth) : (safeW - insetRight - cardWidth);
        const elbowX = placeOnLeft
            ? Math.max(cardEdgeX + 18, anchor.x - 36)
            : Math.min(cardEdgeX - 18, anchor.x + 36);
        leaderPoints = `${Math.round(anchor.x)},${Math.round(anchor.y)} ${Math.round(elbowX)},${Math.round(targetY)} ${Math.round(cardEdgeX)},${Math.round(targetY)}`;
    }

    const leaderColor = isAlarming
        ? (deviceAlarmColor || '#ef4444')
        : (selectedAsset ? '#f59e0b' : '#06b6d4');
    const leaderDotColor = isAlarming
        ? (deviceAlarmColor || '#dc2626')
        : (selectedAsset ? '#d97706' : '#0891b2');

    const selectedAssetIndex = selectedAsset
        ? sortedAssets.findIndex((a) => String(a.id) === String(selectedAsset.id))
        : -1;
    const detailRecord = selectedAsset
        && assetDetailState.key === `${liveEntry && liveEntry.cabinetId}:${selectedAsset.id}`
        ? assetDetailState.data
        : null;

    const buildAssetAttributeRows = () => {
        if (!selectedAsset) return [];
        const d = detailRecord || {};
        const rows = [
            {
                key: 'AssetsNumber',
                label: t('cabinetAssets.detail_AssetsNumber'),
                value: displayCell(d.AssetsNumber || selectedAsset.number),
            },
            {
                key: 'AssetsTypeName',
                label: t('cabinetAssets.detail_AssetsTypeName'),
                value: d.AssetsTypeName ? String(d.AssetsTypeName) : '',
                optional: true,
            },
            {
                key: 'BrandModel',
                label: t('cabinetAssets.detail_BrandModel'),
                value: displayCell(d.BrandModel || selectedAsset.model),
            },
            {
                key: 'positions',
                label: t('cabinetAssets.positions'),
                value: `${selectedAsset.uRange}${selectedAsset.uSpan ? ` (${selectedAsset.uSpan}U)` : ''}`,
            },
            {
                key: 'ip',
                label: t('cabinetAssets.detail_ip'),
                value: displayCell(d.ip || d.IP || selectedAsset.ip),
            },
            {
                key: 'serial',
                label: t('cabinetAssets.detail_serial'),
                value: displayCell(d.SerialNumber || d.serial || selectedAsset.serial),
            },
        ];

        const optionalKeys = [
            'ServerName',
            'AreaName',
            'DeptName',
            'PersonName',
            'GroundingTime',
            'GroundingPersonName',
            'BuyTime',
            'SupplierName',
            'WeiBaoEndTime',
            'TenantName',
            'UTag',
        ];
        optionalKeys.forEach((field) => {
            if (d[field] !== undefined && d[field] !== null && String(d[field]).trim() !== '') {
                rows.push({
                    key: field,
                    label: t(`cabinetAssets.detail_${field}`),
                    value: String(d[field]).trim(),
                });
            }
        });

        return rows.filter((r) => !r.optional || r.value !== '');
    };

    const assetAttributeRows = buildAssetAttributeRows();

    return (
        <>
            {hasValidAnchor && (
                <svg
                    className="mm3d-callout-svg"
                    width={safeW}
                    height={safeH}
                    viewBox={`0 0 ${safeW} ${safeH}`}
                    aria-hidden="true"
                >
                    {leaderPoints && (
                        <polyline
                            points={leaderPoints}
                            fill="none"
                            stroke={leaderColor}
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    )}
                    <circle
                        cx={Math.round(anchor.x)}
                        cy={Math.round(anchor.y)}
                        r="5.5"
                        fill={leaderDotColor}
                        stroke="#ffffff"
                        strokeWidth="2"
                    />
                </svg>
            )}
            <aside
                className={`mm3d-detail-card${isCompactBottom ? ' is-bottom' : ''}${isAlarming ? ' is-alarm' : ''}${selectedAsset ? ' is-asset-focus' : ''}`}
                data-alarm-level={isAlarming ? String(deviceAlarmLevel) : undefined}
                style={cardStyle}
                role="dialog"
                aria-label={`${device.code} ${typeLabel}`}
                onPointerDown={stopCardEvent}
                onMouseDown={stopCardEvent}
                onClick={stopCardEvent}
                onWheel={stopCardEvent}
            >
                <div className="mm3d-detail-header">
                    <div className="mm3d-detail-heading">
                        <div className="mm3d-detail-title-row">
                            <span className={`mm3d-type-dot is-${device.type}`} />
                            <strong className="mm3d-detail-code">{device.code}</strong>
                            <span className="mm3d-detail-type">{typeLabel}</span>
                            {isRackDoorOpen && (
                                <span className="mm3d-door-open-badge" data-testid="mm3d-door-open-badge">
                                    {t('microModule3D.rackDoorOpenBadge')}
                                </span>
                            )}
                        </div>
                        {device.name && device.name !== device.code && (
                            <div className="mm3d-detail-subname">{device.name}</div>
                        )}
                        <div className="mm3d-detail-subtitle">
                            {rowLabel}
                            {neighborText ? ` \u00b7 ${neighborText}` : ''}
                        </div>
                    </div>
                    <button
                        type="button"
                        className="mm3d-detail-close"
                        aria-label={t('microModule3D.closeCard')}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (onClose) onClose();
                        }}
                    >
                        {'\u00d7'}
                    </button>
                </div>

                {!selectedAsset && (
                    <dl className="mm3d-detail-grid">
                        <div className="mm3d-detail-row">
                            <dt>{t('microModule3D.belongRow')}</dt>
                            <dd>{rowLabel}</dd>
                        </div>
                        {device.type === 'it' && Number.isFinite(Number(device.uCapacity)) && (
                            <div className="mm3d-detail-row">
                                <dt>{t('microModule3D.uCapacity')}</dt>
                                <dd>{`${device.uCapacity} U`}</dd>
                            </div>
                        )}
                        <div className="mm3d-detail-row">
                            <dt>{t('microModule3D.widthMm')}</dt>
                            <dd>{`${device.widthMm} mm`}</dd>
                        </div>
                        <div className="mm3d-detail-row">
                            <dt>{t('microModule3D.depthMm')}</dt>
                            <dd>{`${device.depthMm} mm`}</dd>
                        </div>
                        <div className="mm3d-detail-row">
                            <dt>{t('microModule3D.heightMm')}</dt>
                            <dd>{`${device.heightMm} mm`}</dd>
                        </div>
                    </dl>
                )}

                {device.type === 'it' && liveEntry && liveEntry.kind === 'asset' && !selectedAsset && (
                    <section className="mm3d-detail-live-section" data-testid="mm3d-detail-asset">
                        <div className="mm3d-detail-live-head">
                            <span className="mm3d-detail-live-heading">{t('microModule3D.assetBoundCabinet')}</span>
                            <strong className="mm3d-detail-live-target">{liveEntry.cabinetName}</strong>
                        </div>
                        {liveEntry.locationText && (
                            <div className="mm3d-detail-live-loc">{liveEntry.locationText}</div>
                        )}
                        {liveEntry.error ? (
                            <div className="mm3d-detail-live-error">{liveEntry.error}</div>
                        ) : (
                            <>
                                <div className="mm3d-capacity-summary">
                                    <span>{t('microModule3D.assetUsedCapacity')}</span>
                                    <strong style={{ color: liveEntry.rateColor }}>
                                        {liveEntry.valid && liveEntry.rate !== null
                                            ? `${liveEntry.usedU} / ${liveEntry.totalU} U (${liveEntry.rate}%)`
                                            : t('microModule3D.assetPendingVerify')}
                                    </strong>
                                </div>
                                <div className="mm3d-capacity-track" aria-hidden="true">
                                    <div
                                        className="mm3d-capacity-fill"
                                        style={{
                                            width: `${liveEntry.valid && liveEntry.rate !== null ? Math.min(100, Math.max(4, liveEntry.rate)) : 100}%`,
                                            background: liveEntry.rateColor,
                                        }}
                                    />
                                </div>
                                <dl className="mm3d-detail-grid is-compact">
                                    {liveEntry.valid && Number.isFinite(liveEntry.longestFreeU) && (
                                        <div className="mm3d-detail-row">
                                            <dt>{t('microModule3D.assetMaxContiguousFree')}</dt>
                                            <dd>{`${liveEntry.longestFreeU} U`}</dd>
                                        </div>
                                    )}
                                    <div className="mm3d-detail-row">
                                        <dt>{t('microModule3D.assetInstalledCount')}</dt>
                                        <dd>
                                            {t('microModule3D.assetInstalledCountVal')
                                                .replace('{count}', String(liveEntry.assetCount || 0))}
                                        </dd>
                                    </div>
                                    {(liveEntry.usedPower !== null || liveEntry.ratedPower !== null) && (
                                        <div className="mm3d-detail-row">
                                            <dt>{t('microModule3D.assetPowerUsage')}</dt>
                                            <dd>
                                                {`${liveEntry.usedPower !== null ? liveEntry.usedPower : '--'} / ${liveEntry.ratedPower !== null ? liveEntry.ratedPower : '--'} kW`}
                                            </dd>
                                        </div>
                                    )}
                                </dl>

                                <div className="mm3d-u-elevation-wrap">
                                    <div className="mm3d-u-elevation-head">
                                        <span className="mm3d-asset-list-title">{t('microModule3D.rackElevationHeader')}</span>
                                        <span className="mm3d-u-elevation-scale">
                                            {liveEntry.totalU ? `${liveEntry.totalU}U \u2192 1U` : ''}
                                        </span>
                                    </div>
                                    {sortedAssets.length > 0 && (
                                        <div className="mm3d-u-click-hint">
                                            {t('microModule3D.rackClickAssetHint')}
                                        </div>
                                    )}
                                    {elevationRows.length === 0 ? (
                                        <div className="mm3d-u-empty">{t('microModule3D.assetListEmpty')}</div>
                                    ) : (
                                        <div className="mm3d-u-rack-frame" data-testid="mm3d-u-elevation-list">
                                            {elevationRows.map((row) => {
                                                if (row.kind === 'asset') {
                                                    return (
                                                        <button
                                                            key={row.key}
                                                            type="button"
                                                            className="mm3d-u-asset-btn"
                                                            data-testid={`mm3d-u-asset-${row.id}`}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (onSelectAsset) onSelectAsset(row.id);
                                                            }}
                                                        >
                                                            <span className="mm3d-u-badge">{row.uRange}</span>
                                                            <span className="mm3d-u-asset-main">
                                                                <span className="mm3d-u-asset-name">{row.name}</span>
                                                                {row.subText && (
                                                                    <span className="mm3d-u-asset-sub">{row.subText}</span>
                                                                )}
                                                            </span>
                                                            <span className="mm3d-u-asset-go">
                                                                <i className="mm3d-u-led" />
                                                                <span>{t('microModule3D.assetViewDetailHint')}</span>
                                                            </span>
                                                        </button>
                                                    );
                                                }
                                                const freeText = row.kind === 'free'
                                                    ? t('microModule3D.rackFreeSlotRange')
                                                        .replace('{range}', row.uRange)
                                                        .replace('{span}', String(row.span))
                                                    : `${row.uRange} \u00b7 ${t(`cabinetAssets.status_${row.status}`) || row.status}`;
                                                return (
                                                    <div
                                                        key={row.key}
                                                        className={`mm3d-u-free-row${row.kind !== 'free' ? ' is-reserved' : ''}`}
                                                    >
                                                        <span>{freeText}</span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                    </section>
                )}

                {device.type === 'it' && liveEntry && liveEntry.kind === 'asset' && selectedAsset && (
                    <section className="mm3d-detail-live-section mm3d-asset-detail-section" data-testid="mm3d-asset-detail-panel">
                        <div className="mm3d-asset-nav-bar">
                            <button
                                type="button"
                                className="mm3d-asset-back-btn"
                                data-testid="mm3d-asset-back"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (onSelectAsset) onSelectAsset(null);
                                }}
                            >
                                {t('microModule3D.assetBackToRack')}
                            </button>
                            {sortedAssets.length > 1 && (
                                <div className="mm3d-asset-step-btns">
                                    <button
                                        type="button"
                                        className="mm3d-asset-step-btn"
                                        disabled={selectedAssetIndex <= 0}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (selectedAssetIndex > 0 && onSelectAsset) {
                                                onSelectAsset(sortedAssets[selectedAssetIndex - 1].id);
                                            }
                                        }}
                                    >
                                        {t('microModule3D.assetPrevItem')}
                                    </button>
                                    <button
                                        type="button"
                                        className="mm3d-asset-step-btn"
                                        disabled={selectedAssetIndex < 0 || selectedAssetIndex >= sortedAssets.length - 1}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (selectedAssetIndex >= 0 && selectedAssetIndex < sortedAssets.length - 1 && onSelectAsset) {
                                                onSelectAsset(sortedAssets[selectedAssetIndex + 1].id);
                                            }
                                        }}
                                    >
                                        {t('microModule3D.assetNextItem')}
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="mm3d-asset-hero">
                            <div className="mm3d-asset-hero-top">
                                <span className="mm3d-u-badge is-gold">{selectedAsset.uRange}</span>
                                <span className="mm3d-asset-status-tag">
                                    {t(`cabinetAssets.status_${selectedAsset.status || 'installed'}`) || selectedAsset.status}
                                </span>
                            </div>
                            <div className="mm3d-asset-hero-title">
                                {(detailRecord && detailRecord.AssetsDescribe) || selectedAsset.name}
                            </div>
                            <div className="mm3d-asset-hero-sub">
                                {`${liveEntry.cabinetName} \u00b7 ${t('microModule3D.assetDetailTitle')}`}
                            </div>
                        </div>

                        {assetDetailState.loading && (
                            <div className="mm3d-asset-loading">{t('microModule3D.assetDetailLoading')}</div>
                        )}
                        {assetDetailState.error && !detailRecord && (
                            <div className="mm3d-detail-live-error">{assetDetailState.error}</div>
                        )}

                        <dl className="mm3d-detail-grid is-compact mm3d-asset-kv-list">
                            {assetAttributeRows.map((row) => (
                                <div key={row.key} className="mm3d-detail-row">
                                    <dt>{row.label}</dt>
                                    <dd>{row.value}</dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                )}

                {(device.type === 'cooling' || device.type === 'power') && liveEntry && liveEntry.kind === 'telemetry' && (
                    <section className="mm3d-detail-live-section" data-testid="mm3d-detail-telemetry">
                        {liveEntry.hasAlarm && Array.isArray(liveEntry.alarms) && liveEntry.alarms.length > 0 && telemetryTab !== 'alarm' && (
                            <div
                                className="mm3d-detail-alarm-box"
                                role="alert"
                                style={{
                                    borderColor: `${deviceAlarmColor}66`,
                                    borderLeft: `3px solid ${deviceAlarmColor}`,
                                }}
                            >
                                {liveEntry.alarms.slice(0, 3).map((al) => {
                                    const alLevel = Number(al.levelNum)
                                        || parseAlarmLevelNumber(al.level)
                                        || deviceAlarmLevel
                                        || 4;
                                    const alVis = ALARM_LEVEL_VISUALS[alLevel] || ALARM_LEVEL_VISUALS[4];
                                    const alColor = al.colorHex || alVis.colorHex;
                                    const alShort = t(`microModule3D.alarmLevelShort_${alLevel}`)
                                        || al.levelName
                                        || `Lv${alLevel}`;
                                    return (
                                        <div key={al.id} className="mm3d-detail-alarm-line">
                                            <span
                                                className="mm3d-detail-alarm-lvl-tag"
                                                data-level={String(alLevel)}
                                                style={{
                                                    backgroundColor: alColor,
                                                    color: alLevel === 2 ? '#0f172a' : '#ffffff',
                                                }}
                                            >
                                                {`Lv${alLevel} \u00b7 ${alShort}`}
                                            </span>
                                            <span className="mm3d-detail-alarm-msg">
                                                {al.message || al.metricName}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                        {(() => {
                            const activeAlarmCount = telemetryBuckets.activeAlarms.length > 0
                                ? telemetryBuckets.activeAlarms.length
                                : telemetryBuckets.triggeredAlarmMetrics.length;
                            const totalMetricsCount = telemetryBuckets.status.length
                                + telemetryBuckets.param.length
                                + activeAlarmCount;
                            if (totalMetricsCount === 0 && !liveEntry.online) return null;
                            const tabItems = [
                                { key: 'status', label: t('microModule3D.telemetryTabStatus'), count: telemetryBuckets.status.length },
                                { key: 'param', label: t('microModule3D.telemetryTabParam'), count: telemetryBuckets.param.length },
                                { key: 'alarm', label: t('microModule3D.telemetryTabAlarm'), count: activeAlarmCount, isAlarmTab: true },
                            ];
                            return (
                                <>
                                    <div className="mm3d-telemetry-tabs" role="tablist" data-testid="mm3d-telemetry-tabs">
                                        {tabItems.map((tab) => {
                                            const active = telemetryTab === tab.key;
                                            const hasAlarmHighlight = tab.isAlarmTab && activeAlarmCount > 0;
                                            return (
                                                <button
                                                    key={tab.key}
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={active}
                                                    data-testid={`mm3d-telemetry-tab-${tab.key}`}
                                                    className={`mm3d-telemetry-tab${active ? ' is-active' : ''}${hasAlarmHighlight ? ' is-alarm-dot' : ''}`}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setTelemetryTab(tab.key);
                                                    }}
                                                >
                                                    <span>{tab.label}</span>
                                                    <span className="mm3d-telemetry-tab-count">{tab.count}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {telemetryTab === 'alarm' ? (
                                        activeAlarmCount === 0 ? (
                                            <div className="mm3d-telemetry-tab-empty">
                                                {t('microModule3D.telemetryNoActiveAlarms')}
                                            </div>
                                        ) : (
                                            <div className="mm3d-telemetry-alarm-list">
                                                {telemetryBuckets.activeAlarms.length > 0 && (
                                                    <div
                                                        className="mm3d-detail-alarm-box"
                                                        role="alert"
                                                        style={{
                                                            borderColor: `${deviceAlarmColor}66`,
                                                            borderLeft: `3px solid ${deviceAlarmColor}`,
                                                        }}
                                                    >
                                                        {telemetryBuckets.activeAlarms.map((al) => {
                                                            const alLevel = Number(al.levelNum)
                                                                || parseAlarmLevelNumber(al.level)
                                                                || deviceAlarmLevel
                                                                || 4;
                                                            const alVis = ALARM_LEVEL_VISUALS[alLevel] || ALARM_LEVEL_VISUALS[4];
                                                            const alColor = al.colorHex || alVis.colorHex;
                                                            const alShort = t(`microModule3D.alarmLevelShort_${alLevel}`)
                                                                || al.levelName
                                                                || `Lv${alLevel}`;
                                                            return (
                                                                <div key={al.id} className="mm3d-detail-alarm-line">
                                                                    <span
                                                                        className="mm3d-detail-alarm-lvl-tag"
                                                                        data-level={String(alLevel)}
                                                                        style={{
                                                                            backgroundColor: alColor,
                                                                            color: alLevel === 2 ? '#0f172a' : '#ffffff',
                                                                        }}
                                                                    >
                                                                        {`Lv${alLevel} \u00b7 ${alShort}`}
                                                                    </span>
                                                                    <span className="mm3d-detail-alarm-msg">
                                                                        {al.message || al.metricName}
                                                                    </span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                                {telemetryBuckets.triggeredAlarmMetrics.length > 0 && (
                                                    <dl className="mm3d-detail-grid is-compact mm3d-live-metrics-dl">
                                                        {telemetryBuckets.triggeredAlarmMetrics.map((m) => (
                                                            <div
                                                                key={m.pointKey}
                                                                className="mm3d-detail-row is-alarm"
                                                                style={{ color: deviceAlarmColor || '#ef4444' }}
                                                            >
                                                                <dt style={{ color: deviceAlarmColor || '#ef4444' }}>{m.label}</dt>
                                                                <dd style={{ color: deviceAlarmColor || '#ef4444' }}>{m.formatted}</dd>
                                                            </div>
                                                        ))}
                                                    </dl>
                                                )}
                                            </div>
                                        )
                                    ) : (
                                        (() => {
                                            const activeMetrics = telemetryBuckets[telemetryTab] || [];
                                            if (activeMetrics.length === 0) {
                                                return (
                                                    <div className="mm3d-telemetry-tab-empty">
                                                        {t('microModule3D.telemetryTabEmpty')}
                                                    </div>
                                                );
                                            }
                                            return (
                                                <dl className="mm3d-detail-grid is-compact mm3d-live-metrics-dl">
                                                    {activeMetrics.map((m) => (
                                                        <div
                                                            key={m.pointKey}
                                                            className={`mm3d-detail-row${m.isAlarm ? ' is-alarm' : ''}`}
                                                            style={m.isAlarm ? { color: deviceAlarmColor } : undefined}
                                                        >
                                                            <dt style={m.isAlarm ? { color: deviceAlarmColor } : undefined}>{m.label}</dt>
                                                            <dd style={m.isAlarm ? { color: deviceAlarmColor } : undefined}>{m.formatted}</dd>
                                                        </div>
                                                    ))}
                                                </dl>
                                            );
                                        })()
                                    )}
                                </>
                            );
                        })()}
                    </section>
                )}

                {(onLocateInside || onExitInside) && (
                    <div className="mm3d-detail-actions">
                        {viewMode === 'inside' && onExitInside ? (
                            <button
                                type="button"
                                className="mm3d-detail-action-btn is-restore"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onExitInside();
                                }}
                            >
                                {t('microModule3D.exitInside')}
                            </button>
                        ) : (
                            onLocateInside && (
                                <button
                                    type="button"
                                    className="mm3d-detail-action-btn"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onLocateInside(device.uid);
                                    }}
                                >
                                    {t('microModule3D.locateInside')}
                                </button>
                            )
                        )}
                    </div>
                )}
            </aside>
        </>
    );
}
