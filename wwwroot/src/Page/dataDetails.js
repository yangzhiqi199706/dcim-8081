import { normalizeDataSourceHost } from '../Assets/dataSource';
import { getAlarmMetricName, normalizeProtocol } from './PreviewDeal';
import { alarmDeviceId, hasBindingLiveAlarm } from './alarmListScope';

const text = value => value == null ? '' : String(value);
const list = value => Array.isArray(value) ? value.filter(Boolean) : [];
const unique = (items, identity) => Array.from(new Map(items.map(item => [identity(item), item])).values());

export const parseDetailTimestamp = value => {
    if (value == null || value === '' || /^0{4}-/.test(String(value))) return null;
    const numeric = typeof value === 'number' || /^\d+(\.\d+)?$/.test(String(value)) ? Number(value) : null;
    const timestamp = numeric !== null ? numeric < 1e12 ? numeric * 1000 : numeric
        : Date.parse(String(value).trim().replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T'));
    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null;
};

// Command polling time advances independently of the history storage interval.
const dataTimestamp = (record, commandRecord = false) => ['LastReceiveTime', ...(commandRecord ? ['LastCommandTime'] : []), 'LastValueSaveTime', 'DataTimestamp', 'DataTime']
    .map(key => parseDetailTimestamp(record && record[key])).find(value => value !== null) || null;

export const isDetailRowStale = (row, now = Date.now(), staleAfterMs = 300000) => {
    const timestamp = row.updatedAt;
    return Number.isFinite(timestamp) && timestamp > 0 && timestamp <= now && now - timestamp >= staleAfterMs;
};

export const detailDeviceKey = device => JSON.stringify([device.sourceHost || '', text(device.id)]);
export const detailParameterKey = parameter => JSON.stringify([
    parameter.sourceHost || '', parameter.kind, text(parameter.deviceId), text(parameter.paramId), parameter.name, text(parameter.cmdtype),
]);

const normalizeDevice = device => {
    if (!device || device.id == null || text(device.id) === '') return null;
    try {
        return { id: text(device.id), name: text(device.name || device.DeviceName || device.id), sourceHost: normalizeDataSourceHost(device.sourceHost) };
    } catch (error) { return null; }
};

const normalizeParameter = parameter => {
    if (!parameter || !text(parameter.name).trim()) return null;
    try {
        const sourceHost = normalizeDataSourceHost(parameter.sourceHost);
        if (parameter.kind === 'custom' && parameter.paramId != null && text(parameter.paramId) !== '') {
            return { kind: 'custom', paramId: text(parameter.paramId), name: text(parameter.name), sourceHost };
        }
        if (parameter.kind === 'device' && parameter.deviceId != null && text(parameter.deviceId) !== '') {
            return {
                kind: 'device', deviceId: text(parameter.deviceId), deviceName: text(parameter.deviceName || parameter.deviceId),
                name: text(parameter.name), cmdtype: text(parameter.cmdtype), sourceHost,
            };
        }
    } catch (error) { return null; }
    return null;
};

export const normalizeDetailConfig = (config, sourceHostOverride = '') => {
    const value = config && typeof config === 'object' ? config : {};
    const override = sourceHostOverride ? normalizeDataSourceHost(sourceHostOverride) : '';
    const withSource = item => override ? { ...item, sourceHost: override } : item;
    const seenGroupIds = new Set();
    return {
        mode: value.mode === 'parameters' ? 'parameters' : 'devices',
        devices: unique(list(value.devices).map(withSource).map(normalizeDevice).filter(Boolean), detailDeviceKey),
        groups: list(value.groups).map((group, index) => {
            let id = text(group.id) || `group-${index + 1}`;
            while (seenGroupIds.has(id)) id += '-copy';
            seenGroupIds.add(id);
            return { id, name: text(group.name), parameters: unique(list(group.parameters).map(withSource).map(normalizeParameter).filter(Boolean), detailParameterKey) };
        }),
    };
};

export const validateDetailConfig = config => {
    const value = normalizeDetailConfig(config);
    if (value.mode === 'devices') return value.devices.length ? '' : 'dataDetails.selectDeviceRequired';
    return !value.groups.length || value.groups.some(group => !group.name.trim() || !group.parameters.length)
        ? 'dataDetails.groupRequired' : '';
};

const parseData = value => {
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return {};
    let parsed;
    try { parsed = JSON.parse(value); } catch (error) {
        try { parsed = JSON.parse(value.replace(/'/g, '"')); } catch (legacyError) { return {}; }
    }
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
};

const getPackets = (device, commands = []) => {
    const packets = new Map();
    const savePacket = (data, cmdtype, protocolCode, updatedAt) => {
        const values = parseData(data);
        if (!values || typeof values !== 'object' || Array.isArray(values)) return;
        const key = text(cmdtype);
        const previous = packets.get(key);
        const updatedAtByName = { ...(previous && previous.updatedAtByName) };
        Object.keys(values).forEach(name => { updatedAtByName[name] = updatedAt; });
        packets.set(key, { cmdtype: key, protocolCode: protocolCode || (previous && previous.protocolCode) || device.ProtocolCode, updatedAtByName,
            values: { ...(previous && previous.values), ...values } });
    };
    const catalogPackets = list(device.DeviceLastDataArr);
    if (catalogPackets.length) catalogPackets.forEach(packet => savePacket(
        packet.data !== undefined ? packet.data : packet.Data,
        packet.cmdType !== undefined ? packet.cmdType : packet.CmdType,
        packet.ProtocolCode,
        dataTimestamp(packet, true),
    ));
    else savePacket(device.DeviceLastData, '', device.ProtocolCode, dataTimestamp(device));
    const realtime = list(commands).filter(command => text(command.DevID) === text(device.id));
    realtime.forEach(command => {
        const raw = command.LastReceiveData || command.Data;
        const refreshed = parseData(raw);
        // Remove only refreshed keys from the unidentified legacy aggregate.
        if (!catalogPackets.length && text(command.CommandType) && packets.has('')) {
            Object.keys(refreshed || {}).forEach(name => { delete packets.get('').values[name]; });
        }
        savePacket(raw, command.CommandType, command.ProtocolCode, dataTimestamp(command, true));
    });
    return Array.from(packets.values());
};

const splitValue = (value, unit = '') => {
    if (value === undefined || value === null || value === '') return { value: '--', unit: text(unit), available: false };
    const raw = typeof value === 'object' ? JSON.stringify(value) : text(value);
    const match = raw.match(/^(.*?)\s*[(\uff08]([^()\uff08\uff09]+)[)\uff09]\s*$/);
    return { value: match ? match[1].trim() : raw, unit: text(unit) || (match ? match[2] : ''), available: true };
};

const normalizeEnumNumber = value => {
    const match = text(value).trim().match(/^([+-]?)(\d+)(?:\.(\d*))?$/);
    if (!match) return null;
    // Normalize decimal text without rounding large integers or fractional codes.
    const integer = match[2].replace(/^0+(?=\d)/, '');
    const fraction = (match[3] || '').replace(/0+$/, '');
    const sign = match[1] === '-' && (integer !== '0' || fraction) ? '-' : '';
    return sign + integer + (fraction ? '.' + fraction : '');
};

const decodeEnum = (value, descriptions, numeric = false) => {
    const options = list(descriptions).filter(item => typeof item === 'string' && item.indexOf('=') > 0);
    let option = options.find(item => text(item).split('=')[0].trim() === text(value).trim());
    if (!option && numeric) {
        const number = normalizeEnumNumber(value);
        if (number !== null) option = options.find(item => normalizeEnumNumber(item.split('=')[0]) === number);
    }
    return option ? text(option).slice(text(option).indexOf('=') + 1) : value;
};

const getProtocolUnits = protocol => {
    const units = new Map();
    list(protocol && protocol.data).forEach(record => {
        const raw = record.parseModels ? record : parseData(record.ProtocolJson || record.ProtocolData);
        const code = record.ProtocolCode || (raw.protocolMeta && raw.protocolMeta.ProtocolCode) || raw.ProtocolCode;
        list(raw.parseModels).forEach(model => list(model.Params).forEach(parameter => {
            if (typeof parameter.Unit === 'string' && !parameter.Unit.includes('=')) {
                units.set(JSON.stringify([text(code), text(model.CommandType), parameter.AlarmKey || parameter.ParamName]), parameter.Unit);
            }
        }));
    });
    return units;
};

const getProtocolParamMeta = protocol => {
    const metaMap = new Map();
    list(protocol && protocol.data).forEach(record => {
        const raw = record.parseModels ? record : parseData(record.ProtocolJson || record.ProtocolData);
        const code = record.ProtocolCode || (raw.protocolMeta && raw.protocolMeta.ProtocolCode) || raw.ProtocolCode;
        list(raw.parseModels).forEach(model => list(model.Params).forEach(parameter => {
            if (!parameter) return;
            const keyName = text(parameter.AlarmKey || parameter.ParamName).trim();
            if (!keyName) return;
            const rawUnit = typeof parameter.Unit === 'string' ? parameter.Unit.trim() : '';
            const rawList = typeof parameter.DataList === 'string' ? parameter.DataList.trim() : '';
            const hasEnum = rawUnit.indexOf('=') > 0 || rawList.indexOf('=') > 0;
            const cleanUnit = hasEnum ? '' : rawUnit;
            const dt = text(parameter.DataType).trim();
            metaMap.set(JSON.stringify([text(code), text(model.CommandType), keyName]), {
                dataType: dt,
                hasEnum,
                unit: cleanUnit,
            });
        }));
    });
    return metaMap;
};

const resolveDetailProtocolRole = ({ rawDataType = '', hasEnumScript = false, unit = '', hasProtocolDef = false }) => {
    const dt = text(rawDataType).trim();
    const cleanUnit = text(unit).trim();
    if (hasEnumScript) return { isEnum: true, isAnalog: false };
    if (dt === '\u679a\u4e3e' || /^enum$/i.test(dt)) {
        return cleanUnit ? { isEnum: false, isAnalog: true } : { isEnum: true, isAnalog: false };
    }
    if (dt === '\u6a21\u62df\u91cf' || /^analog$/i.test(dt) || Boolean(cleanUnit) || hasProtocolDef) {
        return { isEnum: false, isAnalog: true };
    }
    return { isEnum: false, isAnalog: false };
};

export const getDeviceDetailRows = (device, context = {}) => {
    if (!device) return [];
    const protocols = context.normalizedProtocol || normalizeProtocol(context.protocol || { data: [] });
    const protocolUnits = context.protocolUnits || getProtocolUnits(context.protocol);
    const protocolParamMeta = context.protocolParamMeta || getProtocolParamMeta(context.protocol);
    const snmpRows = list(context.snmp);
    const devIdTrimmed = text(device.id).trim();
    const rows = [];
    getPackets(device, context.commands).forEach(packet => {
        Object.keys(packet.values).forEach(name => {
            const metricName = text(name).trim();
            const description = protocols.find(item => text(item.ProtocolCode) === text(packet.protocolCode)
                && text(item.comType) === packet.cmdtype && text(item.keyName).trim() === metricName);
            const protoMetaKey = JSON.stringify([text(packet.protocolCode), packet.cmdtype, metricName]);
            const protoMeta = protocolParamMeta.get(protoMetaKey)
                || protocolParamMeta.get(JSON.stringify([text(packet.protocolCode), packet.cmdtype, name]))
                || null;
            const snmp = snmpRows.find(item => text(item.DevID || item.DevId).trim() === devIdTrimmed && text(item.OIDName).trim() === metricName)
                || snmpRows.find(item => !text(item.DevID || item.DevId).trim() && text(item.OIDName).trim() === metricName);
            const snmpDescriptions = snmp && typeof snmp.DataList === 'string'
                ? snmp.DataList.replace(/\\\//g, '__SLASH__').split('/').map(s => s.replace(/__SLASH__/g, '/'))
                : [];
            const enumList = description ? description.keyDesc : snmpDescriptions;
            const allowNumericEnum = description ? text(description.dataType) !== '3' : Boolean(snmp);
            const decoded = decodeEnum(packet.values[name], enumList, allowNumericEnum);

            const hasEnumScript = list(enumList).some(item => typeof item === 'string' && item.indexOf('=') > 0);
            const rawDataType = snmp
                ? text(snmp.DataType !== undefined ? snmp.DataType : snmp.dataType)
                : (description ? text(description.dataType) : (protoMeta ? protoMeta.dataType : ''));
            const candidateUnit = hasEnumScript
                ? ''
                : ((snmp && snmp.Unit) || protocolUnits.get(protoMetaKey) || protocolUnits.get(JSON.stringify([text(packet.protocolCode), packet.cmdtype, name])) || (protoMeta && protoMeta.unit) || '');
            const role = resolveDetailProtocolRole({
                rawDataType,
                hasEnumScript,
                unit: candidateUnit,
                hasProtocolDef: Boolean(snmp || description || protoMeta),
            });
            const formatted = splitValue(decoded, role.isEnum ? '' : candidateUnit);
            const effectiveUnit = role.isEnum ? '' : formatted.unit;
            const alarm = Boolean(metricName) && (
                hasBindingLiveAlarm([{ key: device.id, name: metricName }], context.alarms)
                || list(context.alarms).some(item => alarmDeviceId(item) === devIdTrimmed
                    && (text(item.TypeName).trim() === metricName
                        || getAlarmMetricName(item.TextMessage, item.TypeName) === metricName
                        || text(item.TextMessage).split(/[:\uff1a]/)[0].trim() === metricName))
            );
            rows.push({
                id: JSON.stringify([text(device.id), packet.cmdtype, name]), name, deviceName: text(device.DeviceName || device.id),
                cmdtype: packet.cmdtype, value: formatted.value, rawValue: packet.values[name], unit: effectiveUnit,
                dataType: text(rawDataType).trim(),
                isEnum: role.isEnum,
                isAnalog: role.isAnalog,
                updatedAt: packet.updatedAtByName[name] || null,
                status: alarm ? 'alarm' : !formatted.available ? 'noData' : Array.isArray(context.alarms) ? 'normal' : 'unknown',
            });
        });
    });
    return rows;
};

export const filterDetailRows = (rows, query, options = {}) => {
    const keyword = text(query).trim().toLocaleLowerCase();
    const filtered = list(rows).filter(row => (!keyword || `${row.name} ${row.deviceName || ''}`.toLocaleLowerCase().includes(keyword))
        && (!options.status || options.status === 'all' || (options.status === 'stale'
            ? isDetailRowStale(row, options.now, options.staleAfterMs) : row.status === options.status)));
    return options.alarmFirst ? filtered.sort((left, right) => Number(right.status === 'alarm') - Number(left.status === 'alarm')) : filtered;
};

export const createDetailCatalog = (devices, parameters, sourceHost = '') => {
    const host = normalizeDataSourceHost(sourceHost);
    return {
        devices: list(devices).map(device => normalizeDevice({ ...device, sourceHost: host })).filter(Boolean),
        parameters: list(devices).filter(device => device.id != null).flatMap(device => getDeviceDetailRows(device).map(row => ({
            kind: 'device', deviceId: text(device.id), deviceName: text(device.DeviceName || device.id),
            name: row.name, cmdtype: row.cmdtype, sourceHost: host,
        }))).concat(list(parameters).filter(parameter => parameter.id != null).map(parameter => ({
            kind: 'custom', paramId: text(parameter.id), name: text(parameter.ParamName || parameter.id), sourceHost: host,
        }))),
    };
};

const requestList = async (request, host, route, payload) => {
    const response = await request(host, route, payload);
    if (!response || response.code !== 100 || !Array.isArray(response.data)) throw new Error('dataDetails.loadFailed');
    return response.data;
};

export const loadDetailCatalog = async (host, request) => {
    const normalizedHost = normalizeDataSourceHost(host);
    const responses = await Promise.allSettled([
        requestList(request, normalizedHost, 'GetDeviceListKey', { ComboBox: 'all' }),
        requestList(request, normalizedHost, 'GetParamListKey', { ComboBox: 'all' }),
    ]);
    if (responses.every(response => response.status === 'rejected')) throw new Error('dataDetails.loadFailed');
    return { ...createDetailCatalog(
        responses[0].status === 'fulfilled' ? responses[0].value : [],
        responses[1].status === 'fulfilled' ? responses[1].value : [], normalizedHost,
    ), partial: responses.some(response => response.status === 'rejected') };
};

export const loadDetailRows = async (mode, tab, request) => {
    const parameters = mode === 'devices' ? [{ kind: 'device', deviceId: tab.id, deviceName: tab.name, sourceHost: tab.sourceHost }] : list(tab.parameters);
    const sources = new Map();
    parameters.forEach(parameter => {
        const host = normalizeDataSourceHost(parameter.sourceHost);
        if (!sources.has(host)) sources.set(host, []);
        sources.get(host).push(parameter);
    });
    const responses = await Promise.all(Array.from(sources, async ([host, bindings]) => {
        const deviceIds = Array.from(new Set(bindings.filter(binding => binding.kind === 'device').map(binding => text(binding.deviceId))));
        const tasks = [];
        const add = (key, route, payload) => tasks.push({ key, promise: requestList(request, host, route, payload) });
        if (deviceIds.length) {
            add('devices', 'GetDeviceListKey', { ComboBox: 'all' });
            add('commands', 'GetDevCommandListKey', { ComboBox: 'all', DevIDs: deviceIds.join(',') });
            add('protocol', 'GetDeviceProtocolListKey', { ComboBox: 'all' });
            add('alarms', 'GetAlarmListKey', { type: '1', ComboBox: 'all' });
        }
        if (bindings.some(binding => binding.kind === 'custom')) add('parameters', 'GetParamListKey', { ComboBox: 'calc' });
        const results = await Promise.allSettled(tasks.map(task => task.promise));
        const context = { host, partial: false, availableSources: 0 };
        results.forEach((result, index) => {
            const key = tasks[index].key;
            if (result.status === 'fulfilled') {
                context[key] = result.value;
                if (key === 'devices' || key === 'parameters') context.availableSources += 1;
            } else context.partial = true;
        });
        if (list(context.devices).some(device => deviceIds.includes(text(device.id)) && text(device.LinkMode) === '3')) {
            try {
                context.snmp = await requestList(request, host, 'GetSnmpParamListKey', { DevIDs: deviceIds.join(','), ComboBox: 'all' });
            } catch (error) { context.partial = true; }
        }
        context.normalizedProtocol = normalizeProtocol({ data: context.protocol || [] });
        context.protocolUnits = getProtocolUnits({ data: context.protocol || [] });
        return context;
    }));
    if (responses.length && responses.every(response => !response.availableSources)) throw new Error('dataDetails.loadFailed');
    const sourceByHost = new Map(responses.map(response => [response.host, response]));
    const deviceRows = new Map();
    const rows = [];
    parameters.forEach(parameter => {
        const host = normalizeDataSourceHost(parameter.sourceHost);
        const context = sourceByHost.get(host);
        const key = JSON.stringify([host, text(parameter.deviceId)]);
        if (parameter.kind === 'device' && !deviceRows.has(key)) {
            const device = list(context.devices).find(item => text(item.id) === text(parameter.deviceId));
            deviceRows.set(key, getDeviceDetailRows(device, context));
        }
        if (mode === 'devices') {
            rows.push(...(deviceRows.get(key) || []).map(row => ({ ...row, id: `${host}:${row.id}`,
                history: { kind: 'device', deviceId: text(parameter.deviceId), deviceName: row.deviceName, name: row.name, cmdtype: row.cmdtype, unit: row.unit, sourceHost: host },
            })));
            return;
        }
        const missing = { value: '--', unit: '', status: 'noData', updatedAt: null };
        let row;
        if (parameter.kind === 'custom') {
            const record = list(context.parameters).find(item => text(item.id) === text(parameter.paramId));
            const formatted = splitValue(record && record.Result, record && (record.Unit || record.ParamUnit));
            row = { ...formatted, status: formatted.available ? 'unknown' : 'noData', updatedAt: dataTimestamp(record) };
        } else row = (deviceRows.get(key) || []).find(item => item.name === parameter.name && (!parameter.cmdtype || item.cmdtype === text(parameter.cmdtype)));
        rows.push({ ...missing, ...row, id: detailParameterKey(parameter), name: parameter.name, deviceName: parameter.deviceName || '',
            history: { ...parameter, sourceHost: host, cmdtype: (row && row.cmdtype) || text(parameter.cmdtype), unit: (row && row.unit) || '' },
        });
    });
    const deviceSummaries = responses.flatMap(context => {
        const alarmCounts = new Map();
        list(context.alarms).forEach(alarm => {
            const id = alarmDeviceId(alarm);
            alarmCounts.set(id, (alarmCounts.get(id) || 0) + 1);
        });
        return list(context.devices).map(device => ({
            id: text(device.id), sourceHost: context.host,
            online: text(device.DeviceStatus) === '1' ? 'online' : text(device.DeviceStatus) === '0' ? 'offline' : 'unknown',
            commands: list(device.CommandData).filter(command => command && typeof command.value === 'string').map(command => command.value),
            parameterCount: getPackets(device, context.commands).reduce((count, packet) => count + Object.keys(packet.values).length, 0),
            alarmCount: Array.isArray(context.alarms) ? alarmCounts.get(text(device.id).trim()) || 0 : null,
        }));
    });
    return { rows, deviceSummaries, partial: responses.some(response => response.partial) };
};
