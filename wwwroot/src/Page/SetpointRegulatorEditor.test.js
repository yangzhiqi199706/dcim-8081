import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import SetpointRegulatorEditor from './SetpointRegulatorEditor';
import { createRegulatorConfig } from './setpointRegulator';
import httpsend from '../Assets/httpsend';
import { prepareCommandPassword } from './commandPassword';

jest.mock('../i18n', () => ({ t: key => key }));
jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));
jest.mock('./commandPassword', () => ({ prepareCommandPassword: jest.fn() }));
const devices = [{ id: '7', DeviceName: 'AC', CommandData: [{ value: 'send/a/b', label: 'Set 20' }],
    DeviceLastDataArr: [{ cmdType: 'A', data: { Setpoint: 20, State: 1 } }, { cmdType: 'B', data: { Setpoint: 21 } }] },
{ id: '8', DeviceName: 'Other', CommandData: [] }];
let container, root, current, changed, kind;
const render = () => root.render(<SetpointRegulatorEditor value={current} kind={kind} onChange={changed} />);
const field = key => container.querySelector(`[aria-label="regulator.${key}"]`);
const change = (element, value) => act(() => Simulate.change(element, { target: { value } }));
const click = key => act(() => Simulate.click(field(key)));
const source = async value => { change(field('sourceHost'), value); await act(async () => Simulate.click(field('applySource'))); };
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: devices });
    prepareCommandPassword.mockImplementation(async (plain, existing) => plain ? { algorithm: 'bcrypt', hash: 'hashed' } : existing);
    kind = 'temperature'; current = createRegulatorConfig(kind);
    changed = jest.fn(next => { current = next; render(); });
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

test('loads scoped devices and binds exact parameter identities and opaque command values', async () => {
    await act(async () => render());
    expect(httpsend.getDataFrom).toHaveBeenCalledWith('', 'GetDeviceListKey', { ComboBox: 'all' });
    change(field('device'), '7');
    expect(current.deviceName).toBe('AC');
    const valueSelect = field('valueBinding');
    expect(Array.from(valueSelect.options).map(option => option.textContent)).toEqual(expect.arrayContaining(['Setpoint (A)', 'Setpoint (B)']));
    change(valueSelect, JSON.stringify(['Setpoint', 'B']));
    expect(current.valueBinding).toEqual({ name: 'Setpoint', cmdtype: 'B' });
    change(field('stateBinding'), JSON.stringify(['State', 'A']));
    change(container.querySelector('.regulator-tier select'), 'send/a/b');
    expect(current.tiers[0].command).toBe('send/a/b');
    expect(changed.mock.calls.every(args => args.length === 1)).toBe(true);
    change(field('device'), '8');
    expect(current.valueBinding).toBeNull(); expect(current.stateBinding).toBeNull();
    expect(current.tiers.every(tier => !tier.command)).toBe(true);
});

test('refreshes newly added commands and keeps separate IDs when command payloads are identical', async () => {
    current.deviceId = '3';
    httpsend.getDataFrom.mockResolvedValueOnce({ code: 100, data: [{ id: '3', CommandData: [] }] });
    await act(async () => render());
    expect(field('command').options).toHaveLength(1);
    httpsend.getDataFrom.mockResolvedValueOnce({ code: 100, data: [{ id: '3', CommandData: [
        { id: '99', value: '010300050002', label: 'Set 16' },
        { id: '100', value: '010300050002', label: 'Set 17' },
    ] }] });
    await act(async () => Simulate.click(field('applySource')));
    const select = field('command');
    expect(Array.from(select.options).map(option => option.textContent)).toEqual(['regulator.unbound', 'Set 16', 'Set 17']);
    change(select, JSON.stringify(['99', '010300050002']));
    expect(current.tiers[0]).toMatchObject({ command: '010300050002', commandId: '99' });
    expect(field('command').value).toBe(JSON.stringify(['99', '010300050002']));
    change(field('command'), JSON.stringify(['100', '010300050002']));
    expect(current.tiers[0]).toMatchObject({ command: '010300050002', commandId: '100' });
    expect(field('command').value).toBe(JSON.stringify(['100', '010300050002']));
    change(field('device'), '');
    expect(current.tiers[0].command).toBe('');
    expect(current.tiers[0].commandId).toBeUndefined();
});

test('edits sorted decimal tiers, rejects duplicates and retains at least one tier', async () => {
    current.tiers = [{ value: 20, command: 'saved', label: '' }];
    await act(async () => render());
    change(field('newTier'), '19.125'); click('addTier');
    expect(current.tiers).toEqual([{ value: 19.125, command: '', label: '' }, { value: 20, command: 'saved', label: '' }]);
    change(field('newTier'), '20'); click('addTier');
    expect(current.tiers).toHaveLength(2); expect(container.querySelector('[role="alert"]').textContent).toContain('regulator.duplicateTier');
    change(field('newTier'), '20.1234'); click('addTier'); expect(current.tiers).toHaveLength(2);
    act(() => Simulate.click(container.querySelector('.regulator-tier button')));
    expect(current.tiers).toHaveLength(1); expect(container.querySelector('.regulator-tier button').disabled).toBe(true);
});

test('source changes clear old bindings while stale asynchronous catalogs cannot replace the active source', async () => {
    let resolveOld;
    httpsend.getDataFrom.mockImplementation(host => host === '' ? new Promise(resolve => { resolveOld = resolve; })
        : Promise.resolve({ code: 100, data: [{ id: '9', DeviceName: 'Remote', CommandData: [] }] }));
    current.deviceId = '7'; current.deviceName = 'AC'; current.valueBinding = { name: 'Setpoint', cmdtype: 'A' }; current.tiers[0].command = 'saved'; current.tiers[0].label = 'Old command';
    await act(async () => render());
    await source('REMOTE');
    expect(current.sourceHost).toBe('remote:8086'); expect(current.deviceId).toBe(''); expect(current.valueBinding).toBeNull();
    expect(current.tiers[0]).toEqual({ value: 16, command: '', label: '' });
    await act(async () => resolveOld({ code: 100, data: devices }));
    expect(Array.from(field('device').options).map(option => option.textContent)).toContain('Remote');
    expect(Array.from(field('device').options).map(option => option.textContent)).not.toContain('AC');
});

test('keeps saved configuration on catalog failures and allows retry', async () => {
    current.deviceId = '7'; current.deviceName = 'Saved AC'; current.tiers[0].command = 'saved/a';
    current.valueBinding = { name: 'Saved', cmdtype: 'C' };
    httpsend.getDataFrom.mockRejectedValueOnce(new Error('offline'));
    await act(async () => render());
    expect(current.deviceId).toBe('7'); expect(current.tiers[0].command).toBe('saved/a'); expect(current.valueBinding.name).toBe('Saved');
    expect(changed).not.toHaveBeenCalled();
    await act(async () => Simulate.click(field('retry')));
    expect(httpsend.getDataFrom).toHaveBeenCalledTimes(2);
});

test('keeps text focus while parent rerenders and hashes, preserves and clears password settings', async () => {
    current.password = { algorithm: 'bcrypt', hash: 'existing' };
    await act(async () => render());
    const title = field('title'); title.focus(); change(title, 'Room');
    expect(document.activeElement).toBe(title); expect(current.title).toBe('Room');
    change(field('onValue'), 'ON'); expect(current.password.hash).toBe('existing');
    change(field('password'), 'secret');
    await act(async () => Simulate.click(field('savePassword')));
    expect(prepareCommandPassword).toHaveBeenCalledWith('secret', { algorithm: 'bcrypt', hash: 'existing' });
    expect(current.password).toEqual({ algorithm: 'bcrypt', hash: 'hashed' }); expect(field('password').value).toBe('');
    click('clearPassword'); expect(current.password).toBeNull();
});

test('validates humidity limits and edits a tier only after commit, preserving command and focus', async () => {
    kind = 'humidity'; current = createRegulatorConfig(kind); current.tiers = [{ value: 40, command: 'saved', label: 'Saved label' }];
    await act(async () => render());
    for (const invalid of ['-1', '100.001', 'NaN', '1.2345']) {
        change(field('newTier'), invalid); click('addTier'); expect(current.tiers).toHaveLength(1);
    }
    const input = field('tierValue'); input.focus(); change(input, '45.125');
    expect(current.tiers[0].value).toBe(40); expect(document.activeElement).toBe(input);
    act(() => Simulate.blur(input));
    expect(current.tiers[0]).toEqual({ value: 45.125, command: 'saved', label: 'Saved label' });
    change(field('newTier'), '0'); click('addTier'); change(field('newTier'), '100'); click('addTier');
    expect(current.tiers.map(tier => tier.value)).toEqual([0, 45.125, 100]);
    const tier = field('tierValue'); change(tier, '45.125'); act(() => Simulate.blur(tier));
    expect(current.tiers.map(item => item.value)).toEqual([0, 45.125, 100]);
});

test('disables adding above 200 tiers and updates state and confirmation independently', async () => {
    current.tiers = Array.from({ length: 200 }, (_, value) => ({ value, command: '', label: '' }));
    await act(async () => render());
    expect(field('addTier').disabled).toBe(true);
    act(() => Simulate.change(field('showState'), { target: { checked: false } }));
    act(() => Simulate.change(field('confirm'), { target: { checked: false } }));
    change(field('offValue'), 'OFF');
    expect(current).toMatchObject({ showState: false, confirm: false, offValue: 'OFF', onValue: '1' });
});

test('retains configuration for invalid source input and non-success catalog responses', async () => {
    current.sourceHost = 'saved:8086'; current.deviceId = '7'; current.tiers[0].command = 'existing';
    httpsend.getDataFrom.mockResolvedValue({ code: 400, data: [] });
    await act(async () => render());
    await source('https://wrong/path');
    expect(current.sourceHost).toBe('saved:8086'); expect(current.tiers[0].command).toBe('existing');
    expect(changed).not.toHaveBeenCalled();
    expect(container.textContent).toContain('regulator.invalidSource'); expect(container.textContent).toContain('regulator.loadFailed');
});

test('does not restore a password cleared while hashing is pending, and reports hash failures', async () => {
    let finish;
    prepareCommandPassword.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => render());
    change(field('password'), 'secret'); click('savePassword'); click('clearPassword');
    await act(async () => finish({ algorithm: 'bcrypt', hash: 'late' }));
    expect(current.password).toBeNull();
    prepareCommandPassword.mockRejectedValueOnce(new Error('failure'));
    change(field('password'), 'new'); await act(async () => Simulate.click(field('savePassword')));
    expect(current.password).toBeNull(); expect(container.textContent).toContain('regulator.passwordFailed');
    prepareCommandPassword.mockRejectedValueOnce(new Error('commandPassword.tooLong'));
    await act(async () => Simulate.click(field('savePassword')));
    expect(container.textContent).toContain('regulator.passwordTooLong');
});

test('repairs an imported invalid source without loading the local catalog or discarding saved configuration', async () => {
    current.sourceHost = 'http://invalid/path'; current.deviceId = '7'; current.deviceName = 'Saved AC';
    current.valueBinding = { name: 'Setpoint', cmdtype: 'A' }; current.stateBinding = { name: 'State', cmdtype: 'B' };
    current.tiers = [{ value: 20.125, command: 'saved/a', label: 'Saved command' }, { value: 25, command: '', label: '' }];
    const original = JSON.parse(JSON.stringify(current));
    await act(async () => render());
    expect(current).toEqual(original); expect(changed).not.toHaveBeenCalled(); expect(httpsend.getDataFrom).not.toHaveBeenCalled();
    expect(field('sourceHost').value).toBe('http://invalid/path'); expect(field('device')).toBeNull();
    expect(container.textContent).toContain('regulator.invalidSource');
    await source('still/invalid');
    expect(current).toEqual(original); expect(changed).not.toHaveBeenCalled(); expect(httpsend.getDataFrom).not.toHaveBeenCalled();
    await source('FIXED');
    expect(current).toMatchObject({ sourceHost: 'fixed:8086', deviceId: '', deviceName: '', valueBinding: null, stateBinding: null });
    expect(current.tiers).toEqual([{ value: 20.125, command: '', label: '' }, { value: 25, command: '', label: '' }]);
    expect(field('device')).not.toBeNull();
    expect(httpsend.getDataFrom).toHaveBeenCalledTimes(1);
    expect(httpsend.getDataFrom).toHaveBeenCalledWith('fixed:8086', 'GetDeviceListKey', { ComboBox: 'all' });
});

test('applying the unchanged blank source reloads current-server devices with visible progress and preserves bindings', async () => {
    current.deviceId = '7'; current.valueBinding = { name: 'Setpoint', cmdtype: 'A' }; current.tiers[0].command = 'saved';
    await act(async () => render());
    let finish;
    httpsend.getDataFrom.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => Simulate.click(field('applySource')));
    expect(httpsend.getDataFrom).toHaveBeenCalledTimes(2);
    expect(httpsend.getDataFrom.mock.calls[1]).toEqual(['', 'GetDeviceListKey', { ComboBox: 'all' }]);
    expect(container.querySelector('[role="status"]').textContent).toContain('regulator.loading');
    await act(async () => finish({ code: 100, data: devices }));
    expect(container.querySelector('[role="status"]').textContent).toContain('regulator.sourceReady');
    expect(field('sourceHost').getAttribute('placeholder')).toBe('regulator.sourcePlaceholder');
    expect(current.deviceId).toBe('7');expect(current.tiers[0].command).toBe('saved');
    expect(changed).not.toHaveBeenCalled();
});

test('editing a source waits for explicit application instead of clearing bindings on blur', async () => {
    current.deviceId = '7'; current.valueBinding = { name: 'Setpoint', cmdtype: 'A' };
    await act(async () => render());
    change(field('sourceHost'), 'REMOTE');
    await act(async () => Simulate.blur(field('sourceHost')));
    expect(current.sourceHost).toBe('');expect(current.deviceId).toBe('7');
    expect(changed).not.toHaveBeenCalled();expect(httpsend.getDataFrom).toHaveBeenCalledTimes(1);
    await act(async () => Simulate.click(field('applySource')));
    expect(current.sourceHost).toBe('remote:8086');expect(current.deviceId).toBe('');
    expect(httpsend.getDataFrom).toHaveBeenCalledTimes(2);
    expect(httpsend.getDataFrom.mock.calls[1][0]).toBe('remote:8086');
});

test('Enter refreshes an existing explicit source and failed refresh stays visible without clearing the saved device', async () => {
    current.sourceHost = 'saved:8086'; current.deviceId = '7';
    await act(async () => render());
    httpsend.getDataFrom.mockRejectedValueOnce(new Error('offline'));
    const preventDefault = jest.fn();
    await act(async () => Simulate.keyDown(field('sourceHost'),{key:'Enter',preventDefault}));
    expect(preventDefault).toHaveBeenCalled();
    expect(httpsend.getDataFrom).toHaveBeenCalledTimes(2);
    expect(httpsend.getDataFrom.mock.calls[1][0]).toBe('saved:8086');
    expect(current.deviceId).toBe('7');expect(changed).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]').textContent).toContain('regulator.loadFailed');
    expect(container.textContent).not.toContain('regulator.sourceReady');
});
