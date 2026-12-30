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

const POWER_FACTOR_EXCLUDE_RE = /\u529f\u7387\u56e0\u6570|power\s*factor|\bpf\b/i;

const POWER_MATCH_RULES = [
    {
        re: /\u603b\u6709\u529f|\u6709\u529f\u529f\u7387|\u603b\u529f\u7387|\u529f\u7387|active.*power|total.*power|\bkw\b|power/i,
        excludeRe: POWER_FACTOR_EXCLUDE_RE,
        defaultUnit: 'kW',
    },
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
    const key = String(pointKey || '');
    if (POWER_FACTOR_EXCLUDE_RE.test(key)) return '';
    if (fallbackUnit) return fallbackUnit;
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
            if (rule.excludeRe && rule.excludeRe.test(pt.pointKey)) return;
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

// Per-host protocol & SNMP metadata lookup caches for decoding discrete enum scripts
// (e.g. "1=Normal/2=Fault") and distinguishing protocol Enum (status) vs Analog (param).
const protocolCacheByHost = new Map();
const snmpCacheByHost = new Map();
const PROTOCOL_META_TTL_MS = 120000;

export const clearMicroModuleProtocolCache = () => {
    protocolCacheByHost.clear();
    snmpCacheByHost.clear();
};

export const normalizeProtocolEnumNumber = (rawValue) => {
    const str = trimStr(rawValue, 96);
    if (!str) return null;
    const match = str.match(/^([+-]?)(\d+)(?:\.(\d*))?$/);
    if (!match) return null;
    const integer = match[2].replace(/^0+(?=\d)/, '');
    const fraction = (match[3] || '').replace(/0+$/, '');
    const sign = match[1] === '-' && (integer !== '0' || fraction) ? '-' : '';
    return sign + integer + (fraction ? `.${fraction}` : '');
};

export const parseProtocolEnumEntries = (rawScript) => {
    const segments = Array.isArray(rawScript)
        ? rawScript
        : (typeof rawScript === 'string'
            ? rawScript.replace(/\\\//g, '__SLASH__').split('/').map((s) => s.replace(/__SLASH__/g, '/'))
            : []);
    const entries = [];
    segments.forEach((seg) => {
        const clean = trimStr(seg, 240);
        if (!clean) return;
        const eqIdx = clean.indexOf('=');
        if (eqIdx <= 0) return;
        const code = clean.slice(0, eqIdx).trim();
        const label = clean.slice(eqIdx + 1).trim();
        if (!code || !label) return;
        entries.push({
            code,
            numCode: normalizeProtocolEnumNumber(code),
            label,
        });
    });
    return entries;
};

export const decodeProtocolEnumText = (rawVal, enumEntries, { allowNumericFallback = true } = {}) => {
    const cleanVal = trimStr(rawVal, 160);
    if (!cleanVal || !Array.isArray(enumEntries) || enumEntries.length === 0) {
        return { matched: false, text: cleanVal };
    }
    const exact = enumEntries.find((entry) => entry.code === cleanVal);
    if (exact) {
        return { matched: true, text: exact.label };
    }
    if (allowNumericFallback) {
        const numVal = normalizeProtocolEnumNumber(cleanVal);
        if (numVal !== null) {
            const numHit = enumEntries.find((entry) => entry.numCode !== null && entry.numCode === numVal);
            if (numHit) {
                return { matched: true, text: numHit.label };
            }
        }
    }
    return { matched: false, text: cleanVal };
};

export const resolveProtocolPointRole = ({ rawDataType = '', enumEntries = [], unit = '' } = {}) => {
    const dt = trimStr(rawDataType, 32);
    const cleanUnit = trimStr(unit, 32);
    const hasEnumEntries = Array.isArray(enumEntries) && enumEntries.length > 0;
    // Protocol rule: DataType === "Enum" (\u679a\u4e3e) or non-empty enum script defines a Status;
    // DataType === "Analog" (\u6a21\u62df\u91cf) or physical unit without enum script defines a Parameter.
    if (hasEnumEntries) {
        return { isEnum: true, isAnalog: false };
    }
    if (dt === '\u679a\u4e3e' || /^enum$/i.test(dt)) {
        if (cleanUnit) {
            return { isEnum: false, isAnalog: true };
        }
        return { isEnum: true, isAnalog: false };
    }
    if (dt === '\u6a21\u62df\u91cf' || /^analog$/i.test(dt) || Boolean(cleanUnit)) {
        return { isEnum: false, isAnalog: true };
    }
    return { isEnum: false, isAnalog: false };
};

export const buildFullProtocolMetadata = (protocolResponse) => {
    const normalizedItems = normalizeProtocol(protocolResponse);
    const byComposite = new Map();
    const byCodeAndKey = new Map();
    const byKeyOnly = new Map();

    const registerParamMeta = ({ protocolCode, comType, keyName, dataType, rawEnumScript, unit }) => {
        const cleanKey = trimStr(keyName, 160);
        if (!cleanKey) return;
        const cleanCode = trimStr(protocolCode, 64);
        const cleanCmd = trimStr(comType, 32);
        const cleanDt = trimStr(dataType, 32);
        const enumEntries = parseProtocolEnumEntries(rawEnumScript);
        const cleanUnit = enumEntries.length > 0 ? '' : trimStr(unit, 32);
        const role = resolveProtocolPointRole({
            rawDataType: cleanDt,
            enumEntries,
            unit: cleanUnit,
        });
        const meta = {
            protocolCode: cleanCode,
            comType: cleanCmd,
            keyName: cleanKey,
            dataType: cleanDt,
            enumEntries,
            unit: cleanUnit,
            isEnum: role.isEnum || (enumEntries.length === 0 && !role.isAnalog ? false : role.isEnum),
            isAnalog: role.isAnalog || (!role.isEnum && enumEntries.length === 0),
        };
        if (cleanCode && cleanCmd) {
            byComposite.set(`${cleanCode}\u0000${cleanCmd}\u0000${cleanKey}`, meta);
        }
        if (cleanCode && !byCodeAndKey.has(`${cleanCode}\u0000${cleanKey}`)) {
            byCodeAndKey.set(`${cleanCode}\u0000${cleanKey}`, meta);
        }
        if (!byKeyOnly.has(cleanKey) || (meta.enumEntries.length > 0 && byKeyOnly.get(cleanKey).enumEntries.length === 0)) {
            byKeyOnly.set(cleanKey, meta);
        }
    };

    // Seed from normalizedProtocol items first (covers both V1 ProtocolData and V2 parseModels enum items)
    (Array.isArray(normalizedItems) ? normalizedItems : []).forEach((item) => {
        if (!item || !item.keyName) return;
        registerParamMeta({
            protocolCode: item.ProtocolCode,
            comType: item.comType,
            keyName: item.keyName,
            dataType: item.dataType,
            rawEnumScript: item.keyDesc,
            unit: '',
        });
    });

    // Also parse ALL V2 parseModels & V1 ProtocolData parameters so analog points (with or without units) are indexed
    const rawList = Array.isArray(protocolResponse && protocolResponse.data)
        ? protocolResponse.data
        : [];
    const visitV2Object = (obj, fallbackCode = '') => {
        if (!obj || typeof obj !== 'object') return false;
        if (Array.isArray(obj)) {
            let hit = false;
            obj.forEach((el) => { if (visitV2Object(el, fallbackCode)) hit = true; });
            return hit;
        }
        if (!Array.isArray(obj.parseModels)) return false;
        const code = fallbackCode
            || (obj.protocolMeta && obj.protocolMeta.ProtocolCode)
            || obj.ProtocolCode
            || '';
        obj.parseModels.forEach((model) => {
            if (!model) return;
            const cmdType = model.CommandType != null ? String(model.CommandType) : '';
            (Array.isArray(model.Params) ? model.Params : []).forEach((param) => {
                if (!param) return;
                const keyName = trimStr(param.AlarmKey || param.ParamName, 160);
                if (!keyName) return;
                const rawUnit = typeof param.Unit === 'string' ? param.Unit.trim() : '';
                const rawDataList = typeof param.DataList === 'string' ? param.DataList.trim() : '';
                const unitHasEnum = rawUnit.indexOf('=') > 0;
                const listHasEnum = rawDataList.indexOf('=') > 0;
                registerParamMeta({
                    protocolCode: code,
                    comType: cmdType,
                    keyName,
                    dataType: param.DataType != null ? String(param.DataType) : '',
                    rawEnumScript: listHasEnum ? rawDataList : (unitHasEnum ? rawUnit : ''),
                    unit: unitHasEnum ? '' : rawUnit,
                });
            });
        });
        return true;
    };

    rawList.forEach((record) => {
        if (!record || typeof record !== 'object') return;
        const code = trimStr(record.ProtocolCode, 64);
        if (visitV2Object(record, code)) return;
        const rawJsonStr = typeof record.ProtocolJson === 'string' && record.ProtocolJson.trim()
            ? record.ProtocolJson
            : (typeof record.ProtocolData === 'string' ? record.ProtocolData : '');
        const parsedJson = parseDeviceDataJson(rawJsonStr);
        if (parsedJson && visitV2Object(parsedJson, code)) return;

        if (typeof record.ProtocolData === 'string' && record.ProtocolData.includes('&')) {
            const commands = record.ProtocolData.includes('|')
                ? record.ProtocolData.split('|')
                : [record.ProtocolData];
            commands.forEach((cmdStr) => {
                const parts = cmdStr.split('&');
                if (parts.length < 3 || !parts[1] || !parts[2]) return;
                const cmdType = trimStr(parts[0], 32);
                const dealType = parts[1].includes('<') ? parts[1].split('<')[0] : parts[1];
                const descIdx = ['2', '4'].includes(dealType) ? 2 : (['3', '5', '8'].includes(dealType) ? 4 : 3);
                parts[2].split(':').forEach((paramStr) => {
                    if (!paramStr) return;
                    const pParts = paramStr.split(',');
                    const keyName = trimStr(pParts[1], 160);
                    if (!keyName) return;
                    const descField = trimStr(pParts[descIdx], 240);
                    const hasEnum = descField.indexOf('=') > 0;
                    registerParamMeta({
                        protocolCode: code,
                        comType: cmdType,
                        keyName,
                        dataType: trimStr(pParts[pParts.length - 1], 32),
                        rawEnumScript: hasEnum ? descField : '',
                        unit: hasEnum ? '' : descField,
                    });
                });
            });
        }
    });

    return {
        normalizedItems,
        byComposite,
        byCodeAndKey,
        byKeyOnly,
    };
};

export const buildSnmpMetadataIndex = (snmpRows) => {
    const byDevAndKey = new Map();
    const byKey = new Map();
    (Array.isArray(snmpRows) ? snmpRows : []).forEach((row) => {
        if (!row || typeof row !== 'object') return;
        const oidName = trimStr(row.OIDName !== undefined ? row.OIDName : row.ParamName, 160);
        if (!oidName) return;
        const devId = trimStr(row.DevID !== undefined ? row.DevID : row.DevId, 64);
        const dataType = trimStr(row.DataType !== undefined ? row.DataType : row.dataType, 32);
        const rawList = typeof row.DataList === 'string' ? row.DataList : '';
        const enumEntries = parseProtocolEnumEntries(rawList);
        const cleanUnit = enumEntries.length > 0 ? '' : trimStr(row.Unit !== undefined ? row.Unit : row.unit, 32);
        const role = resolveProtocolPointRole({
            rawDataType: dataType,
            enumEntries,
            unit: cleanUnit,
        });
        const meta = {
            devId,
            keyName: oidName,
            dataType,
            enumEntries,
            unit: cleanUnit,
            isEnum: role.isEnum,
            isAnalog: role.isAnalog,
        };
        if (devId) {
            byDevAndKey.set(`${devId}\u0000${oidName}`, meta);
        }
        if (!byKey.has(oidName) || (meta.enumEntries.length > 0 && byKey.get(oidName).enumEntries.length === 0)) {
            byKey.set(oidName, meta);
        }
    });
    return { byDevAndKey, byKey };
};

export const loadProtocolMetadataForHost = async (host, requester) => {
    const cached = protocolCacheByHost.get(host);
    if (cached && Date.now() - cached.loadedAt < PROTOCOL_META_TTL_MS) {
        return cached.meta;
    }
    try {
        const res = await requester(host, 'GetDeviceProtocolListKey', { ComboBox: 'all' });
        if (res && Number(res.code) === 100) {
            const meta = buildFullProtocolMetadata(res);
            protocolCacheByHost.set(host, { meta, loadedAt: Date.now() });
            return meta;
        }
    } catch (err) {
        // Ignore protocol metadata error and fall back to cached or empty metadata
    }
    return cached ? cached.meta : buildFullProtocolMetadata({ data: [] });
};

export const loadNormalizedProtocolForHost = async (host, requester) => {
    const meta = await loadProtocolMetadataForHost(host, requester);
    return meta.normalizedItems;
};

export const loadSnmpMetadataForDevices = async (host, devIds, requester) => {
    const cleanIds = Array.from(new Set(
        (Array.isArray(devIds) ? devIds : [])
            .map((id) => trimStr(id, 64))
            .filter(Boolean)
    ));
    if (cleanIds.length === 0) {
        return buildSnmpMetadataIndex([]);
    }
    let hostCache = snmpCacheByHost.get(host);
    if (!hostCache) {
        hostCache = new Map();
        snmpCacheByHost.set(host, hostCache);
    }
    const now = Date.now();
    const missingIds = cleanIds.filter((id) => {
        const entry = hostCache.get(id);
        return !entry || (now - entry.loadedAt >= PROTOCOL_META_TTL_MS);
    });

    if (missingIds.length > 0) {
        try {
            const res = await requester(host, 'GetSnmpParamListKey', {
                DevIDs: missingIds.join(','),
                ComboBox: 'all',
            });
            const rows = res && Number(res.code) === 100 && Array.isArray(res.data) ? res.data : [];
            const rowsByDev = new Map();
            missingIds.forEach((id) => rowsByDev.set(id, []));
            const untaggedRows = [];
            rows.forEach((row) => {
                if (!row || typeof row !== 'object') return;
                const rowDevId = trimStr(row.DevID !== undefined ? row.DevID : row.DevId, 64);
                if (rowDevId && rowsByDev.has(rowDevId)) {
                    rowsByDev.get(rowDevId).push(row);
                } else if (rowDevId) {
                    if (!rowsByDev.has(rowDevId)) rowsByDev.set(rowDevId, []);
                    rowsByDev.get(rowDevId).push(row);
                } else {
                    untaggedRows.push(row);
                }
            });
            rowsByDev.forEach((devRows, id) => {
                hostCache.set(id, {
                    rows: untaggedRows.length > 0 ? devRows.concat(untaggedRows) : devRows,
                    loadedAt: now,
                });
            });
        } catch (err) {
            missingIds.forEach((id) => {
                if (!hostCache.has(id)) {
                    hostCache.set(id, { rows: [], loadedAt: now });
                }
            });
        }
    }

    const mergedRows = [];
    cleanIds.forEach((id) => {
        const entry = hostCache.get(id);
        if (entry && Array.isArray(entry.rows) && entry.rows.length > 0) {
            mergedRows.push(...entry.rows);
        }
    });
    return buildSnmpMetadataIndex(mergedRows);
};

const lookupPointProtocolMeta = ({ devId, pointKey, cmdType, protocolCode, normalizedProtocolItems, protocolMeta, snmpMeta }) => {
    const cleanDev = trimStr(devId, 64);
    const cleanKey = trimStr(pointKey, 160);
    const cleanCmd = trimStr(cmdType, 32);
    const cleanCode = trimStr(protocolCode, 64);

    if (snmpMeta && snmpMeta.byDevAndKey) {
        const byDev = cleanDev ? snmpMeta.byDevAndKey.get(`${cleanDev}\u0000${cleanKey}`) : null;
        if (byDev) return byDev;
        if (cleanCmd === '3' && snmpMeta.byKey && snmpMeta.byKey.has(cleanKey)) {
            return snmpMeta.byKey.get(cleanKey);
        }
    }

    if (protocolMeta && protocolMeta.byComposite) {
        if (cleanCode && cleanCmd) {
            const exact = protocolMeta.byComposite.get(`${cleanCode}\u0000${cleanCmd}\u0000${cleanKey}`);
            if (exact) return exact;
        }
        if (cleanCode) {
            const byCode = protocolMeta.byCodeAndKey.get(`${cleanCode}\u0000${cleanKey}`);
            if (byCode) return byCode;
        }
        if (!cleanCode && protocolMeta.byKeyOnly.has(cleanKey)) {
            return protocolMeta.byKeyOnly.get(cleanKey);
        }
    }

    if (Array.isArray(normalizedProtocolItems) && normalizedProtocolItems.length > 0) {
        const matched = normalizedProtocolItems.find((item) => (
            item
            && item.keyName === cleanKey
            && (!cleanCode || !item.ProtocolCode || item.ProtocolCode === cleanCode)
            && (!cleanCmd || !item.comType || item.comType === String(cleanCmd))
        ));
        if (matched) {
            const enumEntries = parseProtocolEnumEntries(matched.keyDesc);
            return {
                keyName: cleanKey,
                dataType: trimStr(matched.dataType, 32),
                enumEntries,
                unit: '',
                isEnum: true,
                isAnalog: false,
            };
        }
    }

    if (snmpMeta && snmpMeta.byKey && snmpMeta.byKey.has(cleanKey)) {
        return snmpMeta.byKey.get(cleanKey);
    }

    return null;
};

export const buildDevicePointMapFromCommandRows = (
    commandRows,
    normalizedProtocolItems,
    protocolMeta = null,
    snmpMeta = null
) => {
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
            const split = splitEmbeddedUnit(parsed[rawKey]);
            const meta = lookupPointProtocolMeta({
                devId,
                pointKey,
                cmdType,
                protocolCode,
                normalizedProtocolItems,
                protocolMeta,
                snmpMeta,
            });

            let valueText = split.valueText;
            let unit = split.unit;
            let isEnum = false;
            let isAnalog = false;
            let dataType = '';

            if (meta) {
                dataType = meta.dataType || '';
                isEnum = Boolean(meta.isEnum);
                isAnalog = Boolean(meta.isAnalog);
                if (Array.isArray(meta.enumEntries) && meta.enumEntries.length > 0) {
                    const decoded = decodeProtocolEnumText(split.valueText, meta.enumEntries, {
                        allowNumericFallback: dataType !== '3',
                    });
                    valueText = decoded.text;
                    unit = '';
                    isEnum = true;
                    isAnalog = false;
                } else if (isEnum) {
                    unit = '';
                } else if (!unit && meta.unit) {
                    unit = meta.unit;
                }
            }

            pointMap.set(pointKey, {
                pointKey,
                cmdType,
                rawValue: parsed[rawKey],
                valueText,
                unit,
                dataType,
                isEnum,
                isAnalog,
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

const ANALOG_METRIC_NAME_RE = /\u9608\u503c|\u95e8\u9650|\u4e0a\u9650|\u4e0b\u9650|\u9ad8\u9650|\u4f4e\u9650|\u8bbe\u5b9a|\u6570\u76ee|\u6570\u91cf|\u6b21\u6570|\u65f6\u95f4|\u65f6\u957f|\u5bff\u547d|\u8f6c\u901f|\u5f00\u5ea6|\u8f93\u51fa|\u9891\u7387|\u7535\u538b|\u7535\u6d41|\u529f\u7387|\u7535\u80fd|\u6e29\u5ea6|\u6e7f\u5ea6|\u8d1f\u8f7d|\u5e26\u8f7d|\u7578\u53d8\u7387|\u5185\u963b|\u5bb9\u91cf|threshold|limit|setpoint|count|runtime|hours|speed|opening|freq|volt|current|power|energy|temp|hum|load|thd/i;

export const classifyTelemetryMetricCategory = ({
    cmdType = '',
    pointKey = '',
    label = '',
    valueText = '',
    unit = '',
    isEnum = false,
    isAnalog = false,
    dataType = '',
} = {}) => {
    // 1. Authoritative protocol DataType & Enum Script classification:
    //    DataType === "Enum" (\u679a\u4e3e) or enum script -> Status;
    //    DataType === "Analog" (\u6a21\u62df\u91cf) -> Parameter.
    if (isEnum === true) return 'status';
    if (isAnalog === true) return 'param';
    const cleanDt = trimStr(dataType, 32);
    const cleanUnit = trimStr(unit, 32);
    if (cleanDt === '\u679a\u4e3e' || /^enum$/i.test(cleanDt)) {
        return cleanUnit ? 'param' : 'status';
    }
    if (cleanDt === '\u6a21\u62df\u91cf' || /^analog$/i.test(cleanDt)) {
        return 'param';
    }

    // 2. Fallback only when protocol metadata is absent:
    //    Any physical measurement unit or analog threshold/count/runtime/speed metric is a Parameter.
    if (cleanUnit) return 'param';
    const text = `${pointKey || ''} ${label || ''}`;
    if (ANALOG_METRIC_NAME_RE.test(text)) return 'param';

    const typeUpper = trimStr(cmdType, 32).toUpperCase();
    const prefix = typeUpper.charAt(0);
    // DCIM serial command convention: A=parameter (analog), B=status (state), C=alarm/discrete
    if (prefix === 'B' || prefix === 'C') return 'status';
    if (prefix === 'A') return 'param';

    const cleanVal = trimStr(valueText, 64);
    const hasNumericVal = cleanVal !== '' && cleanVal !== '--' && Number.isFinite(Number(cleanVal.replace(/,/g, '')));
    // Non-numeric decoded enum text (e.g. "Normal", "Cooling & Dehumidify", "On") is a Status
    if (cleanVal !== '' && cleanVal !== '--' && !hasNumericVal) {
        return 'status';
    }
    if (/\u544a\u8b66|\u62a5\u8b66|\u6545\u969c|\u5f02\u5e38|\u72b6\u6001|\u5f00\u5173|\u4f7f\u80fd|\u6a21\u5f0f|\u5728\u7ebf|\u79bb\u7ebf|alarm|fault|status|state|switch|mode|enable/i.test(text)) {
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
            const isEnum = Boolean(hit && hit.isEnum);
            const isAnalog = Boolean(hit && hit.isAnalog);
            const dataType = (hit && hit.dataType) || '';
            const rawUnit = m.unit || (hit && hit.unit) || '';
            const unit = isEnum || POWER_FACTOR_EXCLUDE_RE.test(m.pointKey) ? '' : rawUnit;
            const cmdType = (hit && hit.cmdType) || m.cmdType || '';
            const isAlarm = isPointInAlarm(m.pointKey);
            return {
                pointKey: m.pointKey,
                label: m.label || m.pointKey,
                valueText,
                unit,
                cmdType,
                dataType,
                isEnum,
                isAnalog,
                category: classifyTelemetryMetricCategory({
                    cmdType,
                    pointKey: m.pointKey,
                    label: m.label || m.pointKey,
                    valueText,
                    unit,
                    isEnum,
                    isAnalog,
                    dataType,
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
        const isEnum = Boolean(hit && hit.isEnum);
        const isAnalog = Boolean(hit && hit.isAnalog);
        const dataType = (hit && hit.dataType) || '';
        const rawUnit = (hit && hit.unit) || m.unit || '';
        const unit = isEnum || POWER_FACTOR_EXCLUDE_RE.test(m.pointKey) ? '' : rawUnit;
        const cmdType = (hit && hit.cmdType) || m.cmdType || '';
        const isAlarm = isPointInAlarm(m.pointKey);
        return {
            pointKey: m.pointKey,
            label: m.label || m.pointKey,
            valueText,
            unit,
            cmdType,
            dataType,
            isEnum,
            isAnalog,
            category: classifyTelemetryMetricCategory({
                cmdType,
                pointKey: m.pointKey,
                label: m.label || m.pointKey,
                valueText,
                unit,
                isEnum,
                isAnalog,
                dataType,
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

