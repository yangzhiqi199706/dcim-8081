import {
    computeAggregateValue,
    formatDataTextValue,
    matchWhereRule,
    parseNumericCandidate,
} from './dataEnhancements';
import { filterAlarmListRows, hasBindingLiveAlarm, normalizeAlarmListScope } from './alarmListScope';

export const V5_INDUSTRIAL_WIDGET_CLASSES = [
    'navBar',
    'alarmSummaryBar',
    'pueGaugeCard',
    'envSensorStrip',
    'leakDetectorBar',
    'trendKpiCard',
];

export const V5_INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES = [
    'navBar',
    'alarmSummaryBar',
];

export const NAV_BAR_ICONS = [
    'overview',
    'ups',
    'ac',
    'pdu',
    'battery',
    'meter',
    'asset',
    'door',
    'alarm',
    'env',
    'module3d',
    'back',
];

export const normalizeNavBarConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const defaultItems = [
        { id: 'nav_home', label: 'Overview', icon: 'overview', targetPage: '', mode: 'current', action: 'switchPage', badgeCount: '', badgeTemplatePoint: '', badgeDataKey: null },
        { id: 'nav_power', label: 'Power', icon: 'ups', targetPage: '', mode: 'current', action: 'switchPage', badgeCount: '', badgeTemplatePoint: '', badgeDataKey: null },
        { id: 'nav_cool', label: 'Cooling', icon: 'ac', targetPage: '', mode: 'current', action: 'switchPage', badgeCount: '', badgeTemplatePoint: '', badgeDataKey: null },
        { id: 'nav_env', label: 'Env', icon: 'env', targetPage: '', mode: 'current', action: 'switchPage', badgeCount: '', badgeTemplatePoint: '', badgeDataKey: null },
        { id: 'nav_alarm', label: 'Alarms', icon: 'alarm', targetPage: '', mode: 'current', action: 'switchPage', badgeCount: '2', badgeTemplatePoint: '', badgeDataKey: null },
    ];
    const items = Array.isArray(raw.items) && raw.items.length > 0
        ? raw.items.map((item, idx) => ({
            id: item && item.id ? String(item.id) : `nav_${idx + 1}`,
            label: item && item.label !== undefined ? String(item.label) : `Page ${idx + 1}`,
            icon: item && item.icon ? String(item.icon) : 'overview',
            targetPage: item && item.targetPage !== undefined ? String(item.targetPage) : '',
            mode: item && (item.mode === 'modal' || item.mode === 'newTab' || item.mode === 'current') ? item.mode : 'current',
            action: item && item.action === 'back' ? 'back' : 'switchPage',
            activeMatch: item && item.activeMatch !== undefined ? String(item.activeMatch) : '',
            badgeCount: item && item.badgeCount !== undefined ? String(item.badgeCount) : '',
            badgeDisplay: item && item.badgeDisplay !== undefined ? String(item.badgeDisplay) : undefined,
            badgeTemplatePoint: item && item.badgeTemplatePoint ? String(item.badgeTemplatePoint) : '',
            ...(item && item.templateDevice ? { templateDevice: String(item.templateDevice) } : {}),
            ...(item && item.badgeTemplateDevice ? { badgeTemplateDevice: String(item.badgeTemplateDevice) } : {}),
            badgeDataKey: item && item.badgeDataKey ? item.badgeDataKey : null,
            badgeColor: item && item.badgeColor ? String(item.badgeColor) : '#FF5A79',
        }))
        : defaultItems;

    return {
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        orientation: raw.orientation === 'vertical' ? 'vertical' : 'horizontal',
        variant: ['dock', 'pills', 'tabs'].includes(raw.variant) ? raw.variant : 'dock',
        activeItemId: raw.activeItemId !== undefined ? String(raw.activeItemId) : (items[0] ? items[0].id : ''),
        bgColor: raw.bgColor || 'rgba(11, 27, 72, 0.90)',
        borderColor: raw.borderColor || 'rgba(71, 220, 255, 0.34)',
        accentColor: raw.accentColor || '#47DCFF',
        activeBgColor: raw.activeBgColor || 'rgba(30, 114, 232, 0.38)',
        textColor: raw.textColor || '#B6D4FF',
        activeTextColor: raw.activeTextColor || '#F4FBFF',
        fontSize: Math.max(11, Math.min(20, Number(raw.fontSize) || 13)),
        iconSize: Math.max(12, Math.min(28, Number(raw.iconSize) || 18)),
        showIcons: raw.showIcons !== false,
        borderRadius: Number.isFinite(Number(raw.borderRadius)) ? Number(raw.borderRadius) : 14,
        items,
    };
};

export const normalizeAlarmSummaryBarConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const toCount = (v, fallback) => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
    };
    return {
        title: raw.title !== undefined ? String(raw.title) : '',
        showStatusPill: raw.showStatusPill !== false,
        showTotal: raw.showTotal !== false,
        showZeroLevels: raw.showZeroLevels !== false,
        compact: Boolean(raw.compact),
        deviceFilter: raw.deviceFilter !== undefined ? String(raw.deviceFilter) : '',
        keywordFilter: raw.keywordFilter !== undefined ? String(raw.keywordFilter) : '',
        targetPage: raw.targetPage !== undefined ? String(raw.targetPage) : '',
        openMode: raw.openMode === 'modal' ? 'modal' : 'current',
        normalText: raw.normalText !== undefined ? String(raw.normalText) : '',
        alarmText: raw.alarmText !== undefined ? String(raw.alarmText) : '',
        severeLabel: raw.severeLabel !== undefined ? String(raw.severeLabel) : '',
        majorLabel: raw.majorLabel !== undefined ? String(raw.majorLabel) : '',
        minorLabel: raw.minorLabel !== undefined ? String(raw.minorLabel) : '',
        totalLabel: raw.totalLabel !== undefined ? String(raw.totalLabel) : '',
        sampleSevere: toCount(raw.sampleSevere, 0),
        sampleMajor: toCount(raw.sampleMajor, 1),
        sampleMinor: toCount(raw.sampleMinor, 2),
        liveResolved: Boolean(raw.liveResolved),
        liveSevere: toCount(raw.liveSevere, 0),
        liveMajor: toCount(raw.liveMajor, 0),
        liveMinor: toCount(raw.liveMinor, 0),
        liveTotal: toCount(raw.liveTotal, 0),
        bgColor: raw.bgColor || 'rgba(12, 29, 76, 0.88)',
        borderColor: raw.borderColor || 'rgba(71, 220, 255, 0.30)',
        severeColor: raw.severeColor || '#FF5A79',
        majorColor: raw.majorColor || '#FFB74D',
        minorColor: raw.minorColor || '#47DCFF',
        normalColor: raw.normalColor || '#32F09C',
        borderRadius: Number.isFinite(Number(raw.borderRadius)) ? Number(raw.borderRadius) : 10,
    };
};

export const normalizePueGaugeCardConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const toNum = (v, fallback) => {
        const n = parseNumericCandidate(v);
        return n !== null ? n : fallback;
    };
    return {
        title: raw.title !== undefined ? String(raw.title) : 'PUE',
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        subtitle: raw.subtitle !== undefined ? String(raw.subtitle) : '',
        pueValue: toNum(raw.pueValue, 1.28),
        pueDisplayValue: raw.pueDisplayValue !== undefined ? String(raw.pueDisplayValue) : undefined,
        targetPue: toNum(raw.targetPue, 1.32),
        yesterdayPue: toNum(raw.yesterdayPue, 1.31),
        minPue: toNum(raw.minPue, 1.0),
        maxPue: toNum(raw.maxPue, 2.2),
        decimals: Math.max(1, Math.min(3, Number.isFinite(Number(raw.decimals)) ? Number(raw.decimals) : 2)),
        goodMax: toNum(raw.goodMax, 1.35),
        normalMax: toNum(raw.normalMax, 1.50),
        warnMax: toNum(raw.warnMax, 1.70),
        itPower: toNum(raw.itPower, 184.6),
        coolingPower: toNum(raw.coolingPower, 36.2),
        powerLoss: toNum(raw.powerLoss, 15.4),
        powerUnit: raw.powerUnit !== undefined ? String(raw.powerUnit) : 'kW',
        itLabel: raw.itLabel !== undefined ? String(raw.itLabel) : '',
        coolingLabel: raw.coolingLabel !== undefined ? String(raw.coolingLabel) : '',
        lossLabel: raw.lossLabel !== undefined ? String(raw.lossLabel) : '',
        showBreakdown: raw.showBreakdown !== false,
        pueTemplatePoint: raw.pueTemplatePoint ? String(raw.pueTemplatePoint) : '',
        ...(raw.pueTemplateDevice ? { pueTemplateDevice: String(raw.pueTemplateDevice) } : {}),
        pueDataKey: raw.pueDataKey || null,
        itPowerTemplatePoint: raw.itPowerTemplatePoint ? String(raw.itPowerTemplatePoint) : '',
        ...(raw.itPowerTemplateDevice ? { itPowerTemplateDevice: String(raw.itPowerTemplateDevice) } : {}),
        itPowerDataKey: raw.itPowerDataKey || null,
        coolingPowerTemplatePoint: raw.coolingPowerTemplatePoint ? String(raw.coolingPowerTemplatePoint) : '',
        ...(raw.coolingPowerTemplateDevice ? { coolingPowerTemplateDevice: String(raw.coolingPowerTemplateDevice) } : {}),
        coolingPowerDataKey: raw.coolingPowerDataKey || null,
        powerLossTemplatePoint: raw.powerLossTemplatePoint ? String(raw.powerLossTemplatePoint) : '',
        ...(raw.powerLossTemplateDevice ? { powerLossTemplateDevice: String(raw.powerLossTemplateDevice) } : {}),
        powerLossDataKey: raw.powerLossDataKey || null,
        yesterdayPueTemplatePoint: raw.yesterdayPueTemplatePoint ? String(raw.yesterdayPueTemplatePoint) : '',
        ...(raw.yesterdayPueTemplateDevice ? { yesterdayPueTemplateDevice: String(raw.yesterdayPueTemplateDevice) } : {}),
        yesterdayPueDataKey: raw.yesterdayPueDataKey || null,
        bgColor: raw.bgColor || 'rgba(13, 30, 79, 0.88)',
        borderColor: raw.borderColor || 'rgba(71, 220, 255, 0.30)',
        accentColor: raw.accentColor || '#47DCFF',
        goodColor: raw.goodColor || '#32F09C',
        warnColor: raw.warnColor || '#FFB74D',
        alarmColor: raw.alarmColor || '#FF5A79',
        borderRadius: Number.isFinite(Number(raw.borderRadius)) ? Number(raw.borderRadius) : 12,
    };
};

export const normalizeEnvSensorStripConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const defaultZones = [
        { id: 'zone_1', name: 'Cold Front', aisle: 'cold', tempValue: '21.8', humValue: '46.2', tempTemplatePoint: '', tempDataKey: null, humTemplatePoint: '', humDataKey: null },
        { id: 'zone_2', name: 'Cold Mid', aisle: 'cold', tempValue: '22.4', humValue: '47.5', tempTemplatePoint: '', tempDataKey: null, humTemplatePoint: '', humDataKey: null },
        { id: 'zone_3', name: 'Cold Rear', aisle: 'cold', tempValue: '23.1', humValue: '48.1', tempTemplatePoint: '', tempDataKey: null, humTemplatePoint: '', humDataKey: null },
        { id: 'zone_4', name: 'Hot Aisle', aisle: 'hot', tempValue: '31.6', humValue: '32.4', tempTemplatePoint: '', tempDataKey: null, humTemplatePoint: '', humDataKey: null },
    ];
    const zones = Array.isArray(raw.zones) && raw.zones.length > 0
        ? raw.zones.map((z, idx) => ({
            id: z && z.id ? String(z.id) : `zone_${idx + 1}`,
            name: z && z.name !== undefined ? String(z.name) : `Zone ${idx + 1}`,
            ...(z && z.templateDevice ? { templateDevice: String(z.templateDevice) } : {}),
            aisle: z && z.aisle === 'hot' ? 'hot' : 'cold',
            tempValue: z && z.tempValue !== undefined ? String(z.tempValue) : '22.0',
            tempDisplayValue: z && z.tempDisplayValue !== undefined ? String(z.tempDisplayValue) : undefined,
            tempColor: z && z.tempColor ? String(z.tempColor) : '',
            humValue: z && z.humValue !== undefined ? String(z.humValue) : '48.0',
            humDisplayValue: z && z.humDisplayValue !== undefined ? String(z.humDisplayValue) : undefined,
            humColor: z && z.humColor ? String(z.humColor) : '',
            tempTemplatePoint: z && z.tempTemplatePoint ? String(z.tempTemplatePoint) : '',
            tempDataKey: z && z.tempDataKey ? z.tempDataKey : null,
            humTemplatePoint: z && z.humTemplatePoint ? String(z.humTemplatePoint) : '',
            humDataKey: z && z.humDataKey ? z.humDataKey : null,
            alarm: Boolean(z && z.alarm),
        }))
        : defaultZones;

    return {
        title: raw.title !== undefined ? String(raw.title) : '',
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        columns: Math.max(1, Math.min(6, Number(raw.columns) || Math.min(4, zones.length))),
        showDeltaT: raw.showDeltaT !== false,
        showHumidity: raw.showHumidity !== false,
        tempUnit: raw.tempUnit !== undefined ? String(raw.tempUnit) : '\u00b0C',
        humUnit: raw.humUnit !== undefined ? String(raw.humUnit) : '%RH',
        tempDecimals: Math.max(0, Math.min(2, Number.isFinite(Number(raw.tempDecimals)) ? Number(raw.tempDecimals) : 1)),
        humDecimals: Math.max(0, Math.min(2, Number.isFinite(Number(raw.humDecimals)) ? Number(raw.humDecimals) : 1)),
        coldTempHigh: Number.isFinite(Number(raw.coldTempHigh)) ? Number(raw.coldTempHigh) : 27,
        hotTempHigh: Number.isFinite(Number(raw.hotTempHigh)) ? Number(raw.hotTempHigh) : 38,
        humLow: Number.isFinite(Number(raw.humLow)) ? Number(raw.humLow) : 25,
        humHigh: Number.isFinite(Number(raw.humHigh)) ? Number(raw.humHigh) : 70,
        bgColor: raw.bgColor || 'rgba(13, 30, 79, 0.86)',
        borderColor: raw.borderColor || 'rgba(71, 220, 255, 0.30)',
        coldColor: raw.coldColor || '#47DCFF',
        hotColor: raw.hotColor || '#FF9D57',
        okColor: raw.okColor || '#32F09C',
        alarmColor: raw.alarmColor || '#FF5A79',
        borderRadius: Number.isFinite(Number(raw.borderRadius)) ? Number(raw.borderRadius) : 12,
        zones,
    };
};

export const normalizeLeakDetectorBarConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const defaultAux = [
        { id: 'aux_smoke', label: 'Smoke', normalText: 'OK', alarmText: 'ALARM', activeAlarm: false, operator: 'eq', triggerValue: '1', templatePoint: '', dataKey: null },
        { id: 'aux_door', label: 'Door', normalText: 'Closed', alarmText: 'Open', activeAlarm: false, operator: 'eq', triggerValue: '1', templatePoint: '', dataKey: null },
        { id: 'aux_skylight', label: 'Skylight', normalText: 'Closed', alarmText: 'Open', activeAlarm: false, operator: 'eq', triggerValue: '1', templatePoint: '', dataKey: null },
    ];
    const auxItems = Array.isArray(raw.auxItems)
        ? raw.auxItems.map((item, idx) => ({
            id: item && item.id ? String(item.id) : `aux_${idx + 1}`,
            label: item && item.label !== undefined ? String(item.label) : `Sensor ${idx + 1}`,
            ...(item && item.templateDevice ? { templateDevice: String(item.templateDevice) } : {}),
            normalText: item && item.normalText !== undefined ? String(item.normalText) : 'OK',
            alarmText: item && item.alarmText !== undefined ? String(item.alarmText) : 'ALARM',
            activeAlarm: Boolean(item && item.activeAlarm),
            operator: item && item.operator ? String(item.operator) : 'eq',
            triggerValue: item && item.triggerValue !== undefined ? String(item.triggerValue) : '1',
            templatePoint: item && item.templatePoint ? String(item.templatePoint) : '',
            dataKey: item && item.dataKey ? item.dataKey : null,
        }))
        : defaultAux;

    const totalLength = Math.max(1, Number(raw.totalLength) || 50);
    const leakDistanceRaw = parseNumericCandidate(raw.leakDistance);
    return {
        title: raw.title !== undefined ? String(raw.title) : 'Water Leak Rope',
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        totalLength,
        unit: raw.unit !== undefined ? String(raw.unit) : 'm',
        leakDetected: Boolean(raw.leakDetected),
        leakDistance: leakDistanceRaw !== null ? Math.max(0, Math.min(totalLength, leakDistanceRaw)) : 0,
        statusOperator: raw.statusOperator || 'eq',
        statusTriggerValue: raw.statusTriggerValue !== undefined ? String(raw.statusTriggerValue) : '1',
        statusTemplatePoint: raw.statusTemplatePoint ? String(raw.statusTemplatePoint) : '',
        statusDataKey: raw.statusDataKey || null,
        distanceTemplatePoint: raw.distanceTemplatePoint ? String(raw.distanceTemplatePoint) : '',
        distanceDataKey: raw.distanceDataKey || null,
        normalText: raw.normalText !== undefined ? String(raw.normalText) : '',
        alarmText: raw.alarmText !== undefined ? String(raw.alarmText) : '',
        showAuxPills: raw.showAuxPills !== false,
        bgColor: raw.bgColor || 'rgba(13, 30, 79, 0.86)',
        borderColor: raw.borderColor || 'rgba(71, 220, 255, 0.30)',
        normalColor: raw.normalColor || '#32F09C',
        alarmColor: raw.alarmColor || '#FF5A79',
        accentColor: raw.accentColor || '#47DCFF',
        borderRadius: Number.isFinite(Number(raw.borderRadius)) ? Number(raw.borderRadius) : 12,
        auxItems,
    };
};

export const normalizeTrendKpiCardConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const defaultSeries = [42.4, 43.1, 41.8, 44.2, 45.0, 46.3, 44.9, 45.8, 47.2, 46.5, 48.1, 47.6];
    const parsedSeries = Array.isArray(raw.series)
        ? raw.series.map((v) => parseNumericCandidate(v)).filter((v) => v !== null)
        : [];
    const parsedLiveSeries = Array.isArray(raw.liveSeries)
        ? raw.liveSeries.map((v) => parseNumericCandidate(v)).filter((v) => v !== null)
        : null;
    const historyRange = ['hour', 'day', 'month'].includes(raw.historyRange) ? raw.historyRange : 'hour';
    return {
        title: raw.title !== undefined ? String(raw.title) : 'IT Load',
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        subtitle: raw.subtitle !== undefined ? String(raw.subtitle) : '24h Trend',
        value: raw.value !== undefined ? String(raw.value) : '47.6',
        displayValue: raw.displayValue !== undefined ? String(raw.displayValue) : undefined,
        unit: raw.unit !== undefined ? String(raw.unit) : 'kW',
        decimals: Math.max(0, Math.min(3, Number.isFinite(Number(raw.decimals)) ? Number(raw.decimals) : 1)),
        emptyText: raw.emptyText !== undefined ? String(raw.emptyText) : '--',
        aggregateMode: raw.aggregateMode || 'first',
        historyRange,
        thresholds: Array.isArray(raw.thresholds) ? raw.thresholds : [],
        deltaText: raw.deltaText !== undefined ? String(raw.deltaText) : '+2.4%',
        deltaColor: raw.deltaColor || '#32F09C',
        secondaryLabel: raw.secondaryLabel !== undefined ? String(raw.secondaryLabel) : '',
        secondaryValue: raw.secondaryValue !== undefined ? String(raw.secondaryValue) : '',
        secondaryDisplayValue: raw.secondaryDisplayValue !== undefined ? String(raw.secondaryDisplayValue) : undefined,
        secondaryUnit: raw.secondaryUnit !== undefined ? String(raw.secondaryUnit) : '',
        secondaryDecimals: Math.max(0, Math.min(3, Number.isFinite(Number(raw.secondaryDecimals)) ? Number(raw.secondaryDecimals) : 1)),
        secondaryTemplatePoint: raw.secondaryTemplatePoint ? String(raw.secondaryTemplatePoint) : '',
        ...(Array.isArray(raw.secondaryTemplatePoints) && raw.secondaryTemplatePoints.length ? { secondaryTemplatePoints: raw.secondaryTemplatePoints.filter(Boolean).map(String) } : {}),
        ...(raw.secondaryTemplateDevice ? { secondaryTemplateDevice: String(raw.secondaryTemplateDevice) } : {}),
        secondaryDataKey: raw.secondaryDataKey || null,
        secondaryDataKeys: Array.isArray(raw.secondaryDataKeys) ? raw.secondaryDataKeys.filter(Boolean) : [],
        secondaryAggregateMode: raw.secondaryAggregateMode || 'avg',
        latestNumericValue: parseNumericCandidate(raw.latestNumericValue),
        liveBound: Boolean(raw.liveBound),
        historyLoaded: Boolean(raw.historyLoaded),
        liveSeries: parsedLiveSeries,
        series: parsedSeries.length >= 2 ? parsedSeries : defaultSeries,
        maxPoints: Math.max(6, Math.min(48, Number(raw.maxPoints) || 24)),
        showArea: raw.showArea !== false,
        showMinMax: raw.showMinMax !== false,
        bgColor: raw.bgColor || 'rgba(13, 30, 79, 0.88)',
        borderColor: raw.borderColor || 'rgba(71, 220, 255, 0.30)',
        accentColor: raw.accentColor || '#47DCFF',
        lineColor: raw.lineColor || '#47DCFF',
        valueColor: raw.valueColor || '#F4FBFF',
        borderRadius: Number.isFinite(Number(raw.borderRadius)) ? Number(raw.borderRadius) : 12,
    };
};

export const aggregateAlarmSummary = (alarmRows, options = {}) => {
    let rows = Array.isArray(alarmRows) ? alarmRows : [];
    const scopeInput = options.alarmListFilter || (
        (Array.isArray(options.deviceIds) && options.deviceIds.length)
        || (Array.isArray(options.areaIds) && options.areaIds.length)
            ? { deviceIds: options.deviceIds, areaIds: options.areaIds }
            : null
    );
    if (scopeInput) {
        const normalizedScope = normalizeAlarmListScope(scopeInput);
        if (normalizedScope.deviceIds.length > 0 || normalizedScope.areaIds.length > 0) {
            rows = filterAlarmListRows(rows, normalizedScope, options.catalog || {});
        }
    }
    const devFilter = String(options.deviceFilter || '').trim().toLowerCase();
    const kwFilter = String(options.keywordFilter || '').trim().toLowerCase();

    let severe = 0;
    let major = 0;
    let minor = 0;

    rows.forEach((row) => {
        if (!row || typeof row !== 'object') return;
        const devText = `${row.DeviceName || ''} ${row.DevName || ''} ${row.DevId || ''}`.toLowerCase();
        const msgText = `${row.TypeName || ''} ${row.AlarmName || ''} ${row.TextMessage || ''}`.toLowerCase();
        if (devFilter && !devText.includes(devFilter) && !msgText.includes(devFilter)) return;
        if (kwFilter && !msgText.includes(kwFilter) && !devText.includes(kwFilter)) return;

        const rawLevel = row.AlarmLevel !== undefined
            ? row.AlarmLevel
            : (row.alarmLevel !== undefined ? row.alarmLevel : row.level);
        const levelNum = Number(rawLevel);
        if (levelNum >= 4) {
            severe += 1;
        } else if (levelNum === 3) {
            major += 1;
        } else {
            minor += 1;
        }
    });

    return {
        severe,
        major,
        minor,
        total: severe + major + minor,
    };
};

export const resolveV5IndustrialWidgetPreview = (cls, shapeProps, mAttrs, bindings, readPointValue, readRaw, alarmData = null, readHistorySeries = null) => {
    if (cls === 'navBar') {
        const cfg = normalizeNavBarConfig(mAttrs.navBar);
        cfg.items = cfg.items.map((item) => {
            if (!item.badgeDataKey) return item;
            const val = readPointValue(item.badgeDataKey);
            const num = parseNumericCandidate(val);
            if (num !== null) {
                return { ...item, badgeDisplay: num > 0 ? String(Math.round(num)) : '' };
            }
            const text = val === null || val === undefined ? '' : String(val).trim();
            return { ...item, badgeDisplay: text };
        });
        mAttrs.navBar = cfg;
        return shapeProps;
    }

    if (cls === 'alarmSummaryBar') {
        const cfg = normalizeAlarmSummaryBarConfig(mAttrs.alarmSummaryBar);
        const rows = alarmData && Array.isArray(alarmData.data) ? alarmData.data : null;
        if (rows) {
            const summary = aggregateAlarmSummary(rows, {
                alarmListFilter: mAttrs.alarmListFilter,
                deviceFilter: cfg.deviceFilter,
                keywordFilter: cfg.keywordFilter,
            });
            cfg.liveResolved = true;
            cfg.liveSevere = summary.severe;
            cfg.liveMajor = summary.major;
            cfg.liveMinor = summary.minor;
            cfg.liveTotal = summary.total;
        }
        mAttrs.alarmSummaryBar = cfg;
        return shapeProps;
    }

    if (cls === 'pueGaugeCard') {
        const cfg = normalizePueGaugeCardConfig(mAttrs.pueGaugeCard);
        const pueBinding = cfg.pueDataKey || bindings[0];
        cfg.pueActiveAlarm = hasBindingLiveAlarm([pueBinding].filter(Boolean), alarmData);
        if (pueBinding) {
            const val = readPointValue(pueBinding);
            const num = parseNumericCandidate(val);
            if (num !== null) {
                cfg.pueValue = num;
                cfg.pueDisplayValue = num.toFixed(cfg.decimals);
            } else {
                cfg.pueValue = null;
                cfg.pueDisplayValue = '--';
            }
        }
        if (cfg.itPowerDataKey) {
            const num = parseNumericCandidate(readPointValue(cfg.itPowerDataKey));
            cfg.itPower = num !== null ? num : null;
        }
        if (cfg.coolingPowerDataKey) {
            const num = parseNumericCandidate(readPointValue(cfg.coolingPowerDataKey));
            cfg.coolingPower = num !== null ? num : null;
        }
        if (cfg.powerLossDataKey) {
            const num = parseNumericCandidate(readPointValue(cfg.powerLossDataKey));
            cfg.powerLoss = num !== null ? num : null;
        }
        if (cfg.yesterdayPueDataKey) {
            const num = parseNumericCandidate(readPointValue(cfg.yesterdayPueDataKey));
            cfg.yesterdayPue = num !== null ? num : null;
        }
        mAttrs.pueGaugeCard = cfg;
        return shapeProps;
    }

    if (cls === 'envSensorStrip') {
        const cfg = normalizeEnvSensorStripConfig(mAttrs.envSensorStrip);
        cfg.zones = cfg.zones.map((zone) => {
            const next = { ...zone };
            const tempAlarm = hasBindingLiveAlarm([zone.tempDataKey], alarmData);
            const humAlarm = hasBindingLiveAlarm([zone.humDataKey], alarmData);
            if (zone.tempDataKey) {
                const rawVal = readPointValue(zone.tempDataKey);
                const num = parseNumericCandidate(rawVal);
                const fmt = formatDataTextValue(rawVal, { suffix: cfg.tempUnit, decimals: cfg.tempDecimals, emptyText: '--' });
                next.tempDisplayValue = fmt.text;
                if (num !== null) {
                    next.tempValue = String(num);
                }
                next.tempColor = tempAlarm ? cfg.alarmColor : undefined;
            }
            if (zone.humDataKey) {
                const rawVal = readPointValue(zone.humDataKey);
                const num = parseNumericCandidate(rawVal);
                const fmt = formatDataTextValue(rawVal, { suffix: cfg.humUnit, decimals: cfg.humDecimals, emptyText: '--' });
                next.humDisplayValue = fmt.text;
                if (num !== null) {
                    next.humValue = String(num);
                }
                next.humColor = humAlarm ? cfg.alarmColor : undefined;
            }
            // Zone alarm is determined strictly by linked DCIM live alarms.
            next.alarm = tempAlarm || humAlarm;
            return next;
        });
        mAttrs.envSensorStrip = cfg;
        return shapeProps;
    }

    if (cls === 'leakDetectorBar') {
        const cfg = normalizeLeakDetectorBarConfig(mAttrs.leakDetectorBar);
        const statusBinding = cfg.statusDataKey || bindings[0];
        // Leak and auxiliary alarms are determined strictly by linked DCIM live alarms.
        cfg.leakDetected = hasBindingLiveAlarm([statusBinding, cfg.distanceDataKey], alarmData);
        if (cfg.distanceDataKey) {
            const distNum = parseNumericCandidate(readPointValue(cfg.distanceDataKey));
            if (distNum !== null) {
                cfg.leakDistance = Math.max(0, Math.min(cfg.totalLength, distNum));
            }
        }
        cfg.auxItems = cfg.auxItems.map((item) => {
            if (!item.dataKey) return { ...item, activeAlarm: false };
            return { ...item, activeAlarm: hasBindingLiveAlarm([item.dataKey], alarmData) };
        });
        mAttrs.leakDetectorBar = cfg;
        return shapeProps;
    }

    if (cls === 'trendKpiCard') {
        const cfg = normalizeTrendKpiCardConfig(mAttrs.trendKpiCard);
        if (bindings.length > 0) {
            cfg.liveBound = true;
            const vals = bindings.map((b) => readPointValue(b));
            const rawVals = bindings.map((b) => readRaw(b));
            const agg = computeAggregateValue(vals, cfg.aggregateMode, cfg.countTarget || '1', rawVals);
            const rawAgg = computeAggregateValue(rawVals, cfg.aggregateMode, cfg.countTarget || '1');
            const whereHit = matchWhereRule(rawAgg, mAttrs.where, agg);
            if (whereHit) {
                cfg.displayValue = whereHit.text;
                cfg.valueColor = whereHit.color || cfg.valueColor;
            } else {
                const fmt = formatDataTextValue(agg, {
                    suffix: cfg.unit,
                    decimals: cfg.decimals,
                    emptyText: cfg.emptyText,
                    thresholds: cfg.thresholds,
                });
                cfg.displayValue = fmt.text;
                if (fmt.color) cfg.valueColor = fmt.color;
            }
            const num = parseNumericCandidate(agg);
            if (num !== null) {
                cfg.latestNumericValue = num;
            }

            const mode = cfg.aggregateMode || 'first';
            const targetBindings = mode === 'first' ? bindings.slice(0, 1) : bindings;
            const bucketMap = new Map();
            if (typeof readHistorySeries === 'function') {
                targetBindings.forEach((b) => {
                    const rows = readHistorySeries(b, cfg.historyRange || 'hour');
                    if (!Array.isArray(rows)) return;
                    rows.forEach((pt) => {
                        if (!pt || !pt.bucket) return;
                        const ptVal = parseNumericCandidate(pt.value);
                        if (ptVal === null) return;
                        if (!bucketMap.has(pt.bucket)) bucketMap.set(pt.bucket, []);
                        bucketMap.get(pt.bucket).push(ptVal);
                    });
                });
            }
            const sortedBuckets = Array.from(bucketMap.keys()).sort();
            let effectiveBuckets = sortedBuckets;
            if (targetBindings.length >= 2 && sortedBuckets.length > 0) {
                let maxSensorsInBucket = 0;
                sortedBuckets.forEach((bk) => {
                    const cnt = bucketMap.get(bk).length;
                    if (cnt > maxSensorsInBucket) maxSensorsInBucket = cnt;
                });
                if (maxSensorsInBucket >= 2) {
                    const completeBuckets = sortedBuckets.filter((bk) => bucketMap.get(bk).length === maxSensorsInBucket);
                    if (completeBuckets.length >= 2) {
                        effectiveBuckets = completeBuckets;
                    }
                }
            }
            const aggregatedSeries = [];
            effectiveBuckets.forEach((bucketKey) => {
                const bucketVals = bucketMap.get(bucketKey);
                const bucketAgg = bucketVals.length === 1
                    ? bucketVals[0]
                    : parseNumericCandidate(computeAggregateValue(bucketVals, mode, cfg.countTarget || '1'));
                if (bucketAgg !== null) {
                    aggregatedSeries.push(bucketAgg);
                }
            });
            if (num !== null) {
                if (aggregatedSeries.length === 0) {
                    aggregatedSeries.push(num);
                } else {
                    const lastVal = aggregatedSeries[aggregatedSeries.length - 1];
                    if (Math.abs(lastVal - num) > 1e-6) {
                        aggregatedSeries.push(num);
                    } else {
                        aggregatedSeries[aggregatedSeries.length - 1] = num;
                    }
                }
            }
            const maxPts = Math.max(cfg.maxPoints || 24, cfg.historyRange === 'month' ? 31 : 24);
            cfg.liveSeries = aggregatedSeries.slice(-maxPts);
            cfg.historyLoaded = sortedBuckets.length > 0;
        }
        const secKeys = Array.isArray(cfg.secondaryDataKeys) && cfg.secondaryDataKeys.length > 0
            ? cfg.secondaryDataKeys.filter(Boolean)
            : (cfg.secondaryDataKey ? [cfg.secondaryDataKey] : []);
        if (secKeys.length > 1) {
            const secVals = secKeys.map((k) => readPointValue(k));
            const secRaws = secKeys.map((k) => readRaw(k));
            const secAgg = computeAggregateValue(secVals, cfg.secondaryAggregateMode || 'avg', '1', secRaws);
            cfg.secondaryDisplayValue = formatDataTextValue(secAgg, {
                suffix: cfg.secondaryUnit,
                decimals: cfg.secondaryDecimals,
                emptyText: '--',
            }).text;
        } else if (secKeys.length === 1) {
            const secVal = readPointValue(secKeys[0]);
            cfg.secondaryDisplayValue = formatDataTextValue(secVal, {
                suffix: cfg.secondaryUnit,
                decimals: cfg.secondaryDecimals,
                emptyText: '--',
            }).text;
        }
        mAttrs.trendKpiCard = cfg;
        return shapeProps;
    }

    return shapeProps;
};

export const collectV5IndustrialWidgetBindings = (firstChild, mAttrs) => {
    const bindings = [];
    if (!firstChild || !mAttrs) return bindings;
    const cls = firstChild.className;

    if (cls === 'navBar' && mAttrs.navBar && Array.isArray(mAttrs.navBar.items)) {
        mAttrs.navBar.items.forEach((item) => {
            if (item && item.badgeDataKey) bindings.push(item.badgeDataKey);
        });
    }
    if (cls === 'pueGaugeCard' && mAttrs.pueGaugeCard) {
        const c = mAttrs.pueGaugeCard;
        if (c.pueDataKey) bindings.push(c.pueDataKey);
        if (c.itPowerDataKey) bindings.push(c.itPowerDataKey);
        if (c.coolingPowerDataKey) bindings.push(c.coolingPowerDataKey);
        if (c.powerLossDataKey) bindings.push(c.powerLossDataKey);
        if (c.yesterdayPueDataKey) bindings.push(c.yesterdayPueDataKey);
    }
    if (cls === 'envSensorStrip' && mAttrs.envSensorStrip && Array.isArray(mAttrs.envSensorStrip.zones)) {
        mAttrs.envSensorStrip.zones.forEach((z) => {
            if (!z) return;
            if (z.tempDataKey) bindings.push(z.tempDataKey);
            if (z.humDataKey) bindings.push(z.humDataKey);
        });
    }
    if (cls === 'leakDetectorBar' && mAttrs.leakDetectorBar) {
        const c = mAttrs.leakDetectorBar;
        if (c.statusDataKey) bindings.push(c.statusDataKey);
        if (c.distanceDataKey) bindings.push(c.distanceDataKey);
        (c.auxItems || []).forEach((it) => {
            if (it && it.dataKey) bindings.push(it.dataKey);
        });
    }
    if (cls === 'trendKpiCard' && mAttrs.trendKpiCard) {
        if (mAttrs.trendKpiCard.secondaryDataKey) {
            bindings.push(mAttrs.trendKpiCard.secondaryDataKey);
        }
        if (Array.isArray(mAttrs.trendKpiCard.secondaryDataKeys)) {
            mAttrs.trendKpiCard.secondaryDataKeys.forEach((k) => { if (k) bindings.push(k); });
        }
    }

    return bindings;
};
