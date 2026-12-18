import React from 'react';
import { t } from '../../i18n';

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

const stopCardEvent = (event) => {
    event.stopPropagation();
};

/**
 * Single-device detail card + angled leader polyline overlay.
 * - Shows U capacity ONLY for IT racks; never invents temperature or power for cooling/PDU.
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
    onClose,
    onLocateInside,
    onExitInside,
}) {
    if (!device) return null;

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

    const cardWidth = isCompactBottom ? Math.max(120, Math.min(safeW - 20, 360)) : 248;
    const placeOnLeft = hasValidAnchor && anchor.x > safeW * 0.56;

    const bottomReserve = viewMode === 'fallback'
        ? 10
        : (safeH <= 240 ? 42 : 52);
    const topReserve = safeH <= 240 ? 44 : 52;
    const compactMaxHeight = Math.max(72, safeH - bottomReserve - topReserve);
    const desktopMaxHeight = Math.max(120, safeH - 28);
    const desktopTop = Math.round(
        Math.max(
            14,
            Math.min(
                Math.max(14, safeH - Math.min(230, desktopMaxHeight) - 14),
                hasValidAnchor ? anchor.y - 36 : 18
            )
        )
    );

    const cardStyle = isCompactBottom
        ? {
            left: '10px',
            right: '10px',
            bottom: `${bottomReserve}px`,
            maxHeight: `${compactMaxHeight}px`,
            overflowY: 'auto',
            width: 'auto',
        }
        : {
            top: `${desktopTop}px`,
            maxHeight: `${desktopMaxHeight}px`,
            overflowY: 'auto',
            width: `${cardWidth}px`,
            ...(placeOnLeft
                ? { left: '16px' }
                : { right: '16px' }),
        };

    let leaderPoints = null;
    if (hasValidAnchor && !isCompactBottom) {
        const targetY = desktopTop + 26;
        const cardEdgeX = placeOnLeft ? (16 + cardWidth) : (safeW - 16 - cardWidth);
        const elbowX = placeOnLeft
            ? Math.max(cardEdgeX + 18, anchor.x - 36)
            : Math.min(cardEdgeX - 18, anchor.x + 36);
        leaderPoints = `${Math.round(anchor.x)},${Math.round(anchor.y)} ${Math.round(elbowX)},${Math.round(targetY)} ${Math.round(cardEdgeX)},${Math.round(targetY)}`;
    }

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
                            stroke="#06b6d4"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    )}
                    <circle
                        cx={Math.round(anchor.x)}
                        cy={Math.round(anchor.y)}
                        r="5.5"
                        fill="#0891b2"
                        stroke="#ffffff"
                        strokeWidth="2"
                    />
                </svg>
            )}
            <aside
                className={`mm3d-detail-card${isCompactBottom ? ' is-bottom' : ''}`}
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
                        </div>
                        {device.name && device.name !== device.code && (
                            <div className="mm3d-detail-subname">{device.name}</div>
                        )}
                        <div className="mm3d-detail-subtitle">
                            {rowLabel}
                            {neighborText ? ` · ${neighborText}` : ''}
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
                        ×
                    </button>
                </div>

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
