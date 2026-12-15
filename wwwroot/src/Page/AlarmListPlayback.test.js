import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import AlarmListView from './AlarmListView';
import { t } from '../i18n';
import { normalizeAlarmListPlayback } from './alarmListPlayback';

jest.mock('./alarmListCatalog', () => ({ loadAlarmCatalog: jest.fn(() => Promise.resolve({})) }));
jest.mock('./AlarmDetailsDialog', () => ({ onClose }) => <section role="dialog"><button onClick={onClose}>Close</button></section>);
const original = Array.from({ length: 6 }, (_, index) => ({ id: String(index), AlarmName: 'Event ' + index }));
let root, container;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers();
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); jest.useRealTimers(); });
const tick = seconds => act(() => jest.advanceTimersByTime(seconds * 1000));
const render = async (playback, data = original, scope) => {
    await act(async () => root.render(<AlarmListView attrs={{ data, width: 400, height: 100 }} playback={playback} scope={scope} />));
};
const measure = (overflow = true) => {
    const viewport = container.querySelector('.alarm-list-viewport');
    expect(viewport).not.toBeNull();
    Object.defineProperties(viewport, { clientHeight: { configurable: true, value: 100 }, scrollHeight: { configurable: true, value: overflow ? 200 : 100 } });
    container.querySelectorAll('.alarm-list-row').forEach((row, index) => Object.defineProperty(row, 'offsetTop', { configurable: true, value: 30 + index * 30 }));
    return viewport;
};

test('defaults off; enabled playback advances one measured row per interval and loops at the bottom', async () => {
    await render(); const viewport = measure();
    tick(12); expect(viewport.scrollTop).toBe(0);
    await render({ enabled: true, intervalSeconds: 2 });
    tick(1); expect(viewport.scrollTop).toBe(0);
    tick(1); expect(viewport.scrollTop).toBe(30);
    tick(6); expect(viewport.scrollTop).toBe(100);
    tick(2); expect(viewport.scrollTop).toBe(0);
    await render({ enabled: false }); tick(10); expect(viewport.scrollTop).toBe(0);
});

test('never scrolls a list that fits, and measures again after the viewport changes', async () => {
    await render({ enabled: true }); const viewport = measure(false);
    tick(9); expect(viewport.scrollTop).toBe(0);
    measure(true); tick(3); expect(viewport.scrollTop).toBe(30);
});

test('hover freezes visible rows and position while counting only new matching alarms; resume applies latest data', async () => {
    await render({ enabled: true }, original, { deviceIds: [] }); const viewport = measure();
    tick(3); expect(viewport.scrollTop).toBe(30);
    act(() => Simulate.mouseEnter(container.querySelector('.alarmList')));
    const latest = [{ id: 'new', AlarmName: 'Newest event' }, ...original.slice(1)];
    await render({ enabled: true }, latest);
    expect(container.querySelector('.alarmList tbody').textContent).toContain('Event 0');
    expect(container.querySelector('.alarmList tbody').textContent).not.toContain('Newest event');
    expect(container.querySelector('[role="status"]').textContent).toContain(t('alarmListPlayback.pending').replace('{count}', '1'));
    tick(12); expect(viewport.scrollTop).toBe(30);
    act(() => Simulate.mouseLeave(container.querySelector('.alarmList')));
    expect(container.querySelector('.alarmList tbody').textContent).toContain('Newest event');
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(viewport.scrollTop).toBe(30);
    tick(3); expect(viewport.scrollTop).toBe(60);
});

test('can disable hover pause, but opening details still pauses until close', async () => {
    await render({ enabled: true, pauseOnHover: false }); const viewport = measure();
    act(() => Simulate.mouseEnter(container.querySelector('.alarmList'))); tick(3); expect(viewport.scrollTop).toBe(30);
    await act(async () => Simulate.click(container.querySelector('.alarm-list-row')));
    tick(12); expect(viewport.scrollTop).toBe(30);
    act(() => Simulate.click(container.querySelector('[role="dialog"] button')));
    tick(3); expect(viewport.scrollTop).toBe(60);
});

test('keyboard focus pauses; source changes discard the frozen list; instances keep separate positions', async () => {
    await render({ enabled: true }); const viewport = measure();
    act(() => Simulate.focus(container.querySelector('.alarmList'))); tick(6); expect(viewport.scrollTop).toBe(0);
    await render({ enabled: true }, [{ id: 'other', AlarmName: 'Other source' }], { sourceHost: 'other:8086' });
    expect(container.querySelector('tbody').textContent).toContain('Other source');
    expect(container.querySelector('tbody').textContent).not.toContain('Event 0');
    act(() => Simulate.blur(container.querySelector('.alarmList')));
    await act(async () => root.render(<><AlarmListView attrs={{ data: original }} playback={{ enabled: true }} /><AlarmListView attrs={{ data: original }} /></>));
    measure(); tick(3);
    const lists = container.querySelectorAll('.alarm-list-viewport');
    expect(lists[0].scrollTop).toBe(30); expect(lists[1].scrollTop).toBe(0);
});

test('polling updates do not restart the interval and variable-height rows advance by their actual positions', async () => {
    await render({ enabled: true }); const viewport = measure();
    Object.defineProperty(container.querySelectorAll('.alarm-list-row')[1], 'offsetTop', { configurable: true, value: 80 });
    tick(2); await render({ enabled: true }, original.map(row => ({ ...row })));
    tick(1); expect(viewport.scrollTop).toBe(50);
});

test('background tabs pause playback and all timers are removed when unmounted', async () => {
    await render({ enabled: true }); const viewport = measure();
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    tick(12); expect(viewport.scrollTop).toBe(0);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    tick(3); expect(viewport.scrollTop).toBe(30);
    const clear = jest.spyOn(global, 'clearInterval');
    act(() => root.render(null)); expect(clear).toHaveBeenCalled(); clear.mockRestore();
});

test('pending counts ignore refreshed or removed rows, and invalid settings fall back to safe defaults', async () => {
    expect(normalizeAlarmListPlayback()).toEqual({ enabled: false, intervalSeconds: 3, pauseOnHover: true });
    expect(normalizeAlarmListPlayback({ enabled: '2', intervalSeconds: 'invalid', pauseOnHover: '1' }))
        .toEqual({ enabled: true, intervalSeconds: 3, pauseOnHover: false });
    expect(normalizeAlarmListPlayback({ intervalSeconds: 999 }).intervalSeconds).toBe(60);
    await render({ enabled: true }); measure();
    act(() => Simulate.mouseEnter(container.querySelector('.alarmList')));
    await render({ enabled: true }, original.slice(1).map(row => ({ ...row, LevelName: 'Updated' })));
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('tbody').textContent).not.toContain('Updated');
    await render({ enabled: false }, original.slice(1));
    expect(container.querySelector('tbody').textContent).not.toContain('Event 0');
});
