import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import AlarmListView from './AlarmListView';
import { loadAlarmCatalog } from './alarmListCatalog';
import httpsend from '../Assets/httpsend';
import { downloadCsv } from './dataDetailsExport';
import { t } from '../i18n';

jest.mock('./alarmListCatalog', () => ({ loadAlarmCatalog: jest.fn() }));
jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));
jest.mock('./dataDetailsExport', () => ({ ...jest.requireActual('./dataDetailsExport'), downloadCsv: jest.fn() }));
jest.mock('antd', () => ({ Modal: ({ children, title, onCancel, className, style }) => <section role="dialog" className={className} data-background={style && style['--popup-background']}><h2>{title}</h2><button className="test-close" onClick={onCancel}>Close</button>{children}</section> }));
const rows = [{ DeviceName: 'UPS-A', DevId: '11', AlarmName: 'UPS alarm', LevelName: 'Critical', AlarmTime: '2026-10-15 12:00:00' }, { DevName: 'AC-B', DevId: '21', AlarmName: 'Room B alarm', LevelName: 'Minor' }];
const catalog = { devices: [{ id: '11', areaId: '2' }, { id: '21', areaId: '3' }], areas: [{ id: '1', parentId: '0' }, { id: '2', parentId: '1' }, { id: '3', parentId: '0' }], partial: false };
let root, container;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers(); jest.clearAllMocks();
    loadAlarmCatalog.mockResolvedValue(catalog);
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); jest.useRealTimers(); });

test('a failed correlated query cannot be mistaken for zero active alarms and recovers after the next poll', async () => {
    const view = (data, alarmUnavailable) => <AlarmListView attrs={{data,alarmUnavailable}}
        tools={{quickFilter:true,compactCard:true,showCountBadge:true}} correlation={{enabled:true,rules:[]}}/>;
    await act(async()=>root.render(view([],true)));
    expect(container.textContent).toContain(t('ops.alarmStale'));
    expect(container.querySelector('.alarm-list-count-badge')).toBeNull();
    expect(container.querySelector('.alarm-list-compact-list')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
    await act(async()=>root.render(view(rows,false)));
    expect(container.textContent).not.toContain(t('ops.alarmStale'));
    expect(container.textContent).toContain('UPS alarm');
    expect(container.querySelector('input')).not.toBeNull();
});

test('keeps default global behavior, filters device ids without metadata requests, and isolates multiple lists', async () => {
    const data = rows.map((row, index) => ({ ...row, DeviceName: index ? 'Room B sensor' : 'UPS' }));
    await act(async () => root.render(<><AlarmListView attrs={{ data }} /><AlarmListView attrs={{ data }} scope={{ deviceIds: ['21'] }} /></>));
    const lists = container.querySelectorAll('.alarmList');
    expect(lists[0].querySelectorAll('tbody tr').length).toBe(2);
    expect(lists[1].textContent).toContain('Room B alarm');
    expect(lists[1].textContent).not.toContain('UPS alarm');
    expect(loadAlarmCatalog).not.toHaveBeenCalled();
});

test('puts the alarm device before the event in wide lists and before the name in details', async () => {
    loadAlarmCatalog.mockResolvedValue({ ...catalog, devices: [{ id: '11', name: 'Catalog UPS' }] });
    const data = [{ DevId: '11', AlarmName: 'UPS alarm', LevelName: 'Critical', AlarmTime: '2026-10-15 12:00:00' }, { ...rows[1], DevName: 'Room B sensor' }, { AlarmName: 'Unknown device alarm' }];
    await act(async () => root.render(<AlarmListView attrs={{ data, width: 640 }} />));
    const header = selector => Array.from(container.querySelectorAll(selector + ' th'), cell => cell.textContent);
    const firstRow = selector => Array.from(container.querySelectorAll(selector + ' tbody tr:first-child td'), cell => cell.textContent);
    expect(header('.alarmList').slice(0, 2)).toEqual([t('preview.alarmDeviceName'), t('preview.alarmEvent')]);
    expect(firstRow('.alarmList').slice(0, 2)).toEqual(['Catalog UPS', 'UPS alarm']);
    expect(container.querySelector('.alarmList tbody tr:nth-child(2) td').textContent).toBe('Room B sensor');
    expect(container.querySelector('.alarmList tbody tr:nth-child(3) td').textContent).toBe('-');
    await act(async () => Simulate.click(container.querySelector('.alarmList')));
    expect(header('.alarm-details-table').slice(0, 2)).toEqual([t('alarmDetails.alarmDevice'), t('alarmDetails.name')]);
    expect(firstRow('.alarm-details-table').slice(0, 2)).toEqual(['Catalog UPS', 'UPS alarm']);
    expect(header('.alarm-details-table')).toHaveLength(5);
});

test('shows devices alongside events in both layouts and looks up missing names by source', async () => {
    const data = [...rows, { TextMessage: 'Room, TH-01 ,High,4,time' }, { DevID: '42', AlarmName: 'Fault' }];
    loadAlarmCatalog.mockResolvedValue({ devices: [{ id: '42', name: 'UPS-C' }] });
    for (const compactCard of [false, true]) {
        await act(async () => root.render(<AlarmListView attrs={{ data }} tools={{ compactCard }} scope={{ sourceHost: 'host:8086' }} />));
        expect(Array.from(container.querySelectorAll('.alarm-list-device'), el => el.textContent)).toEqual(['UPS-A', 'AC-B', 'TH-01', 'UPS-C']);
        expect(container.querySelectorAll('.alarm-list-event')[2].textContent).toBe('High');
    }
    expect(loadAlarmCatalog).toHaveBeenCalledWith('host:8086', { force: false });
});

test('keeps device, event, level and time on the same row in wide filtered lists', async () => {
    await act(async () => root.render(<AlarmListView attrs={{ data: rows, width: 893 }} tools={{ quickFilter: true }} />));
    expect(container.querySelectorAll('thead th')).toHaveLength(4);
    expect(Array.from(container.querySelectorAll('tbody tr:first-child td'), cell => cell.textContent))
        .toEqual(['UPS-A', 'UPS alarm', 'Critical', '2026-10-15 12:00:00']);
});

test('preserves both names when resizing across the device column breakpoint', async () => {
    const data = [{ DevId: '75', DeviceName: 'Panel A', TextMessage: 'Room,Old label,Phase C low,3,time' }];
    for (const width of [778, 559, 560]) {
        await act(async () => root.render(<AlarmListView attrs={{ data, width }} />));
        const cells = container.querySelectorAll('.alarm-list-row td');
        expect(cells.length).toBe(width >= 560 ? 4 : 3);
        expect(container.querySelectorAll('thead th').length).toBe(cells.length);
        expect(cells[0].querySelector('.alarm-list-device').textContent).toBe('Panel A');
        expect(cells[width >= 560 ? 1 : 0].querySelector('.alarm-list-event').textContent).toBe('Phase C low');
    }
    expect(loadAlarmCatalog).not.toHaveBeenCalled();
});

test('refreshes area membership when the alarm rows themselves have not changed', async () => {
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} scope={{ areaIds: ['1'], sourceHost: 'host:8086' }} />));
    expect(container.textContent).toContain('UPS alarm'); expect(container.textContent).not.toContain('Room B alarm');
    loadAlarmCatalog.mockResolvedValue({ ...catalog, devices: [{ id: '11', areaId: '3' }, { id: '21', areaId: '2' }] });
    await act(async () => jest.advanceTimersByTime(30000));
    expect(container.textContent).not.toContain('UPS alarm'); expect(container.textContent).toContain('Room B alarm');
});

test('fails closed when area metadata is unavailable and recovers through retry', async () => {
    loadAlarmCatalog.mockRejectedValueOnce(new Error('offline'));
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} scope={{ areaIds: ['1'] }} />));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.textContent).not.toContain('UPS alarm'); expect(container.textContent).not.toContain('Room B alarm');
    await act(async () => Simulate.click(container.querySelector('button')));
    expect(container.textContent).toContain('UPS alarm'); expect(container.querySelector('[role="alert"]')).toBeNull();
});

test('ignores late metadata from a previous server when the source changes', async () => {
    let resolveOld;
    loadAlarmCatalog.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} scope={{ areaIds: ['1'], sourceHost: 'old:8086' }} />));
    loadAlarmCatalog.mockResolvedValue({ ...catalog, devices: [] });
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} scope={{ areaIds: ['1'], sourceHost: 'new:8086' }} />));
    await act(async () => resolveOld(catalog));
    expect(container.textContent).not.toContain('UPS alarm');
});

test('opens scoped details by click and keyboard, stops parent actions, closes and keeps lists isolated', async () => {
    const parent = jest.fn();
    await act(async () => root.render(<div onClick={parent}><AlarmListView attrs={{ data: rows }} scope={{ deviceIds: ['21'] }} /><AlarmListView attrs={{ data: rows }} /></div>));
    await act(async () => Simulate.click(container.querySelector('.alarmList'), { button: 0 }));
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull(); expect(dialog.textContent).toContain('Room B alarm'); expect(dialog.textContent).not.toContain('UPS alarm');
    expect(parent).not.toHaveBeenCalled();
    act(() => Simulate.click(dialog.querySelector('.test-close')));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => Simulate.keyDown(container.querySelector('.alarmList'), { key: 'Enter' }));
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(1);
});

test('filters details and exports only matches, showing complete content and zero values safely', async () => {
    const data = [
        { DevId: '11', AlarmName: 'UPS alarm', AlarmLevel: '5', AlarmTime: '2026-10-15 12:00:00', TextMessage: '=unsafe, full content', AlarmValue: 0, Threshold: 0 },
        { DevId: '21', AlarmName: 'Room B alarm', AlarmLevel: '2', AlarmTime: '2026-10-15 12:01:00' },
    ];
    await act(async () => root.render(<AlarmListView attrs={{ data }} />));
    await act(async () => Simulate.click(container.querySelector('.alarmList')));
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog.querySelector('.alarm-details-selected').textContent).toContain('=unsafe, full content');
    expect(dialog.querySelector('[data-field="value"]').textContent).toContain('0');
    expect(dialog.querySelector('[data-field="threshold"]').textContent).toContain('0');
    act(() => Simulate.change(dialog.querySelector('input[type="search"]'), { target: { value: 'ups' } }));
    act(() => Simulate.click(dialog.querySelector('.alarm-details-export')));
    const csv = downloadCsv.mock.calls[0][1];
    expect(csv).toContain('UPS alarm'); expect(csv).not.toContain('Room B alarm'); expect(csv).toContain("'=unsafe");
    act(() => Simulate.change(dialog.querySelector('.alarm-details-level-filter'), { target: { value: '2' } }));
    expect(dialog.querySelector('.alarm-details-export').disabled).toBe(true);
    expect(dialog.querySelector('.alarm-details-selected')).toBeNull();
});

test('refreshes the same source without broadening scope and preserves rows with an error on failure', async () => {
    httpsend.getDataFrom.mockResolvedValueOnce({ code: 100, data: [
        { DevId: '21', TypeName: 'New scoped alarm', update_time: 'now', AlarmLevel: '4' },
        { DevId: '11', TypeName: 'Excluded alarm' },
    ] }).mockRejectedValueOnce(new Error('offline'));
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} scope={{ deviceIds: ['21'], sourceHost: 'host:8086' }} />));
    await act(async () => Simulate.click(container.querySelector('.alarmList')));
    await act(async () => Simulate.click(container.querySelector('.alarm-details-refresh')));
    const dialog = container.querySelector('[role="dialog"]');
    expect(httpsend.getDataFrom).toHaveBeenCalledWith('host:8086', 'GetAlarmListKey', { type: '1', ComboBox: 'all' });
    expect(dialog.textContent).toContain('New scoped alarm'); expect(dialog.textContent).not.toContain('Excluded alarm');
    await act(async () => Simulate.click(container.querySelector('.alarm-details-refresh')));
    expect(dialog.querySelector('[role="alert"]').textContent).toContain(t('alarmDetails.refreshFailed'));
    expect(dialog.textContent).toContain('New scoped alarm');
});

test('pages large alarm lists and follows live updates without keeping removed selections', async () => {
    const data = Array.from({ length: 45 }, (_, index) => ({ id: String(index), DevId: '11', AlarmName: 'Event ' + index }));
    await act(async () => root.render(<AlarmListView attrs={{ data }} />));
    await act(async () => Simulate.click(container.querySelector('.alarmList')));
    expect(container.querySelectorAll('.alarm-details-table tbody tr').length).toBe(20);
    act(() => Simulate.click(container.querySelector('.alarm-details-export')));
    expect(downloadCsv.mock.calls[0][1]).toContain('Event 44');
    act(() => Simulate.click(container.querySelector('.alarm-details-next')));
    expect(container.querySelector('.alarm-details-table tbody').textContent).toContain('Event 20');
    act(() => Simulate.click(container.querySelector('.alarm-details-table tbody button')));
    expect(container.querySelector('.alarm-details-selected').textContent).toContain('Event 20');
    await act(async () => root.render(<AlarmListView attrs={{ data: [{ id: 'new', DevId: '11', AlarmName: 'Latest event' }] }} />));
    expect(container.querySelector('.alarm-details-selected').textContent).toContain('Latest event');
    expect(container.querySelector('.alarm-details-selected').textContent).not.toContain('Event 20');
});

test('selects the clicked alarm, ignores right clicks and supports device filters', async () => {
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} />));
    act(() => Simulate.click(container.querySelector('.alarmList'), { button: 2 }));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => Simulate.click(container.querySelectorAll('.alarmList tbody tr')[1]));
    expect(container.querySelector('.alarm-details-selected').textContent).toContain('Room B alarm');
    act(() => Simulate.change(container.querySelector('.alarm-details-tools select:not(.alarm-details-level-filter)'), { target: { value: '11' } }));
    expect(container.querySelector('.alarm-details-selected').textContent).toContain('UPS alarm');
    expect(container.querySelector('.alarm-details-table tbody').textContent).not.toContain('Room B alarm');
});

test('ignores a late refresh from another source and rejects malformed success responses', async () => {
    let resolveOld;
    httpsend.getDataFrom.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} scope={{ sourceHost: 'old:8086' }} />));
    await act(async () => Simulate.click(container.querySelector('.alarmList')));
    await act(async () => Simulate.click(container.querySelector('.alarm-details-refresh')));
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} scope={{ sourceHost: 'new:8086', deviceIds: ['21'] }} />));
    await act(async () => resolveOld({ code: 100, data: [{ DevId: '21', AlarmName: 'Stale source' }] }));
    expect(container.querySelector('[role="dialog"]').textContent).not.toContain('Stale source');
    httpsend.getDataFrom.mockResolvedValueOnce({ code: 100, data: { info: [] } });
    await act(async () => Simulate.click(container.querySelector('.alarm-details-refresh')));
    expect(container.querySelector('[role="dialog"] [role="alert"]').textContent).toContain(t('alarmDetails.refreshFailed'));
    expect(container.querySelector('.alarm-details-table').textContent).toContain('Room B alarm');
});

test('closes with Escape even when refresh has returned focus to the preview body', async () => {
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} />));
    await act(async () => Simulate.click(container.querySelector('.alarmList')));
    act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
});

test('keeps the last scoped rows when both alarm and catalog refresh fail', async () => {
    await act(async () => root.render(<AlarmListView attrs={{ data: rows }} scope={{ areaIds: ['1'] }} />));
    await act(async () => Simulate.click(container.querySelector('.alarmList')));
    loadAlarmCatalog.mockRejectedValueOnce(new Error('offline'));
    httpsend.getDataFrom.mockRejectedValueOnce(new Error('offline'));
    await act(async () => Simulate.click(container.querySelector('.alarm-details-refresh')));
    expect(container.querySelector('.alarm-details-table').textContent).toContain('UPS alarm');
    expect(container.querySelector('.alarm-details-table').textContent).not.toContain('Room B alarm');
    expect(container.querySelectorAll('[role="dialog"] [role="alert"]').length).toBe(2);
});

test('details inherit quick filters and severe priority, exporting only sorted matching rows', async () => {
    const data = [
        { id: 'low', DevId: '11', AlarmName: 'UPS low', AlarmLevel: '2' },
        { id: 'other', DevId: '21', AlarmName: 'Room severe', AlarmLevel: '4' },
        { id: 'high', DevId: '11', AlarmName: 'UPS urgent', AlarmLevel: '5' },
    ];
    await act(async () => root.render(<AlarmListView attrs={{ data }} tools={{ quickFilter: true, severeFirst: true }} backgroundColor="#f5eddb" />));
    act(() => Simulate.change(container.querySelector('.alarm-list-tools input'), { target: { value: 'UPS' } }));
    act(() => Simulate.click(container.querySelector('.alarm-list-row')));
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog.getAttribute('data-background')).toBe('#f5eddb');
    expect(dialog.querySelector('input[type="search"]').value).toBe('UPS');
    expect(dialog.querySelector('.alarm-details-priority').getAttribute('aria-pressed')).toBe('true');
    expect(dialog.querySelector('.alarm-details-selected').textContent).toContain('UPS urgent');
    act(() => Simulate.click(dialog.querySelector('.alarm-details-export')));
    const csv = downloadCsv.mock.calls[0][1];
    expect(csv).not.toContain('Room severe'); expect(csv.indexOf('UPS urgent')).toBeLessThan(csv.indexOf('UPS low'));
    act(() => Simulate.click(dialog.querySelector('.alarm-details-priority')));
    expect(dialog.querySelector('.alarm-details-table tbody tr:first-child').textContent).toContain('UPS low');
});
