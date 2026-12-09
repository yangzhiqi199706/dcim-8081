import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import SetpointRegulator from './RegulatorControl';
import { createRegulatorConfig } from './setpointRegulator';
import { loadRegulatorSnapshot, submitRegulatorCommand } from './regulatorApi';
import { t } from '../i18n';
import { verifyCommandPassword } from './commandPassword';

jest.mock('./regulatorApi', () => ({ ...jest.requireActual('./regulatorApi'), loadRegulatorSnapshot: jest.fn(), submitRegulatorCommand: jest.fn() }));
jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));
jest.mock('./commandPassword', () => ({ ...jest.requireActual('./commandPassword'), verifyCommandPassword: jest.fn() }));
let root, container;
const config = () => ({ ...createRegulatorConfig('temperature'), deviceId: '7', deviceName: 'AC',
    valueBinding: { name: 'Setpoint', cmdtype: 'A' }, tiers: [{ value: 23, command: 'set23' }, { value: 24, command: 'set24' }, { value: 25, command: 'set25' }] });
const snapshot = value => ({ value, state: '1', online: 'online', updatedAt: Date.now(), stateUpdatedAt: Date.now(), partial: false,
    commands: ['set23', 'set24', 'set25'] });
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); jest.clearAllMocks();
    container = document.createElement('div');document.body.appendChild(container);root=createRoot(container);
    loadRegulatorSnapshot.mockImplementation(async () => snapshot(24)); submitRegulatorCommand.mockResolvedValue();
    verifyCommandPassword.mockResolvedValue(false);
});
afterEach(() => {act(() => root.unmount());container.remove();jest.useRealTimers();});
const up = () => container.querySelector('[data-regulator-direction="up"]');

test('centers confirmation within the card, cancels cleanly and never updates readback optimistically', async () => {
    await act(async () => root.render(<SetpointRegulator config={config()} kind="temperature" />));
    expect(up().disabled).toBe(false);
    act(() => Simulate.click(up()));
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog.closest('.setpoint-regulator')).not.toBeNull();
    expect(dialog.parentElement.className).toContain('regulator-overlay');
    act(() => Simulate.click(container.querySelector('[data-regulator-cancel]')));
    expect(submitRegulatorCommand).not.toHaveBeenCalled();
    act(() => Simulate.click(up()));
    await act(async () => Simulate.click(container.querySelector('[data-regulator-confirm]')));
    expect(submitRegulatorCommand).toHaveBeenCalledTimes(1);
    expect(submitRegulatorCommand.mock.calls[0][1]).toMatchObject({ value: 25, command: 'set25' });
    expect(container.querySelector('.regulator-value').textContent).toContain('24');
    expect(container.textContent).toContain(t('regulator.waitingReadback'));
    expect(up().disabled).toBe(true);
});

test('prevents duplicate submissions and rejects changed setpoints during confirmation', async () => {
    await act(async () => root.render(<SetpointRegulator config={config()} kind="temperature" />));
    act(() => Simulate.click(up()));
    loadRegulatorSnapshot.mockImplementation(async () => snapshot(23));
    await act(async () => Simulate.click(container.querySelector('[data-regulator-confirm]')));
    expect(submitRegulatorCommand).not.toHaveBeenCalled();
    expect(container.textContent).toContain(t('regulator.valueChanged'));
});

test('unknown, stale and offline data disable all command buttons', async () => {
    loadRegulatorSnapshot.mockResolvedValue({ ...snapshot(24), online: 'offline' });
    await act(async () => root.render(<SetpointRegulator config={config()} kind="temperature" />));
    expect(up().disabled).toBe(true);
    expect(container.textContent).toContain(t('regulator.offline'));
    expect(submitRegulatorCommand).not.toHaveBeenCalled();
});

test('hides state without a gap, labels humidity independently and does not load data in design mode', async () => {
    await act(async () => root.render(<SetpointRegulator config={{...createRegulatorConfig('humidity'),showState:false}} kind="humidity" designMode />));
    expect(container.querySelector('.regulator-state')).toBeNull();
    expect(container.textContent).toContain(t('regulator.humidityTitle'));
    expect(container.textContent).toContain('%RH');
    expect(loadRegulatorSnapshot).not.toHaveBeenCalled();
    expect(up().disabled).toBe(true);
    expect(container.querySelector('.regulator-feedback').textContent).toBe(t('regulator.designHint'));
});

test('configuration changes invalidate pending commands', async () => {
    await act(async () => root.render(<SetpointRegulator config={config()} kind="temperature" />));
    act(() => Simulate.click(up()));
    await act(async () => root.render(<SetpointRegulator config={{...config(),deviceId:'8'}} kind="temperature" />));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(submitRegulatorCommand).not.toHaveBeenCalled();
});

test('waits for fresh matching device readback and keeps two controls independent', async () => {
    jest.useFakeTimers();
    await act(async () => root.render(<><SetpointRegulator config={config()} kind="temperature" />
        <SetpointRegulator config={{...config(),deviceId:'8',showState:false}} kind="humidity" /></>));
    act(() => Simulate.click(up()));
    await act(async () => Simulate.click(container.querySelector('[data-regulator-confirm]')));
    expect(submitRegulatorCommand).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll('.regulator-value')[1].textContent).toContain('24');
    expect(container.querySelectorAll('[data-regulator-direction="up"]')[1].disabled).toBe(false);
    loadRegulatorSnapshot.mockImplementation(async cfg => snapshot(cfg.deviceId === '7' ? 25 : 24));
    await act(async () => jest.advanceTimersByTime(5000));
    expect(container.querySelectorAll('.regulator-value')[0].textContent).toContain('25');
    expect(container.textContent).toContain(t('regulator.readbackConfirmed'));
    expect(container.querySelectorAll('.regulator-value')[1].textContent).toContain('24');
});

test('never sends after a source change during asynchronous preflight', async () => {
    await act(async () => root.render(<SetpointRegulator config={config()} kind="temperature" />));
    act(() => Simulate.click(up()));
    let release;
    loadRegulatorSnapshot.mockImplementation(() => new Promise(resolve => { release = resolve; }));
    await act(async () => Simulate.click(container.querySelector('[data-regulator-confirm]')));
    localStorage.setItem('vibuilder_global_data_source_v1', JSON.stringify({enabled:true,host:'192.168.0.33'}));
    await act(async () => release(snapshot(24)));
    expect(submitRegulatorCommand).not.toHaveBeenCalled();
});

test('blocks a command removed from the live device catalog after confirmation opens', async () => {
    await act(async () => root.render(<SetpointRegulator config={config()} kind="temperature" />));
    act(() => Simulate.click(up()));
    loadRegulatorSnapshot.mockResolvedValue({...snapshot(24),commands:['set23','set24']});
    await act(async () => Simulate.click(container.querySelector('[data-regulator-confirm]')));
    expect(submitRegulatorCommand).not.toHaveBeenCalled();
    expect(container.textContent).toContain(t('regulator.commandUnavailable'));
    expect(up().disabled).toBe(true);
});

test('requires password verification before confirmation and locks duplicate sends', async () => {
    await act(async () => root.render(<SetpointRegulator config={{...config(),password:{algorithm:'bcrypt',hash:'fixture'}}} kind="temperature" />));
    act(() => Simulate.click(up()));
    expect(container.querySelector('[data-regulator-confirm]')).toBeNull();
    await act(async () => Simulate.submit(container.querySelector('form')));
    expect(container.textContent).toContain(t('regulator.passwordFailed'));
    expect(submitRegulatorCommand).not.toHaveBeenCalled();
    verifyCommandPassword.mockResolvedValue(true);
    act(() => Simulate.change(container.querySelector('input[type="password"]'),{target:{value:'fixture-only'}}));
    await act(async () => Simulate.submit(container.querySelector('form')));
    const confirm = container.querySelector('[data-regulator-confirm]');
    expect(confirm).not.toBeNull();
    await act(async () => { Simulate.click(confirm); Simulate.click(confirm); });
    expect(submitRegulatorCommand).toHaveBeenCalledTimes(1);
});

test('invalid imported password credentials remain protected and cannot send', async () => {
    await act(async () => root.render(<SetpointRegulator config={{...config(),password:'invalid-import'}} kind="temperature" />));
    act(() => Simulate.click(up()));
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
    await act(async () => Simulate.submit(container.querySelector('form')));
    expect(submitRegulatorCommand).not.toHaveBeenCalled();
    expect(container.querySelector('[data-regulator-confirm]')).toBeNull();
});

test('expires the send guard when route resolution takes longer than the reading validity', async () => {
    let now = Date.now();const clock = jest.spyOn(Date,'now').mockImplementation(() => now);
    let guardAfterDelay;
    submitRegulatorCommand.mockImplementation(async (cfg,tier,request,options) => {
        now += 61000;
        guardAfterDelay = options.isCurrent();
        throw new Error('regulator.cancelled');
    });
    try {
        await act(async () => root.render(<SetpointRegulator config={config()} kind="temperature" useSlaveId />));
        act(() => Simulate.click(up()));
        await act(async () => Simulate.click(container.querySelector('[data-regulator-confirm]')));
        expect(guardAfterDelay).toBe(false);
        expect(container.textContent).toContain(t('regulator.sendFailed'));
    } finally { clock.mockRestore(); }
});
