const ICON_ROOT = 'Images/icon/palette/';

const pageIcon = item => {
    const name = String(item.moduleName || '').toLowerCase();
    if (/ups/.test(name)) return 'layout-ups';
    if (/battery|\u7535\u6c60/.test(name)) return 'layout-battery';
    if (/power|\u914d\u7535|\u7535\u6e90/.test(name)) return 'layout-power';
    if (/cool|air|\u7a7a\u8c03/.test(name)) return 'layout-cooling';
    if (/overview|\u673a\u623f|\u6a21\u5757/.test(name)) return 'layout-overview';
    const layouts = ['layout', 'layout-sidebar', 'layout-panels', 'layout-grid'];
    const signature = Array.from(name).reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) >>> 0, 0);
    return layouts[signature % layouts.length];
};

export const getPaletteIcon = item => {
    if (item.paletteSource === 'upload' || item.paletteSource === 'system') return item.iconBase64;
    const definition = item.moduleJson || {};
    if (item.paletteSource === 'tpl' || typeof definition === 'string' || definition.className === 'Stage') {
        return ICON_ROOT + pageIcon(item) + '.svg';
    }
    const child = (definition.children || [])[0] || {};
    const attrs = child.attrs || {};
    const groups = (definition.attrs || {}).moduleAttr || [];
    const hasDataBinding = groups.some(group => (group.attrGroupContent || []).some(attribute => attribute.attrCode === 'dataKey'));
    let icon;
    if (child.className === 'Echart') {
        if (attrs.cat === 'bar') icon = attrs.barDirection === 'horizontal' ? 'bar-horizontal' : attrs.sortEnable === '2' ? 'bar-sort' : 'bar';
        else icon = ({ gauge: 'gauge', line: 'line', pie: 'pie', huan: 'ring', waterBall: 'water-ball', alarmpie: 'alarm-statistics' })[attrs.cat] || 'bar';
    } else if (child.className === 'assetCapacityChart') return item.iconBase64;
    else if (child.className === 'doorAttendance') icon = 'door-attendance';
    else if (child.className === 'doorStatusCard') icon = 'door-status-card';
    else if (child.className === 'doorRemoteControl') icon = 'door-remote-control';
    else if (child.className === 'doorStatsChart') icon = 'door-stats-chart';
    else if (child.className === 'thermalMap') icon = attrs.name === 'thermalFree' ? 'thermal-free' : 'thermal-map';
    else if (child.className === 'pageCarousel') icon = 'page-carousel';
    else if (child.className === 'cabinetAssets') icon = 'cabinet-assets';
    else if (child.className === 'blenderRoom') icon = 'blender-room';
    else if (child.className === 'microModule3D') icon = 'micro-module-3d';
    else if (child.className === 'flowLine') icon = 'flow-line';
    else if (child.className === 'dataMatrix') icon = 'data-matrix';
    else if (child.className === 'signalGrid') icon = 'signal-grid';
    else if (child.className === 'kpiCard') icon = 'kpi-card';
    else if (child.className === 'progressBar') icon = 'progress-bar';
    else if (child.className === 'headerBar') icon = 'header-bar';
    else if (child.className === 'panelCard') icon = 'panel-card';
    else if (child.className === 'cellArray') icon = 'cell-array';
    else if (child.className === 'deviceCard') icon = 'device-card';
    else if (child.className === 'topoNode') icon = 'topo-node';
    else if (child.className === 'tabPanel') icon = 'tab-panel';
    else if (child.className === 'navBar') icon = 'nav-bar';
    else if (child.className === 'alarmSummaryBar') icon = 'alarm-summary-bar';
    else if (child.className === 'pueGaugeCard') icon = 'pue-gauge-card';
    else if (child.className === 'envSensorStrip') icon = 'env-sensor-strip';
    else if (child.className === 'leakDetectorBar') icon = 'leak-detector-bar';
    else if (child.className === 'trendKpiCard') icon = 'trend-kpi-card';
    else if (child.className === 'dualArcGauge') return 'Images/icon/v6_dual_arc_gauge.svg';
    else if (child.className === 'comboBarLine') return 'Images/icon/v6_combo_bar_line.svg';
    else if (child.className === 'envRadarCard') return 'Images/icon/v6_env_radar_card.svg';
    else if (child.className === 'spatialZoneMap') return 'Images/icon/v6_spatial_zone_map.svg';
    else if (child.className === 'setpointRegulator') icon = attrs.kind === 'humidity' ? 'humidity-regulator' : 'temperature-regulator';
    else if (attrs.name === 'wetHtml') icon = attrs.hoverOnly ? 'temperature-humidity-2' : 'temperature-humidity';
    else if (attrs.name === 'description') icon = hasDataBinding ? 'data-text' : 'text';
    else if (attrs.name === 'myImage') icon = hasDataBinding ? 'animation' : 'image';
    else icon = ({
        complexTextValue: 'status-text', statusImage: 'image-switch', myShape: 'shape', buttonRect: 'button',
        curTime: 'clock', fullSreen: 'fullscreen', play: 'rotate', pageIn: 'page-embed', ipImage: 'ip-monitor',
        paoHtml: 'bubbles', pueHtml: 'pue', paraHtml: 'parameters', rectBackground: 'table',
        alarmList: 'alarm-list', runDay: 'run-days', leakWater: 'leak-water',
        faultTimeline: 'fault-timeline', energyRanking: 'energy-ranking',
    })[attrs.name] || 'layout';
    return ICON_ROOT + icon + '.svg';
};
