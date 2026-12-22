import { t } from '../i18n';
import { cabinetId, cabinetText } from './cabinetAssets';
import { cabinetAssetRequest, cabinetSession, loadCabinetCatalog, readCabinetOverview, readCabinetSnapshot } from './cabinetAssetsApi';
import { assetReportKind, buildAssetAnalysisRows, assetGroupMatches, equipmentCapacityKind, normalizeEquipmentCapacity } from './assetCapacityAnalysis';
import { buildAssetTypeRows, buildAssetStatusRows, selectChartCabinets, buildCabinetChartRows, buildColumnChartRows,
    normalizeAssetChartConfig } from './assetCapacityCharts';

const PAGE_SIZE = 15;
const CACHE_TTL = 10000;
const MAX_CACHE_ENTRIES = 64;
const MAX_CABINETS = 50;
const UNCLASSIFIED = 'unclassified';
const entries = new Map();
const makeError = key => new Error(`cabinetAssets.${key}`);
const hasError = (error, key) => error && error.message === `cabinetAssets.${key}`;

if (typeof window !== 'undefined') {
    window.addEventListener('cabinet-assets-changed', event => {
        const cabinet = cabinetId(event.detail && event.detail.cabinetId);
        entries.forEach((entry, key) => {
            if (entry.scope === 'catalog' || entry.scope === 'models') return;
            if (!entry.cabinets || !cabinet || entry.cabinets.has(cabinet)) entries.delete(key);
        });
    });
}

const readCached = (scope, parameters, force, read) => {
    const session = cabinetSession();
    if (!session) return Promise.reject(makeError('authRequired'));
    const key = JSON.stringify([session, scope, parameters]);
    const saved = entries.get(key);
    if (saved && saved.promise) return saved.promise;
    if (!force && saved && Date.now() - saved.cachedAt < CACHE_TTL) return Promise.resolve(saved.value);

    const entry = { scope };
    entry.promise = Promise.resolve().then(() => {
        if (cabinetSession() !== session) throw makeError('authRequired');
        return read(entry);
    }).then(value => {
        if (cabinetSession() !== session) throw makeError('authRequired');
        if (entries.get(key) !== entry) throw makeError('operationChanged');
        entry.value = value;
        entry.cachedAt = Date.now();
        entries.forEach((candidate, oldKey) => {
            if (entries.size > MAX_CACHE_ENTRIES && oldKey !== key && !candidate.promise) entries.delete(oldKey);
        });
        return value;
    }).catch(error => {
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
    }).finally(() => { entry.promise = null; });
    entries.set(key, entry);
    return entry.promise;
};

const readData = async (route, payload) => (await cabinetAssetRequest(route, payload)).data;
const readModelBrands = force => readCached('models', null, force, async () => {
    const data = await readData('GetBrandModelListKey', { ComboBox: 'all' });
    if (!data || !Array.isArray(data.info)) throw makeError('loadFailed');
    return new Map(data.info.filter(row => row && cabinetId(row.id)).map(row => [cabinetId(row.id), cabinetText(row.BrandName)]));
});
const nonnegativeInteger = value => {
    const text = cabinetText(value);
    const amount = Number(text);
    return /^\d+$/.test(text) && Number.isSafeInteger(amount) ? amount : null;
};

const normalizeAsset = row => ({
    id: cabinetId(row.id),
    name: cabinetText(row.AssetsDescribe),
    number: cabinetText(row.AssetsNumber),
    model: cabinetText(row.BrandModel),
    status: cabinetText(row.AssetStatus),
    type: cabinetText(row.AssetsTypeName),
    warrantyEnd: cabinetText(row.WeiBaoEndTime),
});

const readTypeReport = (category, force) => readCached('type', category, force, async () => {
    const data = await readData('GetAssetsSurplusStatisticKey', category === 'all' ? {} : { type: category });
    if (!Array.isArray(data)) throw makeError('loadFailed');
    const byId = new Map();
    for (const row of data) {
        const id = row && (cabinetId(row.id) || cabinetId(row.AssetsId));
        if (!id) throw makeError('loadFailed');
        const typeId = cabinetId(row.AssetsTypeId);
        const saved = byId.get(id);
        if (saved) {
            if (saved.AssetsTypeId !== typeId) throw makeError('loadFailed');
            continue;
        }
        byId.set(id, {
            id, AssetsTypeId: typeId, AssetsTypeName: cabinetText(row.AssetsTypeName),
            AssetsDescribe: cabinetText(row.AssetsDescribe), AssetsNumber: cabinetText(row.AssetsNumber),
            BrandModel: cabinetText(row.BrandModel), ModelId: cabinetId(row.ModelId || row.BrandModelId),
            WeiBaoEndTime: cabinetText(row.WeiBaoEndTime), AssetStatus: cabinetText(row.AssetStatus),
        });
    }
    const records = [...byId.values()];
    const rows = buildAssetTypeRows(records.filter(record => record.AssetsTypeId));
    const unclassified = records.filter(record => !record.AssetsTypeId).length;
    if (unclassified) {
        rows.push({ key: UNCLASSIFIED, name: '', value: unclassified, detailKeys: [UNCLASSIFIED] });
        rows.sort((first, second) => second.value - first.value || first.name.localeCompare(second.name) ||
            first.key.localeCompare(second.key));
    }
    return { records, rows, checkedAt: Date.now() };
});

const readAssetListPage = async (filter, page, size) => {
    const result = await readData('GetAssetsStoreListKey', { ...filter, pageNo: page, pageSize: size });
    const meta = result && result.page;
    const total = nonnegativeInteger(meta && meta.total);
    const pages = nonnegativeInteger(meta && meta.p_n);
    if (!result || !Array.isArray(result.info) || total === null || pages === null ||
        pages !== Math.ceil(total / size) || Number(meta.p) !== page ||
        result.info.length !== Math.min(size, Math.max(0, total - (page - 1) * size))) {
        throw makeError('loadFailed');
    }
    return { records: result.info, page, pages: Math.max(1, pages), total };
};

const readStatusReport = force => readCached('status', null, force, async () => {
    // The legacy status report accepts a token that the authenticated asset list may reject.
    const { total } = await readAssetListPage({}, 1, 1);
    const data = await readData('GetAssetStatusCountKey', {});
    if (!Array.isArray(data) || data.some(row => !row || nonnegativeInteger(row.TotalNumber) === null)) {
        throw makeError('loadFailed');
    }
    const rows = buildAssetStatusRows(data);
    if (rows.reduce((sum, row) => sum + row.value, 0) !== total) throw makeError('loadFailed');
    return { rows, checkedAt: Date.now() };
});

const readCabinetCapacity = (config, force, equipment = false) => {
    const { serverId, areaId, column, cabinetIds, includeAllCabinets } = config;
    if (!includeAllCabinets && !cabinetIds.length && (!serverId || !areaId)) {
        return Promise.resolve({ rows: [], checkedAt: null, verifiedCount: 0, requestedCount: 0, unverifiedCabinets: [] });
    }
    const scope = [serverId, areaId, column, cabinetIds.slice().sort(), Boolean(includeAllCabinets)];
    return readCached(equipment ? 'equipmentCapacity' : 'capacity', scope, force, async entry => {
        const catalog = await readCached('catalog', null, force, () => loadCabinetCatalog());
        const cabinets = selectChartCabinets(catalog, config);
        const catalogIds = new Set(catalog.map(cabinet => cabinet.id));
        const missing = cabinetIds.filter(id => !catalogIds.has(id)).map(id => ({ id, name: id }));
        entry.cabinets = new Set([...cabinets, ...missing].map(cabinet => cabinet.id));
        const read = equipment ? readCabinetSnapshot : readCabinetOverview;
        const results = await Promise.allSettled(cabinets.slice(0, MAX_CABINETS).map(cabinet => read(cabinet.id, force)));
        const denied = results.find(result => result.status === 'rejected' &&
            ['authRequired', 'operationChanged', 'paused'].some(key => hasError(result.reason, key)));
        if (denied) throw denied.reason;
        const snapshots = results.map(result => result.status === 'fulfilled' ? result.value : null);
        const rows = buildCabinetChartRows(cabinets, snapshots).map((row, index) => ({
            ...row, metrics: snapshots[index] && snapshots[index].capacityMetrics,
        }));
        const verified = rows.filter(row => row.valid);
        const missingRows = buildCabinetChartRows(missing, []);
        const checkedAt = verified.reduce((earliest, row) => !earliest || row.checkedAt < earliest ? row.checkedAt : earliest, null);
        return { rows, missingRows, checkedAt, verifiedCount: verified.length, requestedCount: rows.length + missingRows.length,
            unverifiedCabinets: [...rows.filter(row => !row.valid), ...missingRows] };
    });
};

export const readAssetChartData = async (kind, config, force = false) => {
    const normalized = normalizeAssetChartConfig(kind, config);
    if (kind === 'assetType') {
        const { rows, checkedAt } = await readTypeReport(normalized.assetCategory, force);
        return { rows: rows.map(row => row.key === UNCLASSIFIED ? { ...row, name: t('dataDetails.statusLabels.unknown') } : row), checkedAt };
    }
    if (kind === 'assetStatus') return readStatusReport(force);
    if (assetReportKind(kind)) {
        const { records, checkedAt } = await readTypeReport(normalized.assetCategory, force);
        const rows = buildAssetAnalysisRows(kind, records, checkedAt);
        if (kind !== 'assetModel' || !rows.length) return { rows, checkedAt };
        try {
            const brands = await readModelBrands(force);
            return { rows: rows.map(row => brands.get(row.key) ? { ...row, name: brands.get(row.key) + ' / ' + row.name } : row), checkedAt };
        } catch (error) {
            return { rows, checkedAt, modelBrandsUnavailable: true };
        }
    }
    if (equipmentCapacityKind(kind)) {
        const { rows, requestedCount } = await readCabinetCapacity(normalized, force, true);
        const map = rows.map(row => {
            const metric = normalizeEquipmentCapacity(kind, row.metrics);
            return { key: row.key, name: row.name, column: row.column, serverId: row.serverId, areaId: row.areaId,
                serverName: row.serverName, areaName: row.areaName, checkedAt: row.checkedAt, valid: Boolean(metric), ...metric };
        });
        const verified = map.filter(row => row.valid);
        const checkedAt = verified.reduce((earliest, row) => earliest === null ? row.checkedAt : Math.min(earliest, row.checkedAt), null);
        return { rows: map, checkedAt, verifiedCount: verified.length, requestedCount };
    }
    if (kind === 'cabinetRank' || kind === 'columnCapacity') {
        const { rows, missingRows = [], ...status } = await readCabinetCapacity(normalized, force);
        return { ...status, rows: kind === 'cabinetRank' ? [...rows, ...missingRows] : buildColumnChartRows(rows) };
    }
    throw makeError('invalidRequest');
};

export const readAssetChartDetails = async (kind, config, detailKeys, page = 1) => {
    if (!Number.isSafeInteger(page) || page < 1 || !Array.isArray(detailKeys) || !detailKeys.length) {
        throw makeError('invalidRequest');
    }
    if (assetReportKind(kind)) {
        const categories = [UNCLASSIFIED, 'unknownDate', 'expired', 'dueMonth', 'dueQuarter', 'later'];
        const keys = new Set(detailKeys.map(key => categories.includes(key) ? key : cabinetId(key)));
        if (keys.has('')) throw makeError('invalidRequest');
        const { records, checkedAt } = await readTypeReport(normalizeAssetChartConfig(kind, config).assetCategory);
        const matches = records.filter(record => assetGroupMatches(kind, record, checkedAt, keys));
        const total = matches.length, pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        const currentPage = Math.min(page, pages);
        const rows = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(normalizeAsset);
        return { rows, page: currentPage, pages, total };
    }
    if (kind === 'assetStatus' && detailKeys.length === 1 && /^[A-Za-z0-9_-]{1,32}$/.test(detailKeys[0])) {
        const [status] = detailKeys;
        return readCached('statusDetails', [status, page], false, async () => {
            const { records, ...pagination } = await readAssetListPage({ AssetStatus: status }, page, PAGE_SIZE);
            const rows = records.map(record => {
                if (!record) throw makeError('loadFailed');
                return normalizeAsset(record);
            });
            if (rows.some(row => !row.id || row.status !== status) || new Set(rows.map(row => row.id)).size !== rows.length) {
                throw makeError('loadFailed');
            }
            return { rows, ...pagination };
        });
    }
    throw makeError('invalidRequest');
};
