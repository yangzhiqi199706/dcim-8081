import { createMetricReader, isLiveMetric, metricBindings, renderLiveMetric } from './liveMetrics';
import { safeNormalizeDataSourceHost } from '../Assets/dataSource';
import { bubbleAlarm } from './bubble';
import { applyConnection, connectionIssue } from './deviceConnection';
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
        const foundIndex = normalizedItems.findIndex(value => (
            normalizeValue(value.ProtocolCode) === normalizedItem.ProtocolCode
            && normalizeValue(value.comType) === normalizedItem.comType
            && normalizeValue(value.keyName) === normalizedItem.keyName
        ));
        if (foundIndex === -1) {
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

        // Comment translated to English.
        const dealProcotol = () => {
            // let startviewTime = new Date().getTime();
            let resArr = [];
            let protocolList = [];
            if (Array.isArray(procotol && procotol.data)) {
                protocolList = procotol.data;
            } else if (procotol && procotol.data && typeof procotol.data === 'object') {
                protocolList = [procotol.data];
            } else if (procotol && typeof procotol.data === 'string') {
                let rawData = procotol.data.trim();
                if (rawData && (rawData[0] === '{' || rawData[0] === '[')) {
                    try {
                        let parsedData = JSON.parse(rawData);
                        protocolList = Array.isArray(parsedData) ? parsedData : [parsedData];
                    } catch (error) {
                        protocolList = [procotol];
                    }
                } else {
                    protocolList = [procotol];
                }
            } else if (procotol) {
                protocolList = [procotol];
            }

            const pushProtocolItem = (item) => {
                if (!item || !item.ProtocolCode || !item.comType || !item.keyName || !Array.isArray(item.keyDesc) || item.keyDesc.length === 0) {
                    return;
                }
                item.ProtocolCode = normalizeValue(item.ProtocolCode);
                item.comType = normalizeValue(item.comType);
                item.keyName = normalizeValue(item.keyName);
                item.keyDesc = item.keyDesc.map(v => normalizeValue(v)).filter(v => v && v.indexOf('=') > -1);
                if (!item.ProtocolCode || !item.comType || !item.keyName || item.keyDesc.length === 0) {
                    return;
                }
                let findIndex = resArr.findIndex(v => normalizeValue(v.ProtocolCode) === item.ProtocolCode && normalizeValue(v.comType) === item.comType && normalizeValue(v.keyName) === item.keyName);
                if (findIndex === -1) {
                    resArr.push(item);
                } else {
                    resArr[findIndex] = item;
                }
            }

            const parseV2Protocol = (protocolObj, fallbackCode = '') => {
                if (!protocolObj || !Array.isArray(protocolObj.parseModels)) return;
                let protocolCode = fallbackCode || (protocolObj.protocolMeta && protocolObj.protocolMeta.ProtocolCode) || protocolObj.ProtocolCode || '';
                protocolObj.parseModels.forEach((model) => {
                    if (!model) return;
                    let type = model.CommandType ? model.CommandType.toString() : '';
                    let params = Array.isArray(model.Params) ? model.Params : [];
                    params.forEach((param) => {
                        if (!param) return;
                        let keyName = normalizeValue(param.AlarmKey || param.ParamName || '');
                        if (!keyName) return;
                        let dataType = normalizeValue(param.DataType);
                        let rawDesc = '';
                        if (typeof param.Unit === 'string' && param.Unit.indexOf('=') > -1) {
                            rawDesc = param.Unit;
                        } else if (typeof param.DataList === 'string' && param.DataList.indexOf('=') > -1) {
                            rawDesc = param.DataList;
                        }
                        rawDesc = normalizeValue(rawDesc).replace(/\\\//g, '/');
                        let descArr = rawDesc ? rawDesc.split('/').map(v => normalizeValue(v)).filter(v => v && v.indexOf('=') > -1) : [];
                        pushProtocolItem({
                            'ProtocolCode': protocolCode,
                            'comType': type,
                            'keyName': keyName,
                            'keyDesc': descArr,
                            'dataType': dataType
                        })
                    })
                })
            }

            const tryParseV2Protocol = (rawProtocol, fallbackCode = '') => {
                if (!rawProtocol) return false;
                if (Array.isArray(rawProtocol)) {
                    let matched = false;
                    rawProtocol.forEach((it) => {
                        if (it && Array.isArray(it.parseModels)) {
                            parseV2Protocol(it, fallbackCode);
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
                    let text = rawProtocol.trim();
                    if (!text || (text[0] !== '{' && text[0] !== '[')) return false;
                    try {
                        let parsed = JSON.parse(text);
                        return tryParseV2Protocol(parsed, fallbackCode);
                    } catch (error) {
                        return false;
                    }
                }
                return false;
            }

            protocolList.forEach((value) => {
                if (!value) return;
                let fallbackCode = value.ProtocolCode || '';

                // New protocol format: { version:2, protocolMeta, parseModels }
                if (tryParseV2Protocol(value, fallbackCode)) {
                    return;
                }
                // New protocol format in ProtocolJson (json string/object)
                if (tryParseV2Protocol(value.ProtocolJson, fallbackCode)) {
                    return;
                }
                // Some services put the v2 protocol JSON inside ProtocolData.
                if (tryParseV2Protocol(value.ProtocolData, fallbackCode)) {
                    return;
                }
                let ProtocolData = value.ProtocolData;// Comment translated to English.
                if (!ProtocolData) return;

                let proArr = [];
                if (typeof ProtocolData === 'string' && ProtocolData.indexOf('|') > -1) {
                    proArr = ProtocolData.split('|');// Comment translated to English.
                } else {
                    proArr.push(ProtocolData)
                }

                // Comment translated to English.
                proArr.forEach((val) => {
                    if (!val || typeof val !== 'string') {// Comment translated to English.
                        return true;
                    }
                    let commandOne = val.split('&');// Comment translated to English.
                    if (commandOne.length < 3 || !commandOne[1] || !commandOne[2]) return true;
                    let type = commandOne[0];//B1
                    let dealType = commandOne[1].indexOf('<') > -1 ? commandOne[1].split('<')[0] : commandOne[1];//4 or 4<0-13>
                    let paramArr = commandOne[2].split(':');// Comment translated to English.
                    let dealNum = 3;// Comment translated to English.
                    switch (dealType) {
                        // case '1':
                        // case '6':
                        // case '7':
                        // case '9':
                        //     dealNum = 3;
                        //     break;
                        case '2':
                        case '4':
                            dealNum = 2;
                            break;
                        case '3':
                        case '5':
                        case '8':
                            dealNum = 4;
                            break;
                        default: dealNum = 3; break;
                    }
                    paramArr.forEach((y) => {// Comment translated to English.
                        if (y) {
                            let paramOneArr = y.split(',');
                            let descArr = [];
                            let datatype = paramOneArr.length > 0 ? normalizeValue(paramOneArr[paramOneArr.length - 1]) : '';// Comment translated to English.
                            if (paramOneArr[dealNum] && paramOneArr[dealNum].indexOf('/') > -1) {
                                descArr = paramOneArr[dealNum].split('/').map(v => normalizeValue(v)).filter(v => v && v.indexOf('=') > -1);
                                pushProtocolItem({
                                    'ProtocolCode': normalizeValue(value.ProtocolCode),
                                    'comType': normalizeValue(type),// Comment translated to English.
                                    'keyName': normalizeValue(paramOneArr[1]),// Comment translated to English.
                                    'keyDesc': descArr,// Comment translated to English.
                                    'dataType': datatype// Comment translated to English.
                                })
                            }
                        }
                    })
                })
            })
            // localStorage.setItem('proctol',JSON.stringify(resArr));
            // let endviewTime = new Date().getTime();
            // Comment translated to English.
            return resArr;
        }

        let newProcotol = normalizedProtocol || dealProcotol();// Comment translated to English.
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
            if (String(type) === '3') {
                return setDataNewVal('3', '', jsonarr, val.DevID);
            } else {
                if (val.Data) {// Comment translated to English.
                    return setDataNewVal(val.CommandType, '', jsonarr, val.DevID);
                } else {// Comment translated to English.
                    return setDataNewVal(val.CommandType, val.ProtocolCode, jsonarr);
                }
            }
        }

        const setDataNewVal = (CommandType, ProtocolCode, jsonarr, DevID = '') => {
            jsonarr = toObjectRecord(jsonarr);
            if (String(CommandType) === '3') {
                const snmpRows = snmplist && Array.isArray(snmplist.data) ? snmplist.data : [];
                if (snmpRows.length > 0) {
                    for (let key in jsonarr) {
                        let findtxtArr = DevID
                            ? (snmpRows.find((v) => v && sameId(v.DevID !== undefined ? v.DevID : v.DevId, DevID) && v.OIDName === key)
                                || snmpRows.find((v) => v && v.OIDName === key))
                            : snmpRows.find((v) => v && v.OIDName === key);
                        if (findtxtArr) {
                            if (findtxtArr.DataList && findtxtArr.DataList.indexOf('/') > -1) {
                                let descOneArr = findtxtArr.DataList.split('/');
                                let findtxt = descOneArr.find(v => parseFloat(v.split('=')[0]) === parseFloat(jsonarr[key]));
                                if (findtxt) {
                                    let desc = findtxt.split('=')[1];
                                    jsonarr[key] = desc;
                                }
                            }
                        }
                    }
                }
            } else {
                if (DevID) {
                    const mappedCode = protocolCodeByDevId.get(normalizeValue(DevID));
                    if (mappedCode !== undefined) ProtocolCode = mappedCode;
                }
                for (let key in jsonarr) {
                    let findtxtArr = getProcotol(CommandType, ProtocolCode, key);
                    if (findtxtArr) {
                        let findtxt = '';
                        let valueStr = normalizeValue(jsonarr[key]);
                        if (Array.isArray(findtxtArr.keyDesc)) {
                            // Enum values like 011/010 should match by string first.
                            findtxt = findtxtArr.keyDesc.find(v => normalizeValue(v.split('=')[0]) === valueStr);
                        }
                        if (!findtxt && findtxtArr.dataType !== '3' && Array.isArray(findtxtArr.keyDesc)) {
                            let valueNum = parseFloat(valueStr);
                            if (!Number.isNaN(valueNum)) {
                                findtxt = findtxtArr.keyDesc.find(v => {
                                    let keyNum = parseFloat(normalizeValue(v.split('=')[0]));
                                    return !Number.isNaN(keyNum) && keyNum === valueNum;
                                });
                            }
                        }
                        if (findtxt) {
                            let desc = findtxt.split('=')[1];
                            jsonarr[key] = desc;
                        }
                    }
                }
            }

            return jsonarr;
        }

        const getProcotol = (recvType, ProtocolCode, keyName) => {
            if (!newProcotol) return false;
            let findkey = newProcotol.find(v => normalizeValue(v.ProtocolCode) === normalizeValue(ProtocolCode) && normalizeValue(v.comType) === normalizeValue(recvType) && normalizeValue(v.keyName) === normalizeValue(keyName));
            return findkey;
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
                lastReceiveRefs[idx] = value ? value.LastReceiveData : undefined;
                dataStrRefs[idx] = value ? value.Data : undefined;
                if (!value || typeof value !== 'object') return value;
                const rawCollectData = parseRawParamObject(value);
                const collectData = dealParam(value, value.CommandType, rawCollectData);
                const cloned = {
                    ...value,
                    rawCollectData,
                    collectData,
                };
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
            const byDevId = new Map();
            const rows = histroydata.data.map((value) => {
                if (!value || typeof value !== 'object') return value;
                const cmdType = value.CommandType !== undefined && value.CommandType !== ''
                    ? value.CommandType
                    : (value.CommType !== undefined ? value.CommType : '');
                const rawCollectData = parseRawParamObject(value);
                const collectData = dealParam(value, cmdType === '0' ? '3' : cmdType, rawCollectData);
                const cloned = {
                    ...value,
                    rawCollectData,
                    collectData,
                };
                const devKey = normalizeValue(cloned.DevID);
                if (devKey) {
                    if (!byDevId.has(devKey)) byDevId.set(devKey, []);
                    byDevId.get(devKey).push(cloned);
                }
                return cloned;
            });
            const result = { rows, byDevId };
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
        // console.log(newHistoryData)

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

        const readLocalHistorySeries = (binding, range = 'hour') => {
            if (!binding || typeof binding !== 'object') return [];
            const normalizedRange = range === 'day' || range === 'month' ? range : 'hour';
            const nowMs = Number.isFinite(previewContext.now) ? previewContext.now : Date.now();
            const windowMs = normalizedRange === 'month'
                ? 30 * 86400000
                : (normalizedRange === 'day' ? 7 * 86400000 : 24 * 3600000);
            const allSamples = [];

            const paramId = binding.paramskey !== undefined ? binding.paramskey : binding.parkey;
            if (paramId !== undefined && paramId !== null && String(paramId).trim() !== '') {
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
                const devId = binding.key !== undefined ? binding.key : binding.devkey;
                const metricName = binding.name;
                if (devId === undefined || devId === null || !metricName) return [];
                const devRows = getParsedHistory().byDevId.get(normalizeValue(devId)) || [];
                if (devRows.length === 0) return [];
                const wantedCmd = normalizeValue(binding.cmdtype);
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

            if (allSamples.length === 0) return [];
            allSamples.sort((a, b) => a.ts - b.ts);
            const lowerBound = nowMs - windowMs - (normalizedRange === 'hour' ? 3600000 : 0);
            const upperBound = nowMs + 2 * 3600000;
            let windowed = allSamples.filter((s) => s.ts >= lowerBound && s.ts <= upperBound);
            if (windowed.length === 0) {
                const latestTs = allSamples[allSamples.length - 1].ts;
                windowed = allSamples.filter((s) => s.ts >= latestTs - windowMs);
            }
            if (windowed.length === 0) return [];

            if (normalizedRange === 'hour') {
                const hourly = aggregateSamplesIntoBuckets(windowed, 'hour', 24);
                if (hourly.length >= 4 || windowed.length < 2) return hourly;
                return aggregateSamplesIntoBuckets(windowed, 'tenMin', 24);
            }
            const maxDays = normalizedRange === 'month' ? 30 : 7;
            const daily = aggregateSamplesIntoBuckets(windowed, 'day', maxDays);
            if (daily.length >= 2 || windowed.length < 2) return daily;
            return aggregateSamplesIntoBuckets(windowed, 'hour', 24);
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
                                        res.data = historyDevMap.get(normalizeValue(el.devkey)) || [];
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
                                    if (!Number.isFinite(val)) issues.set(category, t('connection.' + (issue || 'missing')));
                                    barEntries.push({
                                        category,
                                        value: Number.isFinite(val) ? val : null,
                                        seriesName: element.seriesName || '',
                                    });
                                });
                                const grouped = buildGroupedBarSeriesData(barEntries, t('auto.k0601'));
                                firstChild.attrs.data = grouped.series;
                                firstChild.attrs.xdata = grouped.categories.map(name =>
                                    issues.has(name) ? name + ' [' + issues.get(name) + ']' : name);
                                newimages.push(newshapeProps);
                            }
                            break;
                        case 'dataDevKey':// Comment translated to English.
                            let element = dataKey[0];
                            let res = {
                                data: commandByDevId.get(normalizeValue(element.key)) || []
                            };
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
                        if (alarmdata && alarmdata.data) {
                            // Comment translated to English.
                            alarmdata.data.forEach(element => {
                                const rawLevel = (
                                    element.AlarmLevel !== undefined ? element.AlarmLevel
                                        : (element.alarmLevel !== undefined ? element.alarmLevel : element.level)
                                );
                                const levelMeta = resolveAlarmLevelMeta(rawLevel);
                                element.colorName = levelMeta.colorName;
                                if (levelMeta.levelName) element.LevelName = levelMeta.levelName;
                                element.AlarmName = element.TypeName;
                                element.AlarmTime = element.update_time;
                                if (element.TextMessage) {// Comment translated to English.
                                    let msgArr = element.TextMessage.split(',');
                                    if (msgArr[2]) element.AlarmName = msgArr[2];
                                    if (msgArr[4] && element.create_time) {
                                        let dealAlarmTime = msgArr[4].replace(t('auto.k0607'), '-').replace(t('auto.k0608'), ' ');
                                        element.AlarmTime = element.create_time.split('-')[0] + '-' + dealAlarmTime;
                                    }
                                }
                            });
                            newshapeProps.moduleJson.children[0].attrs.data = alarmdata.data;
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
