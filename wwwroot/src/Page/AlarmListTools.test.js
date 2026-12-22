import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import AlarmListView from './AlarmListView';
import { loadAlarmCatalog } from './alarmListCatalog';
import { t } from '../i18n';
import { alarmListToolsStyle } from './alarmListQuery';

jest.mock('./alarmListCatalog', () => ({ loadAlarmCatalog: jest.fn() }));
jest.mock('./AlarmDetailsDialog', () => props => <section role="dialog" data-initial={props.initialRow}><button onClick={props.onClose}>Close</button></section>);
const data = [
    { id: 'a', DevId: '11', AlarmName: 'UPS minor', AlarmLevel: '2' },
    { id: 'b', DevId: '21', AlarmName: 'Room severe', AlarmLevel: '4' },
    { id: 'c', DevId: '11', AlarmName: 'UPS urgent', AlarmLevel: '5' },
    { id: 'd', DevId: '11', AlarmName: 'UPS severe', AlarmLevel: '4' },
    { id: 'e', DevId: '11', AlarmName: 'UPS major', AlarmLevel: '3' },
    { id: 'f', DevId: '11', AlarmName: 'UPS severe second', AlarmLevel: '4' },
];
const catalog = { devices: [{ id: '11', name: 'Power unit', areaId: '2' }, { id: '21', name: 'Sensor', areaId: '3' }],
    areas: [{ id: '2', name: 'North hall' }, { id: '3', name: 'South hall' }] };
let root, container;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers(); jest.clearAllMocks();
    loadAlarmCatalog.mockResolvedValue(catalog);
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); jest.useRealTimers(); });
const render = async (tools, extra = {}) => {
    await act(async () => root.render(<AlarmListView attrs={{ data }} tools={tools} {...extra} />));
};
const names = () => Array.from(container.querySelectorAll('.alarm-list-row .alarm-list-event')).map(cell => cell.textContent);
const search = query => act(() => Simulate.change(container.querySelector('.alarm-list-tools input'), { target: { value: query } }));
const level = value => act(() => Simulate.change(container.querySelector('.alarm-list-tools select'), { target: { value } }));

test('legacy lists keep their order and hide tools; severity pinning is stable and respects device scope', async () => {
    await render(); expect(names()).toEqual(data.map(row => row.AlarmName));
    expect(container.querySelector('.alarm-list-tools')).toBeNull();
    await render({ severeFirst: true }, { scope: { deviceIds: ['11'] } });
    expect(names()).toEqual(['UPS urgent', 'UPS severe', 'UPS severe second', 'UPS minor', 'UPS major']);
    expect(data[0].id).toBe('a');
});

test('combines keyword and level filters, searches device and area names, and clears without opening details', async () => {
    await render({ quickFilter: true });
    expect(container.querySelector('.alarm-list-tools')).not.toBeNull();
    search('POWER north');
    expect(names()).toHaveLength(5); expect(names()).not.toContain('Room severe');
    level('4'); expect(names()).toEqual(['UPS severe', 'UPS severe second']);
    search('not present'); expect(names()).toHaveLength(0);
    expect(container.querySelector('.alarmList-empty').textContent).toBe(t('alarmListTools.noMatches'));
    act(() => Simulate.click(container.querySelector('.alarm-list-clear')));
    expect(names()).toHaveLength(6); expect(container.querySelector('.alarm-list-tools input').value).toBe('');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
});

test('toolbar interactions do not trigger page actions; runtime pin toggle and details still work', async () => {
    const parent = jest.fn();
    await act(async () => root.render(<div onClick={parent}><AlarmListView attrs={{ data }} tools={{ quickFilter: true }} /></div>));
    expect(container.querySelector('.alarm-list-severe-first')).not.toBeNull();
    act(() => Simulate.click(container.querySelector('.alarm-list-severe-first')));
    expect(names()[0]).toBe('UPS urgent'); expect(parent).not.toHaveBeenCalled();
    act(() => Simulate.keyDown(container.querySelector('.alarm-list-tools input'), { key: 'Enter' }));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    act(() => Simulate.click(container.querySelector('.alarm-list-row')));
    expect(container.querySelector('[role="dialog"]').getAttribute('data-initial')).toBe('c');
});

test('changing a filter applies immediately during hover pause and resets scroll; pending counts only matching alarms', async () => {
    await render({ quickFilter: true }, { playback: { enabled: true } });
    const viewport = container.querySelector('.alarm-list-viewport'); viewport.scrollTop = 90;
    act(() => Simulate.mouseEnter(container.querySelector('.alarmList')));
    level('5'); expect(names()).toEqual(['UPS urgent']); expect(viewport.scrollTop).toBe(0);
    const latest = [{ id: 'new', AlarmName: 'New urgent', AlarmLevel: '5' }, { id: 'ignored', AlarmName: 'New minor', AlarmLevel: '2' }, ...data];
    await render({ quickFilter: true }, { playback: { enabled: true }, attrs: { data: latest } });
    expect(names()).toEqual(['UPS urgent']);
    expect(container.querySelector('.alarm-list-pending').textContent).toContain('1');
    act(() => Simulate.mouseLeave(container.querySelector('.alarmList')));
    expect(names()).toEqual(['New urgent', 'UPS urgent']);
});

test('source changes reset temporary filters and independent instances do not share controls', async () => {
    await render({ quickFilter: true });
    expect(container.querySelector('.alarm-list-tools')).not.toBeNull(); search('minor'); expect(names()).toHaveLength(1);
    await render({ quickFilter: true }, { scope: { sourceHost: 'other:8086' } });
    expect(names()).toHaveLength(6); expect(container.querySelector('.alarm-list-tools input').value).toBe('');
    await render({ quickFilter: true }); expect(names()).toHaveLength(6);
    await act(async () => root.render(<><AlarmListView attrs={{ data }} tools={{ quickFilter: true }} /><AlarmListView attrs={{ data }} tools={{ quickFilter: true }} /></>));
    search('minor');
    expect(container.querySelectorAll('.alarmList')[0].querySelectorAll('.alarm-list-row')).toHaveLength(1);
    expect(container.querySelectorAll('.alarmList')[1].querySelectorAll('.alarm-list-row')).toHaveLength(6);
});

test('search remains usable when catalog metadata fails, shows the failure, and can recover', async () => {
    loadAlarmCatalog.mockRejectedValueOnce(new Error('offline'));
    await render({ quickFilter: true }); search('UPS');
    expect(names()).toHaveLength(5); expect(container.querySelector('[role="alert"]')).not.toBeNull();
    await act(async () => Simulate.click(container.querySelector('.alarm-list-catalog-retry')));
    search('North hall'); expect(names()).toHaveLength(5);
    expect(container.querySelector('[role="alert"]')).toBeNull();
});

test('custom backgrounds keep readable count text and updating appearance preserves active search', async () => {
    await render({ quickFilter: true, backgroundColor: '#ffffff' }, { attrs: { data, theadbgColor: '#354678' } });
    const toolbar = () => container.querySelector('.alarm-list-tools');
    expect(toolbar().style.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(toolbar().style.color).toBe('rgb(0, 0, 0)');
    expect(container.querySelector('thead tr').style.backgroundImage).toBe('none');
    search('minor');
    await render({ quickFilter: true, backgroundColor: '#102535' });
    expect(names()).toEqual(['UPS minor']);
    expect(toolbar().style.color).toBe('rgb(255, 255, 255)');
    expect(alarmListToolsStyle({ backgroundColor: 'invalid' }).backgroundColor).toBe('#102535');
});
