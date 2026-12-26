import React, { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import {
    duplicateSpatialZonePinInConfig,
    moveSpatialZonePin,
    normalizeComboBarLineConfig,
    normalizeDualArcGaugeConfig,
    normalizeEnvRadarCardConfig,
    normalizeSpatialZoneMapConfig,
    roundSpatialPercent,
} from './industrialWidgetsV6';

const sanitizeId = (val) => String(val || 'v6').replace(/[^a-zA-Z0-9_-]/g, '_');

// 1. DualArcGaugeView (V6 - twin glowing semi-circular comfort gauges + optional fresh-air footer)
export function DualArcGaugeView({ config, width, height, id = 'dag' }) {
    const cfg = normalizeDualArcGaugeConfig(config);
    const sid = sanitizeId(id);

    const renderDial = (dial, side) => {
        const valText = dial.displayValue !== undefined ? dial.displayValue : dial.value.toFixed(dial.decimals);
        const pct = valText === '--'
            ? 0
            : Math.max(0.04, Math.min(1, (dial.value - dial.min) / Math.max(0.001, dial.max - dial.min)));
        const r = 46;
        const cx = 92;
        const cy = 62;
        const circ = Math.PI * r;
        const dash = (circ * pct).toFixed(1);
        const gradId = `dag_${sid}_${side}`;
        const cStart = dial.activeAlarm ? cfg.alarmColor : dial.colorStart;
        const cEnd = dial.activeAlarm ? '#FF8FA0' : dial.colorEnd;

        return (
            <div
                className={`iw-v6-gauge-card${dial.activeAlarm ? ' is-alarm' : ''}`}
                style={{
                    backgroundColor: cfg.bgColor,
                    borderColor: dial.activeAlarm ? cfg.alarmColor : cfg.borderColor,
                    borderRadius: `${cfg.borderRadius}px`,
                }}
            >
                <svg viewBox="0 0 184 96" className="iw-v6-gauge-svg">
                    <defs>
                        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor={cStart} />
                            <stop offset="100%" stopColor={cEnd} />
                        </linearGradient>
                    </defs>
                    <path
                        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
                        fill="none"
                        stroke="rgba(50, 88, 168, 0.45)"
                        strokeWidth="10"
                        strokeLinecap="round"
                    />
                    <path
                        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
                        fill="none"
                        stroke={`url(#${gradId})`}
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={`${dash} ${circ.toFixed(1)}`}
                    />
                    <text
                        x={cx}
                        y={cy - 6}
                        fill={dial.activeAlarm ? '#FF8598' : '#FFFFFF'}
                        fontSize="22"
                        fontWeight="800"
                        textAnchor="middle"
                    >
                        {valText}
                        <tspan fontSize="12" fill={cEnd}>{` ${dial.unit}`}</tspan>
                    </text>
                    <text x={cx} y={cy + 16} fill="#9AC2F0" fontSize="12" fontWeight="700" textAnchor="middle">
                        {dial.label}
                    </text>
                    <text x={cx - r - 2} y={cy + 15} fill="#6B91C4" fontSize="10" textAnchor="middle">
                        {dial.min}
                    </text>
                    <text x={cx + r + 2} y={cy + 15} fill="#6B91C4" fontSize="10" textAnchor="middle">
                        {dial.max}
                    </text>
                </svg>
            </div>
        );
    };

    const footerRight = cfg.footerDisplayValue !== undefined
        ? `${cfg.footerText} · ${cfg.footerDisplayValue}`
        : (cfg.footerValue ? `${cfg.footerText} · ${cfg.footerValue}${cfg.footerUnit}` : cfg.footerText);

    return (
        <div className="iw-root iw-v6-dual-gauge notranslate" translate="no" style={{ width, height }}>
            <div className="iw-v6-gauges-row">
                {renderDial(cfg.left, 'l')}
                {renderDial(cfg.right, 'r')}
            </div>
            {cfg.showFooter && (
                <div className="iw-v6-gauge-footer">
                    <span className="iw-v6-gf-lbl">{cfg.footerLabel}</span>
                    <span className="iw-v6-gf-val" style={{ color: cfg.footerColor }}>{footerRight}</span>
                </div>
            )}
        </div>
    );
}

// 2. ComboBarLineView (V6 - zone-grouped dual-axis bar+line panorama with interactive chart/cards toggle)
export function ComboBarLineView({ config, width, height, id = 'cbl', interactive = false }) {
    const cfg = normalizeComboBarLineConfig(config);
    const [viewMode, setViewMode] = useState(cfg.defaultView);
    const sid = sanitizeId(id);

    // Group consecutive items by zone for clean translucent bands & dashed divider lines
    const zoneRuns = [];
    const zoneColorMap = new Map();
    cfg.items.forEach((item, idx) => {
        if (!zoneColorMap.has(item.zone)) {
            zoneColorMap.set(item.zone, cfg.zoneColors[zoneColorMap.size % cfg.zoneColors.length]);
        }
        const prev = zoneRuns[zoneRuns.length - 1];
        if (prev && prev.zone === item.zone) {
            prev.end = idx;
            prev.count += 1;
        } else {
            zoneRuns.push({
                zone: item.zone,
                start: idx,
                end: idx,
                count: 1,
                color: zoneColorMap.get(item.zone),
            });
        }
    });

    const toolbarH = cfg.showViewToggle ? 28 : 0;
    const svgW = Math.max(320, Number(width) || 1180);
    const svgH = Math.max(150, (Number(height) || 248) - toolbarH);
    const padL = 46;
    const padR = 48;
    const padT = 36;
    const padB = 40;
    const plotW = Math.max(100, svgW - padL - padR);
    const plotH = Math.max(60, svgH - padT - padB);
    const step = plotW / Math.max(1, cfg.items.length);
    const barW = Math.max(18, Math.min(48, step * 0.44));

    const yBar = (v) => padT + plotH * (1 - Math.max(0, Math.min(1, (v - cfg.barMin) / Math.max(0.001, cfg.barMax - cfg.barMin))));
    const yLine = (v) => padT + plotH * (1 - Math.max(0, Math.min(1, (v - cfg.lineMin) / Math.max(0.001, cfg.lineMax - cfg.lineMin))));

    const barTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => cfg.barMin + (cfg.barMax - cfg.barMin) * r);
    const lineTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => cfg.lineMin + (cfg.lineMax - cfg.lineMin) * r);

    const linePts = cfg.items.map((item, i) => {
        const cx = padL + step * (i + 0.5);
        const topY = yBar(item.barValue);
        const ly = yLine(item.lineValue);
        return { cx, topY, ly, item };
    });

    const polylineStr = linePts.map((p) => `${p.cx.toFixed(1)},${p.ly.toFixed(1)}`).join(' ');

    return (
        <div className="iw-root iw-v6-combo notranslate" translate="no" style={{ width, height, backgroundColor: cfg.bgColor }}>
            {cfg.showViewToggle && (
                <div className="iw-v6-combo-top">
                    <div className="iw-v6-combo-legend">
                        {zoneRuns.map((zr, idx) => (
                            <span key={`${zr.zone}_${idx}`} className="iw-v6-cl-item">
                                <span className="iw-v6-cl-sq" style={{ backgroundColor: zr.color }} />
                                {`${zr.zone} ${cfg.barLegend} (${cfg.barUnit})`}
                            </span>
                        ))}
                        <span className="iw-v6-cl-item">
                            <span className="iw-v6-cl-line" style={{ backgroundColor: cfg.lineColor }} />
                            {`${cfg.lineLegend} (${cfg.lineUnit})`}
                        </span>
                    </div>
                    <div className="iw-v6-vt-group">
                        <button
                            type="button"
                            className={`iw-v6-vt-btn${viewMode === 'chart' ? ' active' : ''}`}
                            onClick={() => interactive && setViewMode('chart')}
                            style={{ cursor: interactive ? 'pointer' : 'default' }}
                        >
                            {t('industrialWidgetsV6.chartView')}
                        </button>
                        <button
                            type="button"
                            className={`iw-v6-vt-btn${viewMode === 'cards' ? ' active' : ''}`}
                            onClick={() => interactive && setViewMode('cards')}
                            style={{ cursor: interactive ? 'pointer' : 'default' }}
                        >
                            {t('industrialWidgetsV6.cardView')}
                        </button>
                    </div>
                </div>
            )}

            {viewMode === 'chart' ? (
                <div className="iw-v6-combo-svg-wrap">
                    <svg viewBox={`0 0 ${svgW} ${svgH}`} className="iw-v6-combo-svg">
                        <defs>
                            {zoneRuns.map((zr, idx) => (
                                <linearGradient key={`zg_${idx}`} id={`cbl_${sid}_z${idx}`} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor={zr.color} />
                                    <stop offset="100%" stopColor={zr.color} stopOpacity="0.28" />
                                </linearGradient>
                            ))}
                            <linearGradient id={`cbl_${sid}_al`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#FF6B81" />
                                <stop offset="100%" stopColor="#9C1D3A" />
                            </linearGradient>
                        </defs>

                        {/* Zone backdrops & dividers */}
                        {zoneRuns.map((zr, idx) => {
                            const zx = padL + step * zr.start;
                            const zw = step * zr.count;
                            return (
                                <g key={`zb_${idx}`}>
                                    <rect
                                        x={zx + 2}
                                        y={padT}
                                        width={Math.max(4, zw - 4)}
                                        height={plotH}
                                        rx="4"
                                        fill={zr.color}
                                        fillOpacity={idx % 2 === 0 ? '0.035' : '0.075'}
                                    />
                                    {idx > 0 && (
                                        <line
                                            x1={zx}
                                            y1={padT - 6}
                                            x2={zx}
                                            y2={padT + plotH}
                                            stroke="rgba(138, 164, 255, 0.5)"
                                            strokeDasharray="5 4"
                                            strokeWidth="1.4"
                                        />
                                    )}
                                    <text
                                        x={zx + zw / 2}
                                        y={padT - 11}
                                        fill={zr.color}
                                        fontSize="12.5"
                                        fontWeight="700"
                                        textAnchor="middle"
                                    >
                                        {`${zr.zone} (${zr.count})`}
                                    </text>
                                </g>
                            );
                        })}

                        {/* Horizontal grid lines & Y-axis ticks */}
                        {barTicks.map((val, ti) => {
                            const y = yBar(val);
                            return (
                                <g key={`bt_${ti}`}>
                                    <line
                                        x1={padL}
                                        y1={y}
                                        x2={svgW - padR}
                                        y2={y}
                                        stroke="rgba(71, 220, 255, 0.13)"
                                        strokeDasharray="3 3"
                                    />
                                    <text x={padL - 8} y={y + 4} fill="#7EA3D8" fontSize="11.5" textAnchor="end">
                                        {`${Math.round(val)}${cfg.barUnit}`}
                                    </text>
                                </g>
                            );
                        })}
                        {lineTicks.map((val, ti) => {
                            const y = yLine(val);
                            return (
                                <text key={`lt_${ti}`} x={svgW - padR + 8} y={y + 4} fill={cfg.lineColor} fontSize="11.5" textAnchor="start">
                                    {`${Math.round(val)}${cfg.lineUnit}`}
                                </text>
                            );
                        })}

                        {/* Bars */}
                        {linePts.map(({ cx, topY, item }, i) => {
                            const zIdx = zoneRuns.findIndex((zr) => i >= zr.start && i <= zr.end);
                            const bh = Math.max(2, padT + plotH - topY);
                            const barTxt = item.barDisplayValue || `${item.barValue.toFixed(cfg.barDecimals)}${cfg.barUnit}`;
                            return (
                                <g key={item.id}>
                                    <rect
                                        x={cx - barW / 2}
                                        y={topY}
                                        width={barW}
                                        height={bh}
                                        rx="6"
                                        fill={item.activeAlarm ? `url(#cbl_${sid}_al)` : `url(#cbl_${sid}_z${Math.max(0, zIdx)})`}
                                    />
                                    <text
                                        x={cx}
                                        y={topY - 7}
                                        fill={item.activeAlarm ? '#FF8598' : '#FFFFFF'}
                                        fontSize="13"
                                        fontWeight="800"
                                        textAnchor="middle"
                                    >
                                        {barTxt}
                                    </text>
                                    <text x={cx} y={svgH - 21} fill="#DCEEFF" fontSize="12.5" fontWeight="700" textAnchor="middle">
                                        {item.label}
                                    </text>
                                    {item.subLabel && (
                                        <text x={cx} y={svgH - 5} fill="#7EA3D8" fontSize="11" textAnchor="middle">
                                            {item.subLabel}
                                        </text>
                                    )}
                                </g>
                            );
                        })}

                        {/* Smooth overlaid humidity/secondary line */}
                        <polyline points={polylineStr} fill="none" stroke={cfg.lineColor} strokeWidth="2.5" />
                        {linePts.map(({ cx, topY, ly, item }) => {
                            const putBelow = Math.abs(ly - topY) < 24 && topY <= ly;
                            const lblY = putBelow ? ly + 17 : ly - 9;
                            const lineTxt = item.lineDisplayValue || `${item.lineValue.toFixed(cfg.lineDecimals)}${cfg.lineUnit}`;
                            return (
                                <g key={`dot_${item.id}`}>
                                    <circle cx={cx} cy={ly} r="4.5" fill="#091A48" stroke={cfg.lineColor} strokeWidth="2.4" />
                                    <text x={cx} y={lblY} fill="#6EFFD8" fontSize="11.5" fontWeight="700" textAnchor="middle">
                                        {lineTxt}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                </div>
            ) : (
                <div
                    className="iw-v6-combo-cards"
                    style={{ gridTemplateColumns: `repeat(${cfg.cardColumns}, 1fr)` }}
                >
                    {cfg.items.map((item) => {
                        const zColor = zoneColorMap.get(item.zone) || '#47DCFF';
                        const barTxt = item.barDisplayValue || `${item.barValue.toFixed(cfg.barDecimals)}${cfg.barUnit}`;
                        const lineTxt = item.lineDisplayValue || `${item.lineValue.toFixed(cfg.lineDecimals)}${cfg.lineUnit}`;
                        return (
                            <div
                                key={item.id}
                                className={`iw-v6-cbl-card${item.activeAlarm ? ' is-alarm' : ''}`}
                                style={{ borderColor: item.activeAlarm ? cfg.alarmColor : `${zColor}66` }}
                            >
                                <div className="iw-v6-cbl-card-top">
                                    <span className="iw-v6-cbl-card-lbl">{item.label}</span>
                                    <span className="iw-v6-cbl-card-zone" style={{ color: zColor }}>{item.zone}</span>
                                </div>
                                <div className="iw-v6-cbl-card-vals">
                                    <strong style={{ color: item.activeAlarm ? '#FF8598' : '#FFFFFF' }}>{barTxt}</strong>
                                    <span style={{ color: cfg.lineColor }}>{lineTxt}</span>
                                </div>
                                <div className="iw-v6-cbl-card-foot">
                                    <span>{item.subLabel || '--'}</span>
                                    <span style={{ color: item.activeAlarm ? '#FF8598' : '#34E5B8', fontWeight: 700 }}>
                                        {item.activeAlarm ? t('industrialWidgetsV6.dcimAlarm') : t('industrialWidgetsV6.normal')}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

// 3. EnvRadarCardView (V6 - multi-axis environment health radar polygon + centered overall score)
export function EnvRadarCardView({ config, width, height }) {
    const cfg = normalizeEnvRadarCardConfig(config);
    const svgW = Math.max(220, Number(width) || 336);
    const svgH = Math.max(180, Number(height) || 244);
    const cx = svgW / 2;
    const cy = svgH / 2 + 4;
    const R = Math.max(46, Math.min(svgW * 0.23, svgH * 0.31));
    const count = cfg.axes.length;

    const ptAt = (idx, ratio) => {
        const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
        return [cx + Math.cos(ang) * R * ratio, cy + Math.sin(ang) * R * ratio];
    };

    const hasAnyAlarm = cfg.axes.some((ax) => ax.activeAlarm);
    const strokeCol = hasAnyAlarm ? cfg.alarmColor : cfg.accentColor;
    const fillCol = hasAnyAlarm ? 'rgba(255, 92, 114, 0.28)' : 'rgba(71, 220, 255, 0.26)';
    const dotCol = hasAnyAlarm ? cfg.alarmColor : cfg.dotColor;
    const avgScore = Math.round(cfg.axes.reduce((acc, ax) => acc + ax.score, 0) / Math.max(1, count));
    const polyPts = cfg.axes.map((ax, i) => ptAt(i, ax.score / 100).map((n) => n.toFixed(1)).join(',')).join(' ');

    return (
        <div className="iw-root iw-v6-radar notranslate" translate="no" style={{ width, height, backgroundColor: cfg.bgColor }}>
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="iw-v6-radar-svg">
                {[0.25, 0.5, 0.75, 1].map((ring) => {
                    const pts = cfg.axes.map((_, i) => ptAt(i, ring).map((n) => n.toFixed(1)).join(',')).join(' ');
                    return <polygon key={ring} points={pts} fill="none" stroke={cfg.webColor} strokeWidth="1" />;
                })}

                {cfg.axes.map((ax, i) => {
                    const [ex, ey] = ptAt(i, 1);
                    const [lx, ly] = ptAt(i, i === 0 ? 1.24 : 1.32);
                    const anchor = i === 0 ? 'middle' : (lx > cx + 8 ? 'start' : (lx < cx - 8 ? 'end' : 'middle'));
                    const tx = anchor === 'start' ? ex + 10 : (anchor === 'end' ? ex - 10 : lx);
                    const ty = i === 0 ? ey - 10 : (ly + 4);
                    return (
                        <g key={ax.id}>
                            <line x1={cx} y1={cy} x2={ex.toFixed(1)} y2={ey.toFixed(1)} stroke={cfg.webColor} strokeWidth="1" />
                            <text
                                x={tx.toFixed(1)}
                                y={ty.toFixed(1)}
                                fill={ax.activeAlarm ? '#FF8598' : cfg.labelColor}
                                fontSize="12"
                                fontWeight="700"
                                textAnchor={anchor}
                            >
                                {ax.label}
                                {ax.liveDisplayValue ? (
                                    <tspan fill={ax.activeAlarm ? '#FF8598' : '#7EE8FF'} fontSize="11" fontWeight="600">
                                        {` ${ax.liveDisplayValue}`}
                                    </tspan>
                                ) : null}
                            </text>
                        </g>
                    );
                })}

                <polygon points={polyPts} fill={fillCol} stroke={strokeCol} strokeWidth="2.2" />
                {cfg.axes.map((ax, i) => {
                    const [px, py] = ptAt(i, ax.score / 100);
                    return (
                        <circle
                            key={`rd_${ax.id}`}
                            cx={px.toFixed(1)}
                            cy={py.toFixed(1)}
                            r="4"
                            fill={ax.activeAlarm ? cfg.alarmColor : dotCol}
                            stroke="#FFFFFF"
                            strokeWidth="1.2"
                        />
                    );
                })}

                <text x={cx} y={cy + 4} fill="#FFFFFF" fontSize="22" fontWeight="800" textAnchor="middle">
                    {avgScore}
                </text>
                <text x={cx} y={cy + 20} fill="#8CB9EC" fontSize="10.5" fontWeight="700" textAnchor="middle">
                    {cfg.centerLabel}
                </text>
            </svg>
        </div>
    );
}

// 4. SpatialZoneMapView (V6 - 3D room map with interactive zone filter pills + draggable/cloneable pins + legend)
export function SpatialZoneMapView({
    config,
    width,
    height,
    interactive = false,
    designEditable = false,
    onUpdateConfig = null,
    onSelectShape = null,
}) {
    const cfg = normalizeSpatialZoneMapConfig(config);
    const [activeZone, setActiveZone] = useState('all');
    const [dragState, setDragState] = useState(null);
    const canvasRef = useRef(null);
    const cfgRef = useRef(cfg);
    cfgRef.current = cfg;
    const dragCleanupRef = useRef(null);

    useEffect(() => () => {
        if (dragCleanupRef.current) {
            dragCleanupRef.current();
            dragCleanupRef.current = null;
        }
    }, []);

    const tabs = cfg.zoneTabs.length > 0
        ? cfg.zoneTabs
        : Array.from(new Set(cfg.pins.map((p) => p.zone))).map((z, idx) => ({ id: `z_${idx}`, zone: z, label: z }));

    const allLabel = cfg.allZonesLabel || t('industrialWidgetsV6.allZones');
    const canDragPins = Boolean(designEditable && onUpdateConfig);

    const handleDuplicatePin = (e, pinIdx) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (!canDragPins) return;
        if (onSelectShape) onSelectShape();
        onUpdateConfig(duplicateSpatialZonePinInConfig(cfgRef.current, pinIdx));
    };

    const handleRemovePin = (e, pinIdx) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (!canDragPins) return;
        const cur = cfgRef.current;
        if (cur.pins.length <= 1) return;
        if (onSelectShape) onSelectShape();
        onUpdateConfig({
            ...cur,
            pins: cur.pins.filter((_, i) => i !== pinIdx),
        });
    };

    const handlePinMouseDown = (e, pin, pinIdx) => {
        if (!canDragPins) return;
        if (e.button !== 0) return;
        if (e.target && typeof e.target.closest === 'function' && e.target.closest('button')) return;

        e.preventDefault();
        e.stopPropagation();
        if (onSelectShape) onSelectShape();

        const canvasEl = canvasRef.current;
        if (!canvasEl) return;
        const rect = canvasEl.getBoundingClientRect();
        if (!rect || rect.width <= 0 || rect.height <= 0) return;

        const startClientX = e.clientX;
        const startClientY = e.clientY;
        const startX = pin.xPercent;
        const startY = pin.yPercent;
        const cloneOnDrop = Boolean(e.altKey);
        let latestX = startX;
        let latestY = startY;
        let moved = false;

        setDragState({
            pinId: pin.id,
            xPercent: startX,
            yPercent: startY,
            cloneOnDrop,
        });

        const handleMouseMove = (moveEvt) => {
            const dxPct = ((moveEvt.clientX - startClientX) / rect.width) * 100;
            const dyPct = ((moveEvt.clientY - startClientY) / rect.height) * 100;
            const nx = roundSpatialPercent(startX + dxPct, 4, 96);
            const ny = roundSpatialPercent(startY + dyPct, 6, 94);
            if (Math.abs(moveEvt.clientX - startClientX) >= 3 || Math.abs(moveEvt.clientY - startClientY) >= 3) {
                moved = true;
            }
            latestX = nx;
            latestY = ny;
            setDragState({
                pinId: pin.id,
                xPercent: nx,
                yPercent: ny,
                cloneOnDrop,
            });
        };

        const cleanup = () => {
            window.removeEventListener('mousemove', handleMouseMove, true);
            window.removeEventListener('mouseup', handleMouseUp, true);
            dragCleanupRef.current = null;
        };

        const handleMouseUp = () => {
            cleanup();
            setDragState(null);
            if (!moved) return;
            if (cloneOnDrop) {
                onUpdateConfig(duplicateSpatialZonePinInConfig(cfgRef.current, pinIdx, {
                    xPercent: latestX,
                    yPercent: latestY,
                }));
            } else {
                onUpdateConfig(moveSpatialZonePin(cfgRef.current, pin.id, latestX, latestY));
            }
        };

        if (dragCleanupRef.current) dragCleanupRef.current();
        window.addEventListener('mousemove', handleMouseMove, true);
        window.addEventListener('mouseup', handleMouseUp, true);
        dragCleanupRef.current = cleanup;
    };

    return (
        <div className="iw-root iw-v6-spatial notranslate" translate="no" style={{ width, height }}>
            {cfg.showZoneFilter && (
                <div className="iw-v6-sp-tabs">
                    <button
                        type="button"
                        className={`iw-v6-sp-tab${activeZone === 'all' ? ' active' : ''}`}
                        onClick={() => interactive && setActiveZone('all')}
                        style={{ cursor: interactive ? 'pointer' : 'default' }}
                    >
                        {allLabel}
                    </button>
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            className={`iw-v6-sp-tab${activeZone === tab.zone ? ' active' : ''}`}
                            onClick={() => interactive && setActiveZone(tab.zone)}
                            style={{ cursor: interactive ? 'pointer' : 'default' }}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            )}

            <div
                className="iw-v6-sp-stage"
                style={{ backgroundColor: cfg.bgColor, borderColor: cfg.borderColor }}
            >
                <div ref={canvasRef} className="iw-v6-sp-canvas">
                    {cfg.mapImage ? (
                        <img src={cfg.mapImage} alt="" className="iw-v6-sp-img" draggable={false} />
                    ) : (
                        <div className="iw-v6-sp-placeholder">{t('industrialWidgetsV6.uploadMapHint')}</div>
                    )}

                    {cfg.pins.map((pin, pinIdx) => {
                        const dimmed = activeZone !== 'all' && pin.zone !== activeZone;
                        const isDraggingThis = Boolean(dragState && dragState.pinId === pin.id && !dragState.cloneOnDrop);
                        const renderX = isDraggingThis ? dragState.xPercent : pin.xPercent;
                        const renderY = isDraggingThis ? dragState.yPercent : pin.yPercent;
                        const valText = pin.displayValue !== undefined ? pin.displayValue : pin.sampleValue;
                        return (
                            <div
                                key={pin.id}
                                data-pin-id={pin.id}
                                className={`iw-v6-sp-pin${dimmed ? ' is-dimmed' : ''}${pin.activeAlarm ? ' is-alarm' : ''}${canDragPins ? ' is-draggable' : ''}${isDraggingThis ? ' is-dragging' : ''}${renderY < 18 ? ' is-near-top' : ''}`}
                                style={{
                                    left: `${renderX}%`,
                                    top: `${renderY}%`,
                                    borderColor: pin.activeAlarm ? cfg.alarmColor : pin.zoneColor,
                                }}
                                title={canDragPins ? t('industrialWidgetsV6.pinDragTooltip') : undefined}
                                onMouseDown={(e) => handlePinMouseDown(e, pin, pinIdx)}
                            >
                                {canDragPins && (
                                    <div className="iw-v6-sp-pin-actions">
                                        <button
                                            type="button"
                                            className="iw-v6-sp-pin-act-btn"
                                            title={t('industrialWidgetsV6.duplicatePin')}
                                            onMouseDown={(e) => { e.stopPropagation(); }}
                                            onClick={(e) => handleDuplicatePin(e, pinIdx)}
                                        >
                                            {t('industrialWidgetsV6.copyShort')}
                                        </button>
                                        {cfg.pins.length > 1 && (
                                            <button
                                                type="button"
                                                className="iw-v6-sp-pin-act-btn is-del"
                                                title={t('industrialWidgetsV6.deletePin')}
                                                onMouseDown={(e) => { e.stopPropagation(); }}
                                                onClick={(e) => handleRemovePin(e, pinIdx)}
                                            >
                                                ×
                                            </button>
                                        )}
                                    </div>
                                )}
                                <div className="iw-v6-sp-pin-hd">
                                    <span
                                        className="iw-v6-sp-dot"
                                        style={{ backgroundColor: pin.activeAlarm ? cfg.alarmColor : cfg.normalColor }}
                                    />
                                    <span>{pin.title}</span>
                                </div>
                                <div className="iw-v6-sp-pin-val">{valText}</div>
                                {isDraggingThis && (
                                    <div className="iw-v6-sp-pin-hud">
                                        {`X ${renderX}% \u00b7 Y ${renderY}%`}
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {dragState && dragState.cloneOnDrop && (() => {
                        const srcPin = cfg.pins.find((p) => p.id === dragState.pinId);
                        if (!srcPin) return null;
                        return (
                            <div
                                className="iw-v6-sp-pin is-dragging is-clone-ghost"
                                style={{
                                    left: `${dragState.xPercent}%`,
                                    top: `${dragState.yPercent}%`,
                                    borderColor: srcPin.zoneColor || '#47DCFF',
                                }}
                            >
                                <div className="iw-v6-sp-pin-hd">
                                    <span className="iw-v6-sp-dot" style={{ backgroundColor: '#47DCFF' }} />
                                    <span>{`${srcPin.title} (+)`}</span>
                                </div>
                                <div className="iw-v6-sp-pin-val">{srcPin.displayValue !== undefined ? srcPin.displayValue : srcPin.sampleValue}</div>
                                <div className="iw-v6-sp-pin-hud">
                                    {`+ X ${dragState.xPercent}% \u00b7 Y ${dragState.yPercent}%`}
                                </div>
                            </div>
                        );
                    })()}
                </div>
            </div>

            {cfg.showLegend && (cfg.legendItems.length > 0 || cfg.footerNote) && (
                <div className="iw-v6-sp-legend">
                    <div className="iw-v6-sp-legend-items">
                        {cfg.legendItems.map((it) => (
                            <span key={it.id} className="iw-v6-sp-lg">
                                <span className="iw-v6-sp-sq" style={{ backgroundColor: it.color }} />
                                {it.label}
                            </span>
                        ))}
                    </div>
                    {cfg.footerNote && <span className="iw-v6-sp-note">{cfg.footerNote}</span>}
                </div>
            )}
        </div>
    );
}
