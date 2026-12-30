import { analysisNotice, analysisReader, createMetricReader, isLiveMetric, metricBindings, renderLiveMetric } from './liveMetrics';
import { safeNormalizeDataSourceHost } from '../Assets/dataSource';
import { bubbleAlarm } from './bubble';
import { historyDeviceId } from '../Assets/dataSource';
import { roomSamples } from './BlenderRoom/samples';
import { applyConnection, connectionIssue, notice } from './deviceConnection';
import { batteryAlarmRows, batteryConfig, batterySampleSet } from './operations/battery';
import { powerSamples } from './operations/powerConfig';
import { readSamples } from './thermal/model.js';
import { t } from '../i18n';
import { hasBindingLiveAlarm } from './alarmListScope';
import {
    buildGroupedBarSeriesData,
    computeAggregateValue,
    formatDataTextValue,
    matchWhereRule,
    resolveChartPointLabel,
} from './dataEnhancements';
import {
    isIndustrialWidgetClass,
    resolveIndustrialWidgetPreview,
} from './industrialWidgets';
// import httpsend from '../Assets/httpsend';

const normalizeValue = (value) => (value === undefined || value === null ? '' : value.toString().trim());

export const getAlarmMetricName = (textMessage, typeName = '') => {
    if (typeof textMessage !== 'string') return '';
    const msgArr = textMessage.split(',');
    if (msgArr.length < 3) return '';
    return normalizeValue(msgArr[2]).replace(normalizeValue(typeName), '').trim();
};

export const normalizeProtocol = (protocol) => {
    const normalizedItems = [];
    let protocolList = [];

    if (Array.isArray(protocol && protocol.data)) {
        protocolList = protocol.data;
    } else if (protocol && protocol.data && typeof protocol.data === 'object') {
        protocolList = [protocol.data];
    } else if (protocol && typeof protocol.data === 'string') {
        const rawData = protocol.data.trim();
        if (rawData && (rawData[0] === '{' || rawData[0] === '[')) {
            try {
                const parsedData = JSON.parse(rawData);
                protocolList = Array.isArray(parsedData) ? parsedData : [parsedData];
            } catch (error) {
                protocolList = [protocol];
            }
        } else {
            protocolList = [protocol];
        }
    } else if (protocol) {
        protocolList = [protocol];
    }

    const indexByKey = new Map();

    const pushProtocolItem = (item) => {
        if (!item || !item.ProtocolCode || !item.comType || !item.keyName || !Array.isArray(item.keyDesc) || item.keyDesc.length === 0) {
            return;
        }
        const normalizedItem = {
            ProtocolCode: normalizeValue(item.ProtocolCode),
            comType: normalizeValue(item.comType),
            keyName: normalizeValue(item.keyName),
            keyDesc: item.keyDesc.map(value => normalizeValue(value)).filter(value => value && value.indexOf('=') > -1),
            dataType: normalizeValue(item.dataType)
        };
        if (!normalizedItem.ProtocolCode || !normalizedItem.comType || !normalizedItem.keyName || normalizedItem.keyDesc.length === 0) {
            return;
        }
        const lookupKey = `${normalizedItem.ProtocolCode}\u0000${normalizedItem.comType}\u0000${normalizedItem.keyName}`;
        const foundIndex = indexByKey.get(lookupKey);
        if (foundIndex === undefined) {
            indexByKey.set(lookupKey, normalizedItems.length);
            normalizedItems.push(normalizedItem);
        } else {
            normalizedItems[foundIndex] = normalizedItem;
        }
    };

    const parseV2Protocol = (protocolObject, fallbackCode = '') => {
        if (!protocolObject || !Array.isArray(protocolObject.parseModels)) return;
        const protocolCode = fallbackCode
            || (protocolObject.protocolMeta && protocolObject.protocolMeta.ProtocolCode)
            || protocolObject.ProtocolCode
            || '';
        protocolObject.parseModels.forEach((model) => {
            if (!model) return;
            const type = model.CommandType ? model.CommandType.toString() : '';
            const params = Array.isArray(model.Params) ? model.Params : [];
            params.forEach((param) => {
                if (!param) return;
                const keyName = normalizeValue(param.AlarmKey || param.ParamName || '');
                if (!keyName) return;
                const dataType = normalizeValue(param.DataType);
                let rawDescription = '';
                if (typeof param.Unit === 'string' && param.Unit.indexOf('=') > -1) {
                    rawDescription = param.Unit;
                } else if (typeof param.DataList === 'string' && param.DataList.indexOf('=') > -1) {
                    rawDescription = param.DataList;
                }
                const keyDesc = normalizeValue(rawDescription)
                    .replace(/\\\//g, '/')
                    .split('/')
                    .map(value => normalizeValue(value))
                    .filter(value => value && value.indexOf('=') > -1);
                pushProtocolItem({
                    ProtocolCode: protocolCode,
                    comType: type,
                    keyName,
                    keyDesc,
                    dataType
                });
            });
        });
    };

    const tryParseV2Protocol = (rawProtocol, fallbackCode = '') => {
        if (!rawProtocol) return false;
        if (Array.isArray(rawProtocol)) {
            let matched = false;
            rawProtocol.forEach((item) => {
                if (item && Array.isArray(item.parseModels)) {
                    parseV2Protocol(item, fallbackCode);
                    matched = true;
                }
            });
            return matched;
        }
        if (typeof rawProtocol === 'object') {
            if (Array.isArray(rawProtocol.parseModels)) {
                parseV2Protocol(rawProtocol, fallbackCode);
                return true;
            }
            return false;
        }
        if (typeof rawProtocol === 'string') {
            const text = rawProtocol.trim();
            if (!text || (text[0] !== '{' && text[0] !== '[')) return false;
            try {
                return tryParseV2Protocol(JSON.parse(text), fallbackCode);
            } catch (error) {
                return false;
            }
        }
        return false;
    };

    protocolList.forEach((value) => {
        if (!value) return;
        const fallbackCode = value.ProtocolCode || '';
        if (tryParseV2Protocol(value, fallbackCode)
            || tryParseV2Protocol(value.ProtocolJson, fallbackCode)
            || tryParseV2Protocol(value.ProtocolData, fallbackCode)) {
            return;
        }
        const protocolData = value.ProtocolData;
        if (!protocolData) return;
        const commands = typeof protocolData === 'string' && protocolData.indexOf('|') > -1
            ? protocolData.split('|')
            : [protocolData];
        commands.forEach((command) => {
            if (!command || typeof command !== 'string') return;
            const commandParts = command.split('&');
            if (commandParts.length < 3 || !commandParts[1] || !commandParts[2]) return;
            const type = commandParts[0];
            const dealType = commandParts[1].indexOf('<') > -1 ? commandParts[1].split('<')[0] : commandParts[1];
            const descriptorIndex = ['2', '4'].includes(dealType) ? 2 : ['3', '5', '8'].includes(dealType) ? 4 : 3;
            commandParts[2].split(':').forEach((parameter) => {
                if (!parameter) return;
                const parameterParts = parameter.split(',');
                if (!parameterParts[descriptorIndex] || parameterParts[descriptorIndex].indexOf('/') === -1) return;
                pushProtocolItem({
                    ProtocolCode: normalizeValue(value.ProtocolCode),
                    comType: normalizeValue(type),
                    keyName: normalizeValue(parameterParts[1]),
                    keyDesc: parameterParts[descriptorIndex].split('/').map(item => normalizeValue(item)).filter(item => item && item.indexOf('=') > -1),
                    dataType: normalizeValue(parameterParts[parameterParts.length - 1])
                });
            });
        });
    });

    return normalizedItems;
};

export const createProtocolNormalizer = (normalize = normalizeProtocol) => {
    let previousProtocol;
    let previousNormalized;
    return (protocol) => {
        if (protocol === previousProtocol) return previousNormalized;
        previousProtocol = protocol;
        previousNormalized = normalize(protocol);
        return previousNormalized;
    };
};

const parsedCommandCache = new WeakMap();
const parsedHistoryCache = new WeakMap();
const protocolLookupCache = new WeakMap();
const snmpLookupCache = new WeakMap();
const historySeriesMemoCache = new WeakMap();
const MAX_HISTORY_SERIES_MEMO_ENTRIES = 512;

const getOrBuildProtocolLookup = (protocolItems) => {
    if (!Array.isArray(protocolItems) || protocolItems.length === 0) {
        return null;
    }
    const cached = protocolLookupCache.get(protocolItems);
    if (cached) return cached;

    const map = new Map();
    protocolItems.forEach((item) => {
        if (!item) return;
        const code = normalizeValue(item.ProtocolCode);
        const comType = normalizeValue(item.comType);
        const keyName = normalizeValue(item.keyName);
        if (!code || !comType || !keyName) return;

        const exactMap = new Map();
        const numericList = [];
        const allowNumericFallback = normalizeValue(item.dataType) !== '3';
        if (Array.isArray(item.keyDesc)) {
            item.keyDesc.forEach((entry) => {
                if (typeof entry !== 'string' || entry.indexOf('=') === -1) return;
                const parts = entry.split('=');
                const lhs = normalizeValue(parts[0]);
                const rhs = parts[1];
                if (!exactMap.has(lhs)) {
                    exactMap.set(lhs, rhs);
                }
                if (allowNumericFallback) {
                    const keyNum = parseFloat(lhs);
                    if (!Number.isNaN(keyNum)) {
                        numericList.push({ num: keyNum, desc: rhs });
                    }
                }
            });
        }
        map.set(`${code}\u0000${comType}\u0000${keyName}`, {
            item,
            exactMap,
            numericList,
        });
    });

    protocolLookupCache.set(protocolItems, map);
    return map;
};

const getOrBuildSnmpLookup = (snmplist) => {
    if (!snmplist || typeof snmplist !== 'object' || !Array.isArray(snmplist.data) || snmplist.data.length === 0) {
        return null;
    }
    const cached = snmpLookupCache.get(snmplist);
    if (cached && cached.dataRef === snmplist.data && cached.length === snmplist.data.length) {
        return cached.lookup;
    }

    const byDevAndOid = new Map();
    const byOid = new Map();
    snmplist.data.forEach((row) => {
        if (!row || !row.OIDName) return;
        const rawOid = String(row.OIDName);
        const trimmedOid = rawOid.trim();
        const keys = trimmedOid && trimmedOid !== rawOid ? [trimmedOid, rawOid] : [trimmedOid || rawOid];
        const devRaw = row.DevID !== undefined ? row.DevID : row.DevId;
        const devNorm = normalizeValue(devRaw);
        keys.forEach((oid) => {
            if (!oid) return;
            if (!byOid.has(oid)) {
                byOid.set(oid, row);
            }
            if (devNorm) {
                const composite = `${devNorm}\u0000${oid}`;
                if (!byDevAndOid.has(composite)) {
                    byDevAndOid.set(composite, row);
                }
            }
        });
    });

    const lookup = { byDevAndOid, byOid };
    snmpLookupCache.set(snmplist, {
        dataRef: snmplist.data,
        length: snmplist.data.length,
        lookup,
    });
    return lookup;
};

const parseHistoryTimestampMs = (raw) => {
    if (raw === undefined || raw === null || raw === '') return null;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        return raw < 1e12 ? raw * 1000 : raw;
    }
    const str = String(raw).trim();
    if (!str) return null;
    const match = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (match) {
        const dt = new Date(
            Number(match[1]),
            Number(match[2]) - 1,
            Number(match[3]),
            match[4] !== undefined ? Number(match[4]) : 0,
            match[5] !== undefined ? Number(match[5]) : 0,
            match[6] !== undefined ? Number(match[6]) : 0
        );
        const ms = dt.getTime();
        return Number.isFinite(ms) ? ms : null;
    }
    const parsed = Date.parse(str);
    return Number.isFinite(parsed) ? parsed : null;
};

const formatHistoryBucketKey = (ts, granularity) => {
    const d = new Date(ts);
    const pad = (n) => (n < 10 ? `0${n}` : String(n));
    const datePart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (granularity === 'day') return datePart;
    if (granularity === 'tenMin') {
        const ten = Math.floor(d.getMinutes() / 10) * 10;
        return `${datePart} ${pad(d.getHours())}:${pad(ten)}`;
    }
    return `${datePart} ${pad(d.getHours())}`;
};

const aggregateSamplesIntoBuckets = (samples, granularity, maxBuckets) => {
    const map = new Map();
    samples.forEach((sample) => {
        const key = formatHistoryBucketKey(sample.ts, granularity);
        let entry = map.get(key);
        if (!entry) {
            entry = { sum: 0, count: 0 };
            map.set(key, entry);
        }
        entry.sum += sample.value;
        entry.count += 1;
    });
    return Array.from(map.keys())
        .sort()
        .slice(-maxBuckets)
        .map((bucket) => {
            const entry = map.get(bucket);
            return { bucket, value: entry.sum / entry.count };
        });
};

export default {
    normalizeProtocol,
    createProtocolNormalizer,
    PreviewDeal(iamges, procotol, allDevcom, histroydata, paramdata, snmplist, historyparamdata, alarmdata, normalizedProtocol, context = {}) {
        // Comment translated to English.
        // console.log(JSON.stringify(histroydata))
        // console.log(paramdata)
        // console.log(snmplist)
        // console.log(historyparamdata)
        // console.log(alarmdata)
        if (!procotol || !allDevcom) {
            console.log(t('auto.k0600'))
            return false
        }
        const normalizeValue = (v) => (v === undefined || v === null ? '' : v.toString().trim());
        const stripUnitText = (value) => {
            const text = normalizeValue(value);
            return text.indexOf('(') > -1 ? text.split('(')[0] : text;
        };
        const hasOwnValue = (obj, key) => obj && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined && obj[key] !== null;
        const toObjectRecord = (value) => (value && typeof value === 'object' ? value : {});
        const resolveAlarmLevelMeta = (rawLevel) => {
            const level = normalizeValue(rawLevel);
            switch (level) {
                case '1':
                    return { colorName: 'level1color', levelName: t('auto.k0602') };
                case '2':
                    return { colorName: 'level2color', levelName: t('auto.k0603') };
                case '3':
                    return { colorName: 'level3color', levelName: t('auto.k0604') };
                case '4':
                    return { colorName: 'level4color', levelName: t('auto.k0605') };
                case '5':
                    return { colorName: 'level5color', levelName: t('auto.k0606') };
                // Compatible fallback for extended levels:
                // 0 -> treat as lowest, >=6 -> treat as highest.
                case '0':
                    return { colorName: 'level1color', levelName: '' };
                case '6':
                case '7':
                case '8':
                case '9':
                    return { colorName: 'level5color', levelName: t('auto.k0606') };
                default:
                    return { colorName: 'level1color', levelName: '' };
            }
        };
        const sameId = (a, b) => normalizeValue(a) === normalizeValue(b);

        let newProcotol = normalizedProtocol || normalizeProtocol(procotol);
        const protocolLookup = getOrBuildProtocolLookup(newProcotol);
        const snmpLookup = getOrBuildSnmpLookup(snmplist);
        // Comment translated to English.
        // Comment translated to English.
        // console.log('newProcotol-----------------------');
        // console.log(newProcotol);


        const protocolCodeByDevId = new Map();
        if (Array.isArray(allDevcom && allDevcom.data)) {
            allDevcom.data.forEach((row) => {
                if (!row) return;
                const devKey = normalizeValue(row.DevID);
                if (devKey && row.ProtocolCode !== undefined && row.ProtocolCode !== null && !protocolCodeByDevId.has(devKey)) {
                    protocolCodeByDevId.set(devKey, row.ProtocolCode);
                }
            });
        }

        const dealParam = (val, type = '', preParsedRaw = null) => {
            let jsonarr;
            if (preParsedRaw && typeof preParsedRaw === 'object') {
                jsonarr = { ...preParsedRaw };
            } else if (val.LastReceiveData || val.Data) {
                jsonarr = parseRawParamObject(val);
            }
            jsonarr = toObjectRecord(jsonarr);
            const effectiveCmdType = val.CommandType !== undefined && val.CommandType !== ''
                ? val.CommandType
                : type;
            if (String(type) === '3') {
                return setDataNewVal('3', '', jsonarr, val.DevID);
            } else {
                if (val.Data) {// Comment translated to English.
                    return setDataNewVal(effectiveCmdType, val.ProtocolCode || '', jsonarr, val.DevID);
                } else {// Comment translated to English.
                    return setDataNewVal(effectiveCmdType, val.ProtocolCode, jsonarr);
                }
            }
        }

        const setDataNewVal = (CommandType, ProtocolCode, jsonarr, DevID = '') => {
            jsonarr = toObjectRecord(jsonarr);
            if (String(CommandType) === '3') {
                if (snmpLookup) {
                    const devNorm = DevID ? normalizeValue(DevID) : '';
                    for (let key in jsonarr) {
                        const cleanKey = normalizeValue(key);
                        const findtxtArr = (devNorm ? snmpLookup.byDevAndOid.get(`${devNorm}\u0000${cleanKey}`) : null)
                            || (devNorm ? snmpLookup.byDevAndOid.get(`${devNorm}\u0000${key}`) : null)
                            || snmpLookup.byOid.get(cleanKey)
                            || snmpLookup.byOid.get(key);
                        if (findtxtArr && typeof findtxtArr.DataList === 'string' && findtxtArr.DataList.indexOf('=') > -1) {
                            const descOneArr = findtxtArr.DataList.split('/');
                            const rawValStr = normalizeValue(jsonarr[key]);
                            let findtxt = descOneArr.find(v => normalizeValue(v.split('=')[0]) === rawValStr);
                            if (!findtxt) {
                                const targetNum = parseFloat(rawValStr);
                                if (!Number.isNaN(targetNum)) {
                                    findtxt = descOneArr.find(v => parseFloat(v.split('=')[0]) === targetNum);
                                }
                            }
                            if (findtxt && findtxt.indexOf('=') > -1) {
                                jsonarr[key] = findtxt.slice(findtxt.indexOf('=') + 1).trim();
                            }
                        }
                    }
                }
            } else if (protocolLookup) {
                if (DevID) {
                    const mappedCode = protocolCodeByDevId.get(normalizeValue(DevID));
                    if (mappedCode !== undefined) ProtocolCode = mappedCode;
                }
                const normCode = normalizeValue(ProtocolCode);
                const normCmd = normalizeValue(CommandType);
                if (normCode && normCmd) {
                    const prefix = `${normCode}\u0000${normCmd}\u0000`;
                    for (let key in jsonarr) {
                        const entry = protocolLookup.get(prefix + normalizeValue(key));
                        if (entry) {
                            const valueStr = normalizeValue(jsonarr[key]);
                            if (entry.exactMap.has(valueStr)) {
                                jsonarr[key] = entry.exactMap.get(valueStr);
                            } else if (entry.numericList.length > 0) {
                                const valueNum = parseFloat(valueStr);
                                if (!Number.isNaN(valueNum)) {
                                    const matchedNum = entry.numericList.find(item => item.num === valueNum);
                                    if (matchedNum) {
                                        jsonarr[key] = matchedNum.desc;
                                    }
                                }
                            }
                        }
                    }
                }
            }

            return jsonarr;
        }

        const parseRawParamObject = (val) => {
            if (!val) return {};
            const rawStr = val.LastReceiveData || val.Data;
            if (!rawStr) return {};
            if (typeof rawStr === 'object') return { ...rawStr };
            try {
                return toObjectRecord(JSON.parse(String(rawStr).replace(/'/g, '"')));
            } catch (e) {
                return {};
            }
        };

        // Memoize parsed command rows and index by DevID without mutating allDevcom.data in place.
        const dealCommandData = () => {
            if (!allDevcom || !Array.isArray(allDevcom.data) || allDevcom.data.length === 0) {
                return { rows: [], byDevId: new Map() };
            }
            const cached = parsedCommandCache.get(allDevcom);
            if (
                cached
                && cached.dataRef === allDevcom.data
                && cached.length === allDevcom.data.length
                && cached.protocol === newProcotol
                && cached.snmp === snmplist
                && allDevcom.data.every((item, idx) => (
                    item === cached.itemRefs[idx]
                    && (item ? item.LastReceiveData : undefined) === cached.lastReceiveRefs[idx]
                    && (item ? item.Data : undefined) === cached.dataStrRefs[idx]
                ))
            ) {
                return cached.result;
            }
            const byDevId = new Map();
            const itemRefs = new Array(allDevcom.data.length);
            const lastReceiveRefs = new Array(allDevcom.data.length);
            const dataStrRefs = new Array(allDevcom.data.length);
            const rows = allDevcom.data.map((value, idx) => {
                itemRefs[idx] = value;
                if (!value || typeof value !== 'object') return value;
                const cloned = { ...value };
                lastReceiveRefs[idx] = cloned.LastReceiveData;
                dataStrRefs[idx] = cloned.Data;
                cloned.rawCollectData = parseRawParamObject(cloned);
                cloned.collectData = dealParam(cloned, cloned.CommandType, cloned.rawCollectData);
                const devKey = normalizeValue(cloned.DevID);
                if (devKey) {
                    if (!byDevId.has(devKey)) byDevId.set(devKey, []);
                    byDevId.get(devKey).push(cloned);
                }
                return cloned;
            });
            const result = { rows, byDevId };
            parsedCommandCache.set(allDevcom, {
                dataRef: allDevcom.data,
                length: allDevcom.data.length,
                protocol: newProcotol,
                snmp: snmplist,
                itemRefs,
                lastReceiveRefs,
                dataStrRefs,
                result,
            });
            return result;
        };
        const parsedCommands = dealCommandData();
        let newCommandData = parsedCommands.rows;
        const commandByDevId = parsedCommands.byDevId;

        // Memoize parsed history rows and index by DevID lazily (skipped when readerOnly or no history widgets run).
        let lazyParsedHistory = null;
        const getParsedHistory = () => {
            if (lazyParsedHistory) return lazyParsedHistory;
            if (!histroydata || !Array.isArray(histroydata.data) || histroydata.data.length === 0) {
                lazyParsedHistory = { rows: [], byDevId: new Map() };
                return lazyParsedHistory;
            }
            const cached = parsedHistoryCache.get(histroydata);
            if (
                cached
                && cached.dataRef === histroydata.data
                && cached.length === histroydata.data.length
                && cached.protocol === newProcotol
                && cached.snmp === snmplist
            ) {
                lazyParsedHistory = cached.result;
                return lazyParsedHistory;
            }
            // Build the index once and format only devices requested by charts.
            const groups = new Map();
            histroydata.data.forEach(row => {
                if (!row || typeof row !== 'object') return;
                const key = normalizeValue(row.DevID);
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push(row);
            });
            const formatted = new Map();
            const result = { byDevId: {
                get(key) {
                    if (!groups.has(key)) return undefined;
                    if (!formatted.has(key)) formatted.set(key, groups.get(key).map(row => {
                        const type = row.CommandType !== undefined && row.CommandType !== '' ? row.CommandType : row.CommType;
                        const rawCollectData = parseRawParamObject(row);
                        return { ...row, rawCollectData, collectData: dealParam(row, type === '0' ? '3' : type, rawCollectData) };
                    }));
                    return formatted.get(key);
                }
            } };
            parsedHistoryCache.set(histroydata, {
                dataRef: histroydata.data,
                length: histroydata.data.length,
                protocol: newProcotol,
                snmp: snmplist,
                result,
            });
            lazyParsedHistory = result;
            return lazyParsedHistory;
        };


        // Comment translated to English.
        const getDateTime = (timeStr) => {
            var time = timeStr ? timeStr : new Date();
            var y = time.getFullYear();
            var m = time.getMonth() + 1;
            m = m < 10 ? ("0" + m) : m;
            var d = time.getDate();
            d = d < 10 ? ("0" + d) : d;
            return y + "-" + m + "-" + d;
        }
        // Comment translated to English.
        const getDateTimeHour = (timeStr) => {
            var time = timeStr ? timeStr : new Date();
            var y = time.getFullYear();
            var m = time.getMonth() + 1;
            m = m < 10 ? ("0" + m) : m;
            var d = time.getDate();
            d = d < 10 ? ("0" + d) : d;
            var h = time.getHours();
            h = h < 10 ? ("0" + h) : h;
            return y + "-" + m + "-" + d + " " + h;
        }

        const previewContext = context && typeof context === 'object' ? context : {};
        const isEmptySampleValue = (val) => (
            val === undefined
            || val === null
            || (typeof val === 'string' && val.trim() === '')
        );
        const getDataTextFallbackConfig = (shape) => {
            const child = shape && shape.moduleJson && Array.isArray(shape.moduleJson.children)
                ? shape.moduleJson.children[0]
                : null;
            if (!child || child.className !== 'Text' || !child.attrs || child.attrs.name !== 'description') {
                return null;
            }
            const moduleAttrsLocal = shape.moduleJson.attrs || {};
            const cfg = moduleAttrsLocal.dataTextFallback;
            if (cfg && cfg.enabled === false) return null;
            const timeoutSeconds = cfg && Number.isFinite(Number(cfg.timeoutSeconds)) && Number(cfg.timeoutSeconds) > 0
                ? Number(cfg.timeoutSeconds)
                : 0;
            return {
                emptyText: (cfg && cfg.emptyText) ? String(cfg.emptyText) : '--',
                offlineText: (cfg && cfg.offlineText) ? String(cfg.offlineText) : t('dataTextFallback.defaultOffline'),
                timeoutText: (cfg && cfg.timeoutText) ? String(cfg.timeoutText) : t('dataTextFallback.defaultTimeout'),
                timeoutSeconds,
            };
        };
        const isDeviceOffline = (devId) => {
            if (previewContext.sourceState === 'offline') return true;
            const statusList = previewContext.deviceStatus && Array.isArray(previewContext.deviceStatus.data)
                ? previewContext.deviceStatus.data
                : [];
            const found = statusList.find((item) => item && sameId(item.id !== undefined ? item.id : item.DevID, devId));
            return !!(found && normalizeValue(found.DeviceStatus) === '0');
        };
        const isRecordExpired = (record, timeoutSeconds) => {
            if (!record || !timeoutSeconds || timeoutSeconds <= 0) return false;
            const rawTime = record.LastReceiveTime;
            if (rawTime === undefined || rawTime === null || rawTime === '') return false;
            const numeric = Number(rawTime);
            const sampleMs = Number.isFinite(numeric)
                ? (numeric < 1e12 ? numeric * 1000 : numeric)
                : Date.parse(String(rawTime));
            if (!Number.isFinite(sampleMs)) return false;
            const nowMs = Number.isFinite(previewContext.now) ? previewContext.now : Date.now();
            return (nowMs - sampleMs) > timeoutSeconds * 1000;
        };
        const findCommandRecord = (element) => {
            if (!element) return null;
            const devKey = normalizeValue(element.key !== undefined ? element.key : element.devkey);
            const devRows = commandByDevId.get(devKey);
            if (!devRows || devRows.length === 0) return null;
            const hasCmdType = normalizeValue(element.cmdtype) !== '';
            const matchesCmd = (v) => v && (!hasCmdType || sameId(v.CommandType, element.cmdtype));
            const withOwnCollect = devRows.find((v) => matchesCmd(v) && hasOwnValue(v.collectData, element.name));
            if (withOwnCollect) return withOwnCollect;
            const withOwnRaw = devRows.find((v) => (
                matchesCmd(v)
                && v.rawCollectData
                && Object.prototype.hasOwnProperty.call(v.rawCollectData, element.name)
            ));
            if (withOwnRaw) return withOwnRaw;
            return devRows.find(matchesCmd) || null;
        };

        // Comment translated to English.
        function fetchData(element, newshapeProps, dataWhere) {
            const fallbackConfig = getDataTextFallbackConfig(newshapeProps);
            if (fallbackConfig) {
                if (isDeviceOffline(element.key)) {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.offlineText;
                    return newshapeProps;
                }
                if (previewContext.sourceState === 'timeout') {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.timeoutText;
                    return newshapeProps;
                }
            }
            if (!newCommandData) {
                if (fallbackConfig) {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.emptyText;
                }
                return newshapeProps;
            }
            const matchedRecord = findCommandRecord(element);
            if (!matchedRecord) {
                if (fallbackConfig) {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.emptyText;
                }
                return newshapeProps;
            }
            if (fallbackConfig && isRecordExpired(matchedRecord, fallbackConfig.timeoutSeconds)) {
                newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.timeoutText;
                return newshapeProps;
            }
            const rawCollectMap = matchedRecord.rawCollectData;
            const hasRawKey = !!(rawCollectMap && Object.prototype.hasOwnProperty.call(rawCollectMap, element.name));
            const rawOriginal = hasRawKey ? rawCollectMap[element.name] : undefined;
            const collectOriginal = matchedRecord.collectData && Object.prototype.hasOwnProperty.call(matchedRecord.collectData, element.name)
                ? matchedRecord.collectData[element.name]
                : undefined;
            if (fallbackConfig && (isEmptySampleValue(collectOriginal) || (hasRawKey && isEmptySampleValue(rawOriginal)))) {
                newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.emptyText;
                return newshapeProps;
            }
            if (hasOwnValue(matchedRecord.collectData, element.name)) {// Comment translated to English.
                let collectVal = collectOriginal;
                const rawCollectVal = hasOwnValue(rawCollectMap, element.name)
                    ? stripUnitText(rawOriginal)
                    : null;
                collectVal = stripUnitText(collectVal);// Comment translated to English.
                if (newshapeProps.moduleJson.children[0].className === 'Text') {// Comment translated to English.
                    const hasLiveAlarm = hasBindingLiveAlarm(element, alarmdata);
                    const moduleAttrsLocal = newshapeProps.moduleJson.attrs || {};
                    const matchedWhere = dataWhere ? matchWhereRule(rawCollectVal !== null ? rawCollectVal : collectVal, dataWhere, collectVal) : null;
                    if (matchedWhere) {
                        newshapeProps.moduleJson.children[0].attrs.text = matchedWhere.text;
                        if (matchedWhere.color) newshapeProps.moduleJson.children[0].attrs.fill = matchedWhere.color;
                        if ((moduleAttrsLocal.statusBadge && moduleAttrsLocal.statusBadge.enabled) || matchedWhere.bgColor || matchedWhere.borderColor || (matchedWhere.blink && hasLiveAlarm)) {
                            newshapeProps.moduleJson.attrs.statusBadgeRuntime = {
                                ...(moduleAttrsLocal.statusBadge || {}),
                                bgColor: matchedWhere.bgColor || (moduleAttrsLocal.statusBadge && moduleAttrsLocal.statusBadge.bgColor) || '',
                                borderColor: matchedWhere.borderColor || matchedWhere.color || (moduleAttrsLocal.statusBadge && moduleAttrsLocal.statusBadge.borderColor) || '',
                                dotColor: matchedWhere.dotColor || matchedWhere.color || '',
                                blink: Boolean(matchedWhere.blink && hasLiveAlarm),
                            };
                        }
                    } else if (moduleAttrsLocal.dataFormat) {
                        const fmtRes = formatDataTextValue(collectVal, moduleAttrsLocal.dataFormat);
                        newshapeProps.moduleJson.children[0].attrs.text = fmtRes.text;
                        newshapeProps.moduleJson.attrs.rawDataValue = collectVal;
                        if (fmtRes.color) newshapeProps.moduleJson.children[0].attrs.fill = fmtRes.color;
                        if (hasLiveAlarm && newshapeProps.moduleJson.children[0].attrs.name !== 'complexTextValue') newshapeProps.moduleJson.children[0].attrs.fill = '#ff2626';
                    } else {
                        newshapeProps.moduleJson.children[0].attrs.text = collectVal;
                        if (hasLiveAlarm && newshapeProps.moduleJson.children[0].attrs.name !== 'complexTextValue') newshapeProps.moduleJson.children[0].attrs.fill = '#ff2626';
                    }
                }
                if (newshapeProps.moduleJson.children[0].className === 'Image') {// Comment translated to English.
                    if (dataWhere) {// Comment translated to English.
                        const matchedImg = matchWhereRule(rawCollectVal !== null ? rawCollectVal : collectVal, dataWhere, collectVal);
                        if (matchedImg && matchedImg.color) {
                            newshapeProps.moduleJson.children[0].attrs.image = matchedImg.color;
                        }
                    }
                }
                if (newshapeProps.moduleJson.children[0].className === 'Echart' || newshapeProps.moduleJson.children[0].className === 'pueHtml') {// Comment translated to English.
                    newshapeProps.moduleJson.children[0].attrs.data = collectVal;
                }
                if (newshapeProps.moduleJson.children[0].className === 'leakWater') {// Comment translated to English.
                    newshapeProps.moduleJson.children[0].attrs.data = collectVal;
                    newshapeProps.moduleJson.children[0].attrs.haveAlarm = hasBindingLiveAlarm(element, alarmdata) ? '1' : '0';
                }
                return newshapeProps;
            } else {
                if (fallbackConfig) {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.emptyText;
                }
                return newshapeProps;
            }
        }
        // Comment translated to English.
        function fetchparData(element, newshapeProps, dataWhere) {
            const fallbackConfig = getDataTextFallbackConfig(newshapeProps);
            if (fallbackConfig) {
                if (previewContext.paramSourceState === 'offline') {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.offlineText;
                    return newshapeProps;
                }
                if (previewContext.paramSourceState === 'timeout') {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.timeoutText;
                    return newshapeProps;
                }
            }
            if (!paramdata || !Array.isArray(paramdata.data)) {
                if (fallbackConfig) {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.emptyText;
                }
                return newshapeProps;
            }
            let res = {
                data: paramdata.data.find(v => v && sameId(v.id, element.parkey))
            }
            if (res.data) {
                let collectVal = res.data.Result;
                if (fallbackConfig && isEmptySampleValue(collectVal)) {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.emptyText;
                    return newshapeProps;
                }
                // Comment translated to English.
                if (newshapeProps.moduleJson.children[0].className === 'Text') {// Comment translated to English.
                    const moduleAttrsPar = newshapeProps.moduleJson.attrs || {};
                    const matchedWhere = dataWhere ? matchWhereRule(collectVal, dataWhere) : null;
                    if (matchedWhere) {
                        newshapeProps.moduleJson.children[0].attrs.text = matchedWhere.text;
                        if (matchedWhere.color) newshapeProps.moduleJson.children[0].attrs.fill = matchedWhere.color;
                        if ((moduleAttrsPar.statusBadge && moduleAttrsPar.statusBadge.enabled) || matchedWhere.bgColor || matchedWhere.borderColor || matchedWhere.blink) {
                            newshapeProps.moduleJson.attrs.statusBadgeRuntime = {
                                ...(moduleAttrsPar.statusBadge || {}),
                                bgColor: matchedWhere.bgColor || (moduleAttrsPar.statusBadge && moduleAttrsPar.statusBadge.bgColor) || '',
                                borderColor: matchedWhere.borderColor || matchedWhere.color || (moduleAttrsPar.statusBadge && moduleAttrsPar.statusBadge.borderColor) || '',
                                dotColor: matchedWhere.dotColor || matchedWhere.color || '',
                                blink: Boolean(matchedWhere.blink),
                            };
                        }
                    } else if (moduleAttrsPar.dataFormat) {
                        const fmtRes = formatDataTextValue(collectVal, moduleAttrsPar.dataFormat);
                        newshapeProps.moduleJson.children[0].attrs.text = fmtRes.text;
                        newshapeProps.moduleJson.attrs.rawDataValue = collectVal;
                        if (fmtRes.color) newshapeProps.moduleJson.children[0].attrs.fill = fmtRes.color;
                    } else {
                        newshapeProps.moduleJson.children[0].attrs.text = collectVal;
                    }
                }
                if (newshapeProps.moduleJson.children[0].className === 'Image') {// Comment translated to English.
                    if (dataWhere) {// Comment translated to English.
                        const matchedImg = matchWhereRule(collectVal, dataWhere);
                        if (matchedImg && matchedImg.color) {
                            newshapeProps.moduleJson.children[0].attrs.image = matchedImg.color;
                        }
                    }
                }
                if (newshapeProps.moduleJson.children[0].className === 'Echart' || newshapeProps.moduleJson.children[0].className === 'pueHtml' || newshapeProps.moduleJson.children[0].className === 'gauge') {// Comment translated to English.
                    newshapeProps.moduleJson.children[0].attrs.data = collectVal;
                }
                return JSON.parse(JSON.stringify(newshapeProps));
            } else {
                if (fallbackConfig) {
                    newshapeProps.moduleJson.children[0].attrs.text = fallbackConfig.emptyText;
                }
                return newshapeProps;
            }
        }
        // console.log(newProcotol)
        // console.log(newCommandData)

        const paramById = new Map();
        if (paramdata && Array.isArray(paramdata.data)) {
            paramdata.data.forEach((row) => {
                if (row && row.id !== undefined && row.id !== null) {
                    paramById.set(normalizeValue(row.id), row);
                }
            });
        }

        const readLocalField = (binding, fieldName) => {
            if (!binding || typeof binding !== 'object') return null;
            if (binding.parkey) {
                const foundParam = paramById.get(normalizeValue(binding.parkey));
                return foundParam ? stripUnitText(foundParam.Result) : null;
            }
            const devId = binding.key !== undefined ? binding.key : binding.devkey;
            if (devId === undefined || devId === null) return null;
            const devRows = commandByDevId.get(normalizeValue(devId));
            if (!devRows || devRows.length === 0) return null;
            const wantedCmd = normalizeValue(binding.cmdtype);
            let matchedRow = null;
            if (wantedCmd) {
                matchedRow = devRows.find((v) => v && sameId(v.CommandType, wantedCmd) && hasOwnValue(v[fieldName], binding.name)) || null;
            }
            if (!matchedRow) {
                matchedRow = devRows.find((v) => v && hasOwnValue(v[fieldName], binding.name)) || null;
            }
            if (!matchedRow) return null;
            return stripUnitText(matchedRow[fieldName][binding.name]);
        };

        const getHistorySeriesMemoMap = (carrierObj) => {
            if (!carrierObj || typeof carrierObj !== 'object') return null;
            let map = historySeriesMemoCache.get(carrierObj);
            if (!map) {
                map = new Map();
                historySeriesMemoCache.set(carrierObj, map);
            }
            return map;
        };

        const readLocalHistorySeries = (binding, range = 'hour') => {
            if (!binding || typeof binding !== 'object') return [];
            const normalizedRange = range === 'day' || range === 'month' ? range : 'hour';
            const nowMs = Number.isFinite(previewContext.now) ? previewContext.now : Date.now();
            const minuteBucket = Math.floor(nowMs / 60000);
            const paramId = binding.paramskey !== undefined ? binding.paramskey : binding.parkey;
            const isParamHistory = paramId !== undefined && paramId !== null && String(paramId).trim() !== '';
            const devId = binding.key !== undefined ? binding.key : binding.devkey;
            const metricName = binding.name;
            const wantedCmd = normalizeValue(binding.cmdtype);

            const memoCarrier = isParamHistory ? historyparamdata : histroydata;
            const memoMap = getHistorySeriesMemoMap(memoCarrier);
            const memoKey = isParamHistory
                ? `p\u0000${normalizeValue(paramId)}\u0000${normalizedRange}\u0000${minuteBucket}`
                : `d\u0000${normalizeValue(devId)}\u0000${wantedCmd}\u0000${String(metricName || '')}\u0000${normalizedRange}\u0000${minuteBucket}`;
            if (memoMap && memoMap.has(memoKey)) {
                return memoMap.get(memoKey);
            }
            const storeMemo = (series) => {
                if (memoMap) {
                    if (memoMap.size >= MAX_HISTORY_SERIES_MEMO_ENTRIES) {
                        const firstKey = memoMap.keys().next().value;
                        if (firstKey !== undefined) memoMap.delete(firstKey);
                    }
                    memoMap.set(memoKey, series);
                }
                return series;
            };

            const windowMs = normalizedRange === 'month'
                ? 30 * 86400000
                : (normalizedRange === 'day' ? 7 * 86400000 : 24 * 3600000);
            const allSamples = [];

            if (isParamHistory) {
                const paramRows = historyparamdata && Array.isArray(historyparamdata.data) ? historyparamdata.data : [];
                paramRows.forEach((row) => {
                    if (!row || !sameId(row.ParamId, paramId)) return;
                    const ts = parseHistoryTimestampMs(row.Day || row.create_time);
                    if (ts === null) return;
                    const num = parseFloat(stripUnitText(row.Result));
                    if (!Number.isFinite(num)) return;
                    allSamples.push({ ts, value: num });
                });
            } else {
                if (devId === undefined || devId === null || !metricName) return [];
                const devRows = getParsedHistory().byDevId.get(normalizeValue(devId)) || [];
                if (devRows.length === 0) return storeMemo([]);
                const extractRowSamples = (rows) => {
                    const out = [];
                    rows.forEach((row) => {
                        if (!row) return;
                        const dataObj = hasOwnValue(row.collectData, metricName)
                            ? row.collectData
                            : (hasOwnValue(row.rawCollectData, metricName) ? row.rawCollectData : null);
                        if (!dataObj) return;
                        const ts = parseHistoryTimestampMs(row.create_time || row.CollectTime || row.ReceiveTime);
                        if (ts === null) return;
                        const num = parseFloat(stripUnitText(dataObj[metricName]));
                        if (!Number.isFinite(num)) return;
                        out.push({ ts, value: num });
                    });
                    return out;
                };
                let matchedRows = devRows;
                if (wantedCmd) {
                    const cmdFiltered = devRows.filter((row) => {
                        const rowCmd = normalizeValue(row.CommType !== undefined ? row.CommType : row.CommandType);
                        return rowCmd === wantedCmd || (wantedCmd === '3' && rowCmd === '0');
                    });
                    const cmdSamples = extractRowSamples(cmdFiltered);
                    if (cmdSamples.length > 0) {
                        cmdSamples.forEach((s) => allSamples.push(s));
                        matchedRows = null;
                    }
                }
                if (matchedRows) {
                    extractRowSamples(matchedRows).forEach((s) => allSamples.push(s));
                }
            }

            if (allSamples.length === 0) return storeMemo([]);
            allSamples.sort((a, b) => a.ts - b.ts);
            const lowerBound = nowMs - windowMs - (normalizedRange === 'hour' ? 3600000 : 0);
            const upperBound = nowMs + 2 * 3600000;
            let windowed = allSamples.filter((s) => s.ts >= lowerBound && s.ts <= upperBound);
            if (windowed.length === 0) {
                const latestTs = allSamples[allSamples.length - 1].ts;
                windowed = allSamples.filter((s) => s.ts >= latestTs - windowMs);
            }
            if (windowed.length === 0) return storeMemo([]);

            if (normalizedRange === 'hour') {
                const hourly = aggregateSamplesIntoBuckets(windowed, 'hour', 24);
                if (hourly.length >= 4 || windowed.length < 2) return storeMemo(hourly);
                return storeMemo(aggregateSamplesIntoBuckets(windowed, 'tenMin', 24));
            }
            const maxDays = normalizedRange === 'month' ? 30 : 7;
            const daily = aggregateSamplesIntoBuckets(windowed, 'day', maxDays);
            if (daily.length >= 2 || windowed.length < 2) return storeMemo(daily);
            return storeMemo(aggregateSamplesIntoBuckets(windowed, 'hour', 24));
        };

        let reader;
        const getReader = () => {
            if (!reader) {
                reader = createMetricReader(newCommandData, paramdata && paramdata.data, previewContext);
                reader.readFromField = readLocalField;
                reader.readHistorySeries = readLocalHistorySeries;
            }
            return reader;
        };
        if (previewContext.readerOnly) return getReader();
        const currentHostNorm = safeNormalizeDataSourceHost(previewContext.sourceHost);
        let newimages = [];
        iamges.forEach((shapeProps) => {
            if (shapeProps.moduleJson) {
                let newshapeProps = JSON.parse(JSON.stringify(shapeProps));
                const firstChild = newshapeProps.moduleJson && Array.isArray(newshapeProps.moduleJson.children) ? newshapeProps.moduleJson.children[0] : null;
                if (!firstChild || !firstChild.attrs) {
                    newimages.push(newshapeProps);
                    return;
                }
                const moduleAttrs = newshapeProps.moduleJson && newshapeProps.moduleJson.attrs ? newshapeProps.moduleJson.attrs : null;
                if (!moduleAttrs) {
                    newimages.push(newshapeProps);
                    return;
                }
                if (firstChild.className === 'blenderRoom') {
                    moduleAttrs.analysisNotice = analysisNotice(newshapeProps.moduleJson, getReader(), previewContext);
                    moduleAttrs.roomSamples = roomSamples(moduleAttrs.dataKey, getReader(), alarmdata && alarmdata.data, previewContext);
                    newimages.push(newshapeProps);
                    return;
                }
                if (isLiveMetric(firstChild) && metricBindings(newshapeProps.moduleJson).length) {
                    newimages.push(renderLiveMetric(newshapeProps, getReader(), previewContext, resolveIndustrialWidgetPreview));
                    return;
                }
                if (firstChild.className !== 'thermalMap' && applyConnection(newshapeProps.moduleJson, previewContext.connection)) {
                    newimages.push(newshapeProps);
                    return;
                }
                if (firstChild.className === 'paoHtml') {
                    firstChild.attrs.bubbleAlarm = bubbleAlarm(moduleAttrs.dataKey, alarmdata && alarmdata.data, getAlarmMetricName);
                    newimages.push(newshapeProps);
                    return;
                }
                if (firstChild.className === 'thermalMap') {
                    moduleAttrs.thermalSamples = readSamples(moduleAttrs.dataKey || [], newCommandData);
                    applyConnection(newshapeProps.moduleJson, previewContext.connection);
                    newimages.push(newshapeProps);
                    return;
                }
                const dataKey = moduleAttrs.dataKey;// Comment translated to English.
                if (firstChild.className === 'Echart' && firstChild.attrs && firstChild.attrs.secondaryDataKey) {
                    const secBinding = firstChild.attrs.secondaryDataKey;
                    const secVal = readLocalField(secBinding, 'collectData');
                    if (secVal !== null && secVal !== undefined && String(secVal).trim() !== '') {
                        const secUnit = firstChild.attrs.secondaryUnit ? ` ${firstChild.attrs.secondaryUnit}` : '';
                        firstChild.attrs.subtitleText = `${secVal}${secUnit}`;
                    }
                }
                if (isIndustrialWidgetClass(firstChild.className)) {
                    if (firstChild.className === 'topoNode' && moduleAttrs.powerNode && moduleAttrs.powerNode.enabled) {
                        moduleAttrs.analysisNotice = analysisNotice(newshapeProps.moduleJson, getReader(), previewContext);
                        const read = analysisReader(getReader(), previewContext);
                        moduleAttrs.powerSamples = powerSamples(moduleAttrs.powerNode, read);
                        const value = b => read(b, moduleAttrs.powerNode.ttl || 120).raw;
                        newimages.push(resolveIndustrialWidgetPreview(newshapeProps, value, value));
                        return;
                    }
                    const cell = moduleAttrs.cellArray;
                    if (firstChild.className === 'cellArray' && cell && cell.comparison && cell.comparison.enabled) {
                        moduleAttrs.analysisNotice = analysisNotice(newshapeProps.moduleJson, getReader(), previewContext);
                        const read = analysisReader(getReader(), previewContext);
                        const ttl = batteryConfig(cell.comparison).ttl;
                        const alarms = batteryAlarmRows(alarmdata, previewContext);
                        const resolved = resolveIndustrialWidgetPreview(newshapeProps, b => read(b, ttl).raw, b => read(b, ttl).raw, alarms);
                        moduleAttrs.comparisonSamples = batterySampleSet(moduleAttrs.cellArray, read, alarms, currentHostNorm);
                        newimages.push(resolved);
                        return;
                    }
                    if (firstChild.className === 'leakRope' && moduleAttrs.leakRope && moduleAttrs.leakRope.alarmMode) {
                        const distance = (moduleAttrs.dataKey || []).find(b => b && b.ropeRole === 'distance');
                        const failed = previewContext.alarmUnavailable || (previewContext.connection && previewContext.connection.alarmFailed);
                        moduleAttrs.distanceAlarm = distance && !failed && alarmdata && Array.isArray(alarmdata.data)
                            ? alarmdata.data.some(v => sameId(v.DevId, distance.key) && getAlarmMetricName(v.TextMessage, v.TypeName) === distance.name)
                            : null;
                    }
                    const readFromField = (binding, fieldName) => {
                        if (!binding || typeof binding !== 'object') return null;
                        if (binding.sourceHost !== undefined && typeof previewContext.readerFor === 'function') {
                            const targetHost = safeNormalizeDataSourceHost(binding.sourceHost);
                            if (targetHost !== currentHostNorm) {
                                const remoteReader = previewContext.readerFor(targetHost);
                                if (!remoteReader) return null;
                                if (typeof remoteReader.readFromField === 'function') {
                                    return remoteReader.readFromField(binding, fieldName);
                                }
                                const sample = remoteReader(binding);
                                return sample ? (fieldName === 'rawCollectData' ? sample.raw : sample.value) : null;
                            }
                        }
                        return readLocalField(binding, fieldName);
                    };
                    const readBindingValue = (binding) => readFromField(binding, 'collectData');
                    const readRawBindingValue = (binding) => readFromField(binding, 'rawCollectData');
                    const readHistorySeries = (binding, range = 'hour') => {
                        if (!binding || typeof binding !== 'object') return [];
                        if (binding.sourceHost !== undefined && typeof previewContext.readerFor === 'function') {
                            const targetHost = safeNormalizeDataSourceHost(binding.sourceHost);
                            if (targetHost !== currentHostNorm) {
                                const remoteReader = previewContext.readerFor(targetHost);
                                return remoteReader && typeof remoteReader.readHistorySeries === 'function'
                                    ? remoteReader.readHistorySeries(binding, range)
                                    : [];
                            }
                        }
                        return readLocalHistorySeries(binding, range);
                    };
                    newimages.push(resolveIndustrialWidgetPreview(newshapeProps, readBindingValue, readRawBindingValue, alarmdata, readHistorySeries));
                    return;
                }
                if (firstChild.className === 'wetHtml' && firstChild.attrs.hoverOnly && Array.isArray(firstChild.attrs.rows)) {
                    firstChild.attrs.rows = firstChild.attrs.rows.map(row => {
                        const binding = (dataKey || []).find(item => item.rowId === row.id);
                        if (!binding || row.connection) return row;
                        const proxy = { moduleJson: { children: [{ className: 'Text', attrs: { text: row.value, fill: row.color } }] } };
                        const resolved = binding.parkey ? fetchparData(binding, proxy) : fetchData(binding, proxy);
                        return { ...row, value: resolved.moduleJson.children[0].attrs.text, color: resolved.moduleJson.children[0].attrs.fill };
                    });
                    newimages.push(newshapeProps);
                    return;
                }
                if (dataKey && dataKey.length > 0) {
                    const dataWhere = moduleAttrs.where;// Comment translated to English.
                    const moduleAttr = Array.isArray(moduleAttrs.moduleAttr) ? moduleAttrs.moduleAttr : [];
                    const dataArr = moduleAttr.find(v => v.attrGroupName === t('auto.k0601'));
                    if (!dataArr || !Array.isArray(dataArr.attrGroupContent) || !dataArr.attrGroupContent[0]) {
                        newimages.push(newshapeProps);
                        return;
                    }
                    const dataType = dataArr.attrGroupContent[0].attrCode;// Comment translated to English.
                    switch (dataType) {
                        case 'dataKey':// Comment translated to English.
                            if (dataKey.length > 1 && moduleAttrs.dataFormat && moduleAttrs.dataFormat.aggregateMode && moduleAttrs.dataFormat.aggregateMode !== 'single') {
                                const displayVals = dataKey.map((dk) => readLocalField(dk, 'collectData'));
                                const rawVals = dataKey.map((dk) => (dk && dk.parkey ? null : readLocalField(dk, 'rawCollectData')));
                                const agg = computeAggregateValue(displayVals, moduleAttrs.dataFormat.aggregateMode, moduleAttrs.dataFormat.countTarget, rawVals);
                                if (firstChild.className === 'Echart') {
                                    firstChild.attrs.data = agg;
                                } else {
                                    const fmt = formatDataTextValue(agg, moduleAttrs.dataFormat);
                                    firstChild.attrs.text = fmt.text;
                                    moduleAttrs.rawDataValue = agg;
                                    if (fmt.color) firstChild.attrs.fill = fmt.color;
                                }
                            } else if (dataKey[0].parkey) {// Comment translated to English.
                                newshapeProps = fetchparData(dataKey[0], newshapeProps, dataWhere);
                            } else {// Comment translated to English.
                                newshapeProps = fetchData(dataKey[0], newshapeProps, dataWhere);
                            }
                            newimages.push(JSON.parse(JSON.stringify(newshapeProps)));
                            break;
                        case 'eventKey':// Comment translated to English.
                            if (hasBindingLiveAlarm(dataKey, alarmdata)) {
                                newshapeProps.moduleJson.children[0].attrs.fill = '#ff2626';// Comment translated to English.
                            }
                            newimages.push(newshapeProps);
                            break;
                        case 'pageKey':// Comment translated to English.
                            newshapeProps.clickEvnt = dataKey;
                            delete (moduleAttrs.dataKey);
                            newimages.push(JSON.parse(JSON.stringify(newshapeProps)));
                            break;
                        case 'dataParamsKey':// Comment translated to English.
                            let type = dataKey[0].paramskey ? 'cusparam' : 'dev';
                            if (newshapeProps.moduleJson.children[0].className === 'Echart' && newshapeProps.moduleJson.children[0].attrs.cat === 'line') {
                                if (type === 'cusparam') {
                                    if (!historyparamdata || !Array.isArray(historyparamdata.data)) return false;
                                } else {
                                    if (!histroydata) return false;
                                }
                                let lineType = newshapeProps.moduleJson.children[0].attrs.dataType
                                let linedata = [];
                                let datatime = [];
                                let timeNum = 24;
                                let dayNum = 7;
                                switch (lineType) {
                                    case 'hour':
                                        dayNum = 0;
                                        break;
                                    case 'day':
                                        dayNum = 7;
                                        break;
                                    case 'month':
                                        dayNum = 30;
                                        break;
                                    default: break;
                                }
                                if (dayNum !== 0) {
                                    for (let index = 0; index < dayNum; index++) {
                                        datatime.push(getDateTime(new Date(new Date() - 1000 * 60 * 60 * 24 * (index + 1))))
                                    }
                                } else {
                                    for (let index = 0; index < timeNum; index++) {
                                        datatime.push(getDateTimeHour(new Date(new Date() - 1000 * 60 * 60 * (index + 1))) + t('auto.k0609'))
                                    }
                                }
                                datatime = datatime.reverse();
                                const historyDevMap = type === 'cusparam' ? null : getParsedHistory().byDevId;
                                dataKey.forEach((el, pointIdx) => {
                                    const chartAliases = newshapeProps.moduleJson.children[0].attrs.chartAliases;
                                    const defaultLineLabel = el.dev ? `${el.dev}=${el.name}` : el.name;
                                    let res = {
                                        data: []
                                    };
                                    if (type === 'cusparam') {
                                        res.data = historyparamdata.data.filter(v => v && sameId(v.ParamId, el.paramskey));
                                    } else {
                                        res.data = historyDevMap.get(normalizeValue(historyDeviceId(el))) || [];
                                    }
                                    let linethis = {
                                        "name": resolveChartPointLabel(el, pointIdx, defaultLineLabel, chartAliases),
                                        "data": [],
                                        "type": "line",
                                        "smooth": true
                                    };
                                    for (let index = 0; index < (dayNum === 0 ? timeNum : dayNum); index++) {
                                        linethis.data.push(0);
                                    }
                                    if (Array.isArray(res.data) && res.data.length > 0) {
                                        if (type !== 'cusparam') {
                                            datatime.forEach((y, x) => {
                                                if (dayNum !== 0) {
                                                    let findthis = res.data.filter(val => (
                                                        val && typeof val.create_time === 'string'
                                                        && val.create_time.split(' ')[0] === y
                                                        && hasOwnValue(val.collectData, el.name)
                                                    ));
                                                    if (findthis.length > 0) {
                                                        const nums = findthis
                                                            .map((vals) => parseFloat(stripUnitText(vals['collectData'][el.name])))
                                                            .filter((num) => Number.isFinite(num));
                                                        linethis.data[x] = nums.length > 0
                                                            ? (nums.reduce((acc, num) => acc + num, 0) / nums.length).toFixed(2)
                                                            : 0;
                                                    } else {
                                                        linethis.data[x] = 0;
                                                    }
                                                } else {
                                                    const hourKey = String(y).split(t('auto.k0609'))[0];
                                                    let findthis = res.data.findIndex(val => (
                                                        val && typeof val.create_time === 'string'
                                                        && val.create_time.split(':')[0] === hourKey
                                                        && hasOwnValue(val.collectData, el.name)
                                                    ));
                                                    if (findthis > -1) {
                                                        let findData = res.data[findthis]['collectData'][el.name];
                                                        let collectVal = stripUnitText(findData);
                                                        const parsedVal = parseFloat(collectVal);
                                                        linethis.data[x] = Number.isFinite(parsedVal) ? parsedVal : 0;
                                                    }
                                                }
                                            });
                                        } else {
                                            datatime.forEach((y, x) => {
                                                let findthis = -1;
                                                if (dayNum !== 0) {
                                                    findthis = res.data.findIndex(v => v && typeof v.Day === 'string' && v.Day.split(' ')[0] === y);
                                                } else {
                                                    const hourKey = String(y).split(t('auto.k0609'))[0];
                                                    findthis = res.data.findIndex(v => v && typeof v.Day === 'string' && v.Day.split(':')[0] === hourKey);
                                                }
                                                if (findthis > -1) {
                                                    const parsed = parseFloat(res.data[findthis].Result);
                                                    linethis.data[x] = Number.isFinite(parsed) ? parsed : 0;
                                                } else {
                                                    linethis.data[x] = 0;
                                                }
                                            });
                                        }
                                    }
                                    linedata.push(linethis);
                                });
                                newshapeProps.moduleJson.children[0].attrs.data = linedata;
                                newshapeProps.moduleJson.children[0].attrs.xdata = datatime;
                                newimages.push(newshapeProps);
                            }
                            if (newshapeProps.moduleJson.children[0].className === 'Echart' && newshapeProps.moduleJson.children[0].attrs.cat === 'bar') {
                                const chartAliases = newshapeProps.moduleJson.children[0].attrs.chartAliases;
                                const barEntries = [];
                                const issues = new Map();
                                const ttl = Number((moduleAttrs.connectionStyle || {}).timeout) || 120;
                                dataKey.forEach((element, pointIdx) => {
                                    if (!element || typeof element !== 'object') return;
                                    let val = null;
                                    let defaultLabel = element.dev ? element.dev + '-' + element.name : element.name;
                                    let issue = '';
                                    if (type === 'cusparam') {
                                        const row = paramById.get(normalizeValue(element.paramskey));
                                        if (row) val = parseFloat(row.Result);
                                    } else {
                                        issue = connectionIssue(previewContext.connection, element, 'bar', ttl);
                                        const devRows = commandByDevId.get(normalizeValue(element.devkey || element.key)) || [];
                                        const row = devRows.find(v => (!element.cmdtype || sameId(v.CommandType, element.cmdtype))
                                            && (!element.commandId || sameId(v.id, element.commandId))
                                            && hasOwnValue(v.collectData, element.name));
                                        if (row && row.DeviceName) defaultLabel = row.DeviceName + '-' + element.name;
                                        if (row && !issue) val = parseFloat(stripUnitText(row.collectData[element.name]));
                                    }
                                    const category = resolveChartPointLabel(element, pointIdx, defaultLabel, chartAliases);
                                    const status = Number.isFinite(val) ? null : notice(issue || 'missing', moduleAttrs.connectionStyle || {});
                                    if (status && (!issues.has(category) || issue === 'offline')) issues.set(category, status);
                                    barEntries.push({
                                        category,
                                        status,
                                        value: Number.isFinite(val) ? val : null,
                                        seriesName: element.seriesName || '',
                                    });
                                });
                                const grouped = buildGroupedBarSeriesData(barEntries, t('auto.k0601'));
                                firstChild.attrs.data = grouped.series;
                                firstChild.attrs.categoryNotices = [];
                                firstChild.attrs.xdata = grouped.categories.map((name, index) => {
                                    // Flat series may contain identical point names on different devices.
                                    const state = grouped.isGrouped ? issues.get(name) : barEntries[index].status;
                                    if (!state) return name;
                                    const value = name + ' [' + state.label + ']';
                                    firstChild.attrs.categoryNotices.push({ value, color: state.color });
                                    return value;
                                });
                                newimages.push(newshapeProps);
                            }
                            break;
                        case 'dataDevKey':// Comment translated to English.
                            let element = dataKey[0];
                            let res = {
                                data: commandByDevId.get(normalizeValue(element.key)) || []
                            };
                            res.data = (commandByDevId.get(normalizeValue(element.key)) || []);
                            if (res.data) {
                                // Comment translated to English.
                                if (newshapeProps.moduleJson.children[0].className === 'wetHtml') {// Comment translated to English.
                                    let findthis = res.data.findIndex(val => hasOwnValue(val.collectData, t('auto.k0610')) && hasOwnValue(val.collectData, t('auto.k0611')));
                                    let srcalarmwen = [];
                                    let srcalarmwet = [];
                                    if (alarmdata && alarmdata.data) {
                                        srcalarmwen = alarmdata.data.filter(v => sameId(v.DevId, element.key) && getAlarmMetricName(v.TextMessage, v.TypeName) === t('auto.k0610')); // Comment translated to English.
                                        srcalarmwet = alarmdata.data.filter(v => sameId(v.DevId, element.key) && getAlarmMetricName(v.TextMessage, v.TypeName) === t('auto.k0611')); // Comment translated to English.
                                    }
                                    if (findthis > -1) {
                                        let findData = res.data[findthis]['collectData'];
                                        let collectwenVal = stripUnitText(findData[t('auto.k0610')]);
                                        let collectwetVal = stripUnitText(findData[t('auto.k0611')]);
                                        newshapeProps.moduleJson.children[0].attrs.dataWen = parseFloat(collectwenVal);
                                        newshapeProps.moduleJson.children[0].attrs.dataWet = parseFloat(collectwetVal);
                                        if (srcalarmwen.length !== 0) newshapeProps.moduleJson.children[0].attrs.fill1 = '#ff2626';
                                        if (srcalarmwet.length !== 0) newshapeProps.moduleJson.children[0].attrs.fill2 = '#ff2626';
                                    } else {
                                        newshapeProps.moduleJson.children[0].attrs.dataWen = 0;
                                        newshapeProps.moduleJson.children[0].attrs.dataWet = 0;
                                        if (srcalarmwen.length !== 0) newshapeProps.moduleJson.children[0].attrs.fill1 = '#ff2626';
                                        if (srcalarmwet.length !== 0) newshapeProps.moduleJson.children[0].attrs.fill2 = '#ff2626';
                                    }
                                }
                                // Comment translated to English.
                                if (newshapeProps.moduleJson.children[0].className === 'paraHtml') {// Comment translated to English.
                                    // Comment translated to English.
                                    if (newshapeProps.moduleJson.children[0].attrs.datadata) {
                                        let finddata = res.data.find(v => v.CommandDesc === newshapeProps.moduleJson.children[0].attrs.datadata);
                                        let finddata2 = res.data.find(v => v.CommandDesc === newshapeProps.moduleJson.children[0].attrs.statedata);
                                        let finddata3 = res.data.find(v => v.CommandDesc === newshapeProps.moduleJson.children[0].attrs.alarmdata);
                                        if (finddata) {
                                            let resArr = finddata['collectData'];
                                            let data = [];
                                            if (resArr) {
                                                for (let key in resArr) {
                                                    let valueText = normalizeValue(resArr[key]);
                                                    let newvalue = stripUnitText(valueText);
                                                    let newunit = valueText.indexOf('(') > -1 ? valueText.split('(')[1].split(')')[0] : '';
                                                    data.push({
                                                        "name": key, "value": newvalue, "unit": newunit
                                                    })
                                                }
                                            }
                                            newshapeProps.moduleJson.children[0].attrs.data1 = data;
                                        } else {
                                            newshapeProps.moduleJson.children[0].attrs.data1 = [];
                                        }
                                        if (finddata2) {
                                            let resArr = finddata2['collectData'];
                                            let data = [];
                                            if (resArr) {
                                                for (let key in resArr) {
                                                    let newvalue = stripUnitText(resArr[key]);
                                                    data.push({
                                                        "name": key, "value": newvalue
                                                    })
                                                }
                                            }
                                            newshapeProps.moduleJson.children[0].attrs.data2 = data;
                                        } else {
                                            newshapeProps.moduleJson.children[0].attrs.data2 = [];
                                        }
                                        if (finddata3) {
                                            // console.log(finddata3)
                                            let resArr = finddata3['collectData'];
                                            let data = [];
                                            // console.log(resArr)
                                            if (resArr) {
                                                for (let key in resArr) {
                                                    let newvalue = stripUnitText(resArr[key]);
                                                    data.push({
                                                        "name": key, "value": newvalue
                                                    })
                                                }
                                            }
                                            // console.log(data)
                                            newshapeProps.moduleJson.children[0].attrs.data3 = data;
                                        } else {
                                            newshapeProps.moduleJson.children[0].attrs.data3 = [];
                                        }
                                    }
                                }
                            }
                            newimages.push(newshapeProps);
                            break;
                        default: break;
                    }
                } else {
                    if (newshapeProps.moduleJson.children[0].className === 'alarmList') {// Comment translated to English.
                        const related = moduleAttrs.alarmCorrelation && moduleAttrs.alarmCorrelation.enabled;
                        if (related) {
                            firstChild.attrs.alarmUnavailable = !!previewContext.alarmUnavailable ||
                                !!(previewContext.connection && previewContext.connection.alarmFailed) || !alarmdata || !Array.isArray(alarmdata.data);
                        }
                        if (alarmdata && Array.isArray(alarmdata.data)) {
                            // The same response can feed both the original list and a correlated view.
                            const rows = alarmdata.data.filter(Boolean).map(row => ({ ...row }));
                            rows.forEach(element => {
                                const rawLevel = (
                                    element.AlarmLevel !== undefined ? element.AlarmLevel
                                        : (element.alarmLevel !== undefined ? element.alarmLevel : element.level)
                                );
                                const levelMeta = resolveAlarmLevelMeta(rawLevel);
                                element.colorName = levelMeta.colorName;
                                if (levelMeta.levelName) element.LevelName = levelMeta.levelName;
                                element.AlarmName = related ? element.AlarmName || element.TypeName : element.TypeName;
                                element.AlarmTime = related ? element.AlarmTime || element.create_time : element.update_time;
                                if (element.TextMessage) {// Comment translated to English.
                                    let msgArr = element.TextMessage.split(',');
                                    if (msgArr[2]) element.AlarmName = msgArr[2];
                                    if (msgArr[4] && element.create_time) {
                                        let dealAlarmTime = msgArr[4].replace(t('auto.k0607'), '-').replace(t('auto.k0608'), ' ');
                                        element.AlarmTime = element.create_time.split('-')[0] + '-' + dealAlarmTime;
                                    }
                                }
                            });
                            newshapeProps.moduleJson.children[0].attrs.data = rows;
                        } else {
                            newshapeProps.moduleJson.children[0].attrs.data = [];
                        }
                        // console.log(newshapeProps)
                        newimages.push(newshapeProps);
                    } else if (newshapeProps.moduleJson.children[0].attrs.name === 'ipImage') {// Comment translated to English.
                        let srcalarm = [];
                        let ipArr = normalizeValue(newshapeProps.moduleJson.children[0].attrs.ipKey).split(',').filter(v => normalizeValue(v));
                        if (alarmdata && alarmdata.data) {// Comment translated to English.
                            srcalarm = alarmdata.data.filter(item => {
                                const ipWithPort = `${item.DeviceIP}:${item.DevicePort}`;
                                const ipOnly = item.DeviceIP;

                                return ipArr.some(pattern => {
                                    // Comment translated to English.
                                    if (pattern.includes(':')) {
                                        return pattern === ipWithPort;
                                    } else {
                                        // Comment translated to English.
                                        return pattern === ipOnly;
                                    }
                                });
                            })
                            console.log(t('auto.k0612'))
                            console.log(srcalarm)
                        }
                        if (srcalarm.length !== 0) {
                            newshapeProps.moduleJson.children[0].attrs.haveAlarm = '1';
                        } else {
                            newshapeProps.moduleJson.children[0].attrs.haveAlarm = '0';
                        }
                        newimages.push(newshapeProps);
                    } else {
                        newimages.push(newshapeProps);
                    }
                }
            }
        })
        // Comment translated to English.
        // console.log(newimages)
        return newimages;
    }
}
