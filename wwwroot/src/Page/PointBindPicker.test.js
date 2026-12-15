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
