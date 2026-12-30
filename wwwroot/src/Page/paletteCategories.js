import { t } from '../i18n';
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

const ASSET_CLASSES = ['cabinetAssets', 'microModule3D', 'blenderRoom', 'assetKpiStrip', 'assetCapacityChart'];
const DOOR_CLASSES = ['doorAttendance', 'doorStatusCard', 'doorRemoteControl', 'doorStatsChart'];
const INDUSTRIAL_CLASSES = [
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
];
const MONITORING_CLASSES = [
    'alarmList',
    'pueHtml',
    'wetHtml',
    'leakWater',
    'setpointRegulator',
    'paraHtml',
    'paoHtml',
    'faultTimeline',
    'energyRanking',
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
        if (className === 'faultTimeline') return 12;
        if (className === 'energyRanking') return 13;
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
        if (className === 'blenderRoom') return 0.75;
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

export const CATEGORY_TO_NAV_ID = {
    basic: BASIC_COMPONENTS_NAV_ID,
    industrial: INDUSTRIAL_COMPONENTS_NAV_ID,
    monitoring: MONITORING_COMPONENTS_NAV_ID,
    chart: CHART_COMPONENTS_NAV_ID,
    asset: ASSET_COMPONENTS_NAV_ID,
    door: DOOR_COMPONENTS_NAV_ID,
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

const getComponentAliases = (item, child, attrs) => {
    if (child.className === 'signalGrid' || attrs.name === 'complexTextValue' || attrs.name === 'statusImage') {
        return t('paletteSearch.digital');
    }
    if (child.className === 'dataMatrix' || (attrs.name === 'description' && hasDataKeyBinding(item))) {
        return t('paletteSearch.analog');
    }
    if (child.className === 'alarmList') return t('paletteSearch.alarm') + ' ' + t('ops.correlation');
    if (child.className === 'cellArray') return t('ops.battery') + ' ' + t('ops.resistance');
    if (['topoNode','flowLine'].includes(child.className)) return t('ops.powerTrace') + ' ' + t('ops.powerLink');
    if (child.className === 'assetCapacityChart' && attrs.kind === 'overview') return t('ops.rackCheck');
    if (attrs.cat === 'alarmpie') return t('paletteSearch.alarm');
    if (['leakWater', 'wetHtml', 'thermalMap'].includes(child.className)) return t('paletteSearch.' + child.className);
    return '';
};

export const filterComponentGroups = (groups, selectedNav, query) => {
    const current = groups.filter(group => group.id === selectedNav);
    const keyword = query.trim().toLowerCase();
    if (!keyword) return current;
    const terms = keyword.split(/\s+/);
    return current.concat(groups.filter(group => group.id !== selectedNav)).map(group => ({
        ...group,
        items: group.items.filter(item => {
            const child = getFirstChild(item);
            const attrs = child.attrs || {};
            // Do not search encoded icon data or example values in the built-in presets.
            const aliases = getComponentAliases(item, child, attrs).toLowerCase();
            const text = [item.moduleName, child.className, attrs.name, attrs.kind, attrs.cat, attrs.title, aliases]
                .join(' ').toLowerCase();
            return terms.every(term => term === 'di' || term === 'ai'
                ? aliases.split(' ').includes(term)
                : text.includes(term) || group.title.toLowerCase().startsWith(term));
        }),
    })).filter(group => group.items.length);
};

const scorePaletteMatch = (shape, candidate) => {
    const sChild = getFirstChild(shape);
    const cChild = getFirstChild(candidate);
    if (!sChild || !cChild || sChild.className !== cChild.className) return -1;

    const sAttrs = sChild.attrs || {};
    const cAttrs = cChild.attrs || {};
    let score = 100;

    if (sChild.className === 'Echart') {
        const sCat = String(sAttrs.cat || '').toLowerCase();
        const cCat = String(cAttrs.cat || '').toLowerCase();
        if (sCat && cCat) {
            if (sCat !== cCat) return -1;
            score += 50;
        }
        if (sCat === 'bar') {
            const sHoriz = sAttrs.barDirection === 'horizontal';
            const cHoriz = cAttrs.barDirection === 'horizontal';
            const sSort = String(sAttrs.sortEnable || '') === '2';
            const cSort = String(cAttrs.sortEnable || '') === '2';
            if (sHoriz === cHoriz) score += 20;
            if (sSort === cSort) score += 10;
        }
        return score;
    }

    if (sChild.className === 'assetCapacityChart' || sChild.className === 'setpointRegulator') {
        const sKind = String(sAttrs.kind || '');
        const cKind = String(cAttrs.kind || '');
        if (sKind && cKind) {
            if (sKind === cKind) score += 50;
            else return -1;
        }
        return score;
    }

    if (sChild.className === 'wetHtml') {
        if (Boolean(sAttrs.hoverOnly) === Boolean(cAttrs.hoverOnly)) score += 30;
        return score;
    }

    if (['Text', 'Image', 'Rect', 'thermalMap'].includes(sChild.className)) {
        const sName = String(sAttrs.name || '');
        const cName = String(cAttrs.name || '');
        if (sName && cName && sName === cName) {
            score += 40;
        } else if (sName && cName && sName !== cName) {
            score -= 20;
        }
        if (
            (sChild.className === 'Text' && cName === 'description')
            || (sChild.className === 'Image' && cName === 'myImage')
        ) {
            const sBound = hasDataKeyBinding(shape) || Boolean(sAttrs.dataKey && sAttrs.dataKey.length > 0);
            const cBound = hasDataKeyBinding(candidate);
            if (sBound === cBound) score += 20;
        }
    }

    return score;
};

/**
 * Resolves a selected canvas shape to its matching left-sidebar category navId and palette item favoriteId.
 */
export const findMatchingPaletteTarget = (shape, basicItems = [], templateItems = []) => {
    const child = getFirstChild(shape);
    if (!child) return null;
    const categoryKey = getPaletteCategoryKey(shape);
    const navId = categoryKey ? CATEGORY_TO_NAV_ID[categoryKey] : null;
    if (!navId) return null;

    const candidates = getCategoryPaletteItems(navId, basicItems, templateItems);
    let bestItem = null;
    let bestScore = -1;
    candidates.forEach((candidate) => {
        const sc = scorePaletteMatch(shape, candidate);
        if (sc > bestScore) {
            bestScore = sc;
            bestItem = candidate;
        }
    });

    if (!bestItem) {
        return { navId, favoriteId: '' };
    }
    return {
        navId,
        favoriteId: bestItem.favoriteId || '',
        moduleName: bestItem.moduleName || '',
    };
};
