import BasicComponents from './Data/BasicComponents';
import ScreenTemplate from './Data/ScreenTemplate';
import { localizeDeep } from '../i18n';
import {
    ASSET_COMPONENTS_NAV_ID,
    BASIC_COMPONENTS_NAV_ID,
    CHART_COMPONENTS_NAV_ID,
    COMPONENT_PALETTE_NAV_IDS,
    DOOR_COMPONENTS_NAV_ID,
    INDUSTRIAL_COMPONENTS_NAV_ID,
    MONITORING_COMPONENTS_NAV_ID,
    findMatchingPaletteTarget,
    getCategoryPaletteItems,
    isHiddenLegacyPaletteComponent,
} from './paletteCategories';

const getSignature = (item) => {
    const child = item.moduleJson.children[0];
    const attrs = child.attrs || {};
    if (child.className === 'Echart') {
        if (attrs.cat === 'bar') {
            if (attrs.barDirection === 'horizontal') return 'Echart:bar-horizontal';
            if (attrs.sortEnable === '2') return 'Echart:bar-sort';
            return 'Echart:bar';
        }
        return `Echart:${attrs.cat}`;
    }
    if (child.className === 'assetCapacityChart') return `assetCapacityChart:${attrs.kind}`;
    if (child.className === 'setpointRegulator') return `setpointRegulator:${attrs.kind}`;
    if (child.className === 'wetHtml') return attrs.hoverOnly ? 'wetHtml:hoverOnly' : 'wetHtml:standard';
    if (['Text', 'Image', 'Rect', 'thermalMap'].includes(child.className)) return `${child.className}:${attrs.name}`;
    return child.className;
};

describe('paletteCategories 6-category scheme', () => {
    const localizedBasic = localizeDeep(BasicComponents);
    const localizedTemplates = localizeDeep(ScreenTemplate);

    test('partitions every non-legacy component into exactly one of the 6 categories and hides legacy play', () => {
        const allCategories = COMPONENT_PALETTE_NAV_IDS.map((navId) => (
            getCategoryPaletteItems(navId, localizedBasic, localizedTemplates)
        ));
        const flattened = allCategories.flat();
        const favoriteIds = flattened.map((item) => item.favoriteId);

        const legacyCount = localizedBasic.filter(isHiddenLegacyPaletteComponent).length;
        expect(legacyCount).toBe(1);
        expect(flattened.length).toBe(localizedBasic.length + localizedTemplates.length - legacyCount);
        expect(new Set(favoriteIds).size).toBe(flattened.length);
        expect(flattened.some((item) => isHiddenLegacyPaletteComponent(item))).toBe(false);
    });

    test('places expected components and order in each of the 6 categories', () => {
        const basic = getCategoryPaletteItems(BASIC_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        expect(basic.map(getSignature)).toEqual([
            'Text:description',
            'Text:description',
            'Text:complexTextValue',
            'thermalMap:thermalMap',
            'thermalMap:thermalFree',
            'Image:myImage',
            'Image:statusImage',
            'Image:myImage',
            'Rect:myShape',
            'Rect:buttonRect',
            'Rect:rectBackground',
            'Text:curTime',
            'Text:runDay',
            'Image:fullSreen',
            'pageCarousel',
            'Image:pageIn',
        ]);

        const industrial = getCategoryPaletteItems(INDUSTRIAL_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        expect(industrial.map(getSignature)).toEqual([
            'headerBar',
            'panelCard',
            'kpiCard',
            'trendKpiCard',
            'navBar',
            'alarmSummaryBar',
            'pueGaugeCard',
            'envSensorStrip',
            'leakDetectorBar',
            'dataMatrix',
            'signalGrid',
            'progressBar',
            'cellArray',
            'deviceCard',
            'flowLine',
            'topoNode',
            'tabPanel',
            'dualArcGauge',
            'comboBarLine',
            'envRadarCard',
            'spatialZoneMap',
        ]);

        const monitoring = getCategoryPaletteItems(MONITORING_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        expect(monitoring.map(getSignature)).toEqual([
            'alarmList',
            'Echart:alarmpie',
            'pueHtml',
            'wetHtml:standard',
            'wetHtml:hoverOnly',
            'leakWater',
            'setpointRegulator:temperature',
            'setpointRegulator:humidity',
            'Image:ipImage',
            'paraHtml',
            'paoHtml',
            'faultTimeline',
            'energyRanking',
        ]);

        const chart = getCategoryPaletteItems(CHART_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        expect(chart.map(getSignature)).toEqual([
            'Echart:gauge',
            'Echart:line',
            'Echart:bar',
            'Echart:bar-horizontal',
            'Echart:bar-sort',
            'Echart:pie',
            'Echart:huan',
            'Echart:waterBall',
        ]);

        const asset = getCategoryPaletteItems(ASSET_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        expect(asset.map(getSignature)).toEqual([
            'cabinetAssets',
            'microModule3D',
            'blenderRoom',
            'assetCapacityChart:overview',
            'assetCapacityChart:columnCapacity',
            'assetCapacityChart:cabinetRank',
            'assetCapacityChart:cabinetPower',
            'assetCapacityChart:cabinetWeight',
            'assetCapacityChart:assetType',
            'assetCapacityChart:assetStatus',
            'assetCapacityChart:assetModel',
            'assetCapacityChart:assetWarranty',
            'assetKpiStrip',
        ]);

        const door = getCategoryPaletteItems(DOOR_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        expect(door.map(getSignature)).toEqual([
            'doorAttendance',
            'doorStatusCard',
            'doorRemoteControl',
            'doorStatsChart',
        ]);
    });

    test('preserves legacy paletteSource prefixes so existing favorites remain matched', () => {
        const basic = getCategoryPaletteItems(BASIC_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        const tableItem = basic.find((item) => getSignature(item) === 'Rect:rectBackground');
        const runDayItem = basic.find((item) => getSignature(item) === 'Text:runDay');
        expect(tableItem.paletteSource).toBe('template');
        expect(runDayItem.paletteSource).toBe('template');

        const chart = getCategoryPaletteItems(CHART_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        const waterBall = chart.find((item) => getSignature(item) === 'Echart:waterBall');
        const barChart = chart.find((item) => getSignature(item) === 'Echart:bar');
        expect(waterBall.paletteSource).toBe('basic');
        expect(barChart.paletteSource).toBe('chart');

        const asset = getCategoryPaletteItems(ASSET_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        const cabinet = asset.find((item) => getSignature(item) === 'cabinetAssets');
        const overview = asset.find((item) => getSignature(item) === 'assetCapacityChart:overview');
        expect(cabinet.paletteSource).toBe('basic');
        expect(overview.paletteSource).toBe('chart');
    });

    test('findMatchingPaletteTarget resolves selected canvas shapes to exact category and component row', () => {
        const chart = getCategoryPaletteItems(CHART_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        const barItem = chart.find((i) => getSignature(i) === 'Echart:bar');
        const horizBarItem = chart.find((i) => getSignature(i) === 'Echart:bar-horizontal');
        const sortBarItem = chart.find((i) => getSignature(i) === 'Echart:bar-sort');

        expect(findMatchingPaletteTarget(
            { id: 'chart_ac_compare', moduleJson: { children: [{ className: 'Echart', attrs: { cat: 'bar' } }] } },
            localizedBasic,
            localizedTemplates
        )).toMatchObject({ navId: CHART_COMPONENTS_NAV_ID, favoriteId: barItem.favoriteId });

        expect(findMatchingPaletteTarget(
            { id: 'c2', moduleJson: { children: [{ className: 'Echart', attrs: { cat: 'bar', barDirection: 'horizontal' } }] } },
            localizedBasic,
            localizedTemplates
        )).toMatchObject({ navId: CHART_COMPONENTS_NAV_ID, favoriteId: horizBarItem.favoriteId });

        expect(findMatchingPaletteTarget(
            { id: 'c3', moduleJson: { children: [{ className: 'Echart', attrs: { cat: 'bar', sortEnable: '2' } }] } },
            localizedBasic,
            localizedTemplates
        )).toMatchObject({ navId: CHART_COMPONENTS_NAV_ID, favoriteId: sortBarItem.favoriteId });

        const industrial = getCategoryPaletteItems(INDUSTRIAL_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        const zoneMapItem = industrial.find((i) => getSignature(i) === 'spatialZoneMap');
        expect(findMatchingPaletteTarget(
            { id: 's1', moduleJson: { children: [{ className: 'spatialZoneMap', attrs: {} }] } },
            localizedBasic,
            localizedTemplates
        )).toMatchObject({ navId: INDUSTRIAL_COMPONENTS_NAV_ID, favoriteId: zoneMapItem.favoriteId });

        const asset = getCategoryPaletteItems(ASSET_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        const mm3dItem = asset.find((i) => getSignature(i) === 'microModule3D');
        const rankItem = asset.find((i) => getSignature(i) === 'assetCapacityChart:cabinetRank');
        expect(findMatchingPaletteTarget(
            { id: 'm1', moduleJson: { children: [{ className: 'microModule3D', attrs: {} }] } },
            localizedBasic,
            localizedTemplates
        )).toMatchObject({ navId: ASSET_COMPONENTS_NAV_ID, favoriteId: mm3dItem.favoriteId });
        expect(findMatchingPaletteTarget(
            { id: 'a1', moduleJson: { children: [{ className: 'assetCapacityChart', attrs: { kind: 'cabinetRank' } }] } },
            localizedBasic,
            localizedTemplates
        )).toMatchObject({ navId: ASSET_COMPONENTS_NAV_ID, favoriteId: rankItem.favoriteId });

        const door = getCategoryPaletteItems(DOOR_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        const doorAttItem = door.find((i) => getSignature(i) === 'doorAttendance');
        expect(findMatchingPaletteTarget(
            { id: 'd1', moduleJson: { children: [{ className: 'doorAttendance', attrs: {} }] } },
            localizedBasic,
            localizedTemplates
        )).toMatchObject({ navId: DOOR_COMPONENTS_NAV_ID, favoriteId: doorAttItem.favoriteId });

        const monitoring = getCategoryPaletteItems(MONITORING_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
        const alarmPieItem = monitoring.find((i) => getSignature(i) === 'Echart:alarmpie');
        expect(findMatchingPaletteTarget(
            { id: 'ap1', moduleJson: { children: [{ className: 'Echart', attrs: { cat: 'alarmpie' } }] } },
            localizedBasic,
            localizedTemplates
        )).toMatchObject({ navId: MONITORING_COMPONENTS_NAV_ID, favoriteId: alarmPieItem.favoriteId });
    });
});
