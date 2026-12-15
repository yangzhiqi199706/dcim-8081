import * as details from './dataDetails';

const devices = [{ id: 7, DeviceName: 'UPS', LinkMode: '1', DeviceLastDataArr: [
    { cmdType: 'A', data: "{'Current':'0(A)','Run':false}" },
    { cmdType: 'B', data: { Current: '12(A)', Load: '68(%)' } },
] }];

test('includes every packet and preserves zero, false and distinct command identities', () => {
    const rows = details.getDeviceDetailRows(devices[0], { alarms: [] });
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ name: 'Current', value: '0', unit: 'A', status: 'normal', cmdtype: 'A' });
    expect(rows[1].value).toBe('false');
    expect(new Set(rows.map(row => row.id)).size).toBe(4);
    expect(rows[2].value).toBe('12');
});

test('decodes protocol enums and matches active alarms by device and metric', () => {
    const device = { id: '7', DeviceName: 'UPS', ProtocolCode: 'P', DeviceLastData: '{"Run":"011","Load":"68(%)"}' };
    const rows = details.getDeviceDetailRows(device, {
        protocol: { data: [{ ProtocolCode: 'P', parseModels: [{ CommandType: 'A', Params: [{ ParamName: 'Run', Unit: '011=Running', DataType: '3' }] }] }] },
        commands: [{ DevID: 7, CommandType: 'A', ProtocolCode: 'P', LastReceiveData: device.DeviceLastData }],
        alarms: [{ DevId: 7, TypeName: 'Load', TextMessage: 'Load: high' }],
    });
    expect(rows[0].value).toBe('Running');
    expect(rows[1].status).toBe('alarm');
    expect(details.getDeviceDetailRows(device, { alarms: null })[0].status).toBe('unknown');
});

test.each(['DevId', 'DevID', 'DeviceId', 'DeviceID', 'deviceId', 'devId'])('matches alarm device field %s with trimmed parameter names', field => {
    const rows = details.getDeviceDetailRows({ id: '7', DeviceLastData: { Current: 16.8, Load: 68 } }, {
        alarms: [{ [field]: ' 7 ', TypeName: ' Current ' }],
    });
    expect(rows.map(row => row.status)).toEqual(['alarm', 'normal']);
});

test('matches comma alarm messages without marking similar names or other devices as alarming', () => {
    const rows = details.getDeviceDetailRows({ id: '7', DeviceLastData: { Current: 16.8, Current2: 17, Load: 68 } }, {
        alarms: [
            { DevId: '7', TypeName: ' High ', TextMessage: 'Room,UPS, CurrentHigh ,Level,time' },
            { DevId: '8', TypeName: 'Load', TextMessage: 'Load: high' },
        ],
    });
    expect(rows.map(row => row.status)).toEqual(['alarm', 'normal', 'normal']);
});

test('preserves colon matching with trimmed names and treats missing values with active alarms as alarm', () => {
    const rows = details.getDeviceDetailRows({ id: '7', DeviceLastData: { Current: null, Load: '' } }, {
        alarms: [{ DevId: '7', TypeName: 'High', TextMessage: ' Current : high' }],
    });
    expect(rows[0]).toMatchObject({ value: '--', status: 'alarm' });
    expect(rows[1]).toMatchObject({ value: '--', status: 'noData' });
});

test.each(['devices', 'parameters'])('keeps row alarms and overview counts consistent in %s mode', async mode => {
    const device = { id: '7', DeviceLastData: { Current: 16.8, Load: 68 } };
    const alarms = [{ DevID: '7', TypeName: 'High', TextMessage: 'Room,UPS,CurrentHigh,Level,time' }];
    const request = async (host, route) => ({ code: 100, data:
        route === 'GetDeviceListKey' ? [device] : route === 'GetAlarmListKey' ? alarms : [] });
    const tab = mode === 'devices' ? { id: '7' } : { parameters: [
        { kind: 'device', deviceId: '7', name: 'Current' }, { kind: 'device', deviceId: '7', name: 'Load' },
    ] };
    const result = await details.loadDetailRows(mode, tab, request);
    expect(result.partial).toBe(false);
    expect(result.deviceSummaries[0].alarmCount).toBe(1);
    expect(result.rows.map(row => row.status)).toEqual(['alarm', 'normal']);
});

test('keeps identical device ids on separate data sources isolated when matching alarms', async () => {
    const request = async (host, route) => ({ code: 100, data: route === 'GetDeviceListKey'
        ? [{ id: '7', DeviceLastData: { Current: 16.8 } }]
        : route === 'GetAlarmListKey' && host === '192.168.0.22:8086'
            ? [{ DevId: '7', TypeName: 'High', TextMessage: 'Room,UPS,CurrentHigh,Level,time' }] : [] });
    const result = await details.loadDetailRows('parameters', { parameters: [
        { kind: 'device', deviceId: '7', name: 'Current', sourceHost: '192.168.0.22' },
        { kind: 'device', deviceId: '7', name: 'Current', sourceHost: '192.168.0.23' },
    ] }, request);
    expect(result.rows.map(row => row.status)).toEqual(['alarm', 'normal']);
    expect(result.deviceSummaries.map(item => item.alarmCount)).toEqual([1, 0]);
});

test('SNMP enums accept decimal representations while retaining device identity and exact string matches', () => {
    const enumeration = '1=Single input/2=Dual input/3=Dual input 1/4=Dual input 2/5=380 transformer/6=480 transformer';
    const context = { alarms: [], snmp: [
        { DevID: '8', OIDName: 'Input mode', DataList: '1=Other device' },
        { DevID: '7', OIDName: 'Input mode', DataList: enumeration },
    ] };
    const read = value => details.getDeviceDetailRows({ id: '7', LinkMode: '3', DeviceLastData: { 'Input mode': value } }, context)[0].value;
    expect(['1.0', '2.000', 3, '4', '5.00', '6.0'].map(read)).toEqual([
        'Single input', 'Dual input', 'Dual input 1', 'Dual input 2', '380 transformer', '480 transformer',
    ]);
    expect(read('7.0')).toBe('7.0');
    expect(read('1invalid')).toBe('1invalid');
    expect(read(null)).toBe('--');
    const exact = details.getDeviceDetailRows({ id: '7', LinkMode: '3', DeviceLastData: { State: '011' } }, { snmp: [
        { DevID: '7', OIDName: 'State', DataList: '11=Numeric/011=Exact' },
    ] });
    expect(exact[0].value).toBe('Exact');
});

test('SNMP numeric enum normalization keeps zero, negative values and large integers precise', () => {
    const values = { Zero: '0.0', Negative: '-1.000', Large: '9007199254740993.0', Invalid: '1.0000000000000001', Equals: '1.0' };
    const definitions = { Zero: '0=Off/1=On', Negative: '-1=Unavailable', Large: '9007199254740992=A/9007199254740993=B', Invalid: '1=Rounded incorrectly', Equals: '1=A=B' };
    const rows = details.getDeviceDetailRows({ id: '7', LinkMode: '3', DeviceLastData: values }, {
        snmp: Object.keys(definitions).map(OIDName => ({ DevID: '7', OIDName, DataList: definitions[OIDName] })),
    });
    expect(rows.map(row => row.value)).toEqual(['Off', 'Unavailable', 'B', '1.0000000000000001', 'A=B']);
});

test.each(['devices', 'parameters'])('SNMP enum labels are applied to loaded detail rows in %s mode', async mode => {
    const device = { id: '7', LinkMode: '3', DeviceLastDataArr: [{ cmdType: '3', data: { 'Input mode': '1.0' } }] };
    const request = jest.fn(async (host, route) => ({ code: 100, data:
        route === 'GetDeviceListKey' ? [device] : route === 'GetSnmpParamListKey' ? [{ DevID: '7', OIDName: 'Input mode', DataList: '1=Single input/2=Dual input' }] : [] }));
    const tab = mode === 'devices' ? { id: '7' } : { parameters: [{ kind: 'device', deviceId: '7', name: 'Input mode', cmdtype: '3' }] };
    const result = await details.loadDetailRows(mode, tab, request);
    expect(result.rows[0].value).toBe('Single input');
    expect(result.rows[0].history).toMatchObject({ deviceId: '7', cmdtype: '3' });
    expect(request.mock.calls.some(call => call[1] === 'GetSnmpParamListKey')).toBe(true);
});

test('merges catalog and realtime packets without discarding unrefreshed commands', () => {
    const rows = details.getDeviceDetailRows(devices[0], { alarms: [], commands: [
        { DevID: '7', CommandType: 'A', LastReceiveData: '{"Current":"2(A)","Run":true}' },
    ] });
    expect(rows).toHaveLength(4);
    expect(rows[0].value).toBe('2');
    expect(rows[2].value).toBe('12');
});

test('searches partial metric and device names without case sensitivity', () => {
    expect(details.filterDetailRows([{ name: 'Input Current', deviceName: 'UPS 1' }, { name: 'Load', deviceName: 'AC 2' }], '  CuRr  ')).toHaveLength(1);
    expect(details.filterDetailRows([{ name: 'Load', deviceName: 'UPS 1' }], 'ups')).toHaveLength(1);
});

test('validates active mode and round trips named groups and parameter identity', () => {
    const config = details.normalizeDetailConfig({ mode: 'parameters', groups: [{ id: 'g1', name: 'Cabinet current', parameters: [
        { kind: 'device', deviceId: 7, name: 'Current', cmdtype: 'B', sourceHost: '192.168.0.22' },
        { kind: 'custom', paramId: 3, name: 'Total current' },
    ] }] });
    expect(details.normalizeDetailConfig(JSON.parse(JSON.stringify(config)))).toEqual(config);
    expect(details.validateDetailConfig(config)).toBe('');
    expect(details.validateDetailConfig({ mode: 'devices', devices: [] })).toBe('dataDetails.selectDeviceRequired');
    expect(details.validateDetailConfig({ mode: 'parameters', groups: [{ name: ' ', parameters: [] }] })).toBe('dataDetails.groupRequired');
    expect(details.normalizeDetailConfig({ devices: [{ id: 7, sourceHost: 'https://bad/path' }] }).devices).toEqual([]);
});

test('builds saved selection options for device and custom parameters', () => {
    const catalog = details.createDetailCatalog(devices, [{ id: 9, ParamName: 'Total current' }], '192.168.0.22');
    expect(catalog.devices[0]).toMatchObject({ id: '7', name: 'UPS', sourceHost: '192.168.0.22:8086' });
    expect(catalog.parameters).toHaveLength(5);
    expect(catalog.parameters[0]).toMatchObject({ kind: 'device', cmdtype: 'A', name: 'Current', deviceId: '7' });
    expect(catalog.parameters[4]).toMatchObject({ kind: 'custom', paramId: '9', name: 'Total current' });
});

test('loads selected parameters by source and command while retaining missing rows', async () => {
    const request = jest.fn(async (host, route) => ({ code: 100, data: route === 'GetDeviceListKey' ? devices : route === 'GetParamListKey' ? [{ id: 3, Result: 0, Unit: 'A' }] : [] }));
    const tab = { parameters: [
        { kind: 'device', deviceId: '7', name: 'Current', cmdtype: 'B', sourceHost: '192.168.0.22' },
        { kind: 'custom', paramId: '3', name: 'Total current' },
        { kind: 'device', deviceId: '404', name: 'Missing' },
    ] };
    const result = await details.loadDetailRows('parameters', tab, request);
    expect(result.rows.map(row => row.value)).toEqual(['12', '0', '--']);
    expect(result.rows[2].status).toBe('noData');
    expect(request.mock.calls.some(call => call[0] === '192.168.0.22:8086')).toBe(true);
    expect(request.mock.calls.filter(call => call[1] === 'GetDevCommandListKey').map(call => call[2].DevIDs)).toEqual(['7', '404']);
});

test('reports failed refresh and never treats failed alarm lookup as normal', async () => {
    const result = await details.loadDetailRows('devices', { id: '7', name: 'UPS' }, async (host, route) => {
        if (route === 'GetDeviceListKey') return { code: 100, data: devices };
        throw new Error('Unavailable');
    });
    expect(result.partial).toBe(true);
    expect(result.rows.every(row => row.status === 'unknown')).toBe(true);
    await expect(details.loadDetailRows('devices', { id: '7' }, async () => ({ code: 300 }))).rejects.toThrow();
});

test('keeps successful device data when custom parameters fail on the same source', async () => {
    const result = await details.loadDetailRows('parameters', { parameters: [
        { kind: 'device', deviceId: '7', name: 'Current', cmdtype: 'A' },
        { kind: 'custom', paramId: '3', name: 'Total' },
    ] }, async (host, route) => {
        if (route === 'GetParamListKey') throw new Error('failed');
        return { code: 100, data: route === 'GetDeviceListKey' ? devices : [] };
    });
    expect(result.partial).toBe(true);
    expect(result.rows.map(row => row.value)).toEqual(['0', '--']);
});

test('reads unit metadata when values have no embedded unit', () => {
    const rows = details.getDeviceDetailRows({ id: '7', ProtocolCode: 'P', DeviceLastDataArr: [{ cmdType: 'A', data: { Current: 0 } }] }, {
        protocol: { data: [{ ProtocolCode: 'P', parseModels: [{ CommandType: 'A', Params: [{ ParamName: 'Current', Unit: 'A' }] }] }] },
    });
    expect(rows[0]).toMatchObject({ value: '0', unit: 'A' });
});

test('applies the active global source to saved devices and groups without mutating the saved configuration', () => {
    const config = { mode: 'devices', devices: [{ id: '1', name: 'UPS' }], groups: [{ id: 'g', name: 'Power', parameters: [{ kind: 'custom', paramId: '3', name: 'Total' }] }] };
    const result = details.normalizeDetailConfig(config, '192.168.0.22');
    expect(result.devices[0].sourceHost).toBe('192.168.0.22:8086');
    expect(result.groups[0].parameters[0].sourceHost).toBe('192.168.0.22:8086');
    expect(config.devices[0].sourceHost).toBeUndefined();
});

test('retains metrics from a legacy aggregate that a realtime packet did not refresh', () => {
    const device = { id: '7', DeviceLastData: '{"Current":"1(A)","Load":"68(%)"}' };
    const rows = details.getDeviceDetailRows(device, { commands: [{ DevID: '7', CommandType: 'A', LastReceiveData: '{"Current":"2(A)"}' }] });
    expect(rows.find(row => row.name === 'Load').value).toBe('68');
    expect(rows.filter(row => row.name === 'Current')).toHaveLength(1);
    expect(rows.find(row => row.name === 'Current').value).toBe('2');
});

test('escapes data as text and tolerates malformed device payloads', () => {
    const device = { id: '7', DeviceLastData: '{"<img src=x>":"<script>alert(1)</script>"}' };
    const rows = details.getDeviceDetailRows(device, { commands: [{ DevID: '7', CommandType: 'A', LastReceiveData: 'malformed' }] });
    expect(rows[0]).toMatchObject({ name: '<img src=x>', value: '<script>alert(1)</script>' });
});

test('ignores malformed protocol objects without losing device values', () => {
    expect(() => details.getDeviceDetailRows(devices[0], { protocol: { data: [{ ProtocolData: 'null' }] } })).not.toThrow();
});

test('keeps timestamps per metric when only part of a command packet is refreshed', () => {
    const old = '2026-10-11 10:00:00', recent = '2026-10-11 10:10:00';
    const device = { id: '7', DeviceLastDataArr: [{ cmdType: 'A', LastValueSaveTime: old, data: { Current: 1, Load: 68 } }] };
    const rows = details.getDeviceDetailRows(device, { commands: [
        { DevID: '7', CommandType: 'A', LastReceiveData: '{"Current":2}', LastValueSaveTime: recent },
    ] });
    expect(rows[0].updatedAt).toBe(details.parseDetailTimestamp(recent));
    expect(rows[1].updatedAt).toBe(details.parseDetailTimestamp(old));
    const unknown = details.getDeviceDetailRows({ id: '7', DeviceLastData: '{"Load":68}', update_time: recent });
    expect(unknown[0].updatedAt).toBeNull();
});

test('uses the latest command update instead of the hourly history save time', () => {
    const storedAt = '2026-10-12 10:00:19', collectedAt = '2026-10-12 10:29:03';
    const device = { id: '11', DeviceLastDataArr: [{ cmdType: 'A3', data: { Voltage: '233.03(V)' } }] };
    const rows = details.getDeviceDetailRows(device, { commands: [{
        DevID: '11', CommandType: 'A3', LastReceiveData: '{"Voltage":"233.03(V)"}',
        LastCommandTime: collectedAt, LastValueSaveTime: storedAt, ValueSaveRate: '3600',
    }] });
    expect(rows[0]).toMatchObject({ value: '233.03', unit: 'V', updatedAt: details.parseDetailTimestamp(collectedAt) });
    expect(details.isDetailRowStale(rows[0], details.parseDetailTimestamp('2026-10-12 10:30:00'))).toBe(false);
});

test('only advances timestamps for metrics in the latest command response', () => {
    const storedAt = '2026-10-12 10:00:19', collectedAt = '2026-10-12 10:29:03';
    const device = { id: '11', DeviceLastDataArr: [{ cmdType: 'A3', LastValueSaveTime: storedAt, data: { Voltage: 233, Load: 68 } }] };
    const rows = details.getDeviceDetailRows(device, { commands: [{
        DevID: '11', CommandType: 'A3', LastReceiveData: '{"Voltage":233}',
        LastCommandTime: collectedAt, LastValueSaveTime: storedAt,
    }] });
    expect(rows.find(row => row.name === 'Voltage').updatedAt).toBe(details.parseDetailTimestamp(collectedAt));
    expect(rows.find(row => row.name === 'Load').updatedAt).toBe(details.parseDetailTimestamp(storedAt));
});

test('keeps explicit receive time priority and falls back when command time is invalid', () => {
    const storedAt = '2026-10-12 10:00:19', collectedAt = '2026-10-12 10:29:03', receivedAt = '2026-10-12 10:29:04';
    const read = fields => details.getDeviceDetailRows({ id: '11', DeviceLastData: '{}' }, { commands: [{
        DevID: '11', CommandType: 'A3', LastReceiveData: '{"Voltage":233}', LastValueSaveTime: storedAt, ...fields,
    }] })[0].updatedAt;
    expect(read({ LastReceiveTime: receivedAt, LastCommandTime: collectedAt })).toBe(details.parseDetailTimestamp(receivedAt));
    expect(read({ LastCommandTime: '0000-00-00 00:00:00' })).toBe(details.parseDetailTimestamp(storedAt));
    expect(read({ LastCommandTime: 'invalid' })).toBe(details.parseDetailTimestamp(storedAt));
    const catalog = details.getDeviceDetailRows({ id: '11', DeviceLastDataArr: [{
        cmdType: 'A3', data: { Voltage: 233 }, LastCommandTime: collectedAt, LastValueSaveTime: storedAt,
    }] });
    expect(catalog[0].updatedAt).toBe(details.parseDetailTimestamp(collectedAt));
    const unknown = details.getDeviceDetailRows({ id: '11', DeviceLastData: '{"Voltage":233}', LastCommandTime: collectedAt, update_time: collectedAt });
    expect(unknown[0].updatedAt).toBeNull();
});

test.each(['devices', 'parameters'])('loads current command times in %s mode', async mode => {
    const collectedAt = '2026-10-12 10:29:03';
    const device = { id: '11', LinkMode: '1', DeviceLastDataArr: [{ cmdType: 'A3', data: { Voltage: 233 } }] };
    const request = async (host, route) => ({ code: 100, data:
        route === 'GetDeviceListKey' ? [device] : route === 'GetDevCommandListKey' ? [{
            DevID: '11', CommandType: 'A3', LastReceiveData: '{"Voltage":233}',
            LastCommandTime: collectedAt, LastValueSaveTime: '2026-10-12 10:00:19',
        }] : [] });
    const tab = mode === 'devices' ? { id: '11' } : { parameters: [{ kind: 'device', deviceId: '11', name: 'Voltage', cmdtype: 'A3' }] };
    const result = await details.loadDetailRows(mode, tab, request);
    expect(result.rows[0].updatedAt).toBe(details.parseDetailTimestamp(collectedAt));
});

test('parses real data times and does not label missing or future timestamps stale', () => {
    const now = Date.now();
    expect(details.parseDetailTimestamp(1700000000)).toBe(1700000000000);
    expect(details.parseDetailTimestamp('0000-00-00 00:00:00')).toBeNull();
    expect(details.parseDetailTimestamp('invalid')).toBeNull();
    expect(details.isDetailRowStale({ updatedAt: now - 600000 }, now, 300000)).toBe(true);
    expect(details.isDetailRowStale({ updatedAt: null }, now, 300000)).toBe(false);
    expect(details.isDetailRowStale({ updatedAt: now + 600000 }, now, 300000)).toBe(false);
});

test('combines search with independent alarm, missing-data and stale filters', () => {
    const now = Date.now(), rows = [
        { name: 'Old current', status: 'alarm', updatedAt: now - 600000 },
        { name: 'Load', status: 'normal', updatedAt: now },
        { name: 'Missing current', status: 'noData', updatedAt: null },
        { name: 'Unknown time', status: 'normal', updatedAt: null },
    ];
    expect(details.filterDetailRows(rows, 'current', { status: 'alarm', now, staleAfterMs: 300000 })).toEqual([rows[0]]);
    expect(details.filterDetailRows(rows, '', { status: 'stale', now, staleAfterMs: 300000 })).toEqual([rows[0]]);
    expect(details.filterDetailRows(rows, '', { status: 'noData' })).toEqual([rows[2]]);
    expect(details.filterDetailRows([rows[1], rows[0]], '', { alarmFirst: true })[0]).toBe(rows[0]);
});

test('summarizes online state, all device parameters and device-scoped active alarms', async () => {
    const records = [{ ...devices[0], DeviceStatus: '0' }, { id: '8', DeviceStatus: '1', DeviceLastData: '{"Load":5}' }];
    const result = await details.loadDetailRows('devices', { id: '7' }, async (host, route) => ({ code: 100, data:
        route === 'GetDeviceListKey' ? records : route === 'GetAlarmListKey' ? [
            { DevId: '7', TypeName: 'Current' }, { DevId: '7', TypeName: 'Device offline' }, { DevId: '8', TypeName: 'Load' },
        ] : [] }));
    expect(result.deviceSummaries.find(item => item.id === '7')).toMatchObject({ online: 'offline', parameterCount: 4, alarmCount: 2 });
    expect(result.deviceSummaries.find(item => item.id === '8')).toMatchObject({ online: 'online', parameterCount: 1, alarmCount: 1 });
    const failed = await details.loadDetailRows('devices', { id: '7' }, async (host, route) => {
        if (route === 'GetAlarmListKey') throw new Error('failed');
        return { code: 100, data: route === 'GetDeviceListKey' ? [{ ...devices[0], DeviceStatus: null }] : [] };
    });
    expect(failed.deviceSummaries[0]).toMatchObject({ online: 'unknown', alarmCount: null });
});
