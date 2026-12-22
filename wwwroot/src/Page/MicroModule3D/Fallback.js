import React from 'react';
import { t } from '../../i18n';

const stopFallbackEvent = (event) => {
    event.stopPropagation();
};

/**
 * Interactive 2D top-layout fallback rendered when WebGL is disabled, unavailable,
 * or loses context. Preserves proportional millimeter widths, row orientation
 * (Row B top, Row A bottom, Front door on right), device selection, and manual 3D retry.
 */
export default function MicroModule3DFallback({
    config,
    layout,
    selectedUid,
    telemetrySnapshot = null,
    onSelectDevice,
    onRetry3D,
    showFallbackNotice = true,
}) {
    const maxLen = Math.max(600, layout.maxLengthMm || 4500);
    const alarmSet = new Set(
        telemetrySnapshot && Array.isArray(telemetrySnapshot.alarmUids)
            ? telemetrySnapshot.alarmUids
            : []
    );
    const alarmByUid = (telemetrySnapshot && telemetrySnapshot.alarmByUid) || {};
    const rackColors = (telemetrySnapshot && telemetrySnapshot.rackColorByUid) || {};
    const liveStrip = telemetrySnapshot && telemetrySnapshot.lightStrip && telemetrySnapshot.lightStrip.enabled
        ? telemetrySnapshot.lightStrip
        : null;
    const cfgStrip = config && config.alarmLightStrip && config.alarmLightStrip.enabled
        ? config.alarmLightStrip
        : null;
    const fallbackStripColor = (liveStrip && liveStrip.colorHex)
        || (cfgStrip && cfgStrip.normalColor)
        || '';
    const fallbackStripAlarm = Boolean(liveStrip && liveStrip.isAlarm);

    const renderRow = (rowObj, rowLabel) => {
        if (!rowObj || !rowObj.visible) return null;
        const gapBeforePct = layout.rowMode === 'double' && rowObj.lengthMm < maxLen
            ? ((maxLen - rowObj.lengthMm) / maxLen) * 100
            : 0;

        return (
            <div className="mm3d-fb-row" data-row={rowObj.rowKey}>
                <div className="mm3d-fb-row-tag">{rowLabel}</div>
                <div className="mm3d-fb-row-track">
                    {gapBeforePct > 0 && (
                        <div
                            className="mm3d-fb-gap-cell"
                            style={{ width: `${gapBeforePct}%` }}
                            title={`${maxLen - rowObj.lengthMm} mm`}
                        >
                            <span>{`${maxLen - rowObj.lengthMm} mm`}</span>
                        </div>
                    )}
                    {rowObj.items.map((item) => {
                        const widthPct = (item.widthMm / maxLen) * 100;
                        const isSelected = selectedUid === item.uid;
                        const isAlarm = alarmSet.has(item.uid);
                        const alarmMeta = isAlarm
                            ? (alarmByUid[item.uid] || { maxLevel: 4, colorHex: '#ef4444' })
                            : null;
                        const rackColor = item.type === 'it' ? rackColors[item.uid] : null;
                        return (
                            <button
                                key={item.uid}
                                type="button"
                                data-uid={item.uid}
                                data-code={item.code}
                                data-alarm={isAlarm ? 'true' : undefined}
                                data-alarm-level={alarmMeta ? String(alarmMeta.maxLevel) : undefined}
                                data-alarm-color={alarmMeta ? alarmMeta.colorHex : undefined}
                                style={{
                                    width: `${widthPct}%`,
                                    ...(alarmMeta ? {
                                        borderColor: alarmMeta.colorHex,
                                        boxShadow: `0 0 0 2px ${alarmMeta.colorHex}73`,
                                    } : {}),
                                }}
                                className={`mm3d-fb-device is-${item.type}${isSelected ? ' is-selected' : ''}${isAlarm ? ' is-alarm' : ''}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (onSelectDevice) onSelectDevice(item.uid);
                                }}
                                title={`${item.code} (${t(`microModule3D.type_${item.type}`)} \u00b7 ${item.widthMm} mm)`}
                            >
                                {rackColor && (
                                    <span
                                        className="mm3d-fb-rack-bar"
                                        style={{ background: rackColor }}
                                        aria-hidden="true"
                                    />
                                )}
                                {alarmMeta && (
                                    <span
                                        className="mm3d-fb-alarm-beacon"
                                        style={{ backgroundColor: alarmMeta.colorHex }}
                                        aria-hidden="true"
                                    />
                                )}
                                <span className="mm3d-fb-device-code">{item.code}</span>
                                <span className="mm3d-fb-device-meta">{t(`microModule3D.typeShort_${item.type}`)}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <div
            className="mm3d-fallback"
            onPointerDown={stopFallbackEvent}
            onMouseDown={stopFallbackEvent}
            onClick={(e) => {
                e.stopPropagation();
                if (onSelectDevice) onSelectDevice(null);
            }}
        >
            {showFallbackNotice && (
                <div className="mm3d-fallback-banner" role="status">
                    <span>{t('microModule3D.fallbackTitle')}</span>
                    {onRetry3D && (
                        <button
                            type="button"
                            className="mm3d-fallback-retry"
                            onClick={(e) => {
                                e.stopPropagation();
                                onRetry3D();
                            }}
                        >
                            {t('microModule3D.fallbackRetry')}
                        </button>
                    )}
                </div>
            )}

            <div
                className={`mm3d-fb-diagram${fallbackStripColor ? ' has-lightstrip' : ''}${fallbackStripAlarm ? ' is-strip-alarm' : ''}`}
                data-lightstrip-color={fallbackStripColor || undefined}
                style={fallbackStripColor ? {
                    borderColor: fallbackStripColor,
                    boxShadow: `0 0 0 2px ${fallbackStripColor}, 0 0 18px ${fallbackStripColor}55`,
                } : undefined}
            >
                {layout.visibility.rearDoor && (
                    <div className="mm3d-fb-end-pillar is-rear" title={t('microModule3D.rearEndLabel')}>
                        <span>{t('microModule3D.rearEndLabel')}</span>
                    </div>
                )}

                <div className="mm3d-fb-core">
                    {layout.rowMode === 'double' && renderRow(layout.rows.B, t('microModule3D.rowB'))}

                    <div
                        className={`mm3d-fb-aisle${(config && config.thermalOverlay && config.thermalOverlay.enabled) ? ' is-thermal' : ''}`}
                        data-thermal-active={(config && config.thermalOverlay && config.thermalOverlay.enabled) ? 'true' : undefined}
                    >
                        <span>
                            {layout.rowMode === 'double'
                                ? t('microModule3D.aisleBadge').replace('{width}', layout.aisleWidthMm.toLocaleString())
                                : `${config.name || ''} · ${t('microModule3D.singleRowBadge')}`}
                        </span>
                    </div>

                    {renderRow(layout.rows.A, t('microModule3D.rowA'))}
                </div>

                {layout.visibility.frontDoor && (
                    <div className="mm3d-fb-end-pillar is-front" title={t('microModule3D.frontEndLabel')}>
                        <span>{t('microModule3D.frontEndLabel')}</span>
                    </div>
                )}
            </div>
        </div>
    );
}
