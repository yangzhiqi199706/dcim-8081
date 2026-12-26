import { t } from '../../../i18n';
import { alarmAreaId, alarmDeviceId, expandAlarmAreaIds, hasBindingLiveAlarm } from '../../alarmListScope';
import { getAlarmMetricName, normalizeProtocol } from '../../PreviewDeal';
import {
    ALARM_LEVEL_VISUALS,
    defaultTelemetryRequester,
    parseAlarmLevelNumber,
    resolveEffectiveSourceHost,
    safeNormalizeHost,
    trimStr,
} from './telemetryConfigAndVideo';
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

export const loadNormalizedProtocolForHost = async (host, requester) => {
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

export const buildDevicePointMapFromCommandRows = (commandRows, normalizedProtocolItems) => {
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

export const buildAlarmsByDeviceId = (alarmRows) => {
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

export const isPointMatchedByLiveAlarm = (deviceId, pointKey, rawAlarmRows = [], alarms = []) => {
    const cleanKey = trimStr(pointKey, 160);
    if (!cleanKey) return false;
    if (deviceId && Array.isArray(rawAlarmRows) && rawAlarmRows.length > 0) {
        if (hasBindingLiveAlarm([{ key: String(deviceId), name: cleanKey }], rawAlarmRows)) {
            return true;
        }
    }
    return Array.isArray(alarms) && alarms.some((a) => a && trimStr(a.metricName, 160) === cleanKey);
};

export const resolveMetricsForBinding = (binding, pointMap, alarms = [], targetType = 'cooling', rawAlarmRows = []) => {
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

export const tryParseFiniteNumber = (text) => {
    if (text === undefined || text === null || text === '' || text === '--') return null;
    const num = Number(String(text).replace(/,/g, '').trim());
    return Number.isFinite(num) ? num : null;
};

export const resolveLightStripSnapshot = (stripConfig, alarmRows, areaCatalog, deviceBindings) => {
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
export const collectCockpitManualBindings = (config) => {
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

