import {
    AGGREGATE_MODES,
    computeAggregateValue,
    formatDataTextValue,
    parseNumericCandidate,
} from './dataEnhancements';
import { hasBindingLiveAlarm } from './alarmListScope';

export const V6_INDUSTRIAL_WIDGET_CLASSES = [
    'dualArcGauge',
    'comboBarLine',
    'envRadarCard',
    'spatialZoneMap',
];

export const V6_INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES = [
    'comboBarLine',
    'spatialZoneMap',
];

const toSafeNum = (value, fallback) => {
    const parsed = parseNumericCandidate(value);
    return parsed !== null ? parsed : fallback;
};

const toSafeDecimals = (value, fallback = 1) => {
    const num = Number(value);
    return Number.isFinite(num) ? Math.max(0, Math.min(3, Math.round(num))) : fallback;
};

const normalizeGaugeDial = (raw, defaults) => {
    const src = raw && typeof raw === 'object' ? raw : {};
    const min = toSafeNum(src.min, defaults.min);
    const maxCandidate = toSafeNum(src.max, defaults.max);
    const max = maxCandidate > min ? maxCandidate : min + 10;
    const value = toSafeNum(src.value, defaults.value);
    return {
        label: src.label !== undefined ? String(src.label) : defaults.label,
        unit: src.unit !== undefined ? String(src.unit) : defaults.unit,
        min,
        max,
        value,
        displayValue: src.displayValue !== undefined ? String(src.displayValue) : undefined,
        decimals: toSafeDecimals(src.decimals, defaults.decimals),
        aggregateMode: AGGREGATE_MODES.includes(src.aggregateMode) ? src.aggregateMode : 'avg',
        colorStart: src.colorStart || defaults.colorStart,
        colorEnd: src.colorEnd || defaults.colorEnd,
        templatePoint: src.templatePoint ? String(src.templatePoint) : '',
        templatePoints: Array.isArray(src.templatePoints) ? src.templatePoints.filter(Boolean).map(String) : [],
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        dataKey: src.dataKey || null,
        dataKeys: Array.isArray(src.dataKeys) ? src.dataKeys.filter(Boolean) : [],
        activeAlarm: Boolean(src.activeAlarm),
    };
};

// 1. DualArcGauge (V6 - side-by-side glowing semi-circular comfort gauges + optional status footer)
export const normalizeDualArcGaugeConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const left = normalizeGaugeDial(raw.left, {
        label: 'Room Avg Temp',
        unit: '\u00b0C',
        min: 15,
        max: 35,
        value: 22.8,
        decimals: 1,
        colorStart: '#34E5B8',
        colorEnd: '#47DCFF',
    });
    const right = normalizeGaugeDial(raw.right, {
        label: 'Room Avg Hum',
        unit: '%',
        min: 20,
        max: 80,
        value: 45.4,
        decimals: 1,
        colorStart: '#5A9CFF',
        colorEnd: '#34E5B8',
    });
    return {
        ...(raw.title !== undefined ? { title: String(raw.title) } : {}),
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        left,
        right,
        showFooter: raw.showFooter !== false,
        footerLabel: raw.footerLabel !== undefined ? String(raw.footerLabel) : 'Fresh Air Unit',
        footerText: raw.footerText !== undefined ? String(raw.footerText) : 'Auto Medium',
        footerUnit: raw.footerUnit !== undefined ? String(raw.footerUnit) : '\u00b0C',
        footerValue: raw.footerValue !== undefined ? String(raw.footerValue) : '22.8',
        footerDisplayValue: raw.footerDisplayValue !== undefined ? String(raw.footerDisplayValue) : undefined,
        footerTemplatePoint: raw.footerTemplatePoint ? String(raw.footerTemplatePoint) : '',
        ...(raw.footerTemplateDevice ? { footerTemplateDevice: String(raw.footerTemplateDevice) } : {}),
        footerDataKey: raw.footerDataKey || null,
        footerColor: raw.footerColor || '#34E5B8',
        bgColor: raw.bgColor || 'rgba(9, 23, 62, 0.72)',
        borderColor: raw.borderColor || 'rgba(71, 220, 255, 0.22)',
        alarmColor: raw.alarmColor || '#FF5C72',
        borderRadius: Number.isFinite(Number(raw.borderRadius)) ? Number(raw.borderRadius) : 8,
    };
};

// 2. ComboBarLine (V6 - zone-grouped dual-axis bar + line panorama with chart/cards view toggle)
export const normalizeComboBarLineConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const defaultItems = [
        { id: 'cbl_1', zone: 'Main Room', label: 'M1#', subLabel: 'Row A Front', barValue: 22.4, lineValue: 45.8 },
        { id: 'cbl_2', zone: 'Main Room', label: 'M2#', subLabel: 'Row A Mid', barValue: 23.1, lineValue: 44.6 },
        { id: 'cbl_3', zone: 'Main Room', label: 'M3#', subLabel: 'Row A Rear', barValue: 22.8, lineValue: 46.2 },
        { id: 'cbl_4', zone: 'Main Room', label: 'M4#', subLabel: 'Row B Front', barValue: 21.9, lineValue: 47.0 },
        { id: 'cbl_5', zone: 'Battery Room', label: 'B1#', subLabel: 'Rack West', barValue: 23.3, lineValue: 43.8 },
        { id: 'cbl_6', zone: 'Battery Room', label: 'B2#', subLabel: 'UPS Side', barValue: 23.5, lineValue: 44.2 },
    ];
    const items = Array.isArray(raw.items) && raw.items.length > 0
        ? raw.items.map((item, idx) => ({
            id: item && item.id ? String(item.id) : `cbl_${idx + 1}`,
            zone: item && item.zone !== undefined ? String(item.zone) : 'Zone A',
            label: item && item.label !== undefined ? String(item.label) : `#${idx + 1}`,
            subLabel: item && item.subLabel !== undefined ? String(item.subLabel) : '',
            ...(item && item.templateDevice ? { templateDevice: String(item.templateDevice) } : {}),
            barValue: toSafeNum(item && item.barValue, 22.5),
            barDisplayValue: item && item.barDisplayValue !== undefined ? String(item.barDisplayValue) : undefined,
            barTemplatePoint: item && item.barTemplatePoint ? String(item.barTemplatePoint) : '',
            ...(item && item.barTemplateDevice ? { barTemplateDevice: String(item.barTemplateDevice) } : {}),
            barDataKey: (item && item.barDataKey) || null,
            lineValue: toSafeNum(item && item.lineValue, 45.0),
            lineDisplayValue: item && item.lineDisplayValue !== undefined ? String(item.lineDisplayValue) : undefined,
            lineTemplatePoint: item && item.lineTemplatePoint ? String(item.lineTemplatePoint) : '',
            ...(item && item.lineTemplateDevice ? { lineTemplateDevice: String(item.lineTemplateDevice) } : {}),
            lineDataKey: (item && item.lineDataKey) || null,
            activeAlarm: Boolean(item && item.activeAlarm),
        }))
        : defaultItems.map((it) => ({
            ...it,
            barTemplatePoint: '',
            barDataKey: null,
            lineTemplatePoint: '',
            lineDataKey: null,
            activeAlarm: false,
        }));

    const barMin = toSafeNum(raw.barMin, 0);
    const barMaxCandidate = toSafeNum(raw.barMax, 40);
    const barMax = barMaxCandidate > barMin ? barMaxCandidate : barMin + 40;
    const lineMin = toSafeNum(raw.lineMin, 0);
    const lineMaxCandidate = toSafeNum(raw.lineMax, 60);
    const lineMax = lineMaxCandidate > lineMin ? lineMaxCandidate : lineMin + 60;

    return {
        ...(raw.title !== undefined ? { title: String(raw.title) } : {}),
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        defaultView: raw.defaultView === 'cards' ? 'cards' : 'chart',
        showViewToggle: raw.showViewToggle !== false,
        barLegend: raw.barLegend !== undefined ? String(raw.barLegend) : 'Temp',
        lineLegend: raw.lineLegend !== undefined ? String(raw.lineLegend) : 'Humidity',
        barUnit: raw.barUnit !== undefined ? String(raw.barUnit) : '\u00b0C',
        lineUnit: raw.lineUnit !== undefined ? String(raw.lineUnit) : '%',
        barDecimals: toSafeDecimals(raw.barDecimals, 1),
        lineDecimals: toSafeDecimals(raw.lineDecimals, 0),
        barMin,
        barMax,
        lineMin,
        lineMax,
        cardColumns: Math.max(2, Math.min(6, Number(raw.cardColumns) || 5)),
        zoneColors: Array.isArray(raw.zoneColors) && raw.zoneColors.length >= 2
            ? raw.zoneColors.map(String)
            : ['#47DCFF', '#8AA4FF', '#34E5B8', '#5A9CFF'],
        lineColor: raw.lineColor || '#34E5B8',
        alarmColor: raw.alarmColor || '#FF5C72',
        bgColor: raw.bgColor || 'transparent',
        items,
    };
};

// 3. EnvRadarCard (V6 - multi-axis environment health radar polygon + centered overall score)
export const normalizeEnvRadarCardConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const defaultAxes = [
        { id: 'ax_1', label: 'Main Temp', score: 95, idealMin: 18, idealMax: 27, alarmScore: 45, templatePoint: '', dataKey: null, activeAlarm: false },
        { id: 'ax_2', label: 'Battery Temp', score: 94, idealMin: 18, idealMax: 27, alarmScore: 45, templatePoint: '', dataKey: null, activeAlarm: false },
        { id: 'ax_3', label: 'Humidity', score: 92, idealMin: 30, idealMax: 65, alarmScore: 50, templatePoint: '', dataKey: null, activeAlarm: false },
        { id: 'ax_4', label: 'Cooling dT', score: 90, idealMin: 16, idealMax: 26, alarmScore: 50, templatePoint: '', dataKey: null, activeAlarm: false },
        { id: 'ax_5', label: 'Safety', score: 98, idealMin: 0, idealMax: 1, alarmScore: 35, templatePoint: '', dataKey: null, activeAlarm: false },
    ];
    const axes = Array.isArray(raw.axes) && raw.axes.length >= 3
        ? raw.axes.map((ax, idx) => ({
            id: ax && ax.id ? String(ax.id) : `ax_${idx + 1}`,
            label: ax && ax.label !== undefined ? String(ax.label) : `Dim ${idx + 1}`,
            ...(ax && ax.templateDevice ? { templateDevice: String(ax.templateDevice) } : {}),
            score: Math.max(0, Math.min(100, toSafeNum(ax && ax.score, 92))),
            idealMin: toSafeNum(ax && ax.idealMin, 18),
            idealMax: toSafeNum(ax && ax.idealMax, 27),
            alarmScore: Math.max(0, Math.min(100, toSafeNum(ax && ax.alarmScore, 45))),
            templatePoint: ax && ax.templatePoint ? String(ax.templatePoint) : '',
            dataKey: (ax && ax.dataKey) || null,
            activeAlarm: Boolean(ax && ax.activeAlarm),
        }))
        : defaultAxes;

    return {
        ...(raw.title !== undefined ? { title: String(raw.title) } : {}),
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        centerLabel: raw.centerLabel !== undefined ? String(raw.centerLabel) : 'Health Index',
        accentColor: raw.accentColor || '#47DCFF',
        dotColor: raw.dotColor || '#34E5B8',
        alarmColor: raw.alarmColor || '#FF5C72',
        webColor: raw.webColor || 'rgba(71, 220, 255, 0.22)',
        labelColor: raw.labelColor || '#D6EBFF',
        bgColor: raw.bgColor || 'transparent',
        axes,
    };
};

// 4. SpatialZoneMap (V6 - 3D/2D room floorplan with interactive zone filter pills + floating pins + legend)
export const normalizeSpatialZoneMapConfig = (input = {}) => {
    const raw = input && typeof input === 'object' ? input : {};
    const defaultPins = [
        {
            id: 'pin_1', zone: 'Main Room', zoneColor: '#47DCFF', title: 'Precision Cooling',
            xPercent: 18, yPercent: 28, sampleValue: '18.6\u00b0C / 23.2\u00b0C', valueTemplate: '{0} / {1}',
            metrics: [
                { id: 'pm_1', templatePoint: '', dataKey: null, unit: '\u00b0C', decimals: 1, value: '18.6' },
                { id: 'pm_2', templatePoint: '', dataKey: null, unit: '\u00b0C', decimals: 1, value: '23.2' },
            ],
            activeAlarm: false,
        },
        {
            id: 'pin_2', zone: 'Main Room', zoneColor: '#47DCFF', title: 'Main Room Env',
            xPercent: 54, yPercent: 18, sampleValue: '22.7\u00b0C / 45.8%', valueTemplate: '{0} / {1}',
            metrics: [
                { id: 'pm_3', templatePoint: '', dataKey: null, unit: '\u00b0C', decimals: 1, value: '22.7' },
                { id: 'pm_4', templatePoint: '', dataKey: null, unit: '%', decimals: 1, value: '45.8' },
            ],
            activeAlarm: false,
        },
        {
            id: 'pin_3', zone: 'Battery Room', zoneColor: '#8AA4FF', title: 'Battery Env',
            xPercent: 72, yPercent: 66, sampleValue: '23.4\u00b0C / 0.0ppm', valueTemplate: '{0} / {1}',
            metrics: [
                { id: 'pm_5', templatePoint: '', dataKey: null, unit: '\u00b0C', decimals: 1, value: '23.4' },
                { id: 'pm_6', templatePoint: '', dataKey: null, unit: 'ppm', decimals: 1, value: '0.0' },
            ],
            activeAlarm: false,
        },
    ];
    const pins = Array.isArray(raw.pins) && raw.pins.length > 0
        ? raw.pins.map((pin, idx) => ({
            id: pin && pin.id ? String(pin.id) : `pin_${idx + 1}`,
            zone: pin && pin.zone !== undefined ? String(pin.zone) : 'Zone A',
            zoneColor: (pin && pin.zoneColor) || '#47DCFF',
            title: pin && pin.title !== undefined ? String(pin.title) : `Pin ${idx + 1}`,
            ...(pin && pin.templateDevice ? { templateDevice: String(pin.templateDevice) } : {}),
            xPercent: Math.max(4, Math.min(96, toSafeNum(pin && pin.xPercent, 50))),
            yPercent: Math.max(6, Math.min(94, toSafeNum(pin && pin.yPercent, 50))),
            sampleValue: pin && pin.sampleValue !== undefined ? String(pin.sampleValue) : '--',
            displayValue: pin && pin.displayValue !== undefined ? String(pin.displayValue) : undefined,
            valueTemplate: pin && pin.valueTemplate !== undefined ? String(pin.valueTemplate) : '{0}',
            metrics: Array.isArray(pin && pin.metrics)
                ? pin.metrics.map((m, mi) => ({
                    id: (m && m.id) || `pm_${idx}_${mi}`,
                    templatePoint: (m && m.templatePoint) ? String(m.templatePoint) : '',
                    ...(Array.isArray(m && m.templatePoints) && m.templatePoints.length ? { templatePoints: m.templatePoints.filter(Boolean).map(String) } : {}),
                    ...(m && m.templateDevice ? { templateDevice: String(m.templateDevice) } : {}),
                    dataKey: (m && m.dataKey) || null,
                    dataKeys: Array.isArray(m && m.dataKeys) ? m.dataKeys.filter(Boolean) : [],
                    aggregateMode: AGGREGATE_MODES.includes(m && m.aggregateMode) ? m.aggregateMode : 'avg',
                    unit: m && m.unit !== undefined ? String(m.unit) : '',
                    decimals: toSafeDecimals(m && m.decimals, 1),
                    value: m && m.value !== undefined ? String(m.value) : '',
                }))
                : [],
            activeAlarm: Boolean(pin && pin.activeAlarm),
        }))
        : defaultPins;

    const legendItems = Array.isArray(raw.legendItems)
        ? raw.legendItems.map((it, idx) => ({
            id: (it && it.id) || `lg_${idx + 1}`,
            label: it && it.label !== undefined ? String(it.label) : '',
            color: (it && it.color) || '#47DCFF',
        })).filter((it) => it.label)
        : [];

    const zoneTabs = Array.isArray(raw.zoneTabs) && raw.zoneTabs.length > 0
        ? raw.zoneTabs.map((z, idx) => ({
            id: (z && z.id) || `zt_${idx + 1}`,
            zone: z && z.zone !== undefined ? String(z.zone) : '',
            label: z && z.label !== undefined ? String(z.label) : String((z && z.zone) || ''),
        }))
        : [];

    return {
        ...(raw.title !== undefined ? { title: String(raw.title) } : {}),
        ...(raw.templateDevice ? { templateDevice: String(raw.templateDevice) } : {}),
        mapImage: raw.mapImage ? String(raw.mapImage) : '',
        showZoneFilter: raw.showZoneFilter !== false,
        showLegend: raw.showLegend !== false,
        allZonesLabel: raw.allZonesLabel !== undefined ? String(raw.allZonesLabel) : '',
        footerNote: raw.footerNote !== undefined ? String(raw.footerNote) : '',
        bgColor: raw.bgColor || 'rgba(8, 22, 64, 0.86)',
        borderColor: raw.borderColor || 'rgba(71, 220, 255, 0.28)',
        alarmColor: raw.alarmColor || '#FF5C72',
        normalColor: raw.normalColor || '#34E5B8',
        zoneTabs,
        legendItems,
        pins,
    };
};

export const roundSpatialPercent = (value, min, max) => {
    const num = Number(value);
    const safe = Number.isFinite(num) ? num : 50;
    const clamped = Math.max(min, Math.min(max, safe));
    return Math.round(clamped * 2) / 2;
};

export const moveSpatialZonePin = (config, pinId, nextXPercent, nextYPercent) => {
    const cfg = normalizeSpatialZoneMapConfig(config);
    const xPercent = roundSpatialPercent(nextXPercent, 4, 96);
    const yPercent = roundSpatialPercent(nextYPercent, 6, 94);
    return {
        ...cfg,
        pins: cfg.pins.map((pin) => (
            pin.id === pinId
                ? { ...pin, xPercent, yPercent }
                : pin
        )),
    };
};

export const cloneSpatialZonePin = (pin, existingPins = [], overridePos = null) => {
    const src = pin && typeof pin === 'object' ? pin : {};
    const stamp = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const baseTitle = String(src.title || 'Pin').replace(/\s*\(\d+\)\s*$/, '').trim() || 'Pin';
    const existingTitles = new Set((Array.isArray(existingPins) ? existingPins : []).map((p) => String((p && p.title) || '')));
    let copyIdx = 2;
    let nextTitle = `${baseTitle} (${copyIdx})`;
    while (existingTitles.has(nextTitle) && copyIdx < 99) {
        copyIdx += 1;
        nextTitle = `${baseTitle} (${copyIdx})`;
    }

    const srcX = Number.isFinite(Number(src.xPercent)) ? Number(src.xPercent) : 50;
    const srcY = Number.isFinite(Number(src.yPercent)) ? Number(src.yPercent) : 50;
    const defaultX = srcX > 88 ? srcX - 6 : srcX + 4;
    const defaultY = srcY > 86 ? srcY - 6 : srcY + 4;
    const xPercent = roundSpatialPercent(overridePos && overridePos.xPercent !== undefined ? overridePos.xPercent : defaultX, 4, 96);
    const yPercent = roundSpatialPercent(overridePos && overridePos.yPercent !== undefined ? overridePos.yPercent : defaultY, 6, 94);

    const clonedMetrics = Array.isArray(src.metrics) && src.metrics.length > 0
        ? src.metrics.map((m, mi) => ({
            id: `pm_${stamp}_${mi}`,
            templatePoint: m && m.templatePoint ? String(m.templatePoint) : '',
            dataKey: m && m.dataKey ? JSON.parse(JSON.stringify(m.dataKey)) : null,
            dataKeys: Array.isArray(m && m.dataKeys) ? JSON.parse(JSON.stringify(m.dataKeys)) : [],
            aggregateMode: (m && m.aggregateMode) || 'avg',
            unit: m && m.unit !== undefined ? String(m.unit) : '',
            decimals: toSafeDecimals(m && m.decimals, 1),
            value: m && m.value !== undefined ? String(m.value) : '',
        }))
        : [{
            id: `pm_${stamp}_0`,
            templatePoint: '',
            dataKey: null,
            dataKeys: [],
            aggregateMode: 'avg',
            unit: '',
            decimals: 1,
            value: '',
        }];

    return {
        id: `pin_${stamp}`,
        zone: src.zone !== undefined ? String(src.zone) : 'Zone A',
        zoneColor: src.zoneColor || '#47DCFF',
        title: nextTitle,
        xPercent,
        yPercent,
        sampleValue: src.sampleValue !== undefined ? String(src.sampleValue) : '--',
        valueTemplate: src.valueTemplate !== undefined ? String(src.valueTemplate) : '{0}',
        metrics: clonedMetrics,
        activeAlarm: false,
    };
};

export const duplicateSpatialZonePinInConfig = (config, pinIdx, overridePos = null) => {
    const cfg = normalizeSpatialZoneMapConfig(config);
    if (pinIdx < 0 || pinIdx >= cfg.pins.length) return cfg;
    const cloned = cloneSpatialZonePin(cfg.pins[pinIdx], cfg.pins, overridePos);
    const nextPins = cfg.pins.slice();
    nextPins.splice(pinIdx + 1, 0, cloned);
    return {
        ...cfg,
        pins: nextPins,
    };
};

// Preview resolver for all V6 widgets: strictly DCIM live-alarm driven (zero fake local alarms)
export const resolveV6IndustrialWidgetPreview = (cls, shapeProps, mAttrs, bindings, readPointValue, readRaw, alarmData) => {
    if (cls === 'dualArcGauge') {
        const cfg = normalizeDualArcGaugeConfig(mAttrs.dualArcGauge);
        const resolveDial = (dial) => {
            const keys = dial.dataKeys.length > 0 ? dial.dataKeys : (dial.dataKey ? [dial.dataKey] : []);
            if (keys.length > 0) {
                const vals = keys.map((k) => readPointValue(k));
                const raws = keys.map((k) => readRaw(k));
                const agg = computeAggregateValue(vals, dial.aggregateMode, '1', raws);
                const num = parseNumericCandidate(agg);
                if (num !== null) {
                    dial.value = num;
                    dial.displayValue = num.toFixed(dial.decimals);
                } else {
                    dial.value = dial.min;
                    dial.displayValue = '--';
                }
            }
            dial.activeAlarm = hasBindingLiveAlarm(keys, alarmData);
            return dial;
        };
        cfg.left = resolveDial(cfg.left);
        cfg.right = resolveDial(cfg.right);
        if (cfg.footerDataKey) {
            const rawFooter = readPointValue(cfg.footerDataKey);
            const fmt = formatDataTextValue(rawFooter, { suffix: cfg.footerUnit, decimals: 1, emptyText: '--' });
            cfg.footerDisplayValue = fmt.text;
        }
        mAttrs.dualArcGauge = cfg;
        return shapeProps;
    }

    if (cls === 'comboBarLine') {
        const cfg = normalizeComboBarLineConfig(mAttrs.comboBarLine);
        cfg.items = cfg.items.map((item) => {
            const next = { ...item };
            if (item.barDataKey) {
                const v = readPointValue(item.barDataKey);
                const num = parseNumericCandidate(v);
                if (num !== null) {
                    next.barValue = num;
                    next.barDisplayValue = `${num.toFixed(cfg.barDecimals)}${cfg.barUnit}`;
                } else {
                    next.barValue = cfg.barMin;
                    next.barDisplayValue = '--';
                }
            }
            if (item.lineDataKey) {
                const v = readPointValue(item.lineDataKey);
                const num = parseNumericCandidate(v);
                if (num !== null) {
                    next.lineValue = num;
                    next.lineDisplayValue = `${num.toFixed(cfg.lineDecimals)}${cfg.lineUnit}`;
                } else {
                    next.lineValue = cfg.lineMin;
                    next.lineDisplayValue = '--';
                }
            }
            // Alarm status strictly from DCIM live alarms
            next.activeAlarm = hasBindingLiveAlarm([item.barDataKey, item.lineDataKey].filter(Boolean), alarmData);
            return next;
        });
        mAttrs.comboBarLine = cfg;
        return shapeProps;
    }

    if (cls === 'envRadarCard') {
        const cfg = normalizeEnvRadarCardConfig(mAttrs.envRadarCard);
        cfg.axes = cfg.axes.map((ax) => {
            const next = { ...ax };
            const keys = ax.dataKey ? [ax.dataKey] : [];
            if (ax.dataKey) {
                const rawVal = readPointValue(ax.dataKey);
                const num = parseNumericCandidate(rawVal);
                if (num !== null) {
                    next.liveValue = num;
                    next.liveDisplayValue = formatDataTextValue(num, {
                        suffix: ax.unit || '',
                        decimals: ax.decimals !== undefined ? ax.decimals : 1,
                        emptyText: '--',
                    }).text;
                } else if (rawVal !== null && rawVal !== undefined && String(rawVal).trim() !== '') {
                    next.liveDisplayValue = String(rawVal).trim();
                }
            }
            // Rule #15: axis score and alarm state drop strictly on DCIM live alarms
            next.activeAlarm = hasBindingLiveAlarm(keys, alarmData);
            if (next.activeAlarm) {
                next.score = ax.alarmScore;
            }
            return next;
        });
        mAttrs.envRadarCard = cfg;
        return shapeProps;
    }

    if (cls === 'spatialZoneMap') {
        const cfg = normalizeSpatialZoneMapConfig(mAttrs.spatialZoneMap);
        cfg.pins = cfg.pins.map((pin) => {
            const next = { ...pin };
            const allKeys = [];
            const formattedValues = pin.metrics.map((m) => {
                const mKeys = Array.isArray(m.dataKeys) && m.dataKeys.length > 0
                    ? m.dataKeys.filter(Boolean)
                    : (m.dataKey ? [m.dataKey] : []);
                mKeys.forEach((k) => allKeys.push(k));
                if (mKeys.length > 1) {
                    const vals = mKeys.map((k) => readPointValue(k));
                    const raws = mKeys.map((k) => readRaw(k));
                    const agg = computeAggregateValue(vals, m.aggregateMode || 'avg', '1', raws);
                    return {
                        bound: true,
                        text: formatDataTextValue(agg, {
                            suffix: m.unit,
                            decimals: m.decimals,
                            emptyText: '--',
                        }).text,
                    };
                }
                if (mKeys.length === 1) {
                    const rawVal = readPointValue(mKeys[0]);
                    return {
                        bound: true,
                        text: formatDataTextValue(rawVal, {
                            suffix: m.unit,
                            decimals: m.decimals,
                            emptyText: '--',
                        }).text,
                    };
                }
                let fallback = m.value || '--';
                if (m.unit && fallback !== '--' && !fallback.includes(m.unit)) {
                    fallback = `${fallback}${m.unit}`;
                }
                return { bound: false, text: fallback };
            });

            next.activeAlarm = hasBindingLiveAlarm(allKeys, alarmData);
            if (allKeys.length > 0) {
                const rawTpl = typeof pin.valueTemplate === 'string' ? pin.valueTemplate.trim() : '';
                if (!rawTpl) {
                    next.displayValue = formattedValues.map((fv) => fv.text).join(' \u00b7 ');
                } else {
                    let tpl = rawTpl;
                    const unreferencedBound = [];
                    formattedValues.forEach((fv, idx) => {
                        const token = `{${idx}}`;
                        if (tpl.indexOf(token) >= 0) {
                            tpl = tpl.split(token).join(fv.text);
                        } else if (fv.bound) {
                            unreferencedBound.push(fv.text);
                        }
                    });
                    next.displayValue = unreferencedBound.length > 0
                        ? `${tpl} \u00b7 ${unreferencedBound.join(' \u00b7 ')}`
                        : tpl;
                }
            }
            return next;
        });
        mAttrs.spatialZoneMap = cfg;
        return shapeProps;
    }

    return shapeProps;
};

export const collectV6IndustrialWidgetBindings = (firstChild, mAttrs) => {
    const bindings = [];
    if (!firstChild || !mAttrs) return bindings;
    const cls = firstChild.className;
    if (cls === 'dualArcGauge' && mAttrs.dualArcGauge) {
        const c = mAttrs.dualArcGauge;
        ['left', 'right'].forEach((side) => {
            const d = c[side];
            if (!d) return;
            if (d.dataKey) bindings.push(d.dataKey);
            if (Array.isArray(d.dataKeys)) d.dataKeys.forEach((k) => { if (k) bindings.push(k); });
        });
        if (c.footerDataKey) bindings.push(c.footerDataKey);
    }
    if (cls === 'comboBarLine' && mAttrs.comboBarLine && Array.isArray(mAttrs.comboBarLine.items)) {
        mAttrs.comboBarLine.items.forEach((it) => {
            if (!it) return;
            if (it.barDataKey) bindings.push(it.barDataKey);
            if (it.lineDataKey) bindings.push(it.lineDataKey);
        });
    }
    if (cls === 'envRadarCard' && mAttrs.envRadarCard && Array.isArray(mAttrs.envRadarCard.axes)) {
        mAttrs.envRadarCard.axes.forEach((ax) => {
            if (ax && ax.dataKey) bindings.push(ax.dataKey);
        });
    }
    if (cls === 'spatialZoneMap' && mAttrs.spatialZoneMap && Array.isArray(mAttrs.spatialZoneMap.pins)) {
        mAttrs.spatialZoneMap.pins.forEach((pin) => {
            if (!pin || !Array.isArray(pin.metrics)) return;
            pin.metrics.forEach((m) => {
                if (!m) return;
                if (m.dataKey) bindings.push(m.dataKey);
                if (Array.isArray(m.dataKeys)) {
                    m.dataKeys.forEach((k) => { if (k) bindings.push(k); });
                }
            });
        });
    }
    return bindings;
};
