import { mainApiBase } from '../../../config/endpoints';
import { normalizeDataSourceHost } from '../../../Assets/dataSource';
import { readGlobalDataSource } from '../../../Assets/globalDataSource';
import { t } from '../../../i18n';
import {
    cabinetId as parseValidCabinetId,
    cabinetText,
    normalizeCabinetConfig,
} from '../../cabinetAssets';
export const defaultTelemetryRequester = async (host, route, payload) => {
    const mod = await import('../../../Assets/httpsend');
    const client = mod.default || mod;
    return client.getDataFrom(host, route, payload);
};

export const loadMicroModuleCabinetCatalog = async (requester = defaultTelemetryRequester) => {
    const api = await import('../../cabinetAssetsApi');
    if (typeof api.cabinetSession === 'function' && api.cabinetSession()) {
        return api.loadCabinetCatalog();
    }
    return api.loadCabinetCatalog((route, payload) => requester('', route, payload));
};

export const createDefaultCabinetReader = (requester = defaultTelemetryRequester) => async (cabId) => {
    const api = await import('../../cabinetAssetsApi');
    if (typeof api.cabinetSession === 'function' && api.cabinetSession()) {
        try {
            return await api.readCabinetSnapshot(cabId);
        } catch (err) {
            return api.readCabinetOverview(cabId);
        }
    }
    return api.loadCabinetSnapshot(cabId, (route, payload) => requester('', route, payload));
};

const assetDetailCacheByKey = new Map();

export const clearMicroModuleAssetDetailCache = () => {
    assetDetailCacheByKey.clear();
};

export const fetchMicroModuleCabinetAssetDetail = async (
    cabinetIdVal,
    assetIdVal,
    allowedIds = [],
    requester = defaultTelemetryRequester
) => {
    const cleanAssetId = parseValidCabinetId(assetIdVal);
    if (!cleanAssetId) {
        throw new Error('cabinetAssets.invalidRequest');
    }
    const cleanAllowed = Array.isArray(allowedIds) && allowedIds.length > 0
        ? allowedIds.map((id) => String(id))
        : [cleanAssetId];
    const cacheKey = `${trimStr(cabinetIdVal, 64)}:${cleanAssetId}`;
    const cached = assetDetailCacheByKey.get(cacheKey);
    if (cached && Date.now() - cached.loadedAt < 30000) {
        return cached.data;
    }
    const api = await import('../../cabinetAssetsApi');
    let detail;
    if (typeof api.cabinetSession === 'function' && api.cabinetSession()) {
        detail = await api.loadCabinetAssetDetail(cleanAssetId, cleanAllowed);
    } else {
        detail = await api.loadCabinetAssetDetail(
            cleanAssetId,
            cleanAllowed,
            (route, payload) => requester('', route, payload)
        );
    }
    assetDetailCacheByKey.set(cacheKey, { data: detail, loadedAt: Date.now() });
    if (assetDetailCacheByKey.size > 120) {
        assetDetailCacheByKey.delete(assetDetailCacheByKey.keys().next().value);
    }
    return detail;
};

export const SCREEN_DATA_MODES = ['none', 'summary', 'device'];

export const LIGHT_STRIP_NORMAL_COLORS = Object.freeze(['#0ea5e9', '#22c55e', '#38bdf8']);

export const ALARM_LEVEL_VISUALS = Object.freeze({
    1: Object.freeze({
        level: 1,
        colorHex: '#38bdf8',
        pulseHz: 0.55,
        shortKey: 'microModule3D.alarmLevelShort_1',
        labelKey: 'microModule3D.alarmLevel_1',
    }),
    2: Object.freeze({
        level: 2,
        colorHex: '#facc15',
        pulseHz: 0.85,
        shortKey: 'microModule3D.alarmLevelShort_2',
        labelKey: 'microModule3D.alarmLevel_2',
    }),
    3: Object.freeze({
        level: 3,
        colorHex: '#f97316',
        pulseHz: 1.35,
        shortKey: 'microModule3D.alarmLevelShort_3',
        labelKey: 'microModule3D.alarmLevel_3',
    }),
    4: Object.freeze({
        level: 4,
        colorHex: '#ef4444',
        pulseHz: 2.1,
        shortKey: 'microModule3D.alarmLevelShort_4',
        labelKey: 'microModule3D.alarmLevel_4',
    }),
    5: Object.freeze({
        level: 5,
        colorHex: '#ff1e38',
        pulseHz: 3.2,
        shortKey: 'microModule3D.alarmLevelShort_5',
        labelKey: 'microModule3D.alarmLevel_5',
    }),
});

export const parseAlarmLevelNumber = (rawLevel) => {
    const num = Number(String(rawLevel === undefined || rawLevel === null ? '1' : rawLevel).trim());
    if (!Number.isFinite(num)) return 1;
    return Math.max(1, Math.min(5, Math.round(num)));
};

export const DEFAULT_THERMAL_MIN_C = 18;
export const DEFAULT_THERMAL_MAX_C = 32;

export const THERMAL_COLOR_STOPS = Object.freeze([
    Object.freeze({ t: 0.0, r: 2, g: 132, b: 199, hex: '#0284c7' }),
    Object.freeze({ t: 0.25, r: 6, g: 182, b: 212, hex: '#06b6d4' }),
    Object.freeze({ t: 0.5, r: 34, g: 197, b: 94, hex: '#22c55e' }),
    Object.freeze({ t: 0.72, r: 250, g: 204, b: 21, hex: '#facc15' }),
    Object.freeze({ t: 0.88, r: 249, g: 115, b: 22, hex: '#f97316' }),
    Object.freeze({ t: 1.0, r: 239, g: 68, b: 68, hex: '#ef4444' }),
]);

export const normalizeVideoChannelItem = (raw, idx = 0) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return {
        id: trimStr(raw.id, 64) || `vc-${idx + 1}`,
        channelId: trimStr(raw.channelId, 160),
        label: trimStr(raw.label, 120),
    };
};

export const normalizeVideoMonitorConfig = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {
            enabled: false,
            title: '',
            channels: [],
        };
    }
    const channels = Array.isArray(raw.channels)
        ? raw.channels
            .slice(0, 16)
            .map((item, idx) => normalizeVideoChannelItem(item, idx))
            .filter(Boolean)
        : [];
    return {
        enabled: Boolean(raw.enabled),
        title: trimStr(raw.title, 80),
        channels,
    };
};

const defaultVideoCatalogFetcher = async (queryString) => {
    try {
        const mod = await import('../../../Assets/httpsend');
        const client = mod.default || mod;
        if (typeof client.getVideoCatalog === 'function') {
            return await client.getVideoCatalog(queryString);
        }
    } catch (err) {
        // Ignore unavailable http client
    }
    return null;
};

const parseVideoOnlineFlag = (val) => {
    if (typeof val === 'string') {
        const up = val.trim().toUpperCase();
        if (['1', 'ON', 'ONLINE', 'TRUE'].includes(up)) return true;
        if (['0', 'OFF', 'OFFLINE', 'FALSE'].includes(up)) return false;
        return null;
    }
    if (val === true || val === 1) return true;
    if (val === false || val === 0) return false;
    return null;
};

const fetchCatalogVideoChannels = async (catalogFetcher = defaultVideoCatalogFetcher) => {
    const devRes = await catalogFetcher('operation=devices&page=1&count=1000');
    if (!devRes || Number(devRes.code) !== 0 || !devRes.data || !Array.isArray(devRes.data.list) || devRes.data.list.length === 0) {
        return [];
    }
    const collectLeaves = async (device, parentId, visited) => {
        if (!parentId || visited.has(parentId) || visited.size >= 48) return [];
        visited.add(parentId);
        const qs = `operation=tree&page=1&count=1000&deviceId=${encodeURIComponent(device.deviceId)}&parent=${encodeURIComponent(parentId)}`;
        const treeRes = await catalogFetcher(qs);
        if (!treeRes || Number(treeRes.code) !== 0 || !treeRes.data || !Array.isArray(treeRes.data.list)) {
            return [];
        }
        const devOnline = parseVideoOnlineFlag(device.online !== undefined ? device.online : device.onLine);
        const devLabel = trimStr(device.name, 80) || String(device.deviceId);
        const out = [];
        for (let i = 0; i < treeRes.data.list.length; i += 1) {
            const row = treeRes.data.list[i];
            if (!row) continue;
            const chId = trimStr(row.channelId || row.deviceId || row.id, 64);
            if (!chId) continue;
            const isParent = row.parent === true || row.parental === 1 || row.parental === '1';
            if (isParent) {
                // eslint-disable-next-line no-await-in-loop
                const nested = await collectLeaves(device, chId, visited);
                out.push(...nested);
            } else {
                const chName = trimStr(row.name, 80) || chId;
                if (/^(?:audio[\s_-]*out|\u97f3\u9891\u8f93\u51fa)/i.test(chName)) continue;
                const chOnline = devOnline === false
                    ? false
                    : parseVideoOnlineFlag(row.online !== undefined ? row.online : row.status);
                out.push({
                    label: `${devLabel}[${chName}]`,
                    value: `${device.deviceId}_${chId}`,
                    online: chOnline,
                });
            }
        }
        return out;
    };

    const lists = await Promise.all(devRes.data.list.map(async (dev) => {
        if (!dev || !dev.deviceId) return [];
        try {
            return await collectLeaves(dev, String(dev.deviceId), new Set());
        } catch (err) {
            return [];
        }
    }));
    return lists.flat();
};

const defaultVideoRequester = async (url, data = {}) => {
    const mod = await import('../../../Assets/httpsend');
    const client = mod.default || mod;
    return typeof client.getDataVideo === 'function' ? client.getDataVideo(url, data) : null;
};

export const fetchMicroModuleVideoChannels = async (videoRequester = null, catalogFetcher = defaultVideoCatalogFetcher) => {
    // 1. Modern same-origin DCIM video gateway (/api/v1/video/catalog on 8086)
    if (!videoRequester) {
        try {
            const catalogChannels = await fetchCatalogVideoChannels(catalogFetcher);
            if (catalogChannels.length > 0) {
                return catalogChannels;
            }
        } catch (err) {
            // Fall through to legacy 18080 gateway
        }
    }

    // 2. Legacy WVP gateway fallback (:18080 via httpsend.getDataVideo, runtime-configured credentials only)
    const legacyRequester = videoRequester || defaultVideoRequester;
    try {
        let authQuery = '';
        if (!videoRequester) {
            const mod = await import('../../../Assets/httpsend');
            const client = mod.default || mod;
            authQuery = typeof client.getLegacyVideoAuthQuery === 'function'
                ? client.getLegacyVideoAuthQuery()
                : '';
            if (!authQuery) return [];
        }
        const loginUrl = authQuery ? `api/user/login?${authQuery}` : 'api/user/login';
        const resLogin = await legacyRequester(loginUrl, {});
        if (!resLogin) return [];
        const resDev = await legacyRequester('api/device/query/devices?page=1&count=100', {});
        if (!resDev || !resDev.data || !Array.isArray(resDev.data.list) || resDev.data.list.length === 0) {
            return [];
        }
        const lists = await Promise.all(resDev.data.list.map(async (n) => {
            if (!n || !n.deviceId) return [];
            try {
                const channelUrl = `api/device/query/tree/${n.deviceId}?page=1&count=100&parentId=${n.deviceId}&onlyCatalog=false`;
                const resCh = await legacyRequester(channelUrl, {});
                if (resCh && resCh.data && Array.isArray(resCh.data.list)) {
                    return resCh.data.list
                        .filter((y) => y && y.id !== undefined && y.id !== null)
                        .map((y) => ({
                            label: `${trimStr(n.name, 80) || n.deviceId}[${trimStr(y.name, 80) || y.id}]`,
                            value: `${n.deviceId}_${y.id}`,
                        }));
                }
            } catch (err) {
                return [];
            }
            return [];
        }));
        return lists.flat();
    } catch (err) {
        return [];
    }
};

export const buildMicroModuleVideoUrl = (channelIds = [], baseOverride = null) => {
    const ids = (Array.isArray(channelIds) ? channelIds : [channelIds])
        .map((v) => trimStr(typeof v === 'object' && v ? v.channelId : v, 160))
        .filter(Boolean);
    if (ids.length === 0) return '';
    const base = baseOverride !== null && baseOverride !== undefined
        ? String(baseOverride)
        : (mainApiBase || '');
    const prefix = base ? (base.endsWith('/') ? base : `${base}/`) : '';
    if (ids.length === 1) {
        return `${prefix}donghuan-video-list.html?channel=${encodeURIComponent(ids[0])}`;
    }
    return `${prefix}donghuan-video-list.html?channel=${encodeURIComponent(ids[0])}&channels=${ids.map((id) => encodeURIComponent(id)).join(',')}`;
};

export const COMMAND_CONTROL_TONES = Object.freeze(['primary', 'success', 'warning', 'danger']);

export const normalizeCommandControlItem = (raw, idx = 0) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const tone = COMMAND_CONTROL_TONES.includes(raw.tone) ? raw.tone : 'primary';
    return {
        id: trimStr(raw.id, 64) || `cc-${idx + 1}`,
        label: trimStr(raw.label, 80),
        group: trimStr(raw.group, 60),
        sourceHost: safeNormalizeHost(raw.sourceHost),
        deviceId: trimStr(raw.deviceId, 64),
        deviceName: trimStr(raw.deviceName, 160),
        commandLabel: trimStr(raw.commandLabel, 120),
        command: trimStr(raw.command, 4096),
        tone,
    };
};

export const normalizeCommandControlConfig = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {
            enabled: false,
            title: '',
            requireConfirm: true,
            commands: [],
        };
    }
    const commands = Array.isArray(raw.commands)
        ? raw.commands
            .slice(0, 24)
            .map((item, idx) => normalizeCommandControlItem(item, idx))
            .filter(Boolean)
        : [];
    return {
        enabled: Boolean(raw.enabled),
        title: trimStr(raw.title, 80),
        requireConfirm: raw.requireConfirm !== false,
        commands,
    };
};

export const sendMicroModuleControlCommand = async (cmdItem, requester = defaultTelemetryRequester) => {
    if (!cmdItem || typeof cmdItem !== 'object') {
        throw new Error('command-invalid');
    }
    const deviceId = trimStr(cmdItem.deviceId, 64);
    const command = trimStr(cmdItem.command, 4096);
    if (!deviceId || !command) {
        throw new Error('command-missing-fields');
    }
    const host = resolveEffectiveSourceHost(cmdItem.sourceHost);
    const payload = {
        DevID: deviceId,
        Command: command,
        RecvData: '',
        SendState: '0',
    };

    // Check slave forwarding metadata if configured via localStorage or device detail
    let useSlave = false;
    try {
        useSlave = typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem('useSlaveId') === '1';
    } catch (err) {
        useSlave = false;
    }

    if (useSlave) {
        try {
            const detailRes = await requester(host, 'GetDeviceDetailKey', { id: deviceId });
            const devDetail = detailRes && Number(detailRes.code) === 100 ? detailRes.data : null;
            if (devDetail && !Array.isArray(devDetail) && devDetail.SlaveID) {
                const srvRes = await requester(host, 'GetServerListKey', { ComboBox: 'all' });
                const srv = srvRes && Array.isArray(srvRes.data)
                    ? srvRes.data.find((s) => s && String(s.ServerCode) === String(devDetail.ServerCode))
                    : null;
                const slaveHost = srv && srv.ServerIP ? safeNormalizeHost(srv.ServerIP) : '';
                if (!slaveHost) {
                    throw new Error('command-slave-server-missing');
                }
                const slaveSend = await requester(slaveHost, 'CreateDeviceCommandSendKey', {
                    DevID: String(devDetail.SlaveID),
                    Command: command,
                });
                if (!slaveSend || Number(slaveSend.code) !== 100) {
                    throw new Error('command-send-failed');
                }
                payload.RecvData = 'Accepted by slave server';
                payload.SendState = '1';
                await requester(host, 'CreateDeviceCommandSendKey', payload);
                return { ok: true };
            }
        } catch (err) {
            if (err && (err.message === 'command-slave-server-missing' || err.message === 'command-send-failed')) {
                throw err;
            }
        }
    }

    const res = await requester(host, 'CreateDeviceCommandSendKey', payload);
    if (!res || Number(res.code) !== 100) {
        throw new Error('command-send-failed');
    }
    return { ok: true, response: res };
};

export const THERMAL_SENSOR_POSITIONS = Object.freeze({
    front: Object.freeze({ key: 'front', xNorm: 0.16, zNorm: 0.5 }),
    middle: Object.freeze({ key: 'middle', xNorm: 0.5, zNorm: 0.5 }),
    rear: Object.freeze({ key: 'rear', xNorm: 0.84, zNorm: 0.5 }),
    rowA: Object.freeze({ key: 'rowA', xNorm: 0.5, zNorm: 0.78 }),
    rowB: Object.freeze({ key: 'rowB', xNorm: 0.5, zNorm: 0.22 }),
});

// Exclude threshold/limit/setpoint/alarm keys when auto-picking live air temperature or power values.
export const TELEMETRY_LIMIT_SETPOINT_RE = /\u9ad8\u9650|\u4f4e\u9650|\u4e0a\u9650|\u4e0b\u9650|\u8bbe\u5b9a|\u8bbe\u7f6e|\u9608\u503c|\u62a5\u8b66|\u544a\u8b66|\u4fdd\u62a4|\u504f\u5dee|\u56de\u5dee|\u6b7b\u533a|\u7d22\u5f15|limit|setpoint|alarm|thresh|offset|deadband/i;

export const normalizeThermalSensorBinding = (raw, idx = 0) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const posKey = Object.prototype.hasOwnProperty.call(THERMAL_SENSOR_POSITIONS, raw.position)
        ? raw.position
        : 'middle';
    const preset = THERMAL_SENSOR_POSITIONS[posKey];
    const xRaw = Number(raw.xNorm);
    const zRaw = Number(raw.zNorm);
    const xNorm = Number.isFinite(xRaw) ? Math.max(0.05, Math.min(0.95, Math.round(xRaw * 100) / 100)) : preset.xNorm;
    const zNorm = Number.isFinite(zRaw) ? Math.max(0.08, Math.min(0.92, Math.round(zRaw * 100) / 100)) : preset.zNorm;
    return {
        id: trimStr(raw.id, 64) || `ts-${idx + 1}`,
        label: trimStr(raw.label, 80),
        position: posKey,
        xNorm,
        zNorm,
        sourceHost: safeNormalizeHost(raw.sourceHost),
        deviceId: trimStr(raw.deviceId, 64),
        deviceName: trimStr(raw.deviceName, 160),
        pointKey: trimStr(raw.pointKey, 160),
    };
};

export const normalizeThermalOverlayConfig = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {
            enabled: false,
            showHeatmap: true,
            showAirflow: true,
            minTempC: DEFAULT_THERMAL_MIN_C,
            maxTempC: DEFAULT_THERMAL_MAX_C,
        };
    }
    const rawMin = Number(raw.minTempC);
    const rawMax = Number(raw.maxTempC);
    const minTempC = Number.isFinite(rawMin)
        ? Math.max(0, Math.min(45, Math.round(rawMin * 10) / 10))
        : DEFAULT_THERMAL_MIN_C;
    const maxTempC = Number.isFinite(rawMax)
        ? Math.max(minTempC + 2, Math.min(60, Math.round(rawMax * 10) / 10))
        : Math.max(minTempC + 4, DEFAULT_THERMAL_MAX_C);
    const cleanSensors = Array.isArray(raw.sensors)
        ? raw.sensors
            .slice(0, 12)
            .map((s, idx) => normalizeThermalSensorBinding(s, idx))
            .filter(Boolean)
        : [];
    const base = {
        enabled: Boolean(raw.enabled),
        showHeatmap: raw.showHeatmap !== false,
        showAirflow: raw.showAirflow !== false,
        minTempC,
        maxTempC,
    };
    if (cleanSensors.length > 0) {
        base.sensors = cleanSensors;
    }
    return base;
};

export const interpolateThermalColorRgb = (tempC, minTempC = DEFAULT_THERMAL_MIN_C, maxTempC = DEFAULT_THERMAL_MAX_C) => {
    const lo = Number.isFinite(Number(minTempC)) ? Number(minTempC) : DEFAULT_THERMAL_MIN_C;
    const hi = Number.isFinite(Number(maxTempC)) && Number(maxTempC) > lo ? Number(maxTempC) : lo + 14;
    const val = Number.isFinite(Number(tempC)) ? Number(tempC) : (lo + hi) * 0.5;
    const tNorm = Math.max(0, Math.min(1, (val - lo) / (hi - lo)));
    for (let i = 0; i < THERMAL_COLOR_STOPS.length - 1; i += 1) {
        const a = THERMAL_COLOR_STOPS[i];
        const b = THERMAL_COLOR_STOPS[i + 1];
        if (tNorm >= a.t && tNorm <= b.t) {
            const span = Math.max(0.0001, b.t - a.t);
            const f = (tNorm - a.t) / span;
            return {
                r: Math.round(a.r + (b.r - a.r) * f),
                g: Math.round(a.g + (b.g - a.g) * f),
                b: Math.round(a.b + (b.b - a.b) * f),
            };
        }
    }
    const last = THERMAL_COLOR_STOPS[THERMAL_COLOR_STOPS.length - 1];
    return { r: last.r, g: last.g, b: last.b };
};

export const interpolateThermalColorHex = (tempC, minTempC = DEFAULT_THERMAL_MIN_C, maxTempC = DEFAULT_THERMAL_MAX_C) => {
    const { r, g, b } = interpolateThermalColorRgb(tempC, minTempC, maxTempC);
    const toHex = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

export const EMPTY_TELEMETRY_SNAPSHOT = Object.freeze({
    hasAnyBinding: false,
    loading: false,
    updatedAt: 0,
    byUid: {},
    alarmUids: [],
    alarmByUid: {},
    rackColorByUid: {},
    lightStrip: null,
    thermal: null,
    screens: {
        front: { left: null, right: null, header: null },
        rear: { left: null, right: null, header: null },
    },
});

export const trimStr = (val, maxLen = 240) => (
    val === undefined || val === null ? '' : String(val).trim().slice(0, maxLen)
);

export const isValidOptionalSourceHost = (rawHost) => {
    const text = trimStr(rawHost, 255);
    if (!text) return true;
    try {
        normalizeDataSourceHost(text);
        return true;
    } catch (err) {
        return false;
    }
};

export const safeNormalizeHost = (rawHost) => {
    const text = trimStr(rawHost, 255);
    if (!text) return '';
    try {
        return normalizeDataSourceHost(text);
    } catch (err) {
        return '';
    }
};

export const resolveEffectiveSourceHost = (rawHost) => {
    const explicit = safeNormalizeHost(rawHost);
    if (explicit) return explicit;
    return safeNormalizeHost(readGlobalDataSource());
};

/**
 * Normalizes IT server rack cabinet asset binding (VIBuilder v2 4-color capacity scale).
 */
export const normalizeRackAssetBinding = (raw, { keepDraftScope = false } = {}) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const validId = parseValidCabinetId(raw.cabinetId);
    const serverId = cabinetText(raw.serverId);
    const areaId = cabinetText(raw.areaId);
    const column = cabinetText(raw.column);
    if (!validId && !(keepDraftScope && (serverId || areaId || column))) {
        return null;
    }
    const normalized = normalizeCabinetConfig({
        cabinetId: validId,
        cabinetName: cabinetText(raw.cabinetName),
        serverId,
        areaId,
        column,
        capacityScaleVersion: 2,
    });
    return {
        cabinetId: normalized.cabinetId,
        cabinetName: normalized.cabinetName,
        serverId: normalized.serverId,
        areaId: normalized.areaId,
        column: normalized.column,
        capacityScaleVersion: 2,
    };
};

export const normalizeTelemetryMetric = (raw, idx = 0) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const pointKey = trimStr(raw.pointKey, 160);
    const label = trimStr(raw.label, 120) || pointKey;
    const unit = trimStr(raw.unit, 32);
    const cmdType = trimStr(raw.cmdType, 32);
    const id = trimStr(raw.id, 64) || `m-${idx + 1}`;
    return {
        id,
        pointKey,
        cmdType,
        label,
        unit,
    };
};

/**
 * Normalizes cooling/power device or end-door screen telemetry binding.
 */
export const normalizeTelemetryBinding = (raw, { isScreen = false, keepDraftInvalidHost = false } = {}) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const mode = isScreen
        ? (SCREEN_DATA_MODES.includes(raw.mode) ? raw.mode : (trimStr(raw.deviceId) ? 'device' : 'none'))
        : 'device';
    const rawHost = trimStr(raw.sourceHost, 255);
    const sourceHost = keepDraftInvalidHost ? rawHost : safeNormalizeHost(rawHost);
    const deviceId = trimStr(raw.deviceId, 64);
    const deviceName = trimStr(raw.deviceName, 160);
    const linkMode = trimStr(raw.linkMode, 16);
    const title = trimStr(raw.title, 120);
    const metrics = (Array.isArray(raw.metrics) ? raw.metrics : [])
        .map((m, idx) => normalizeTelemetryMetric(m, idx))
        .filter((m) => m && (keepDraftInvalidHost || m.pointKey));

    if (isScreen) {
        if (mode === 'none') return null;
        if (mode === 'summary') {
            return {
                mode: 'summary',
                title,
                sourceHost: '',
                deviceId: '',
                deviceName: '',
                linkMode: '',
                metrics: [],
            };
        }
        if (!deviceId && !(keepDraftInvalidHost && (rawHost || metrics.length > 0 || raw.mode === 'device'))) {
            return null;
        }
        return {
            mode: 'device',
            title,
            sourceHost,
            deviceId,
            deviceName,
            linkMode,
            metrics,
        };
    }

    if (!deviceId && !(keepDraftInvalidHost && (rawHost || metrics.length > 0))) {
        return null;
    }
    return {
        sourceHost,
        deviceId,
        deviceName,
        linkMode,
        metrics,
    };
};

export const normalizeAlarmLightStripConfig = (raw, { keepDraftInvalidHost = false } = {}) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const enabled = Boolean(raw.enabled);
    const rawHost = trimStr(raw.sourceHost, 255);
    const sourceHost = keepDraftInvalidHost ? rawHost : safeNormalizeHost(rawHost);

    const areaNameById = new Map();
    if (Array.isArray(raw.areas)) {
        raw.areas.forEach((entry) => {
            if (!entry || typeof entry !== 'object') return;
            const id = trimStr(entry.id !== undefined ? entry.id : entry.areaId, 64);
            const name = trimStr(entry.name !== undefined ? entry.name : entry.areaName, 120);
            if (id) {
                areaNameById.set(id, name || id);
            }
        });
    }
    const areaIds = [];
    const seenIds = new Set();
    const registerAreaId = (val) => {
        const clean = trimStr(val, 64);
        if (!clean || seenIds.has(clean)) return;
        seenIds.add(clean);
        areaIds.push(clean);
    };
    if (Array.isArray(raw.areaIds)) {
        raw.areaIds.forEach(registerAreaId);
    }
    Array.from(areaNameById.keys()).forEach(registerAreaId);

    const areas = areaIds.map((id) => ({
        id,
        name: areaNameById.get(id) || id,
    }));

    const minLevel = parseAlarmLevelNumber(raw.minLevel !== undefined ? raw.minLevel : 1);
    const normalColor = LIGHT_STRIP_NORMAL_COLORS.includes(raw.normalColor)
        ? raw.normalColor
        : LIGHT_STRIP_NORMAL_COLORS[0];
    const pulseAnimation = raw.pulseAnimation === undefined ? true : Boolean(raw.pulseAnimation);

    if (!enabled && areaIds.length === 0 && !(keepDraftInvalidHost && rawHost)) {
        return null;
    }

    return {
        enabled,
        sourceHost,
        areaIds,
        areas,
        minLevel,
        normalColor,
        pulseAnimation,
    };
};

export const formatLightStripAreaSummary = (rawStrip) => {
    const strip = normalizeAlarmLightStripConfig(rawStrip);
    if (!strip || !strip.enabled) return '';
    if (strip.areas.length === 0) {
        return t('microModule3D.lightStripModuleDevicesScope');
    }
    const names = strip.areas.map((a) => a.name || a.id);
    if (names.length <= 2) {
        return names.join(' + ');
    }
    return `${names.slice(0, 2).join(' + ')} +${names.length - 2}`;
};

export const countMicroModuleBindings = (config) => {
    const counts = {
        assets: 0,
        telemetry: 0,
        screens: 0,
        lightStrip: false,
        lightStripAreaText: '',
    };
    if (!config || typeof config !== 'object') return counts;
    const activeRows = config.rowMode === 'single' ? ['A'] : ['A', 'B'];
    activeRows.forEach((rk) => {
        const list = config.rows && Array.isArray(config.rows[rk]) ? config.rows[rk] : [];
        list.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            if (item.type === 'it' && normalizeRackAssetBinding(item.assetBinding)) {
                counts.assets += 1;
            } else if ((item.type === 'cooling' || item.type === 'power') && normalizeTelemetryBinding(item.telemetryBinding)) {
                counts.telemetry += 1;
            }
        });
    });
    if (config.rowMode !== 'single' && config.ends && typeof config.ends === 'object') {
        ['front', 'rear'].forEach((ek) => {
            const endObj = config.ends[ek];
            if (!endObj || typeof endObj !== 'object') return;
            ['left', 'right', 'header'].forEach((sk) => {
                const slot = endObj[sk];
                if (slot && slot.kind && slot.kind !== 'none' && normalizeTelemetryBinding(slot.telemetryBinding, { isScreen: true })) {
                    counts.screens += 1;
                }
            });
        });
    }
    const strip = normalizeAlarmLightStripConfig(config.alarmLightStrip);
    if (strip && strip.enabled) {
        counts.lightStrip = true;
        counts.lightStripAreaText = formatLightStripAreaSummary(strip);
    }
    return counts;
};

