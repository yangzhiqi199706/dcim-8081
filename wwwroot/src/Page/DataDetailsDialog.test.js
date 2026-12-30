import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import DataDetailsDialog from './DataDetailsDialog';
import DataDetailsEditor from './DataDetailsEditor';
import { loadDetailRows, loadDetailCatalog } from './dataDetails';
import { t } from '../i18n';
import { downloadCsv } from './dataDetailsExport';

jest.mock('./dataDetailsExport', () => ({ ...jest.requireActual('./dataDetailsExport'), downloadCsv: jest.fn() }));

jest.mock('./dataDetails', () => ({ ...jest.requireActual('./dataDetails'), loadDetailRows: jest.fn(), loadDetailCatalog: jest.fn() }));
jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));
jest.mock('./DataDetailsHistoryDialog', () => ({ default: ({ target, backgroundColor, onClose }) => <section className="history-test-dialog" data-background={backgroundColor} data-device-id={target.deviceId} data-command={target.cmdtype} data-source={target.sourceHost}><span>{target.name}</span><button onClick={onClose}>Back</button></section>, __esModule: true }));
jest.mock('antd', () => ({
    Modal: ({ children, onCancel, title, className, style }) => <section role="dialog" className={className} data-background={style && style['--popup-background']}><h2>{title}</h2><button onClick={onCancel}>Close</button>{children}</section>,
    Select: ({ options, value, onChange, ...props }) => <select multiple value={value} aria-label={props['aria-label']}
        onChange={event => onChange(Array.from(event.target.selectedOptions).map(option => option.value))}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>,
}));

let root;
let container;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    jest.clearAllMocks();
    localStorage.clear();
});
afterEach(() => { act(() => root.unmount()); container.remove(); jest.useRealTimers(); });
const config = { mode: 'devices', devices: [{ id: '1', name: 'UPS' }, { id: '2', name: 'AC' }] };
const row = name => ({ id: name, name, value: '22', unit: 'A', status: 'normal', deviceName: 'UPS' });
const switchToTable = () => act(() => Simulate.click(container.querySelector('.data-details-layout-btn[data-layout="table"]')));

test('renders smart cards by default, switches to table and persists view mode across reopen', async () => {
    loadDetailRows.mockResolvedValue({ rows: [
        { ...row('Feeder A1 Current'), value: '28.5', unit: 'A', status: 'alarm', history: { kind: 'device', deviceId: '1', name: 'Feeder A1 Current' } },
        { ...row('Feeder A1 Load'), value: '89.1', unit: '%', status: 'alarm', history: { kind: 'device', deviceId: '1', name: 'Feeder A1 Load' } },
        { ...row('Feeder A1 Power'), value: '6.12', unit: 'kW', status: 'normal', history: { kind: 'device', deviceId: '1', name: 'Feeder A1 Power' } },
        { ...row('Feeder A1 Switch Status'), value: 'Closed', unit: '', status: 'normal', history: { kind: 'device', deviceId: '1', name: 'Feeder A1 Switch Status' } },
        { ...row('Comm Fault'), value: 'Normal', unit: '', status: 'normal', history: { kind: 'device', deviceId: '1', name: 'Comm Fault' } },
    ], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    expect(container.querySelector('.data-details-layout-btn[data-layout="cards"]').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelectorAll('.data-details-entity-card')).toHaveLength(1);
    expect(container.querySelector('.data-details-entity-card').className).toContain('is-alarm');
    expect(container.querySelectorAll('.data-details-signal-item')).toHaveLength(1);
    act(() => Simulate.click(container.querySelector('.data-details-entity-card .data-details-value-history')));
    expect(container.querySelector('.history-test-dialog').textContent).toContain('Feeder A1 Current');
    act(() => Simulate.click(container.querySelector('.history-test-dialog button')));
    switchToTable();
    expect(container.querySelectorAll('tbody tr')).toHaveLength(5);
    act(() => root.render(null));
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    expect(container.querySelector('.data-details-layout-btn[data-layout="table"]').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(5);
});

test('renders the active comma-message alarm instead of normal using the real detail loader', async () => {
    const request = async (host, route) => ({ code: 100, data: route === 'GetDeviceListKey'
        ? [{ id: '1', DeviceLastData: { Current: 16.8, Load: 68 } }]
        : route === 'GetAlarmListKey' ? [{ DevID: '1', TypeName: 'High', TextMessage: 'Room,UPS,CurrentHigh,Level,time' }] : [] });
    loadDetailRows.mockImplementation((mode, tab) => jest.requireActual('./dataDetails').loadDetailRows(mode, tab, request));
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    switchToTable();
    const current = Array.from(container.querySelectorAll('tbody tr')).find(item => item.textContent.includes('Current'));
    const load = Array.from(container.querySelectorAll('tbody tr')).find(item => item.textContent.includes('Load'));
    expect(current.querySelector('.data-details-status-alarm').textContent).toBe(t('dataDetails.statusLabels.alarm'));
    expect(current.querySelector('.data-details-status-normal')).toBeNull();
    expect(load.querySelector('.data-details-status-normal').textContent).toBe(t('dataDetails.statusLabels.normal'));
    expect(container.querySelectorAll('.data-details-overview strong')[2].textContent).toBe('1');
});

test('history inherits its parent popup color while legacy dialogs keep the default theme', async () => {
    loadDetailRows.mockResolvedValue({ rows: [{ ...row('Current'), history: { kind: 'device', deviceId: '1', name: 'Current' } }], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} backgroundColor="#245640" onClose={() => {}} />));
    expect(container.querySelector('[role="dialog"]').getAttribute('data-background')).toBe('#245640');
    act(() => Simulate.click(container.querySelector('.data-details-history-open')));
    expect(container.querySelector('.history-test-dialog').getAttribute('data-background')).toBe('#245640');
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    expect(container.querySelector('[role="dialog"]').getAttribute('data-background')).toBeNull();
});

test('sorts by headers and controls, pins favorites, persists display settings and resets defaults', async () => {
    const data = [
        { ...row('C10'), value: '10', history: { kind: 'device', deviceId: '1', name: 'C10', cmdtype: 'A1' } },
        { ...row('C2'), value: '2', history: { kind: 'device', deviceId: '1', name: 'C2', cmdtype: 'A1' } },
    ];
    loadDetailRows.mockResolvedValue({ rows: data, partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    switchToTable();
    act(() => Simulate.change(container.querySelector('.data-details-alarm-first input'), { target: { checked: false } }));
    act(() => Simulate.click(container.querySelector('th[data-column="value"] button')));
    expect(container.querySelector('tbody tr').textContent).toContain('C2');
    expect(container.querySelector('th[data-column="value"]').getAttribute('aria-sort')).toBe('ascending');
    act(() => Simulate.click(container.querySelector('th[data-column="value"] button')));
    expect(container.querySelector('tbody tr').textContent).toContain('C10');
    act(() => Simulate.click(container.querySelectorAll('.data-details-favorite')[1]));
    act(() => Simulate.change(container.querySelector('.data-details-favorites-first input'), { target: { checked: true } }));
    expect(container.querySelector('tbody tr').textContent).toContain('C2');
    act(() => Simulate.click(container.querySelector('.data-details-settings-toggle')));
    act(() => Simulate.change(container.querySelector('input[data-column="unit"]'), { target: { checked: false } }));
    act(() => Simulate.change(container.querySelector('.data-details-decimals'), { target: { value: '2' } }));
    act(() => Simulate.change(container.querySelector('.data-details-font-size'), { target: { value: '20' } }));
    act(() => Simulate.change(container.querySelector('.data-details-size'), { target: { value: 'large' } }));
    expect(container.querySelector('th[data-column="unit"]')).toBeNull();
    expect(container.querySelector('.data-details-value-history').textContent).toBe('2.00');
    expect(container.querySelector('.data-details-panel').style.fontSize).toBe('20px');
    act(() => Simulate.click(container.querySelector('.data-details-export')));
    const csv = downloadCsv.mock.calls[0][1];
    expect(csv.split('\r\n')[0]).not.toContain(t('dataDetails.unit'));
    expect(csv.split('\r\n')[1]).toContain('C2,UPS,2.00');
    act(() => root.render(null));
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    expect(container.querySelector('th[data-column="unit"]')).toBeNull();
    expect(container.querySelector('.data-details-panel').style.fontSize).toBe('20px');
    expect(container.querySelector('.data-details-alarm-first input').checked).toBe(false);
    act(() => Simulate.click(container.querySelector('.data-details-settings-toggle')));
    act(() => Simulate.click(container.querySelector('.data-details-settings-reset')));
    expect(container.querySelector('.data-details-layout-btn[data-layout="cards"]').getAttribute('aria-pressed')).toBe('true');
    switchToTable();
    expect(container.querySelector('th[data-column="unit"]')).not.toBeNull();
    expect(container.querySelector('.data-details-value-history').textContent).toBe('10');
    expect(container.querySelector('.data-details-alarm-first input').checked).toBe(true);
});

test('keeps changed settings usable during the session and reports storage failures', async () => {
    loadDetailRows.mockResolvedValue({ rows: [row('Current')], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    act(() => Simulate.click(container.querySelector('.data-details-settings-toggle')));
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    try {
        act(() => Simulate.change(container.querySelector('.data-details-decimals'), { target: { value: '2' } }));
        expect(container.querySelector('.data-details-value').textContent).toBe('22.00');
        expect(container.querySelector('[role="alert"]').textContent).toBe(t('dataDetails.display.saveFailed'));
    } finally { spy.mockRestore(); }
});

test('opens the exact parameter history from the current value including zero', async () => {
    const history = { kind: 'device', deviceId: '2', name: 'Input Current', cmdtype: 'A2', sourceHost: '192.168.0.23' };
    loadDetailRows.mockResolvedValue({ rows: [{ ...row('Input Current'), value: '0', history }], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    const valueButton = container.querySelector('.data-details-value-history');
    expect(valueButton).not.toBeNull();
    expect(valueButton.textContent).toBe('0');
    expect(valueButton.getAttribute('aria-label')).toBe(t('dataDetails.history.openValueFor').replace('{name}', 'Input Current'));
    act(() => Simulate.click(valueButton));
    expect(container.querySelector('.history-test-dialog').textContent).toContain('Input Current');
    expect(container.querySelector('.history-test-dialog').getAttribute('data-device-id')).toBe('2');
    expect(container.querySelector('.history-test-dialog').getAttribute('data-command')).toBe('A2');
    expect(container.querySelector('.history-test-dialog').getAttribute('data-source')).toBe('192.168.0.23');
});

test('persists parameter favorites across reopening and combines favorites with search and status filters', async () => {
    const current = { ...row('Current'), history: { kind: 'device', deviceId: '1', name: 'Current', cmdtype: 'A1' } };
    loadDetailRows.mockResolvedValue({ rows: [current, { ...row('Load'), history: { ...current.history, name: 'Load' } }], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    switchToTable();
    const favorite = container.querySelector('.data-details-favorite');
    expect(favorite.getAttribute('aria-pressed')).toBe('false');
    act(() => Simulate.click(favorite));
    expect(favorite.getAttribute('aria-pressed')).toBe('true');
    act(() => root.render(null));
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    expect(container.querySelector('.data-details-favorite').getAttribute('aria-pressed')).toBe('true');
    act(() => Simulate.change(container.querySelector('.data-details-favorites-only input'), { target: { checked: true } }));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    act(() => Simulate.change(container.querySelector('input[type="search"]'), { target: { value: 'load' } }));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(container.textContent).toContain(t('dataDetails.noMatches'));
    act(() => Simulate.change(container.querySelector('input[type="search"]'), { target: { value: '' } }));
    act(() => Simulate.change(container.querySelector('.data-details-filter'), { target: { value: 'alarm' } }));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(0);
});

test('does not claim a favorite was saved when browser storage is denied', async () => {
    loadDetailRows.mockResolvedValue({ rows: [{ ...row('Current'), history: { kind: 'device', deviceId: '1', name: 'Current' } }], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    try {
        act(() => Simulate.click(container.querySelector('.data-details-favorite')));
        expect(container.querySelector('.data-details-favorite').getAttribute('aria-pressed')).toBe('false');
        expect(container.querySelector('[role="alert"]').textContent).toBe(t('dataDetails.favorites.saveFailed'));
    } finally { spy.mockRestore(); }
});

test('exports the filtered and sorted table and reports download preparation failures', async () => {
    loadDetailRows.mockResolvedValue({ rows: [row('Current'), row('Load')], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    act(() => Simulate.change(container.querySelector('input[type="search"]'), { target: { value: 'curr' } }));
    act(() => Simulate.click(container.querySelector('.data-details-export')));
    expect(downloadCsv.mock.calls[0][1]).toContain('Current');
    expect(downloadCsv.mock.calls[0][1]).not.toContain('Load');
    expect(downloadCsv.mock.calls[0][1].split('\r\n')).toHaveLength(3);
    const exportedAt = downloadCsv.mock.calls[0][1].split('\r\n')[1].split(',').pop();
    expect(downloadCsv.mock.calls[0][0]).toBe(`details-UPS-${exportedAt.replace(/[- :]/g, '')}.csv`);
    downloadCsv.mockImplementationOnce(() => { throw new Error('denied'); });
    act(() => Simulate.click(container.querySelector('.data-details-export')));
    expect(container.querySelector('[role="alert"]').textContent).toBe(t('dataDetails.export.failed'));
});

test('switches devices, searches the table, refreshes and closes', async () => {
    loadDetailRows.mockResolvedValue({ rows: [row('Input Current'), row('Load')], partial: false });
    const close = jest.fn();
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={close} />));
    switchToTable();
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    act(() => Simulate.change(container.querySelector('input'), { target: { value: 'curr' } }));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    await act(async () => Simulate.click(container.querySelectorAll('[role="tab"]')[1]));
    expect(loadDetailRows.mock.calls[1][1].id).toBe('2');
    expect(container.querySelector('input').value).toBe('');
    await act(async () => Simulate.click(container.querySelector('.data-details-refresh')));
    expect(loadDetailRows).toHaveBeenCalledTimes(3);
    act(() => Simulate.click(container.querySelector('button')));
    expect(close).toHaveBeenCalledTimes(1);
});

test('ignores a slower previous device response after switching tabs', async () => {
    let resolveFirst;
    loadDetailRows.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
        .mockResolvedValueOnce({ rows: [row('AC temperature')], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    await act(async () => Simulate.click(container.querySelectorAll('[role="tab"]')[1]));
    await act(async () => resolveFirst({ rows: [row('Old UPS data')], partial: false }));
    expect(container.textContent).toContain('AC temperature');
    expect(container.textContent).not.toContain('Old UPS data');
});

test('shows refresh failures and allows retry without keeping stale values', async () => {
    loadDetailRows.mockResolvedValueOnce({ rows: [row('Current')], partial: false }).mockRejectedValueOnce(new Error('failed'));
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    await act(async () => Simulate.click(container.querySelector('.data-details-refresh')));
    expect(container.querySelector('[role="alert"]').textContent).toBe(t('dataDetails.loadFailed'));
    expect(container.textContent).not.toContain('Current');
});

test('renders parameter group tabs and empty search results', async () => {
    loadDetailRows.mockResolvedValue({ rows: [row('Phase A')], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={{ mode: 'parameters', groups: [
        { id: 'g1', name: 'Cabinet current', parameters: [{ kind: 'device', deviceId: '1', name: 'Phase A' }] },
    ] }} onClose={() => {}} />));
    expect(container.querySelector('[role="tab"]').textContent).toBe('Cabinet current');
    act(() => Simulate.change(container.querySelector('input'), { target: { value: 'missing' } }));
    expect(container.textContent).toContain(t('dataDetails.noMatches'));
});

test('adds, renames and removes groups without committing on every keystroke to the canvas', async () => {
    loadDetailCatalog.mockResolvedValue({ devices: [], parameters: [], partial: false });
    let draft = { mode: 'parameters', devices: [], groups: [] };
    const update = jest.fn(value => { draft = value; root.render(<DataDetailsEditor value={draft} onChange={update} sourceHost="" />); });
    await act(async () => root.render(<DataDetailsEditor value={draft} onChange={update} sourceHost="" />));
    act(() => Simulate.click(container.querySelector('.data-details-add-group')));
    expect(draft.groups).toHaveLength(1);
    act(() => Simulate.change(container.querySelector('input'), { target: { value: 'Cabinet current' } }));
    expect(draft.groups[0].name).toBe('Cabinet current');
    act(() => Simulate.click(container.querySelector('.data-details-remove-group')));
    expect(draft.groups).toHaveLength(0);
});

test('renders untrusted names and values as text rather than markup', async () => {
    loadDetailRows.mockResolvedValue({ rows: [{ ...row('<img src=x>'), value: '<script>alert(1)</script>' }], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    expect(container.querySelector('.data-details-cards-scroll').textContent).toContain('<script>alert(1)</script>');
    expect(container.querySelector('.data-details-cards-scroll img')).toBeNull();
    expect(container.querySelector('.data-details-cards-scroll script')).toBeNull();
    switchToTable();
    expect(container.querySelector('tbody').textContent).toContain('<script>alert(1)</script>');
    expect(container.querySelector('tbody img')).toBeNull();
    expect(container.querySelector('tbody script')).toBeNull();
});

test('polls at the selected interval, preserves search and scroll, pauses and stops on unmount', async () => {
    jest.useFakeTimers();
    loadDetailRows.mockResolvedValue({ rows: [row('Current'), row('Load')], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    act(() => Simulate.change(container.querySelector('input'), { target: { value: 'curr' } }));
    const scroll = container.querySelector('.data-details-table-scroll'); scroll.scrollTop = 120;
    await act(async () => jest.advanceTimersByTime(10000));
    expect(loadDetailRows).toHaveBeenCalledTimes(2);
    expect(container.querySelector('input').value).toBe('curr');
    expect(scroll.scrollTop).toBe(120);
    act(() => Simulate.click(container.querySelector('.data-details-pause')));
    await act(async () => jest.advanceTimersByTime(30000));
    expect(loadDetailRows).toHaveBeenCalledTimes(2);
    act(() => Simulate.change(container.querySelector('.data-details-interval'), { target: { value: '5' } }));
    act(() => Simulate.click(container.querySelector('.data-details-pause')));
    await act(async () => jest.advanceTimersByTime(5000));
    expect(loadDetailRows).toHaveBeenCalledTimes(3);
    act(() => root.render(null));
    await act(async () => jest.advanceTimersByTime(30000));
    expect(loadDetailRows).toHaveBeenCalledTimes(3);
});

test('does not overlap slow refreshes and stops polling while the browser is hidden', async () => {
    jest.useFakeTimers();
    let finish;
    loadDetailRows.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
        .mockResolvedValue({ rows: [row('Current')], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    await act(async () => jest.advanceTimersByTime(30000));
    expect(loadDetailRows).toHaveBeenCalledTimes(1);
    const hidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    try {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        act(() => document.dispatchEvent(new Event('visibilitychange')));
        await act(async () => finish({ rows: [row('Current')], partial: false }));
        await act(async () => jest.advanceTimersByTime(30000));
        expect(loadDetailRows).toHaveBeenCalledTimes(1);
        Object.defineProperty(document, 'hidden', { configurable: true, value: false });
        act(() => document.dispatchEvent(new Event('visibilitychange')));
        await act(async () => jest.advanceTimersByTime(10000));
        expect(loadDetailRows).toHaveBeenCalledTimes(2);
    } finally {
        if (hidden) Object.defineProperty(document, 'hidden', hidden); else delete document.hidden;
    }
});

test('shows overview and tab alarms and combines stale filtering with search', async () => {
    loadDetailRows.mockResolvedValue({ rows: [
        { ...row('Current'), status: 'alarm', updatedAt: Date.now() - 600000 }, row('Load'),
    ], deviceSummaries: [{ id: '1', sourceHost: '', online: 'offline', parameterCount: 2, alarmCount: 3 }], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    switchToTable();
    expect(container.querySelector('.data-details-overview').textContent).toContain(t('dataDetails.onlineLabels.offline'));
    expect(container.querySelector('.data-details-tab-count').textContent).toBe('3');
    expect(container.querySelector('tbody').textContent).toContain(t('dataDetails.statusLabels.stale'));
    act(() => Simulate.change(container.querySelector('.data-details-filter'), { target: { value: 'stale' } }));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    act(() => Simulate.change(container.querySelector('input'), { target: { value: 'load' } }));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(container.textContent).toContain(t('dataDetails.noMatches'));
});

test('keeps the table visible during a slow poll and schedules the next refresh after completion', async () => {
    jest.useFakeTimers();
    let finish;
    loadDetailRows.mockResolvedValueOnce({ rows: [row('Current')], partial: false })
        .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
        .mockResolvedValue({ rows: [row('Updated current')], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    switchToTable();
    act(() => Simulate.change(container.querySelector('.data-details-interval'), { target: { value: '30' } }));
    await act(async () => jest.advanceTimersByTime(29999));
    expect(loadDetailRows).toHaveBeenCalledTimes(1);
    await act(async () => jest.advanceTimersByTime(1));
    expect(loadDetailRows).toHaveBeenCalledTimes(2);
    expect(container.querySelector('tbody').textContent).toContain('Current');
    expect(container.querySelector('.data-details-refresh').disabled).toBe(true);
    await act(async () => jest.advanceTimersByTime(60000));
    expect(loadDetailRows).toHaveBeenCalledTimes(2);
    await act(async () => finish({ rows: [row('Updated current')], partial: false }));
    await act(async () => jest.advanceTimersByTime(30000));
    expect(loadDetailRows).toHaveBeenCalledTimes(3);
});

test('opens a row history view while preserving the parent search and pauses polling until it closes', async () => {
    jest.useFakeTimers();
    loadDetailRows.mockResolvedValue({ rows: [{ ...row('Current'), history: { kind: 'device', deviceId: '1', name: 'Current' } }], partial: false });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));
    act(() => Simulate.change(container.querySelector('input'), { target: { value: 'curr' } }));
    act(() => Simulate.click(container.querySelector('.data-details-history-open')));
    expect(container.querySelector('.history-test-dialog').textContent).toContain('Current');
    await act(async () => jest.advanceTimersByTime(30000));
    expect(loadDetailRows).toHaveBeenCalledTimes(1);
    act(() => Simulate.click(container.querySelector('.history-test-dialog button')));
    expect(container.querySelector('input').value).toBe('curr');
    await act(async () => jest.advanceTimersByTime(10000));
    expect(loadDetailRows).toHaveBeenCalledTimes(2);
});

test('clicking parameter count pill restores all parameters after filtering by current alarms or high load', async () => {
    loadDetailRows.mockResolvedValue({
        rows: [
            { ...row('Comm Fault'), value: 'Fault', unit: '', status: 'alarm' },
            { ...row('Supply Temp'), value: '17.0', unit: 'C', status: 'normal' },
            { ...row('Return Temp'), value: '24.5', unit: 'C', status: 'normal' },
        ],
        deviceSummaries: [{ id: '1', sourceHost: '', online: 'online', parameterCount: 3, alarmCount: 1 }],
        partial: false,
    });
    await act(async () => root.render(<DataDetailsDialog config={config} onClose={() => {}} />));

    const allPill = container.querySelector('.data-details-ribbon-all');
    const alarmPill = container.querySelector('.data-details-ribbon-alarm');
    expect(allPill.getAttribute('aria-pressed')).toBe('true');
    expect(alarmPill.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.data-details-footer').textContent).toContain('3 / 3');

    // Click Current Alarms pill -> filters down to 1 alarm row
    act(() => Simulate.click(alarmPill));
    expect(alarmPill.getAttribute('aria-pressed')).toBe('true');
    expect(allPill.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.data-details-footer').textContent).toContain('1 / 3');

    // Also toggle high-load/abnormal sub-filter inside smart card view if rendered
    const highLoadBtn = container.querySelector('.data-details-highload-toggle');
    if (highLoadBtn) {
        act(() => Simulate.click(highLoadBtn));
        expect(highLoadBtn.getAttribute('aria-pressed')).toBe('true');
    }

    // Click Parameter Count pill -> restores all 3 parameters and resets card sub-filters
    act(() => Simulate.click(allPill));
    expect(allPill.getAttribute('aria-pressed')).toBe('true');
    expect(alarmPill.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.data-details-footer').textContent).toContain('3 / 3');
    const highLoadBtnAfter = container.querySelector('.data-details-highload-toggle');
    if (highLoadBtnAfter) {
        expect(highLoadBtnAfter.getAttribute('aria-pressed')).toBe('false');
    }
});
