import React, { useState } from 'react';
import { t } from '../i18n';
import { TraceNode, traceColor, traceLine } from './operations/PowerTrace';
import {
    CellArrayView,
    DeviceCardView,
    TabPanelView,
    TopoNodeView,
    renderDeviceEmblemSvg,
} from './IndustrialWidgetsV4Renderer';
import {
    AlarmSummaryBarView,
    EnvSensorStripView,
    LeakDetectorBarView,
    NavBarView,
    PueGaugeCardView,
    TrendKpiCardView,
} from './IndustrialWidgetsV5Renderer';
import {
    ComboBarLineView,
    DualArcGaugeView,
    EnvRadarCardView,
    SpatialZoneMapView,
} from './IndustrialWidgetsV6Renderer';
import {
    KPI_THEMES,
    buildFlowLinePoints,
    normalizeDataMatrixConfig,
    normalizeFlowLineConfig,
    normalizeHeaderBarConfig,
    normalizeKpiCardConfig,
    normalizePanelCardConfig,
    normalizeProgressBarConfig,
    normalizeRectStyle,
    normalizeSignalGridConfig,
    resolveFlowLineRuntimeState,
    resolveProgressBarMetrics,
} from './industrialWidgets';
import { formatDataTextParts, formatDataTextValue } from './dataEnhancements';
import { readTextBox } from './textBoxModel';
import './IndustrialWidgets.css';

const KPI_ICON_PATHS = {
    bolt: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z',
    battery: 'M16 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zm4 3v4',
    gauge: 'M12 14l4-4M4.93 19.07a10 10 0 1 1 14.14 0',
    cpu: 'M9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3M5 5h14v14H5z',
    shield: 'M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z',
    activity: 'M22 12h-4l-3 9-6-18-3 9H2',
    server: 'M4 4h16v6H4zm0 10h16v6H4zm4-7h.01M8 17h.01',
    thermometer: 'M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0z',
};

const renderKpiSvgIcon = (iconName, color) => {
    const path = KPI_ICON_PATHS[iconName] || KPI_ICON_PATHS.bolt;
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={path} />
        </svg>
    );
};

export function StatusBadgeView({ textAttrs, statusStyle, width, height }) {
    const style = statusStyle && typeof statusStyle === 'object' ? statusStyle : {};
    const textColor = textAttrs.fill || '#EAF4FF';
    const bgColor = style.bgColor || 'rgba(13, 30, 82, 0.85)';
    const borderColor = style.borderColor || textColor;
    const dotColor = style.dotColor || textColor;
    const showDot = style.showDot !== false;
    const blink = Boolean(style.blink);
    const radius = Number.isFinite(Number(style.cornerRadius)) ? Number(style.cornerRadius) : 999;
    const align = textAttrs.align || 'center';
    const justifyContent = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';

    return (
        <div
            className={`iw-root iw-status-badge${blink ? ' is-blink' : ''}`}
            style={{
                width,
                height,
                justifyContent,
                backgroundColor: bgColor,
                border: `1px solid ${borderColor}`,
                borderRadius: `${radius}px`,
                color: textColor,
                fontSize: textAttrs.fontSize || 14,
                fontFamily: textAttrs.fontFamily || 'Microsoft YaHei',
                fontWeight: textAttrs.fontStyle && String(textAttrs.fontStyle).includes('bold') ? 700 : 500,
                fontStyle: textAttrs.fontStyle && String(textAttrs.fontStyle).includes('italic') ? 'italic' : 'normal',
            }}
        >
            {showDot && (
                <span
                    className="iw-status-dot"
                    style={{
                        backgroundColor: dotColor,
                        boxShadow: `0 0 8px ${dotColor}`,
                    }}
                />
            )}
            <span>{textAttrs.text}</span>
        </div>
    );
}

export function FormattedDataTextView({ shape, textAttrs, dataFormat, rawValue }) {
    const box = readTextBox(shape);
    const sourceText = rawValue !== undefined ? rawValue : textAttrs.text;
    const parts = formatDataTextParts(sourceText, dataFormat);
    const fontSize = textAttrs.fontSize || 18;
    const unitSize = parts.unitFontSize || Math.max(10, Math.round(fontSize * 0.65));
    const justifyContent = { left: 'flex-start', center: 'center', right: 'flex-end' }[box.align] || 'flex-start';
    const alignItems = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[box.verticalAlign] || 'center';
    const strokeBorder = box.borderEnabled ? `${box.borderWidth}px ${box.borderStyle} ${box.borderColor}` : 'none';
    return (
        <div
            className="iw-root"
            style={{
                width: box.width,
                height: box.height,
                display: 'flex',
                alignItems,
                justifyContent,
                padding: `${box.paddingTop}px ${box.paddingRight}px ${box.paddingBottom}px ${box.paddingLeft}px`,
                backgroundColor: box.backgroundColor,
                border: strokeBorder,
                borderRadius: `${box.cornerRadius}px`,
                overflow: 'hidden',
                opacity: textAttrs.opacity === undefined ? 1 : textAttrs.opacity,
            }}
        >
            <span
                style={{
                    display: 'inline-flex',
                    alignItems: 'baseline',
                    gap: '2px',
                    fontFamily: textAttrs.fontFamily || 'Microsoft YaHei',
                    fontWeight: textAttrs.fontStyle && String(textAttrs.fontStyle).includes('bold') ? 700 : 400,
                    fontStyle: textAttrs.fontStyle && String(textAttrs.fontStyle).includes('italic') ? 'italic' : 'normal',
                    color: parts.color || textAttrs.fill || '#EAF4FF',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: '100%',
                }}
            >
                {parts.prefix && <span style={{ fontSize: `${unitSize}px`, color: parts.unitColor || undefined }}>{parts.prefix}</span>}
                <span style={{ fontSize: `${fontSize}px`, lineHeight: textAttrs.lineHeight || 1.1 }}>{parts.valueText}</span>
                {parts.suffix && <span style={{ fontSize: `${unitSize}px`, color: parts.unitColor || '#8FBEFF', fontWeight: 500 }}>{parts.suffix.trim()}</span>}
            </span>
        </div>
    );
}

export function EnhancedRectView({ rectAttrs, rectStyle }) {
    const cfg = normalizeRectStyle(rectStyle);
    const width = rectAttrs.width || 120;
    const height = rectAttrs.height || 80;
    const radius = rectAttrs.cornerRadius || 0;
    const background = cfg.gradientEnabled
        ? (cfg.gradientType === 'radial'
            ? `radial-gradient(circle at 50% 35%, ${cfg.gradientStart}, ${cfg.gradientEnd})`
            : `linear-gradient(${cfg.gradientAngle}deg, ${cfg.gradientStart}, ${cfg.gradientEnd})`)
        : (rectAttrs.fill || 'transparent');
    const border = rectAttrs.strokeWidth > 0 && rectAttrs.stroke && rectAttrs.stroke !== 'transparent'
        ? `${rectAttrs.strokeWidth}px solid ${rectAttrs.stroke}`
        : 'none';
    const accentBarStyle = cfg.accentPosition === 'top'
        ? { top: 0, left: 0, right: 0, height: `${cfg.accentSize}px`, background: cfg.accentColor }
        : cfg.accentPosition === 'bottom'
            ? { bottom: 0, left: 0, right: 0, height: `${cfg.accentSize}px`, background: cfg.accentColor }
            : cfg.accentPosition === 'left'
                ? { top: 0, bottom: 0, left: 0, width: `${cfg.accentSize}px`, background: cfg.accentColor }
                : null;

    return (
        <div
            className="iw-root iw-enhanced-rect"
            style={{
                width,
                height,
                background,
                border,
                borderRadius: `${radius}px`,
                opacity: rectAttrs.opacity === undefined ? 1 : rectAttrs.opacity,
                boxShadow: cfg.glowColor ? `0 0 14px ${cfg.glowColor}, inset 0 0 8px ${cfg.glowColor}` : undefined,
            }}
        >
            {accentBarStyle && <div style={{ position: 'absolute', ...accentBarStyle }} />}
            {cfg.techCorners && (
                <>
                    <span className="iw-rect-corner tl" style={{ borderColor: cfg.cornerColor }} />
                    <span className="iw-rect-corner tr" style={{ borderColor: cfg.cornerColor }} />
                    <span className="iw-rect-corner bl" style={{ borderColor: cfg.cornerColor }} />
                    <span className="iw-rect-corner br" style={{ borderColor: cfg.cornerColor }} />
                </>
            )}
        </div>
    );
}

function FlowLineView({ config, runtime, width, height, id, marker }) {
    const cfg = normalizeFlowLineConfig(config);
    const state = marker ? traceLine(marker) : runtime || resolveFlowLineRuntimeState(cfg, []);
    if (marker) {
        cfg.inactiveColor = state.color;
        if (marker.highlight) cfg.strokeWidth += 2;
    }
    const points = buildFlowLinePoints(cfg, width, height);
    const pointsAttr = points.map((p) => `${p[0]},${p[1]}`).join(' ');
    const markerEndId = `iw-arrow-end-${id}`;
    const markerStartId = `iw-arrow-start-${id}`;
    const showEndArrow = cfg.arrowMode === 'end' || cfg.arrowMode === 'both';
    const showStartArrow = cfg.arrowMode === 'start' || cfg.arrowMode === 'both';
    const duration = `${(2.4 / cfg.flowSpeed).toFixed(2)}s`;

    return (
        <div className={`iw-root${state.blink ? ' iw-blink' : ''}`} style={{ width, height, opacity: marker && marker.dim ? .28 : 1 }}
            data-power-path={marker && marker.branch} data-path-state={marker && marker.label}>
            <svg className="iw-flow-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
                <defs>
                    <marker id={markerEndId} markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
                        <polygon points="0 0, 8 3.5, 0 7" fill={state.color} />
                    </marker>
                    <marker id={markerStartId} markerWidth="10" markerHeight="10" refX="1" refY="3.5" orient="auto">
                        <polygon points="8 0, 0 3.5, 8 7" fill={state.color} />
                    </marker>
                </defs>
                <polyline
                    points={pointsAttr}
                    fill="none"
                    stroke={state.active ? state.color : cfg.inactiveColor}
                    strokeDasharray={marker && marker.label === 'unknown' ? '5 5' : undefined}
                    strokeOpacity={state.active ? 0.35 : 0.72}
                    strokeWidth={cfg.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    markerEnd={showEndArrow ? `url(#${markerEndId})` : undefined}
                    markerStart={showStartArrow ? `url(#${markerStartId})` : undefined}
                />
                {state.active && (
                    <polyline
                        points={pointsAttr}
                        fill="none"
                        stroke={state.color}
                        strokeWidth={cfg.strokeWidth}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={cfg.animated ? `${cfg.dashLength} ${cfg.dashGap}` : undefined}
                        className={cfg.animated ? `iw-flow-active-dash${state.reverse ? ' is-reverse' : ''}` : undefined}
                        style={cfg.animated ? { animationDuration: duration, filter: `drop-shadow(0 0 4px ${state.color})` } : undefined}
                    />
                )}
            </svg>
        </div>
    );
}

function DataMatrixView({ config, width, height }) {
    const cfg = normalizeDataMatrixConfig(config);
    return (
        <div
            className="iw-root iw-matrix"
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                border: `1px solid ${cfg.borderColor}`,
                color: cfg.textColor,
                fontSize: `${cfg.fontSize}px`,
            }}
        >
            {cfg.title && (
                <div className="iw-matrix-title" style={{ backgroundColor: cfg.headerBg, color: cfg.headerColor }}>
                    {cfg.title}
                </div>
            )}
            <div className={`iw-matrix-table-wrap${cfg.scrollable ? ' is-scrollable' : ''}`}>
                <table className={`iw-matrix-table${cfg.compact ? ' is-compact' : ''}`}>
                    <thead>
                        <tr style={{ backgroundColor: cfg.headerBg, color: cfg.headerColor }}>
                            <th style={{ borderBottom: `1px solid ${cfg.borderColor}` }}>{cfg.labelHeader}</th>
                            {cfg.columns.map((col) => (
                                <th key={col.id} style={{ borderBottom: `1px solid ${cfg.borderColor}` }}>
                                    {col.label}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {cfg.rows.map((row, rowIdx) => (
                            <tr
                                key={row.id}
                                style={{
                                    backgroundColor: cfg.striped && rowIdx % 2 === 1 ? cfg.stripeColor : 'transparent',
                                }}
                            >
                                <td style={{ color: cfg.labelColor, borderBottom: `1px solid ${cfg.borderColor}` }}>
                                    {row.label}
                                </td>
                                {row.cells.map((cell) => {
                                    const text = cell.displayValue !== undefined
                                        ? cell.displayValue
                                        : formatDataTextValue(cell.value, {
                                            suffix: cell.unit,
                                            decimals: cell.decimals,
                                            emptyText: '--',
                                            thresholds: cell.thresholds,
                                        }).text;
                                    const color = cell.color || cfg.textColor;
                                    return (
                                        <td key={cell.id} style={{ color, borderBottom: `1px solid ${cfg.borderColor}`, fontWeight: 600 }}>
                                            {text}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function SignalGridView({ config, width, height, interactive = false }) {
    const cfg = normalizeSignalGridConfig(config);
    const [onlyTriggered, setOnlyTriggered] = useState(false);
    const triggeredCount = cfg.items.filter((it) => Boolean(it.activeAlarm)).length;
    let displayItems = onlyTriggered ? cfg.items.filter((it) => Boolean(it.activeAlarm)) : [...cfg.items];
    if (cfg.sortTriggeredFirst) {
        displayItems.sort((a, b) => Number(Boolean(b.activeAlarm)) - Number(Boolean(a.activeAlarm)));
    }
    const gridNode = (
        <div
            className="iw-signal-grid"
            style={{
                flex: 1,
                minHeight: 0,
                gridTemplateColumns: `repeat(${cfg.columns}, minmax(0, 1fr))`,
                gap: `${cfg.gap}px`,
                fontSize: `${cfg.fontSize}px`,
            }}
        >
            {displayItems.map((item) => {
                const isAlarm = Boolean(item.activeAlarm);
                const dotColor = isAlarm ? cfg.alarmColor : cfg.normalColor;
                const subText = item.subDisplayValue !== undefined ? item.subDisplayValue : (item.subValue ? `${item.subValue}${item.subUnit ? ` ${item.subUnit}` : ''}` : '');
                const rawCurr = item.currentValue === undefined || item.currentValue === null ? '' : String(item.currentValue).trim();
                const hasTextState = rawCurr !== '' && !/^[+-]?\d+(?:\.\d+)?$/.test(rawCurr);
                const stateText = isAlarm
                    ? item.alarmText
                    : (cfg.semanticMode !== 'running' && hasTextState ? rawCurr : item.normalText);
                return (
                    <div
                        key={item.id}
                        className={`iw-signal-cell${isAlarm && cfg.blinkOnAlarm ? ' iw-blink' : ''}`}
                        style={{
                            backgroundColor: isAlarm ? cfg.alarmBg : cfg.normalBg,
                            borderColor: isAlarm ? cfg.alarmBorder : cfg.normalBorder,
                            color: isAlarm ? '#FFFFFF' : cfg.textColor,
                        }}
                    >
                        <div className="iw-signal-left">
                            <span
                                className="iw-status-dot"
                                style={{
                                    backgroundColor: dotColor,
                                    boxShadow: `0 0 8px ${dotColor}`,
                                }}
                            />
                            <span className="iw-signal-label" title={item.label}>{item.label}</span>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                            {subText && <span className="iw-signal-subval">{subText}</span>}
                            {cfg.showStateText && (
                                <span className="iw-signal-state" style={{ color: dotColor }}>
                                    {stateText}
                                </span>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );

    if (!cfg.showSummary) {
        return <div className="iw-root" style={{ width, height, display: 'flex' }}>{gridNode}</div>;
    }

    return (
        <div className="iw-root iw-signal-wrap" style={{ width, height }}>
            <div className="iw-signal-summary">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ color: cfg.normalColor, fontWeight: 600 }}>
                        {t('industrialWidgets.normalCount').replace('{count}', String(cfg.items.length - triggeredCount))}
                    </span>
                    <span style={{ color: triggeredCount > 0 ? cfg.alarmColor : '#8EAAD8', fontWeight: 600 }}>
                        {(cfg.semanticMode === 'running' ? t('industrialWidgets.runningCount') : t('industrialWidgets.alarmCount')).replace('{count}', String(triggeredCount))}
                    </span>
                </div>
                {interactive && (
                    <button
                        type="button"
                        className={`iw-cell-btn${onlyTriggered ? ' is-active' : ''}`}
                        onClick={(e) => { e.stopPropagation(); setOnlyTriggered((v) => !v); }}
                    >
                        {t('industrialWidgets.onlyAbnormal')}
                    </button>
                )}
            </div>
            {gridNode}
        </div>
    );
}

function KpiCardView({ config, width, height }) {
    const cfg = normalizeKpiCardConfig(config);
    const palette = KPI_THEMES[cfg.theme] || KPI_THEMES.cyan;
    const primaryFmt = cfg.displayValue !== undefined
        ? { text: cfg.displayValue, color: cfg.valueColor }
        : formatDataTextValue(cfg.value, {
            suffix: cfg.unit,
            decimals: cfg.decimals,
            emptyText: cfg.emptyText,
            thresholds: cfg.thresholds,
        });
    const secondaryText = cfg.secondaryDisplayValue !== undefined
        ? cfg.secondaryDisplayValue
        : (cfg.secondaryValue ? `${cfg.secondaryValue}${cfg.secondaryUnit ? ` ${cfg.secondaryUnit}` : ''}` : '');

    return (
        <div
            className="iw-root iw-kpi-card"
            style={{
                width,
                height,
                background: `linear-gradient(180deg, ${palette.bgStart} 0%, ${palette.bgEnd} 100%)`,
                borderColor: palette.border,
            }}
        >
            {cfg.showTopBar && (
                <div
                    className="iw-kpi-topbar"
                    style={{ background: `linear-gradient(90deg, ${palette.accent}, transparent)` }}
                />
            )}
            <div className="iw-kpi-head">
                <span className="iw-kpi-title">{cfg.title}</span>
                <span
                    className="iw-kpi-icon"
                    style={{
                        backgroundColor: 'rgba(255,255,255,0.06)',
                        border: `1px solid ${palette.border}`,
                    }}
                >
                    {renderKpiSvgIcon(cfg.icon, palette.accent)}
                </span>
            </div>
            <div className="iw-kpi-value" style={{ color: primaryFmt.color || cfg.valueColor || palette.value }}>
                {primaryFmt.text}
            </div>
            {(cfg.secondaryLabel || secondaryText) && (
                <div className="iw-kpi-secondary">
                    <span>{cfg.secondaryLabel}</span>
                    <strong style={{ color: palette.accent }}>{secondaryText}</strong>
                </div>
            )}
        </div>
    );
}

function DepthProgressTrack({ cfg, metrics, activeSegments }) {
    const segmented = cfg.variant === 'segmented';
    const size = cfg.orientation === 'vertical' ? 'height' : 'width';
    return (
        <div
            className={`iw-depth-track${segmented ? ' is-segmented' : ''}`}
            style={{ backgroundColor: segmented ? 'transparent' : cfg.trackColor, color: metrics.barColor,
                '--iw-track': cfg.trackColor, '--iw-segments': cfg.segments }}
        >
            {segmented ? Array.from({ length: cfg.segments }, (_, index) => (
                <span key={index} className={index < activeSegments ? 'is-lit' : undefined} />
            )) : metrics.ratio > 0 && (
                <span className="is-lit" style={{ [size]: `${metrics.ratio * 100}%` }} />
            )}
        </div>
    );
}

function ProgressBarView({ config, width, height }) {
    const cfg = normalizeProgressBarConfig(config);
    const metrics = resolveProgressBarMetrics(cfg);
    const activeSegments = Math.round(metrics.ratio * cfg.segments);
    const depthTrack = cfg.depthStyle === '3d' && (
        <DepthProgressTrack cfg={cfg} metrics={metrics} activeSegments={activeSegments} />
    );
    const compact = depthTrack && cfg.orientation === 'vertical' && height < cfg.fontSize * 6;
    const rootProps = {
        className: `iw-root iw-progress is-${cfg.orientation}${depthTrack ? ' is-depth' : ''}${compact ? ' is-compact' : ''}`,
        style: { width, height, fontSize: `${cfg.fontSize}px` }
    };

    if (cfg.orientation === 'vertical') {
        return (
            <div {...rootProps}>
                {cfg.showValue && <span style={{ color: cfg.valueColor, fontWeight: 700 }}>{metrics.displayText}</span>}
                {depthTrack || <div className="iw-progress-vtrack" style={{ backgroundColor: cfg.trackColor }}>
                    <div
                        className="iw-progress-fill"
                        style={{
                            width: '100%',
                            height: `${metrics.percent}%`,
                            backgroundColor: metrics.barColor,
                            boxShadow: `0 0 10px ${metrics.barColor}`,
                        }}
                    />
                </div>}
                <span style={{ color: cfg.labelColor }}>{cfg.label}</span>
            </div>
        );
    }

    return (
        <div {...rootProps}>
            <div className="iw-progress-header">
                <span style={{ color: cfg.labelColor }}>{cfg.label}</span>
                {cfg.showValue && <strong style={{ color: metrics.barColor }}>{metrics.displayText}</strong>}
            </div>
            {depthTrack || (cfg.variant === 'segmented' ? (
                <div className="iw-progress-segments">
                    {Array.from({ length: cfg.segments }).map((_, idx) => (
                        <span
                            key={idx}
                            className="iw-progress-segment"
                            style={{
                                backgroundColor: idx < activeSegments ? metrics.barColor : cfg.trackColor,
                            }}
                        />
                    ))}
                </div>
            ) : (
                <div className="iw-progress-track" style={{ backgroundColor: cfg.trackColor }}>
                    <div
                        className="iw-progress-fill"
                        style={{
                            width: `${metrics.percent}%`,
                            background: `linear-gradient(90deg, ${metrics.barColor}99, ${metrics.barColor})`,
                            boxShadow: `0 0 8px ${metrics.barColor}`,
                        }}
                    />
                </div>
            ))}
        </div>
    );
}

function HeaderBarView({ config, width, height, id }) {
    const cfg = normalizeHeaderBarConfig(config);
    const gradId = `iw-hdr-grad-${id}`;
    const lineId = `iw-hdr-line-${id}`;
    const w = Math.max(200, Number(width) || 1920);
    const h = Math.max(40, Number(height) || 84);
    const crownL = Math.round(w * 0.28);
    const crownR = Math.round(w * 0.72);

    return (
        <div className="iw-root iw-header-bar" style={{ width: w, height: h }}>
            <svg className="iw-header-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
                <defs>
                    <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor={cfg.bgColor} stopOpacity="0.95" />
                        <stop offset="50%" stopColor={cfg.accentColor} stopOpacity="0.28" />
                        <stop offset="100%" stopColor={cfg.bgColor} stopOpacity="0.95" />
                    </linearGradient>
                    <linearGradient id={lineId} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor={cfg.accentColor} stopOpacity="0.1" />
                        <stop offset="50%" stopColor={cfg.accentColor} stopOpacity="1" />
                        <stop offset="100%" stopColor={cfg.accentColor} stopOpacity="0.1" />
                    </linearGradient>
                </defs>
                {cfg.skin === 'commandBridge' ? (
                    <>
                        <defs>
                            <linearGradient id={`${gradId}-wing`} x1="0" y1="0" x2="1" y2="0">
                                <stop offset="0%" stopColor="#08143B" stopOpacity="0.96" />
                                <stop offset="28%" stopColor="#0E2460" stopOpacity="0.96" />
                                <stop offset="50%" stopColor="#163982" stopOpacity="0.98" />
                                <stop offset="72%" stopColor="#0E2460" stopOpacity="0.96" />
                                <stop offset="100%" stopColor="#08143B" stopOpacity="0.96" />
                            </linearGradient>
                            <linearGradient id={`${gradId}-crown`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#1A4596" />
                                <stop offset="55%" stopColor="#102C6D" />
                                <stop offset="100%" stopColor="#0B1F52" />
                            </linearGradient>
                            <linearGradient id={`${gradId}-bar`} x1="0" y1="0" x2="1" y2="0">
                                <stop offset="0%" stopColor={cfg.accentColor} stopOpacity="0" />
                                <stop offset="20%" stopColor={cfg.accentColor} stopOpacity="0.95" />
                                <stop offset="50%" stopColor="#C8F8FF" stopOpacity="1" />
                                <stop offset="80%" stopColor={cfg.accentColor} stopOpacity="0.95" />
                                <stop offset="100%" stopColor={cfg.accentColor} stopOpacity="0" />
                            </linearGradient>
                        </defs>
                        <g transform={`scale(${w / 1920} ${h / 88})`}>
                            <path d="M 0 0 H 1920 V 58 L 1900 66 H 1384 L 1352 84 H 568 L 536 66 H 20 L 0 58 Z" fill={`url(#${gradId}-wing)`} />
                            <path d="M 556 0 H 1364 L 1390 22 L 1352 80 H 568 L 530 22 Z" fill={`url(#${gradId}-crown)`} opacity="0.92" />
                            <path d="M 564 2 H 1356" stroke={cfg.accentColor} strokeWidth="2" strokeOpacity="0.55" />
                            <path d="M 0 58 L 20 66 H 536 L 568 84 H 1352 L 1384 66 H 1900 L 1920 58" fill="none" stroke={`url(#${lineId})`} strokeWidth="2" />
                            <path d="M 546 61 L 574 77 H 1346 L 1374 61" fill="none" stroke={cfg.accentColor} strokeOpacity="0.45" strokeWidth="1" />
                            <rect x="740" y="81" width="440" height="3" rx="1.5" fill={`url(#${gradId}-bar)`} />
                            <g fill={cfg.accentColor}>
                                <polygon points="512,22 522,22 536,42 522,56 512,56 526,42" opacity="0.95" />
                                <polygon points="494,25 502,25 514,42 502,53 494,53 506,42" opacity="0.55" />
                                <polygon points="478,28 484,28 494,42 484,50 478,50 488,42" opacity="0.28" />
                                <polygon points="1408,22 1398,22 1384,42 1398,56 1408,56 1394,42" opacity="0.95" />
                                <polygon points="1426,25 1418,25 1406,42 1418,53 1426,53 1414,42" opacity="0.55" />
                                <polygon points="1442,28 1436,28 1426,42 1436,50 1442,50 1432,42" opacity="0.28" />
                            </g>
                            <g stroke={cfg.accentColor} strokeOpacity="0.32" strokeWidth="1.5">
                                <line x1="28" y1="62" x2="112" y2="62" />
                                <line x1="120" y1="62" x2="136" y2="62" />
                                <line x1="144" y1="62" x2="152" y2="62" />
                                <line x1="1892" y1="62" x2="1808" y2="62" />
                                <line x1="1800" y1="62" x2="1784" y2="62" />
                                <line x1="1776" y1="62" x2="1768" y2="62" />
                            </g>
                        </g>
                    </>
                ) : (
                    <rect x="0" y="0" width={w} height={h} fill={cfg.bgColor} fillOpacity="0.92" />
                )}
                {cfg.skin === 'command' && (
                    <>
                        <polygon points={`0,0 ${w},0 ${w},${h - 14} ${crownR + 36},${h - 14} ${crownR},${h - 2} ${crownL},${h - 2} ${crownL - 36},${h - 14} 0,${h - 14}`} fill={`url(#${gradId})`} />
                        <polyline points={`0,${h - 14} ${crownL - 36},${h - 14} ${crownL},${h - 2} ${crownR},${h - 2} ${crownR + 36},${h - 14} ${w},${h - 14}`} fill="none" stroke={`url(#${lineId})`} strokeWidth="2" />
                    </>
                )}
                {cfg.skin === 'cyber' && (
                    <>
                        <polygon points={`${crownL},0 ${crownR},0 ${crownR - 24},${h - 4} ${crownL + 24},${h - 4}`} fill={`url(#${gradId})`} stroke={cfg.accentColor} strokeOpacity="0.45" strokeWidth="1.5" />
                        <line x1="0" y1={h - 2} x2={w} y2={h - 2} stroke={`url(#${lineId})`} strokeWidth="2" />
                    </>
                )}
                {cfg.skin === 'minimal' && (
                    <line x1="0" y1={h - 2} x2={w} y2={h - 2} stroke={`url(#${lineId})`} strokeWidth="2" />
                )}
            </svg>
            {(cfg.emblem !== 'none' || cfg.siteName || cfg.deviceModel) && (
                <div className="iw-header-left-brand">
                    {cfg.emblem !== 'none' && (
                        <span className="iw-header-emblem">
                            {renderDeviceEmblemSvg(cfg.emblem, cfg.accentColor, 20)}
                        </span>
                    )}
                    {(cfg.siteName || cfg.deviceModel) && (
                        <div>
                            {cfg.siteName && <div className="iw-header-site-name">{cfg.siteName}</div>}
                            {cfg.deviceModel && <div className="iw-header-model">{cfg.deviceModel}</div>}
                        </div>
                    )}
                </div>
            )}
            <div className="iw-header-content">
                <div
                    className="iw-header-title"
                    style={{
                        color: cfg.textColor,
                        fontSize: `${cfg.fontSize}px`,
                        textShadow: cfg.showAccentGlow ? `0 0 14px ${cfg.accentColor}88` : undefined,
                    }}
                >
                    {cfg.title}
                </div>
                {cfg.subtitle && (
                    <div className="iw-header-subtitle" style={{ color: cfg.subtitleColor }}>
                        {cfg.subtitle}
                    </div>
                )}
            </div>
        </div>
    );
}

function PanelCardView({ config, width, height }) {
    const cfg = normalizePanelCardConfig(config);
    return (
        <div
            className="iw-root iw-panel-card"
            style={{
                width,
                height,
                borderRadius: `${cfg.cornerRadius}px`,
                background: cfg.skin === 'glassFrame'
                    ? `${cfg.bgColor}cc`
                    : `linear-gradient(180deg, ${cfg.bgColor} 0%, ${cfg.bgColorEnd} 100%)`,
                border: `1px solid ${cfg.borderColor}`,
            }}
        >
            {cfg.skin === 'techTopBar' && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '2px', background: `linear-gradient(90deg, ${cfg.accentColor}, transparent 75%)` }} />
            )}
            {cfg.skin === 'cornerBrackets' && (
                <>
                    <span className="iw-rect-corner tl" style={{ borderColor: cfg.accentColor }} />
                    <span className="iw-rect-corner tr" style={{ borderColor: cfg.accentColor }} />
                    <span className="iw-rect-corner bl" style={{ borderColor: cfg.accentColor }} />
                    <span className="iw-rect-corner br" style={{ borderColor: cfg.accentColor }} />
                </>
            )}
            {cfg.title && (
                <div
                    className="iw-panel-header"
                    style={{
                        backgroundColor: cfg.headerBgColor || undefined,
                        ...(cfg.showDivider ? { borderBottom: `1px solid ${cfg.borderColor}` } : {}),
                    }}
                >
                    <div className="iw-panel-title-wrap">
                        <span className="iw-panel-title-bar" style={{ backgroundColor: cfg.accentColor }} />
                        <span className="iw-panel-title" style={{ color: cfg.titleColor, fontSize: `${cfg.titleFontSize}px` }}>
                            {cfg.title}
                        </span>
                        {cfg.subtitle && <span className="iw-panel-subtitle">{cfg.subtitle}</span>}
                    </div>
                    {cfg.badgeText && (
                        <span
                            className="iw-panel-badge"
                            style={{
                                color: cfg.badgeColor,
                                borderColor: `${cfg.badgeColor}66`,
                                backgroundColor: `${cfg.badgeColor}18`,
                            }}
                        >
                            {cfg.badgeText}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}

export default function IndustrialWidgetView({
    className, traceMarker, selectPower,
    shapeProps,
    childAttrs,
    interactive = false,
    onSwitchPage,
    onNavigateBack,
    onOpenPageModal,
    currentPageTitle = '',
    designEditable = false,
    onUpdateConfig = null,
    onSelectShape = null,
}) {
    const mAttrs = (shapeProps && shapeProps.moduleJson && shapeProps.moduleJson.attrs) || {};
    const width = (childAttrs && childAttrs.width) || (shapeProps && shapeProps.width) || 260;
    const height = (childAttrs && childAttrs.height) || (shapeProps && shapeProps.height) || 120;
    const id = (shapeProps && shapeProps.id) || 'iw';

    switch (className) {
        case 'flowLine':
            return <FlowLineView config={mAttrs.flowLine} runtime={mAttrs.flowLineRuntime} width={width} height={height} id={id}
                marker={traceMarker || (mAttrs.powerLink && mAttrs.powerLink.enabled ? { label:'unknown',branch:mAttrs.powerLink.branch } : null)} />;
        case 'dataMatrix':
            return <DataMatrixView config={mAttrs.dataMatrix} width={width} height={height} />;
        case 'signalGrid':
            return <SignalGridView config={mAttrs.signalGrid} width={width} height={height} interactive={interactive} />;
        case 'kpiCard':
            return <KpiCardView config={mAttrs.kpiCard} width={width} height={height} />;
        case 'progressBar':
            return <ProgressBarView config={mAttrs.progressBar} width={width} height={height} />;
        case 'headerBar':
            return <HeaderBarView config={mAttrs.headerBar} width={width} height={height} id={id} />;
        case 'panelCard':
            return <PanelCardView config={mAttrs.panelCard} width={width} height={height} />;
        case 'cellArray':
            return <CellArrayView config={mAttrs.cellArray} readings={mAttrs.comparisonSamples} width={width} height={height} interactive={interactive} />;
        case 'deviceCard':
            return <DeviceCardView config={mAttrs.deviceCard} width={width} height={height} />;
        case 'topoNode': {
            if (!mAttrs.powerNode || !mAttrs.powerNode.enabled) return <TopoNodeView config={mAttrs.topoNode} width={width} height={height} />;
            const node = mAttrs.topoNode || {};
            const label = traceMarker ? traceMarker.label : 'unknown';
            const cfg = {
                ...node, statusText: t('ops.' + label), statusColor:traceColor(label), blink:false,
                activeBorderColor: traceMarker && traceMarker.selected ? '#fff5ae' : traceColor(label),
                metrics: (node.metrics || []).filter(m => m && m.dataKey).map(m => ({ ...m, value:'', displayValue:m.displayValue || '--' }))
            };
            const view = <TopoNodeView config={cfg} width={width} height={height} />;
            return traceMarker && selectPower ? <TraceNode marker={traceMarker} id={id} select={selectPower}>{view}</TraceNode> : view;
        }
        case 'tabPanel':
            return (
                <TabPanelView
                    config={mAttrs.tabPanel}
                    width={width}
                    height={height}
                    renderMatrix={(cfg, w, h) => <DataMatrixView config={cfg} width={w} height={h} />}
                    renderSignal={(cfg, w, h) => <SignalGridView config={cfg} width={w} height={h} interactive={interactive} />}
                />
            );
        case 'navBar':
            return (
                <NavBarView
                    config={mAttrs.navBar}
                    width={width}
                    height={height}
                    interactive={interactive}
                    onSwitchPage={onSwitchPage}
                    onNavigateBack={onNavigateBack}
                    onOpenPageModal={onOpenPageModal}
                    currentPageTitle={currentPageTitle}
                />
            );
        case 'alarmSummaryBar':
            return (
                <AlarmSummaryBarView
                    config={mAttrs.alarmSummaryBar}
                    width={width}
                    height={height}
                    interactive={interactive}
                    onSwitchPage={onSwitchPage}
                    onOpenPageModal={onOpenPageModal}
                />
            );
        case 'pueGaugeCard':
            return <PueGaugeCardView config={mAttrs.pueGaugeCard} width={width} height={height} id={id} />;
        case 'envSensorStrip':
            return <EnvSensorStripView config={mAttrs.envSensorStrip} width={width} height={height} />;
        case 'leakDetectorBar':
            return <LeakDetectorBarView config={mAttrs.leakDetectorBar} width={width} height={height} />;
        case 'trendKpiCard':
            return <TrendKpiCardView config={mAttrs.trendKpiCard} width={width} height={height} id={id} />;
        case 'dualArcGauge':
            return <DualArcGaugeView config={mAttrs.dualArcGauge} width={width} height={height} id={id} />;
        case 'comboBarLine':
            return <ComboBarLineView config={mAttrs.comboBarLine} width={width} height={height} id={id} interactive={interactive} />;
        case 'envRadarCard':
            return <EnvRadarCardView config={mAttrs.envRadarCard} width={width} height={height} />;
        case 'spatialZoneMap':
            return (
                <SpatialZoneMapView
                    config={mAttrs.spatialZoneMap}
                    width={width}
                    height={height}
                    interactive={interactive}
                    designEditable={designEditable}
                    onUpdateConfig={onUpdateConfig}
                    onSelectShape={onSelectShape}
                />
            );
        default:
            return null;
    }
}
