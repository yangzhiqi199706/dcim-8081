import React, { useEffect, useMemo, useState } from 'react';
import { t, resolveI18nToken } from '../i18n';
import { formatDataTextValue, parseNumericCandidate } from './dataEnhancements';
import {
    normalizeAlarmSummaryBarConfig,
    normalizeEnvSensorStripConfig,
    normalizeLeakDetectorBarConfig,
    normalizeNavBarConfig,
    normalizePueGaugeCardConfig,
    normalizeTrendKpiCardConfig,
} from './industrialWidgets';

const NAV_ICON_PATHS = {
    overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    ups: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z',
    ac: 'M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07',
    pdu: 'M4 5h16v14H4zM8 9h8M8 13h3M13 13h3M8 16h8',
    battery: 'M16 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zm4 3v4',
    meter: 'M12 14l4-4M4.93 19.07a10 10 0 1 1 14.14 0',
    asset: 'M4 4h16v6H4zm0 10h16v6H4zm4-7h.01M8 17h.01',
    door: 'M5 3h11a1 1 0 0 1 1 1v17H4V4a1 1 0 0 1 1-1zm8 9h.01M2 21h20',
    alarm: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
    env: 'M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0z',
    module3d: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
    back: 'M19 12H5M12 19l-7-7 7-7',
};

const renderNavIcon = (icon, color, size = 18) => {
    const path = NAV_ICON_PATHS[icon] || NAV_ICON_PATHS.overview;
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={path} />
        </svg>
    );
};

const txt = (value) => resolveI18nToken(value == null ? '' : String(value));

export function NavBarView({
    config,
    width,
    height,
    interactive = false,
    onSwitchPage,
    onNavigateBack,
    onOpenPageModal,
    currentPageTitle = '',
}) {
    const cfg = normalizeNavBarConfig(config);
    const [localActiveId, setLocalActiveId] = useState(cfg.activeItemId);

    const resolvedActiveId = useMemo(() => {
        const cur = String(currentPageTitle || '').trim().toLowerCase();
        if (cur) {
            const matched = cfg.items.find((item) => {
                const target = String(item.activeMatch || item.targetPage || '').trim().toLowerCase();
                if (!target) return false;
                return cur === target || cur.includes(target) || target.includes(cur);
            });
            if (matched) return matched.id;
        }
        return localActiveId || cfg.activeItemId || (cfg.items[0] ? cfg.items[0].id : '');
    }, [cfg.items, cfg.activeItemId, currentPageTitle, localActiveId]);

    const handleItemClick = (event, item) => {
        if (!interactive) return;
        event.stopPropagation();
        setLocalActiveId(item.id);
        if (item.action === 'back') {
            if (typeof onNavigateBack === 'function') onNavigateBack();
            return;
        }
        const target = String(item.targetPage || '').trim();
        if (!target) return;
        if (item.mode === 'modal' && typeof onOpenPageModal === 'function') {
            onOpenPageModal({ title: target, pageTitle: target, label: txt(item.label) });
            return;
        }
        if (typeof onSwitchPage === 'function') {
            onSwitchPage({
                title: target,
                pageTitle: target,
                mode: item.mode || 'current',
                openInNewTab: item.mode === 'newTab',
            });
        }
    };

    const isVertical = cfg.orientation === 'vertical';
    const compact = !isVertical && height < 56;

    return (
        <div
            className={`iw-root iw-nav-bar is-${cfg.orientation} is-${cfg.variant}${compact ? ' is-compact' : ''}`}
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                borderColor: cfg.borderColor,
                borderRadius: `${cfg.borderRadius}px`,
            }}
        >
            {cfg.items.map((item) => {
                const isActive = item.id === resolvedActiveId;
                const badgeText = item.badgeDisplay !== undefined ? item.badgeDisplay : item.badgeCount;
                const showBadge = badgeText !== '' && badgeText !== '0';
                const fg = isActive ? cfg.activeTextColor : cfg.textColor;
                return (
                    <button
                        key={item.id}
                        type="button"
                        className={`iw-nav-item${isActive ? ' is-active' : ''}${interactive ? ' is-clickable' : ''}`}
                        style={{
                            color: fg,
                            fontSize: `${cfg.fontSize}px`,
                            backgroundColor: isActive ? cfg.activeBgColor : 'transparent',
                            borderColor: isActive ? `${cfg.accentColor}AA` : 'transparent',
                            boxShadow: isActive ? `0 0 12px ${cfg.accentColor}38 inset` : 'none',
                        }}
                        onClick={(e) => handleItemClick(e, item)}
                    >
                        {cfg.showIcons && (
                            <span className="iw-nav-icon">
                                {renderNavIcon(item.icon, isActive ? cfg.accentColor : fg, cfg.iconSize)}
                            </span>
                        )}
                        <span className="iw-nav-label">{txt(item.label)}</span>
                        {showBadge && (
                            <span className="iw-nav-badge" style={{ backgroundColor: item.badgeColor || '#FF5A79' }}>
                                {badgeText}
                            </span>
                        )}
                        {isActive && cfg.variant === 'tabs' && (
                            <span className="iw-nav-indicator" style={{ backgroundColor: cfg.accentColor }} />
                        )}
                    </button>
                );
            })}
        </div>
    );
}

export function AlarmSummaryBarView({
    config,
    width,
    height,
    interactive = false,
    onSwitchPage,
    onOpenPageModal,
}) {
    const cfg = normalizeAlarmSummaryBarConfig(config);
    const severe = cfg.liveResolved ? cfg.liveSevere : cfg.sampleSevere;
    const major = cfg.liveResolved ? cfg.liveMajor : cfg.sampleMajor;
    const minor = cfg.liveResolved ? cfg.liveMinor : cfg.sampleMinor;
    const total = cfg.liveResolved ? cfg.liveTotal : (severe + major + minor);
    const hasAlarm = total > 0;
    const statusColor = severe > 0 ? cfg.severeColor : (major > 0 ? cfg.majorColor : (minor > 0 ? cfg.minorColor : cfg.normalColor));
    const statusText = hasAlarm
        ? (txt(cfg.alarmText) || t('industrialWidgetsV5.alarmActive'))
        : (txt(cfg.normalText) || t('industrialWidgetsV5.systemNormal'));

    const severeLabel = txt(cfg.severeLabel) || t('industrialWidgetsV5.severe');
    const majorLabel = txt(cfg.majorLabel) || t('industrialWidgetsV5.major');
    const minorLabel = txt(cfg.minorLabel) || t('industrialWidgetsV5.minor');
    const totalLabel = txt(cfg.totalLabel) || t('industrialWidgetsV5.total');

    const handleClick = (e) => {
        if (!interactive) return;
        const target = String(cfg.targetPage || '').trim();
        if (!target) return;
        e.stopPropagation();
        if (cfg.openMode === 'modal' && typeof onOpenPageModal === 'function') {
            onOpenPageModal({ title: target, pageTitle: target });
        } else if (typeof onSwitchPage === 'function') {
            onSwitchPage({ title: target, pageTitle: target, mode: 'current' });
        }
    };

    const canClick = interactive && Boolean(String(cfg.targetPage || '').trim());
    const levels = [
        { key: 'severe', label: severeLabel, count: severe, color: cfg.severeColor },
        { key: 'major', label: majorLabel, count: major, color: cfg.majorColor },
        { key: 'minor', label: minorLabel, count: minor, color: cfg.minorColor },
    ].filter((lv) => cfg.showZeroLevels || lv.count > 0);

    return (
        <div
            className={`iw-root iw-alarm-summary${cfg.compact ? ' is-compact' : ''}${canClick ? ' is-clickable' : ''}`}
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                borderColor: hasAlarm ? `${statusColor}77` : cfg.borderColor,
                borderRadius: `${cfg.borderRadius}px`,
            }}
            onClick={handleClick}
        >
            {cfg.title && <span className="iw-alarm-title">{txt(cfg.title)}</span>}
            {cfg.showStatusPill && (
                <span
                    className={`iw-alarm-status-pill${severe > 0 ? ' is-pulse' : ''}`}
                    style={{
                        color: statusColor,
                        borderColor: `${statusColor}66`,
                        backgroundColor: `${statusColor}1A`,
                    }}
                >
                    <span className="iw-status-dot" style={{ backgroundColor: statusColor, boxShadow: `0 0 8px ${statusColor}` }} />
                    <span>{statusText}</span>
                </span>
            )}
            <div className="iw-alarm-pills">
                {levels.map((lv) => (
                    <span
                        key={lv.key}
                        className={`iw-alarm-chip${lv.count === 0 ? ' is-zero' : ''}`}
                        style={{
                            borderColor: lv.count > 0 ? `${lv.color}66` : 'rgba(143, 190, 255, 0.18)',
                            backgroundColor: lv.count > 0 ? `${lv.color}18` : 'rgba(7, 17, 48, 0.45)',
                        }}
                    >
                        <span className="iw-alarm-chip-dot" style={{ backgroundColor: lv.color }} />
                        <span className="iw-alarm-chip-label">{lv.label}</span>
                        <span className="iw-alarm-chip-val" style={{ color: lv.count > 0 ? lv.color : '#8CAAD8' }}>
                            {lv.count}
                        </span>
                    </span>
                ))}
                {cfg.showTotal && (
                    <span className="iw-alarm-total">
                        <span className="iw-alarm-chip-label">{totalLabel}</span>
                        <span className="iw-alarm-chip-val" style={{ color: hasAlarm ? '#F4FBFF' : cfg.normalColor }}>{total}</span>
                    </span>
                )}
            </div>
        </div>
    );
}

export function PueGaugeCardView({ config, width, height, id = 'pue' }) {
    const cfg = normalizePueGaugeCardConfig(config);
    const hasLivePue = Number.isFinite(cfg.pueValue);
    const pueVal = hasLivePue ? cfg.pueValue : null;
    const pueText = cfg.pueDisplayValue !== undefined
        ? cfg.pueDisplayValue
        : (hasLivePue ? pueVal.toFixed(cfg.decimals) : '--');
    const ratio = hasLivePue
        ? Math.max(0, Math.min(1, (pueVal - cfg.minPue) / Math.max(0.1, cfg.maxPue - cfg.minPue)))
        : 0;

    let pueColor = cfg.accentColor;
    if (cfg.pueActiveAlarm) pueColor = cfg.alarmColor;
    else if (hasLivePue && pueVal <= cfg.goodMax) pueColor = cfg.goodColor;
    else if (hasLivePue && pueVal <= cfg.normalMax) pueColor = cfg.accentColor;
    else if (hasLivePue) pueColor = cfg.warnColor;

    const delta = hasLivePue ? pueVal - cfg.targetPue : null;
    const deltaSign = delta !== null && delta > 0 ? '+' : '';
    const deltaGood = delta !== null && delta <= 0;

    const itNum = Number.isFinite(cfg.itPower) ? cfg.itPower : null;
    const coolNum = Number.isFinite(cfg.coolingPower) ? cfg.coolingPower : null;
    const lossNum = Number.isFinite(cfg.powerLoss) ? cfg.powerLoss : null;
    const hasAnyPower = itNum !== null || coolNum !== null || lossNum !== null;
    const totalKwRaw = (itNum || 0) + (coolNum || 0) + (lossNum || 0);
    const totalKw = Math.max(0.01, totalKwRaw);
    const itPct = hasAnyPower ? Math.round(((itNum || 0) / totalKw) * 100) : 0;
    const coolPct = hasAnyPower ? Math.round(((coolNum || 0) / totalKw) * 100) : 0;
    const lossPct = hasAnyPower ? Math.max(0, 100 - itPct - coolPct) : 0;
    const formatKw = (num) => (num !== null ? `${num.toFixed(1)}${cfg.powerUnit}` : `--`);

    const r = 56;
    const cx = 80;
    const cy = 72;
    const startDeg = 145;
    const sweepDeg = 250;
    const toPt = (deg) => {
        const rad = (deg * Math.PI) / 180;
        return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
    };
    const buildArc = (endDeg) => {
        const [sx, sy] = toPt(startDeg);
        const [ex, ey] = toPt(endDeg);
        const span = endDeg - startDeg;
        const large = span > 180 ? 1 : 0;
        return `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    };
    const trackPath = buildArc(startDeg + sweepDeg);
    const fillPath = buildArc(startDeg + Math.max(2, sweepDeg * ratio));
    const gradId = `iw-pue-grad-${String(id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const compact = height < 210 || width < 280;

    return (
        <div
            className={`iw-root iw-pue-card${compact ? ' is-compact' : ''}`}
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                borderColor: cfg.borderColor,
                borderRadius: `${cfg.borderRadius}px`,
            }}
        >
            <div className="iw-pue-header">
                <div className="iw-pue-title-wrap">
                    <span className="iw-panel-title-bar" style={{ backgroundColor: cfg.accentColor }} />
                    <span className="iw-pue-title">{txt(cfg.title)}</span>
                </div>
                <span
                    className="iw-pue-delta"
                    style={{
                        color: deltaGood ? cfg.goodColor : cfg.warnColor,
                        borderColor: deltaGood ? `${cfg.goodColor}55` : `${cfg.warnColor}55`,
                        backgroundColor: deltaGood ? `${cfg.goodColor}16` : `${cfg.warnColor}16`,
                    }}
                >
                    {delta !== null
                        ? `${t('industrialWidgetsV5.target')} ${cfg.targetPue.toFixed(2)} (${deltaSign}${delta.toFixed(2)})`
                        : `${t('industrialWidgetsV5.target')} ${cfg.targetPue.toFixed(2)} (--)`}
                </span>
            </div>

            <div className="iw-pue-body">
                <div className="iw-pue-gauge-wrap">
                    <svg className="iw-pue-svg" viewBox="0 0 160 124">
                        <defs>
                            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor={cfg.goodColor} />
                                <stop offset="55%" stopColor={cfg.accentColor} />
                                <stop offset="100%" stopColor={pueColor} />
                            </linearGradient>
                        </defs>
                        <path d={trackPath} fill="none" stroke="rgba(110, 155, 224, 0.22)" strokeWidth="11" strokeLinecap="round" />
                        <path d={fillPath} fill="none" stroke={`url(#${gradId})`} strokeWidth="11" strokeLinecap="round" />
                        <text x={cx} y={cy + 4} textAnchor="middle" fill={pueColor} fontSize="28" fontWeight="700" fontFamily="DIN Alternate, Bahnschrift, Segoe UI, sans-serif">
                            {pueText}
                        </text>
                        <text x={cx} y={cy + 24} textAnchor="middle" fill="#8FBEFF" fontSize="11" fontWeight="600">
                            {txt(cfg.subtitle) || t('industrialWidgetsV5.realtimePue')}
                        </text>
                        <text x="18" y="119" fill="#6F94C8" fontSize="10">{cfg.minPue.toFixed(1)}</text>
                        <text x="126" y="119" fill="#6F94C8" fontSize="10">{cfg.maxPue.toFixed(1)}</text>
                    </svg>
                </div>

                <div className="iw-pue-side">
                    <div className="iw-pue-stat-row">
                        <span className="iw-pue-stat-k">{t('industrialWidgetsV5.yesterdayPue')}</span>
                        <span className="iw-pue-stat-v">{Number.isFinite(cfg.yesterdayPue) ? cfg.yesterdayPue.toFixed(cfg.decimals) : '--'}</span>
                    </div>
                    <div className="iw-pue-stat-row">
                        <span className="iw-pue-stat-k">{t('industrialWidgetsV5.totalPower')}</span>
                        <span className="iw-pue-stat-v">{hasAnyPower ? `${totalKwRaw.toFixed(1)} ${cfg.powerUnit}` : '--'}</span>
                    </div>
                    {cfg.showBreakdown && (
                        <div className="iw-pue-breakdown">
                            <div className="iw-pue-bar">
                                <span style={{ width: `${itPct}%`, backgroundColor: '#47DCFF' }} />
                                <span style={{ width: `${coolPct}%`, backgroundColor: '#32F09C' }} />
                                <span style={{ width: `${lossPct}%`, backgroundColor: '#FFB74D' }} />
                            </div>
                            <div className="iw-pue-legend">
                                <span><i style={{ backgroundColor: '#47DCFF' }} />{`${txt(cfg.itLabel) || t('industrialWidgetsV5.defaultItLabel')} ${formatKw(itNum)}`}</span>
                                <span><i style={{ backgroundColor: '#32F09C' }} />{`${txt(cfg.coolingLabel) || t('industrialWidgetsV5.defaultCoolingLabel')} ${formatKw(coolNum)}`}</span>
                                <span><i style={{ backgroundColor: '#FFB74D' }} />{`${txt(cfg.lossLabel) || t('industrialWidgetsV5.defaultLossLabel')} ${formatKw(lossNum)}`}</span>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export function EnvSensorStripView({ config, width, height }) {
    const cfg = normalizeEnvSensorStripConfig(config);
    const deltaT = useMemo(() => {
        const coldVals = cfg.zones.filter((z) => z.aisle !== 'hot').map((z) => parseNumericCandidate(z.tempValue)).filter((v) => v !== null);
        const hotVals = cfg.zones.filter((z) => z.aisle === 'hot').map((z) => parseNumericCandidate(z.tempValue)).filter((v) => v !== null);
        if (!coldVals.length || !hotVals.length) return null;
        const avgCold = coldVals.reduce((a, b) => a + b, 0) / coldVals.length;
        const avgHot = hotVals.reduce((a, b) => a + b, 0) / hotVals.length;
        return (avgHot - avgCold).toFixed(1);
    }, [cfg.zones]);

    const showHead = Boolean(cfg.title) || (cfg.showDeltaT && deltaT !== null);

    return (
        <div
            className="iw-root iw-env-strip"
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                borderColor: cfg.borderColor,
                borderRadius: `${cfg.borderRadius}px`,
            }}
        >
            {showHead && (
                <div className="iw-env-head">
                    <div className="iw-env-title-wrap">
                        <span className="iw-panel-title-bar" style={{ backgroundColor: cfg.coldColor }} />
                        <span className="iw-env-title">{txt(cfg.title) || t('industrialWidgetsV5.envSensorStrip')}</span>
                    </div>
                    {cfg.showDeltaT && deltaT !== null && (
                        <span className="iw-env-delta">
                            {`${t('industrialWidgetsV5.deltaT')} ${deltaT}${cfg.tempUnit}`}
                        </span>
                    )}
                </div>
            )}
            <div
                className="iw-env-grid"
                style={{ gridTemplateColumns: `repeat(${cfg.columns}, minmax(0, 1fr))` }}
            >
                {cfg.zones.map((zone) => {
                    const accent = zone.alarm ? cfg.alarmColor : (zone.aisle === 'hot' ? cfg.hotColor : cfg.coldColor);
                    const tText = zone.tempDisplayValue !== undefined
                        ? zone.tempDisplayValue
                        : formatDataTextValue(zone.tempValue, { suffix: cfg.tempUnit, decimals: cfg.tempDecimals, emptyText: '--' }).text;
                    const hText = zone.humDisplayValue !== undefined
                        ? zone.humDisplayValue
                        : formatDataTextValue(zone.humValue, { suffix: cfg.humUnit, decimals: cfg.humDecimals, emptyText: '--' }).text;
                    return (
                        <div
                            key={zone.id}
                            className={`iw-env-card${zone.alarm ? ' is-alarm' : ''}`}
                            style={{ borderColor: `${accent}55` }}
                        >
                            <div className="iw-env-card-top">
                                <span className="iw-env-zone-name">{txt(zone.name)}</span>
                                <span
                                    className="iw-env-aisle-tag"
                                    style={{ color: accent, borderColor: `${accent}55`, backgroundColor: `${accent}18` }}
                                >
                                    {zone.aisle === 'hot' ? t('industrialWidgetsV5.hotAisle') : t('industrialWidgetsV5.coldAisle')}
                                </span>
                            </div>
                            <div className="iw-env-metrics">
                                <span className="iw-env-temp" style={{ color: zone.tempColor || '#F4FBFF' }}>{tText}</span>
                                {cfg.showHumidity && (
                                    <span className="iw-env-hum" style={{ color: zone.humColor || '#9CC3F6' }}>{hText}</span>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export function LeakDetectorBarView({ config, width, height }) {
    const cfg = normalizeLeakDetectorBarConfig(config);
    const hasAuxAlarm = cfg.auxItems.some((it) => it.activeAlarm);
    const isAlarm = cfg.leakDetected;
    const statusColor = isAlarm ? cfg.alarmColor : (hasAuxAlarm ? '#FFB74D' : cfg.normalColor);
    const statusText = isAlarm
        ? `${txt(cfg.alarmText) || t('industrialWidgetsV5.leakDetected')} · ${cfg.leakDistance.toFixed(1)}${cfg.unit}`
        : (txt(cfg.normalText) || t('industrialWidgetsV5.ropeNormal'));
    const markerPct = Math.max(4, Math.min(96, (cfg.leakDistance / Math.max(1, cfg.totalLength)) * 100));

    return (
        <div
            className={`iw-root iw-leak-bar${isAlarm ? ' is-alarm' : ''}`}
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                borderColor: isAlarm ? `${cfg.alarmColor}99` : cfg.borderColor,
                borderRadius: `${cfg.borderRadius}px`,
            }}
        >
            <div className="iw-leak-head">
                <div className="iw-leak-title-wrap">
                    <span className="iw-status-dot" style={{ backgroundColor: statusColor, boxShadow: `0 0 8px ${statusColor}` }} />
                    <span className="iw-leak-title">{txt(cfg.title)}</span>
                </div>
                <span
                    className="iw-leak-status"
                    style={{
                        color: statusColor,
                        borderColor: `${statusColor}66`,
                        backgroundColor: `${statusColor}1A`,
                    }}
                >
                    {statusText}
                </span>
            </div>

            <div className="iw-leak-track-wrap">
                <span className="iw-leak-scale">0{cfg.unit}</span>
                <div className="iw-leak-track">
                    <div
                        className="iw-leak-rope"
                        style={{
                            background: isAlarm
                                ? `linear-gradient(90deg, ${cfg.normalColor}88 0%, ${cfg.alarmColor} ${markerPct}%, rgba(255,90,121,0.28) 100%)`
                                : `linear-gradient(90deg, ${cfg.normalColor}BB, ${cfg.accentColor}BB)`,
                        }}
                    />
                    {isAlarm && (
                        <div className="iw-leak-marker" style={{ left: `${markerPct}%`, backgroundColor: cfg.alarmColor }}>
                            <span className="iw-leak-marker-tag" style={{ backgroundColor: cfg.alarmColor }}>
                                {`${cfg.leakDistance.toFixed(1)}${cfg.unit}`}
                            </span>
                        </div>
                    )}
                </div>
                <span className="iw-leak-scale">{cfg.totalLength}{cfg.unit}</span>
            </div>

            {cfg.showAuxPills && cfg.auxItems.length > 0 && (
                <div className="iw-leak-aux">
                    {cfg.auxItems.map((it) => {
                        const c = it.activeAlarm ? cfg.alarmColor : cfg.normalColor;
                        return (
                            <span
                                key={it.id}
                                className={`iw-leak-aux-pill${it.activeAlarm ? ' is-alarm' : ''}`}
                                style={{ borderColor: `${c}55`, backgroundColor: `${c}14` }}
                            >
                                <span className="iw-status-dot" style={{ backgroundColor: c }} />
                                <span className="iw-leak-aux-label">{txt(it.label)}</span>
                                <span className="iw-leak-aux-val" style={{ color: c }}>
                                    {it.activeAlarm ? txt(it.alarmText) : txt(it.normalText)}
                                </span>
                            </span>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export function TrendKpiCardView({ config, width, height, id = 'trend' }) {
    const cfg = normalizeTrendKpiCardConfig(config);
    const [liveBuffer, setLiveBuffer] = useState(() => (
        cfg.liveBound && cfg.latestNumericValue !== null ? [cfg.latestNumericValue] : []
    ));

    useEffect(() => {
        if (!cfg.liveBound) {
            setLiveBuffer([]);
            return;
        }
        if (cfg.latestNumericValue === null || cfg.latestNumericValue === undefined) return;
        setLiveBuffer((prev) => {
            if (prev.length === 0) return [cfg.latestNumericValue];
            if (prev[prev.length - 1] === cfg.latestNumericValue) return prev;
            return prev.concat(cfg.latestNumericValue).slice(-cfg.maxPoints);
        });
    }, [cfg.liveBound, cfg.latestNumericValue, cfg.maxPoints]);

    const resolvedLiveSeries = Array.isArray(cfg.liveSeries) ? cfg.liveSeries : [];
    let points;
    if (cfg.liveBound) {
        if (resolvedLiveSeries.length >= 2) {
            points = resolvedLiveSeries;
        } else if (liveBuffer.length >= 2) {
            points = liveBuffer;
        } else if (resolvedLiveSeries.length === 1) {
            points = resolvedLiveSeries;
        } else if (liveBuffer.length === 1) {
            points = liveBuffer;
        } else if (cfg.latestNumericValue !== null) {
            points = [cfg.latestNumericValue];
        } else {
            points = [];
        }
    } else {
        points = cfg.series;
    }

    const svgW = 140;
    const svgH = 44;
    const padX = 4;
    const padY = 5;
    const plotW = svgW - padX;
    const hasPoints = points.length > 0;
    const minV = hasPoints ? Math.min(...points) : null;
    const maxV = hasPoints ? Math.max(...points) : null;
    const isFlat = hasPoints && Math.abs(maxV - minV) < 1e-6;
    const span = hasPoints && !isFlat ? (maxV - minV) : 1;

    let coords = [];
    if (points.length === 1) {
        const flatY = svgH * 0.52;
        coords = [[0, flatY], [plotW, flatY]];
    } else if (points.length >= 2) {
        coords = points.map((v, idx) => {
            const x = (idx / (points.length - 1)) * plotW;
            const y = isFlat
                ? svgH * 0.52
                : (svgH - padY - ((v - minV) / span) * (svgH - padY * 2));
            return [x, y];
        });
    }
    const linePath = coords.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const areaPath = coords.length >= 2
        ? `${linePath} L ${plotW} ${svgH} L 0 ${svgH} Z`
        : '';
    const lastPt = coords.length > 0 ? coords[coords.length - 1] : null;
    const gradId = `iw-trend-grad-${String(id).replace(/[^a-zA-Z0-9_-]/g, '')}`;

    const mainText = cfg.displayValue !== undefined
        ? cfg.displayValue
        : formatDataTextValue(cfg.value, { suffix: cfg.unit, decimals: cfg.decimals, emptyText: cfg.emptyText }).text;
    const secText = cfg.secondaryDisplayValue !== undefined
        ? cfg.secondaryDisplayValue
        : (cfg.secondaryValue ? formatDataTextValue(cfg.secondaryValue, { suffix: cfg.secondaryUnit, decimals: cfg.secondaryDecimals, emptyText: '--' }).text : '');

    return (
        <div
            className="iw-root iw-trend-kpi"
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                borderColor: cfg.borderColor,
                borderRadius: `${cfg.borderRadius}px`,
            }}
        >
            <div className="iw-trend-top-accent" style={{ background: `linear-gradient(90deg, ${cfg.accentColor}, transparent)` }} />
            <div className="iw-trend-head">
                <span className="iw-trend-title">{txt(cfg.title)}</span>
                {cfg.deltaText && (
                    <span className="iw-trend-delta" style={{ color: cfg.deltaColor, backgroundColor: `${cfg.deltaColor}1A` }}>
                        {txt(cfg.deltaText)}
                    </span>
                )}
            </div>
            <div className="iw-trend-body">
                <div className="iw-trend-left">
                    <div className="iw-trend-val" style={{ color: cfg.valueColor }}>{mainText}</div>
                    <div className="iw-trend-sub">
                        {secText ? `${txt(cfg.secondaryLabel)} ${secText}` : txt(cfg.subtitle)}
                    </div>
                </div>
                <div className="iw-trend-spark-wrap">
                    <svg className="iw-trend-svg" viewBox={`0 0 ${svgW} ${svgH}`} preserveAspectRatio="none">
                        <defs>
                            <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stopColor={cfg.lineColor} stopOpacity="0.38" />
                                <stop offset="100%" stopColor={cfg.lineColor} stopOpacity="0.02" />
                            </linearGradient>
                        </defs>
                        {!hasPoints && (
                            <line
                                x1="0"
                                y1={(svgH * 0.52).toFixed(1)}
                                x2={plotW}
                                y2={(svgH * 0.52).toFixed(1)}
                                stroke={cfg.lineColor}
                                strokeOpacity="0.32"
                                strokeWidth="1.6"
                                strokeDasharray="4 4"
                            />
                        )}
                        {cfg.showArea && areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
                        {linePath && <path d={linePath} fill="none" stroke={cfg.lineColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
                        {lastPt && <circle cx={lastPt[0]} cy={lastPt[1]} r="3.2" fill={cfg.lineColor} />}
                    </svg>
                    {cfg.showMinMax && (
                        <div className="iw-trend-minmax">
                            <span>{hasPoints ? `L ${minV.toFixed(cfg.decimals)}` : 'L --'}</span>
                            <span>{hasPoints ? `H ${maxV.toFixed(cfg.decimals)}` : 'H --'}</span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
