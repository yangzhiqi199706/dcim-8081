import { resolveLocation } from './locatingRope';
import { powerBindings } from './operations/powerConfig';
import { ropeState } from './leakRope';
import {
    AGGREGATE_MODES,
    RULE_OPERATORS,
    computeAggregateDetail,
    computeAggregateValue,
    evaluateOperator,
    formatDataTextValue,
    matchWhereRule,
    parseNumericCandidate,
} from './dataEnhancements';
import { t } from '../i18n';
import { hasBindingLiveAlarm } from './alarmListScope';
import {
    NAV_BAR_ICONS,
    V5_INDUSTRIAL_WIDGET_CLASSES,
    V5_INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES,
    aggregateAlarmSummary,
    collectV5IndustrialWidgetBindings,
    normalizeAlarmSummaryBarConfig,
    normalizeEnvSensorStripConfig,
    normalizeLeakDetectorBarConfig,
    normalizeNavBarConfig,
    normalizePueGaugeCardConfig,
    normalizeTrendKpiCardConfig,
    resolveV5IndustrialWidgetPreview,
} from './industrialWidgetsV5';
import {
    V6_INDUSTRIAL_WIDGET_CLASSES,
    V6_INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES,
    collectV6IndustrialWidgetBindings,
    normalizeComboBarLineConfig,
    normalizeDualArcGaugeConfig,
    normalizeEnvRadarCardConfig,
    normalizeSpatialZoneMapConfig,
    resolveV6IndustrialWidgetPreview,
} from './industrialWidgetsV6';

export {
    NAV_BAR_ICONS,
    V5_INDUSTRIAL_WIDGET_CLASSES,
    V6_INDUSTRIAL_WIDGET_CLASSES,
    aggregateAlarmSummary,
    normalizeAlarmSummaryBarConfig,
    normalizeComboBarLineConfig,
    normalizeDualArcGaugeConfig,
    normalizeEnvRadarCardConfig,
    normalizeEnvSensorStripConfig,
    normalizeLeakDetectorBarConfig,
    normalizeNavBarConfig,
    normalizePueGaugeCardConfig,
    normalizeSpatialZoneMapConfig,
    normalizeTrendKpiCardConfig,
};

export const INDUSTRIAL_WIDGET_CLASSES = [
    'leakRope',
    'flowLine',
    'dataMatrix',
    'signalGrid',
    'kpiCard',
    'progressBar',
    'headerBar',
    'panelCard',
    'cellArray',
    'deviceCard',
    'topoNode',
    'tabPanel',
    ...V5_INDUSTRIAL_WIDGET_CLASSES,
    ...V6_INDUSTRIAL_WIDGET_CLASSES,
];

export const INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES = new Set([
    'cellArray',
    'tabPanel',
    'signalGrid',
    'dataMatrix',
    ...V5_INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES,
    ...V6_INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES,
]);

export const isIndustrialWidgetClass = (className) => INDUSTRIAL_WIDGET_CLASSES.includes(className);

export const TECH_BG_PREFIX = 'techbg:';

export const DEFAULT_CANVAS_TECH_BG = {
    mode: 'radial',
    startColor: '#142C6E',
    midColor: '#0B1948',
    endColor: '#050C28',
    angle: 135,
    gridEnabled: true,
    gridSize: 48,
    gridColor: '#5B95F0',
    gridOpacity: 0.1,
    crosshairEnabled: true,
};

export const isTechCanvasBackground = (value) => typeof value === 'string' && value.startsWith(TECH_BG_PREFIX);

export const parseCanvasTechBackground = (value) => {
    if (!isTechCanvasBackground(value)) return null;
    try {
        const parsed = JSON.parse(value.slice(TECH_BG_PREFIX.length));
        return {
            ...DEFAULT_CANVAS_TECH_BG,
            ...(parsed && typeof parsed === 'object' ? parsed : {}),
            gridSize: Math.max(16, Math.min(200, Number(parsed && parsed.gridSize) || DEFAULT_CANVAS_TECH_BG.gridSize)),
            gridOpacity: Math.max(0, Math.min(1, Number.isFinite(Number(parsed && parsed.gridOpacity)) ? Number(parsed.gridOpacity) : DEFAULT_CANVAS_TECH_BG.gridOpacity)),
            angle: Number.isFinite(Number(parsed && parsed.angle)) ? Number(parsed.angle) : DEFAULT_CANVAS_TECH_BG.angle,
        };
    } catch (error) {
        return { ...DEFAULT_CANVAS_TECH_BG };
    }
};

export const serializeCanvasTechBackground = (config) => (
    `${TECH_BG_PREFIX}${JSON.stringify({ ...DEFAULT_CANVAS_TECH_BG, ...(config || {}) })}`
);

export const buildTechBackgroundSvgDataUri = (config, width = 1920, height = 1080) => {
    const cfg = { ...DEFAULT_CANVAS_TECH_BG, ...(config || {}) };
    const safeW = Math.max(100, Number(width) || 1920);
    const safeH = Math.max(100, Number(height) || 1080);
    const rad = ((Number(cfg.angle) || 135) * Math.PI) / 180;
    const x2 = (0.5 + 0.5 * Math.cos(rad)).toFixed(3);
    const y2 = (0.5 + 0.5 * Math.sin(rad)).toFixed(3);
    const x1 = (1 - Number(x2)).toFixed(3);
    const y1 = (1 - Number(y2)).toFixed(3);
    const gradDef = cfg.mode === 'linear'
        ? `<linearGradient id="bgMain" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0%" stop-color="${cfg.startColor}"/><stop offset="50%" stop-color="${cfg.midColor}"/><stop offset="100%" stop-color="${cfg.endColor}"/></linearGradient>`
        : `<radialGradient id="bgMain" cx="50%" cy="18%" r="80%"><stop offset="0%" stop-color="${cfg.startColor}"/><stop offset="45%" stop-color="${cfg.midColor}"/><stop offset="100%" stop-color="${cfg.endColor}"/></radialGradient>`;
    const gs = Math.max(16, Math.min(200, Number(cfg.gridSize) || 48));
    const gridDef = cfg.gridEnabled
        ? `<pattern id="techGrid" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><path d="M ${gs} 0 L 0 0 0 ${gs}" fill="none" stroke="${cfg.gridColor}" stroke-opacity="${cfg.gridOpacity}" stroke-width="1"/>${cfg.crosshairEnabled ? `<path d="M 0 0 L 6 0 M 0 0 L 0 6" fill="none" stroke="${cfg.gridColor}" stroke-opacity="${Math.min(1, cfg.gridOpacity * 2.4)}" stroke-width="1"/>` : ''}</pattern>`
        : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${safeW}" height="${safeH}" viewBox="0 0 ${safeW} ${safeH}"><defs>${gradDef}${gridDef}</defs><rect width="${safeW}" height="${safeH}" fill="url(#bgMain)"/>${cfg.gridEnabled ? `<rect width="${safeW}" height="${safeH}" fill="url(#techGrid)"/>` : ''}</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export const normalizeRectStyle = (style) => {
    const src = style && typeof style === 'object' ? style : {};
    return {
        gradientEnabled: Boolean(src.gradientEnabled),
        gradientType: src.gradientType === 'radial' ? 'radial' : 'linear',
        gradientStart: src.gradientStart || '#10245C',
        gradientEnd: src.gradientEnd || '#091538',
        gradientAngle: Number.isFinite(Number(src.gradientAngle)) ? Number(src.gradientAngle) : 180,
        accentPosition: ['none', 'top', 'left', 'bottom'].includes(src.accentPosition) ? src.accentPosition : 'none',
        accentColor: src.accentColor || '#47DCFF',
        accentSize: Math.max(1, Math.min(16, Number(src.accentSize) || 2)),
        techCorners: Boolean(src.techCorners),
        cornerColor: src.cornerColor || '#47DCFF',
        glowColor: src.glowColor || '',
    };
};

export const hasEnhancedRectStyle = (style) => {
    if (!style || typeof style !== 'object') return false;
    return Boolean(style.gradientEnabled || (style.accentPosition && style.accentPosition !== 'none') || style.techCorners || style.glowColor);
};

// 1. FlowLine (P1)
export const FLOW_PATH_PRESETS = ['horizontal', 'vertical', 'lRightDown', 'lDownRight', 'zHorizontal', 'zVertical', 'custom'];

export const normalizeFlowLineConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    return {
        pathPreset: FLOW_PATH_PRESETS.includes(src.pathPreset) ? src.pathPreset : 'horizontal',
        customPoints: typeof src.customPoints === 'string' ? src.customPoints : '',
        strokeWidth: Math.max(1, Math.min(20, Number(src.strokeWidth) || 4)),
        activeColor: src.activeColor || '#34E5B8',
        inactiveColor: src.inactiveColor || '#2C4375',
        arrowMode: ['none', 'end', 'start', 'both'].includes(src.arrowMode) ? src.arrowMode : 'end',
        animated: src.animated !== false,
        flowSpeed: Math.max(0.4, Math.min(6, Number(src.flowSpeed) || 1.6)),
        dashLength: Math.max(4, Math.min(32, Number(src.dashLength) || 12)),
        dashGap: Math.max(4, Math.min(32, Number(src.dashGap) || 8)),
        defaultActive: src.defaultActive !== false,
        reverse: Boolean(src.reverse),
        logicMode: src.logicMode === 'all' ? 'all' : 'any',
        templatePoints: Array.isArray(src.templatePoints) ? src.templatePoints : [],
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        rules: Array.isArray(src.rules) ? src.rules.map((r, idx) => ({
            id: r.id || `fl_${idx + 1}`,
            pointIndex: Math.max(0, Number(r.pointIndex) || 0),
            operator: RULE_OPERATORS.includes(r.operator) ? r.operator : 'eq',
            value: r.value === undefined || r.value === null ? '3' : String(r.value),
            maxValue: r.maxValue === undefined || r.maxValue === null ? '' : String(r.maxValue),
            color: r.color || '#34E5B8',
            active: r.active !== false,
            reverse: Boolean(r.reverse),
            blink: Boolean(r.blink),
        })) : [
            { id: 'fl_1', pointIndex: 0, operator: 'eq', value: '3', maxValue: '', color: '#34E5B8', active: true, reverse: false, blink: false },
            { id: 'fl_2', pointIndex: 0, operator: 'eq', value: '4', maxValue: '', color: '#F7B955', active: true, reverse: false, blink: false },
            { id: 'fl_3', pointIndex: 0, operator: 'eq', value: '5', maxValue: '', color: '#47DCFF', active: true, reverse: false, blink: false },
            { id: 'fl_4', pointIndex: 0, operator: 'eq', value: '2', maxValue: '', color: '#536A99', active: false, reverse: false, blink: false },
        ],
    };
};

export const buildFlowLinePoints = (config, width, height) => {
    const w = Math.max(20, Number(width) || 260);
    const h = Math.max(16, Number(height) || 40);
    const pad = Math.min(12, Math.max(4, (Number(config.strokeWidth) || 4) + 2));
    if (config.pathPreset === 'custom' && config.customPoints) {
        const pts = config.customPoints.split(';').map((pair) => {
            const [xStr, yStr] = pair.split(',').map((s) => Number(s.trim()));
            if (!Number.isFinite(xStr) || !Number.isFinite(yStr)) return null;
            return [xStr, yStr];
        }).filter(Boolean);
        if (pts.length >= 2) return pts;
    }
    switch (config.pathPreset) {
        case 'vertical': return [[w / 2, pad], [w / 2, h - pad]];
        case 'lRightDown': return [[pad, pad], [w - pad, pad], [w - pad, h - pad]];
        case 'lDownRight': return [[pad, pad], [pad, h - pad], [w - pad, h - pad]];
        case 'zHorizontal': return [[pad, pad], [w / 2, pad], [w / 2, h - pad], [w - pad, h - pad]];
        case 'zVertical': return [[pad, pad], [pad, h / 2], [w - pad, h / 2], [w - pad, h - pad]];
        case 'horizontal':
        default:
            return [[pad, h / 2], [w - pad, h / 2]];
    }
};

export const resolveFlowLineRuntimeState = (config, pointValues) => {
    const cfg = normalizeFlowLineConfig(config);
    const values = Array.isArray(pointValues) ? pointValues : [];
    const hasValues = values.some((v) => v !== null && v !== undefined && String(v).trim() !== '');
    if (!hasValues || cfg.rules.length === 0) {
        return {
            active: cfg.defaultActive,
            color: cfg.defaultActive ? cfg.activeColor : cfg.inactiveColor,
            reverse: cfg.reverse,
            blink: false,
        };
    }
    if (cfg.logicMode === 'all') {
        const allMatch = cfg.rules.every((r) => evaluateOperator(values[r.pointIndex || 0], r.operator, r.value, r.maxValue));
        const lead = cfg.rules[0];
        return {
            active: allMatch ? lead.active : false,
            color: allMatch ? lead.color : cfg.inactiveColor,
            reverse: allMatch ? Boolean(lead.reverse) : cfg.reverse,
            blink: allMatch ? Boolean(lead.blink) : false,
        };
    }
    for (let i = 0; i < cfg.rules.length; i += 1) {
        const rule = cfg.rules[i];
        if (evaluateOperator(values[rule.pointIndex || 0], rule.operator, rule.value, rule.maxValue)) {
            return {
                active: rule.active,
                color: rule.active ? rule.color : (rule.color || cfg.inactiveColor),
                reverse: Boolean(rule.reverse),
                blink: Boolean(rule.blink),
            };
        }
    }
    return {
        active: false,
        color: cfg.inactiveColor,
        reverse: cfg.reverse,
        blink: false,
    };
};

// 2. DataMatrix (P1)
export const normalizeDataMatrixConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    const columns = Array.isArray(src.columns) && src.columns.length > 0
        ? src.columns.map((col, idx) => ({
            id: col.id || `col_${idx + 1}`,
            label: col.label || `C${idx + 1}`,
            ...(col && col.templateDevice ? { templateDevice: String(col.templateDevice) } : {}),
        }))
        : [
            { id: 'c1', label: 'L1' },
            { id: 'c2', label: 'L2' },
            { id: 'c3', label: 'L3' },
        ];
    const rowSource = Array.isArray(src.rows) && src.rows.length > 0
        ? src.rows
        : [
            {
                id: 'r1',
                label: 'Input V',
                cells: [
                    { id: 'r1_c1', templatePoint: '', dataKey: null, value: '220.4', unit: 'V', decimals: 1, color: '', thresholds: [] },
                    { id: 'r1_c2', templatePoint: '', dataKey: null, value: '221.1', unit: 'V', decimals: 1, color: '', thresholds: [] },
                    { id: 'r1_c3', templatePoint: '', dataKey: null, value: '219.8', unit: 'V', decimals: 1, color: '', thresholds: [] },
                ],
            },
            {
                id: 'r2',
                label: 'Output V',
                cells: [
                    { id: 'r2_c1', templatePoint: '', dataKey: null, value: '220.0', unit: 'V', decimals: 1, color: '', thresholds: [] },
                    { id: 'r2_c2', templatePoint: '', dataKey: null, value: '220.1', unit: 'V', decimals: 1, color: '', thresholds: [] },
                    { id: 'r2_c3', templatePoint: '', dataKey: null, value: '219.9', unit: 'V', decimals: 1, color: '', thresholds: [] },
                ],
            },
            {
                id: 'r3',
                label: 'Load %',
                cells: [
                    { id: 'r3_c1', templatePoint: '', dataKey: null, value: '42.5', unit: '%', decimals: 1, color: '', thresholds: [{ operator: 'gte', value: '80', color: '#F7B955' }] },
                    { id: 'r3_c2', templatePoint: '', dataKey: null, value: '44.0', unit: '%', decimals: 1, color: '', thresholds: [{ operator: 'gte', value: '80', color: '#F7B955' }] },
                    { id: 'r3_c3', templatePoint: '', dataKey: null, value: '41.2', unit: '%', decimals: 1, color: '', thresholds: [{ operator: 'gte', value: '80', color: '#F7B955' }] },
                ],
            },
        ];
    const rows = rowSource.map((row, rIdx) => ({
        ...(row.templateDevice ? { templateDevice: String(row.templateDevice) } : {}),
        id: row.id || `row_${rIdx + 1}`,
        label: row.label || `Row ${rIdx + 1}`,
        cells: columns.map((col, cIdx) => {
            const rawCell = Array.isArray(row.cells) ? row.cells[cIdx] : null;
            return {
                id: (rawCell && rawCell.id) || `${row.id || `r${rIdx + 1}`}_${col.id}`,
                ...(rawCell && rawCell.templateDevice ? { templateDevice: String(rawCell.templateDevice) } : {}),
                templatePoint: (rawCell && rawCell.templatePoint) || '',
                dataKey: (rawCell && rawCell.dataKey) || null,
                value: rawCell && rawCell.value !== undefined ? rawCell.value : '--',
                ...(rawCell && rawCell.displayValue !== undefined ? { displayValue: rawCell.displayValue } : {}),
                unit: (rawCell && rawCell.unit) || '',
                decimals: rawCell && rawCell.decimals !== undefined ? rawCell.decimals : 1,
                color: (rawCell && rawCell.color) || '',
                thresholds: Array.isArray(rawCell && rawCell.thresholds) ? rawCell.thresholds : [],
                where: Array.isArray(rawCell && rawCell.where) ? rawCell.where : [],
            };
        }),
    }));
    return {
        title: src.title || '',
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        ...(src.groupBy === 'column' || src.groupBy === 'row' ? { groupBy: src.groupBy } : {}),
        labelHeader: src.labelHeader || 'Item',
        headerBg: src.headerBg || '#122966',
        headerColor: src.headerColor || '#8FBEFF',
        bgColor: src.bgColor || '#0A1944',
        stripeColor: src.stripeColor || 'rgba(32, 68, 150, 0.24)',
        borderColor: src.borderColor || 'rgba(71, 220, 255, 0.24)',
        textColor: src.textColor || '#EAF4FF',
        labelColor: src.labelColor || '#9DBCE8',
        fontSize: Math.max(10, Math.min(24, Number(src.fontSize) || 13)),
        striped: src.striped !== false,
        compact: Boolean(src.compact),
        scrollable: Boolean(src.scrollable),
        columns,
        rows,
    };
};

// 3. SignalGrid (P1)
export const normalizeSignalGridConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    // Presets and saved rows must expose the same defaults on every edit.
    const rows = Array.isArray(src.items) && src.items.length > 0
        ? src.items
        : ['EPO', 'Mains Fail', 'Overload', 'Bypass Fault', 'Batt Low', 'Batt Temp'].map(label => ({ label }));
    const items = rows.map((item, idx) => ({
        ...(item.templateDevice ? { templateDevice: String(item.templateDevice) } : {}),
        id: item.id || `sig_${idx + 1}`,
        label: item.label || `Signal ${idx + 1}`,
        templatePoint: item.templatePoint || '',
        dataKey: item.dataKey || null,
        operator: RULE_OPERATORS.includes(item.operator) ? item.operator : 'eq',
        triggerValue: item.triggerValue === undefined || item.triggerValue === null ? '1' : String(item.triggerValue),
        normalText: item.normalText || 'OK',
        alarmText: item.alarmText || 'ALARM',
        ...(item.subTemplateDevice ? { subTemplateDevice: String(item.subTemplateDevice) } : {}),
        subTemplatePoint: item.subTemplatePoint || '',
        subDataKey: item.subDataKey || null,
        subUnit: item.subUnit || '',
        subValue: item.subValue === undefined ? '' : String(item.subValue),
        ...(item.subDisplayValue !== undefined ? { subDisplayValue: item.subDisplayValue } : {}),
        ...(item.currentValue !== undefined ? { currentValue: item.currentValue } : {}),
        activeAlarm: Boolean(item.activeAlarm),
    }));
    const semanticMode = src.semanticMode === 'running' ? 'running' : 'alarm';
    const isRunning = semanticMode === 'running';
    return {
        ...(src.title !== undefined ? { title: String(src.title) } : {}),
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        semanticMode,
        columns: Math.max(1, Math.min(8, Number(src.columns) || 3)),
        gap: Math.max(4, Math.min(24, Number(src.gap) || 8)),
        normalColor: src.normalColor || (isRunning ? '#6F8FC4' : '#34E5B8'),
        normalBg: src.normalBg || 'rgba(13, 30, 82, 0.88)',
        normalBorder: src.normalBorder || 'rgba(71, 220, 255, 0.25)',
        alarmColor: src.alarmColor || (isRunning ? '#34E5B8' : '#FF5C72'),
        alarmBg: src.alarmBg || (isRunning ? 'rgba(16, 62, 54, 0.55)' : 'rgba(128, 22, 42, 0.45)'),
        alarmBorder: src.alarmBorder || (isRunning ? '#34E5B8' : '#FF5C72'),
        textColor: src.textColor || '#DCEBFF',
        fontSize: Math.max(10, Math.min(20, Number(src.fontSize) || 12)),
        blinkOnAlarm: src.blinkOnAlarm !== undefined ? Boolean(src.blinkOnAlarm) : !isRunning,
        showStateText: src.showStateText !== false,
        showSummary: Boolean(src.showSummary),
        sortTriggeredFirst: Boolean(src.sortTriggeredFirst),
        items,
    };
};

// 4. KpiCard (P2)
export const KPI_THEMES = {
    cyan: { accent: '#47DCFF', bgStart: '#102763', bgEnd: '#09163B', border: 'rgba(71,220,255,0.36)', value: '#EAF7FF' },
    emerald: { accent: '#34E5B8', bgStart: '#0E2E52', bgEnd: '#081834', border: 'rgba(52,229,184,0.38)', value: '#E4FFF7' },
    blue: { accent: '#5A9CFF', bgStart: '#122866', bgEnd: '#0A173E', border: 'rgba(90,156,255,0.36)', value: '#EEF5FF' },
    amber: { accent: '#F7B955', bgStart: '#2A254E', bgEnd: '#101638', border: 'rgba(247,185,85,0.42)', value: '#FFF5E0' },
    rose: { accent: '#FF6B81', bgStart: '#341A46', bgEnd: '#131336', border: 'rgba(255,107,129,0.42)', value: '#FFE8EC' },
};

export const normalizeKpiCardConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    const theme = KPI_THEMES[src.theme] ? src.theme : 'cyan';
    return {
        theme,
        icon: ['bolt', 'battery', 'gauge', 'cpu', 'shield', 'activity', 'server', 'thermometer'].includes(src.icon) ? src.icon : 'bolt',
        title: src.title || 'KPI Metric',
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        value: src.value === undefined ? '64.2' : String(src.value),
        unit: src.unit === undefined ? '%' : String(src.unit),
        decimals: src.decimals === '' || src.decimals === null || src.decimals === undefined ? 1 : Math.max(0, Math.min(4, Number(src.decimals))),
        emptyText: src.emptyText || '--',
        aggregateMode: AGGREGATE_MODES.includes(src.aggregateMode) ? src.aggregateMode : 'single',
        showExtremeSource: src.showExtremeSource === true || src.showExtremeSource === 'on'
            ? 'on'
            : (src.showExtremeSource === false || src.showExtremeSource === 'off' ? 'off' : 'auto'),
        countTarget: src.countTarget === undefined ? '1' : String(src.countTarget),
        totalSuffix: typeof src.totalSuffix === 'string' ? src.totalSuffix : '',
        thresholds: Array.isArray(src.thresholds) ? src.thresholds : [],
        secondaryLabel: src.secondaryLabel || '',
        secondaryValue: src.secondaryValue === undefined ? '' : String(src.secondaryValue),
        secondaryUnit: src.secondaryUnit || '',
        secondaryDecimals: src.secondaryDecimals === '' || src.secondaryDecimals === null || src.secondaryDecimals === undefined
            ? 1
            : Math.max(0, Math.min(4, Number(src.secondaryDecimals))),
        secondaryWhere: Array.isArray(src.secondaryWhere) ? src.secondaryWhere : [],
        secondaryTemplatePoint: src.secondaryTemplatePoint || '',
        ...(src.secondaryTemplateDevice ? { secondaryTemplateDevice: String(src.secondaryTemplateDevice) } : {}),
        secondaryDataKey: src.secondaryDataKey || null,
        showTopBar: src.showTopBar !== false,
        valueColor: src.valueColor || '',
        ...(src.displayValue !== undefined ? { displayValue: src.displayValue } : {}),
        ...(src.secondaryDisplayValue !== undefined ? { secondaryDisplayValue: src.secondaryDisplayValue } : {}),
    };
};

// 5. ProgressBar (P2)
export const normalizeProgressBarConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    const minVal = Number.isFinite(Number(src.min)) ? Number(src.min) : 0;
    const maxCandidate = Number(src.max);
    const maxVal = Number.isFinite(maxCandidate) && maxCandidate > minVal ? maxCandidate : Math.max(100, minVal + 100);
    const rawVal = src.value === undefined ? 62 : (src.value === null || src.value === '' ? null : Number(src.value));
    return {
        orientation: src.orientation === 'vertical' ? 'vertical' : 'horizontal',
        variant: src.variant === 'segmented' ? 'segmented' : 'smooth',
        depthStyle: src.depthStyle === '3d' ? '3d' : 'flat',
        label: src.label || 'Load',
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        value: rawVal === null || Number.isFinite(rawVal) ? rawVal : null,
        min: minVal,
        max: maxVal,
        unit: src.unit === undefined ? '%' : String(src.unit),
        decimals: src.decimals === '' || src.decimals === null || src.decimals === undefined ? 1 : Math.max(0, Math.min(4, Number(src.decimals))),
        aggregateMode: AGGREGATE_MODES.includes(src.aggregateMode) ? src.aggregateMode : 'single',
        trackColor: src.trackColor || 'rgba(30, 58, 128, 0.55)',
        fillColor: src.fillColor || '#34E5B8',
        warnThreshold: Number.isFinite(Number(src.warnThreshold)) ? Number(src.warnThreshold) : 75,
        warnColor: src.warnColor || '#F7B955',
        dangerThreshold: Number.isFinite(Number(src.dangerThreshold)) ? Number(src.dangerThreshold) : 90,
        dangerColor: src.dangerColor || '#FF5C72',
        activeAlarm: src.activeAlarm === true,
        labelColor: src.labelColor || '#9DBCE8',
        valueColor: src.valueColor || '#EAF4FF',
        fontSize: Math.max(10, Math.min(22, Number(src.fontSize) || 13)),
        segments: Math.max(4, Math.min(30, Number(src.segments) || 12)),
        showValue: src.showValue !== false,
    };
};

export const resolveProgressBarMetrics = (config) => {
    const cfg = normalizeProgressBarConfig(config);
    const numVal = parseNumericCandidate(cfg.value);
    const ratio = numVal === null
        ? 0
        : Math.max(0, Math.min(1, (numVal - cfg.min) / Math.max(0.0001, cfg.max - cfg.min)));
    let barColor = cfg.fillColor;
    if (cfg.activeAlarm === true) {
        barColor = cfg.dangerColor;
    } else if (numVal !== null && numVal >= cfg.warnThreshold) {
        barColor = cfg.warnColor;
    }
    const formatted = formatDataTextValue(numVal, {
        suffix: cfg.unit,
        decimals: cfg.decimals,
        emptyText: '--',
    });
    return {
        ratio,
        percent: Math.round(ratio * 100),
        barColor,
        displayText: formatted.text,
    };
};

// 6. HeaderBar (P2)
export const HEADER_EMBLEMS = ['none', 'ups', 'ac', 'pdu', 'meter', 'battery', 'generator', 'overview'];

export const normalizeHeaderBarConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    return {
        skin: ['commandBridge', 'command', 'cyber', 'minimal'].includes(src.skin) ? src.skin : 'commandBridge',
        title: src.title || 'DCIM Monitoring Console',
        subtitle: src.subtitle || '',
        emblem: HEADER_EMBLEMS.includes(src.emblem) ? src.emblem : 'none',
        siteName: typeof src.siteName === 'string' ? src.siteName : '',
        deviceModel: typeof src.deviceModel === 'string' ? src.deviceModel : '',
        accentColor: src.accentColor || '#47DCFF',
        bgColor: src.bgColor || '#0B1D4E',
        textColor: src.textColor || '#F0F7FF',
        subtitleColor: src.subtitleColor || '#6DC4FF',
        fontSize: Math.max(14, Math.min(42, Number(src.fontSize) || 26)),
        showAccentGlow: src.showAccentGlow !== false,
    };
};

// 7. PanelCard (P2)
export const normalizePanelCardConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    return {
        skin: ['techTopBar', 'cornerBrackets', 'glassFrame'].includes(src.skin) ? src.skin : 'techTopBar',
        title: src.title || 'Panel Title',
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        subtitle: typeof src.subtitle === 'string' ? src.subtitle : '',
        headerBgColor: typeof src.headerBgColor === 'string' ? src.headerBgColor : '#122866',
        badgeText: src.badgeText || '',
        badgeColor: src.badgeColor || '#34E5B8',
        badgeTemplatePoint: src.badgeTemplatePoint || '',
        ...(src.badgeTemplateDevice ? { badgeTemplateDevice: String(src.badgeTemplateDevice) } : {}),
        badgeDataKey: src.badgeDataKey || null,
        badgeWhere: Array.isArray(src.badgeWhere) ? src.badgeWhere : [],
        accentColor: src.accentColor || '#47DCFF',
        bgColor: src.bgColor || '#0D1E52',
        bgColorEnd: src.bgColorEnd || '#081438',
        borderColor: src.borderColor || 'rgba(71, 220, 255, 0.3)',
        titleColor: src.titleColor || '#EAF4FF',
        titleFontSize: Math.max(11, Math.min(26, Number(src.titleFontSize) || 15)),
        showDivider: src.showDivider !== false,
        cornerRadius: Math.max(0, Math.min(24, Number(src.cornerRadius) || 8)),
    };
};

// 8. CellArray (V4 - high-density battery / PDU feeder array with drilldown)
export const normalizeCellArrayConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    const items = Array.isArray(src.items) && src.items.length > 0
        ? src.items.map((item, idx) => ({
            id: item.id || `cell_${idx + 1}`,
            code: item.code || String(idx + 1).padStart(2, '0') + '#',
            label: item.label || `Unit ${idx + 1}`,
            ...(item && item.templateDevice ? { templateDevice: String(item.templateDevice) } : {}),
            primaryLabel: item.primaryLabel || 'V',
            primaryValue: item.primaryValue === undefined ? '13.20' : String(item.primaryValue),
            primaryUnit: item.primaryUnit === undefined ? 'V' : String(item.primaryUnit),
            primaryDecimals: item.primaryDecimals === undefined ? 2 : Number(item.primaryDecimals),
            primaryTemplatePoint: item.primaryTemplatePoint || '',
            primaryDataKey: item.primaryDataKey || null,
            primaryThresholds: Array.isArray(item.primaryThresholds) ? item.primaryThresholds : [],
            secondaryLabel: item.secondaryLabel || 'R',
            secondaryValue: item.secondaryValue === undefined ? '4.2' : String(item.secondaryValue),
            secondaryUnit: item.secondaryUnit === undefined ? 'mΩ' : String(item.secondaryUnit),
            secondaryDecimals: item.secondaryDecimals === undefined ? 1 : Number(item.secondaryDecimals),
            secondaryTemplatePoint: item.secondaryTemplatePoint || '',
            secondaryDataKey: item.secondaryDataKey || null,
            secondaryThresholds: Array.isArray(item.secondaryThresholds) ? item.secondaryThresholds : [],
            statusTemplatePoint: item.statusTemplatePoint || '',
            statusDataKey: item.statusDataKey || null,
            statusOperator: RULE_OPERATORS.includes(item.statusOperator) ? item.statusOperator : 'eq',
            statusTriggerValue: item.statusTriggerValue === undefined ? '1' : String(item.statusTriggerValue),
            activeAlarm: Boolean(item.activeAlarm),
            ...(item.primaryDisplayValue !== undefined ? { primaryDisplayValue: item.primaryDisplayValue } : {}),
            ...(item.secondaryDisplayValue !== undefined ? { secondaryDisplayValue: item.secondaryDisplayValue } : {}),
            ...(item.primaryColor ? { primaryColor: item.primaryColor } : {}),
            ...(item.secondaryColor ? { secondaryColor: item.secondaryColor } : {}),
            extraMetrics: Array.isArray(item.extraMetrics) ? item.extraMetrics.map((m, mi) => ({
                id: m.id || `em_${mi + 1}`,
                label: m.label || `Metric ${mi + 1}`,
                value: m.value === undefined ? '--' : String(m.value),
                unit: m.unit || '',
                decimals: m.decimals === undefined ? 1 : Number(m.decimals),
                templatePoint: m.templatePoint || '',
                ...(m && m.templateDevice ? { templateDevice: String(m.templateDevice) } : {}),
                dataKey: m.dataKey || null,
                ...(m.displayValue !== undefined ? { displayValue: m.displayValue } : {}),
            })) : [],
        }))
        : Array.from({ length: 12 }).map((_, idx) => ({
            id: `cell_${idx + 1}`,
            code: String(idx + 1).padStart(2, '0') + '#',
            label: `Cell ${idx + 1}`,
            primaryLabel: 'Voltage',
            primaryValue: (13.18 + (idx % 4) * 0.04).toFixed(2),
            primaryUnit: 'V',
            primaryDecimals: 2,
            primaryTemplatePoint: '',
            primaryDataKey: null,
            primaryThresholds: [],
            secondaryLabel: 'Resistance',
            secondaryValue: (4.1 + (idx % 3) * 0.3).toFixed(1),
            secondaryUnit: 'mΩ',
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
        }));
    return {
        title: src.title || '',
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        columns: Math.max(2, Math.min(8, Number(src.columns) || 4)),
        pageSize: Math.max(4, Math.min(64, Number(src.pageSize) || 12)),
        showToolbar: src.showToolbar !== false,
        allowDrilldown: src.allowDrilldown !== false,
        ...(src.comparison ? { comparison: src.comparison } : {}),
        normalColor: src.normalColor || '#34E5B8',
        alarmColor: src.alarmColor || '#FF5C72',
        accentColor: src.accentColor || '#47DCFF',
        bgColor: src.bgColor || '#0A1944',
        items,
    };
};

// 9. DeviceCard (V4 - overview / cockpit device summary navigation card)
export const normalizeDeviceCardConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    const metrics = Array.isArray(src.metrics) && src.metrics.length > 0
        ? src.metrics.map((m, idx) => ({
            id: m.id || `dm_${idx + 1}`,
            label: m.label || `Metric ${idx + 1}`,
            value: m.value === undefined ? '--' : String(m.value),
            unit: m.unit || '',
            decimals: m.decimals === undefined ? 1 : Number(m.decimals),
            templatePoint: m.templatePoint || '',
            ...(m && m.templateDevice ? { templateDevice: String(m.templateDevice) } : {}),
            dataKey: m.dataKey || null,
            thresholds: Array.isArray(m.thresholds) ? m.thresholds : [],
            ...(m.displayValue !== undefined ? { displayValue: m.displayValue } : {}),
            ...(m.color ? { color: m.color } : {}),
        }))
        : [
            { id: 'dm_1', label: 'Load', value: '42.5', unit: '%', decimals: 1, templatePoint: '', dataKey: null, thresholds: [] },
            { id: 'dm_2', label: 'Power', value: '31.8', unit: 'kW', decimals: 1, templatePoint: '', dataKey: null, thresholds: [] },
            { id: 'dm_3', label: 'Battery', value: '98', unit: '%', decimals: 0, templatePoint: '', dataKey: null, thresholds: [] },
        ];
    return {
        deviceType: HEADER_EMBLEMS.includes(src.deviceType) ? src.deviceType : 'ups',
        title: src.title || '1# UPS',
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        subtitle: src.subtitle || 'Power Room A',
        statusText: src.statusText || 'ONLINE',
        statusColor: src.statusColor || '#34E5B8',
        statusTemplatePoint: src.statusTemplatePoint || '',
        statusDataKey: src.statusDataKey || null,
        statusWhere: Array.isArray(src.statusWhere) ? src.statusWhere : [],
        accentColor: src.accentColor || '#47DCFF',
        bgColor: src.bgColor || '#0D1E52',
        bgColorEnd: src.bgColorEnd || '#081438',
        borderColor: src.borderColor || 'rgba(71, 220, 255, 0.34)',
        actionLabel: src.actionLabel || 'Inspect >',
        metrics,
    };
};

// 10. TopoNode (V4 - lightweight topology equipment node)
export const TOPO_NODE_ICONS = ['mains', 'rectifier', 'inverter', 'bypass', 'battery', 'breaker', 'load', 'compressor', 'condenser', 'evaporator', 'fan', 'ats', 'meter'];

export const normalizeTopoNodeConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    const metrics = Array.isArray(src.metrics)
        ? src.metrics.map((m, idx) => ({
            id: m.id || `tn_${idx + 1}`,
            label: m.label || '',
            value: m.value === undefined ? '' : String(m.value),
            unit: m.unit || '',
            decimals: m.decimals === undefined ? 1 : Number(m.decimals),
            templatePoint: m.templatePoint || '',
            ...(m && m.templateDevice ? { templateDevice: String(m.templateDevice) } : {}),
            dataKey: m.dataKey || null,
            ...(m.displayValue !== undefined ? { displayValue: m.displayValue } : {}),
        }))
        : [
            { id: 'tn_1', label: 'V', value: '220.4', unit: 'V', decimals: 1, templatePoint: '', dataKey: null },
        ];
    return {
        icon: TOPO_NODE_ICONS.includes(src.icon) ? src.icon : 'inverter',
        title: src.title || 'Inverter',
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        statusText: src.statusText || 'RUN',
        statusColor: src.statusColor || '#34E5B8',
        statusTemplatePoint: src.statusTemplatePoint || '',
        statusDataKey: src.statusDataKey || null,
        statusWhere: Array.isArray(src.statusWhere) ? src.statusWhere : [],
        bgColor: src.bgColor || '#0D2259',
        borderColor: src.borderColor || '#38B6FF',
        activeBorderColor: src.activeBorderColor || '',
        blink: Boolean(src.blink),
        metrics,
    };
};

// 11. TabPanel (V4 - local in-card tabbed container)
export const normalizeTabPanelConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    const tabs = Array.isArray(src.tabs) && src.tabs.length > 0
        ? src.tabs.map((tab, idx) => ({
            id: tab.id || `tab_${idx + 1}`,
            label: tab.label || `Tab ${idx + 1}`,
            ...(tab && tab.templateDevice ? { templateDevice: String(tab.templateDevice) } : {}),
            mode: ['matrix', 'signals'].includes(tab.mode) ? tab.mode : 'matrix',
            matrixConfig: tab.mode === 'signals' ? null : normalizeDataMatrixConfig(tab.matrixConfig),
            signalConfig: tab.mode === 'signals' ? normalizeSignalGridConfig(tab.signalConfig) : null,
        }))
        : [
            {
                id: 'tab_1',
                label: 'Feeders A (1-12)',
                mode: 'matrix',
                matrixConfig: normalizeDataMatrixConfig({ compact: true, scrollable: true }),
                signalConfig: null,
            },
            {
                id: 'tab_2',
                label: 'Breakers Status',
                mode: 'signals',
                matrixConfig: null,
                signalConfig: normalizeSignalGridConfig({ columns: 3, showSummary: true }),
            },
        ];
    const activeTabIndex = Math.max(0, Math.min(tabs.length - 1, Number(src.activeTabIndex) || 0));
    return {
        title: src.title || '',
        ...(src.templateDevice ? { templateDevice: String(src.templateDevice) } : {}),
        accentColor: src.accentColor || '#47DCFF',
        bgColor: src.bgColor || '#0D1E52',
        borderColor: src.borderColor || 'rgba(71, 220, 255, 0.3)',
        activeTabIndex,
        tabs,
    };
};

// Resolve dynamic values for all industrial widgets inside PreviewDeal
export const resolveIndustrialWidgetPreview = (shapeProps, readPointValue, readRawPointValue, alarmData = null, readHistorySeries = null) => {
    const firstChild = shapeProps && shapeProps.moduleJson && Array.isArray(shapeProps.moduleJson.children)
        ? shapeProps.moduleJson.children[0]
        : null;
    if (!firstChild || !isIndustrialWidgetClass(firstChild.className)) return shapeProps;
    const mAttrs = shapeProps.moduleJson.attrs || {};
    const bindings = Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey : [];
    const cls = firstChild.className;
    const readRaw = (binding) => {
        if (typeof readRawPointValue === 'function') {
            const rawVal = readRawPointValue(binding);
            if (rawVal !== null && rawVal !== undefined && String(rawVal).trim() !== '') return rawVal;
        }
        return readPointValue(binding);
    };

    if (cls === 'leakRope') {
        const cfg = mAttrs.leakRope || {};
        if (cfg.sections === undefined) {
            mAttrs.ropeState = ropeState(cfg, bindings.map(readRaw));
            return shapeProps;
        }
        const status = bindings.find(b => b && b.ropeRole === 'status');
        const distance = bindings.find(b => b && b.ropeRole === 'distance');
        const raw = distance && !mAttrs.distanceUnavailable ? readRaw(distance) : null;
        mAttrs.ropeState = cfg.alarmMode
            ? (mAttrs.distanceAlarm === true ? 'wet' : mAttrs.distanceAlarm === false && raw != null && String(raw).trim() ? 'normal' : 'unknown')
            : ropeState(cfg, status ? [readRaw(status)] : []);
        mAttrs.ropeLocation = mAttrs.ropeState === 'wet' ? resolveLocation(cfg, raw) : null;
        return shapeProps;
    }

    if (cls === 'flowLine') {
        const cfg = normalizeFlowLineConfig(mAttrs.flowLine);
        const vals = bindings.map((b) => readRaw(b));
        const runtime = resolveFlowLineRuntimeState(cfg, vals);
        mAttrs.flowLineRuntime = runtime;
        return shapeProps;
    }

    const resolveMatrixCfg = (rawMatrix) => {
        const cfg = normalizeDataMatrixConfig(rawMatrix);
        cfg.rows = cfg.rows.map((row) => ({
            ...row,
            cells: row.cells.map((cell) => {
                if (!cell.dataKey) return cell;
                const displayVal = readPointValue(cell.dataKey);
                const rawVal = readRaw(cell.dataKey);
                const whereHit = Array.isArray(cell.where) && cell.where.length > 0 ? matchWhereRule(rawVal, cell.where, displayVal) : null;
                if (whereHit) {
                    return { ...cell, displayValue: whereHit.text, color: whereHit.color || cell.color };
                }
                const formatted = formatDataTextValue(displayVal, {
                    suffix: cell.unit,
                    decimals: cell.decimals,
                    emptyText: '--',
                    thresholds: cell.thresholds,
                });
                return {
                    ...cell,
                    displayValue: formatted.text,
                    color: formatted.color || cell.color,
                };
            }),
        }));
        return cfg;
    };

    const resolveSignalCfg = (rawSignal) => {
        const cfg = normalizeSignalGridConfig(rawSignal);
        const isRunningMode = cfg.semanticMode === 'running';
        cfg.items = cfg.items.map((item) => {
            const next = { ...item };
            if (item.dataKey) {
                const displayVal = readPointValue(item.dataKey);
                const rawVal = readRaw(item.dataKey);
                next.currentValue = displayVal;
                if (isRunningMode) {
                    next.activeAlarm = evaluateOperator(rawVal, item.operator, item.triggerValue)
                        || (displayVal !== rawVal && evaluateOperator(displayVal, item.operator, item.triggerValue));
                } else {
                    // Alarm status is driven strictly by linked DCIM live alarms, never by local frontend rules.
                    next.activeAlarm = hasBindingLiveAlarm([item.dataKey], alarmData);
                }
            } else if (!isRunningMode) {
                next.activeAlarm = false;
            }
            if (item.subDataKey) {
                const subRaw = readPointValue(item.subDataKey);
                next.subDisplayValue = formatDataTextValue(subRaw, { suffix: item.subUnit, decimals: 1, emptyText: '--' }).text;
            }
            return next;
        });
        return cfg;
    };

    if (cls === 'dataMatrix') {
        mAttrs.dataMatrix = resolveMatrixCfg(mAttrs.dataMatrix);
        return shapeProps;
    }

    if (cls === 'signalGrid') {
        mAttrs.signalGrid = resolveSignalCfg(mAttrs.signalGrid);
        return shapeProps;
    }

    if (cls === 'cellArray') {
        const cfg = normalizeCellArrayConfig(mAttrs.cellArray);
        cfg.items = cfg.items.map((item) => {
            const next = { ...item };
            const cellBindings = [
                item.statusDataKey,
                item.primaryDataKey,
                item.secondaryDataKey,
                ...(Array.isArray(item.extraMetrics) ? item.extraMetrics.map((m) => m && m.dataKey) : []),
            ].filter(Boolean);
            // Cell alarm status is determined exclusively by linked DCIM live alarms.
            next.activeAlarm = hasBindingLiveAlarm(cellBindings, alarmData);

            if (item.primaryDataKey) {
                const raw = readPointValue(item.primaryDataKey);
                const fmt = formatDataTextValue(raw, { suffix: item.primaryUnit, decimals: item.primaryDecimals, emptyText: '--' });
                next.primaryDisplayValue = fmt.text;
                next.primaryColor = next.activeAlarm ? cfg.alarmColor : undefined;
            }
            if (item.secondaryDataKey) {
                const raw = readPointValue(item.secondaryDataKey);
                const fmt = formatDataTextValue(raw, { suffix: item.secondaryUnit, decimals: item.secondaryDecimals, emptyText: '--' });
                next.secondaryDisplayValue = fmt.text;
                next.secondaryColor = undefined;
            }
            if (Array.isArray(item.extraMetrics) && item.extraMetrics.length > 0) {
                next.extraMetrics = item.extraMetrics.map((m) => {
                    if (!m.dataKey) return m;
                    const raw = readPointValue(m.dataKey);
                    return { ...m, displayValue: formatDataTextValue(raw, { suffix: m.unit, decimals: m.decimals, emptyText: '--' }).text };
                });
            }
            return next;
        });
        mAttrs.cellArray = cfg;
        return shapeProps;
    }

    if (cls === 'deviceCard') {
        const cfg = normalizeDeviceCardConfig(mAttrs.deviceCard);
        const statusBinding = cfg.statusDataKey || bindings[0];
        if (statusBinding) {
            const displayVal = readPointValue(statusBinding);
            const rawVal = readRaw(statusBinding);
            const hit = matchWhereRule(rawVal, cfg.statusWhere, displayVal);
            if (hit) {
                cfg.statusText = hit.text;
                if (hit.color) cfg.statusColor = hit.color;
            } else if (displayVal !== null && displayVal !== undefined && String(displayVal).trim() !== '') {
                cfg.statusText = String(displayVal);
            }
        }
        cfg.metrics = cfg.metrics.map((m) => {
            if (!m.dataKey) return m;
            const raw = readPointValue(m.dataKey);
            const fmt = formatDataTextValue(raw, { suffix: m.unit, decimals: m.decimals, emptyText: '--', thresholds: m.thresholds });
            return { ...m, displayValue: fmt.text, color: fmt.color || m.color };
        });
        mAttrs.deviceCard = cfg;
        return shapeProps;
    }

    if (cls === 'topoNode') {
        const cfg = normalizeTopoNodeConfig(mAttrs.topoNode);
        const statusBinding = cfg.statusDataKey || bindings[0];
        if (statusBinding) {
            const displayVal = readPointValue(statusBinding);
            const rawVal = readRaw(statusBinding);
            const hit = matchWhereRule(rawVal, cfg.statusWhere, displayVal);
            if (hit) {
                cfg.statusText = hit.text;
                if (hit.color) {
                    cfg.statusColor = hit.color;
                    cfg.activeBorderColor = hit.borderColor || hit.color;
                }
                cfg.blink = Boolean(hit.blink && hasBindingLiveAlarm([statusBinding].filter(Boolean), alarmData));
            } else if (displayVal !== null && displayVal !== undefined && String(displayVal).trim() !== '') {
                cfg.statusText = String(displayVal);
            }
        }
        cfg.metrics = cfg.metrics.map((m) => {
            if (!m.dataKey) return m;
            const raw = readPointValue(m.dataKey);
            return { ...m, displayValue: formatDataTextValue(raw, { suffix: m.unit, decimals: m.decimals, emptyText: '--' }).text };
        });
        mAttrs.topoNode = cfg;
        return shapeProps;
    }

    if (cls === 'tabPanel') {
        const cfg = normalizeTabPanelConfig(mAttrs.tabPanel);
        cfg.tabs = cfg.tabs.map((tab) => ({
            ...tab,
            matrixConfig: tab.mode === 'matrix' && tab.matrixConfig ? resolveMatrixCfg(tab.matrixConfig) : tab.matrixConfig,
            signalConfig: tab.mode === 'signals' && tab.signalConfig ? resolveSignalCfg(tab.signalConfig) : tab.signalConfig,
        }));
        mAttrs.tabPanel = cfg;
        return shapeProps;
    }

    const isSameBindingPoint = (left, right) => {
        if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
        const leftDev = String(left.key !== undefined ? left.key : (left.devkey !== undefined ? left.devkey : '')).trim();
        const rightDev = String(right.key !== undefined ? right.key : (right.devkey !== undefined ? right.devkey : '')).trim();
        const leftName = String(left.name || '').trim();
        const rightName = String(right.name || '').trim();
        if (!leftName || leftName !== rightName) return false;
        return !leftDev || !rightDev || leftDev === rightDev;
    };

    const resolveBindingDisplayLabel = (binding) => {
        if (!binding || typeof binding !== 'object') return '';
        if (typeof binding.alias === 'string' && binding.alias.trim()) return binding.alias.trim();
        if (typeof binding.name === 'string' && binding.name.trim()) return binding.name.trim();
        return '';
    };

    if (cls === 'kpiCard') {
        const cfg = normalizeKpiCardConfig(mAttrs.kpiCard);
        let aggDetail = null;
        if (bindings.length > 0) {
            const vals = bindings.map((b) => readPointValue(b));
            const rawVals = bindings.map((b) => readRaw(b));
            aggDetail = computeAggregateDetail(vals, cfg.aggregateMode, cfg.countTarget, rawVals);
            const agg = aggDetail.value;
            const rawAgg = computeAggregateValue(rawVals, cfg.aggregateMode, cfg.countTarget);
            const whereHit = matchWhereRule(rawAgg, mAttrs.where, agg);
            if (whereHit) {
                cfg.displayValue = whereHit.text;
                cfg.valueColor = whereHit.color || cfg.valueColor;
            } else {
                const formatted = formatDataTextValue(agg, {
                    suffix: cfg.unit,
                    decimals: cfg.decimals,
                    emptyText: cfg.emptyText,
                    thresholds: cfg.thresholds,
                });
                cfg.displayValue = cfg.totalSuffix ? `${formatted.text}${cfg.totalSuffix}` : formatted.text;
                cfg.valueColor = formatted.color || cfg.valueColor;
            }
        }
        const isExtremeMode = (cfg.aggregateMode === 'max' || cfg.aggregateMode === 'min') && bindings.length > 1;
        const useExtremeSource = isExtremeMode && (
            cfg.showExtremeSource === 'on'
            || (cfg.showExtremeSource === 'auto' && (!cfg.secondaryDataKey || bindings.some((b) => isSameBindingPoint(b, cfg.secondaryDataKey))))
        );
        if (useExtremeSource) {
            const defaultLabel = t(cfg.aggregateMode === 'max' ? 'industrialWidgets.maxSourceLabel' : 'industrialWidgets.minSourceLabel');
            cfg.secondaryLabel = cfg.showExtremeSource === 'on' && cfg.secondaryLabel ? cfg.secondaryLabel : defaultLabel;
            const winner = aggDetail && aggDetail.winnerIndex >= 0 ? bindings[aggDetail.winnerIndex] : null;
            cfg.secondaryDisplayValue = resolveBindingDisplayLabel(winner) || '--';
            cfg.secondaryFromAggregate = true;
        } else if (cfg.secondaryDataKey) {
            const secDisplay = readPointValue(cfg.secondaryDataKey);
            const secRaw = readRaw(cfg.secondaryDataKey);
            const secWhereHit = matchWhereRule(secRaw, cfg.secondaryWhere, secDisplay);
            if (secWhereHit) {
                cfg.secondaryDisplayValue = secWhereHit.text;
            } else {
                const secFmt = formatDataTextValue(secDisplay, {
                    suffix: cfg.secondaryUnit,
                    decimals: cfg.secondaryDecimals,
                    emptyText: '--',
                });
                cfg.secondaryDisplayValue = secFmt.text;
            }
        }
        mAttrs.kpiCard = cfg;
        return shapeProps;
    }

    if (cls === 'progressBar') {
        const cfg = normalizeProgressBarConfig(mAttrs.progressBar);
        cfg.activeAlarm = hasBindingLiveAlarm(bindings, alarmData);
        if (bindings.length > 0) {
            const vals = bindings.map((b) => readPointValue(b));
            const rawVals = bindings.map((b) => readRaw(b));
            const agg = computeAggregateValue(vals, cfg.aggregateMode, '1', rawVals);
            cfg.value = (agg !== null && agg !== undefined) ? agg : null;
        }
        mAttrs.progressBar = cfg;
        return shapeProps;
    }

    if (cls === 'panelCard') {
        const cfg = normalizePanelCardConfig(mAttrs.panelCard);
        const badgeBinding = cfg.badgeDataKey || bindings[0];
        if (badgeBinding) {
            const displayVal = readPointValue(badgeBinding);
            const rawVal = readRaw(badgeBinding);
            const whereHit = matchWhereRule(rawVal, cfg.badgeWhere, displayVal);
            if (whereHit) {
                cfg.badgeText = whereHit.text;
                if (whereHit.color) cfg.badgeColor = whereHit.color;
            } else if (displayVal !== null && displayVal !== undefined && String(displayVal).trim() !== '') {
                cfg.badgeText = String(displayVal);
            }
        }
        mAttrs.panelCard = cfg;
        return shapeProps;
    }

    if (V5_INDUSTRIAL_WIDGET_CLASSES.includes(cls)) {
        return resolveV5IndustrialWidgetPreview(cls, shapeProps, mAttrs, bindings, readPointValue, readRaw, alarmData, readHistorySeries);
    }

    if (V6_INDUSTRIAL_WIDGET_CLASSES.includes(cls)) {
        return resolveV6IndustrialWidgetPreview(cls, shapeProps, mAttrs, bindings, readPointValue, readRaw, alarmData);
    }

    return shapeProps;
};

export const collectIndustrialWidgetBindings = (shape) => {
    const moduleJson = shape && shape.moduleJson
        ? shape.moduleJson
        : (shape && shape.attrs ? shape.attrs.moduleJson : null);
    if (!moduleJson) return [];
    const mAttrs = moduleJson.attrs || {};
    const firstChild = Array.isArray(moduleJson.children) ? moduleJson.children[0] : null;
    if (!firstChild) return [];
    const bindings = [];
    if (firstChild.className === 'dataMatrix' && mAttrs.dataMatrix && Array.isArray(mAttrs.dataMatrix.rows)) {
        mAttrs.dataMatrix.rows.forEach((row) => {
            (row.cells || []).forEach((cell) => {
                if (cell && cell.dataKey) bindings.push(cell.dataKey);
            });
        });
    }
    if (firstChild.className === 'signalGrid' && mAttrs.signalGrid && Array.isArray(mAttrs.signalGrid.items)) {
        mAttrs.signalGrid.items.forEach((item) => {
            if (item && item.dataKey) bindings.push(item.dataKey);
            if (item && item.subDataKey) bindings.push(item.subDataKey);
        });
    }
    if (firstChild.className === 'cellArray' && mAttrs.cellArray && Array.isArray(mAttrs.cellArray.items)) {
        const comparison = mAttrs.cellArray.comparison;
        if (comparison && comparison.enabled && comparison.modeBinding) bindings.push(comparison.modeBinding);
        mAttrs.cellArray.items.forEach((item) => {
            if (!item) return;
            if (item.primaryDataKey) bindings.push(item.primaryDataKey);
            if (item.secondaryDataKey) bindings.push(item.secondaryDataKey);
            if (item.statusDataKey) bindings.push(item.statusDataKey);
            (item.extraMetrics || []).forEach((m) => { if (m && m.dataKey) bindings.push(m.dataKey); });
        });
    }
    if (firstChild.className === 'deviceCard' && mAttrs.deviceCard) {
        if (mAttrs.deviceCard.statusDataKey) bindings.push(mAttrs.deviceCard.statusDataKey);
        (mAttrs.deviceCard.metrics || []).forEach((m) => { if (m && m.dataKey) bindings.push(m.dataKey); });
    }
    if (firstChild.className === 'topoNode' && mAttrs.topoNode) {
        powerBindings(mAttrs.powerNode).forEach(binding => bindings.push(binding));
        if (mAttrs.topoNode.statusDataKey) bindings.push(mAttrs.topoNode.statusDataKey);
        (mAttrs.topoNode.metrics || []).forEach((m) => { if (m && m.dataKey) bindings.push(m.dataKey); });
    }
    if (firstChild.className === 'tabPanel' && mAttrs.tabPanel && Array.isArray(mAttrs.tabPanel.tabs)) {
        mAttrs.tabPanel.tabs.forEach((tab) => {
            if (tab && tab.matrixConfig && Array.isArray(tab.matrixConfig.rows)) {
                tab.matrixConfig.rows.forEach((r) => (r.cells || []).forEach((c) => { if (c && c.dataKey) bindings.push(c.dataKey); }));
            }
            if (tab && tab.signalConfig && Array.isArray(tab.signalConfig.items)) {
                tab.signalConfig.items.forEach((it) => {
                    if (it && it.dataKey) bindings.push(it.dataKey);
                    if (it && it.subDataKey) bindings.push(it.subDataKey);
                });
            }
        });
    }
    if (firstChild.className === 'kpiCard' && mAttrs.kpiCard && mAttrs.kpiCard.secondaryDataKey) {
        bindings.push(mAttrs.kpiCard.secondaryDataKey);
    }
    if (firstChild.className === 'panelCard' && mAttrs.panelCard && mAttrs.panelCard.badgeDataKey) {
        bindings.push(mAttrs.panelCard.badgeDataKey);
    }
    if (firstChild.className === 'Echart' && firstChild.attrs && firstChild.attrs.secondaryDataKey) {
        bindings.push(firstChild.attrs.secondaryDataKey);
    }
    const v5Bindings = collectV5IndustrialWidgetBindings(firstChild, mAttrs);
    if (v5Bindings.length) {
        bindings.push(...v5Bindings);
    }
    const v6Bindings = collectV6IndustrialWidgetBindings(firstChild, mAttrs);
    if (v6Bindings.length) {
        bindings.push(...v6Bindings);
    }
    return bindings;
};
