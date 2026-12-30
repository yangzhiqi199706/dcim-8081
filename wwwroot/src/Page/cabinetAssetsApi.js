import httpsend from '../Assets/httpsend';
import { cabinetId, normalizeCabinetCatalog, summarizeCabinetSlots } from './cabinetAssets';
import { isFrameActive } from './frameActivity';

const routes = ['GetCabinetListKey', 'GetCabinetDetailKey', 'GetCabinetUKey', 'GetAssetVisualizationKey', 'GetAssetsAllDetailKey',
    'GetAssetsStoreDetailKey', 'GetGroundingAssetsListKey', 'GetAssetsLocationKey', 'GetDeptListKey', 'GetEmpListKey', 'GetStoreLocationListKey',
    'GetSupplierListKey', 'GetTenantListKey', 'GetMaintenanceListKey',
    'GetAssetChangeInfoKey', 'GetRepairPlanKey', 'GetRepairPlanDetailKey', 'GetAssetsPutoutListKey',
    'GetRouteListKey', 'GetRouteVisualKey',
    'GetAssetsSurplusStatisticKey', 'GetAssetStatusCountKey', 'GetAssetsStoreListKey', 'GetBrandModelListKey', 'GetCabinetOverviewKey'];
export const createCabinetRequestQueue = (limit = 6) => {
    const maximum = Number.isInteger(limit) && limit >= 1 && limit <= 16 ? limit : 6;
    const tasks = [];let active = 0;
    const start = task => {
        active += 1;
        Promise.resolve().then(task.run).then(task.resolve, task.reject).finally(() => { active -= 1;drain(); });
    };
    const drain = () => {
        while (active < maximum && tasks.length) start(tasks.shift());
    };
    return run => new Promise((resolve, reject) => { tasks.push({ run, resolve, reject });drain(); });
};
const scheduleRead = createCabinetRequestQueue(6);
const scheduleReport = createCabinetRequestQueue(2);
const reportRoutes = new Set(['GetCabinetListKey', 'GetCabinetOverviewKey', 'GetAssetsSurplusStatisticKey',
    'GetAssetStatusCountKey', 'GetAssetsStoreListKey', 'GetBrandModelListKey']);
export const cabinetSession = () => localStorage.getItem('token') || localStorage.getItem('wl') || '';
const responseData = response => {
    if (response && [300, 401, 403].includes(Number(response.code))) throw new Error('cabinetAssets.authRequired');
    if (!response || Number(response.code) !== 100) throw new Error('cabinetAssets.loadFailed');
    return response.data;
};
export const cabinetAssetRequest = async (route, payload) => {
    if (!routes.includes(route)) throw new Error('cabinetAssets.invalidRequest');
    const token = cabinetSession();
    if (!token) throw new Error('cabinetAssets.authRequired');
    const schedule = reportRoutes.has(route) ? scheduleReport : scheduleRead;
    return schedule(async () => {
    if (cabinetSession() !== token) throw new Error('cabinetAssets.authRequired');
    if (!isFrameActive()) throw new Error('cabinetAssets.paused');
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer;
    try {
        const result = await Promise.race([httpsend.getData(route, { ...payload, token }, { timeout: 20000, silentErrors: true, ...(controller ? { signal: controller.signal } : {}) }),
            new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('cabinetAssets.loadFailed')), 20000); })]);
        if (cabinetSession() !== token) throw new Error('cabinetAssets.authRequired');
        // The shared HTTP client returns null for expired sessions.
        if (result === null) throw new Error('cabinetAssets.authRequired');
        responseData(result);
        return result;
    } finally { clearTimeout(timer);if (controller) controller.abort(); }
    });
};
export const loadCabinetCatalog = async (request = cabinetAssetRequest) => {
    const data = responseData(await request('GetCabinetListKey', { ComboBox: 'all' }));
    if (!Array.isArray(data) && !(data && Array.isArray(data.info))) throw new Error('cabinetAssets.loadFailed');
    return normalizeCabinetCatalog(data);
};
export const loadCabinetSnapshot = async (id, request = cabinetAssetRequest) => {
    if (!cabinetId(id)) throw new Error('cabinetAssets.unbound');
    const results = await Promise.allSettled([
        request('GetCabinetDetailKey', { id }), request('GetCabinetUKey', { id }), request('GetAssetVisualizationKey', { CabinetId: id }),
    ]);
    const data = index => {
        if (results[index].status !== 'fulfilled') throw results[index].reason;
        return responseData(results[index].value);
    };
    const cabinet = data(0), slots = data(1);
    if (!cabinet || cabinetId(cabinet.id) !== String(id) || !Array.isArray(slots)) throw new Error('cabinetAssets.loadFailed');
    let capacity;
    try { capacity = data(2); } catch (error) {
        if (error.message === 'cabinetAssets.authRequired') throw error;
        capacity = {};
    }
    const capacityMetrics = {};
    ['RatedPower', 'UsedPower', 'PreUsedPower', 'RatedWeight', 'UsedWeight', 'PreUsedWeight'].forEach(field => {
        if (capacity && capacity[field] != null) capacityMetrics[field] = capacity[field];
    });
    return { cabinet, capacityMetrics, summary: summarizeCabinetSlots(slots, capacity && capacity.RatedU, id), checkedAt: Date.now() };
};
export const loadCabinetAssetDetail = async (id, allowedIds, request = cabinetAssetRequest) => {
    if (!cabinetId(id) || !allowedIds.includes(String(id))) throw new Error('cabinetAssets.invalidRequest');
    const data = responseData(await request('GetAssetsAllDetailKey', { id }));
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.keys(data).length) throw new Error('cabinetAssets.loadFailed');
    return data;
};

const cache = new Map(), pending = new Map();
const overviewCache = new Map(), overviewPending = new Map();
const revisions = new Map();
const scopedKey = (id, session) => JSON.stringify([String(id), session]);
const cacheSnapshot = (target, key, value) => {
    target.set(key, value);
    if (target.size > 100) target.delete(target.keys().next().value);
};
export const invalidateCabinetSnapshot = id => {
    const key = scopedKey(id, cabinetSession());
    revisions.set(key, (revisions.get(key) || 0) + 1);
    cache.delete(key);
    pending.delete(key);
    overviewCache.delete(key);
    overviewPending.delete(key);
    window.dispatchEvent(new CustomEvent('cabinet-assets-changed', { detail: { cabinetId: String(id) } }));
};
const memoizedRead = (key, force, savedValues, inFlight, load) => {
    if (inFlight.has(key)) return inFlight.get(key);
    const saved = savedValues.get(key);
    if (!force && saved && Date.now() - saved.checkedAt < 10000) return Promise.resolve(saved);
    const revision = revisions.get(key) || 0;
    const promise = load().then(value => {
        if (revision !== (revisions.get(key) || 0)) throw new Error('cabinetAssets.operationChanged');
        cacheSnapshot(savedValues, key, value);
        return value;
    }).catch(error => {
        if (revision === (revisions.get(key) || 0)) savedValues.delete(key);
        throw error;
    }).finally(() => { if (inFlight.get(key) === promise) inFlight.delete(key); });
    inFlight.set(key, promise);
    return promise;
};

export const readCabinetSnapshot = (id, force = false) =>
    memoizedRead(scopedKey(id, cabinetSession()), force, cache, pending, () => loadCabinetSnapshot(id));

const OVERVIEW_BATCH_SIZE = 50;
const overviewBatches = new Map();
const legacySessions = new Set();

const parseOverview = (data, ids) => {
    if (!Array.isArray(data)) throw new Error('cabinetAssets.loadFailed');
    const expected = new Set(ids), snapshots = new Map(), checkedAt = Date.now();
    for (const row of data) {
        const id = cabinetId(row && row.cabinet && row.cabinet.id);
        if (!expected.has(id) || snapshots.has(id) || !Array.isArray(row.slots) ||
            row.slots.some(slot => !Array.isArray(slot) || slot.length !== 3)) {
            throw new Error('cabinetAssets.loadFailed');
        }
        const slots = row.slots.map(([ULocation, AssetsId, UStatus]) => ({ CabinetId: id, ULocation, AssetsId, UStatus }));
        snapshots.set(id, { cabinet: row.cabinet, checkedAt, summary: summarizeCabinetSlots(slots, row.ratedU, id) });
    }
    return snapshots;
};

const flushOverviewBatch = async (session, reads) => {
    const legacy = () => reads.forEach(({ id, force, resolve, reject }) =>
        readCabinetSnapshot(id, force).then(resolve, reject));
    if (cabinetSession() !== session) {
        reads.forEach(({ reject }) => reject(new Error('cabinetAssets.authRequired')));
        return;
    }
    if (legacySessions.has(session)) {
        legacy();
        return;
    }
    try {
        const ids = [...new Set(reads.map(read => read.id))];
        const data = responseData(await cabinetAssetRequest('GetCabinetOverviewKey', { CabinetIds: ids.join(',') }));
        const snapshots = parseOverview(data, ids);
        reads.forEach(({ id, resolve, reject }) => {
            if (snapshots.has(id)) resolve(snapshots.get(id));
            else reject(new Error('cabinetAssets.loadFailed'));
        });
    } catch (error) {
        if (error && [404, 405].includes(error.status) && cabinetSession() === session) {
            legacySessions.add(session);
            if (legacySessions.size > 8) legacySessions.delete(legacySessions.values().next().value);
            legacy();
        } else {
            reads.forEach(({ reject }) => reject(error));
        }
    }
};

const queueOverview = (id, session, force) => new Promise((resolve, reject) => {
    if (!overviewBatches.has(session)) {
        overviewBatches.set(session, []);
        Promise.resolve().then(() => {
            const reads = overviewBatches.get(session);
            overviewBatches.delete(session);
            for (let i = 0; i < reads.length; i += OVERVIEW_BATCH_SIZE) {
                void flushOverviewBatch(session, reads.slice(i, i + OVERVIEW_BATCH_SIZE));
            }
        });
    }
    overviewBatches.get(session).push({ id, force, resolve, reject });
});

export const readCabinetOverview = (value, force = false) => {
    const id = cabinetId(value), session = cabinetSession();
    if (!id) return Promise.reject(new Error('cabinetAssets.unbound'));
    if (!session) return Promise.reject(new Error('cabinetAssets.authRequired'));
    return memoizedRead(scopedKey(id, session), force, overviewCache, overviewPending, () => queueOverview(id, session, force));
};
