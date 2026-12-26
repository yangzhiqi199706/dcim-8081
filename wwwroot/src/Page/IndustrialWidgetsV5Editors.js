import React from 'react';
import { t } from '../i18n';
import { PropertySection } from './PropertySection';
import { MultiPointBindControl, PointBindControl } from './PointBindPicker';
import {
    NAV_BAR_ICONS,
    normalizeAlarmSummaryBarConfig,
    normalizeEnvSensorStripConfig,
    normalizeLeakDetectorBarConfig,
    normalizeNavBarConfig,
    normalizePueGaugeCardConfig,
    normalizeTrendKpiCardConfig,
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

export function NavBarEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeNavBarConfig(mAttrs.navBar);
    const patch = (next) => updateModuleAttrs(shape, { navBar: { ...cfg, ...next } }, onChange);

    const updateItem = (idx, itemPatch) => {
        patch({ items: cfg.items.map((it, i) => (i === idx ? { ...it, ...itemPatch } : it)) });
    };
    const addItem = () => {
        patch({
            items: cfg.items.concat({
                id: `nav_${Date.now()}`,
                label: `Page ${cfg.items.length + 1}`,
                icon: 'overview',
                targetPage: '',
                mode: 'current',
                action: 'switchPage',
                badgeCount: '',
                badgeTemplatePoint: '',
                badgeDataKey: null,
                badgeColor: '#FF5A79',
            }),
        });
    };
    const removeItem = (idx) => {
        if (cfg.items.length <= 1) return;
        patch({ items: cfg.items.filter((_, i) => i !== idx) });
    };

    return (
        <PropertySection title={t('industrialWidgetsV5.navBar')}>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.orientation')}</label>
                <select value={cfg.orientation} onChange={(e) => patch({ orientation: e.target.value })}>
                    <option value="horizontal">{t('industrialWidgetsV5.horizontal')}</option>
                    <option value="vertical">{t('industrialWidgetsV5.vertical')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.variant')}</label>
                <select value={cfg.variant} onChange={(e) => patch({ variant: e.target.value })}>
                    <option value="dock">{t('industrialWidgetsV5.variantDock')}</option>
                    <option value="pills">{t('industrialWidgetsV5.variantPills')}</option>
                    <option value="tabs">{t('industrialWidgetsV5.variantTabs')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.showIcons')}</label>
                <select value={cfg.showIcons ? '2' : '1'} onChange={(e) => patch({ showIcons: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.accentColor')}</label>
                <input type="color" value={cfg.accentColor} onChange={(e) => patch({ accentColor: e.target.value })} />
            </div>
            {cfg.items.map((item, idx) => (
                <div key={item.id} className="iw-editor-card">
                    <div className="iw-editor-card-head">
                        <span>{`#${idx + 1} ${item.label}`}</span>
                        {cfg.items.length > 1 && (
                            <button type="button" className="iw-editor-mini-btn" onClick={() => removeItem(idx)}>×</button>
                        )}
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.label')}</label>
                        <input type="text" value={item.label} onChange={(e) => updateItem(idx, { label: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.icon')}</label>
                        <select value={item.icon} onChange={(e) => updateItem(idx, { icon: e.target.value })}>
                            {NAV_BAR_ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                        </select>
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.targetPage')}</label>
                        <input type="text" value={item.targetPage} onChange={(e) => updateItem(idx, { targetPage: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.openMode')}</label>
                        <select value={item.mode} onChange={(e) => updateItem(idx, { mode: e.target.value })}>
                            <option value="current">{t('industrialWidgetsV5.modeCurrent')}</option>
                            <option value="modal">{t('industrialWidgetsV5.modeModal')}</option>
                            <option value="newTab">{t('industrialWidgetsV5.modeNewTab')}</option>
                        </select>
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.badgeBinding')}</label>
                        <PointBindControl
                            compact
                            templatePoint={item.badgeTemplatePoint}
                            dataKey={item.badgeDataKey}
                            title={`${item.label || idx + 1} \u00b7 ${t('industrialWidgetsV5.badgeBinding')}`}
                            onTemplateChange={(val) => updateItem(idx, { badgeTemplatePoint: val })}
                            onPick={({ dataKey, templatePoint }) => updateItem(idx, { badgeDataKey: dataKey, badgeTemplatePoint: templatePoint })}
                            onClear={() => updateItem(idx, { badgeDataKey: null })}
                        />
                    </div>
                </div>
            ))}
            <button type="button" className="iw-editor-add-btn" onClick={addItem}>
                + {t('industrialWidgetsV5.addNavItem')}
            </button>
        </PropertySection>
    );
}

export function AlarmSummaryBarEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeAlarmSummaryBarConfig(mAttrs.alarmSummaryBar);
    const patch = (next) => updateModuleAttrs(shape, { alarmSummaryBar: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgetsV5.alarmSummaryBar')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.deviceFilter')}</label>
                <input type="text" value={cfg.deviceFilter} onChange={(e) => patch({ deviceFilter: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.keywordFilter')}</label>
                <input type="text" value={cfg.keywordFilter} onChange={(e) => patch({ keywordFilter: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.targetPage')}</label>
                <input type="text" value={cfg.targetPage} onChange={(e) => patch({ targetPage: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.showStatusPill')}</label>
                <select value={cfg.showStatusPill ? '2' : '1'} onChange={(e) => patch({ showStatusPill: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.showZeroLevels')}</label>
                <select value={cfg.showZeroLevels ? '2' : '1'} onChange={(e) => patch({ showZeroLevels: e.target.value === '2' })}>
                    <option value="2">{t('auto.k0461')}</option>
                    <option value="1">{t('auto.k0460')}</option>
                </select>
            </div>
        </PropertySection>
    );
}

export function PueGaugeCardEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizePueGaugeCardConfig(mAttrs.pueGaugeCard);
    const patch = (next) => updateModuleAttrs(shape, { pueGaugeCard: { ...cfg, ...next } }, onChange);

    return (
        <PropertySection title={t('industrialWidgetsV5.pueGaugeCard')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.targetPue')}</label>
                <input type="number" step="0.01" value={cfg.targetPue} onChange={(e) => patch({ targetPue: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.pueTemplatePoint')}</label>
                <PointBindControl
                    compact
                    templatePoint={cfg.pueTemplatePoint}
                    dataKey={cfg.pueDataKey}
                    title={`PUE \u00b7 ${t('industrialWidgetsV5.pueTemplatePoint')}`}
                    onTemplateChange={(val) => patch({ pueTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint }) => patch({ pueDataKey: dataKey, pueTemplatePoint: templatePoint })}
                    onClear={() => patch({ pueDataKey: null })}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.itPowerTemplatePoint')}</label>
                <PointBindControl
                    compact
                    templatePoint={cfg.itPowerTemplatePoint}
                    dataKey={cfg.itPowerDataKey}
                    title={`${cfg.itLabel} \u00b7 ${t('industrialWidgetsV5.itPowerTemplatePoint')}`}
                    onTemplateChange={(val) => patch({ itPowerTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint }) => patch({ itPowerDataKey: dataKey, itPowerTemplatePoint: templatePoint })}
                    onClear={() => patch({ itPowerDataKey: null })}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.coolingPowerTemplatePoint')}</label>
                <PointBindControl
                    compact
                    templatePoint={cfg.coolingPowerTemplatePoint}
                    dataKey={cfg.coolingPowerDataKey}
                    title={`${cfg.coolingLabel} \u00b7 ${t('industrialWidgetsV5.coolingPowerTemplatePoint')}`}
                    onTemplateChange={(val) => patch({ coolingPowerTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint }) => patch({ coolingPowerDataKey: dataKey, coolingPowerTemplatePoint: templatePoint })}
                    onClear={() => patch({ coolingPowerDataKey: null })}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.powerLossTemplatePoint')}</label>
                <PointBindControl
                    compact
                    templatePoint={cfg.powerLossTemplatePoint}
                    dataKey={cfg.powerLossDataKey}
                    title={`${cfg.lossLabel} \u00b7 ${t('industrialWidgetsV5.powerLossTemplatePoint')}`}
                    onTemplateChange={(val) => patch({ powerLossTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint }) => patch({ powerLossDataKey: dataKey, powerLossTemplatePoint: templatePoint })}
                    onClear={() => patch({ powerLossDataKey: null })}
                />
            </div>
        </PropertySection>
    );
}

export function EnvSensorStripEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeEnvSensorStripConfig(mAttrs.envSensorStrip);
    const patch = (next) => updateModuleAttrs(shape, { envSensorStrip: { ...cfg, ...next } }, onChange);

    const updateZone = (idx, zPatch) => {
        patch({ zones: cfg.zones.map((z, i) => (i === idx ? { ...z, ...zPatch } : z)) });
    };
    const addZone = () => {
        patch({
            zones: cfg.zones.concat({
                id: `zone_${Date.now()}`,
                name: `Zone ${cfg.zones.length + 1}`,
                aisle: 'cold',
                tempValue: '22.5',
                humValue: '48.0',
                tempTemplatePoint: '',
                tempDataKey: null,
                humTemplatePoint: '',
                humDataKey: null,
            }),
        });
    };
    const removeZone = (idx) => {
        if (cfg.zones.length <= 1) return;
        patch({ zones: cfg.zones.filter((_, i) => i !== idx) });
    };

    return (
        <PropertySection title={t('industrialWidgetsV5.envSensorStrip')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.columnsCount')}</label>
                <input type="number" min="1" max="6" value={cfg.columns} onChange={(e) => patch({ columns: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.coldTempHigh')}</label>
                <input type="number" step="0.5" value={cfg.coldTempHigh} onChange={(e) => patch({ coldTempHigh: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.hotTempHigh')}</label>
                <input type="number" step="0.5" value={cfg.hotTempHigh} onChange={(e) => patch({ hotTempHigh: Number(e.target.value) })} />
            </div>
            {cfg.zones.map((zone, idx) => (
                <div key={zone.id} className="iw-editor-card">
                    <div className="iw-editor-card-head">
                        <span>{zone.name}</span>
                        {cfg.zones.length > 1 && (
                            <button type="button" className="iw-editor-mini-btn" onClick={() => removeZone(idx)}>×</button>
                        )}
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.label')}</label>
                        <input type="text" value={zone.name} onChange={(e) => updateZone(idx, { name: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.aisleType')}</label>
                        <select value={zone.aisle} onChange={(e) => updateZone(idx, { aisle: e.target.value })}>
                            <option value="cold">{t('industrialWidgetsV5.coldAisle')}</option>
                            <option value="hot">{t('industrialWidgetsV5.hotAisle')}</option>
                        </select>
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.tempTemplatePoint')}</label>
                        <PointBindControl
                            compact
                            templatePoint={zone.tempTemplatePoint}
                            dataKey={zone.tempDataKey}
                            title={`${zone.name} \u00b7 ${t('industrialWidgetsV5.tempTemplatePoint')}`}
                            onTemplateChange={(val) => updateZone(idx, { tempTemplatePoint: val })}
                            onPick={({ dataKey, templatePoint }) => updateZone(idx, { tempDataKey: dataKey, tempTemplatePoint: templatePoint })}
                            onClear={() => updateZone(idx, { tempDataKey: null })}
                        />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.humTemplatePoint')}</label>
                        <PointBindControl
                            compact
                            templatePoint={zone.humTemplatePoint}
                            dataKey={zone.humDataKey}
                            title={`${zone.name} \u00b7 ${t('industrialWidgetsV5.humTemplatePoint')}`}
                            onTemplateChange={(val) => updateZone(idx, { humTemplatePoint: val })}
                            onPick={({ dataKey, templatePoint }) => updateZone(idx, { humDataKey: dataKey, humTemplatePoint: templatePoint })}
                            onClear={() => updateZone(idx, { humDataKey: null })}
                        />
                    </div>
                </div>
            ))}
            <button type="button" className="iw-editor-add-btn" onClick={addZone}>
                + {t('industrialWidgetsV5.addZone')}
            </button>
        </PropertySection>
    );
}

export function LeakDetectorBarEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeLeakDetectorBarConfig(mAttrs.leakDetectorBar);
    const patch = (next) => updateModuleAttrs(shape, { leakDetectorBar: { ...cfg, ...next } }, onChange);

    const updateAux = (idx, aPatch) => {
        patch({ auxItems: cfg.auxItems.map((it, i) => (i === idx ? { ...it, ...aPatch } : it)) });
    };

    return (
        <PropertySection title={t('industrialWidgetsV5.leakDetectorBar')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.totalLength')}</label>
                <input type="number" min="1" max="500" value={cfg.totalLength} onChange={(e) => patch({ totalLength: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.leakStatusBinding')}</label>
                <PointBindControl
                    compact
                    templatePoint={cfg.statusTemplatePoint}
                    dataKey={cfg.statusDataKey}
                    title={t('industrialWidgetsV5.leakStatusBinding')}
                    onTemplateChange={(val) => patch({ statusTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint }) => patch({ statusDataKey: dataKey, statusTemplatePoint: templatePoint })}
                    onClear={() => patch({ statusDataKey: null })}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.leakDistanceBinding')}</label>
                <PointBindControl
                    compact
                    templatePoint={cfg.distanceTemplatePoint}
                    dataKey={cfg.distanceDataKey}
                    title={t('industrialWidgetsV5.leakDistanceBinding')}
                    onTemplateChange={(val) => patch({ distanceTemplatePoint: val })}
                    onPick={({ dataKey, templatePoint }) => patch({ distanceDataKey: dataKey, distanceTemplatePoint: templatePoint })}
                    onClear={() => patch({ distanceDataKey: null })}
                />
            </div>
            {cfg.auxItems.map((it, idx) => (
                <div key={it.id} className="iw-editor-card">
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.label')}</label>
                        <input type="text" value={it.label} onChange={(e) => updateAux(idx, { label: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('industrialWidgetsV5.templatePoint')}</label>
                        <PointBindControl
                            compact
                            templatePoint={it.templatePoint}
                            dataKey={it.dataKey}
                            title={`${it.label || idx + 1} \u00b7 ${t('industrialWidgetsV5.templatePoint')}`}
                            onTemplateChange={(val) => updateAux(idx, { templatePoint: val })}
                            onPick={({ dataKey, templatePoint }) => updateAux(idx, { dataKey, templatePoint })}
                            onClear={() => updateAux(idx, { dataKey: null })}
                        />
                    </div>
                </div>
            ))}
        </PropertySection>
    );
}

export function TrendKpiCardEditor({ shape, onChange }) {
    const mAttrs = (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
    const cfg = normalizeTrendKpiCardConfig(mAttrs.trendKpiCard);
    const patch = (next) => updateModuleAttrs(shape, { trendKpiCard: { ...cfg, ...next } }, onChange);
    const primaryKeys = Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey.filter(Boolean) : [];

    return (
        <PropertySection title={t('industrialWidgetsV5.trendKpiCard')}>
            <div className="attrBox">
                <label>{t('industrialWidgets.title')}</label>
                <input type="text" value={cfg.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.primaryBinding')}</label>
                <MultiPointBindControl
                    compact
                    templatePoint={mAttrs.bindTemplatePoint || ''}
                    dataKey={primaryKeys[0] || null}
                    dataKeys={primaryKeys.length > 1 ? primaryKeys : []}
                    aggregateMode={cfg.aggregateMode}
                    title={`${cfg.title || t('industrialWidgetsV5.trendKpiCard')} \u00b7 ${t('industrialWidgetsV5.primaryBinding')}`}
                    onTemplateChange={(val) => updateModuleAttrs(shape, { bindTemplatePoint: val }, onChange)}
                    onChange={({ dataKey, dataKeys, templatePoint, aggregateMode }) => {
                        const nextKeys = Array.isArray(dataKeys) && dataKeys.length > 0
                            ? dataKeys
                            : (dataKey ? [dataKey] : []);
                        updateModuleAttrs(shape, {
                            dataKey: nextKeys,
                            bindTemplatePoint: templatePoint,
                            trendKpiCard: {
                                ...cfg,
                                aggregateMode: aggregateMode || cfg.aggregateMode || 'avg',
                            },
                        }, onChange);
                    }}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.historyRange')}</label>
                <select value={cfg.historyRange} onChange={(e) => patch({ historyRange: e.target.value })}>
                    <option value="hour">{t('industrialWidgetsV5.historyRangeHour')}</option>
                    <option value="day">{t('industrialWidgetsV5.historyRangeDay')}</option>
                    <option value="month">{t('industrialWidgetsV5.historyRangeMonth')}</option>
                </select>
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.unit')}</label>
                <input type="text" value={cfg.unit} onChange={(e) => patch({ unit: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV6.decimals')}</label>
                <input type="number" min="0" max="3" value={cfg.decimals} onChange={(e) => patch({ decimals: Number(e.target.value) })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.subtitle')}</label>
                <input type="text" value={cfg.subtitle} onChange={(e) => patch({ subtitle: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.deltaText')}</label>
                <input type="text" value={cfg.deltaText} onChange={(e) => patch({ deltaText: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.lineColor')}</label>
                <input type="color" value={cfg.lineColor} onChange={(e) => patch({ lineColor: e.target.value, accentColor: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.secondaryLabel')}</label>
                <input type="text" value={cfg.secondaryLabel} onChange={(e) => patch({ secondaryLabel: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgetsV5.secondaryBinding')}</label>
                <MultiPointBindControl
                    compact
                    templatePoint={cfg.secondaryTemplatePoint}
                    dataKey={cfg.secondaryDataKey}
                    dataKeys={cfg.secondaryDataKeys}
                    aggregateMode={cfg.secondaryAggregateMode}
                    title={`${cfg.title || t('industrialWidgetsV5.trendKpiCard')} \u00b7 ${t('industrialWidgetsV5.secondaryBinding')}`}
                    onTemplateChange={(val) => patch({ secondaryTemplatePoint: val })}
                    onChange={({ dataKey, dataKeys, templatePoint, aggregateMode }) => patch({
                        secondaryDataKey: dataKey,
                        secondaryDataKeys: dataKeys,
                        secondaryTemplatePoint: templatePoint,
                        secondaryAggregateMode: aggregateMode || cfg.secondaryAggregateMode || 'avg',
                    })}
                />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.secondaryUnit')}</label>
                <input type="text" value={cfg.secondaryUnit} onChange={(e) => patch({ secondaryUnit: e.target.value })} />
            </div>
            <div className="attrBox">
                <label>{t('industrialWidgets.secondaryDecimals')}</label>
                <input type="number" min="0" max="3" value={cfg.secondaryDecimals} onChange={(e) => patch({ secondaryDecimals: Number(e.target.value) })} />
            </div>
        </PropertySection>
    );
}
