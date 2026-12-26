import React from 'react';
import { t } from '../i18n';
import { PropertySection } from './PropertySection';
import { MultiPointBindControl, PointBindControl } from './PointBindPicker';
import {
    duplicateSpatialZonePinInConfig,
    normalizeComboBarLineConfig,
    normalizeDualArcGaugeConfig,
    normalizeEnvRadarCardConfig,
    normalizeSpatialZoneMapConfig,
} from './industrialWidgetsV6';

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

export function DualArcGaugeEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeDualArcGaugeConfig(mAttrs.dualArcGauge);
    const patch = (next) => updateModuleAttrs(shape, { dualArcGauge: { ...cfg, ...next } }, onChange);

    const renderDialEditor = (side, titleKey) => {
        const dial = cfg[side];
        const patchDial = (next) => patch({ [side]: { ...dial, ...next } });
        return (
            <div className="iw-editor-card">
                <div className="iw-editor-card-head"><span>{t(titleKey)}</span></div>
                <div className="attrBox">
                    <label>{t('industrialWidgetsV6.dialLabel')}</label>
                    <input type="text" value={dial.label} onChange={(e) => patchDial({ label: e.target.value })} />
                </div>
                <div className="attrBox">
                    <label>{t('industrialWidgetsV6.unit')}</label>
                    <input type="text" value={dial.unit} onChange={(e) => patchDial({ unit: e.target.value })} />
                </div>
                <div className="attrBox">
                    <label>{t('industrialWidgetsV6.rangeMinMax')}</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                        <input type="number" value={dial.min} onChange={(e) => patchDial({ min: Number(e.target.value) })} style={{ width: '50%' }} />
                        <input type="number" value={dial.max} onChange={(e) => patchDial({ max: Number(e.target.value) })} style={{ width: '50%' }} />
                    </div>
                </div>
                <div className="attrBox">
                    <label>{t('industrialWidgetsV6.bindPoint')}</label>
                    <MultiPointBindControl
                        compact
                        templatePoint={dial.templatePoint}
                        dataKey={dial.dataKey}
                        dataKeys={dial.dataKeys}
                        aggregateMode={dial.aggregateMode}
                        title={`${dial.label || t(titleKey)} \u00b7 ${t('industrialWidgetsV6.bindPoint')}`}
                        onTemplateChange={(val) => patchDial({ templatePoint: val })}
                        onChange={({ dataKey, dataKeys, templatePoint, aggregateMode }) => patchDial({
                            dataKey,
                            dataKeys,
                            templatePoint,
                            aggregateMode,
                        })}
                    />
                </div>
            </div>
        );
    };

    return (
        <PropertySection title={t('industrialWidgetsV6.dualArcGauge')}>
            {renderDialEditor('left', 'industrialWidgetsV6.leftDial')}
            {renderDialEditor('right', 'industrialWidgetsV6.rightDial')}
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.showFooter')}</label>
                <select value={cfg.showFooter ? '2' : '1'} onChange={(e) => patch({ showFooter: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            {cfg.showFooter && (
                <>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.footerLabel')}</label>
                        <input type="text" value={cfg.footerLabel} onChange={(e) => patch({ footerLabel: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.footerText')}</label>
                        <input type="text" value={cfg.footerText} onChange={(e) => patch({ footerText: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.footerBinding')}</label>
                        <PointBindControl
                            compact
                            templatePoint={cfg.footerTemplatePoint}
                            dataKey={cfg.footerDataKey}
                            title={`${cfg.footerLabel || t('industrialWidgetsV6.dualArcGauge')} \u00b7 ${t('industrialWidgetsV6.footerBinding')}`}
                            onTemplateChange={(val) => patch({ footerTemplatePoint: val })}
                            onPick={({ dataKey, templatePoint }) => patch({ footerDataKey: dataKey, footerTemplatePoint: templatePoint })}
                            onClear={() => patch({ footerDataKey: null })}
                        />
                    </div>
                </>
            )}
        </PropertySection>
    );
}

export function ComboBarLineEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeComboBarLineConfig(mAttrs.comboBarLine);
    const patch = (next) => updateModuleAttrs(shape, { comboBarLine: { ...cfg, ...next } }, onChange);

    const updateItem = (idx, itemPatch) => {
        patch({ items: cfg.items.map((it, i) => (i === idx ? { ...it, ...itemPatch } : it)) });
    };
    const addItem = () => {
        patch({
            items: cfg.items.concat({
                id: `cbl_${Date.now()}`,
                zone: (cfg.items[cfg.items.length - 1] && cfg.items[cfg.items.length - 1].zone) || 'Zone A',
                label: `#${cfg.items.length + 1}`,
                subLabel: '',
                barValue: 22.5,
                barTemplatePoint: '',
                barDataKey: null,
                lineValue: 45,
                lineTemplatePoint: '',
                lineDataKey: null,
                activeAlarm: false,
            }),
        });
    };
    const removeItem = (idx) => {
        if (cfg.items.length <= 1) return;
        patch({ items: cfg.items.filter((_, i) => i !== idx) });
    };

    return (
        <PropertySection title={t('industrialWidgetsV6.comboBarLine')}>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.defaultView')}</label>
                <select value={cfg.defaultView} onChange={(e) => patch({ defaultView: e.target.value })}>
                    <option value="chart">{t('industrialWidgetsV6.chartView')}</option>
                    <option value="cards">{t('industrialWidgetsV6.cardView')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.barRange')}</label>
                <div style={{ display: 'flex', gap: 6 }}>
                    <input type="number" value={cfg.barMin} onChange={(e) => patch({ barMin: Number(e.target.value) })} style={{ width: '50%' }} />
                    <input type="number" value={cfg.barMax} onChange={(e) => patch({ barMax: Number(e.target.value) })} style={{ width: '50%' }} />
                </div>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.lineRange')}</label>
                <div style={{ display: 'flex', gap: 6 }}>
                    <input type="number" value={cfg.lineMin} onChange={(e) => patch({ lineMin: Number(e.target.value) })} style={{ width: '50%' }} />
                    <input type="number" value={cfg.lineMax} onChange={(e) => patch({ lineMax: Number(e.target.value) })} style={{ width: '50%' }} />
                </div>
            </div>
            {cfg.items.map((item, idx) => (
                <div key={item.id} className="iw-editor-card">
                    <div className="iw-editor-card-head">
                        <span>{`#${idx + 1} ${item.label} (${item.zone})`}</span>
                        {cfg.items.length > 1 && (
                            <button type="button" className="iw-editor-mini-btn" onClick={() => removeItem(idx)}>×</button>
                        )}
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.zoneName')}</label>
                        <input type="text" value={item.zone} onChange={(e) => updateItem(idx, { zone: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.itemLabel')}</label>
                        <input type="text" value={item.label} onChange={(e) => updateItem(idx, { label: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.subLabel')}</label>
                        <input type="text" value={item.subLabel} onChange={(e) => updateItem(idx, { subLabel: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.barBinding')}</label>
                        <PointBindControl
                            compact
                            templatePoint={item.barTemplatePoint}
                            dataKey={item.barDataKey}
                            title={`${item.label || idx + 1} \u00b7 ${t('industrialWidgetsV6.barBinding')}`}
                            onTemplateChange={(val) => updateItem(idx, { barTemplatePoint: val })}
                            onPick={({ dataKey, templatePoint }) => updateItem(idx, { barDataKey: dataKey, barTemplatePoint: templatePoint })}
                            onClear={() => updateItem(idx, { barDataKey: null })}
                        />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.lineBinding')}</label>
                        <PointBindControl
                            compact
                            templatePoint={item.lineTemplatePoint}
                            dataKey={item.lineDataKey}
                            title={`${item.label || idx + 1} \u00b7 ${t('industrialWidgetsV6.lineBinding')}`}
                            onTemplateChange={(val) => updateItem(idx, { lineTemplatePoint: val })}
                            onPick={({ dataKey, templatePoint }) => updateItem(idx, { lineDataKey: dataKey, lineTemplatePoint: templatePoint })}
                            onClear={() => updateItem(idx, { lineDataKey: null })}
                        />
                    </div>
                </div>
            ))}
            <button type="button" className="iw-editor-add-btn" onClick={addItem}>
                + {t('industrialWidgetsV6.addChannel')}
            </button>
        </PropertySection>
    );
}

export function EnvRadarCardEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeEnvRadarCardConfig(mAttrs.envRadarCard);
    const patch = (next) => updateModuleAttrs(shape, { envRadarCard: { ...cfg, ...next } }, onChange);

    const updateAxis = (idx, axPatch) => {
        patch({ axes: cfg.axes.map((ax, i) => (i === idx ? { ...ax, ...axPatch } : ax)) });
    };
    const addAxis = () => {
        if (cfg.axes.length >= 8) return;
        patch({
            axes: cfg.axes.concat({
                id: `ax_${Date.now()}`,
                label: `Dim ${cfg.axes.length + 1}`,
                score: 90,
                idealMin: 18,
                idealMax: 27,
                alarmScore: 45,
                templatePoint: '',
                dataKey: null,
                activeAlarm: false,
            }),
        });
    };
    const removeAxis = (idx) => {
        if (cfg.axes.length <= 3) return;
        patch({ axes: cfg.axes.filter((_, i) => i !== idx) });
    };

    return (
        <PropertySection title={t('industrialWidgetsV6.envRadarCard')}>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.centerLabel')}</label>
                <input type="text" value={cfg.centerLabel} onChange={(e) => patch({ centerLabel: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.accentColor')}</label>
                <input type="color" value={cfg.accentColor} onChange={(e) => patch({ accentColor: e.target.value })} />
            </div>
            {cfg.axes.map((ax, idx) => (
                <div key={ax.id} className="iw-editor-card">
                    <div className="iw-editor-card-head">
                        <span>{`#${idx + 1} ${ax.label}`}</span>
                        {cfg.axes.length > 3 && (
                            <button type="button" className="iw-editor-mini-btn" onClick={() => removeAxis(idx)}>×</button>
                        )}
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.axisLabel')}</label>
                        <input type="text" value={ax.label} onChange={(e) => updateAxis(idx, { label: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.baseScore')}</label>
                        <input type="number" min="0" max="100" value={ax.score} onChange={(e) => updateAxis(idx, { score: Number(e.target.value) })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.idealRange')}</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                            <input
                                type="number"
                                style={{ width: '50%' }}
                                value={ax.idealMin}
                                onChange={(e) => updateAxis(idx, { idealMin: Number(e.target.value) })}
                            />
                            <input
                                type="number"
                                style={{ width: '50%' }}
                                value={ax.idealMax}
                                onChange={(e) => updateAxis(idx, { idealMax: Number(e.target.value) })}
                            />
                        </div>
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV6.bindPoint')}</label>
                        <PointBindControl
                            compact
                            templatePoint={ax.templatePoint}
                            dataKey={ax.dataKey}
                            title={`${ax.label || idx + 1} \u00b7 ${t('industrialWidgetsV6.bindPoint')}`}
                            onTemplateChange={(val) => updateAxis(idx, { templatePoint: val })}
                            onPick={({ dataKey, templatePoint }) => updateAxis(idx, { dataKey, templatePoint })}
                            onClear={() => updateAxis(idx, { dataKey: null })}
                        />
                    </div>
                </div>
            ))}
            {cfg.axes.length < 8 && (
                <button type="button" className="iw-editor-add-btn" onClick={addAxis}>
                    + {t('industrialWidgetsV6.addAxis')}
                </button>
            )}
        </PropertySection>
    );
}

export function SpatialZoneMapEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeSpatialZoneMapConfig(mAttrs.spatialZoneMap);
    const patch = (next) => updateModuleAttrs(shape, { spatialZoneMap: { ...cfg, ...next } }, onChange);

    const updatePin = (idx, pinPatch) => {
        patch({ pins: cfg.pins.map((p, i) => (i === idx ? { ...p, ...pinPatch } : p)) });
    };

    const ensurePinMetrics = (pin) => {
        if (Array.isArray(pin.metrics) && pin.metrics.length > 0) return pin.metrics;
        return [{
            id: `pm_${pin.id || '0'}_0`,
            templatePoint: '',
            dataKey: null,
            dataKeys: [],
            aggregateMode: 'avg',
            unit: '',
            decimals: 1,
            value: '',
        }];
    };

    const updatePinMetric = (pinIdx, metricIdx, metricPatch) => {
        const pin = cfg.pins[pinIdx];
        if (!pin) return;
        const baseMetrics = ensurePinMetrics(pin);
        const nextMetrics = baseMetrics.map((m, mi) => (mi === metricIdx ? { ...m, ...metricPatch } : m));
        updatePin(pinIdx, { metrics: nextMetrics });
    };

    const addPinMetric = (pinIdx) => {
        const pin = cfg.pins[pinIdx];
        if (!pin) return;
        const baseMetrics = ensurePinMetrics(pin);
        const nextIndex = baseMetrics.length;
        const nextMetrics = baseMetrics.concat({
            id: `pm_${Date.now()}_${nextIndex}`,
            templatePoint: '',
            dataKey: null,
            dataKeys: [],
            aggregateMode: 'avg',
            unit: '',
            decimals: 1,
            value: '',
        });
        const curTpl = typeof pin.valueTemplate === 'string' ? pin.valueTemplate.trim() : '';
        const token = `{${nextIndex}}`;
        let nextTpl = curTpl;
        if (!curTpl) {
            nextTpl = nextMetrics.map((_, i) => `{${i}}`).join(' \u00b7 ');
        } else if (curTpl.indexOf(token) < 0) {
            nextTpl = `${curTpl} \u00b7 ${token}`;
        }
        updatePin(pinIdx, { metrics: nextMetrics, valueTemplate: nextTpl });
    };

    const removePinMetric = (pinIdx, metricIdx) => {
        const pin = cfg.pins[pinIdx];
        if (!pin) return;
        const baseMetrics = ensurePinMetrics(pin);
        if (baseMetrics.length <= 1) return;
        const nextMetrics = baseMetrics.filter((_, mi) => mi !== metricIdx);
        updatePin(pinIdx, { metrics: nextMetrics });
    };

    const addPin = () => {
        patch({
            pins: cfg.pins.concat({
                id: `pin_${Date.now()}`,
                zone: (cfg.pins[0] && cfg.pins[0].zone) || t('industrialWidgetsV6.defaultZone'),
                zoneColor: '#47DCFF',
                title: `${t('industrialWidgetsV6.defaultPinPrefix')} ${cfg.pins.length + 1}`,
                xPercent: 50,
                yPercent: 50,
                sampleValue: '--',
                valueTemplate: '{0}',
                metrics: [{
                    id: `pm_${Date.now()}`,
                    templatePoint: '',
                    dataKey: null,
                    dataKeys: [],
                    aggregateMode: 'avg',
                    unit: '',
                    decimals: 1,
                    value: '',
                }],
                activeAlarm: false,
            }),
        });
    };

    const duplicatePin = (idx) => {
        const nextCfg = duplicateSpatialZonePinInConfig(cfg, idx);
        updateModuleAttrs(shape, { spatialZoneMap: nextCfg }, onChange);
    };

    const removePin = (idx) => {
        if (cfg.pins.length <= 1) return;
        patch({ pins: cfg.pins.filter((_, i) => i !== idx) });
    };

    const handleUploadImage = (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                patch({ mapImage: reader.result });
            }
        };
        reader.readAsDataURL(file);
    };

    return (
        <PropertySection title={t('industrialWidgetsV6.spatialZoneMap')}>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.mapImage')}</label>
                <input type="file" accept="image/*" onChange={handleUploadImage} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.showZoneFilter')}</label>
                <select value={cfg.showZoneFilter ? '2' : '1'} onChange={(e) => patch({ showZoneFilter: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.showLegend')}</label>
                <select value={cfg.showLegend ? '2' : '1'} onChange={(e) => patch({ showLegend: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.footerNote')}</label>
                <input type="text" value={cfg.footerNote} onChange={(e) => patch({ footerNote: e.target.value })} />
            </div>
            <div className="iw-editor-hint">{t('industrialWidgetsV6.pinDragHint')}</div>
            {cfg.pins.map((pin, idx) => {
                const metrics = ensurePinMetrics(pin);
                return (
                    <div key={pin.id} className="iw-editor-card">
                        <div className="iw-editor-card-head">
                            <span>{`#${idx + 1} ${pin.title}`}</span>
                            <div className="iw-editor-card-actions">
                                <button
                                    type="button"
                                    className="iw-editor-copy-btn"
                                    title={t('industrialWidgetsV6.duplicatePin')}
                                    onClick={() => duplicatePin(idx)}
                                >
                                    {t('industrialWidgetsV6.copyShort')}
                                </button>
                                {cfg.pins.length > 1 && (
                                    <button type="button" className="iw-editor-mini-btn" onClick={() => removePin(idx)}>×</button>
                                )}
                            </div>
                        </div>
                        <div className="attrBox">
                            <label>{t('industrialWidgetsV6.zoneName')}</label>
                            <input type="text" value={pin.zone} onChange={(e) => updatePin(idx, { zone: e.target.value })} />
                        </div>
                        <div className="attrBox">
                            <label>{t('industrialWidgetsV6.pinTitle')}</label>
                            <input type="text" value={pin.title} onChange={(e) => updatePin(idx, { title: e.target.value })} />
                        </div>
                        <div className="attrBox">
                            <label>{t('industrialWidgetsV6.pinColor')}</label>
                            <input type="color" value={pin.zoneColor || '#47DCFF'} onChange={(e) => updatePin(idx, { zoneColor: e.target.value })} />
                        </div>
                        <div className="attrBox">
                            <label>{t('industrialWidgetsV6.pinPosition')}</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <input type="number" min="4" max="96" step="0.5" value={pin.xPercent} onChange={(e) => updatePin(idx, { xPercent: Number(e.target.value) })} style={{ width: '50%' }} />
                                <input type="number" min="6" max="94" step="0.5" value={pin.yPercent} onChange={(e) => updatePin(idx, { yPercent: Number(e.target.value) })} style={{ width: '50%' }} />
                            </div>
                        </div>
                        <div className="attrBox">
                            <label>{t('industrialWidgetsV6.valueTemplate')}</label>
                            <input
                                type="text"
                                value={pin.valueTemplate}
                                placeholder="{0} \u00b7 {1}"
                                onChange={(e) => updatePin(idx, { valueTemplate: e.target.value })}
                            />
                        </div>
                        <div className="iw-editor-hint">{t('industrialWidgetsV6.valueTemplateHint')}</div>
                        <div className="attrBox">
                            <label>{t('industrialWidgetsV6.sampleValue')}</label>
                            <input type="text" value={pin.sampleValue} onChange={(e) => updatePin(idx, { sampleValue: e.target.value })} />
                        </div>

                        <div className="iw-pin-metrics-block">
                            <div className="iw-pin-metrics-head">
                                <span>{t('industrialWidgetsV6.pinMetricsTitle')}</span>
                                <button
                                    type="button"
                                    className="iw-pin-metric-add-btn"
                                    onClick={() => addPinMetric(idx)}
                                >
                                    + {t('industrialWidgetsV6.addMetric')}
                                </button>
                            </div>
                            {metrics.map((m, mi) => (
                                <div key={m.id || mi} className="iw-pin-metric-item">
                                    <div className="iw-pin-metric-item-head">
                                        <span>{`${t('industrialWidgetsV6.metricSlot')} {${mi}}`}</span>
                                        {metrics.length > 1 && (
                                            <button
                                                type="button"
                                                className="iw-editor-mini-btn"
                                                onClick={() => removePinMetric(idx, mi)}
                                            >
                                                ×
                                            </button>
                                        )}
                                    </div>
                                    <MultiPointBindControl
                                        compact
                                        templatePoint={m.templatePoint}
                                        dataKey={m.dataKey}
                                        dataKeys={m.dataKeys}
                                        aggregateMode={m.aggregateMode}
                                        title={`${pin.title || idx + 1} \u00b7 {${mi}}`}
                                        onTemplateChange={(val) => updatePinMetric(idx, mi, { templatePoint: val })}
                                        onChange={({ dataKey, dataKeys, templatePoint, aggregateMode }) => updatePinMetric(idx, mi, {
                                            dataKey,
                                            dataKeys,
                                            templatePoint,
                                            aggregateMode,
                                        })}
                                    />
                                    <div className="iw-pin-metric-meta">
                                        <input
                                            type="text"
                                            value={m.unit}
                                            placeholder={t('industrialWidgetsV6.unitPlaceholder')}
                                            onChange={(e) => updatePinMetric(idx, mi, { unit: e.target.value })}
                                        />
                                        <input
                                            type="number"
                                            min="0"
                                            max="3"
                                            value={m.decimals}
                                            title={t('industrialWidgetsV6.decimals')}
                                            onChange={(e) => updatePinMetric(idx, mi, { decimals: Number(e.target.value) })}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                );
            })}
            <button type="button" className="iw-editor-add-btn" onClick={addPin}>
                + {t('industrialWidgetsV6.addPin')}
            </button>
        </PropertySection>
    );
}
