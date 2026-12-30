export const PROTOCOL_SESSION_CACHE_TTL_MS = 10 * 60 * 1000;
export const HISTORY_SESSION_CACHE_TTL_MS = 3 * 60 * 1000;
export const HISTORY_PARAM_SESSION_CACHE_TTL_MS = 10 * 60 * 1000;
export const LOGO_SESSION_CACHE_TTL_MS = 10 * 60 * 1000;
export const MAX_HISTORY_SESSION_CACHE_ENTRIES = 10;

const SHARED_CACHE_PROP = '__VIBUILDER_PREVIEW_SHARED_CACHE_V1__';

const isUsableResponse = (response) => Boolean(
    response
    && typeof response === 'object'
    && Number(response.code) === 100
    && Array.isArray(response.data)
);

const sortUniqueStrings = (values) => Array.from(
    new Set((Array.isArray(values) ? values : [])
        .map((v) => (v === undefined || v === null ? '' : String(v).trim()))
        .filter(Boolean))
).sort();

export const resolveSharedCacheHostWindow = (currentWindow = (typeof window !== 'undefined' ? window : null)) => {
    if (!currentWindow) return null;
    let candidate = currentWindow;
    try {
        if (currentWindow.parent && currentWindow.parent !== currentWindow && currentWindow.parent.location) {
            // Accessing location.origin throws SecurityError on cross-origin parents.
            if (currentWindow.parent.location.origin === currentWindow.location.origin) {
                candidate = currentWindow.parent;
            }
        }
    } catch (err) {
        candidate = currentWindow;
    }
    return candidate;
};

const cloneIntoHostRealm = (hostWindow, payload) => {
    try {
        const jsonApi = (hostWindow && hostWindow.JSON) ? hostWindow.JSON : JSON;
        return jsonApi.parse(JSON.stringify(payload));
    } catch (err) {
        return null;
    }
};

const getOrInitSharedStore = (hostWindow) => {
    if (!hostWindow) return null;
    try {
        let store = hostWindow[SHARED_CACHE_PROP];
        if (!store || typeof store !== 'object') {
            const objCtor = hostWindow.Object || Object;
            store = new objCtor();
            store.protocol = new objCtor();
            store.historyOrder = new (hostWindow.Array || Array)();
            store.historyByKey = new objCtor();
            store.logo = null;
            hostWindow[SHARED_CACHE_PROP] = store;
        }
        return store;
    } catch (err) {
        return null;
    }
};

export const buildHistorySessionCacheKey = (host, group, dayKey, spareSignature = '') => {
    const safeHost = String(host || '').trim();
    const devIds = sortUniqueStrings(group && group.historyDeviceIds).join(',');
    const cmdTypes = sortUniqueStrings(group && group.historyCommandTypes).join(',');
    const lookbackDays = (group && group.historyLookbackDays) || 8;
    return `${safeHost}\u0000${devIds}\u0000${cmdTypes}\u0000${lookbackDays}\u0000${String(dayKey || '')}\u0000${String(spareSignature || '')}`;
};

export const buildHistoryParamSessionCacheKey = (host, group, dayKey) => {
    const safeHost = String(host || '').trim();
    const paramIds = sortUniqueStrings(group && group.historyParameterIds).join(',');
    const lookbackDays = (group && group.historyLookbackDays) || 8;
    return `param\u0000${safeHost}\u0000${paramIds}\u0000${lookbackDays}\u0000${String(dayKey || '')}`;
};

export const buildSpareHistorySignature = (spareMap) => {
    if (!spareMap || typeof spareMap !== 'object') return '';
    const servers = Object.keys(spareMap).sort();
    if (servers.length === 0) return '';
    return servers.map((serverIp) => {
        const entry = spareMap[serverIp] || {};
        const devs = sortUniqueStrings(entry.devkey).join(',');
        const cmds = sortUniqueStrings(entry.cmdtype).join(',');
        const pairs = sortUniqueStrings(entry.devTodev).join(',');
        return `${serverIp}:${devs}:${cmds}:${pairs}`;
    }).join('|');
};

export const createPreviewSessionCache = ({
    enabled = true,
    maxHistoryEntries = MAX_HISTORY_SESSION_CACHE_ENTRIES,
    hostWindow = undefined,
} = {}) => {
    const protocolEntries = new Map();
    const protocolInflight = new Map();
    const historyEntries = new Map();
    const historyInflight = new Map();
    let logoEntry = null;
    let logoInflight = null;

    const getShared = () => {
        if (!enabled) return { win: null, store: null };
        const win = hostWindow !== undefined ? hostWindow : resolveSharedCacheHostWindow();
        if (!win) return { win: null, store: null };
        return { win, store: getOrInitSharedStore(win) };
    };

    const touchLruEntry = (map, key, value) => {
        if (map.has(key)) {
            map.delete(key);
        } else if (map.size >= maxHistoryEntries) {
            const oldestKey = map.keys().next().value;
            if (oldestKey !== undefined) {
                map.delete(oldestKey);
            }
        }
        map.set(key, value);
    };

    const touchSharedHistory = (win, store, key, entrySnapshot) => {
        if (!store || !store.historyByKey || !Array.isArray(store.historyOrder)) return;
        const existingIdx = store.historyOrder.indexOf(key);
        if (existingIdx > -1) {
            store.historyOrder.splice(existingIdx, 1);
        } else if (store.historyOrder.length >= maxHistoryEntries) {
            const evicted = store.historyOrder.shift();
            if (evicted !== undefined) {
                delete store.historyByKey[evicted];
            }
        }
        store.historyOrder.push(key);
        store.historyByKey[key] = cloneIntoHostRealm(win, entrySnapshot);
    };

    const peekProtocol = (host, now = Date.now()) => {
        if (!enabled) return null;
        const key = String(host || '');
        const localEntry = protocolEntries.get(key);
        if (localEntry) {
            if (localEntry.expiresAt > now) {
                return localEntry;
            }
            protocolEntries.delete(key);
        }
        const { store } = getShared();
        if (store && store.protocol && store.protocol[key]) {
            const sharedEntry = store.protocol[key];
            if (sharedEntry && sharedEntry.expiresAt > now && Array.isArray(sharedEntry.normalized)) {
                const hydrated = {
                    response: sharedEntry.responseStub || { code: 100, data: [{ __sharedProtocolCache: true }] },
                    normalized: sharedEntry.normalized,
                    expiresAt: sharedEntry.expiresAt,
                };
                protocolEntries.set(key, hydrated);
                return hydrated;
            }
            delete store.protocol[key];
        }
        return null;
    };

    const getOrFetchProtocol = async (
        host,
        fetcher,
        normalizeFn,
        {
            forceRefresh = false,
            ttlMs = PROTOCOL_SESSION_CACHE_TTL_MS,
            now = Date.now(),
        } = {}
    ) => {
        if (!enabled) {
            return fetcher();
        }
        const key = String(host || '');
        if (!forceRefresh) {
            const cached = peekProtocol(key, now);
            if (cached) return cached.response;
            if (protocolInflight.has(key)) return protocolInflight.get(key);
        }

        const promise = (async () => {
            const response = await fetcher();
            if (isUsableResponse(response) && response.data.length > 0) {
                const normalized = typeof normalizeFn === 'function' ? normalizeFn(response) : null;
                const expiresAt = Date.now() + ttlMs;
                protocolEntries.set(key, {
                    response,
                    normalized,
                    expiresAt,
                });
                const { win, store } = getShared();
                if (store && store.protocol && Array.isArray(normalized)) {
                    // Store only the compact ~120KB normalized array + lightweight response stub on parent window
                    // so unloaded child iframes leave zero retained references and avoid 2.6MB raw duplication.
                    const cloned = cloneIntoHostRealm(win, {
                        responseStub: { code: 100, data: [{ __sharedProtocolCache: true }] },
                        normalized,
                        expiresAt,
                    });
                    if (cloned) {
                        store.protocol[key] = cloned;
                    }
                }
            }
            return response;
        })();

        protocolInflight.set(key, promise);
        try {
            return await promise;
        } finally {
            if (protocolInflight.get(key) === promise) {
                protocolInflight.delete(key);
            }
        }
    };

    const getOrFetchHistory = async (
        cacheKey,
        fetcher,
        {
            forceRefresh = false,
            ttlMs = HISTORY_SESSION_CACHE_TTL_MS,
            now = Date.now(),
        } = {}
    ) => {
        if (!enabled || !cacheKey) {
            return fetcher();
        }
        const key = String(cacheKey);
        if (!forceRefresh) {
            const existing = historyEntries.get(key);
            if (existing) {
                if (existing.expiresAt > now) {
                    touchLruEntry(historyEntries, key, existing);
                    return existing.response;
                }
                historyEntries.delete(key);
            }
            const { store } = getShared();
            if (store && store.historyByKey && store.historyByKey[key]) {
                const sharedHit = store.historyByKey[key];
                if (sharedHit && sharedHit.expiresAt > now && isUsableResponse(sharedHit.response)) {
                    const localHydrated = {
                        response: sharedHit.response,
                        expiresAt: sharedHit.expiresAt,
                    };
                    touchLruEntry(historyEntries, key, localHydrated);
                    return localHydrated.response;
                }
                delete store.historyByKey[key];
            }
            if (historyInflight.has(key)) {
                return historyInflight.get(key);
            }
        }

        const promise = (async () => {
            const response = await fetcher();
            if (isUsableResponse(response)) {
                const expiresAt = Date.now() + ttlMs;
                touchLruEntry(historyEntries, key, {
                    response,
                    expiresAt,
                });
                const { win, store } = getShared();
                if (store) {
                    touchSharedHistory(win, store, key, { response, expiresAt });
                }
            }
            return response;
        })();

        historyInflight.set(key, promise);
        try {
            return await promise;
        } finally {
            if (historyInflight.get(key) === promise) {
                historyInflight.delete(key);
            }
        }
    };

    const getOrFetchLogo = async (
        fetcher,
        {
            forceRefresh = false,
            ttlMs = LOGO_SESSION_CACHE_TTL_MS,
            now = Date.now(),
        } = {}
    ) => {
        if (!enabled) {
            return fetcher();
        }
        if (!forceRefresh) {
            if (logoEntry && logoEntry.expiresAt > now) {
                return logoEntry.response;
            }
            const { store } = getShared();
            if (store && store.logo && store.logo.expiresAt > now && store.logo.response) {
                logoEntry = {
                    response: store.logo.response,
                    expiresAt: store.logo.expiresAt,
                };
                return logoEntry.response;
            }
            if (logoInflight) {
                return logoInflight;
            }
        }

        const promise = (async () => {
            const response = await fetcher();
            if (response && typeof response === 'object' && Number(response.code) === 100) {
                const expiresAt = Date.now() + ttlMs;
                logoEntry = {
                    response,
                    expiresAt,
                };
                const { win, store } = getShared();
                if (store) {
                    store.logo = cloneIntoHostRealm(win, { response, expiresAt });
                }
            }
            return response;
        })();

        logoInflight = promise;
        try {
            return await promise;
        } finally {
            if (logoInflight === promise) {
                logoInflight = null;
            }
        }
    };

    const clear = () => {
        protocolEntries.clear();
        protocolInflight.clear();
        historyEntries.clear();
        historyInflight.clear();
        logoEntry = null;
        logoInflight = null;
        const { win } = getShared();
        if (win && win[SHARED_CACHE_PROP]) {
            try {
                delete win[SHARED_CACHE_PROP];
            } catch (err) {
                win[SHARED_CACHE_PROP] = null;
            }
        }
    };

    return {
        peekProtocol,
        getOrFetchProtocol,
        getOrFetchHistory,
        getOrFetchLogo,
        clear,
    };
};

const isJestTestEnv = typeof process !== 'undefined'
    && Boolean(process.env)
    && process.env.NODE_ENV === 'test';

export const defaultPreviewSessionCache = createPreviewSessionCache({
    enabled: !isJestTestEnv,
});

export const clearPreviewSessionCaches = () => {
    defaultPreviewSessionCache.clear();
};
