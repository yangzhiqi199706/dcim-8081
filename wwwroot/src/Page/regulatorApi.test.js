import { loadRegulatorSnapshot, isRegulatorReadingValid, submitRegulatorCommand } from './regulatorApi';

jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));

const config = { sourceHost: '', deviceId: '7', valueBinding: { name: 'Setpoint', cmdtype: 'A' }, stateBinding: { name: 'Power', cmdtype: 'B' },
    tiers: [{ value: 25, command: 'write/25', label: 'Set 25' }] };
const now = Date.parse('2026-11-03T10:00:00');
const request = async (host, route) => ({ code: 100, data: route === 'GetDeviceListKey' ? [{
    id: '7', DeviceStatus: '1', DeviceLastDataArr: [
        { cmdType: 'A', LastReceiveTime: now / 1000, data: { Setpoint: 24 } },
        { cmdType: 'B', LastReceiveTime: now / 1000, data: { Power: 1 } },
    ],
}] : [] });

test('reads exact parameter and command identities with actual device polling times', async () => {
    const snapshot = await loadRegulatorSnapshot(config, request);
    expect(snapshot).toMatchObject({ value: 24, state: '1', online: 'online', updatedAt: now, partial: false });
    expect(isRegulatorReadingValid(snapshot, now + 10000)).toBe(true);
    expect(isRegulatorReadingValid({ ...snapshot, online: 'offline' }, now)).toBe(false);
    expect(isRegulatorReadingValid({ ...snapshot, value: null }, now)).toBe(false);
    expect(isRegulatorReadingValid({ ...snapshot, partial: true }, now)).toBe(false);
    expect(isRegulatorReadingValid(snapshot, now + 60001)).toBe(false);
    expect(isRegulatorReadingValid({ ...snapshot, updatedAt: null }, now)).toBe(false);
});

test('never substitutes a same-named parameter from a different command', async () => {
    const snapshot = await loadRegulatorSnapshot({ ...config, valueBinding: { name: 'Setpoint', cmdtype: 'wrong' } }, request);
    expect(snapshot.value).toBeNull();
    expect(isRegulatorReadingValid(snapshot, now)).toBe(false);
});

test('retains raw enum values for control bindings instead of decoded display labels', async () => {
    const enumRequest = async (host, route) => route === 'GetDeviceProtocolListKey'
        ? { code: 100, data: [{ ProtocolCode: 'P', parseModels: [{ CommandType: 'B', Params: [{ ParamName: 'Power', AlarmKey: 'Power', Unit: '0=Stopped/1=Running' }] }] }] }
        : { ...await request(host, route), ...(route === 'GetDeviceListKey' ? { data: [{ id: '7', DeviceStatus: '1', ProtocolCode: 'P',
            DeviceLastDataArr: [{ cmdType: 'A', LastReceiveTime: now / 1000, data: { Setpoint: 24 } },
                { cmdType: 'B', LastReceiveTime: now / 1000, data: { Power: 1 } }] }] } : {}) };
    const result = await loadRegulatorSnapshot(config, enumRequest);
    expect(result.state).toBe('1');
    expect(result.stateUpdatedAt).toBe(now);
});

test('submits exactly one configured command without modifying delimiters', async () => {
    const send = jest.fn(async () => ({ code: 100 }));
    await submitRegulatorCommand(config, config.tiers[0], send);
    expect(send.mock.calls).toEqual([['', 'CreateDeviceCommandSendKey', { DevID: '7', Command: 'write/25', RecvData: '', SendState: '0' }]]);
});

test('rejects empty/unconfigured commands, failed responses and cancelled operations', async () => {
    const send = jest.fn(async () => ({ code: 400 }));
    await expect(submitRegulatorCommand(config, { value: 25, command: 'unlisted' }, send)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    await expect(submitRegulatorCommand(config, config.tiers[0], send, { isCurrent: () => false })).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    await expect(submitRegulatorCommand(config, config.tiers[0], send)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
});

test('routes slave commands first and records the parent only after queue acceptance', async () => {
    const send = jest.fn(async (host, route) => ({ code: 100, data: route === 'GetDeviceDetailKey'
        ? { SlaveID: '17', ServerCode: 'srv' } : route === 'GetServerListKey'
            ? [{ ServerCode: 'srv', ServerIP: '192.168.0.30' }] : [] }));
    await submitRegulatorCommand(config, config.tiers[0], send, { useSlaveId: true });
    expect(send.mock.calls.slice(-2)).toEqual([
        ['192.168.0.30:8086', 'CreateDeviceCommandSendKey', { DevID: '17', Command: 'write/25' }],
        ['', 'CreateDeviceCommandSendKey', expect.objectContaining({ DevID: '7', SendState: '1' })],
    ]);
});

test('does not fall back to another server or send after an asynchronous cancellation', async () => {
    let current = true;
    const send = jest.fn(async (host, route) => {
        if (route === 'GetDeviceDetailKey') { current = false; return { code: 100, data: { SlaveID: '17', ServerCode: 'srv' } }; }
        return { code: 100, data: [] };
    });
    await expect(submitRegulatorCommand(config, config.tiers[0], send, { useSlaveId: true, isCurrent: () => current })).rejects.toThrow();
    expect(send.mock.calls.filter(call => call[1] === 'CreateDeviceCommandSendKey')).toHaveLength(0);
});
