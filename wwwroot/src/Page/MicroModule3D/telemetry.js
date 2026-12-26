import { useEffect, useMemo, useRef, useState } from 'react';
import { mainApiBase } from '../../config/endpoints';
import { normalizeDataSourceHost } from '../../Assets/dataSource';
import { readGlobalDataSource } from '../../Assets/globalDataSource';
import { t } from '../../i18n';
import { alarmAreaId, alarmDeviceId, expandAlarmAreaIds, hasBindingLiveAlarm } from '../alarmListScope';
import { isFrameActive } from '../frameActivity';
import { getAlarmMetricName, normalizeProtocol } from '../PreviewDeal';
import { PREVIEW_REALTIME_INTERVAL_MS } from '../previewIncrementalRender';
import {
    cabinetId as parseValidCabinetId,
    cabinetText,
    capacityColor,
    normalizeCabinetConfig,
    unknownCapacityColor,
} from '../cabinetAssets';

const defaultTelemetryRequester = async (host, route, payload) => {
    const mod = await import('../../Assets/httpsend');
    const client = mod.default || mod;
    return client.getDataFrom(host, route, payload);
};

export const loadMicroModuleCabinetCatalog = async (requester = defaultTelemetryRequester) => {
    const api = await import('../cabinetAssetsApi');
    if (typeof api.cabinetSession === 'function' && api.cabinetSession()) {
        return api.loadCabinetCatalog();
    }
    return api.loadCabinetCatalog((route, payload) => requester('', route, payload));
};

const createDefaultCabinetReader = (requester = defaultTelemetryRequester) => async (cabId) => {
    const api = await import('../cabinetAssetsApi');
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
    const api = await import('../cabinetAssetsApi');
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
        const mod = await import('../../Assets/httpsend');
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
    const mod = await import('../../Assets/httpsend');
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
            const mod = await import('../../Assets/httpsend');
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
const TELEMETRY_LIMIT_SETPOINT_RE = /\u9ad8\u9650|\u4f4e\u9650|\u4e0a\u9650|\u4e0b\u9650|\u8bbe\u5b9a|\u8bbe\u7f6e|\u9608\u503c|\u62a5\u8b66|\u544a\u8b66|\u4fdd\u62a4|\u504f\u5dee|\u56de\u5dee|\u6b7b\u533a|\u7d22\u5f15|limit|setpoint|alarm|thresh|offset|deadband/i;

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

const trimStr = (val, maxLen = 240) => (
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

export const parseDeviceDataJson = (raw) => {
    if (!raw) return null;
    if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
        const parsed = JSON.parse(trimmed.replace(/'/g, '"'));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (err) {
        return null;
    }
};

export const splitEmbeddedUnit = (rawVal) => {
    const str = trimStr(rawVal, 160);
    if (!str) return { valueText: '', unit: '' };
    const match = str.match(/^(.+?)\(([^()]{1,20})\)$/);
    if (match) {
        return {
            valueText: match[1].trim(),
            unit: match[2].trim(),
        };
    }
    return { valueText: str, unit: '' };
};

export const extractDeviceAvailablePoints = (deviceRecord) => {
    if (!deviceRecord || typeof deviceRecord !== 'object') return [];
    const seen = new Map();
    const absorbPayload = (payloadRaw, cmdTypeRaw = '') => {
        const parsed = parseDeviceDataJson(payloadRaw);
        if (!parsed) return;
        const cmdType = trimStr(cmdTypeRaw, 32);
        Object.keys(parsed).forEach((key) => {
            const pointKey = trimStr(key, 160);
            if (!pointKey || seen.has(pointKey)) return;
            const { valueText, unit } = splitEmbeddedUnit(parsed[key]);
            seen.set(pointKey, {
                pointKey,
                cmdType,
                sampleValue: valueText,
                unit,
            });
        });
    };

    if (Array.isArray(deviceRecord.DeviceLastDataArr) && deviceRecord.DeviceLastDataArr.length > 0) {
        deviceRecord.DeviceLastDataArr.forEach((entry) => {
            if (!entry) return;
            absorbPayload(entry.data !== undefined ? entry.data : entry.Data, entry.cmdType !== undefined ? entry.cmdType : entry.CmdType);
        });
    }
    if (deviceRecord.DeviceLastData) {
        absorbPayload(deviceRecord.DeviceLastData, '');
    }
    if (deviceRecord.LastReceiveData || deviceRecord.Data) {
        absorbPayload(deviceRecord.LastReceiveData || deviceRecord.Data, deviceRecord.CommandType || '');
    }
    return Array.from(seen.values());
};

// Unicode-escaped keyword rules for cooling, power, and screen auto-matching (zero raw CJK in source).
const COOLING_MATCH_RULES = [
    { re: /\u56de\u98ce\u6e29|return.*temp/i, defaultUnit: '\u00b0C' },
    { re: /\u9001\u98ce\u6e29|\u51fa\u98ce\u6e29|supply.*temp/i, defaultUnit: '\u00b0C' },
    { re: /\u6e29\u5ea6|temp/i, defaultUnit: '\u00b0C' },
    { re: /\u56de\u98ce\u6e7f|return.*hum/i, defaultUnit: '%' },
    { re: /\u9001\u98ce\u6e7f|supply.*hum/i, defaultUnit: '%' },
    { re: /\u6e7f\u5ea6|hum/i, defaultUnit: '%' },
    { re: /\u8fd0\u884c|\u5f00\u5173|\u72b6\u6001|\u98ce\u673a|\u538b\u7f29\u673a|status|state|run/i, defaultUnit: '' },
    { re: /\u8bbe\u5b9a|\u5236\u51b7|\u544a\u8b66|\u6545\u969c|setpoint|alarm/i, defaultUnit: '' },
];

const POWER_MATCH_RULES = [
    { re: /\u603b\u6709\u529f|\u6709\u529f\u529f\u7387|\u603b\u529f\u7387|\u529f\u7387|active.*power|total.*power|\bkw\b|power/i, defaultUnit: 'kW' },
    { re: /\u8d1f\u8f7d\u7387|\u8d1f\u8377|load/i, defaultUnit: '%' },
    { re: /\u7535\u538b|volt|\bu[abc]\b/i, defaultUnit: 'V' },
    { re: /\u7535\u6d41|current|\bi[abc]\b/i, defaultUnit: 'A' },
    { re: /\u9891\u7387|freq/i, defaultUnit: 'Hz' },
    { re: /\u7535\u80fd|\u7535\u5ea6|energy|\bkwh\b/i, defaultUnit: 'kWh' },
    { re: /\u5f00\u5173|\u72b6\u6001|status|state|breaker/i, defaultUnit: '' },
];

const SCREEN_MATCH_RULES = [
    ...COOLING_MATCH_RULES.slice(0, 4),
    ...POWER_MATCH_RULES.slice(0, 4),
];

const inferDefaultUnitForPoint = (pointKey, fallbackUnit = '') => {
    if (fallbackUnit) return fallbackUnit;
    const key = String(pointKey || '');
    if (/\u6e29\u5ea6|\u56de\u98ce\u6e29|\u9001\u98ce\u6e29|temp/i.test(key)) return '\u00b0C';
    if (/\u6e7f\u5ea6|\u56de\u98ce\u6e7f|\u8d1f\u8f7d\u7387|hum|load/i.test(key)) return '%';
    if (/\u6709\u529f\u529f\u7387|\u603b\u529f\u7387|\bkw\b/i.test(key)) return 'kW';
    if (/\u7535\u538b|volt/i.test(key)) return 'V';
    if (/\u7535\u6d41|current/i.test(key)) return 'A';
    if (/\u9891\u7387|freq/i.test(key)) return 'Hz';
    if (/\u7535\u80fd|\u7535\u5ea6|kwh/i.test(key)) return 'kWh';
    return '';
};

/**
 * Automatically selects up to maxCount key metrics from discovered device points.
 */
export const autoMatchTelemetryMetrics = (availablePoints, targetType = 'cooling', maxCount = 6) => {
    const points = Array.isArray(availablePoints) ? availablePoints : [];
    if (points.length === 0) return [];
    const rules = targetType === 'power'
        ? POWER_MATCH_RULES
        : (targetType === 'screen' ? SCREEN_MATCH_RULES : COOLING_MATCH_RULES);

    const chosen = [];
    const usedKeys = new Set();

    rules.forEach((rule) => {
        points.forEach((pt) => {
            if (chosen.length >= maxCount || !pt || !pt.pointKey || usedKeys.has(pt.pointKey)) return;
            if (rule.re.test(pt.pointKey)) {
                usedKeys.add(pt.pointKey);
                chosen.push({
                    id: `m-${chosen.length + 1}`,
                    pointKey: pt.pointKey,
                    cmdType: pt.cmdType || '',
                    label: pt.pointKey,
                    unit: pt.unit || inferDefaultUnitForPoint(pt.pointKey, rule.defaultUnit),
                });
            }
        });
    });

    if (chosen.length === 0) {
        points.slice(0, Math.min(4, maxCount)).forEach((pt) => {
            if (!pt || !pt.pointKey || usedKeys.has(pt.pointKey)) return;
            usedKeys.add(pt.pointKey);
            chosen.push({
                id: `m-${chosen.length + 1}`,
                pointKey: pt.pointKey,
                cmdType: pt.cmdType || '',
                label: pt.pointKey,
                unit: pt.unit || inferDefaultUnitForPoint(pt.pointKey, ''),
            });
        });
    }

    return chosen;
};

const deviceCatalogCacheByHost = new Map();
const deviceCatalogInFlightByHost = new Map();
const DEVICE_CATALOG_TTL_MS = 5000;

export const fetchTelemetryDeviceCatalog = async (rawSourceHost = '', requester = defaultTelemetryRequester) => {
    const host = safeNormalizeHost(rawSourceHost);
    const useCache = requester === defaultTelemetryRequester;
    if (useCache) {
        const cached = deviceCatalogCacheByHost.get(host);
        if (cached && Date.now() - cached.loadedAt < DEVICE_CATALOG_TTL_MS) {
            return cached.value;
        }
        const pending = deviceCatalogInFlightByHost.get(host);
        if (pending) return pending;
    }

    const loadPromise = (async () => {
        const res = await requester(host, 'GetDeviceListKey', { ComboBox: 'all' });
        if (!res || Number(res.code) !== 100 || !Array.isArray(res.data)) {
            throw new Error('telemetry-catalog-load-failed');
        }
        const parsed = res.data
            .filter((row) => row && row.id !== undefined && row.id !== null && String(row.id).trim() !== '')
            .map((row) => ({
                id: String(row.id).trim(),
                name: trimStr(row.DeviceName, 160) || String(row.id).trim(),
                linkMode: trimStr(row.LinkMode, 16),
                protocolCode: trimStr(row.ProtocolCode, 64),
                points: extractDeviceAvailablePoints(row),
                commands: (Array.isArray(row.CommandData) ? row.CommandData : [])
                    .filter((c) => c && c.value !== undefined && c.value !== null && String(c.value).trim() !== '')
                    .map((c) => ({
                        label: trimStr(c.label !== undefined ? c.label : c.CommandDesc, 120) || trimStr(c.value, 120),
                        value: trimStr(c.value, 4096),
                    })),
            }));
        if (useCache) {
            deviceCatalogCacheByHost.set(host, { value: parsed, loadedAt: Date.now() });
        }
        return parsed;
    })();

    if (useCache) {
        deviceCatalogInFlightByHost.set(host, loadPromise);
    }
    try {
        return await loadPromise;
    } finally {
        if (useCache) {
            deviceCatalogInFlightByHost.delete(host);
        }
    }
};

export const fetchTelemetryDevicePoints = async (rawSourceHost = '', deviceId = '', requester = defaultTelemetryRequester) => {
    const cleanId = trimStr(deviceId, 64);
    if (!cleanId) return [];
    const host = safeNormalizeHost(rawSourceHost);
    const res = await requester(host, 'GetDevCommandListKey', {
        ComboBox: 'all',
        DevIDs: cleanId,
    });
    if (!res || Number(res.code) !== 100 || !Array.isArray(res.data)) {
        return [];
    }
    const merged = new Map();
    res.data.forEach((row) => {
        extractDeviceAvailablePoints(row).forEach((pt) => {
            if (!merged.has(pt.pointKey)) {
                merged.set(pt.pointKey, pt);
            }
        });
    });
    return Array.from(merged.values());
};

const pickFirstNonEmptyText = (row, keys, maxLen = 120) => {
    if (!row || typeof row !== 'object') return '';
    for (let i = 0; i < keys.length; i += 1) {
        const val = row[keys[i]];
        if ((typeof val === 'string' || typeof val === 'number') && String(val).trim() !== '') {
            return trimStr(val, maxLen);
        }
    }
    return '';
};

const normalizeAreaCatalogRows = (areaRows, deviceRows) => {
    const areaMap = new Map();
    const visited = new Set();
    const visitAreas = (items, parentId = '') => {
        (Array.isArray(items) ? items : []).forEach((row) => {
            if (!row || typeof row !== 'object' || visited.has(row)) return;
            visited.add(row);
            const id = pickFirstNonEmptyText(row, ['id', 'AreaId', 'AreaID', 'value'], 64);
            if (!id) return;
            const resolvedParent = pickFirstNonEmptyText(row, ['AreaParentId', 'parentId', 'ParentId', 'pid'], 64) || parentId;
            const name = pickFirstNonEmptyText(row, ['AreaName', 'name', 'label', 'title'], 120) || id;
            areaMap.set(id, {
                id,
                parentId: resolvedParent === id ? '' : resolvedParent,
                name,
            });
            if (Array.isArray(row.children) && row.children.length > 0) {
                visitAreas(row.children, id);
            }
        });
    };
    visitAreas(areaRows);

    const devices = [];
    const seenDevIds = new Set();
    (Array.isArray(deviceRows) ? deviceRows : []).forEach((row) => {
        if (!row || typeof row !== 'object') return;
        const id = pickFirstNonEmptyText(row, ['id', 'DeviceId', 'DevId', 'DevID', 'value'], 64);
        if (!id || seenDevIds.has(id)) return;
        seenDevIds.add(id);
        const name = pickFirstNonEmptyText(row, ['DeviceName', 'DevName', 'name', 'label'], 160) || id;
        const areaId = pickFirstNonEmptyText(row, ['AreaId', 'AreaID', 'areaId'], 64);
        const areaName = pickFirstNonEmptyText(row, ['AreaName', 'areaName'], 120);
        devices.push({ id, name, areaId, areaName });
        if (areaId && !areaMap.has(areaId)) {
            areaMap.set(areaId, {
                id: areaId,
                parentId: '',
                name: areaName || areaId,
            });
        }
    });

    // Build readable hierarchical path labels (e.g. "1F-DC / MicroModule Zone 1") for dropdown clarity
    const rawAreas = Array.from(areaMap.values());
    const buildPathLabel = (area) => {
        const parts = [area.name];
        const guard = new Set([area.id]);
        let cursor = area.parentId ? areaMap.get(area.parentId) : null;
        while (cursor && !guard.has(cursor.id) && parts.length < 4) {
            guard.add(cursor.id);
            parts.unshift(cursor.name);
            cursor = cursor.parentId ? areaMap.get(cursor.parentId) : null;
        }
        return parts.join(' / ');
    };
    const areas = rawAreas.map((a) => ({
        ...a,
        pathLabel: buildPathLabel(a),
    }));

    return { areas, devices };
};

const areaCatalogCacheByHost = new Map();

export const clearMicroModuleAreaCache = () => {
    areaCatalogCacheByHost.clear();
    deviceCatalogCacheByHost.clear();
    deviceCatalogInFlightByHost.clear();
};

export const fetchMicroModuleAreaCatalog = async (
    rawSourceHost = '',
    requester = defaultTelemetryRequester,
    { force = false } = {}
) => {
    const host = resolveEffectiveSourceHost(rawSourceHost);
    const cached = areaCatalogCacheByHost.get(host);
    if (!force && cached && Date.now() - cached.loadedAt < 60000) {
        return cached.value;
    }
    const [areaSettled, devSettled] = await Promise.allSettled([
        requester(host, 'GetAreaListKey', { ComboBox: 'all' }),
        requester(host, 'GetDeviceListKey', { ComboBox: 'all' }),
    ]);
    const areaRes = areaSettled.status === 'fulfilled' ? areaSettled.value : null;
    const devRes = devSettled.status === 'fulfilled' ? devSettled.value : null;
    const areaOk = Boolean(areaRes && Number(areaRes.code) === 100 && Array.isArray(areaRes.data));
    const devOk = Boolean(devRes && Number(devRes.code) === 100 && Array.isArray(devRes.data));
    if (!areaOk && !devOk) {
        throw new Error('area-catalog-load-failed');
    }
    const normalized = normalizeAreaCatalogRows(
        areaOk ? areaRes.data : [],
        devOk ? devRes.data : []
    );
    const value = {
        ...normalized,
        areasLoaded: areaOk,
        devicesLoaded: devOk,
    };
    if (areaOk || devOk) {
        areaCatalogCacheByHost.set(host, { value, loadedAt: Date.now() });
    }
    return value;
};

// Per-host protocol enum lookup cache for translating discrete protocol state codes (e.g. 0=Off / 1=On).
const protocolCacheByHost = new Map();

export const clearMicroModuleProtocolCache = () => {
    protocolCacheByHost.clear();
};

const loadNormalizedProtocolForHost = async (host, requester) => {
    const cached = protocolCacheByHost.get(host);
    if (cached && Date.now() - cached.loadedAt < 120000) {
        return cached.items;
    }
    try {
        const res = await requester(host, 'GetDeviceProtocolListKey', { ComboBox: 'all' });
        if (res && Number(res.code) === 100) {
            const items = normalizeProtocol(res);
            protocolCacheByHost.set(host, { items, loadedAt: Date.now() });
            return items;
        }
    } catch (err) {
        // Ignore protocol metadata error and fall back to raw values
    }
    return cached ? cached.items : [];
};

const translateProtocolEnumValue = (rawVal, pointKey, cmdType, protocolCode, normalizedProtocolItems) => {
    const { valueText, unit } = splitEmbeddedUnit(rawVal);
    if (!Array.isArray(normalizedProtocolItems) || normalizedProtocolItems.length === 0) {
        return { valueText, unit };
    }
    const matched = normalizedProtocolItems.find((item) => (
        item
        && item.keyName === pointKey
        && (!protocolCode || !item.ProtocolCode || item.ProtocolCode === protocolCode)
        && (!cmdType || !item.comType || item.comType === String(cmdType))
    ));
    if (matched && Array.isArray(matched.keyDesc)) {
        for (let i = 0; i < matched.keyDesc.length; i += 1) {
            const pair = matched.keyDesc[i].split('=');
            if (pair.length >= 2 && pair[0].trim() === valueText) {
                return { valueText: pair.slice(1).join('=').trim(), unit: '' };
            }
        }
    }
    return { valueText, unit };
};

const buildDevicePointMapFromCommandRows = (commandRows, normalizedProtocolItems) => {
    const byDeviceId = new Map();
    (Array.isArray(commandRows) ? commandRows : []).forEach((row) => {
        if (!row) return;
        const devId = trimStr(row.DevID !== undefined ? row.DevID : row.DevId, 64);
        if (!devId) return;
        const cmdType = trimStr(row.CommandType !== undefined ? row.CommandType : row.cmdType, 32);
        const protocolCode = trimStr(row.ProtocolCode, 64);
        const parsed = parseDeviceDataJson(row.LastReceiveData !== undefined ? row.LastReceiveData : row.Data);
        if (!parsed) return;
        if (!byDeviceId.has(devId)) {
            byDeviceId.set(devId, new Map());
        }
        const pointMap = byDeviceId.get(devId);
        Object.keys(parsed).forEach((rawKey) => {
            const pointKey = trimStr(rawKey, 160);
            if (!pointKey) return;
            const translated = translateProtocolEnumValue(
                parsed[rawKey],
                pointKey,
                cmdType,
                protocolCode,
                normalizedProtocolItems
            );
            pointMap.set(pointKey, {
                pointKey,
                cmdType,
                rawValue: parsed[rawKey],
                valueText: translated.valueText,
                unit: translated.unit,
            });
        });
    });
    return byDeviceId;
};

const buildAlarmsByDeviceId = (alarmRows) => {
    const byDevId = new Map();
    (Array.isArray(alarmRows) ? alarmRows : []).forEach((row) => {
        if (!row) return;
        const devId = trimStr(row.DevId !== undefined ? row.DevId : row.DevID, 64);
        if (!devId) return;
        if (!byDevId.has(devId)) {
            byDevId.set(devId, []);
        }
        const levelNum = parseAlarmLevelNumber(row.AlarmLevel);
        const vis = ALARM_LEVEL_VISUALS[levelNum] || ALARM_LEVEL_VISUALS[1];
        const msg = trimStr(row.TextMessage || row.AlarmMessage || row.AlarmName, 240);
        const metricName = getAlarmMetricName(row.TextMessage, row.TypeName) || trimStr(row.TypeName, 120);
        byDevId.get(devId).push({
            id: trimStr(row.id || `${devId}-${byDevId.get(devId).length}`, 64),
            level: String(levelNum),
            levelNum,
            levelName: t(vis.shortKey),
            colorHex: vis.colorHex,
            pulseHz: vis.pulseHz,
            message: msg,
            metricName,
            time: trimStr(row.AlarmTime || row.StartTime, 64),
        });
    });
    byDevId.forEach((arr) => {
        arr.sort((a, b) => (b.levelNum || 1) - (a.levelNum || 1));
    });
    return byDevId;
};

export const classifyTelemetryMetricCategory = ({
    cmdType = '',
    pointKey = '',
    label = '',
    valueText = '',
    unit = '',
} = {}) => {
    const text = `${pointKey || ''} ${label || ''}`;
    if (/\u544a\u8b66|\u62a5\u8b66|\u6545\u969c|\u8fc7\u8f7d|\u5f02\u5e38|\u8d85\u9650|\u4fdd\u62a4|\u6389\u7535|\u6f0f\u6c34|\u62a5\u9519|\u65ad\u7535|\u5931\u6548|\u635f\u574f|alarm|fault|error|warn|overload|trip|fail/i.test(text)) {
        return 'alarm';
    }
    if (/\u72b6\u6001|\u5f00\u5173|\u662f\u5426|\u8fd0\u884c|\u542f\u505c|\u6a21\u5f0f|\u624b\u81ea\u52a8|\u5728\u7ebf|\u79bb\u7ebf|status|state|switch|mode|enable|run/i.test(text)) {
        return 'status';
    }
    const typeUpper = trimStr(cmdType, 32).toUpperCase();
    const prefix = typeUpper.charAt(0);
    // DCIM convention: A=parameter (analog), B=status (state), C=alarm
    if (prefix === 'C') return 'alarm';
    if (prefix === 'B') return 'status';
    if (prefix === 'A') return 'param';

    const cleanVal = trimStr(valueText, 64);
    const hasNumericVal = cleanVal !== '' && cleanVal !== '--' && Number.isFinite(Number(cleanVal.replace(/,/g, '')));
    if (
        !hasNumericVal
        && !unit
        && /^(\u662f|\u5426|\u5f00|\u5173|\u5f00\u673a|\u5173\u673a|\u6b63\u5e38|\u5f02\u5e38|\u8fd0\u884c|\u505c\u6b62|\u5408\u95f8|\u5206\u95f8|\u5728\u7ebf|\u79bb\u7ebf|\u6709|\u65e0|on|off|true|false|yes|no|normal|open|close|running|stopped)$/i.test(cleanVal)
    ) {
        return 'status';
    }
    return 'param';
};

export const isTelemetryAlarmPointTriggered = (metric) => {
    if (!metric || typeof metric !== 'object') return false;
    if (metric.isAlarm) return true;
    const cat = metric.category || classifyTelemetryMetricCategory(metric);
    if (cat !== 'alarm') return false;
    const cleanVal = trimStr(metric.valueText, 64);
    if (
        !cleanVal
        || cleanVal === '--'
        || /^(0|0\.0+|false|no|off|normal|ok|\u5426|\u6b63\u5e38|\u5173|\u65e0|\u672a\u89e6\u53d1|\u672a\u544a\u8b66|\u65e0\u544a\u8b66|\u65e0\u6545\u969c)$/i.test(cleanVal)
    ) {
        return false;
    }
    return /^(1|true|yes|alarm|fault|error|warn|triggered|active|\u662f|\u544a\u8b66|\u62a5\u8b66|\u6545\u969c|\u5f02\u5e38|\u89e6\u53d1|\u8d85\u9650|\u8fc7\u8f7d|\u6709)$/i.test(cleanVal);
};

const isPointMatchedByLiveAlarm = (deviceId, pointKey, rawAlarmRows = [], alarms = []) => {
    const cleanKey = trimStr(pointKey, 160);
    if (!cleanKey) return false;
    if (deviceId && Array.isArray(rawAlarmRows) && rawAlarmRows.length > 0) {
        if (hasBindingLiveAlarm([{ key: String(deviceId), name: cleanKey }], rawAlarmRows)) {
            return true;
        }
    }
    return Array.isArray(alarms) && alarms.some((a) => a && trimStr(a.metricName, 160) === cleanKey);
};

const resolveMetricsForBinding = (binding, pointMap, alarms = [], targetType = 'cooling', rawAlarmRows = []) => {
    const isPointInAlarm = (pointKey) => isPointMatchedByLiveAlarm(binding && binding.deviceId, pointKey, rawAlarmRows, alarms);
    const configured = Array.isArray(binding.metrics) ? binding.metrics.filter((m) => m && m.pointKey) : [];

    if (configured.length > 0) {
        return configured.map((m) => {
            const hit = pointMap ? pointMap.get(m.pointKey) : null;
            const valueText = hit && hit.valueText !== '' ? hit.valueText : '--';
            const unit = m.unit || (hit && hit.unit) || '';
            const cmdType = (hit && hit.cmdType) || m.cmdType || '';
            const isAlarm = isPointInAlarm(m.pointKey);
            return {
                pointKey: m.pointKey,
                label: m.label || m.pointKey,
                valueText,
                unit,
                cmdType,
                category: classifyTelemetryMetricCategory({
                    cmdType,
                    pointKey: m.pointKey,
                    label: m.label || m.pointKey,
                    valueText,
                    unit,
                    isAlarm,
                }),
                formatted: valueText === '--' ? '--' : (unit ? `${valueText} ${unit}` : valueText),
                isAlarm,
            };
        });
    }

    if (!pointMap || pointMap.size === 0) {
        return [];
    }
    const discovered = Array.from(pointMap.values());
    const autoPicked = autoMatchTelemetryMetrics(discovered, targetType, 6);
    return autoPicked.map((m) => {
        const hit = pointMap.get(m.pointKey);
        const valueText = hit && hit.valueText !== '' ? hit.valueText : '--';
        const unit = m.unit || (hit && hit.unit) || '';
        const cmdType = (hit && hit.cmdType) || m.cmdType || '';
        const isAlarm = isPointInAlarm(m.pointKey);
        return {
            pointKey: m.pointKey,
            label: m.label || m.pointKey,
            valueText,
            unit,
            cmdType,
            category: classifyTelemetryMetricCategory({
                cmdType,
                pointKey: m.pointKey,
                label: m.label || m.pointKey,
                valueText,
                unit,
                isAlarm,
            }),
            formatted: valueText === '--' ? '--' : (unit ? `${valueText} ${unit}` : valueText),
            isAlarm,
        };
    });
};

const tryParseFiniteNumber = (text) => {
    if (text === undefined || text === null || text === '' || text === '--') return null;
    const num = Number(String(text).replace(/,/g, '').trim());
    return Number.isFinite(num) ? num : null;
};

const resolveLightStripSnapshot = (stripConfig, alarmRows, areaCatalog, deviceBindings) => {
    if (!stripConfig || !stripConfig.enabled) return null;

    const moduleDevMap = new Map();
    deviceBindings.forEach(({ uid, item, binding }) => {
        if (binding && binding.deviceId) {
            moduleDevMap.set(String(binding.deviceId), {
                uid,
                code: (item && item.code) || '',
                deviceName: binding.deviceName || '',
            });
        }
    });

    const catalogAreas = Array.isArray(areaCatalog && areaCatalog.areas) ? areaCatalog.areas : [];
    const catalogDevices = Array.isArray(areaCatalog && areaCatalog.devices) ? areaCatalog.devices : [];

    const areaNameMap = new Map();
    stripConfig.areas.forEach((a) => {
        if (a && a.id) areaNameMap.set(a.id, a.name || a.id);
    });
    catalogAreas.forEach((a) => {
        if (a && a.id && a.name) areaNameMap.set(a.id, a.name);
    });

    const deviceAreaMap = new Map();
    const deviceNameMap = new Map();
    catalogDevices.forEach((d) => {
        if (!d || !d.id) return;
        if (d.areaId) deviceAreaMap.set(d.id, d.areaId);
        if (d.name) deviceNameMap.set(d.id, d.name);
    });

    const hasAreaBinding = stripConfig.areaIds.length > 0;
    const expandedAreaSet = hasAreaBinding
        ? new Set(expandAlarmAreaIds(stripConfig.areaIds, catalogAreas))
        : null;

    const matchedAlarms = [];
    (Array.isArray(alarmRows) ? alarmRows : []).forEach((row, idx) => {
        if (!row || typeof row !== 'object') return;
        const devId = alarmDeviceId(row);
        const mappedArea = devId ? (deviceAreaMap.get(devId) || '') : '';
        const resolvedAreaId = mappedArea || alarmAreaId(row);

        if (hasAreaBinding) {
            if (!resolvedAreaId || !expandedAreaSet.has(resolvedAreaId)) {
                return;
            }
        } else if (!devId || !moduleDevMap.has(devId)) {
            return;
        }

        const levelNum = parseAlarmLevelNumber(row.AlarmLevel);
        if (levelNum < stripConfig.minLevel) {
            return;
        }

        const visual = ALARM_LEVEL_VISUALS[levelNum] || ALARM_LEVEL_VISUALS[1];
        const moduleMatch = devId ? moduleDevMap.get(devId) : null;
        const deviceName = trimStr(row.DeviceName || row.DevName, 160)
            || (moduleMatch && moduleMatch.deviceName)
            || deviceNameMap.get(devId)
            || devId
            || t('microModule3D.lightStripAreaDirectAlarm');
        const areaName = trimStr(row.AreaName, 120)
            || areaNameMap.get(resolvedAreaId)
            || resolvedAreaId;

        matchedAlarms.push({
            id: trimStr(row.id || `${devId || resolvedAreaId || 'al'}-${idx}`, 64),
            level: levelNum,
            levelName: t(visual.shortKey),
            colorHex: visual.colorHex,
            deviceId: devId,
            deviceName,
            areaId: resolvedAreaId,
            areaName,
            message: trimStr(row.TextMessage || row.AlarmMessage || row.AlarmName, 240),
            time: trimStr(row.AlarmTime || row.StartTime, 64),
            matchedUid: moduleMatch ? moduleMatch.uid : '',
            matchedCode: moduleMatch ? moduleMatch.code : '',
        });
    });

    matchedAlarms.sort((a, b) => b.level - a.level);

    const isAlarm = matchedAlarms.length > 0;
    const maxLevel = isAlarm ? matchedAlarms[0].level : 0;
    const activeVisual = isAlarm ? (ALARM_LEVEL_VISUALS[maxLevel] || ALARM_LEVEL_VISUALS[1]) : null;

    let areaLabel = t('microModule3D.lightStripModuleDevicesScope');
    if (hasAreaBinding) {
        const names = stripConfig.areaIds.map((id) => areaNameMap.get(id) || id);
        areaLabel = names.length <= 2
            ? names.join(' + ')
            : `${names.slice(0, 2).join(' + ')} +${names.length - 2}`;
    }

    return {
        enabled: true,
        hasAreaBinding,
        areaIds: stripConfig.areaIds,
        areaLabel,
        minLevel: stripConfig.minLevel,
        normalColor: stripConfig.normalColor,
        pulseAnimation: stripConfig.pulseAnimation,
        isAlarm,
        alarmCount: matchedAlarms.length,
        maxLevel,
        levelName: activeVisual ? t(activeVisual.shortKey) : '',
        colorHex: activeVisual ? activeVisual.colorHex : stripConfig.normalColor,
        pulseHz: (isAlarm && stripConfig.pulseAnimation && activeVisual) ? activeVisual.pulseHz : 0,
        alarms: matchedAlarms,
    };
};

/**
 * Collects all active asset, telemetry, and area-bound light-strip bindings in a MicroModule3D config
 * and fetches one unified live snapshot.
 */
const collectCockpitManualBindings = (config) => {
    const ao = config && config.assetOverlay && typeof config.assetOverlay === 'object'
        ? config.assetOverlay
        : null;
    if (!ao) return [];
    const list = [];
    const seen = new Set();
    const pushOne = (b) => {
        if (!b || typeof b !== 'object') return;
        const devId = String(b.deviceId || '').trim();
        const ptKey = String(b.pointKey || '').trim();
        if (!devId || !ptKey) return;
        const composite = `${devId}::${ptKey}`;
        if (seen.has(composite)) return;
        seen.add(composite);
        list.push({ composite, deviceId: devId, pointKey: ptKey, unit: String(b.unit || '').trim() });
    };
    if (Array.isArray(ao.topBindings)) {
        ao.topBindings.forEach(pushOne);
    }
    if (ao.slotConfigs && typeof ao.slotConfigs === 'object') {
        Object.values(ao.slotConfigs).forEach((sc) => {
            if (sc && Array.isArray(sc.bindings)) {
                sc.bindings.forEach(pushOne);
            }
        });
    }
    return list;
};

export const pollMicroModuleTelemetrySnapshot = async (
    config,
    {
        requester = defaultTelemetryRequester,
        cabinetReader = createDefaultCabinetReader(requester),
    } = {}
) => {
    if (!config || typeof config !== 'object') {
        return EMPTY_TELEMETRY_SNAPSHOT;
    }

    const activeRows = config.rowMode === 'single' ? ['A'] : ['A', 'B'];
    const rackTasks = [];
    const deviceBindings = [];
    const screenBindings = [];
    const stripConfig = normalizeAlarmLightStripConfig(config.alarmLightStrip);
    const hasLightStrip = Boolean(stripConfig && stripConfig.enabled);

    activeRows.forEach((rk) => {
        const list = config.rows && Array.isArray(config.rows[rk]) ? config.rows[rk] : [];
        list.forEach((item) => {
            if (!item || typeof item !== 'object' || !item.uid) return;
            if (item.type === 'it') {
                const assetB = normalizeRackAssetBinding(item.assetBinding);
                if (assetB && assetB.cabinetId) {
                    rackTasks.push({ uid: item.uid, item, binding: assetB });
                }
            } else if (item.type === 'cooling' || item.type === 'power') {
                const teleB = normalizeTelemetryBinding(item.telemetryBinding);
                if (teleB && teleB.deviceId) {
                    deviceBindings.push({ uid: item.uid, item, binding: teleB });
                }
            }
        });
    });

    if (config.rowMode !== 'single' && config.ends && typeof config.ends === 'object') {
        ['front', 'rear'].forEach((ek) => {
            const endObj = config.ends[ek];
            if (!endObj || typeof endObj !== 'object') return;
            ['left', 'right', 'header'].forEach((sk) => {
                const slot = endObj[sk];
                if (!slot || !slot.kind || slot.kind === 'none') return;
                const sb = normalizeTelemetryBinding(slot.telemetryBinding, { isScreen: true });
                if (sb) {
                    screenBindings.push({ endKey: ek, slotKey: sk, slot, binding: sb });
                }
            });
        });
    }

    const cockpitManualBindings = collectCockpitManualBindings(config);
    const thermalCfgNormalized = normalizeThermalOverlayConfig(config.thermalOverlay);
    const thermalSensorBindings = Array.isArray(thermalCfgNormalized.sensors)
        ? thermalCfgNormalized.sensors.filter((s) => s && s.deviceId && s.pointKey)
        : [];

    if (
        rackTasks.length === 0
        && deviceBindings.length === 0
        && screenBindings.length === 0
        && !hasLightStrip
        && cockpitManualBindings.length === 0
        && thermalSensorBindings.length === 0
    ) {
        return EMPTY_TELEMETRY_SNAPSHOT;
    }

    // 1. Group all DCIM telemetry device IDs by effective sourceHost
    const hostToDevIds = new Map();
    const registerHostDev = (rawHost, devId) => {
        if (!devId) return;
        const host = resolveEffectiveSourceHost(rawHost);
        if (!hostToDevIds.has(host)) {
            hostToDevIds.set(host, new Set());
        }
        hostToDevIds.get(host).add(String(devId));
    };

    deviceBindings.forEach(({ binding }) => registerHostDev(binding.sourceHost, binding.deviceId));
    cockpitManualBindings.forEach(({ deviceId }) => registerHostDev('', deviceId));
    thermalSensorBindings.forEach((s) => registerHostDev(s.sourceHost, s.deviceId));
    screenBindings.forEach(({ binding }) => {
        if (binding.mode === 'device' && binding.deviceId) {
            registerHostDev(binding.sourceHost, binding.deviceId);
        }
    });

    const stripHost = hasLightStrip ? resolveEffectiveSourceHost(stripConfig.sourceHost) : '';

    // 2. Fetch DCIM telemetry, area catalog & alarms per host in parallel with unique cabinet asset snapshots
    const hostResults = new Map();
    const uniqueCabinetIds = Array.from(new Set(rackTasks.map((rt) => rt.binding.cabinetId)));
    const cabinetResults = new Map();
    let stripAreaCatalog = null;
    let stripOnlyAlarmRows = null;

    const hostPromises = Array.from(hostToDevIds.entries()).map(async ([host, idSet]) => {
        const devIds = Array.from(idSet);
        const [protocolItems, cmdRes, alarmRes] = await Promise.all([
            loadNormalizedProtocolForHost(host, requester),
            requester(host, 'GetDevCommandListKey', { ComboBox: 'all', DevIDs: devIds.join(',') }).catch(() => null),
            requester(host, 'GetAlarmListKey', { type: '1', ComboBox: 'all' }).catch(() => null),
        ]);
        const cmdRows = cmdRes && Number(cmdRes.code) === 100 && Array.isArray(cmdRes.data) ? cmdRes.data : [];
        const alarmRows = alarmRes && Number(alarmRes.code) === 100 && Array.isArray(alarmRes.data) ? alarmRes.data : [];
        hostResults.set(host, {
            pointsByDevId: buildDevicePointMapFromCommandRows(cmdRows, protocolItems),
            alarmsByDevId: buildAlarmsByDeviceId(alarmRows),
            rawAlarmRows: alarmRows,
        });
    });

    const stripPromises = [];
    if (hasLightStrip) {
        if (stripConfig.areaIds.length > 0) {
            stripPromises.push(
                fetchMicroModuleAreaCatalog(stripConfig.sourceHost, requester)
                    .then((cat) => { stripAreaCatalog = cat; })
                    .catch(() => { stripAreaCatalog = { areas: [], devices: [] }; })
            );
        }
        if (!hostToDevIds.has(stripHost)) {
            stripPromises.push(
                requester(stripHost, 'GetAlarmListKey', { type: '1', ComboBox: 'all' })
                    .then((res) => {
                        stripOnlyAlarmRows = res && Number(res.code) === 100 && Array.isArray(res.data) ? res.data : [];
                    })
                    .catch(() => {
                        stripOnlyAlarmRows = [];
                    })
            );
        }
    }

    const cabinetPromises = uniqueCabinetIds.map(async (cabId) => {
        try {
            const snap = await cabinetReader(cabId);
            cabinetResults.set(cabId, { ok: true, snap });
        } catch (err) {
            cabinetResults.set(cabId, { ok: false, error: err && err.message ? err.message : 'loadFailed' });
        }
    });

    await Promise.all([...hostPromises, ...stripPromises, ...cabinetPromises]);

    const byUid = {};
    const alarmUids = [];
    const alarmByUid = {};
    const rackColorByUid = {};

    // Aggregation accumulators for summary screens
    const tempSamples = [];
    const humSamples = [];
    let powerSumKw = 0;
    let powerSampleCount = 0;
    let totalUsedU = 0;
    let totalRatedU = 0;
    let totalInstalledAssets = 0;
    let totalActiveAlarms = 0;

    // 3. Resolve cooling & power telemetry bindings
    deviceBindings.forEach(({ uid, item, binding }) => {
        const host = resolveEffectiveSourceHost(binding.sourceHost);
        const hostData = hostResults.get(host);
        const pointMap = hostData ? hostData.pointsByDevId.get(String(binding.deviceId)) : null;
        const alarms = (hostData && hostData.alarmsByDevId.get(String(binding.deviceId))) || [];
        const rawAlarmRows = (hostData && hostData.rawAlarmRows) || [];
        const metrics = resolveMetricsForBinding(binding, pointMap, alarms, item.type, rawAlarmRows);
        const allMetrics = (() => {
            if (!pointMap || pointMap.size === 0) return metrics;
            const seen = new Set();
            const merged = [];
            const pushMetric = (m) => {
                if (!m || !m.pointKey || seen.has(m.pointKey)) return;
                seen.add(m.pointKey);
                merged.push(m);
            };
            metrics.forEach(pushMetric);
            const discovered = Array.from(pointMap.values());
            const prioritized = autoMatchTelemetryMetrics(discovered, item.type, Math.min(12, discovered.length));
            prioritized.forEach((m) => {
                const hit = pointMap.get(m.pointKey);
                const valueText = hit && hit.valueText !== '' ? hit.valueText : '--';
                const unit = m.unit || (hit && hit.unit) || '';
                const cmdType = (hit && hit.cmdType) || m.cmdType || '';
                const isAlarm = isPointMatchedByLiveAlarm(binding.deviceId, m.pointKey, rawAlarmRows, alarms);
                pushMetric({
                    pointKey: m.pointKey,
                    label: m.label || m.pointKey,
                    valueText,
                    unit,
                    cmdType,
                    category: classifyTelemetryMetricCategory({
                        cmdType,
                        pointKey: m.pointKey,
                        label: m.label || m.pointKey,
                        valueText,
                        unit,
                        isAlarm,
                    }),
                    formatted: valueText === '--' ? '--' : (unit ? `${valueText} ${unit}` : valueText),
                    isAlarm,
                });
            });
            discovered.forEach((pt) => {
                if (!pt || !pt.pointKey || seen.has(pt.pointKey)) return;
                const valueText = pt.valueText !== undefined && pt.valueText !== '' ? pt.valueText : '--';
                const unit = pt.unit || '';
                const cmdType = pt.cmdType || '';
                const isAlarm = isPointMatchedByLiveAlarm(binding.deviceId, pt.pointKey, rawAlarmRows, alarms);
                pushMetric({
                    pointKey: pt.pointKey,
                    label: pt.label || pt.pointKey,
                    valueText,
                    unit,
                    cmdType,
                    category: classifyTelemetryMetricCategory({
                        cmdType,
                        pointKey: pt.pointKey,
                        label: pt.label || pt.pointKey,
                        valueText,
                        unit,
                        isAlarm,
                    }),
                    formatted: valueText === '--' ? '--' : (unit ? `${valueText} ${unit}` : valueText),
                    isAlarm,
                });
            });
            return merged;
        })();

        let maxAlarmLevel = 0;
        let alarmLevelName = '';
        let alarmColorHex = '';
        let alarmPulseHz = 0;
        if (alarms.length > 0) {
            alarmUids.push(uid);
            totalActiveAlarms += alarms.length;
            const topAlarm = alarms[0];
            maxAlarmLevel = topAlarm.levelNum || parseAlarmLevelNumber(topAlarm.level);
            const vis = ALARM_LEVEL_VISUALS[maxAlarmLevel] || ALARM_LEVEL_VISUALS[4];
            alarmLevelName = t(vis.shortKey);
            alarmColorHex = vis.colorHex;
            alarmPulseHz = vis.pulseHz;
            alarmByUid[uid] = {
                uid,
                maxLevel: maxAlarmLevel,
                levelName: alarmLevelName,
                colorHex: alarmColorHex,
                pulseHz: alarmPulseHz,
                alarmCount: alarms.length,
            };
        }

        const summarySourceMetrics = (Array.isArray(allMetrics) && allMetrics.length > 0) ? allMetrics : metrics;
        let deviceTempPicked = false;
        let deviceHumPicked = false;
        let devicePowerPicked = false;
        summarySourceMetrics.forEach((m) => {
            const num = tryParseFiniteNumber(m.valueText);
            if (num === null) return;
            const keyText = `${m.pointKey || ''} ${m.label || ''}`;
            if (TELEMETRY_LIMIT_SETPOINT_RE.test(keyText)) return;
            if (item.type === 'cooling') {
                if (!deviceTempPicked && /\u56de\u98ce\u6e29|\u9001\u98ce\u6e29|\u6e29\u5ea6|temp/i.test(keyText) && num >= -10 && num <= 70) {
                    tempSamples.push(num);
                    deviceTempPicked = true;
                } else if (!deviceHumPicked && /\u56de\u98ce\u6e7f|\u9001\u98ce\u6e7f|\u6e7f\u5ea6|hum/i.test(keyText) && num >= 0 && num <= 100) {
                    humSamples.push(num);
                    deviceHumPicked = true;
                }
            } else if (item.type === 'power') {
                if (!devicePowerPicked && (/\u6709\u529f\u529f\u7387|\u603b\u529f\u7387|\u529f\u7387|power|\bkw\b/i.test(keyText) || /^kw$/i.test(m.unit))) {
                    powerSumKw += num;
                    powerSampleCount += 1;
                    devicePowerPicked = true;
                }
            }
        });

        byUid[uid] = {
            kind: 'telemetry',
            deviceId: binding.deviceId,
            deviceName: binding.deviceName || binding.deviceId,
            sourceHost: binding.sourceHost || '',
            online: Boolean(pointMap && pointMap.size > 0),
            hasAlarm: alarms.length > 0,
            alarmCount: alarms.length,
            maxAlarmLevel,
            alarmLevelName,
            alarmColorHex,
            alarmPulseHz,
            alarms,
            metrics,
            allMetrics,
        };
    });

    // 4. Resolve IT rack cabinet asset bindings (VIBuilder v2 4-color capacity standard)
    rackTasks.forEach(({ uid, binding }) => {
        const res = cabinetResults.get(binding.cabinetId);
        if (!res || !res.ok || !res.snap || !res.snap.summary) {
            rackColorByUid[uid] = unknownCapacityColor;
            byUid[uid] = {
                kind: 'asset',
                cabinetId: binding.cabinetId,
                cabinetName: binding.cabinetName || binding.cabinetId,
                locationText: '',
                valid: false,
                usedU: null,
                totalU: null,
                freeU: null,
                longestFreeU: null,
                rate: null,
                rateColor: unknownCapacityColor,
                assetCount: 0,
                slots: [],
                assets: [],
                usedPower: null,
                ratedPower: null,
                hasAlarm: false,
                error: t('microModule3D.assetLoadFailed'),
            };
            return;
        }
        const { cabinet, summary, capacityMetrics = {} } = res.snap;
        const rate = summary.valid && Number.isFinite(summary.rate) ? Math.round(summary.rate * 10) / 10 : null;
        const rateColor = rate !== null ? capacityColor(rate, binding) : unknownCapacityColor;
        rackColorByUid[uid] = rateColor;

        if (summary.valid && Number.isFinite(summary.used) && Number.isFinite(summary.total)) {
            totalUsedU += summary.used;
            totalRatedU += summary.total;
        }
        const assetsList = Array.isArray(summary.assets) ? summary.assets : [];
        const slotsList = Array.isArray(summary.slots) ? summary.slots : [];
        totalInstalledAssets += assetsList.length;

        const cabName = cabinetText(cabinet && cabinet.CabinetName)
            || binding.cabinetName
            || binding.cabinetId;
        const locationParts = [
            cabinetText(cabinet && cabinet.ServerName),
            cabinetText(cabinet && cabinet.AreaName),
            cabinetText(cabinet && cabinet.column),
        ].filter(Boolean);

        byUid[uid] = {
            kind: 'asset',
            cabinetId: binding.cabinetId,
            cabinetName: cabName,
            locationText: locationParts.join(' / '),
            valid: Boolean(summary.valid),
            usedU: summary.used,
            totalU: summary.total,
            freeU: summary.free,
            longestFreeU: summary.longestFree,
            rate,
            rateColor,
            assetCount: assetsList.length,
            slots: slotsList,
            assets: assetsList.map((a) => {
                const sortedPos = Array.isArray(a.positions)
                    ? a.positions.filter((n) => Number.isFinite(Number(n))).map(Number).sort((x, y) => x - y)
                    : [];
                const uStart = sortedPos.length > 0 ? sortedPos[0] : 1;
                const uEnd = sortedPos.length > 0 ? sortedPos[sortedPos.length - 1] : uStart;
                const uSpan = Math.max(1, uEnd - uStart + 1);
                const pos = sortedPos.length > 0
                    ? (uStart === uEnd
                        ? `U${String(uStart).padStart(2, '0')}`
                        : `U${String(uStart).padStart(2, '0')}-U${String(uEnd).padStart(2, '0')}`)
                    : 'U--';
                const statusVal = Array.isArray(a.statuses) && a.statuses.length > 0
                    ? a.statuses[0]
                    : 'installed';
                return {
                    id: String(a.id),
                    uRange: pos,
                    uStart,
                    uEnd,
                    uSpan,
                    positions: sortedPos,
                    name: a.name || a.number || String(a.id),
                    number: a.number || '',
                    model: a.model || '',
                    ip: a.ip || '',
                    serial: a.serial || '',
                    status: statusVal,
                };
            }),
            usedPower: capacityMetrics.UsedPower !== undefined ? capacityMetrics.UsedPower : null,
            ratedPower: capacityMetrics.RatedPower !== undefined ? capacityMetrics.RatedPower : null,
            hasAlarm: false,
            error: '',
        };
    });

    // 5. Resolve area-bound alarm-linked ambient light strip
    let lightStrip = null;
    if (hasLightStrip) {
        const stripHostData = hostResults.get(stripHost);
        const stripAlarmsRaw = stripHostData ? stripHostData.rawAlarmRows : (stripOnlyAlarmRows || []);
        lightStrip = resolveLightStripSnapshot(stripConfig, stripAlarmsRaw, stripAreaCatalog, deviceBindings);
        if (lightStrip && lightStrip.isAlarm) {
            totalActiveAlarms = Math.max(totalActiveAlarms, lightStrip.alarmCount);
        }
    }

    // 6. Build end-door screen live display payloads
    const screens = {
        front: { left: null, right: null, header: null },
        rear: { left: null, right: null, header: null },
    };

    const buildSummaryLines = () => {
        const lines = [];
        if (tempSamples.length > 0) {
            const avgT = (tempSamples.reduce((acc, v) => acc + v, 0) / tempSamples.length).toFixed(1);
            lines.push({ label: t('microModule3D.screenSummaryTemp'), value: `${avgT} \u00b0C` });
        }
        if (humSamples.length > 0) {
            const avgH = (humSamples.reduce((acc, v) => acc + v, 0) / humSamples.length).toFixed(1);
            lines.push({ label: t('microModule3D.screenSummaryHum'), value: `${avgH} %` });
        }
        if (powerSampleCount > 0) {
            lines.push({ label: t('microModule3D.screenSummaryPower'), value: `${powerSumKw.toFixed(1)} kW` });
        }
        if (totalRatedU > 0) {
            const pct = ((totalUsedU / totalRatedU) * 100).toFixed(0);
            lines.push({ label: t('microModule3D.screenSummaryRackU'), value: `${totalUsedU}/${totalRatedU}U (${pct}%)` });
        }
        if (rackTasks.length > 0) {
            lines.push({
                label: t('microModule3D.screenSummaryAssets'),
                value: t('microModule3D.assetInstalledCountVal').replace('{count}', String(totalInstalledAssets)),
            });
        }
        lines.push({
            label: t('microModule3D.screenSummaryAlarms'),
            value: String(totalActiveAlarms),
            isAlarm: totalActiveAlarms > 0,
        });
        return lines;
    };

    screenBindings.forEach(({ endKey, slotKey, slot, binding }) => {
        const isHeader = slotKey === 'header';
        if (binding.mode === 'summary') {
            const lines = buildSummaryLines();
            const headerSummaryText = lines
                .slice(0, 3)
                .map((l) => `${l.label} ${l.value}`)
                .join('  |  ');
            screens[endKey][slotKey] = {
                mode: 'summary',
                title: binding.title || config.name || t('microModule3D.screenCardEnvTitle'),
                headerText: isHeader
                    ? `${binding.title || slot.text || config.name || ''}  ${headerSummaryText}`.trim()
                    : '',
                lines: lines.slice(0, 5),
                hasAlarm: totalActiveAlarms > 0,
            };
        } else if (binding.mode === 'device' && binding.deviceId) {
            const host = resolveEffectiveSourceHost(binding.sourceHost);
            const hostData = hostResults.get(host);
            const pointMap = hostData ? hostData.pointsByDevId.get(String(binding.deviceId)) : null;
            const alarms = (hostData && hostData.alarmsByDevId.get(String(binding.deviceId))) || [];
            const rawAlarmRows = (hostData && hostData.rawAlarmRows) || [];
            const metrics = resolveMetricsForBinding(binding, pointMap, alarms, 'screen', rawAlarmRows);
            const lines = metrics.slice(0, 5).map((m) => ({
                label: m.label,
                value: m.formatted,
                isAlarm: m.isAlarm,
            }));
            const headerDeviceText = lines
                .slice(0, 3)
                .map((l) => `${l.label} ${l.value}`)
                .join('  |  ');
            screens[endKey][slotKey] = {
                mode: 'device',
                title: binding.title || binding.deviceName || t('microModule3D.screenCardEnvTitle'),
                headerText: isHeader
                    ? `${binding.title || slot.text || binding.deviceName || ''}  ${headerDeviceText}`.trim()
                    : '',
                lines,
                hasAlarm: alarms.length > 0,
            };
        }
    });

    const cockpitPointsByKey = {};
    const defaultHost = resolveEffectiveSourceHost('');
    const defaultHostData = hostResults.get(defaultHost);
    cockpitManualBindings.forEach(({ composite, deviceId, pointKey, unit }) => {
        const pointMap = defaultHostData ? defaultHostData.pointsByDevId.get(String(deviceId)) : null;
        const alarms = (defaultHostData && defaultHostData.alarmsByDevId.get(String(deviceId))) || [];
        let matched = null;
        if (pointMap) {
            matched = pointMap.get(pointKey) || pointMap.get(pointKey.toLowerCase()) || null;
            if (!matched) {
                for (const [, pt] of pointMap.entries()) {
                    if (pt && (pt.pointKey === pointKey || pt.label === pointKey)) {
                        matched = pt;
                        break;
                    }
                }
            }
        }
        const rawVal = matched ? (matched.valueText !== undefined ? matched.valueText : matched.value) : '';
        const split = splitEmbeddedUnit(rawVal);
        const defaultRawAlarms = (defaultHostData && defaultHostData.rawAlarmRows) || [];
        cockpitPointsByKey[composite] = {
            valueText: split.valueText || (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '' ? String(rawVal).trim() : ''),
            unit: unit || (matched && matched.unit) || split.unit || '',
            online: Boolean(pointMap && pointMap.size > 0),
            hasAlarm: isPointMatchedByLiveAlarm(deviceId, pointKey, defaultRawAlarms, alarms),
        };
    });

    const thermalSensorReadings = {};
    thermalSensorBindings.forEach((sensor) => {
        const host = resolveEffectiveSourceHost(sensor.sourceHost);
        const hostData = hostResults.get(host);
        const pointMap = hostData ? hostData.pointsByDevId.get(String(sensor.deviceId)) : null;
        let matched = null;
        if (pointMap) {
            matched = pointMap.get(sensor.pointKey) || pointMap.get(sensor.pointKey.toLowerCase()) || null;
            if (!matched) {
                for (const [, pt] of pointMap.entries()) {
                    if (pt && (pt.pointKey === sensor.pointKey || pt.label === sensor.pointKey)) {
                        matched = pt;
                        break;
                    }
                }
            }
        }
        const rawVal = matched ? (matched.valueText !== undefined ? matched.valueText : matched.value) : '';
        const split = splitEmbeddedUnit(rawVal);
        const valueText = split.valueText || (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '' ? String(rawVal).trim() : '');
        const num = tryParseFiniteNumber(valueText);
        if (num !== null && num >= -10 && num <= 70) {
            tempSamples.push(num);
        }
        thermalSensorReadings[sensor.id] = {
            valueText,
            tempC: (num !== null && num >= -10 && num <= 70) ? num : null,
            unit: (matched && matched.unit) || split.unit || '\u00b0C',
            online: Boolean(pointMap && pointMap.size > 0),
        };
    });

    const thermal = buildThermalFieldFromSnapshot(config, byUid, thermalSensorReadings);

    return {
        hasAnyBinding: true,
        loading: false,
        updatedAt: Date.now(),
        byUid,
        alarmUids,
        alarmByUid,
        rackColorByUid,
        lightStrip,
        thermal,
        thermalSensorReadings,
        screens,
        cockpitPointsByKey,
    };
};

/**
 * Computes a normalized cold-aisle temperature thermal field from live bound DCIM telemetry
 * (manual cold-aisle temp sensors + precision AC supply/return temperatures + IT rack capacity load),
 * falling back to a realistic baseline profile when no live temperature sensors are bound yet.
 */
export const buildThermalFieldFromSnapshot = (config, byUid = {}, thermalSensorReadings = {}) => {
    const safeCfg = config && typeof config === 'object' ? config : {};
    const thermalCfg = normalizeThermalOverlayConfig(safeCfg.thermalOverlay);
    const activeRows = safeCfg.rowMode === 'single' ? ['A'] : ['A', 'B'];
    const points = [];
    const liveTempValues = [];
    const supplyTemps = [];
    const returnTemps = [];
    const liveSensorPoints = [];

    const rowTotalLen = (rowKey) => {
        const list = safeCfg.rows && Array.isArray(safeCfg.rows[rowKey]) ? safeCfg.rows[rowKey] : [];
        return list.reduce((acc, it) => acc + Math.max(100, Number(it && it.widthMm) || 600), 0);
    };
    const maxLenMm = Math.max(600, ...activeRows.map((rk) => rowTotalLen(rk)));

    // Priority 1: Manual cold-aisle temperature sensor bindings
    const configuredSensors = Array.isArray(thermalCfg.sensors) ? thermalCfg.sensors : [];
    configuredSensors.forEach((sensor) => {
        if (!sensor || !sensor.id || !sensor.deviceId || !sensor.pointKey) return;
        const reading = thermalSensorReadings && thermalSensorReadings[sensor.id];
        const tempC = reading && Number.isFinite(Number(reading.tempC)) ? Number(reading.tempC) : null;
        if (tempC === null) return;
        const rounded = Math.round(tempC * 10) / 10;
        const pt = {
            uid: `sensor:${sensor.id}`,
            code: sensor.label || sensor.deviceName || sensor.pointKey || sensor.id,
            rowKey: sensor.position === 'rowB' ? 'B' : 'A',
            xNorm: sensor.xNorm,
            zNorm: sensor.zNorm,
            tempC: rounded,
            role: 'sensor',
            isLive: true,
        };
        points.push(pt);
        liveSensorPoints.push(pt);
        liveTempValues.push(rounded);
    });

    activeRows.forEach((rk) => {
        const list = safeCfg.rows && Array.isArray(safeCfg.rows[rk]) ? safeCfg.rows[rk] : [];
        const lenMm = rowTotalLen(rk);
        let cursorMm = Math.max(0, maxLenMm - lenMm);
        const zNorm = rk === 'B' ? 0.14 : 0.86;

        list.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            const wMm = Math.max(100, Number(item.widthMm) || 600);
            const xNorm = Math.max(0.03, Math.min(0.97, (cursorMm + wMm * 0.5) / maxLenMm));
            cursorMm += wMm;
            if (item.type === 'blank') return;

            const entry = byUid && item.uid ? byUid[item.uid] : null;
            if (item.type === 'cooling') {
                let supplyC = null;
                let returnC = null;
                let genericC = null;
                const candidateMetrics = entry && entry.kind === 'telemetry'
                    ? ((Array.isArray(entry.allMetrics) && entry.allMetrics.length > 0)
                        ? entry.allMetrics
                        : (Array.isArray(entry.metrics) ? entry.metrics : []))
                    : [];
                if (candidateMetrics.length > 0) {
                    candidateMetrics.forEach((m) => {
                        const num = tryParseFiniteNumber(m.valueText);
                        if (num === null || num < -10 || num > 70) return;
                        const k = `${m.pointKey || ''} ${m.label || ''}`;
                        if (TELEMETRY_LIMIT_SETPOINT_RE.test(k)) return;
                        if (supplyC === null && /\u9001\u98ce\u6e29|\u51fa\u98ce\u6e29|\u9001\u98ce.*\u6e29|supply.*temp/i.test(k)) {
                            supplyC = num;
                        } else if (returnC === null && /\u56de\u98ce\u6e29|\u8fdb\u98ce\u6e29|\u56de\u98ce.*\u6e29|return.*temp/i.test(k)) {
                            returnC = num;
                        } else if (
                            genericC === null
                            && /\u6e29\u5ea6|temp/i.test(k)
                            && !/\u51b7\u51bb\u6c34|\u51b7\u5374\u6c34|\u76d8\u7ba1|\u51b7\u51dd|\u84b8\u53d1|\u6392\u6c14|\u5438\u6c14|water|coil|pipe/i.test(k)
                        ) {
                            genericC = num;
                        }
                    });
                }
                const hasLive = supplyC !== null || returnC !== null || genericC !== null;
                const effReturnC = returnC !== null ? returnC : (genericC !== null ? genericC : 23.2);
                const effSupplyC = supplyC !== null ? supplyC : Math.max(16.0, Math.round((effReturnC - 5.2) * 10) / 10);
                if (hasLive) {
                    if (supplyC !== null) supplyTemps.push(supplyC);
                    if (returnC !== null) returnTemps.push(returnC);
                    liveTempValues.push(effReturnC);
                }
                // Cold-aisle diffuser point near aisle center + return-air point near cabinet face
                points.push({
                    uid: item.uid,
                    code: item.code || item.uid,
                    rowKey: rk,
                    xNorm,
                    zNorm: rk === 'B' ? 0.34 : 0.66,
                    tempC: Math.round(effSupplyC * 10) / 10,
                    supplyTempC: Math.round(effSupplyC * 10) / 10,
                    returnTempC: Math.round(effReturnC * 10) / 10,
                    role: 'coolingSupply',
                    isLive: hasLive,
                });
                points.push({
                    uid: `${item.uid}:ret`,
                    code: item.code || item.uid,
                    rowKey: rk,
                    xNorm,
                    zNorm,
                    tempC: Math.round(effReturnC * 10) / 10,
                    supplyTempC: Math.round(effSupplyC * 10) / 10,
                    returnTempC: Math.round(effReturnC * 10) / 10,
                    role: 'coolingReturn',
                    isLive: hasLive,
                });
            } else if (item.type === 'it') {
                const ratePct = entry && entry.kind === 'asset' && Number.isFinite(Number(entry.rate))
                    ? Number(entry.rate)
                    : null;
                const estRackTemp = ratePct !== null
                    ? Math.round((20.8 + (ratePct / 100) * 7.8) * 10) / 10
                    : 22.8;
                points.push({
                    uid: item.uid,
                    code: item.code || item.uid,
                    rowKey: rk,
                    xNorm,
                    zNorm,
                    tempC: estRackTemp,
                    role: 'rackLoad',
                    isLive: ratePct !== null,
                });
            }
        });
    });

    const sourceMode = liveTempValues.length > 0 ? 'live' : 'estimated';
    const evalPoints = liveSensorPoints.length > 0
        ? liveSensorPoints
        : points.filter((p) => p.role !== 'coolingSupply');
    const allTemps = (evalPoints.length > 0 ? evalPoints : points).map((p) => p.tempC);
    const avgTempC = allTemps.length > 0
        ? Math.round((allTemps.reduce((a, b) => a + b, 0) / allTemps.length) * 10) / 10
        : 22.5;
    let peakTempC = avgTempC;
    let peakCode = '';
    (evalPoints.length > 0 ? evalPoints : points).forEach((p) => {
        if (p.tempC >= peakTempC) {
            peakTempC = p.tempC;
            peakCode = p.code;
        }
    });
    const supplyAvgC = supplyTemps.length > 0
        ? Math.round((supplyTemps.reduce((a, b) => a + b, 0) / supplyTemps.length) * 10) / 10
        : 18.2;
    const returnAvgC = returnTemps.length > 0
        ? Math.round((returnTemps.reduce((a, b) => a + b, 0) / returnTemps.length) * 10) / 10
        : avgTempC;

    return {
        sourceMode,
        liveSensorCount: liveSensorPoints.length,
        minTempC: thermalCfg.minTempC,
        maxTempC: thermalCfg.maxTempC,
        avgTempC,
        peakTempC,
        peakCode,
        supplyAvgC,
        returnAvgC,
        points,
    };
};

export const computeBindingSignature = (config) => {
    if (!config || typeof config !== 'object') return '';
    const activeRows = config.rowMode === 'single' ? ['A'] : ['A', 'B'];
    const parts = [];
    activeRows.forEach((rk) => {
        const list = config.rows && Array.isArray(config.rows[rk]) ? config.rows[rk] : [];
        list.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            if (item.type === 'it' && item.assetBinding && item.assetBinding.cabinetId) {
                parts.push(`A:${item.uid}:${item.assetBinding.cabinetId}`);
            } else if ((item.type === 'cooling' || item.type === 'power') && item.telemetryBinding && item.telemetryBinding.deviceId) {
                parts.push(`T:${item.uid}:${item.telemetryBinding.sourceHost || ''}:${item.telemetryBinding.deviceId}:${JSON.stringify(item.telemetryBinding.metrics || [])}`);
            }
        });
    });
    if (config.rowMode !== 'single' && config.ends && typeof config.ends === 'object') {
        ['front', 'rear'].forEach((ek) => {
            const endObj = config.ends[ek];
            if (!endObj || typeof endObj !== 'object') return;
            ['left', 'right', 'header'].forEach((sk) => {
                const slot = endObj[sk];
                if (slot && slot.kind && slot.kind !== 'none' && slot.telemetryBinding && slot.telemetryBinding.mode && slot.telemetryBinding.mode !== 'none') {
                    parts.push(`S:${ek}.${sk}:${JSON.stringify(slot.telemetryBinding)}`);
                }
            });
        });
    }
    const strip = normalizeAlarmLightStripConfig(config.alarmLightStrip);
    if (strip && strip.enabled) {
        parts.push(`L:${strip.sourceHost}:${strip.areaIds.join(',')}:${strip.minLevel}:${strip.normalColor}:${strip.pulseAnimation ? 1 : 0}`);
    }
    const manualPts = collectCockpitManualBindings(config);
    if (manualPts.length > 0) {
        parts.push(`C:${manualPts.map((p) => p.composite).sort().join(',')}`);
    }
    const thermCfg = normalizeThermalOverlayConfig(config.thermalOverlay);
    if (Array.isArray(thermCfg.sensors) && thermCfg.sensors.length > 0) {
        const boundSensors = thermCfg.sensors.filter((s) => s && s.deviceId && s.pointKey);
        if (boundSensors.length > 0) {
            parts.push(`TS:${boundSensors.map((s) => `${s.id}:${s.sourceHost || ''}:${s.deviceId}:${s.pointKey}:${s.position}`).join(',')}`);
        }
    }
    return parts.join('|');
};

/**
 * React hook used by MicroModule3DViewport to poll live telemetry, alarms, and cabinet assets
 * without remounting or rebuilding the 3D scene.
 */
export const useMicroModuleTelemetry = (config, { enabled = true, pollIntervalMs = PREVIEW_REALTIME_INTERVAL_MS } = {}) => {
    const bindingSig = useMemo(() => computeBindingSignature(config), [config]);
    const configRef = useRef(config);
    configRef.current = config;

    const [snapshot, setSnapshot] = useState(EMPTY_TELEMETRY_SNAPSHOT);

    useEffect(() => {
        if (!enabled || !bindingSig) {
            setSnapshot(EMPTY_TELEMETRY_SNAPSHOT);
            return undefined;
        }

        let disposed = false;
        let inFlight = false;
        let rerunRequested = false;

        const executePoll = async () => {
            if (disposed) return;
            if (inFlight) {
                rerunRequested = true;
                return;
            }
            if (typeof document !== 'undefined' && document.hidden) return;
            if (!isFrameActive()) return;
            inFlight = true;
            try {
                const next = await pollMicroModuleTelemetrySnapshot(configRef.current);
                if (!disposed) {
                    setSnapshot(next);
                }
            } catch (err) {
                // Keep last valid snapshot on transient network error
            } finally {
                inFlight = false;
                if (!disposed && rerunRequested) {
                    rerunRequested = false;
                    void executePoll();
                }
            }
        };

        setSnapshot((prev) => (prev.hasAnyBinding ? prev : { ...EMPTY_TELEMETRY_SNAPSHOT, hasAnyBinding: true, loading: true }));
        void executePoll();

        const handleCabinetChanged = () => {
            void executePoll();
        };
        if (typeof window !== 'undefined') {
            window.addEventListener('cabinet-assets-changed', handleCabinetChanged);
        }

        const timerId = pollIntervalMs > 0
            ? setInterval(() => {
                void executePoll();
            }, pollIntervalMs)
            : null;

        return () => {
            disposed = true;
            if (timerId !== null) clearInterval(timerId);
            if (typeof window !== 'undefined') {
                window.removeEventListener('cabinet-assets-changed', handleCabinetChanged);
            }
        };
    }, [enabled, bindingSig, pollIntervalMs]);

    return snapshot;
};
