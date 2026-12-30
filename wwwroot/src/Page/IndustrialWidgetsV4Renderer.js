import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n';
import { formatDataTextValue } from './dataEnhancements';
import { BatteryComparison } from './operations/BatteryComparison';
import { o } from './operations/shared';
import {
    normalizeCellArrayConfig,
    normalizeDeviceCardConfig,
    normalizeTabPanelConfig,
    normalizeTopoNodeConfig,
} from './industrialWidgets';

const EMBLEM_PATHS = {
    ups: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z',
    ac: 'M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07',
    pdu: 'M4 5h16v14H4zM8 9h8M8 13h3M13 13h3M8 16h8',
    meter: 'M12 14l4-4M4.93 19.07a10 10 0 1 1 14.14 0',
    battery: 'M16 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zm4 3v4',
    generator: 'M12 3a9 9 0 1 0 9 9h-4l-2-4-3 6-2-4H3',
    overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    server: 'M4 4h16v6H4zm0 10h16v6H4z',
};

const TOPO_ICON_PATHS = {
    mains: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z',
    rectifier: 'M3 12h5l3-6 2 12 3-6h5',
    inverter: 'M4 7h16M4 17h16M8 12l4-4 4 4-4 4z',
    bypass: 'M4 17c4 0 4-10 8-10s4 10 8 10',
    battery: 'M16 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zm4 3v4',
    breaker: 'M3 12h5l7-5M15 12h6',
    load: 'M4 4h16v16H4zM8 8h8v8H8z',
    compressor: 'M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M9 8l7 4-7 4z',
    condenser: 'M4 6h16M4 10h16M4 14h16M4 18h16',
    evaporator: 'M12 2v20M2 12h20M5 5l14 14M19 5L5 14',
    fan: 'M12 12c0-4 3-7 5-5s-1 5-5 5zm0 0c4 0 7 3 5 5s-5-1-5-5zm0 0c0 4-3 7-5 5s1-5 5-5zm0 0c-4 0-7-3-5-5s5 1 5 5z',
    ats: 'M4 6h5l4 6-4 6H4M13 12h7',
    meter: 'M12 14l4-4M4.93 19.07a10 10 0 1 1 14.14 0',
};

export function renderDeviceEmblemSvg(emblem, color = '#47DCFF', size = 20) {
    const path = EMBLEM_PATHS[emblem] || EMBLEM_PATHS.ups;
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={path} />
        </svg>
    );
}

export function CellArrayView({ config, readings, width, height, interactive = false }) {
    const cfg = normalizeCellArrayConfig(config);
    const [original, setOriginal] = useState(false);
    const [compareView, setCompareView] = useState({});
    const locatedCell = React.useRef(null);
    const enhanced = cfg.comparison && cfg.comparison.enabled;
    if (enhanced && interactive) {
        cfg.items = cfg.items.map((item, i) => {
            const statusKnown = !!(readings && readings.alarmKnown && readings.alarmKnown[i]);
            return { ...item, statusKnown, activeAlarm:statusKnown && item.activeAlarm,
                primaryColor:statusKnown ? item.primaryColor : undefined,
                primaryDisplayValue:item.primaryDataKey && readings ? item.primaryDisplayValue || '--' : '--',
                secondaryDisplayValue:item.secondaryDataKey && readings ? item.secondaryDisplayValue || '--' : '--',
                extraMetrics:(item.extraMetrics || []).map(m => ({ ...m, displayValue:m.dataKey && readings ? m.displayValue || '--' : '--' }))
            };
        });
    }
    const [page, setPage] = useState(0);
    const [onlyAbnormal, setOnlyAbnormal] = useState(false);
    const [selectedCellId, setSelectedCellId] = useState(null);
    const selectedCell = useMemo(
        () => (selectedCellId ? (cfg.items.find((it) => it.id === selectedCellId) || null) : null),
        [cfg.items, selectedCellId]
    );

    const alarmCount = useMemo(() => cfg.items.filter((it) => it.activeAlarm).length, [cfg.items]);
    const filteredItems = useMemo(() => (
        onlyAbnormal ? cfg.items.filter((it) => it.activeAlarm) : cfg.items
    ), [cfg.items, onlyAbnormal]);
    const totalPages = Math.max(1, Math.ceil(filteredItems.length / cfg.pageSize));
    const safePage = Math.min(page, totalPages - 1);
    const visibleItems = filteredItems.slice(safePage * cfg.pageSize, (safePage + 1) * cfg.pageSize);
    const located = enhanced && original && !onlyAbnormal ? cfg.items[compareView.index] : null;
    useEffect(() => {
        const card = locatedCell.current;
        if (!card || !card.parentElement) return;
        const grid = card.parentElement;
        grid.scrollTop = Math.max(0, card.offsetTop - (grid.clientHeight - card.offsetHeight) / 2);
    }, [original, compareView.index, safePage, onlyAbnormal]);

    if (enhanced && !original) return <BatteryComparison config={cfg} readings={readings}
        width={width} height={height} interactive={interactive} initialView={compareView} onOriginal={view => {
            setCompareView(view);
            if (Number.isInteger(view.index)) {
                setOnlyAbnormal(false);
                setPage(Math.floor(view.index / cfg.pageSize));
            }
            setOriginal(true);
        }} />;

    return (
        <div
            className={enhanced ? 'iw-root iw-cell-array ops-original' : 'iw-root iw-cell-array'}
            style={{ width, height, backgroundColor: cfg.bgColor }}
        >
            {(cfg.showToolbar || enhanced) && (
                <div className="iw-cell-toolbar">
                    <div className="iw-cell-summary">
                        {cfg.title && <span className="iw-cell-title">{cfg.title}</span>}
                        <span className="iw-cell-chip is-ok">
                            {t('industrialWidgets.normalCount').replace('{count}', String(cfg.items.filter(item => item.statusKnown !== false).length - alarmCount))}
                        </span>
                        {enhanced && interactive && cfg.items.some(item => !item.statusKnown) && <span className="iw-cell-chip is-muted">
                            {o('unknown')} {cfg.items.filter(item => !item.statusKnown).length}
                        </span>}
                        <span className={`iw-cell-chip ${alarmCount > 0 ? 'is-alarm' : 'is-muted'}`}>
                            {t('industrialWidgets.alarmCount').replace('{count}', String(alarmCount))}
                        </span>
                    </div>
                    <div className="iw-cell-controls">
                        {enhanced && <button type="button" className="iw-cell-btn"
                            onClick={() => setOriginal(false)}>{o('compareCells')}</button>}
                        <button
                            type="button"
                            className={`iw-cell-btn${onlyAbnormal ? ' is-active' : ''}`}
                            onClick={(e) => { e.stopPropagation(); setOnlyAbnormal((v) => !v); setPage(0); }}
                        >
                            {t('industrialWidgets.onlyAbnormal')}
                        </button>
                        {totalPages > 1 && (
                            <>
                                <button
                                    type="button"
                                    className="iw-cell-btn"
                                    disabled={safePage === 0}
                                    onClick={(e) => { e.stopPropagation(); setPage((p) => Math.max(0, p - 1)); }}
                                >
                                    ‹
                                </button>
                                <span className="iw-cell-page">{safePage + 1}/{totalPages}</span>
                                <button
                                    type="button"
                                    className="iw-cell-btn"
                                    disabled={safePage >= totalPages - 1}
                                    onClick={(e) => { e.stopPropagation(); setPage((p) => Math.min(totalPages - 1, p + 1)); }}
                                >
                                    ›
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}
            <div
                className="iw-cell-grid"
                style={{ gridTemplateColumns: `repeat(${cfg.columns}, minmax(0, 1fr))` }}
            >
                {visibleItems.map((item) => {
                    const pText = item.primaryDisplayValue !== undefined
                        ? item.primaryDisplayValue
                        : formatDataTextValue(item.primaryValue, { suffix: item.primaryUnit, decimals: item.primaryDecimals, emptyText: '--' }).text;
                    const sText = item.secondaryDisplayValue !== undefined
                        ? item.secondaryDisplayValue
                        : (item.secondaryValue !== '' ? formatDataTextValue(item.secondaryValue, { suffix: item.secondaryUnit, decimals: item.secondaryDecimals, emptyText: '--' }).text : '');
                    const accent = item.statusKnown === false ? '#8495a8' : item.activeAlarm ? cfg.alarmColor : cfg.normalColor;
                    return (
                        <div
                            key={item.id}
                            ref={located === item ? locatedCell : undefined}
                            aria-current={located === item ? 'true' : undefined}
                            className={`iw-cell-card${item.activeAlarm ? ' is-alarm' : ''}${interactive && cfg.allowDrilldown ? ' is-clickable' : ''}`}
                            style={{ borderColor: item.activeAlarm ? cfg.alarmColor : 'rgba(71, 220, 255, 0.24)' }}
                            onClick={(e) => {
                                if (!interactive || !cfg.allowDrilldown) return;
                                e.stopPropagation();
                                setSelectedCellId(item.id);
                            }}
                        >
                            <div className="iw-cell-card-head">
                                <span className="iw-cell-code" style={{ color: cfg.accentColor }}>{item.code}</span>
                                <span className="iw-status-dot" style={{ backgroundColor: accent, boxShadow: `0 0 6px ${accent}` }} />
                            </div>
                            <div className="iw-cell-primary" style={{ color: item.primaryColor || '#EAF4FF' }}>{pText}</div>
                            {sText && <div className="iw-cell-secondary" style={{ color: item.secondaryColor || '#8FBEFF' }}>{sText}</div>}
                        </div>
                    );
                })}
            </div>
            {selectedCell && typeof document !== 'undefined' && createPortal(
                <div
                    className="iw-drill-backdrop"
                    role="dialog"
                    aria-modal="true"
                    onClick={(e) => { if (e.target === e.currentTarget) setSelectedCellId(null); }}
                >
                    <div className="iw-drill-dialog">
                        <div className="iw-drill-header">
                            <span>{selectedCell.code} · {selectedCell.label}</span>
                            <button type="button" className="iw-cell-btn" onClick={() => setSelectedCellId(null)}>×</button>
                        </div>
                        <div className="iw-drill-body">
                            <div className="iw-drill-row">
                                <span>{selectedCell.primaryLabel}</span>
                                <strong>{selectedCell.primaryDisplayValue || `${selectedCell.primaryValue} ${selectedCell.primaryUnit}`}</strong>
                            </div>
                            {(selectedCell.secondaryDisplayValue || selectedCell.secondaryValue !== '') && (
                                <div className="iw-drill-row">
                                    <span>{selectedCell.secondaryLabel}</span>
                                    <strong>{selectedCell.secondaryDisplayValue || `${selectedCell.secondaryValue} ${selectedCell.secondaryUnit}`}</strong>
                                </div>
                            )}
                            <div className="iw-drill-row">
                                <span>{t('industrialWidgets.cellStatus')}</span>
                                <strong style={{ color: selectedCell.statusKnown === false ? '#8495a8' : selectedCell.activeAlarm ? cfg.alarmColor : cfg.normalColor }}>
                                    {selectedCell.statusKnown === false ? o('unknown') : selectedCell.activeAlarm ? t('industrialWidgets.stateAbnormal') : t('industrialWidgets.stateNormal')}
                                </strong>
                            </div>
                            {(selectedCell.extraMetrics || []).map((m) => (
                                <div key={m.id} className="iw-drill-row">
                                    <span>{m.label}</span>
                                    <strong>{m.displayValue || `${m.value}${m.unit ? ` ${m.unit}` : ''}`}</strong>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
}

export function DeviceCardView({ config, width, height }) {
    const cfg = normalizeDeviceCardConfig(config);
    return (
        <div
            className="iw-root iw-device-card"
            style={{
                width,
                height,
                background: `linear-gradient(180deg, ${cfg.bgColor} 0%, ${cfg.bgColorEnd} 100%)`,
                borderColor: cfg.borderColor,
            }}
        >
            <div className="iw-kpi-topbar" style={{ background: `linear-gradient(90deg, ${cfg.accentColor}, transparent 75%)` }} />
            <div className="iw-device-head">
                <div className="iw-device-ident">
                    <span className="iw-device-emblem" style={{ borderColor: `${cfg.accentColor}88` }}>
                        {renderDeviceEmblemSvg(cfg.deviceType, cfg.accentColor, 20)}
                    </span>
                    <div className="iw-device-titles">
                        <div className="iw-device-title">{cfg.title}</div>
                        {cfg.subtitle && <div className="iw-device-subtitle">{cfg.subtitle}</div>}
                    </div>
                </div>
                <span
                    className="iw-panel-badge"
                    style={{
                        color: cfg.statusColor,
                        borderColor: `${cfg.statusColor}66`,
                        backgroundColor: `${cfg.statusColor}1c`,
                    }}
                >
                    {cfg.statusText}
                </span>
            </div>
            <div className="iw-device-metrics" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(4, cfg.metrics.length))}, minmax(0, 1fr))` }}>
                {cfg.metrics.map((m) => {
                    const txt = m.displayValue !== undefined
                        ? m.displayValue
                        : formatDataTextValue(m.value, { suffix: m.unit, decimals: m.decimals, emptyText: '--' }).text;
                    return (
                        <div key={m.id} className="iw-device-metric-box">
                            <span className="iw-device-metric-label">{m.label}</span>
                            <strong className="iw-device-metric-val" style={{ color: m.color || '#EAF4FF' }}>{txt}</strong>
                        </div>
                    );
                })}
            </div>
            {cfg.actionLabel && (
                <div className="iw-device-footer" style={{ color: cfg.accentColor }}>
                    <span>{cfg.actionLabel}</span>
                </div>
            )}
        </div>
    );
}

export function TopoNodeView({ config, width, height }) {
    const cfg = normalizeTopoNodeConfig(config);
    const borderColor = cfg.activeBorderColor || cfg.borderColor;
    const iconPath = TOPO_ICON_PATHS[cfg.icon] || TOPO_ICON_PATHS.inverter;

    return (
        <div
            className={`iw-root iw-topo-node${cfg.blink ? ' iw-blink' : ''}`}
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                borderColor,
                boxShadow: cfg.activeBorderColor ? `0 0 12px ${cfg.activeBorderColor}55` : undefined,
            }}
        >
            <div className="iw-topo-head">
                <span className="iw-topo-icon" style={{ borderColor: `${borderColor}66` }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={cfg.statusColor || borderColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d={iconPath} />
                    </svg>
                </span>
                <span className="iw-topo-title" title={cfg.title}>{cfg.title}</span>
                {cfg.statusText && (
                    <span className="iw-topo-status" style={{ color: cfg.statusColor }}>
                        {cfg.statusText}
                    </span>
                )}
            </div>
            {cfg.metrics.length > 0 && (
                <div className="iw-topo-metrics">
                    {cfg.metrics.map((m) => {
                        const txt = m.displayValue !== undefined
                            ? m.displayValue
                            : (m.value !== '' ? formatDataTextValue(m.value, { suffix: m.unit, decimals: m.decimals, emptyText: '--' }).text : '--');
                        return (
                            <div key={m.id} className="iw-topo-metric-row">
                                {m.label && <span className="iw-topo-metric-label">{m.label}</span>}
                                <strong className="iw-topo-metric-val">{txt}</strong>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export function TabPanelView({ config, width, height, renderMatrix, renderSignal }) {
    const cfg = normalizeTabPanelConfig(config);
    const [activeIdx, setActiveIdx] = useState(cfg.activeTabIndex);
    useEffect(() => {
        setActiveIdx(cfg.activeTabIndex);
    }, [cfg.activeTabIndex]);
    const safeIdx = Math.max(0, Math.min(cfg.tabs.length - 1, activeIdx));
    const currentTab = cfg.tabs[safeIdx] || cfg.tabs[0];
    const bodyHeight = Math.max(40, (Number(height) || 260) - 42);

    return (
        <div
            className="iw-root iw-tab-panel"
            style={{
                width,
                height,
                backgroundColor: cfg.bgColor,
                borderColor: cfg.borderColor,
            }}
        >
            <div className="iw-tab-header" style={{ borderBottomColor: cfg.borderColor }}>
                {cfg.title && <span className="iw-tab-panel-title">{cfg.title}</span>}
                <div className="iw-tab-strip">
                    {cfg.tabs.map((tab, idx) => (
                        <button
                            key={tab.id}
                            type="button"
                            className={`iw-tab-btn${idx === safeIdx ? ' is-active' : ''}`}
                            style={idx === safeIdx ? { borderColor: cfg.accentColor, color: cfg.accentColor } : undefined}
                            onClick={(e) => { e.stopPropagation(); setActiveIdx(idx); }}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>
            <div className="iw-tab-body" style={{ height: bodyHeight }}>
                {currentTab && currentTab.mode === 'signals'
                    ? renderSignal(currentTab.signalConfig, Math.max(80, width - 12), Math.max(40, bodyHeight - 10))
                    : renderMatrix(currentTab && currentTab.matrixConfig, Math.max(80, width - 12), Math.max(40, bodyHeight - 10))}
            </div>
        </div>
    );
}
