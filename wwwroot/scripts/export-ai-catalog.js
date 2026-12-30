'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASIC_COMPONENTS_PATH = path.join(ROOT, 'src', 'Page', 'Data', 'BasicComponents.json');
const ZH_DICT_PATH = path.join(ROOT, 'src', 'i18n', 'dictionaries', 'zh-CN.js');
const EN_DICT_PATH = path.join(ROOT, 'src', 'i18n', 'dictionaries', 'en-US.js');
const AUTO_DICT_PATH = path.join(ROOT, 'src', 'i18n', 'dictionaries', 'auto.js');

const DEFAULT_OUT_PATH = path.resolve(ROOT, '..', '..', 'AI8081', 'ai-component-catalog.json');

const loadDictionaryObject = (filePath) => {
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const transformed = raw
        .replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '')
        .replace(/export\s+default\s+([a-zA-Z0-9_]+)\s*;?/g, 'return $1;');
    const labels = {};
    for (const name of ['operations', 'blenderRoom']) {
        const source = fs.readFileSync(path.join(path.dirname(filePath), name + '.js'), 'utf8');
        new Function('exports', source.replace(/export const (\w+) =/g, 'exports.$1 ='))(labels);
    }
    const fn = new Function('auto', ...Object.keys(labels), transformed);
    return auto => fn(auto, ...Object.values(labels));
};

const loadLocales = () => {
    const autoRaw = fs.readFileSync(AUTO_DICT_PATH, 'utf8').replace(/^\uFEFF/, '');
    const autoMod = {};
    const autoTransformed = autoRaw
        .replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '')
        .replace(/export\s+const\s+([a-zA-Z0-9_]+)\s*=/g, 'exports.$1 =')
        .replace(/export\s+default\s+([a-zA-Z0-9_]+)\s*;?/g, 'exports.default = $1;');
    new Function('exports', autoTransformed)(autoMod);
    const autoRoot = autoMod.default || autoMod;
    const zhAuto = autoRoot['zh-CN'] || autoMod.autoZhCN || {};
    const enAuto = autoRoot['en-US'] || autoMod.autoEnUS || {};

    const zhFn = loadDictionaryObject(ZH_DICT_PATH);
    const enFn = loadDictionaryObject(EN_DICT_PATH);
    const zh = zhFn(zhAuto);
    const en = enFn(enAuto);
    return { zh, en, zhAuto, enAuto };
};

const lookupKey = (dict, autoDict, token) => {
    if (typeof token !== 'string' || !token.startsWith('__i18n__.')) return token || '';
    const keyPath = token.slice('__i18n__.'.length);
    if (keyPath.startsWith('auto.')) {
        const k = keyPath.slice('auto.'.length);
        if (autoDict && autoDict[k]) return autoDict[k];
    }
    const parts = keyPath.split('.');
    let cur = dict;
    for (let i = 0; i < parts.length; i += 1) {
        if (!cur || typeof cur !== 'object') return token;
        cur = cur[parts[i]];
    }
    return typeof cur === 'string' ? cur : token;
};

const SEMANTIC_META = {
    headerBar: {
        category: 'industrial',
        aiRole: 'page-header',
        interactive: false,
        liveDataSource: 'none',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'safe-as-background-in-v5-runtime',
        notes: 'Top banner with emblem, title and subtitle. Place at array index 0; v5 PreviewElement promotes curTime, buttonRect, fullSreen and vectors above it.',
    },
    panelCard: {
        category: 'industrial',
        aiRole: 'section-container',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.panelCard.badgeTemplatePoint'],
        layerSafety: 'safe-as-background-in-v5-runtime',
        notes: 'Section container with title bar and optional live status badge. Place before inner widgets in children array.',
    },
    kpiCard: {
        category: 'industrial',
        aiRole: 'kpi-metric',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.bindTemplatePoint', 'moduleJson.attrs.kpiCard.secondaryTemplatePoint'],
        layerSafety: 'foreground',
        notes: 'Single-metric industrial KPI card with icon, threshold colors, and secondary sub-metric.',
    },
    trendKpiCard: {
        category: 'industrial',
        aiRole: 'kpi-trend',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.bindTemplatePoint', 'moduleJson.attrs.trendKpiCard.secondaryTemplatePoint'],
        layerSafety: 'foreground',
        notes: 'AI-native V5 KPI card with inline offline SVG sparkline trend, min/max readout, and delta badge.',
    },
    navBar: {
        category: 'industrial',
        aiRole: 'navigation',
        interactive: true,
        liveDataSource: 'pageSwitch+protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.navBar.items[].badgeTemplatePoint'],
        layerSafety: 'foreground-interactive',
        notes: 'AI-native V5 horizontal dock/tab or vertical sidebar navigation with native page switching, current-page auto-highlight, and optional live badge counters.',
    },
    alarmSummaryBar: {
        category: 'industrial',
        aiRole: 'global-alarm',
        interactive: true,
        liveDataSource: 'alarmList',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground-interactive',
        notes: 'AI-native V5 real-time alarm counter strip (critical/major/minor/total + health pill) wired directly to GetAlarmListKey without manual dataKey setup.',
    },
    pueGaugeCard: {
        category: 'industrial',
        aiRole: 'energy-kpi',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: [
            'moduleJson.attrs.pueGaugeCard.pueTemplatePoint',
            'moduleJson.attrs.pueGaugeCard.itPowerTemplatePoint',
            'moduleJson.attrs.pueGaugeCard.coolingPowerTemplatePoint',
            'moduleJson.attrs.pueGaugeCard.powerLossTemplatePoint',
            'moduleJson.attrs.pueGaugeCard.yesterdayPueTemplatePoint',
        ],
        templateDevicePaths: [
            'moduleJson.attrs.pueGaugeCard.templateDevice',
            'moduleJson.attrs.pueGaugeCard.pueTemplateDevice',
            'moduleJson.attrs.pueGaugeCard.itPowerTemplateDevice',
            'moduleJson.attrs.pueGaugeCard.coolingPowerTemplateDevice',
            'moduleJson.attrs.pueGaugeCard.powerLossTemplateDevice',
            'moduleJson.attrs.pueGaugeCard.yesterdayPueTemplateDevice',
        ],
        layerSafety: 'foreground',
        notes: 'AI-native V5 radial PUE efficiency gauge with target delta pill and IT/Cooling/Power stacked breakdown bar.',
    },
    envSensorStrip: {
        category: 'industrial',
        aiRole: 'environment',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: [
            'moduleJson.attrs.envSensorStrip.zones[].tempTemplatePoint',
            'moduleJson.attrs.envSensorStrip.zones[].humTemplatePoint',
        ],
        templateDevicePaths: ['moduleJson.attrs.envSensorStrip.zones[].templateDevice'],
        layerSafety: 'foreground',
        notes: 'AI-native V5 multi-zone cold/hot aisle temperature & humidity monitoring strip with automatic delta-T calculation and threshold alarms.',
    },
    leakDetectorBar: {
        category: 'industrial',
        aiRole: 'security-environment',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: [
            'moduleJson.attrs.leakDetectorBar.statusTemplatePoint',
            'moduleJson.attrs.leakDetectorBar.distanceTemplatePoint',
            'moduleJson.attrs.leakDetectorBar.auxItems[].templatePoint',
        ],
        templateDevicePaths: [
            'moduleJson.attrs.leakDetectorBar.templateDevice',
            'moduleJson.attrs.leakDetectorBar.auxItems[].templateDevice',
        ],
        layerSafety: 'foreground',
        notes: 'AI-native V5 visual water-leak sensing rope bar with meter-accurate leak pin and optional smoke/door/skylight dry-contact pills.',
    },
    dataMatrix: {
        category: 'industrial',
        aiRole: 'telemetry-table',
        interactive: true,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.dataMatrix.rows[].cells[].templatePoint'],
        templateDevicePaths: [
            'moduleJson.attrs.dataMatrix.templateDevice',
            'moduleJson.attrs.dataMatrix.rows[].templateDevice',
            'moduleJson.attrs.dataMatrix.rows[].cells[].templateDevice',
        ],
        layerSafety: 'foreground',
        notes: 'Multi-column telemetry table (e.g. 3-phase L1/L2/L3 electrical parameters).',
    },
    signalGrid: {
        category: 'industrial',
        aiRole: 'status-grid',
        interactive: true,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.signalGrid.items[].templatePoint', 'moduleJson.attrs.signalGrid.items[].subTemplatePoint'],
        templateDevicePaths: ['moduleJson.attrs.signalGrid.items[].templateDevice', 'moduleJson.attrs.signalGrid.items[].subTemplateDevice'],
        layerSafety: 'foreground',
        notes: 'Multi-channel binary status/breaker/fault grid with optional sub-telemetry value.',
    },
    progressBar: {
        category: 'industrial',
        aiRole: 'load-bar',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.bindTemplatePoint'],
        layerSafety: 'foreground',
        notes: 'Horizontal load/capacity/SOC progress bar with threshold colors.',
    },
    cellArray: {
        category: 'industrial',
        aiRole: 'battery-or-feeder-grid',
        interactive: true,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: [
            'moduleJson.attrs.cellArray.items[].primaryTemplatePoint',
            'moduleJson.attrs.cellArray.items[].secondaryTemplatePoint',
            'moduleJson.attrs.cellArray.items[].statusTemplatePoint',
        ],
        templateDevicePaths: ['moduleJson.attrs.cellArray.items[].templateDevice'],
        layerSafety: 'foreground-interactive',
        notes: 'Paginated high-density cell array (e.g. 32-cell battery bank) with abnormal filter and click drilldown modal.',
    },
    deviceCard: {
        category: 'industrial',
        aiRole: 'device-summary',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.deviceCard.statusTemplatePoint', 'moduleJson.attrs.deviceCard.metrics[].templatePoint'],
        templateDevicePaths: ['moduleJson.attrs.deviceCard.templateDevice', 'moduleJson.attrs.deviceCard.metrics[].templateDevice'],
        layerSafety: 'foreground',
        notes: 'Compact device summary card with emblem, run state badge, and 2-6 metrics.',
    },
    flowLine: {
        category: 'industrial',
        aiRole: 'topology-connector',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.flowLine.templatePoints[]'],
        templateDevicePaths: ['moduleJson.attrs.flowLine.templateDevice'],
        layerSafety: 'foreground',
        notes: 'Animated SVG energy/air flow connector line driven by live power/state bindings.',
    },
    topoNode: {
        category: 'industrial',
        aiRole: 'topology-node',
        interactive: false,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.topoNode.statusTemplatePoint', 'moduleJson.attrs.topoNode.metrics[].templatePoint'],
        templateDevicePaths: ['moduleJson.attrs.topoNode.templateDevice', 'moduleJson.attrs.topoNode.metrics[].templateDevice'],
        layerSafety: 'foreground',
        notes: 'Power/cooling single-line topology node (mains, rectifier, inverter, compressor, load).',
    },
    tabPanel: {
        category: 'industrial',
        aiRole: 'tabbed-telemetry',
        interactive: true,
        liveDataSource: 'protocol',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.tabPanel.tabs[].matrixConfig', 'moduleJson.attrs.tabPanel.tabs[].signalConfig'],
        templateDevicePaths: ['moduleJson.attrs.tabPanel.tabs[].templateDevice'],
        layerSafety: 'foreground-interactive',
        notes: 'Interactive multi-tab panel switching between dataMatrix and signalGrid views.',
    },
    microModule3D: {
        category: 'asset',
        aiRole: 'digital-twin-3d',
        interactive: true,
        liveDataSource: 'assetApi+protocol+alarmList',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground-interactive',
        notes: 'Interactive Three.js WebGL 3D micro-module viewport with rack selection, thermal view, and floating cockpit.',
    },
    cabinetAssets: {
        category: 'asset',
        aiRole: 'cabinet-capacity-card',
        interactive: true,
        liveDataSource: 'assetApi',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground-interactive',
        notes: 'Single-cabinet U-slot capacity card using VIBuilder v2 4-tier color scale (capacityScaleVersion: 2).',
    },
    assetCapacityChart: {
        category: 'asset',
        aiRole: 'asset-analytics-chart',
        interactive: true,
        liveDataSource: 'assetApi',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground-interactive',
        notes: 'ECharts asset analytics chart (overview, columnCapacity, cabinetRank, cabinetPower, cabinetWeight, assetType, assetStatus, assetModel, assetWarranty).',
    },
    assetKpiStrip: {
        category: 'asset',
        aiRole: 'asset-kpi-strip',
        interactive: false,
        liveDataSource: 'assetApi',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground',
        notes: 'Horizontal asset KPI strip showing total assets, in-rack count, U-slot utilization, and warranty alerts.',
    },
    doorAttendance: {
        category: 'door',
        aiRole: 'access-control-log',
        interactive: true,
        liveDataSource: 'doorApi',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground-interactive',
        notes: 'Live access-control swipe & attendance log table supporting multi-split screens.',
    },
    alarmList: {
        category: 'monitoring',
        aiRole: 'alarm-table',
        interactive: true,
        liveDataSource: 'alarmList',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground-interactive',
        notes: 'Live scrollable alarm list wired to GetAlarmListKey with severity badges and device filtering.',
    },
    Echart: {
        category: 'chart',
        aiRole: 'echarts-visualization',
        interactive: false,
        liveDataSource: 'protocol+history',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.bindTemplatePoint', 'moduleJson.children[0].attrs.secondaryTemplatePoint'],
        templateDevicePaths: ['moduleJson.attrs.bindTemplateDevice', 'moduleJson.children[0].attrs.secondaryTemplateDevice'],
        layerSafety: 'foreground',
        notes: 'Offline ECharts visualization (gauge, pie, bar, line, rose, alarmpie, waterBall).',
    },
    dualArcGauge: {
        category: 'industrial',
        aiRole: 'dual-arc-comfort-gauge',
        interactive: false,
        liveDataSource: 'protocol+alarmList',
        supportsBatchBind: true,
        templatePointPaths: [
            'moduleJson.attrs.dualArcGauge.left.templatePoint',
            'moduleJson.attrs.dualArcGauge.left.templatePoints[]',
            'moduleJson.attrs.dualArcGauge.right.templatePoint',
            'moduleJson.attrs.dualArcGauge.right.templatePoints[]',
            'moduleJson.attrs.dualArcGauge.footerTemplatePoint',
        ],
        templateDevicePaths: [
            'moduleJson.attrs.dualArcGauge.left.templateDevice',
            'moduleJson.attrs.dualArcGauge.right.templateDevice',
            'moduleJson.attrs.dualArcGauge.footerTemplateDevice',
        ],
        layerSafety: 'foreground',
        notes: 'V6 dual semi-arc gauge card for paired environment or electrical metrics (e.g. temperature & humidity) with optional footer status.',
    },
    comboBarLine: {
        category: 'industrial',
        aiRole: 'zone-combo-bar-line',
        interactive: true,
        liveDataSource: 'protocol+alarmList',
        supportsBatchBind: true,
        templatePointPaths: [
            'moduleJson.attrs.comboBarLine.items[].barTemplatePoint',
            'moduleJson.attrs.comboBarLine.items[].lineTemplatePoint',
        ],
        templateDevicePaths: ['moduleJson.attrs.comboBarLine.items[].templateDevice'],
        layerSafety: 'foreground-interactive',
        notes: 'V6 multi-zone bar + line combo chart with interactive chart/card view switcher.',
    },
    envRadarCard: {
        category: 'industrial',
        aiRole: 'env-health-radar',
        interactive: false,
        liveDataSource: 'protocol+alarmList',
        supportsBatchBind: true,
        templatePointPaths: ['moduleJson.attrs.envRadarCard.axes[].templatePoint'],
        templateDevicePaths: ['moduleJson.attrs.envRadarCard.axes[].templateDevice'],
        layerSafety: 'foreground',
        notes: 'V6 multi-axis environment health radar polygon computing live score from idealMin/idealMax with DCIM-only alarm states.',
    },
    spatialZoneMap: {
        category: 'industrial',
        aiRole: 'spatial-zone-map',
        interactive: true,
        liveDataSource: 'protocol+alarmList',
        supportsBatchBind: true,
        templatePointPaths: [
            'moduleJson.attrs.spatialZoneMap.pins[].metrics[].templatePoint',
            'moduleJson.attrs.spatialZoneMap.pins[].metrics[].templatePoints[]',
        ],
        templateDevicePaths: [
            'moduleJson.attrs.spatialZoneMap.pins[].templateDevice',
            'moduleJson.attrs.spatialZoneMap.pins[].metrics[].templateDevice',
        ],
        layerSafety: 'foreground-interactive',
        notes: 'V6 2D/3D spatial room floorplan with interactive zone filter pills, floating multi-metric telemetry pins, and legend.',
    },
    thermalMap: {
        category: 'monitoring',
        aiRole: 'temperature-heatmap',
        interactive: true,
        liveDataSource: 'protocol',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground-interactive',
        notes: 'Regular and freeform multi-plane IDW temperature cloud map with aisle simulation, wall isolation, and hover inspection.',
    },
    pageCarousel: {
        category: 'basic',
        aiRole: 'embedded-page-carousel',
        interactive: true,
        liveDataSource: 'pageApi',
        supportsBatchBind: false,
        templatePointPaths: [],
        layerSafety: 'foreground-interactive',
        notes: 'Embedded multi-page carousel player with configurable interval and fullscreen switching.',
    },
};

const inferCategory = (cls, childAttrs) => {
    if (SEMANTIC_META[cls]) return SEMANTIC_META[cls].category;
    if (['doorStatusCard', 'doorRemoteControl', 'doorStatsChart'].includes(cls)) return 'door';
    if (['wetHtml', 'leakWater', 'setpointRegulator', 'paraHtml', 'paoHtml', 'pueHtml'].includes(cls)) return 'monitoring';
    if (cls === 'thermalMap') return 'monitoring';
    if (cls === 'Echart' || (childAttrs && childAttrs.cat)) return 'chart';
    return 'basic';
};

const buildCatalog = () => {
    const rawItems = JSON.parse(fs.readFileSync(BASIC_COMPONENTS_PATH, 'utf8'));
    const { zh, en, zhAuto, enAuto } = loadLocales();

    const components = rawItems.map((item, index) => {
        const mj = item.moduleJson || {};
        const firstChild = Array.isArray(mj.children) && mj.children[0] ? mj.children[0] : {};
        const cls = firstChild.className || 'Unknown';
        const childAttrs = firstChild.attrs || {};
        const nameKey = childAttrs.name || '';
        const kind = childAttrs.kind || childAttrs.cat || '';
        const meta = SEMANTIC_META[cls] || {};
        const defaultW = Number(mj.width || childAttrs.width) || 200;
        const defaultH = Number(mj.height || childAttrs.height) || 120;

        return {
            index,
            id: kind ? `${cls}:${kind}` : (nameKey && (cls === 'Image' || cls === 'Text' || cls === 'thermalMap') ? `${cls}:${nameKey}` : cls),
            className: cls,
            childName: nameKey,
            kind,
            displayNameZh: lookupKey(zh, zhAuto, item.moduleName),
            displayNameEn: lookupKey(en, enAuto, item.moduleName),
            icon: item.iconBase64 && !String(item.iconBase64).startsWith('data:') ? item.iconBase64 : '',
            paletteCategory: inferCategory(cls, childAttrs),
            aiRole: meta.aiRole || (cls === 'Text' ? 'text-or-telemetry' : (cls === 'Rect' ? 'shape-or-button' : cls)),
            interactive: Boolean(meta.interactive),
            liveDataSource: meta.liveDataSource || ((mj.attrs && Array.isArray(mj.attrs.moduleAttr) && JSON.stringify(mj.attrs.moduleAttr).includes('dataKey')) ? 'protocol' : 'static'),
            supportsBatchBind: Boolean(meta.supportsBatchBind),
            templatePointPaths: meta.templatePointPaths || [],
            templateDevicePaths: meta.templateDevicePaths || (meta.supportsBatchBind ? ['moduleJson.attrs.bindTemplateDevice'] : []),
            recommendedSize: {
                defaultW,
                defaultH,
                minW: Math.max(40, Math.round(defaultW * 0.5)),
                minH: Math.max(24, Math.round(defaultH * 0.5)),
            },
            layerSafety: meta.layerSafety || 'standard',
            notes: meta.notes || '',
        };
    });

    return {
        schemaVersion: '1.2.0',
        generatedBy: 'wwwroot/scripts/export-ai-catalog.js',
        componentCount: components.length,
        v5Components: ['navBar', 'alarmSummaryBar', 'pueGaugeCard', 'envSensorStrip', 'leakDetectorBar', 'trendKpiCard'],
        v6Components: ['dualArcGauge', 'comboBarLine', 'envRadarCard', 'spatialZoneMap'],
        designTokens: {
            theme: 'VIBuilder Deep Royal Blue V5',
            canvasBackground: {
                startColor: '#142C6E',
                midColor: '#0B1948',
                endColor: '#050C28',
            },
            panelSurface: 'rgba(13, 30, 79, 0.88)',
            borderColor: 'rgba(71, 220, 255, 0.30)',
            accentCyan: '#47DCFF',
            statusGreen: '#32F09C',
            statusAmber: '#FFB74D',
            statusRed: '#FF5A79',
            typographyScale: {
                pageTitlePx: 26,
                panelTitlePx: 16,
                panelBadgePx: 12,
                kpiValuePx: 30,
                kpiTitlePx: 14.5,
                kpiSubPx: 13.5,
                dataMatrixPx: 15,
                cellArrayCodePx: 13.5,
                cellArrayPrimaryPx: 20,
                cellArraySecondaryPx: 13,
                topoAndSignalPx: 13.5,
                alarmSummaryAndChartPx: 14,
                minBodyTextPx: 13,
            },
            assetCapacityV2Scale: {
                capacityScaleVersion: 2,
                tiers: [
                    { range: '0-25%', color: '#44d560' },
                    { range: '25-50%', color: '#17b8f4' },
                    { range: '50-75%', color: '#f3af2c' },
                    { range: '75-100%', color: '#f42e2e' },
                ],
                unknownColor: '#64748b',
            },
        },
        generationRules: [
            'Never include UTF-8 BOM (EF BB BF) in exported page .txt files.',
            'Always retrieve components by className + childName/kind, never by hardcoded BasicComponents.json index.',
            'Place headerBar and panelCard before foreground elements in layer children array.',
            'Prefer single composite V5/V6 widgets (navBar, alarmSummaryBar, pueGaugeCard, envSensorStrip, leakDetectorBar, trendKpiCard, dualArcGauge, comboBarLine, envRadarCard, spatialZoneMap) over manual multi-node groups.',
            'Populate templatePoint fields on all bound industrial widgets; when a composite widget spans multiple physical devices (e.g. envSensorStrip.zones[], comboBarLine.items[], spatialZoneMap.pins[], envRadarCard.axes[], leakDetectorBar.auxItems[], dataMatrix.rows[]), also populate templateDevice (device name or ID hint) on each sub-item so BatchBindDialog auto-matches every sub-device in 1 click.',
            'Enforce designTokens.typographyScale on all screens (KPI 30px, panel title 16px, dataMatrix 15px, cellArray primary 20px, body/signal/topo >= 13px); never shrink fonts below 13px to cram extra points.',
            'When a device has too many parameters to display cleanly on one screen at standard font sizes, keep only core operational metrics on the main canvas and add a buttonRect bound to the native Data Details click event (mode: devices) so operators can open the full device telemetry modal on click.',
            'Never compute or fake alarm states locally via numeric thresholds; all alarm states must come strictly from DCIM live alarms (GetAlarmListKey via hasBindingLiveAlarm).',
            'All assets and charts must remain 100% offline with zero external CDN or font URLs.',
        ],
        components,
    };
};

if (require.main === module) {
    const cliArg = process.argv[2] ? String(process.argv[2]).trim() : '';
    if (cliArg === '-h' || cliArg === '--help') {
        console.log('Usage: node scripts/export-ai-catalog.js [outputPath]');
        process.exit(0);
    }
    const outPath = cliArg && !cliArg.startsWith('-') ? path.resolve(cliArg) : DEFAULT_OUT_PATH;
    const catalog = buildCatalog();
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
    console.log(`Exported ${catalog.componentCount} VIBuilder components to ${outPath}`);
}

module.exports = { buildCatalog };
