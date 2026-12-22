import { createPaletteItem } from './paletteLibrary';

export const BASIC_COMPONENTS_NAV_ID = 1;
export const CHART_COMPONENTS_NAV_ID = 2;
export const MONITORING_COMPONENTS_NAV_ID = 3;
export const ASSET_COMPONENTS_NAV_ID = 9;
export const INDUSTRIAL_COMPONENTS_NAV_ID = 10;
export const DOOR_COMPONENTS_NAV_ID = 11;

export const COMPONENT_PALETTE_NAV_IDS = [
    BASIC_COMPONENTS_NAV_ID,
    INDUSTRIAL_COMPONENTS_NAV_ID,
    MONITORING_COMPONENTS_NAV_ID,
    CHART_COMPONENTS_NAV_ID,
    ASSET_COMPONENTS_NAV_ID,
    DOOR_COMPONENTS_NAV_ID,
];

const NAV_ID_TO_CATEGORY = {
    [BASIC_COMPONENTS_NAV_ID]: 'basic',
    [INDUSTRIAL_COMPONENTS_NAV_ID]: 'industrial',
    [MONITORING_COMPONENTS_NAV_ID]: 'monitoring',
    [CHART_COMPONENTS_NAV_ID]: 'chart',
    [ASSET_COMPONENTS_NAV_ID]: 'asset',
    [DOOR_COMPONENTS_NAV_ID]: 'door',
};

const ASSET_CLASSES = ['cabinetAssets', 'microModule3D', 'assetKpiStrip', 'assetCapacityChart'];
const DOOR_CLASSES = ['doorAttendance', 'doorStatusCard', 'doorRemoteControl', 'doorStatsChart'];
const INDUSTRIAL_CLASSES = [
    'headerBar',
    'panelCard',
    'kpiCard',
    'dataMatrix',
    'signalGrid',
    'progressBar',
    'cellArray',
    'deviceCard',
    'flowLine',
    'topoNode',
    'tabPanel',
];
const MONITORING_CLASSES = [
    'alarmList',
    'pueHtml',
    'wetHtml',
    'leakWater',
    'setpointRegulator',
    'paraHtml',
    'paoHtml',
];

const ASSET_KIND_ORDER = {
    overview: 1,
    columnCapacity: 2,
    cabinetRank: 3,
    cabinetPower: 4,
    cabinetWeight: 5,
    assetType: 6,
    assetStatus: 7,
    assetModel: 8,
    assetWarranty: 9,
};

const getFirstChild = (item) => (
    item && item.moduleJson && Array.isArray(item.moduleJson.children) && item.moduleJson.children.length > 0
        ? item.moduleJson.children[0]
        : null
);

const hasDataKeyBinding = (item) => {
    const groups = item && item.moduleJson && item.moduleJson.attrs && item.moduleJson.attrs.moduleAttr;
    if (!Array.isArray(groups)) return false;
    return groups.some((group) => (
        Array.isArray(group && group.attrGroupContent)
        && group.attrGroupContent.some((attribute) => attribute && attribute.attrCode === 'dataKey')
    ));
};

export const isHiddenLegacyPaletteComponent = (item) => {
    const child = getFirstChild(item);
    return !!(child && child.className === 'Image' && child.attrs && child.attrs.name === 'play');
};

export const isWaterBallComponent = (item) => {
    const child = getFirstChild(item);
    return !!(child && child.className === 'Echart' && child.attrs && child.attrs.cat === 'waterBall');
};

export const isAssetPaletteComponent = (item) => {
    const child = getFirstChild(item);
    return !!(child && ASSET_CLASSES.includes(child.className));
};

export const isDoorPaletteComponent = (item) => {
    const child = getFirstChild(item);
    return !!(child && DOOR_CLASSES.includes(child.className));
};

export const isIndustrialPaletteComponent = (item) => {
    const child = getFirstChild(item);
    return !!(child && INDUSTRIAL_CLASSES.includes(child.className));
};

export const isMonitoringPaletteComponent = (item) => {
    const child = getFirstChild(item);
    if (!child) return false;
    const attrs = child.attrs || {};
    if (MONITORING_CLASSES.includes(child.className)) return true;
    if (child.className === 'Echart' && attrs.cat === 'alarmpie') return true;
    if (child.className === 'Image' && attrs.name === 'ipImage') return true;
    return false;
};

export const isChartPaletteComponent = (item) => {
    const child = getFirstChild(item);
    if (!child || child.className !== 'Echart') return false;
    const attrs = child.attrs || {};
    return attrs.cat !== 'alarmpie';
};

export const isBasicPaletteComponent = (item) => {
    const child = getFirstChild(item);
    if (!child) return false;
    if (isHiddenLegacyPaletteComponent(item)) return false;
    if (isDoorPaletteComponent(item)) return false;
    if (isAssetPaletteComponent(item)) return false;
    if (isIndustrialPaletteComponent(item)) return false;
    if (isMonitoringPaletteComponent(item)) return false;
    if (isChartPaletteComponent(item)) return false;
    return true;
};

export const getPaletteCategoryKey = (item, originSource = 'basic') => {
    const child = getFirstChild(item);
    if (!child || isHiddenLegacyPaletteComponent(item)) return null;
    if (isDoorPaletteComponent(item)) return 'door';
    if (isAssetPaletteComponent(item)) return 'asset';
    if (isIndustrialPaletteComponent(item)) return 'industrial';
    if (isMonitoringPaletteComponent(item)) return 'monitoring';
    if (isChartPaletteComponent(item)) return 'chart';
    if (isBasicPaletteComponent(item)) return 'basic';
    return originSource === 'template' ? 'monitoring' : 'basic';
};

export const getLegacyPaletteSource = (item, originSource = 'basic') => {
    if (originSource === 'template') return 'template';
    const child = getFirstChild(item);
    if (!child) return originSource;
    const attrs = child.attrs || {};
    if (child.className === 'assetCapacityChart') return 'chart';
    if (child.className === 'Echart' && attrs.cat !== 'waterBall') return 'chart';
    return 'basic';
};

export const getPaletteSortOrder = (item, categoryKey) => {
    const child = getFirstChild(item);
    const attrs = (child && child.attrs) || {};
    const className = child ? child.className : '';
    const name = attrs.name || '';

    if (categoryKey === 'basic') {
        if (className === 'Text' && name === 'description') return hasDataKeyBinding(item) ? 2 : 1;
        if (className === 'Text' && name === 'complexTextValue') return 3;
        if (className === 'Image' && name === 'myImage') return hasDataKeyBinding(item) ? 6 : 4;
        if (className === 'Image' && name === 'statusImage') return 5;
        if (className === 'Rect' && name === 'myShape') return 7;
        if (className === 'Rect' && name === 'buttonRect') return 8;
        if (className === 'Rect' && name === 'rectBackground') return 9;
        if (className === 'Text' && name === 'curTime') return 10;
        if (className === 'Text' && name === 'runDay') return 11;
        if (className === 'Image' && name === 'fullSreen') return 12;
        if (className === 'thermalMap') return name === 'thermalFree' ? 3.6 : 3.5;
        if (className === 'pageCarousel') return 13;
        if (className === 'Image' && name === 'pageIn') return 14;
        return 999;
    }

    if (categoryKey === 'industrial') {
        const index = INDUSTRIAL_CLASSES.indexOf(className);
        return index >= 0 ? index + 1 : 999;
    }

    if (categoryKey === 'monitoring') {
        if (className === 'alarmList') return 1;
        if (className === 'Echart' && attrs.cat === 'alarmpie') return 2;
        if (className === 'pueHtml') return 3;
        if (className === 'wetHtml') return attrs.hoverOnly ? 5 : 4;
        if (className === 'leakWater') return 6;
        if (className === 'setpointRegulator') return attrs.kind === 'humidity' ? 8 : 7;
        if (className === 'Image' && name === 'ipImage') return 9;
        if (className === 'paraHtml') return 10;
        if (className === 'paoHtml') return 11;
        return 999;
    }

    if (categoryKey === 'chart') {
        if (attrs.cat === 'gauge') return 1;
        if (attrs.cat === 'line') return 2;
        if (attrs.cat === 'bar') {
            if (attrs.barDirection === 'horizontal') return 4;
            if (attrs.sortEnable === '2') return 5;
            return 3;
        }
        if (attrs.cat === 'pie') return 6;
        if (attrs.cat === 'huan') return 7;
        if (attrs.cat === 'waterBall') return 8;
        return 999;
    }

    if (categoryKey === 'asset') {
        if (className === 'cabinetAssets') return 0;
        if (className === 'microModule3D') return 0.5;
        if (className === 'assetCapacityChart') {
            return ASSET_KIND_ORDER[attrs.kind] || 99;
        }
        return 999;
    }

    if (categoryKey === 'door') {
        const index = DOOR_CLASSES.indexOf(className);
        return index >= 0 ? index + 1 : 999;
    }

    return 999;
};

export const isComponentPaletteNavId = (navId) => Object.prototype.hasOwnProperty.call(NAV_ID_TO_CATEGORY, navId);

export const getCategoryPaletteItems = (navId, basicItems = [], templateItems = []) => {
    const categoryKey = NAV_ID_TO_CATEGORY[navId];
    if (!categoryKey) return [];

    const combined = [
        ...(Array.isArray(basicItems) ? basicItems : []).map((item, index) => ({
            item,
            originSource: 'basic',
            index,
        })),
        ...(Array.isArray(templateItems) ? templateItems : []).map((item, index) => ({
            item,
            originSource: 'template',
            index: 10000 + index,
        })),
    ];

    return combined
        .filter(({ item, originSource }) => getPaletteCategoryKey(item, originSource) === categoryKey)
        .sort((left, right) => {
            const rankDiff = getPaletteSortOrder(left.item, categoryKey) - getPaletteSortOrder(right.item, categoryKey);
            return rankDiff !== 0 ? rankDiff : left.index - right.index;
        })
        .map(({ item, originSource }) => createPaletteItem(item, getLegacyPaletteSource(item, originSource)));
};
