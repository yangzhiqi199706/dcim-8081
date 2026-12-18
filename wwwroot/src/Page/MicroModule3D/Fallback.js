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
    onSelectDevice,
    onRetry3D,
    showFallbackNotice = true,
}) {
    const maxLen = Math.max(600, layout.maxLengthMm || 4500);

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
                        return (
                            <button
                                key={item.uid}
                                type="button"
                                data-uid={item.uid}
                                data-code={item.code}
                                style={{ width: `${widthPct}%` }}
                                className={`mm3d-fb-device is-${item.type}${isSelected ? ' is-selected' : ''}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (onSelectDevice) onSelectDevice(item.uid);
                                }}
                                title={`${item.code} (${t(`microModule3D.type_${item.type}`)} · ${item.widthMm} mm)`}
                            >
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

            <div className="mm3d-fb-diagram">
                {layout.visibility.rearDoor && (
                    <div className="mm3d-fb-end-pillar is-rear" title={t('microModule3D.rearEndLabel')}>
                        <span>{t('microModule3D.rearEndLabel')}</span>
                    </div>
                )}

                <div className="mm3d-fb-core">
                    {layout.rowMode === 'double' && renderRow(layout.rows.B, t('microModule3D.rowB'))}

                    <div className="mm3d-fb-aisle">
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
