import React, { useState } from 'react';
import { t } from '../i18n';
import { PropertySection } from './PropertySection';
import DepthStyleSwitch from './DepthStyleSwitch';
import { editSections, parseSections, reverseRoute } from './locatingRope';
import './ropeControls.css';
import { PointBindControl, PointBindPickerModal, formatBoundPointBadge } from './PointBindPicker';
import {
    AGGREGATE_MODES,
    RULE_OPERATORS,
    normalizeDataFormatConfig,
} from './dataEnhancements';
import {
    FLOW_PATH_PRESETS,
    HEADER_EMBLEMS,
    KPI_THEMES,
    normalizeDataMatrixConfig,
    normalizeFlowLineConfig,
    normalizeHeaderBarConfig,
    normalizeKpiCardConfig,
    normalizePanelCardConfig,
    normalizeProgressBarConfig,
    normalizeRectStyle,
    normalizeSignalGridConfig,
} from './industrialWidgets';

const OPERATOR_OPTIONS = RULE_OPERATORS.map((op) => ({
    value: op,
    label: {
        eq: '=',
        ne: '!=',
        gt: '>',
        gte: '>=',
        lt: '<',
        lte: '<=',
        range: 'min..max',
        default: 'default',
    }[op],
}));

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

export function DataTextEnhanceEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const fmt = normalizeDataFormatConfig(mAttrs.dataFormat);
    const templatePoint = mAttrs.bindTemplatePoint || mAttrs.mr33PointName || '';

    const patchFormat = (patch) => {
        updateModuleAttrs(shape, { dataFormat: { ...fmt, ...patch } }, onChange);
    };

    const updateThreshold = (idx, patch) => {
        const next = fmt.thresholds.map((item, i) => (i === idx ? { ...item, ...patch } : item));
        patchFormat({ thresholds: next });
    };

    return (
        <PropertySection title={t('dataEnhance.dataFormatTitle')}>
            <div className="attrBox">
                <label>{t('dataEnhance.templatePoint')}</label>
                <PointBindControl
                    templatePoint={templatePoint}
                    dataKey={Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey[0] : null}
                    title={t('dataEnhance.dataFormatTitle')}
                    onTemplateChange={(val) => updateModuleAttrs(shape, { bindTemplatePoint: val }, onChange)}
                    onPick={({ dataKey, templatePoint: ptName }) => updateModuleAttrs(shape, { bindTemplatePoint: ptName, dataKey: [dataKey] }, onChange)}
                    onClear={() => updateModuleAttrs(shape, { dataKey: [] }, onChange)}
                />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.prefix')}</label>
                <input type="text" value={fmt.prefix} onChange={(e) => patchFormat({ prefix: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.unit')}</label>
                <input type="text" value={fmt.suffix} placeholder="V / A / kW / %" onChange={(e) => patchFormat({ suffix: e.target.value })} />
            </div>
            {fmt.suffix && <>
                <div className="attrBox">
                    <label>{t('dataEnhance.unitFontSize')}</label>
                    <input
                        type="number"
                        min="8"
                        max="72"
                        value={fmt.unitFontSize === null ? '' : fmt.unitFontSize}
                        placeholder={t('dataEnhance.autoDecimals')}
                        onChange={(e) => patchFormat({ unitFontSize: e.target.value === '' ? null : Number(e.target.value) })}
                    />
                </div>
                <div className="attrBox">
                    <label>{t('dataEnhance.unitColor')}</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                        <input
                            type="color"
                            value={fmt.unitColor || '#8FBEFF'}
                            onChange={(e) => patchFormat({ unitColor: e.target.value })}
                        />
                        {fmt.unitColor && (
                            <button type="button" className="iw-editor-mini-btn" onClick={() => patchFormat({ unitColor: '' })}>×</button>
                        )}
                    </div>
                </div>
            </>}
            <div className="attrBox">
                <label>{t('dataEnhance.decimals')}</label>
                <input
                    type="number"
                    min="0"
                    max="6"
                    value={fmt.decimals === null ? '' : fmt.decimals}
                    placeholder={t('dataEnhance.autoDecimals')}
                    onChange={(e) => patchFormat({ decimals: e.target.value === '' ? null : Number(e.target.value) })}
                />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.emptyText')}</label>
                <input type="text" value={fmt.emptyText} onChange={(e) => patchFormat({ emptyText: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.aggregateMode')}</label>
                <select value={fmt.aggregateMode} onChange={(e) => patchFormat({ aggregateMode: e.target.value })}>
                    {AGGREGATE_MODES.map((m) => (
                        <option key={m} value={m}>{t(`dataEnhance.agg_${m}`)}</option>
                    ))}
                </select>
            </div>
            {fmt.aggregateMode === 'countEq' && (
                <div className="attrBox">
                    <label>{t('dataEnhance.countTarget')}</label>
                    <input type="text" value={fmt.countTarget} onChange={(e) => patchFormat({ countTarget: e.target.value })} />
                </div>
            )}
            <div style={{ marginTop: 6 }}>
                <div className="iw-editor-row" style={{ justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('dataEnhance.thresholds')}</span>
                    <button
                        type="button"
                        className="iw-editor-mini-btn"
                        onClick={() => patchFormat({
                            thresholds: [...fmt.thresholds, { id: `th_${Date.now()}`, operator: 'gte', value: '80', maxValue: '', color: '#F7B955' }],
                        })}
                    >
                        + {t('dataEnhance.addRule')}
                    </button>
                </div>
                {fmt.thresholds.map((item, idx) => (
                    <div key={item.id || idx} className="iw-editor-row">
                        <select value={item.operator} onChange={(e) => updateThreshold(idx, { operator: e.target.value })} style={{ flex: '0 0 64px' }}>
                            {OPERATOR_OPTIONS.filter((o) => o.value !== 'default').map((o) => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                        </select>
                        <input type="text" value={item.value} placeholder="80" onChange={(e) => updateThreshold(idx, { value: e.target.value })} />
                        <input type="color" value={item.color || '#F7B955'} style={{ flex: '0 0 34px', padding: 0 }} onChange={(e) => updateThreshold(idx, { color: e.target.value })} />
                        <button
                            type="button"
                            className="iw-editor-mini-btn"
                            onClick={() => patchFormat({ thresholds: fmt.thresholds.filter((_, i) => i !== idx) })}
                        >
                            ×
                        </button>
                    </div>
                ))}
            </div>
        </PropertySection>
    );
}

export function StatusBadgeEnhanceEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const badge = mAttrs.statusBadge && typeof mAttrs.statusBadge === 'object' ? mAttrs.statusBadge : {};
    const rules = Array.isArray(mAttrs.where) ? mAttrs.where : [];
    const templatePoint = mAttrs.bindTemplatePoint || mAttrs.mr33PointName || '';

    const patchBadge = (patch) => {
        updateModuleAttrs(shape, { statusBadge: { ...badge, ...patch } }, onChange);
    };
    const updateRule = (idx, patch) => {
        const next = rules.map((r, i) => (i === idx ? { ...r, ...patch } : r));
        updateModuleAttrs(shape, { where: next }, onChange);
    };

    return (
        <PropertySection title={t('dataEnhance.statusBadgeTitle')}>
            <div className="attrBox">
                <label>{t('dataEnhance.templatePoint')}</label>
                <PointBindControl
                    templatePoint={templatePoint}
                    dataKey={Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey[0] : null}
                    title={t('dataEnhance.statusBadgeTitle')}
                    onTemplateChange={(val) => updateModuleAttrs(shape, { bindTemplatePoint: val }, onChange)}
                    onPick={({ dataKey, templatePoint: ptName }) => updateModuleAttrs(shape, { bindTemplatePoint: ptName, dataKey: [dataKey] }, onChange)}
                    onClear={() => updateModuleAttrs(shape, { dataKey: [] }, onChange)}
                />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.enablePill')}</label>
                <select value={badge.enabled ? '2' : '1'} onChange={(e) => patchBadge({ enabled: e.target.value === '2' })}>
                    <option value="1">{t('auto.k0460')}</option>
                    <option value="2">{t('auto.k0461')}</option>
                </select>
            </div>
            {badge.enabled && (
                <>
                    <div className="attrBox">
                        <label>{t('dataEnhance.showLedDot')}</label>
                        <select value={badge.showDot === false ? '1' : '2'} onChange={(e) => patchBadge({ showDot: e.target.value === '2' })}>
                            <option value="2">{t('auto.k0461')}</option>
                            <option value="1">{t('auto.k0460')}</option>
                        </select>
                    </div>
                    <div className="attrBox">
                        <label>{t('dataEnhance.defaultBg')}</label>
                        <input type="color" value={badge.bgColor || '#0D1E52'} onChange={(e) => patchBadge({ bgColor: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('dataEnhance.cornerRadius')}</label>
                        <input type="number" min="0" max="999" value={badge.cornerRadius === undefined ? 999 : badge.cornerRadius} onChange={(e) => patchBadge({ cornerRadius: Number(e.target.value) })} />
                    </div>
                </>
            )}
            <div style={{ marginTop: 6 }}>
                <div className="iw-editor-row" style={{ justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('dataEnhance.advancedRules')}</span>
                    <button
                        type="button"
                        className="iw-editor-mini-btn"
                        onClick={() => updateModuleAttrs(shape, {
                            where: [...rules, {
                                id: String(Date.now()),
                                operator: 'eq',
                                conditionNum: '',
                                conditionMax: '',
                                conditionText: '',
                                statusSelectColor: '#34E5B8',
                                bgColor: '#0D1E52',
                                borderColor: '#34E5B8',
                                blink: false,
                            }],
                        }, onChange)}
                    >
                        + {t('dataEnhance.addRule')}
                    </button>
                </div>
                {rules.map((r, idx) => (
                    <div key={r.id || idx} className="iw-editor-card">
                        <div className="iw-editor-row">
                            <select value={r.operator || 'eq'} onChange={(e) => updateRule(idx, { operator: e.target.value })} style={{ flex: '0 0 74px' }}>
                                {OPERATOR_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                            {r.operator !== 'default' && (
                                <input type="text" value={r.conditionNum || ''} placeholder={t('dataEnhance.val')} onChange={(e) => updateRule(idx, { conditionNum: e.target.value })} />
                            )}
                            {r.operator === 'range' && (
                                <input type="text" value={r.conditionMax || ''} placeholder="max" onChange={(e) => updateRule(idx, { conditionMax: e.target.value })} />
                            )}
                            <button type="button" className="iw-editor-mini-btn" onClick={() => updateModuleAttrs(shape, { where: rules.filter((_, i) => i !== idx) }, onChange)}>×</button>
                        </div>
                        <div className="iw-editor-row">
                            <input type="text" value={r.conditionText || ''} placeholder={t('dataEnhance.label')} onChange={(e) => updateRule(idx, { conditionText: e.target.value })} />
                            <input type="color" title={t('dataEnhance.textColor')} value={r.statusSelectColor || '#34E5B8'} style={{ flex: '0 0 30px', padding: 0 }} onChange={(e) => updateRule(idx, { statusSelectColor: e.target.value })} />
                            <input type="color" title={t('dataEnhance.bgColor')} value={r.bgColor || '#0D1E52'} style={{ flex: '0 0 30px', padding: 0 }} onChange={(e) => updateRule(idx, { bgColor: e.target.value })} />
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, whiteSpace: 'nowrap', width: 'auto' }}>
                                <input type="checkbox" checked={Boolean(r.blink)} onChange={(e) => updateRule(idx, { blink: e.target.checked })} style={{ width: 'auto' }} />
                                {t('dataEnhance.blink')}
                            </label>
                        </div>
                    </div>
                ))}
            </div>
        </PropertySection>
    );
}

export function ChartEnhanceEditor({ shape, onChange }) {
    const mj = (shape && shape.moduleJson) || {};
    const mAttrs = mj.attrs || {};
    const firstChild = (mj.children && mj.children[0]) || { attrs: {} };
    const cAttrs = firstChild.attrs || {};
    const dataKeys = Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey.filter((dk) => dk && typeof dk === 'object') : [];
    const thresholds = Array.isArray(cAttrs.barThresholds) ? cAttrs.barThresholds.filter((x) => x && typeof x === 'object') : [];

    const patchChartAttrs = (patch) => {
        onChange({
            ...shape,
            moduleJson: {
                ...mj,
                children: [{ ...firstChild, attrs: { ...cAttrs, ...patch } }, ...(mj.children || []).slice(1)],
            },
        });
    };

    const markLines = Array.isArray(cAttrs.markLines) ? cAttrs.markLines.filter((x) => x && typeof x === 'object') : [];
    const updatePointField = (idx, field, val) => {
        const nextKeys = dataKeys.map((item, i) => (i === idx ? { ...item, [field]: val } : item));
        updateModuleAttrs(shape, { dataKey: nextKeys }, onChange);
    };

    const movePoint = (idx, delta) => {
        const nextIdx = idx + delta;
        if (nextIdx < 0 || nextIdx >= dataKeys.length) return;
        const nextKeys = [...dataKeys];
        const [moved] = nextKeys.splice(idx, 1);
        nextKeys.splice(nextIdx, 0, moved);
        updateModuleAttrs(shape, { dataKey: nextKeys }, onChange);
    };

    return (
        <PropertySection title={t('dataEnhance.chartEnhanceTitle')}>
            <div className="attrBox">
                <label>{t('dataEnhance.unit')}</label>
                <input type="text" value={cAttrs.valueUnit || ''} placeholder="% / kW / V" onChange={(e) => patchChartAttrs({ valueUnit: e.target.value })} />
            </div>
            {(cAttrs.cat === 'gauge' || cAttrs.cat === 'waterBall') && <>
                <div className="attrBox">
                    <label>{t('dataEnhance.subtitle')}</label>
                    <input type="text" value={cAttrs.subtitleText || ''} onChange={(e) => patchChartAttrs({ subtitleText: e.target.value })} />
                </div>
                <div className="attrBox">
                    <label>{t('industrialWidgets.secondaryTemplatePoint')}</label>
                    <input
                        type="text"
                        value={cAttrs.secondaryTemplatePoint || ''}
                        placeholder={t('dataEnhance.templatePointPlaceholder')}
                        onChange={(e) => patchChartAttrs({ secondaryTemplatePoint: e.target.value })}
                    />
                </div>
                <div className="attrBox">
                    <label>{t('industrialWidgets.secondaryUnit')}</label>
                    <input
                        type="text"
                        value={cAttrs.secondaryUnit || ''}
                        placeholder="min / kW"
                        onChange={(e) => patchChartAttrs({ secondaryUnit: e.target.value })}
                    />
                </div>
            </>}
            <div className="attrBox">
                <label>{t('dataEnhance.previewSampleUnbound')}</label>
                <select value={cAttrs.previewSampleWhenUnbound === false ? '1' : '2'} onChange={(e) => patchChartAttrs({ previewSampleWhenUnbound: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            {dataKeys.length > 0 && (
                <div style={{ marginTop: 6 }}>
                    <div style={{ fontSize: 12, color: '#9DBCE8', marginBottom: 4 }}>{t('dataEnhance.pointAliases')}</div>
                    {dataKeys.map((dk, idx) => (
                        <div key={`${dk.name || idx}_${idx}`} className="iw-editor-row">
                            <span style={{ fontSize: 11, color: '#9AA8B7', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={dk.name}>
                                {dk.name || `#${idx + 1}`}
                            </span>
                            <input
                                type="text"
                                value={dk.alias || ''}
                                placeholder={t('dataEnhance.aliasPlaceholder')}
                                onChange={(e) => updatePointField(idx, 'alias', e.target.value)}
                            />
                            {cAttrs.cat === 'bar' && (
                                <input
                                    type="text"
                                    value={dk.seriesName || ''}
                                    placeholder={t('dataEnhance.seriesPlaceholder')}
                                    style={{ flex: '0 0 62px' }}
                                    onChange={(e) => updatePointField(idx, 'seriesName', e.target.value)}
                                />
                            )}
                            {dataKeys.length > 1 && <>
                                <button type="button" className="iw-editor-mini-btn" disabled={idx === 0} onClick={() => movePoint(idx, -1)}>↑</button>
                                <button type="button" className="iw-editor-mini-btn" disabled={idx === dataKeys.length - 1} onClick={() => movePoint(idx, 1)}>↓</button>
                            </>}
                        </div>
                    ))}
                </div>
            )}
            {(cAttrs.cat === 'bar' || cAttrs.cat === 'line') && <>
                <div className="attrBox">
                    <label>{t('dataEnhance.valueAxisScale')}</label>
                    <select value={cAttrs.valueAxisScale ? '2' : '1'} onChange={(e) => patchChartAttrs({ valueAxisScale: e.target.value === '2' })}>
                        <option value="1">{t('auto.k0460')}</option>
                        <option value="2">{t('auto.k0461')}</option>
                    </select>
                </div>
                <div className="attrBox">
                    <label>{t('dataEnhance.valueAxisMin')}</label>
                    <input type="text" value={cAttrs.valueAxisMin === undefined ? '' : cAttrs.valueAxisMin} placeholder="auto" onChange={(e) => patchChartAttrs({ valueAxisMin: e.target.value })} />
                </div>
                <div className="attrBox">
                    <label>{t('dataEnhance.valueAxisMax')}</label>
                    <input type="text" value={cAttrs.valueAxisMax === undefined ? '' : cAttrs.valueAxisMax} placeholder="auto" onChange={(e) => patchChartAttrs({ valueAxisMax: e.target.value })} />
                </div>
                <div style={{ marginTop: 6 }}>
                    <div className="iw-editor-row" style={{ justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('dataEnhance.markLines')}</span>
                        <button
                            type="button"
                            className="iw-editor-mini-btn"
                            onClick={() => patchChartAttrs({
                                markLines: [...markLines, { id: `ml_${Date.now()}`, label: 'Limit', value: '80', color: '#FF5C72' }],
                            })}
                        >
                            + {t('dataEnhance.addRule')}
                        </button>
                    </div>
                    {markLines.map((ml, idx) => (
                        <div key={ml.id || idx} className="iw-editor-row">
                            <input type="text" value={ml.label || ''} placeholder={t('dataEnhance.label')} onChange={(e) => patchChartAttrs({ markLines: markLines.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)) })} />
                            <input type="text" value={ml.value || ''} placeholder="80" style={{ flex: '0 0 54px' }} onChange={(e) => patchChartAttrs({ markLines: markLines.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)) })} />
                            <input type="color" value={ml.color || '#FF5C72'} style={{ flex: '0 0 30px', padding: 0 }} onChange={(e) => patchChartAttrs({ markLines: markLines.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)) })} />
                            <button type="button" className="iw-editor-mini-btn" onClick={() => patchChartAttrs({ markLines: markLines.filter((_, i) => i !== idx) })}>×</button>
                        </div>
                    ))}
                </div>
            </>}
            {cAttrs.cat === 'bar' && (
                <div style={{ marginTop: 6 }}>
                    <div className="iw-editor-row" style={{ justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('dataEnhance.barThresholds')}</span>
                        <button
                            type="button"
                            className="iw-editor-mini-btn"
                            onClick={() => patchChartAttrs({
                                barThresholds: [...thresholds, { id: `bt_${Date.now()}`, operator: 'gte', value: '80', color: '#F7B955' }],
                            })}
                        >
                            + {t('dataEnhance.addRule')}
                        </button>
                    </div>
                    {thresholds.map((item, idx) => (
                        <div key={item.id || idx} className="iw-editor-row">
                            <select
                                value={item.operator || 'gte'}
                                style={{ flex: '0 0 64px' }}
                                onChange={(e) => patchChartAttrs({ barThresholds: thresholds.map((r, i) => (i === idx ? { ...r, operator: e.target.value } : r)) })}
                            >
                                {OPERATOR_OPTIONS.filter((o) => o.value !== 'default').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                            <input
                                type="text"
                                value={item.value || ''}
                                onChange={(e) => patchChartAttrs({ barThresholds: thresholds.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)) })}
                            />
                            <input
                                type="color"
                                value={item.color || '#F7B955'}
                                style={{ flex: '0 0 34px', padding: 0 }}
                                onChange={(e) => patchChartAttrs({ barThresholds: thresholds.map((r, i) => (i === idx ? { ...r, color: e.target.value } : r)) })}
                            />
                            <button
                                type="button"
                                className="iw-editor-mini-btn"
                                onClick={() => patchChartAttrs({ barThresholds: thresholds.filter((_, i) => i !== idx) })}
                            >
                                ×
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </PropertySection>
    );
}

export function EnhancedRectEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const style = normalizeRectStyle(mAttrs.rectStyle);
    const patch = (next) => updateModuleAttrs(shape, { rectStyle: { ...style, ...next } }, onChange);

    return (
        <PropertySection title={t('dataEnhance.rectEnhanceTitle')}>
            <div className="attrBox">
                <label>{t('dataEnhance.gradientEnabled')}</label>
                <select value={style.gradientEnabled ? '2' : '1'} onChange={(e) => patch({ gradientEnabled: e.target.value === '2' })}>
                    <option value="1">{t('auto.k0460')}</option>
                    <option value="2">{t('auto.k0461')}</option>
                </select>
            </div>
            {style.gradientEnabled && (
                <>
                    <div className="attrBox">
                        <label>{t('canvasTechBg.gradientMode')}</label>
                        <select value={style.gradientType} onChange={(e) => patch({ gradientType: e.target.value })}>
                            <option value="linear">{t('canvasTechBg.linear')}</option>
                            <option value="radial">{t('canvasTechBg.radial')}</option>
                        </select>
                    </div>
                    <div className="attrBox">
                        <label>{t('dataEnhance.gradientStart')}</label>
                        <input type="color" value={style.gradientStart} onChange={(e) => patch({ gradientStart: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('dataEnhance.gradientEnd')}</label>
                        <input type="color" value={style.gradientEnd} onChange={(e) => patch({ gradientEnd: e.target.value })} />
                    </div>
                    {style.gradientType === 'linear' && (
                        <div className="attrBox">
                            <label>{t('dataEnhance.gradientAngle')}</label>
                            <input type="number" min="0" max="360" value={style.gradientAngle} onChange={(e) => patch({ gradientAngle: Number(e.target.value) })} />
                        </div>
                    )}
                </>
            )}
            <div className="attrBox">
                <label>{t('dataEnhance.accentPosition')}</label>
                <select value={style.accentPosition} onChange={(e) => patch({ accentPosition: e.target.value })}>
                    <option value="none">{t('dataEnhance.none')}</option>
                    <option value="top">{t('dataEnhance.top')}</option>
                    <option value="left">{t('dataEnhance.left')}</option>
                    <option value="bottom">{t('dataEnhance.bottom')}</option>
                </select>
            </div>
            {style.accentPosition !== 'none' && <>
                <div className="attrBox">
                    <label>{t('dataEnhance.accentColor')}</label>
                    <input type="color" value={style.accentColor} onChange={(e) => patch({ accentColor: e.target.value })} />
                </div>
                <div className="attrBox">
                    <label>{t('dataEnhance.accentSize')}</label>
                    <input type="number" min="1" max="16" value={style.accentSize} onChange={(e) => patch({ accentSize: Number(e.target.value) })} />
                </div>
            </>}
            <div className="attrBox">
                <label>{t('dataEnhance.techCorners')}</label>
                <select value={style.techCorners ? '2' : '1'} onChange={(e) => patch({ techCorners: e.target.value === '2' })}>
                    <option value="1">{t('auto.k0460')}</option>
                    <option value="2">{t('auto.k0461')}</option>
                </select>
            </div>
            {style.techCorners && (
                <div className="attrBox">
                    <label>{t('dataEnhance.cornerColor')}</label>
                    <input type="color" value={style.cornerColor} onChange={(e) => patch({ cornerColor: e.target.value })} />
                </div>
            )}
            <div className="attrBox">
                <label>{t('dataEnhance.glowColor')}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                    <input type="color" value={style.glowColor || '#47DCFF'} onChange={(e) => patch({ glowColor: e.target.value })} />
                    {style.glowColor && (
                        <button type="button" className="iw-editor-mini-btn" onClick={() => patch({ glowColor: '' })}>×</button>
                    )}
                </div>
            </div>
        </PropertySection>
    );
}

export function StatusImageTemplateEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const templatePoint = mAttrs.bindTemplatePoint || mAttrs.mr33PointName || '';
    return (
        <PropertySection title={t('dataEnhance.templatePoint')}>
            <div className="attrBox">
                <label>{t('dataEnhance.templatePoint')}</label>
                <PointBindControl
                    templatePoint={templatePoint}
                    dataKey={Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey[0] : null}
                    title={t('dataEnhance.templatePoint')}
                    onTemplateChange={(val) => updateModuleAttrs(shape, { bindTemplatePoint: val }, onChange)}
                    onPick={({ dataKey, templatePoint: ptName }) => updateModuleAttrs(shape, { bindTemplatePoint: ptName, dataKey: [dataKey] }, onChange)}
                    onClear={() => updateModuleAttrs(shape, { dataKey: [] }, onChange)}
                />
            </div>
        </PropertySection>
    );
}

function LocatorEditor({ shape, cfg, patch, onChange, editing }) {
    const [role, setRole] = useState('');
    const bindings = shape.moduleJson.attrs.dataKey || [];
    const layout = parseSections(cfg.sections);
    const sections = cfg.sections.split(/[,\uFF0C]/);
    const setLengths = value => patch(editSections(cfg, value));
    const find = key => bindings.find(b => b && b.ropeRole === key);
    const labels = { status: t('rope.point'), distance: t('rope.distance') };
    const bind = dataKey => {
        const next = bindings.filter(b => b && b.ropeRole !== role);
        if (dataKey) next.push({ ...dataKey, ropeRole: role });
        updateModuleAttrs(shape, { dataKey: next }, onChange);
    };
    return <React.Fragment>
        <div className="attrBox"><label>{t('rope.sections')}</label>
            <input type="text" value={cfg.sections} onChange={e => setLengths(e.target.value)} />
        </div>
        <small>{layout ? layout.ends.length + ' ' + t('rope.count') + ' / ' + Number(layout.total.toFixed(3)) + ' m' : t('rope.invalid')}</small>
        <div className="ropeLengths">
            {sections.length <= 100 && sections.map((value, i) => {
                const title = t('rope.segment').replace('{n}', i + 1);
                return <label key={i}>
                    <span>{title}</span>
                    <input type="text" inputMode="decimal" aria-label={title} value={value}
                        onChange={e => {
                            const next = sections.slice();
                            next[i] = e.target.value;
                            if (!/[,\uFF0C]/.test(next[i])) setLengths(next.join(','));
                        }} />
                    <small>m</small>
                    <small>{layout && Number((layout.ends[i - 1] || 0).toFixed(3)) + '–' + Number(layout.ends[i].toFixed(3))}</small>
                </label>;
            })}
        </div>
        {!editing && sections.length > 1 && <div className="ropeHint">
            <span>{t('rope.dragHint')}</span>
            <button className="iw-editor-mini-btn" type="button" disabled={!layout || !cfg.joints}
                onClick={() => patch({ joints: null })}>{t('rope.reset')}</button>
        </div>}
        <div className="attrBox"><label>{t('rope.calibrated')}</label>
            <input type="checkbox" disabled={!layout} checked={!!cfg.calibrated} onChange={e => patch({ calibrated: e.target.checked })} />
        </div>
        <div className="attrBox"><label>{t('rope.reverse')}</label>
            <input type="checkbox" checked={cfg.reverse} disabled={!layout} onChange={() => patch(reverseRoute(cfg))} />
        </div>
        <div className="attrBox"><label>{t('rope.unit')}</label>
            <select value={cfg.meterScale} onChange={e => patch({ meterScale: Number(e.target.value) })}>
                <option value="1">m</option><option value="0.1">dm</option><option value="0.01">cm</option><option value="0.001">mm</option>
            </select>
        </div>
        <div className="attrBox"><label>{t('rope.alarmMode')}</label>
            <input type="checkbox" checked={cfg.alarmMode} onChange={e => patch({ alarmMode: e.target.checked })} />
        </div>
        {(cfg.alarmMode ? ['distance'] : ['status', 'distance']).map(key => <div key={key} style={{ margin: '8px 0' }}>
            <button type="button" className="iw-editor-mini-btn" onClick={() => setRole(key)}>{labels[key]}</button>
            <div style={{ overflowWrap: 'anywhere' }}>{find(key) ? formatBoundPointBadge(find(key)) : t('rope.choose')}</div>
        </div>)}
        <small>{t(cfg.alarmMode ? 'rope.alarmHelp' : 'rope.locatingHelp')}</small>
        <PointBindPickerModal open={!!role} title={labels[role]} currentDataKey={find(role)}
            onSelect={({ dataKey }) => bind(dataKey)} onClear={find(role) ? () => bind(null) : undefined}
            onClose={() => setRole('')} />
    </React.Fragment>;
}

export function LeakRopeEditor({ shape, onChange, editing, onEdit }) {
    const cfg = shape.moduleJson.attrs.leakRope;
    const patch = next => updateModuleAttrs(shape, { leakRope: { ...cfg, ...next } }, onChange);
    const locating = cfg.sections !== undefined;
    return <PropertySection title={t(locating ? 'rope.locating' : 'rope.title')}>
        {onEdit && <div className="ropeRouteTools">
            <button type="button" className="iw-editor-mini-btn" aria-pressed={editing}
                onClick={() => onEdit(editing ? null : shape.id)}>{t(editing ? 'rope.done' : 'rope.editRoute')}</button>
            <span>{t(editing ? 'rope.editHint' : 'rope.editTip')}</span>
        </div>}
        {locating && <LocatorEditor shape={shape} cfg={cfg} patch={patch} onChange={onChange} editing={editing} />}
        <div className="attrBox"><label>{t('rope.spiral')}</label>
            <input type="checkbox" checked={cfg.spiral} onChange={e => patch({ spiral: e.target.checked })} />
        </div>
        <div className="attrBox"><label>{t('industrialWidgets.strokeWidth')}</label>
            <input type="number" min="2" max="32" value={cfg.thickness}
                onChange={e => patch({ thickness: Math.min(32, Math.max(2, Number(e.target.value))) })} />
        </div>
        {!cfg.alarmMode && ['normal', 'wet', 'broken'].map(key => <div className="attrBox" key={key}>
            <label>{t('rope.' + key)}</label>
            <input type="text" value={cfg[key]} onChange={e => patch({ [key]: e.target.value })} />
        </div>)}
        {!cfg.alarmMode && <small>{t('rope.note')}</small>}
    </PropertySection>;
}

export function FlowLineEditor({ shape, onChange }) {
    const [pickOpen, setPickOpen] = useState(false);
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeFlowLineConfig(mAttrs.flowLine);
    const boundKeys = Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey : [];
    const patch = (next) => updateModuleAttrs(shape, { flowLine: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgets.flowLine')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.pathPreset')}</label>
                <select value={cfg.pathPreset} onChange={(e) => patch({ pathPreset: e.target.value })}>
                    {FLOW_PATH_PRESETS.map((p) => <option key={p} value={p}>{t(`industrialWidgets.path_${p}`)}</option>)}
                </select>
            </div>
            {cfg.pathPreset === 'custom' && (
                <div className="attrBox">
                    <label>{t('industrialWidgets.customPoints')}</label>
                    <input type="text" value={cfg.customPoints} placeholder="10,20;120,20;120,80" onChange={(e) => patch({ customPoints: e.target.value })} />
                </div>
            )}
            <div className="attrBox">
                <label>{t('industrialWidgets.strokeWidth')}</label>
                <input type="number" min="1" max="20" value={cfg.strokeWidth} onChange={(e) => patch({ strokeWidth: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.arrowMode')}</label>
                <select value={cfg.arrowMode} onChange={(e) => patch({ arrowMode: e.target.value })}>
                    <option value="none">{t('dataEnhance.none')}</option>
                    <option value="end">{t('industrialWidgets.arrowEnd')}</option>
                    <option value="start">{t('industrialWidgets.arrowStart')}</option>
                    <option value="both">{t('industrialWidgets.arrowBoth')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.activeColor')}</label>
                <input type="color" value={cfg.activeColor} onChange={(e) => patch({ activeColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.inactiveColor')}</label>
                <input type="color" value={cfg.inactiveColor} onChange={(e) => patch({ inactiveColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.animated')}</label>
                <select value={cfg.animated ? '2' : '1'} onChange={(e) => patch({ animated: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.logicMode')}</label>
                <select value={cfg.logicMode} onChange={(e) => patch({ logicMode: e.target.value })}>
                    <option value="any">{t('industrialWidgets.logicAny')}</option>
                    <option value="all">{t('industrialWidgets.logicAll')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.templatePoint')}</label>
                <div className="iw-point-bind-wrap">
                    <div className="iw-point-bind-input-row">
                        <input
                            type="text"
                            value={cfg.templatePoints.join(',')}
                            placeholder="point1,point2"
                            onChange={(e) => patch({ templatePoints: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                        />
                        <button
                            type="button"
                            className={`iw-editor-mini-btn iw-point-pick-btn${boundKeys.length ? ' is-bound' : ''}`}
                            onClick={() => setPickOpen(true)}
                        >
                            + {t('pointPicker.addPoint')}
                        </button>
                    </div>
                    {boundKeys.map((dk, idx) => (
                        <div key={`${dk.key || idx}_${dk.name || idx}`} className="iw-point-bound-chip">
                            <span>[{idx}] {formatBoundPointBadge(dk)}</span>
                            <button
                                type="button"
                                className="iw-point-clear-btn"
                                onClick={() => updateModuleAttrs(shape, { dataKey: boundKeys.filter((_, i) => i !== idx) }, onChange)}
                            >
                                ×
                            </button>
                        </div>
                    ))}
                </div>
            </div>
            <PointBindPickerModal
                open={pickOpen}
                title={t('industrialWidgets.flowLine')}
                onSelect={({ dataKey, templatePoint: ptName }) => {
                    const nextPts = cfg.templatePoints.includes(ptName) ? cfg.templatePoints : [...cfg.templatePoints, ptName];
                    updateModuleAttrs(shape, {
                        dataKey: [...boundKeys, dataKey],
                        flowLine: { ...cfg, templatePoints: nextPts },
                    }, onChange);
                }}
                onClose={() => setPickOpen(false)}
            />
            <div style={{ marginTop: 6 }}>
                <div className="iw-editor-row" style={{ justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('industrialWidgets.flowRules')}</span>
                    <button
                        type="button"
                        className="iw-editor-mini-btn"
                        onClick={() => patch({
                            rules: [...cfg.rules, { id: `fl_${Date.now()}`, pointIndex: 0, operator: 'eq', value: '1', maxValue: '', color: '#34E5B8', active: true, reverse: false, blink: false }],
                        })}
                    >
                        + {t('dataEnhance.addRule')}
                    </button>
                </div>
                {cfg.rules.map((r, idx) => (
                    <div key={r.id || idx} className="iw-editor-row">
                        <input type="number" min="0" value={r.pointIndex} title="pointIndex" style={{ flex: '0 0 42px' }} onChange={(e) => patch({ rules: cfg.rules.map((x, i) => (i === idx ? { ...x, pointIndex: Number(e.target.value) } : x)) })} />
                        <select value={r.operator} style={{ flex: '0 0 58px' }} onChange={(e) => patch({ rules: cfg.rules.map((x, i) => (i === idx ? { ...x, operator: e.target.value } : x)) })}>
                            {OPERATOR_OPTIONS.filter((o) => o.value !== 'default').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                        <input type="text" value={r.value} onChange={(e) => patch({ rules: cfg.rules.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)) })} />
                        <input type="color" value={r.color} style={{ flex: '0 0 30px', padding: 0 }} onChange={(e) => patch({ rules: cfg.rules.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)) })} />
                        <input type="checkbox" checked={r.active} title={t('industrialWidgets.active')} style={{ flex: '0 0 auto', width: 'auto' }} onChange={(e) => patch({ rules: cfg.rules.map((x, i) => (i === idx ? { ...x, active: e.target.checked } : x)) })} />
                        <button type="button" className="iw-editor-mini-btn" onClick={() => patch({ rules: cfg.rules.filter((_, i) => i !== idx) })}>×</button>
                    </div>
                ))}
            </div>
        </PropertySection>
    );
}

export function DataMatrixEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeDataMatrixConfig(mAttrs.dataMatrix);
    const patch = (next) => updateModuleAttrs(shape, { dataMatrix: { ...cfg, ...next } }, onChange);

    const addColumn = () => {
        const id = `c_${Date.now()}`;
        const columns = [...cfg.columns, { id, label: `C${cfg.columns.length + 1}` }];
        const rows = cfg.rows.map((r) => ({
            ...r,
            cells: [...r.cells, { id: `${r.id}_${id}`, templatePoint: '', dataKey: null, value: '--', unit: '', decimals: 1, color: '', thresholds: [] }],
        }));
        patch({ columns, rows });
    };

    const addRow = () => {
        const id = `r_${Date.now()}`;
        const cells = cfg.columns.map((c) => ({ id: `${id}_${c.id}`, templatePoint: '', dataKey: null, value: '--', unit: '', decimals: 1, color: '', thresholds: [] }));
        patch({ rows: [...cfg.rows, { id, label: `Row ${cfg.rows.length + 1}`, cells }] });
    };

    return (
        <PropertySection title={t('industrialWidgets.dataMatrix')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.labelHeader')}</label>
                <input type="text" value={cfg.labelHeader} onChange={(e) => patch({ labelHeader: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.fontSize')}</label>
                <input type="number" min="10" max="24" value={cfg.fontSize} onChange={(e) => patch({ fontSize: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.scrollable')}</label>
                <select value={cfg.scrollable ? '2' : '1'} onChange={(e) => patch({ scrollable: e.target.value === '2' })}>
                    <option value="1">{t('auto.k0460')}</option>
                    <option value="2">{t('auto.k0461')}</option>
                </select>
            </div>
            <div className="iw-editor-row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('industrialWidgets.columns')}</span>
                <button type="button" className="iw-editor-mini-btn" onClick={addColumn}>+ {t('industrialWidgets.addColumn')}</button>
            </div>
            {cfg.columns.map((col, cIdx) => (
                <div key={col.id} className="iw-editor-row">
                    <input
                        type="text"
                        value={col.label}
                        onChange={(e) => patch({ columns: cfg.columns.map((c, i) => (i === cIdx ? { ...c, label: e.target.value } : c)) })}
                    />
                    {cfg.columns.length > 1 && (
                        <button
                            type="button"
                            className="iw-editor-mini-btn"
                            onClick={() => patch({
                                columns: cfg.columns.filter((_, i) => i !== cIdx),
                                rows: cfg.rows.map((r) => ({ ...r, cells: r.cells.filter((_, i) => i !== cIdx) })),
                            })}
                        >
                            ×
                        </button>
                    )}
                </div>
            ))}
            <div className="iw-editor-row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
                <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('industrialWidgets.rows')}</span>
                <button type="button" className="iw-editor-mini-btn" onClick={addRow}>+ {t('industrialWidgets.addRow')}</button>
            </div>
            {cfg.rows.map((row, rIdx) => (
                <div key={row.id} className="iw-editor-card">
                    <div className="iw-editor-row">
                        <input
                            type="text"
                            value={row.label}
                            onChange={(e) => patch({ rows: cfg.rows.map((r, i) => (i === rIdx ? { ...r, label: e.target.value } : r)) })}
                        />
                        {cfg.rows.length > 1 && (
                            <button type="button" className="iw-editor-mini-btn" onClick={() => patch({ rows: cfg.rows.filter((_, i) => i !== rIdx) })}>×</button>
                        )}
                    </div>
                    {row.cells.map((cell, cIdx) => (
                        <div key={cell.id} className="iw-editor-row" style={{ alignItems: 'flex-start' }}>
                            <span style={{ fontSize: 11, color: '#8CAAD8', flex: '0 0 42px', paddingTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={cfg.columns[cIdx] ? cfg.columns[cIdx].label : ''}>
                                {cfg.columns[cIdx] ? cfg.columns[cIdx].label : cIdx + 1}
                            </span>
                            <PointBindControl
                                compact
                                templatePoint={cell.templatePoint}
                                dataKey={cell.dataKey}
                                title={`${row.label} / ${cfg.columns[cIdx] ? cfg.columns[cIdx].label : cIdx + 1}`}
                                onTemplateChange={(val) => patch({
                                    rows: cfg.rows.map((r, ri) => (ri === rIdx ? {
                                        ...r,
                                        cells: r.cells.map((c, ci) => (ci === cIdx ? { ...c, templatePoint: val } : c)),
                                    } : r)),
                                })}
                                onPick={({ dataKey, templatePoint: ptName }) => patch({
                                    rows: cfg.rows.map((r, ri) => (ri === rIdx ? {
                                        ...r,
                                        cells: r.cells.map((c, ci) => (ci === cIdx ? { ...c, templatePoint: ptName, dataKey } : c)),
                                    } : r)),
                                })}
                                onClear={() => patch({
                                    rows: cfg.rows.map((r, ri) => (ri === rIdx ? {
                                        ...r,
                                        cells: r.cells.map((c, ci) => (ci === cIdx ? { ...c, dataKey: null } : c)),
                                    } : r)),
                                })}
                            />
                            <input
                                type="text"
                                value={cell.unit}
                                placeholder="V"
                                style={{ flex: '0 0 38px' }}
                                onChange={(e) => patch({
                                    rows: cfg.rows.map((r, ri) => (ri === rIdx ? {
                                        ...r,
                                        cells: r.cells.map((c, ci) => (ci === cIdx ? { ...c, unit: e.target.value } : c)),
                                    } : r)),
                                })}
                            />
                        </div>
                    ))}
                </div>
            ))}
        </PropertySection>
    );
}

export function SignalGridEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeSignalGridConfig(mAttrs.signalGrid);
    const patch = (next) => updateModuleAttrs(shape, { signalGrid: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgets.signalGrid')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.semanticMode')}</label>
                <select
                    value={cfg.semanticMode}
                    onChange={(e) => {
                        const mode = e.target.value;
                        patch({
                            semanticMode: mode,
                            normalColor: mode === 'running' ? '#6F8FC4' : '#34E5B8',
                            alarmColor: mode === 'running' ? '#34E5B8' : '#FF5C72',
                            alarmBg: mode === 'running' ? 'rgba(16, 62, 54, 0.55)' : 'rgba(128, 22, 42, 0.45)',
                            alarmBorder: mode === 'running' ? '#34E5B8' : '#FF5C72',
                            blinkOnAlarm: mode !== 'running',
                        });
                    }}
                >
                    <option value="alarm">{t('industrialWidgets.modeAlarm')}</option>
                    <option value="running">{t('industrialWidgets.modeRunning')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.showSummary')}</label>
                <select value={cfg.showSummary ? '2' : '1'} onChange={(e) => patch({ showSummary: e.target.value === '2' })}>
                    <option value="1">{t('auto.k0460')}</option>
                    <option value="2">{t('auto.k0461')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.sortTriggeredFirst')}</label>
                <select value={cfg.sortTriggeredFirst ? '2' : '1'} onChange={(e) => patch({ sortTriggeredFirst: e.target.value === '2' })}>
                    <option value="1">{t('auto.k0460')}</option>
                    <option value="2">{t('auto.k0461')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.columnsCount')}</label>
                <input type="number" min="1" max="8" value={cfg.columns} onChange={(e) => patch({ columns: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.normalColor')}</label>
                <input type="color" value={cfg.normalColor} onChange={(e) => patch({ normalColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.alarmColor')}</label>
                <input type="color" value={cfg.alarmColor} onChange={(e) => patch({ alarmColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.blink')}</label>
                <select value={cfg.blinkOnAlarm ? '2' : '1'} onChange={(e) => patch({ blinkOnAlarm: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            <div className="iw-editor-row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('industrialWidgets.signalItems')}</span>
                <button
                    type="button"
                    className="iw-editor-mini-btn"
                    onClick={() => patch({
                        items: [...cfg.items, { id: `sig_${Date.now()}`, label: `Signal ${cfg.items.length + 1}`, templatePoint: '', dataKey: null, operator: 'eq', triggerValue: '1', normalText: 'OK', alarmText: 'ALARM', activeAlarm: false }],
                    })}
                >
                    + {t('industrialWidgets.addItem')}
                </button>
            </div>
            {cfg.items.map((item, idx) => (
                <div key={item.id} className="iw-editor-card">
                    <div className="iw-editor-row">
                        <input type="text" value={item.label} placeholder={t('dataEnhance.label')} onChange={(e) => patch({ items: cfg.items.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)) })} />
                        {cfg.semanticMode === 'running' && (
                            <input type="text" value={item.triggerValue} placeholder="1" style={{ flex: '0 0 46px' }} onChange={(e) => patch({ items: cfg.items.map((x, i) => (i === idx ? { ...x, triggerValue: e.target.value } : x)) })} />
                        )}
                        <button type="button" className="iw-editor-mini-btn" onClick={() => patch({ items: cfg.items.filter((_, i) => i !== idx) })}>×</button>
                    </div>
                    <div className="iw-editor-row">
                        <PointBindControl
                            compact
                            templatePoint={item.templatePoint}
                            dataKey={item.dataKey}
                            title={item.label || t('industrialWidgets.signalGrid')}
                            onTemplateChange={(val) => patch({ items: cfg.items.map((x, i) => (i === idx ? { ...x, templatePoint: val } : x)) })}
                            onPick={({ dataKey, templatePoint: ptName }) => patch({
                                items: cfg.items.map((x, i) => (i === idx ? { ...x, templatePoint: ptName, dataKey } : x)),
                            })}
                            onClear={() => patch({
                                items: cfg.items.map((x, i) => (i === idx ? { ...x, dataKey: null } : x)),
                            })}
                        />
                    </div>
                </div>
            ))}
        </PropertySection>
    );
}

export function KpiCardEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeKpiCardConfig(mAttrs.kpiCard);
    const patch = (next) => updateModuleAttrs(shape, { kpiCard: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgets.kpiCard')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.theme')}</label>
                <select value={cfg.theme} onChange={(e) => patch({ theme: e.target.value })}>
                    {Object.keys(KPI_THEMES).map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.icon')}</label>
                <select value={cfg.icon} onChange={(e) => patch({ icon: e.target.value })}>
                    {['bolt', 'battery', 'gauge', 'cpu', 'shield', 'activity', 'server', 'thermometer'].map((k) => (
                        <option key={k} value={k}>{k}</option>
                    ))}
                </select>
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.unit')}</label>
                <input type="text" value={cfg.unit} onChange={(e) => patch({ unit: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.decimals')}</label>
                <input type="number" min="0" max="4" value={cfg.decimals} onChange={(e) => patch({ decimals: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.aggregateMode')}</label>
                <select value={cfg.aggregateMode} onChange={(e) => patch({ aggregateMode: e.target.value })}>
                    {AGGREGATE_MODES.map((m) => <option key={m} value={m}>{t(`dataEnhance.agg_${m}`)}</option>)}
                </select>
            </div>
            {(cfg.aggregateMode === 'max' || cfg.aggregateMode === 'min') && (
                <div className="attrBox">
                    <label>{t('industrialWidgets.showExtremeSource')}</label>
                    <select value={cfg.showExtremeSource} onChange={(e) => patch({ showExtremeSource: e.target.value })}>
                        <option value="auto">{t('industrialWidgets.extremeAuto')}</option>
                        <option value="on">{t('industrialWidgets.extremeOn')}</option>
                        <option value="off">{t('industrialWidgets.extremeOff')}</option>
                    </select>
                </div>
            )}
            <div className="attrBox">
                <label>{t('dataEnhance.templatePoint')}</label>
                <PointBindControl
                    templatePoint={mAttrs.bindTemplatePoint || ''}
                    dataKey={Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey[0] : null}
                    title={cfg.title || t('industrialWidgets.kpiCard')}
                    onTemplateChange={(val) => updateModuleAttrs(shape, { bindTemplatePoint: val }, onChange)}
                    onPick={({ dataKey, templatePoint: ptName }) => updateModuleAttrs(shape, { bindTemplatePoint: ptName, dataKey: [dataKey] }, onChange)}
                    onClear={() => updateModuleAttrs(shape, { dataKey: [] }, onChange)}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.secondaryLabel')}</label>
                <input type="text" value={cfg.secondaryLabel} onChange={(e) => patch({ secondaryLabel: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.secondaryTemplatePoint')}</label>
                <PointBindControl
                    templatePoint={cfg.secondaryTemplatePoint}
                    dataKey={cfg.secondaryDataKey}
                    title={cfg.secondaryLabel || t('industrialWidgets.secondaryTemplatePoint')}
                    onTemplateChange={(val) => patch({ secondaryTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint: ptName }) => patch({ secondaryTemplatePoint: ptName, secondaryDataKey: dataKey })}
                    onClear={() => patch({ secondaryDataKey: null })}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.secondaryUnit')}</label>
                <input type="text" value={cfg.secondaryUnit} onChange={(e) => patch({ secondaryUnit: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.secondaryDecimals')}</label>
                <input type="number" min="0" max="4" value={cfg.secondaryDecimals} onChange={(e) => patch({ secondaryDecimals: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.totalSuffix')}</label>
                <input type="text" value={cfg.totalSuffix} placeholder=" / 24" onChange={(e) => patch({ totalSuffix: e.target.value })} />
            </div>
            <div style={{ marginTop: 6 }}>
                <div className="iw-editor-row" style={{ justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12, color: '#9DBCE8' }}>{t('dataEnhance.thresholds')}</span>
                    <button
                        type="button"
                        className="iw-editor-mini-btn"
                        onClick={() => patch({
                            thresholds: [...cfg.thresholds, { id: `kt_${Date.now()}`, operator: 'gte', value: '80', color: '#F7B955' }],
                        })}
                    >
                        + {t('dataEnhance.addRule')}
                    </button>
                </div>
                {cfg.thresholds.map((item, idx) => (
                    <div key={item.id || idx} className="iw-editor-row">
                        <select value={item.operator || 'gte'} style={{ flex: '0 0 60px' }} onChange={(e) => patch({ thresholds: cfg.thresholds.map((r, i) => (i === idx ? { ...r, operator: e.target.value } : r)) })}>
                            {OPERATOR_OPTIONS.filter((o) => o.value !== 'default').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                        <input type="text" value={item.value || ''} onChange={(e) => patch({ thresholds: cfg.thresholds.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)) })} />
                        <input type="color" value={item.color || '#F7B955'} style={{ flex: '0 0 30px', padding: 0 }} onChange={(e) => patch({ thresholds: cfg.thresholds.map((r, i) => (i === idx ? { ...r, color: e.target.value } : r)) })} />
                        <button type="button" className="iw-editor-mini-btn" onClick={() => patch({ thresholds: cfg.thresholds.filter((_, i) => i !== idx) })}>×</button>
                    </div>
                ))}
            </div>
        </PropertySection>
    );
}

export function ProgressBarEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeProgressBarConfig(mAttrs.progressBar);
    const patch = (next) => updateModuleAttrs(shape, { progressBar: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgets.progressBar')}>
            <div className="attrBox">
                <label>{t('dataEnhance.label')}</label>
                <input type="text" value={cfg.label} onChange={(e) => patch({ label: e.target.value })} />
            </div>
            <DepthStyleSwitch enabled={cfg.depthStyle === '3d'}
                onChange={checked => patch({ depthStyle: checked ? '3d' : 'flat' })} />
            <div className="attrBox">
                <label>{t('industrialWidgets.orientation')}</label>
                <select value={cfg.orientation} onChange={(e) => patch({ orientation: e.target.value })}>
                    <option value="horizontal">{t('industrialWidgets.horizontal')}</option>
                    <option value="vertical">{t('industrialWidgets.vertical')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.variant')}</label>
                <select value={cfg.variant} onChange={(e) => patch({ variant: e.target.value })}>
                    <option value="smooth">{t('industrialWidgets.smooth')}</option>
                    <option value="segmented">{t('industrialWidgets.segmented')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.unit')}</label>
                <input type="text" value={cfg.unit} onChange={(e) => patch({ unit: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.maxValue')}</label>
                <input type="number" value={cfg.max} onChange={(e) => patch({ max: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.warnThreshold')}</label>
                <input type="number" value={cfg.warnThreshold} onChange={(e) => patch({ warnThreshold: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.dangerThreshold')}</label>
                <input type="number" value={cfg.dangerThreshold} onChange={(e) => patch({ dangerThreshold: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.aggregateMode')}</label>
                <select value={cfg.aggregateMode} onChange={(e) => patch({ aggregateMode: e.target.value })}>
                    {AGGREGATE_MODES.map((m) => <option key={m} value={m}>{t(`dataEnhance.agg_${m}`)}</option>)}
                </select>
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.templatePoint')}</label>
                <PointBindControl
                    templatePoint={mAttrs.bindTemplatePoint || ''}
                    dataKey={Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey[0] : null}
                    title={cfg.label || t('industrialWidgets.progressBar')}
                    onTemplateChange={(val) => updateModuleAttrs(shape, { bindTemplatePoint: val }, onChange)}
                    onPick={({ dataKey, templatePoint: ptName }) => updateModuleAttrs(shape, { bindTemplatePoint: ptName, dataKey: [dataKey] }, onChange)}
                    onClear={() => updateModuleAttrs(shape, { dataKey: [] }, onChange)}
                />
            </div>
        </PropertySection>
    );
}

export function HeaderBarEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeHeaderBarConfig(mAttrs.headerBar);
    const patch = (next) => updateModuleAttrs(shape, { headerBar: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgets.headerBar')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.skin')}</label>
                <select value={cfg.skin} onChange={(e) => patch({ skin: e.target.value })}>
                    <option value="commandBridge">{t('industrialWidgets.skinCommandBridge')}</option>
                    <option value="command">{t('industrialWidgets.skinCommand')}</option>
                    <option value="cyber">{t('industrialWidgets.skinCyber')}</option>
                    <option value="minimal">{t('industrialWidgets.skinMinimal')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.emblem')}</label>
                <select value={cfg.emblem} onChange={(e) => patch({ emblem: e.target.value })}>
                    {HEADER_EMBLEMS.map((k) => <option key={k} value={k}>{t(`industrialWidgets.emblem_${k}`)}</option>)}
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.siteName')}</label>
                <input type="text" value={cfg.siteName} onChange={(e) => patch({ siteName: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.deviceModel')}</label>
                <input type="text" value={cfg.deviceModel} onChange={(e) => patch({ deviceModel: e.target.value })} />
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
                <label>{t('dataEnhance.accentColor')}</label>
                <input type="color" value={cfg.accentColor} onChange={(e) => patch({ accentColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.bgColor')}</label>
                <input type="color" value={cfg.bgColor} onChange={(e) => patch({ bgColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.fontSize')}</label>
                <input type="number" min="14" max="42" value={cfg.fontSize} onChange={(e) => patch({ fontSize: Number(e.target.value) })} />
            </div>
        </PropertySection>
    );
}

export function PanelCardEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizePanelCardConfig(mAttrs.panelCard);
    const patch = (next) => updateModuleAttrs(shape, { panelCard: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgets.panelCard')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.skin')}</label>
                <select value={cfg.skin} onChange={(e) => patch({ skin: e.target.value })}>
                    <option value="techTopBar">{t('industrialWidgets.skinTechTopBar')}</option>
                    <option value="cornerBrackets">{t('industrialWidgets.skinCornerBrackets')}</option>
                    <option value="glassFrame">{t('industrialWidgets.skinGlassFrame')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.subtitle')}</label>
                <input type="text" value={cfg.subtitle} placeholder="SUBTITLE" onChange={(e) => patch({ subtitle: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.headerBgColor')}</label>
                <input type="color" value={cfg.headerBgColor || '#122866'} onChange={(e) => patch({ headerBgColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.badgeText')}</label>
                <input type="text" value={cfg.badgeText} onChange={(e) => patch({ badgeText: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.badgeTemplatePoint')}</label>
                <PointBindControl
                    templatePoint={cfg.badgeTemplatePoint}
                    dataKey={cfg.badgeDataKey}
                    title={cfg.title || t('industrialWidgets.badgeTemplatePoint')}
                    onTemplateChange={(val) => patch({ badgeTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint: ptName }) => patch({ badgeTemplatePoint: ptName, badgeDataKey: dataKey })}
                    onClear={() => patch({ badgeDataKey: null })}
                />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.accentColor')}</label>
                <input type="color" value={cfg.accentColor} onChange={(e) => patch({ accentColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('dataEnhance.bgColor')}</label>
                <input type="color" value={cfg.bgColor} onChange={(e) => patch({ bgColor: e.target.value })} />
            </div>
        </PropertySection>
    );
}
