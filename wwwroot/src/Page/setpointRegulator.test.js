import { createRegulatorConfig, normalizeRegulatorConfig, regulatorNumber, getRegulatorTarget } from './setpointRegulator';

test('creates independent, unbound temperature and humidity presets', () => {
    const temperature = createRegulatorConfig('temperature');
    expect(temperature.tiers.map(tier => tier.value)).toEqual(Array.from({ length: 13 }, (_, index) => 16 + index));
    expect(createRegulatorConfig('humidity').tiers.map(tier => tier.value)).toEqual([40, 45, 50, 55, 60, 65, 70, 75, 80]);
    expect(temperature).toMatchObject({ kind: 'temperature', deviceId: '', valueBinding: null, stateBinding: null, confirm: true, password: null });
    expect(temperature.tiers.every(tier => tier.command === '' && tier.label === '')).toBe(true);
    temperature.tiers[0].command = 'changed';
    expect(createRegulatorConfig('temperature').tiers[0].command).toBe('');
});

test('accepts finite decimal values with up to three places and refuses coercion', () => {
    expect(regulatorNumber(' -0.125 ')).toBe(-0.125);
    expect(regulatorNumber(22.123)).toBe(22.123);
    ['', ' ', null, undefined, false, [], {}, Infinity, NaN, '0x10', '1e2', '20(C)', '1.2345'].forEach(value => {
        expect(regulatorNumber(value)).toBeNull();
    });
});

test('normalizes authoritative kind, source, sorted unique tiers and opaque commands', () => {
    const input = { kind: 'temperature', sourceHost: 'SERVER', deviceId: 7, title: 'AC', valueBinding: { name: 'Setpoint', cmdtype: 0 },
        tiers: [{ value: '55.125', command: ' raw/a/b ', label: 'Medium' }, { value: 40 }, { value: '40' }, { value: 101 }, { value: 'bad' }] };
    const result = normalizeRegulatorConfig(input, 'humidity');
    expect(result).toMatchObject({ kind: 'humidity', sourceHost: 'server:8086', deviceId: '7', valueBinding: { name: 'Setpoint', cmdtype: '0' } });
    expect(result.tiers).toEqual([{ value: 40, command: '', label: '' }, { value: 55.125, command: ' raw/a/b ', label: 'Medium' }]);
    expect(input.tiers).toHaveLength(5);
    expect(normalizeRegulatorConfig({ tiers: [] }, 'temperature').tiers).toEqual([]);
    expect(normalizeRegulatorConfig({ tiers: [{ value: -1 }, { value: 0 }, { value: 100 }] }, 'humidity').tiers.map(tier => tier.value)).toEqual([0, 100]);
    expect(normalizeRegulatorConfig({ tiers: Array.from({ length: 220 }, (_, value) => ({ value })) }, 'temperature').tiers).toHaveLength(200);
});

test('selects the nearest tier without skipping an unbound command or inventing a target', () => {
    const config = { tiers: [{ value: 23, command: 'high' }, { value: 20, command: 'low' }, { value: 21.5, command: '' }] };
    expect(getRegulatorTarget(config, 20, 'up')).toEqual({ value: 21.5, command: '' });
    expect(getRegulatorTarget(config, 22, 'down')).toEqual({ value: 21.5, command: '' });
    expect(getRegulatorTarget(config, 19, 'up').value).toBe(20);
    expect(getRegulatorTarget(config, 23, 'up')).toBeNull();
    expect(getRegulatorTarget(config, 20, 'down')).toBeNull();
    expect(getRegulatorTarget(config, 'bad', 'up')).toBeNull();
    expect(getRegulatorTarget(config, 20, 'sideways')).toBeNull();
});

test('round-trips command identity separately from the exact command payload', () => {
    const result = normalizeRegulatorConfig({ tiers: [{ value: 16, command: '010300050002', commandId: '99', label: '' },
        { value: 17, command: '010300050002', commandId: '100', label: '' }] }, 'temperature');
    expect(result.tiers.map(tier => tier.commandId)).toEqual(['99', '100']);
    expect(result.tiers.map(tier => tier.command)).toEqual(['010300050002', '010300050002']);
    expect(normalizeRegulatorConfig(JSON.parse(JSON.stringify(result)), 'temperature')).toEqual(result);
});

test('keeps source validation explicit and preserves security and state settings on normalization', () => {
    expect(() => normalizeRegulatorConfig({ sourceHost: 'http://bad/path' }, 'temperature')).toThrow('invalidDataSourceHost');
    const password = { algorithm: 'bcrypt', hash: 'saved' };
    const config = normalizeRegulatorConfig({ showState: false, confirm: false, onValue: 'ON', offValue: 'OFF', password,
        stateBinding: { name: 'Power', cmdtype: 'S' }, tiers: [] }, 'temperature');
    expect(config).toMatchObject({ showState: false, confirm: false, onValue: 'ON', offValue: 'OFF', password,
        stateBinding: { name: 'Power', cmdtype: 'S' }, tiers: [] });
    expect(config.password).not.toBe(password);
});

test('retains a fail-closed password marker for malformed non-null credentials', () => {
    const malformed = ['', 'broken', 0, 123, false, true, [], ['bcrypt'], {}, { algorithm: 'plain', hash: 'text' }];
    malformed.forEach(password => {
        expect(normalizeRegulatorConfig({ password }, 'temperature').password).toEqual({ algorithm: 'invalid', hash: '' });
    });
    [undefined, null].forEach(password => {
        expect(normalizeRegulatorConfig({ password }, 'temperature').password).toBeNull();
    });
    const password = { algorithm: 'bcrypt', hash: '$2a$10$' + 'a'.repeat(53), plain: 'must-not-persist' };
    expect(normalizeRegulatorConfig({ password }, 'temperature').password).toEqual({ algorithm: 'bcrypt', hash: password.hash });
});
