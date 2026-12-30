import React, { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { PropertySection } from './PropertySection';
import { PointBindControl } from './PointBindPicker';
import { BatteryEditor } from './operations/BatteryComparison';
import {
    HEADER_EMBLEMS,
    TOPO_NODE_ICONS,
    normalizeCellArrayConfig,
    normalizeDataMatrixConfig,
    normalizeDeviceCardConfig,
    normalizeSignalGridConfig,
    normalizeTabPanelConfig,
    normalizeTopoNodeConfig,
} from './industrialWidgets';

const updateModuleAttrs = (shape, patch, onChange) => {
    const mj = shape.moduleJson || {};
    onChange({
        ...shape,
        moduleJson: {
            ...mj,
            attrs: {
                ...(mj.attrs || {}),
                ...patch,
            },
        },
    });
};

export function CellArrayEditor({ shape, onChange }) {
    const [pageStart, setPageStart] = useState(0);
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeCellArrayConfig(mAttrs.cellArray);
    const [countDraft, setCountDraft] = useState(String(cfg.items.length));
    const stashedCellsRef = useRef({});
    useEffect(() => {
        setCountDraft(String(cfg.items.length));
    }, [cfg.items.length]);
    const patch = (next) => updateModuleAttrs(shape, { cellArray: { ...cfg, ...next } }, onChange);

    const resizeItems = (nextCount) => {
        const parsed = parseInt(String(nextCount || '').trim(), 10);
        if (!Number.isFinite(parsed)) {
            setCountDraft(String(cfg.items.length));
            return;
        }
        const count = Math.max(1, Math.min(64, parsed));
        if (count < cfg.items.length) {
            for (let i = count; i < cfg.items.length; i += 1) {
                stashedCellsRef.current[i] = cfg.items[i];
            }
        }
        const nextItems = Array.from({ length: count }).map((_, idx) => (
            cfg.items[idx] || stashedCellsRef.current[idx] || {
                id: `cell_${idx + 1}`,
                code: String(idx + 1).padStart(2, '0') + '#',
                label: `Unit ${idx + 1}`,
                primaryLabel: 'V',
                primaryValue: '13.20',
                primaryUnit: 'V',
                primaryDecimals: 2,
                primaryTemplatePoint: '',
                primaryDataKey: null,
                primaryThresholds: [],
                secondaryLabel: 'R',
                secondaryValue: '4.2',
                secondaryUnit: 'm\u03a9',
                secondaryDecimals: 1,
                secondaryTemplatePoint: '',
                secondaryDataKey: null,
                secondaryThresholds: [],
                statusTemplatePoint: '',
                statusDataKey: null,
                statusOperator: 'eq',
                statusTriggerValue: '1',
                activeAlarm: false,
                extraMetrics: [],
            }
        ));
        setCountDraft(String(count));
        patch({ items: nextItems });
        if (pageStart >= count) setPageStart(0);
    };

    const pageStep = 8;
    const totalPages = Math.max(1, Math.ceil(cfg.items.length / pageStep));
    const safeStart = Math.min(pageStart, (totalPages - 1) * pageStep);
    const visibleItems = cfg.items.slice(safeStart, safeStart + pageStep);

    const updateCell = (globalIdx, cellPatch) => {
        patch({ items: cfg.items.map((x, i) => (i === globalIdx ? { ...x, ...cellPatch } : x)) });
    };

    return (
        <PropertySection title={t('industrialWidgets.cellArray')}>
            <BatteryEditor value={cfg.comparison} onChange={comparison => patch({ comparison })} />
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.unitCount')}</label>
                <input
                    type="number"
                    min="1"
                    max="64"
                    value={countDraft}
                    onChange={(e) => setCountDraft(e.target.value)}
                    onBlur={() => resizeItems(countDraft)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            resizeItems(countDraft);
                        }
                    }}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.columnsCount')}</label>
                <input type="number" min="2" max="8" value={cfg.columns} onChange={(e) => patch({ columns: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.pageSize')}</label>
                <input type="number" min="4" max="64" value={cfg.pageSize} onChange={(e) => patch({ pageSize: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.allowDrilldown')}</label>
                <select value={cfg.allowDrilldown ? '2' : '1'} onChange={(e) => patch({ allowDrilldown: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            {totalPages > 1 && (
                <div className="attrBox">
                    <label>{t('pointPicker.cellPage')}</label>
                    <select value={safeStart} onChange={(e) => setPageStart(Number(e.target.value))}>
                        {Array.from({ length: totalPages }).map((_, pIdx) => {
                            const start = pIdx * pageStep;
                            const end = Math.min(cfg.items.length, start + pageStep);
                            return <option key={start} value={start}>{`#${start + 1} - #${end}`}</option>;
                        })}
                    </select>
                </div>
            )}
            <div style={{ marginTop: 6, fontSize: 11, color: '#8CAAD8' }}>
                {t('industrialWidgets.cellArrayHint')}
            </div>
            {visibleItems.map((item, offset) => {
                const idx = safeStart + offset;
                return (
                    <div key={item.id} className="iw-editor-card">
                        <div className="iw-editor-row" style={{ alignItems: 'flex-start' }}>
                            <input
                                type="text"
                                value={item.code}
                                style={{ flex: '0 0 48px' }}
                                onChange={(e) => updateCell(idx, { code: e.target.value })}
                            />
                            <PointBindControl
                                compact
                                templatePoint={item.primaryTemplatePoint}
                                dataKey={item.primaryDataKey}
                                placeholder={t('industrialWidgets.primaryTemplatePoint')}
                                title={`${item.code} · ${t('industrialWidgets.primaryTemplatePoint')}`}
                                onTemplateChange={(val) => updateCell(idx, { primaryTemplatePoint: val })}
                                onPick={({ dataKey, templatePoint }) => updateCell(idx, { primaryTemplatePoint: templatePoint, primaryDataKey: dataKey })}
                                onClear={() => updateCell(idx, { primaryDataKey: null })}
                            />
                        </div>
                        <div className="iw-editor-row" style={{ alignItems: 'flex-start' }}>
                            <PointBindControl
                                compact
                                templatePoint={item.secondaryTemplatePoint}
                                dataKey={item.secondaryDataKey}
                                placeholder={t('industrialWidgets.secondaryTemplatePoint')}
                                title={`${item.code} · ${t('industrialWidgets.secondaryTemplatePoint')}`}
                                onTemplateChange={(val) => updateCell(idx, { secondaryTemplatePoint: val })}
                                onPick={({ dataKey, templatePoint }) => updateCell(idx, { secondaryTemplatePoint: templatePoint, secondaryDataKey: dataKey })}
                                onClear={() => updateCell(idx, { secondaryDataKey: null })}
                            />
                        </div>
                        <div className="iw-editor-row" style={{ alignItems: 'flex-start' }}>
                            <PointBindControl
                                compact
                                templatePoint={item.statusTemplatePoint}
                                dataKey={item.statusDataKey}
                                placeholder={t('industrialWidgets.statusTemplatePoint')}
                                title={`${item.code} · ${t('industrialWidgets.statusTemplatePoint')}`}
                                onTemplateChange={(val) => updateCell(idx, { statusTemplatePoint: val })}
                                onPick={({ dataKey, templatePoint }) => updateCell(idx, { statusTemplatePoint: templatePoint, statusDataKey: dataKey })}
                                onClear={() => updateCell(idx, { statusDataKey: null })}
                            />
                        </div>
                    </div>
                );
            })}
        </PropertySection>
    );
}

export function DeviceCardEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeDeviceCardConfig(mAttrs.deviceCard);
    const patch = (next) => updateModuleAttrs(shape, { deviceCard: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgets.deviceCard')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.emblem')}</label>
                <select value={cfg.deviceType} onChange={(e) => patch({ deviceType: e.target.value })}>
                    {HEADER_EMBLEMS.filter((k) => k !== 'none').map((k) => (
                        <option key={k} value={k}>{t(`industrialWidgets.emblem_${k}`)}</option>
                    ))}
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.subtitle')}</label>
                <input type="text" value={cfg.subtitle} onChange={(e) => patch({ subtitle: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.statusTemplatePoint')}</label>
                <PointBindControl
                    templatePoint={cfg.statusTemplatePoint}
                    dataKey={cfg.statusDataKey}
                    title={`${cfg.title || t('industrialWidgets.deviceCard')} · ${t('industrialWidgets.statusTemplatePoint')}`}
                    onTemplateChange={(val) => patch({ statusTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint }) => patch({ statusTemplatePoint: templatePoint, statusDataKey: dataKey })}
                    onClear={() => patch({ statusDataKey: null })}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.actionLabel')}</label>
                <input type="text" value={cfg.actionLabel} onChange={(e) => patch({ actionLabel: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.accentColor')}</label>
                <input type="color" value={cfg.accentColor} onChange={(e) => patch({ accentColor: e.target.value })} />
            </div>
            <div className="iw-editor-row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('industrialWidgets.cardMetrics')}</span>
                <button
                    type="button"
                    className="iw-editor-mini-btn"
                    onClick={() => patch({
                        metrics: [...cfg.metrics, { id: `dm_${Date.now()}`, label: 'Metric', value: '--', unit: '', decimals: 1, templatePoint: '', dataKey: null, thresholds: [] }],
                    })}
                >
                    + {t('industrialWidgets.addItem')}
                </button>
            </div>
            {cfg.metrics.map((m, idx) => (
                <div key={m.id} className="iw-editor-card">
                    <div className="iw-editor-row">
                        <input type="text" value={m.label} placeholder={t('dataEnhance.label')} onChange={(e) => patch({ metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)) })} />
                        <input type="text" value={m.unit} placeholder="%" style={{ flex: '0 0 46px' }} onChange={(e) => patch({ metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)) })} />
                        <button type="button" className="iw-editor-mini-btn" onClick={() => patch({ metrics: cfg.metrics.filter((_, i) => i !== idx) })}>×</button>
                    </div>
                    <div className="iw-editor-row">
                        <PointBindControl
                            compact
                            templatePoint={m.templatePoint}
                            dataKey={m.dataKey}
                            title={`${cfg.title || t('industrialWidgets.deviceCard')} · ${m.label}`}
                            onTemplateChange={(val) => patch({ metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, templatePoint: val } : x)) })}
                            onPick={({ dataKey, templatePoint }) => patch({
                                metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, templatePoint, dataKey } : x)),
                            })}
                            onClear={() => patch({
                                metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, dataKey: null } : x)),
                            })}
                        />
                    </div>
                </div>
            ))}
        </PropertySection>
    );
}

export function TopoNodeEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeTopoNodeConfig(mAttrs.topoNode);
    const patch = (next) => updateModuleAttrs(shape, { topoNode: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgets.topoNode')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.icon')}</label>
                <select value={cfg.icon} onChange={(e) => patch({ icon: e.target.value })}>
                    {TOPO_NODE_ICONS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.badgeText')}</label>
                <input type="text" value={cfg.statusText} onChange={(e) => patch({ statusText: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.statusTemplatePoint')}</label>
                <PointBindControl
                    templatePoint={cfg.statusTemplatePoint}
                    dataKey={cfg.statusDataKey}
                    title={`${cfg.title || t('industrialWidgets.topoNode')} · ${t('industrialWidgets.statusTemplatePoint')}`}
                    onTemplateChange={(val) => patch({ statusTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint }) => patch({ statusTemplatePoint: templatePoint, statusDataKey: dataKey })}
                    onClear={() => patch({ statusDataKey: null })}
                />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.accentColor')}</label>
                <input type="color" value={cfg.borderColor} onChange={(e) => patch({ borderColor: e.target.value })} />
            </div>
            <div className="iw-editor-row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('industrialWidgets.cardMetrics')}</span>
                <button
                    type="button"
                    className="iw-editor-mini-btn"
                    onClick={() => patch({
                        metrics: [...cfg.metrics, { id: `tn_${Date.now()}`, label: '', value: '--', unit: '', decimals: 1, templatePoint: '', dataKey: null }],
                    })}
                >
                    + {t('industrialWidgets.addItem')}
                </button>
            </div>
            {cfg.metrics.map((m, idx) => (
                <div key={m.id} className="iw-editor-card">
                    <div className="iw-editor-row">
                        <input type="text" value={m.label} placeholder="V" style={{ flex: '0 0 54px' }} onChange={(e) => patch({ metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)) })} />
                        <input type="text" value={m.unit} placeholder="V" style={{ flex: '0 0 46px' }} onChange={(e) => patch({ metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)) })} />
                        <button type="button" className="iw-editor-mini-btn" onClick={() => patch({ metrics: cfg.metrics.filter((_, i) => i !== idx) })}>×</button>
                    </div>
                    <div className="iw-editor-row">
                        <PointBindControl
                            compact
                            templatePoint={m.templatePoint}
                            dataKey={m.dataKey}
                            title={`${cfg.title || t('industrialWidgets.topoNode')} · ${m.label || idx + 1}`}
                            onTemplateChange={(val) => patch({ metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, templatePoint: val } : x)) })}
                            onPick={({ dataKey, templatePoint }) => patch({
                                metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, templatePoint, dataKey } : x)),
                            })}
                            onClear={() => patch({
                                metrics: cfg.metrics.map((x, i) => (i === idx ? { ...x, dataKey: null } : x)),
                            })}
                        />
                    </div>
                </div>
            ))}
        </PropertySection>
    );
}

export function TabPanelEditor({ shape, onChange }) {
    const [editTabIdx, setEditTabIdx] = useState(0);
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeTabPanelConfig(mAttrs.tabPanel);
    const patch = (next) => updateModuleAttrs(shape, { tabPanel: { ...cfg, ...next } }, onChange);

    const safeTabIdx = Math.min(editTabIdx, Math.max(0, cfg.tabs.length - 1));
    const activeTab = cfg.tabs[safeTabIdx] || null;

    const patchTab = (tabIdx, updater) => {
        patch({
            tabs: cfg.tabs.map((tab, idx) => (idx === tabIdx ? updater(tab) : tab)),
        });
    };

    const activeMatrix = activeTab && activeTab.mode === 'matrix'
        ? normalizeDataMatrixConfig(activeTab.matrixConfig)
        : null;
    const activeSignals = activeTab && activeTab.mode === 'signals'
        ? normalizeSignalGridConfig(activeTab.signalConfig)
        : null;

    return (
        <PropertySection title={t('industrialWidgets.tabPanel')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.defaultTab')}</label>
                <select value={cfg.activeTabIndex} onChange={(e) => patch({ activeTabIndex: Number(e.target.value) })}>
                    {cfg.tabs.map((tab, idx) => <option key={tab.id} value={idx}>{tab.label}</option>)}
                </select>
            </div>
            <div className="iw-editor-row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('industrialWidgets.tabList')}</span>
                <button
                    type="button"
                    className="iw-editor-mini-btn"
                    onClick={() => patch({
                        tabs: [...cfg.tabs, {
                            id: `tab_${Date.now()}`,
                            label: `Tab ${cfg.tabs.length + 1}`,
                            mode: 'matrix',
                            matrixConfig: normalizeDataMatrixConfig({ compact: true, scrollable: true }),
                            signalConfig: null,
                        }],
                    })}
                >
                    + {t('industrialWidgets.addTab')}
                </button>
            </div>
            {cfg.tabs.map((tab, idx) => (
                <div key={tab.id} className="iw-editor-row">
                    <input
                        type="text"
                        value={tab.label}
                        onChange={(e) => patch({ tabs: cfg.tabs.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)) })}
                    />
                    <select
                        value={tab.mode}
                        style={{ flex: '0 0 88px' }}
                        onChange={(e) => {
                            const nextMode = e.target.value;
                            patch({
                                tabs: cfg.tabs.map((x, i) => (i === idx ? {
                                    ...x,
                                    mode: nextMode,
                                    matrixConfig: nextMode === 'matrix' ? normalizeDataMatrixConfig(x.matrixConfig) : null,
                                    signalConfig: nextMode === 'signals' ? normalizeSignalGridConfig(x.signalConfig) : null,
                                } : x)),
                            });
                        }}
                    >
                        <option value="matrix">{t('industrialWidgets.tabModeMatrix')}</option>
                        <option value="signals">{t('industrialWidgets.tabModeSignals')}</option>
                    </select>
                    {cfg.tabs.length > 1 && (
                        <button type="button" className="iw-editor-mini-btn" onClick={() => patch({ tabs: cfg.tabs.filter((_, i) => i !== idx) })}>×</button>
                    )}
                </div>
            ))}

            {activeTab && (
                <>
                    <div className="attrBox" style={{ marginTop: 8 }}>
                        <label>{t('pointPicker.tabItems')}</label>
                        <select value={safeTabIdx} onChange={(e) => setEditTabIdx(Number(e.target.value))}>
                            {cfg.tabs.map((tab, idx) => <option key={tab.id} value={idx}>{tab.label}</option>)}
                        </select>
                    </div>

                    {activeMatrix && activeMatrix.rows.map((row, rIdx) => (
                        <div key={row.id} className="iw-editor-card">
                            <div className="iw-editor-row">
                                <input
                                    type="text"
                                    value={row.label}
                                    onChange={(e) => patchTab(safeTabIdx, (tab) => ({
                                        ...tab,
                                        matrixConfig: {
                                            ...activeMatrix,
                                            rows: activeMatrix.rows.map((r, ri) => (ri === rIdx ? { ...r, label: e.target.value } : r)),
                                        },
                                    }))}
                                />
                            </div>
                            {row.cells.map((cell, cIdx) => (
                                <div key={cell.id} className="iw-editor-row" style={{ alignItems: 'flex-start' }}>
                                    <span style={{ fontSize: 11, color: '#8CAAD8', flex: '0 0 42px', paddingTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {activeMatrix.columns[cIdx] ? activeMatrix.columns[cIdx].label : cIdx + 1}
                                    </span>
                                    <PointBindControl
                                        compact
                                        templatePoint={cell.templatePoint}
                                        dataKey={cell.dataKey}
                                        title={`${activeTab.label} / ${row.label} / ${activeMatrix.columns[cIdx] ? activeMatrix.columns[cIdx].label : cIdx + 1}`}
                                        onTemplateChange={(val) => patchTab(safeTabIdx, (tab) => ({
                                            ...tab,
                                            matrixConfig: {
                                                ...activeMatrix,
                                                rows: activeMatrix.rows.map((r, ri) => (ri === rIdx ? {
                                                    ...r,
                                                    cells: r.cells.map((c, ci) => (ci === cIdx ? { ...c, templatePoint: val } : c)),
                                                } : r)),
                                            },
                                        }))}
                                        onPick={({ dataKey, templatePoint }) => patchTab(safeTabIdx, (tab) => ({
                                            ...tab,
                                            matrixConfig: {
                                                ...activeMatrix,
                                                rows: activeMatrix.rows.map((r, ri) => (ri === rIdx ? {
                                                    ...r,
                                                    cells: r.cells.map((c, ci) => (ci === cIdx ? { ...c, templatePoint, dataKey } : c)),
                                                } : r)),
                                            },
                                        }))}
                                        onClear={() => patchTab(safeTabIdx, (tab) => ({
                                            ...tab,
                                            matrixConfig: {
                                                ...activeMatrix,
                                                rows: activeMatrix.rows.map((r, ri) => (ri === rIdx ? {
                                                    ...r,
                                                    cells: r.cells.map((c, ci) => (ci === cIdx ? { ...c, dataKey: null } : c)),
                                                } : r)),
                                            },
                                        }))}
                                    />
                                </div>
                            ))}
                        </div>
                    ))}

                    {activeSignals && activeSignals.items.map((item, sIdx) => (
                        <div key={item.id} className="iw-editor-card">
                            <div className="iw-editor-row">
                                <input
                                    type="text"
                                    value={item.label}
                                    onChange={(e) => patchTab(safeTabIdx, (tab) => ({
                                        ...tab,
                                        signalConfig: {
                                            ...activeSignals,
                                            items: activeSignals.items.map((x, i) => (i === sIdx ? { ...x, label: e.target.value } : x)),
                                        },
                                    }))}
                                />
                            </div>
                            <div className="iw-editor-row">
                                <PointBindControl
                                    compact
                                    templatePoint={item.templatePoint}
                                    dataKey={item.dataKey}
                                    title={`${activeTab.label} / ${item.label}`}
                                    onTemplateChange={(val) => patchTab(safeTabIdx, (tab) => ({
                                        ...tab,
                                        signalConfig: {
                                            ...activeSignals,
                                            items: activeSignals.items.map((x, i) => (i === sIdx ? { ...x, templatePoint: val } : x)),
                                        },
                                    }))}
                                    onPick={({ dataKey, templatePoint }) => patchTab(safeTabIdx, (tab) => ({
                                        ...tab,
                                        signalConfig: {
                                            ...activeSignals,
                                            items: activeSignals.items.map((x, i) => (i === sIdx ? { ...x, templatePoint, dataKey } : x)),
                                        },
                                    }))}
                                    onClear={() => patchTab(safeTabIdx, (tab) => ({
                                        ...tab,
                                        signalConfig: {
                                            ...activeSignals,
                                            items: activeSignals.items.map((x, i) => (i === sIdx ? { ...x, dataKey: null } : x)),
                                        },
                                    }))}
                                />
                            </div>
                        </div>
                    ))}
                </>
            )}
        </PropertySection>
    );
}
