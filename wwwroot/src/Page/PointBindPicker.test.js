jest.mock('../Assets/httpsend', () => ({
    getDataFrom: jest.fn(),
}));

import {
    buildSinglePointBinding,
    extractPointsFromDeviceAndCommands,
    formatBoundPointBadge,
} from './PointBindPicker';

test('merges live DeviceLastDataArr sample values with command list points without duplicates', () => {
    const device = {
        id: '12',
        DeviceName: 'UPS-1',
        LinkMode: '1',
        DeviceLastDataArr: [
            { cmdType: 'A1', data: "{'InputVoltageA': '228.6', 'InputCurrentA': '23.4'}" },
        ],
    };
    const commands = [
        { CommandType: 'A1', ParamName: 'InputVoltageA' },
        { CommandType: 'A2', ParamName: 'BatteryTemp', LastReceiveData: "{'BatteryTemp': '25.0'}" },
    ];
    const points = extractPointsFromDeviceAndCommands(device, commands);
    expect(points).toEqual([
        { name: 'InputVoltageA', cmdtype: 'A1', sampleValue: '228.6' },
        { name: 'InputCurrentA', cmdtype: 'A1', sampleValue: '23.4' },
        { name: 'BatteryTemp', cmdtype: 'A2', sampleValue: '25.0' },
    ]);
});

test('builds runtime-compatible dataKey and readable bound badge', () => {
    const binding = buildSinglePointBinding(
        { id: '12', DeviceName: 'UPS-1', LinkMode: '1' },
        { name: 'InputVoltageA', cmdtype: 'A1' },
        ''
    );
    expect(binding).toEqual({
        key: '12',
        name: 'InputVoltageA',
        type: '1',
        src: '1',
        cmdtype: 'A1',
        devName: 'UPS-1',
    });
    expect(formatBoundPointBadge(binding)).toBe('UPS-1 · InputVoltageA');
    expect(formatBoundPointBadge(null)).toBe('');
});

test('does not create phantom empty-cmdtype duplicates when DeviceLastData mirrors DeviceLastDataArr and commands', () => {
    const device = {
        id: '1',
        DeviceName: 'AC-1',
        LinkMode: '3',
        DeviceLastData: "{'Temp': '23.4', 'Hum': '46.4', 'ExtraOnlyInLastData': '1.0'}",
        DeviceLastDataArr: [
            { cmdType: '3', data: "{'Temp': '23.4', 'Hum': '46.4'}" },
        ],
    };
    const commands = [
        { CommandType: '3', LastReceiveData: "{'Temp': '23.4', 'Hum': '46.4'}" },
    ];
    const points = extractPointsFromDeviceAndCommands(device, commands);
    expect(points).toEqual([
        { name: 'Temp', cmdtype: '3', sampleValue: '23.4' },
        { name: 'Hum', cmdtype: '3', sampleValue: '46.4' },
        { name: 'ExtraOnlyInLastData', cmdtype: '', sampleValue: '1.0' },
    ]);
});

test('preserves genuine multi-command duplicates while backfilling sample values from DeviceLastData', () => {
    const device = {
        id: '2',
        DeviceName: 'PDU-1',
        LinkMode: '1',
        DeviceLastData: "{'Voltage': '220.5'}",
    };
    const commands = [
        { CommandType: 'A1', ParamName: 'Voltage' },
        { CommandType: 'A2', ParamName: 'Voltage' },
    ];
    const points = extractPointsFromDeviceAndCommands(device, commands);
    expect(points).toEqual([
        { name: 'Voltage', cmdtype: 'A1', sampleValue: '220.5' },
        { name: 'Voltage', cmdtype: 'A2', sampleValue: '220.5' },
    ]);
});

test('buildSinglePointBinding respects useSlaveId flag consistently with ElementAttr', () => {
    const slaveDev = {
        id: '15',
        DeviceName: 'UPS-Slave',
        LinkMode: '1',
        SlaveID: '8',
        ServerIP: '10.0.0.9',
    };
    expect(buildSinglePointBinding(slaveDev, { name: 'V', cmdtype: 'A1' }, '', { useSlaveId: false }).src).toBe('1');
    expect(buildSinglePointBinding(slaveDev, { name: 'V', cmdtype: 'A1' }, '', { useSlaveId: true }).src).toBe('10.0.0.9@8');
});
