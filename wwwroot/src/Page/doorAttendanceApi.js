import httpsend from '../Assets/httpsend';
import { doorCollectorBase } from '../config/endpoints';
import { filterDoorEvents } from './doorAttendance';

export const attendanceSession = () => localStorage.getItem('token') || localStorage.getItem('wl') || '';

const PROTOCOL_BRAND = {
    '14001': 'hik',
    '14002': 'zkt',
    '14005': 'zkt',
};

let viEndpointUnsupported = false;
const deviceCatalogCache = { token: '', ts: 0, devices: [] };
const userDirectoryCache = new Map();
const hikSyncState = new Map();

export function resetDoorApiCache() {
    viEndpointUnsupported = false;
    deviceCatalogCache.token = '';
    deviceCatalogCache.ts = 0;
    deviceCatalogCache.devices = [];
    userDirectoryCache.clear();
    hikSyncState.clear();
}

const getDoorCollectorBase = () => {
    const runtime = typeof window !== 'undefined' && window.__RUNTIME_ENDPOINTS__;
    if (runtime && runtime.doorCollectorBase) {
        return String(runtime.doorCollectorBase).replace(/\/+$/, '');
    }
    return String(doorCollectorBase || '').replace(/\/+$/, '');
};

const isViDoorEndpointEnabled = () => {
    const runtime = typeof window !== 'undefined' && window.__RUNTIME_ENDPOINTS__;
    return Boolean(runtime && runtime.enableViDoorAttendanceEndpoint === true);
};

export async function triggerHikCollector(devId, signal, timeoutMs = 6000) {
    const base = getDoorCollectorBase();
    if (!base || typeof fetch !== 'function') return false;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer;
    const onParentAbort = () => { if (ctrl) ctrl.abort(); };
    if (signal && ctrl) {
        if (signal.aborted) return false;
        signal.addEventListener('abort', onParentAbort, { once: true });
    }
    if (ctrl) {
        timer = setTimeout(() => ctrl.abort(), timeoutMs);
    }
    try {
        const url = `${base}/hik?DevId=${encodeURIComponent(String(devId))}`;
        const res = await fetch(url, {
            method: 'GET',
            mode: 'cors',
            cache: 'no-store',
            ...(ctrl ? { signal: ctrl.signal } : {}),
        });
        return Boolean(res && res.ok);
    } catch (e) {
        return false;
    } finally {
        clearTimeout(timer);
        if (signal && ctrl) signal.removeEventListener('abort', onParentAbort);
    }
}

export async function syncHikDoorEvents(devices, token, { minGapMs = 4500, signal } = {}) {
    if (!token || !Array.isArray(devices) || !devices.length) return;
    const hikIds = Array.from(new Set(
        devices
            .filter(d => d && (String(d.protocol) === '14001' || d.brand === 'hik'))
            .map(d => String(d.id))
            .filter(Boolean)
    ));
    if (!hikIds.length) return;

    await Promise.all(hikIds.map(devId => {
        const now = Date.now();
        const entry = hikSyncState.get(devId);
        if (entry && entry.inFlight) return entry.inFlight;
        if (entry && (now - entry.lastDone) < minGapMs) return Promise.resolve();

        const task = (async () => {
            try {
                await httpsend.getData('ChangeDoorParamKey', {
                    token,
                    DevId: devId,
                    attSync: 1,
                }, { signal, silentErrors: true, timeout: 8000 });
                await triggerHikCollector(devId, signal, 6000);
            } catch (e) {
                // Best-effort hardware sync; always continue reading DB records.
            } finally {
                hikSyncState.set(devId, { inFlight: null, lastDone: Date.now() });
            }
        })();
        hikSyncState.set(devId, { inFlight: task, lastDone: entry ? entry.lastDone : 0 });
        return task;
    }));
}

const pad2 = n => String(n).padStart(2, '0');
const formatDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export function resolveDateWindow(range, start, end, now = new Date()) {
    if (range === 'custom' && start && end) {
        return { startDateTime: `${start} 00:00:00`, endDateTime: `${end} 23:59:59` };
    }
    const endDate = formatDate(now);
    if (range === 'week') {
        const startObj = new Date(now.getTime() - 6 * 86400000);
        return { startDateTime: `${formatDate(startObj)} 00:00:00`, endDateTime: `${endDate} 23:59:59` };
    }
    return { startDateTime: `${endDate} 00:00:00`, endDateTime: `${endDate} 23:59:59` };
}

const extractList = (res) => {
    if (!res || res.code !== 100 || !res.data) return [];
    if (Array.isArray(res.data)) return res.data;
    if (Array.isArray(res.data.info)) return res.data.info;
    if (Array.isArray(res.data.rows)) return res.data.rows;
    if (Array.isArray(res.data.devices)) return res.data.devices;
    return [];
};

const normalizeDeviceRow = (row) => {
    if (!row || typeof row !== 'object') return null;
    const id = String(row.id || row.DevId || row.DevID || '');
    const protocol = String(row.ProtocolCode || row.protocol || '');
    const brand = row.brand || PROTOCOL_BRAND[protocol];
    if (!id || !brand) return null;
    if (String(row.status) === '-1' || String(row.status) === '0') return null;
    return {
        id,
        brand,
        protocol: protocol || (brand === 'hik' ? '14001' : '14002'),
        name: String(row.DeviceName || row.name || id),
        ip: String(row.DeviceIP || row.ip || ''),
        serialNumber: String(row.SerialNumber || row.sn || ''),
        deviceStatus: row.DeviceStatus !== undefined && row.DeviceStatus !== null ? String(row.DeviceStatus) : '',
    };
};

export async function readDoorDevicesLive(token, signal) {
    if (!token || token !== attendanceSession()) throw new Error('auth');
    const res = await httpsend.getData('GetDeviceListKey', {
        token,
        DeviceClass: '14',
        ComboBox: 'all',
    }, { signal, silentErrors: true, timeout: 15000 });
    if (token !== attendanceSession() || !res) throw new Error('auth');
    if (res.code === 403 || res.code === 401) throw new Error('denied');
    const devices = extractList(res).map(normalizeDeviceRow).filter(Boolean);
    deviceCatalogCache.token = token;
    deviceCatalogCache.ts = Date.now();
    deviceCatalogCache.devices = devices;
    return devices;
}

async function getDeviceLookup(token, signal) {
    if (deviceCatalogCache.token === token && (Date.now() - deviceCatalogCache.ts) < 30000 && deviceCatalogCache.devices.length) {
        return deviceCatalogCache.devices;
    }
    try {
        return await readDoorDevicesLive(token, signal);
    } catch (e) {
        return deviceCatalogCache.token === token ? (deviceCatalogCache.devices || []) : [];
    }
}

export async function readDoorDeviceUsers(devId, token, signal, protocol = '14001') {
    const proto = String(protocol || '14001');
    const deviceScoped = proto === '14001' || proto === '14002';
    const key = `${token}:${devId}:${proto}`;
    const cached = userDirectoryCache.get(key);
    if (cached && (Date.now() - cached.ts) < 60000) {
        return cached;
    }
    const bucketMap = new Map();
    const cardMap = new Map();
    let users = [];
    try {
        const res = await httpsend.getData('GetEmpListKey', {
            token,
            ComboBox: 'all',
            ...(deviceScoped ? { DoorDeviceUsers: 1, DevId: devId } : {}),
        }, { signal, silentErrors: true, timeout: 12000 });
        const rawList = extractList(res);
        users = rawList.filter(item => (
            deviceScoped
                ? String(item.DevId || item.DevID || '') === String(devId)
                : String(item.status) === '1'
        ));
        users.forEach(item => {
            const name = String(item.PersonName || item.Name || item.RealName || item.name || '').trim();
            if (!name) return;
            const keys = deviceScoped
                ? [item.PersonNumber]
                : [item.PersonNumber, item.PersonAccount, item.Account, item.Pin, item.PersonNo, item.WorkCode];
            keys.forEach(rawKey => {
                if (rawKey === undefined || rawKey === null) return;
                const k = String(rawKey).trim();
                if (!k) return;
                const existing = bucketMap.get(k) || [];
                existing.push(name);
                bucketMap.set(k, existing);
            });
            const card = String(item.DoorCardNum || '').trim();
            if (card) {
                const existingCard = cardMap.get(card) || [];
                existingCard.push(name);
                cardMap.set(card, existingCard);
            }
        });
    } catch (e) {
        // User lookup is best-effort enrichment.
    }
    const nameMap = new Map();
    bucketMap.forEach((names, k) => {
        // Only resolve unambiguous unique matches, matching portal behavior.
        const uniq = Array.from(new Set(names));
        if (uniq.length === 1) nameMap.set(k, uniq[0]);
    });
    const cardNameMap = new Map();
    cardMap.forEach((names, k) => {
        const uniq = Array.from(new Set(names));
        if (uniq.length === 1) cardNameMap.set(k, uniq[0]);
    });
    const entry = { ts: Date.now(), users, count: users.length, nameMap, cardNameMap };
    userDirectoryCache.set(key, entry);
    return entry;
}

const normalizeFallbackAttRow = (row, device, userDir) => {
    const devId = String(row.DevId || row.DevID || (device && device.id) || '');
    const protocol = String(row.protocol || (device && device.protocol) || '14001');
    const isHik = protocol === '14001';
    const pin = String(row.Pin !== undefined && row.Pin !== null ? row.Pin : (row.pin || '')).trim();
    const cardNo = String(row.DoorCardNum || row.cardNo || '').trim();
    const hasEventPersonName = row.EventPersonName !== undefined && row.EventPersonName !== null;
    const eventPersonName = hasEventPersonName ? String(row.EventPersonName).trim() : '';
    const nameMap = userDir && userDir.nameMap;
    const cardNameMap = userDir && userDir.cardNameMap;
    let personName = '';
    if (isHik && !pin) {
        personName = '';
    } else if (isHik && hasEventPersonName) {
        // Align with native attendance list: Hikvision EventPersonName snapshot takes precedence;
        // an empty string snapshot means the device reported no name at event time.
        personName = eventPersonName;
    } else {
        let mappedName = (pin && nameMap && nameMap.get(pin)) || '';
        if (!mappedName && !isHik && String(row.Verify) === '4' && pin && cardNameMap) {
            mappedName = cardNameMap.get(pin) || '';
        }
        if (!mappedName && cardNo && cardNameMap) {
            mappedName = cardNameMap.get(cardNo) || '';
        }
        personName = mappedName || eventPersonName || row.personName || row.PersonName || row.Name || '';
    }
    return {
        id: `${devId}-${row.id || row.EventIndex || Math.random()}`,
        rawId: Number(row.id) || 0,
        devId,
        deviceName: (device && device.name) || row.deviceName || `#${devId}`,
        protocol,
        brand: PROTOCOL_BRAND[protocol] || (device && device.brand) || 'hik',
        pin,
        personName,
        cardNo,
        recordedAt: String(row.Time || row.recordedAt || row.create_time || ''),
        status: row.dataStatus !== undefined ? row.dataStatus : (row.status !== undefined ? row.status : ''),
        verify: row.Verify !== undefined ? row.Verify : (row.verify || ''),
        major: row.Workcode !== undefined && row.Workcode !== '' ? row.Workcode : row.major,
        minor: row.SiteCode !== undefined && row.SiteCode !== '' ? row.SiteCode : row.minor,
    };
};

const MAX_FILTERED_SCAN_PAGES = 5;
const FILTERED_SCAN_PAGE_SIZE = 200;

async function readFallbackRecords(payload, token, signal) {
    const deviceIds = Array.isArray(payload.deviceIds) ? payload.deviceIds.map(String).filter(Boolean) : [];
    if (!deviceIds.length) return { rows: [], hasNext: false };

    const catalog = await getDeviceLookup(token, signal);
    const deviceMap = new Map(catalog.map(d => [String(d.id), d]));
    if (payload.autoSyncHik !== false) {
        const targetDevices = deviceIds.map(devId => deviceMap.get(devId) || { id: devId, protocol: '14001', brand: 'hik' });
        const minGapMs = Math.max(4000, ((Number(payload.syncGapSec) || 5) * 1000) - 800);
        await syncHikDoorEvents(targetDevices, token, { minGapMs, signal });
    }
    const { startDateTime, endDateTime } = resolveDateWindow(payload.range, payload.start, payload.end);
    const page = Math.max(1, Number(payload.page) || 1);
    const size = Math.max(1, Number(payload.size) || 15);
    const eventFilter = payload.eventFilter || 'all';
    const needsFilterScan = !payload.fetchAll && eventFilter !== 'all';
    const targetFilteredCount = page * size + 1;
    const rawFetchSize = payload.fetchAll ? 500 : Math.min(200, targetFilteredCount);

    const results = await Promise.all(deviceIds.map(async (devId) => {
        const device = deviceMap.get(devId) || { id: devId, protocol: '14001', brand: 'hik', name: `#${devId}` };
        const userDir = await readDoorDeviceUsers(devId, token, signal, device.protocol);

        if (!needsFilterScan) {
            const attRes = await httpsend.getData('GetDoorZktAttListKey', {
                token,
                DevId: devId,
                startDateTime,
                endDateTime,
                search: payload.search || '',
                pageNo: 1,
                pageSize: rawFetchSize,
            }, { signal, silentErrors: true, timeout: 15000 });
            if (!attRes || attRes.code !== 100) {
                if (attRes && (attRes.code === 401 || attRes.code === 403)) throw new Error('denied');
                return { rows: [], total: 0, hasMore: false };
            }
            const list = extractList(attRes);
            const pageInfo = attRes.data && attRes.data.page ? attRes.data.page : null;
            const total = pageInfo ? Number(pageInfo.total || 0) : list.length;
            const hasMore = pageInfo ? (rawFetchSize < total) : (list.length >= rawFetchSize);
            const normalized = list.map(row => normalizeFallbackAttRow(row, device, userDir));
            return { rows: normalized, total, hasMore };
        }

        // Scan raw pages before slicing so Hikvision system/lock noise events never hide real person access records.
        const matchedRows = [];
        let hasMore = false;
        let total = 0;
        for (let scanPage = 1; scanPage <= MAX_FILTERED_SCAN_PAGES; scanPage += 1) {
            // eslint-disable-next-line no-await-in-loop
            const attRes = await httpsend.getData('GetDoorZktAttListKey', {
                token,
                DevId: devId,
                startDateTime,
                endDateTime,
                search: payload.search || '',
                pageNo: scanPage,
                pageSize: FILTERED_SCAN_PAGE_SIZE,
            }, { signal, silentErrors: true, timeout: 15000 });
            if (!attRes || attRes.code !== 100) {
                if (attRes && (attRes.code === 401 || attRes.code === 403)) throw new Error('denied');
                break;
            }
            const list = extractList(attRes);
            const pageInfo = attRes.data && attRes.data.page ? attRes.data.page : null;
            total = pageInfo ? Number(pageInfo.total || 0) : ((scanPage - 1) * FILTERED_SCAN_PAGE_SIZE + list.length);
            const normalized = list.map(row => normalizeFallbackAttRow(row, device, userDir));
            const filteredBatch = filterDoorEvents(normalized, eventFilter);
            matchedRows.push(...filteredBatch);
            const moreRawAvailable = pageInfo
                ? (scanPage * FILTERED_SCAN_PAGE_SIZE < total)
                : (list.length >= FILTERED_SCAN_PAGE_SIZE);
            hasMore = moreRawAvailable;
            if (!moreRawAvailable || list.length === 0 || matchedRows.length >= targetFilteredCount) {
                break;
            }
        }
        return { rows: matchedRows, total, hasMore };
    }));

    const merged = [];
    let anyHasMore = false;
    results.forEach(item => {
        merged.push(...item.rows);
        if (item.hasMore) anyHasMore = true;
    });
    merged.sort((a, b) => {
        const tCmp = String(b.recordedAt || '').localeCompare(String(a.recordedAt || ''));
        if (tCmp !== 0) return tCmp;
        return (b.rawId || 0) - (a.rawId || 0);
    });

    if (payload.fetchAll) {
        return {
            rows: merged,
            hasNext: anyHasMore,
            fallback: true,
        };
    }

    const startIdx = (page - 1) * size;
    const sliced = merged.slice(startIdx, startIdx + size);
    return {
        rows: sliced,
        hasNext: anyHasMore || merged.length > startIdx + size,
        fallback: true,
    };
}

export async function readAttendance(action, payload, token, signal) {
    if (!token || token !== attendanceSession()) throw new Error('auth');

    if (isViDoorEndpointEnabled() && !viEndpointUnsupported) {
        let response;
        let shouldFallback = false;
        try {
            response = await httpsend.getData('GetViDoorAttendanceKey', { ...payload, action, token },
                { signal, silentErrors: true, timeout: 15000 });
        } catch (error) {
            if (error && (error.status === 401 || error.status === 403)) throw new Error('denied');
            if (error && error.status === 404) {
                viEndpointUnsupported = true;
                shouldFallback = true;
            } else {
                throw new Error('failed');
            }
        }
        if (!shouldFallback) {
            if (token !== attendanceSession() || !response) throw new Error('auth');
            if (response.code === 403) throw new Error('denied');
            if (response.code === 404) {
                viEndpointUnsupported = true;
                shouldFallback = true;
            } else {
                const data = response.data;
                if (response.code !== 100 || !data || (action === 'devices'
                    ? !Array.isArray(data.devices)
                    : !Array.isArray(data.rows) || typeof data.hasNext !== 'boolean')) {
                    throw new Error('failed');
                }
                return data;
            }
        }
    }

    // Fallback to native DCIM 8086 door endpoints (GetDeviceListKey + GetDoorZktAttListKey)
    if (action === 'devices') {
        const devices = await readDoorDevicesLive(token, signal);
        return { devices, fallback: true };
    }
    return readFallbackRecords(payload || {}, token, signal);
}

export async function readDoorStatsRecords({ deviceIds, range = 'today', autoSyncHik = true, syncGapSec = 5, token, signal }) {
    if (!token || token !== attendanceSession()) throw new Error('auth');
    if (!Array.isArray(deviceIds) || !deviceIds.length) return [];
    const data = await readFallbackRecords({
        deviceIds,
        range,
        page: 1,
        size: 300,
        fetchAll: true,
        autoSyncHik,
        syncGapSec,
    }, token, signal);
    return data.rows || [];
}

const delay = (ms, signal) => new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
        reject(new Error('aborted'));
        return;
    }
    let timer = null;
    const onAbort = () => {
        if (timer !== null) clearTimeout(timer);
        reject(new Error('aborted'));
    };
    timer = setTimeout(() => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve();
    }, ms);
    if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
    }
});

const randomRequestKey = () => `vi-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;

export async function sendDoorRemoteCommand({ device, action = 'open', token, signal }) {
    if (!token || token !== attendanceSession()) throw new Error('auth');
    if (!device || !device.id) throw new Error('invalidDevice');
    const cachedDev = deviceCatalogCache.devices.find((d) => String(d.id) === String(device.id));
    const protocol = String(device.protocol || (cachedDev && cachedDev.protocol) || (device.brand === 'hik' ? '14001' : '14002'));

    if (protocol === '14002') {
        const res = await httpsend.getData('DoorRemoteControlKey', {
            token,
            action: 'send',
            DevId: device.id,
            Control: action,
            Confirmed: '1',
            RequestKey: randomRequestKey(),
        }, { signal, silentErrors: true, timeout: 15000 });
        if (!res || res.code !== 100) {
            throw new Error((res && res.msg) || 'failed');
        }
        const job = res.data && (res.data.job || res.data.id);
        if (!job) return { ok: true, state: 'sent', detail: res.msg || '' };
        for (let attempt = 0; attempt < 10; attempt += 1) {
            await delay(1500, signal);
            const stRes = await httpsend.getData('DoorRemoteControlKey', {
                token,
                action: 'status',
                DevId: device.id,
                job,
            }, { signal, silentErrors: true, timeout: 10000 });
            const state = stRes && stRes.data && String(stRes.data.state || stRes.data.State || '').toLowerCase();
            if (state === 'done' || state === 'succeeded' || state === 'success') {
                return { ok: true, state: 'succeeded', detail: stRes.data.result || stRes.data.Result || '' };
            }
            if (state === 'failed' || state === 'expired' || state === 'error') {
                throw new Error((stRes.data && (stRes.data.result || stRes.data.Result)) || 'failed');
            }
        }
        return { ok: true, state: 'timeout', detail: '' };
    }

    // Hikvision 14001 / ZKT Palm 14005 flow: CreateDoorZktCmdKey -> ChangeDoorParamKey -> poll GetDoorParamDetailKey
    if (action !== 'open') {
        throw new Error('unsupportedAction');
    }
    const createRes = await httpsend.getData('CreateDoorZktCmdKey', {
        token,
        DevID: device.id,
        DevAction: 1,
    }, { signal, silentErrors: true, timeout: 15000 });
    const cmdId = createRes && createRes.data && createRes.data.id;
    if (!createRes || createRes.code !== 100 || !cmdId) {
        throw new Error((createRes && createRes.msg) || 'failed');
    }

    const syncRes = await httpsend.getData('ChangeDoorParamKey', {
        token,
        DevId: device.id,
        cmd: cmdId,
    }, { signal, silentErrors: true, timeout: 15000 });
    if (!syncRes || syncRes.code !== 100) {
        throw new Error((syncRes && syncRes.msg) || 'failed');
    }

    if (protocol === '14001') {
        void triggerHikCollector(device.id, signal, 6000);
    }

    for (let attempt = 0; attempt < 10; attempt += 1) {
        await delay(2000, signal);
        const detailRes = await httpsend.getData('GetDoorParamDetailKey', {
            token,
            id: device.id,
            DevId: device.id,
        }, { signal, silentErrors: true, timeout: 10000 });
        if (detailRes && detailRes.code === 100 && detailRes.data && String(detailRes.data.cmd) === '0') {
            return { ok: true, state: 'succeeded', cmdId };
        }
    }
    return { ok: true, state: 'timeout', cmdId };
}

export async function readDoorRemoteHistory({ device, size = 5, token, signal }) {
    if (!token || token !== attendanceSession()) throw new Error('auth');
    if (!device || !device.id) return [];
    const cachedDev = deviceCatalogCache.devices.find((d) => String(d.id) === String(device.id));
    const protocol = String(device.protocol || (cachedDev && cachedDev.protocol) || (device.brand === 'hik' ? '14001' : '14002'));
    const route = protocol === '14002' ? 'DoorRemoteControlKey' : 'GetDoorZktCmdListKey';
    const params = protocol === '14002'
        ? { token, action: 'list', DevId: device.id, pageNo: 1, pageSize: size }
        : { token, DevID: device.id, DevId: device.id, pageNo: 1, pageSize: size };
    const res = await httpsend.getData(route, params, { signal, silentErrors: true, timeout: 12000 });
    const list = extractList(res);
    return list.slice(0, size).map((row, idx) => ({
        id: String(row.id || idx),
        time: String(row.create_time || row.CreateTime || ''),
        operator: String(row.EmpName || row.CreateEmpName || row.EmpId || '-'),
        action: String(row.DevAction) === '5' ? 'unalarm' : 'open',
        state: String(row.State || row.state || ''),
        result: String(row.Result || row.result || ''),
    }));
}
