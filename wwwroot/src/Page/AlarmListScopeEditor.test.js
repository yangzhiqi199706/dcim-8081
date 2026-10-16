import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import AlarmListScopeEditor from './AlarmListScopeEditor';
import ElementAttr from './ElementAttr';
import templates from './Data/ScreenTemplate.json';
import { loadAlarmCatalog } from './alarmListCatalog';
import httpsend from '../Assets/httpsend';
import { t } from '../i18n';

jest.mock('./alarmListCatalog', () => ({ loadAlarmCatalog: jest.fn() }));
jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('antd', () => ({ Button: ({ children }) => <button>{children}</button>, Select: props => {
    if (!props['aria-label'] || props.mode !== 'multiple') return <div />;
    return <select multiple aria-label={props['aria-label']} value={(props.value || []).map(item => item.value)}
        onChange={event => props.onChange(Array.from(event.target.selectedOptions).map(option => ({ value: option.value })))}>
        {(props.options || []).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>;
} }));
const catalog = { areasLoaded: true, devicesLoaded: true,
    areas: [{ id: '1', name: 'Building', parentId: '0' }, { id: '2', name: 'Room', parentId: '1' }, { id: '3', name: 'Other room', parentId: '0' }],
    devices: [{ id: '11', name: 'UPS', areaId: '2' }, { id: '12', name: 'AC', areaId: '2' }, { id: '21', name: 'Sensor', areaId: '3' }] };
let root, container;
const select = (label, values) => Simulate.change(container.querySelector(`select[aria-label="${label}"]`), { target: { selectedOptions: values.map(value => ({ value })) } });
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks(); loadAlarmCatalog.mockResolvedValue(catalog);
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataVideo.mockResolvedValue(null);
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

test('links multi-device options to descendant areas, clears incompatible devices and restores all options on clear', async () => {
    let scope = { areaIds: [], deviceIds: ['21', '11'] };
    const render = () => root.render(<AlarmListScopeEditor value={scope} sourceHost="192.168.0.22:8086" onChange={next => { scope = next; render(); }} />);
    await act(async () => render());
    act(() => select(t('alarmListFilter.areas'), ['1']));
    expect(scope.deviceIds).toEqual(['11']);
    expect(Array.from(container.querySelectorAll(`select[aria-label="${t('alarmListFilter.devices')}"] option`)).map(option => option.value)).toEqual(['11', '12']);
    act(() => select(t('alarmListFilter.devices'), ['11', '12']));
    expect(scope).toMatchObject({ areaIds: ['1'], deviceIds: ['11', '12'], sourceHost: '192.168.0.22:8086' });
    act(() => select(t('alarmListFilter.areas'), []));
    expect(scope.deviceIds).toEqual(['11', '12']);
    expect(container.querySelectorAll(`select[aria-label="${t('alarmListFilter.devices')}"] option`).length).toBe(3);
});

test('preserves selections during a catalog failure and can retry', async () => {
    loadAlarmCatalog.mockRejectedValueOnce(new Error('offline'));
    const onChange = jest.fn();
    const scope = { areaIds: ['1'], deviceIds: ['11'], areas: [{ id: '1', name: 'Saved area' }], devices: [{ id: '11', name: 'Saved device' }] };
    await act(async () => root.render(<AlarmListScopeEditor value={scope} onChange={onChange} />));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => Simulate.click(container.querySelector('button')));
    expect(loadAlarmCatalog).toHaveBeenLastCalledWith('', { force: true });
    expect(container.querySelector('[role="alert"]')).toBeNull();
});

test('injects filters into an old alarm template and persists them through serialization and remount', async () => {
    let current = { ...JSON.parse(JSON.stringify(templates.find(item => item.moduleJson.children[0].className === 'alarmList'))), id: 'alarm', x: 0, y: 0, draggable: true };
    const initialChild = JSON.stringify(current.moduleJson.children);
    const render = () => root.render(<ElementAttr dragShape={current} globalDataSourceHost="192.168.0.22" onChange={next => { current = JSON.parse(JSON.stringify(next)); render(); }} />);
    await act(async () => render());
    expect(container.textContent).toContain(t('alarmListFilter.title'));
    act(() => select(t('alarmListFilter.areas'), ['1']));
    act(() => select(t('alarmListFilter.devices'), ['12']));
    expect(current.moduleJson.attrs.alarmListFilter).toMatchObject({ areaIds: ['1'], deviceIds: ['12'], sourceHost: '192.168.0.22:8086' });
    expect(JSON.stringify(current.moduleJson.children)).toBe(initialChild);
    await act(async () => root.render(null));
    await act(async () => render());
    expect(Array.from(container.querySelector(`select[aria-label="${t('alarmListFilter.devices')}"]`).selectedOptions).map(option => option.value)).toEqual(['12']);
});

test('adds playback settings to legacy templates and preserves filter, child data and serialized values', async () => {
    let current = { ...JSON.parse(JSON.stringify(templates.find(item => item.moduleJson.children[0].className === 'alarmList'))), id: 'playback' };
    current.moduleJson.attrs.alarmListFilter = { deviceIds: ['11'] };
    const initialChild = JSON.stringify(current.moduleJson.children);
    const render = () => root.render(<ElementAttr dragShape={current} onChange={next => { current = JSON.parse(JSON.stringify(next)); render(); }} />);
    await act(async () => render());
    const toggle = () => container.querySelector('[aria-label="' + t('alarmListPlayback.enabled') + '"]');
    expect(toggle()).not.toBeNull(); expect(toggle().getAttribute('aria-checked')).toBe('false');
    act(() => Simulate.click(toggle()));
    act(() => Simulate.change(container.querySelector('[aria-label="' + t('alarmListPlayback.interval') + '"]'), { target: { value: '5' } }));
    act(() => Simulate.click(container.querySelector('[aria-label="' + t('alarmListPlayback.pauseOnHover') + '"]')));
    expect(current.moduleJson.attrs.alarmListPlayback).toEqual({ enabled: true, intervalSeconds: 5, pauseOnHover: false });
    expect(current.moduleJson.attrs.alarmListFilter).toEqual({ deviceIds: ['11'] });
    expect(JSON.stringify(current.moduleJson.children)).toBe(initialChild);
    await act(async () => root.render(null)); await act(async () => render());
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('[type="number"]').value).toBe('5');
});

test('persists quick filtering and severity priority without altering playback or child resources', async () => {
    let current = { ...JSON.parse(JSON.stringify(templates.find(item => item.moduleJson.children[0].className === 'alarmList'))), id: 'quick-tools' };
    current.moduleJson.attrs.alarmListPlayback = { enabled: true, intervalSeconds: 5, pauseOnHover: true };
    const originalChildren = JSON.stringify(current.moduleJson.children);
    const render = () => root.render(<ElementAttr dragShape={current} onChange={next => { current = JSON.parse(JSON.stringify(next)); render(); }} />);
    await act(async () => render());
    const toggle = key => container.querySelector('[role="switch"][aria-label="' + t('alarmListTools.' + key) + '"]');
    expect(toggle('quickFilter')).not.toBeNull(); expect(toggle('quickFilter').getAttribute('aria-checked')).toBe('false');
    act(() => Simulate.click(toggle('quickFilter'))); act(() => Simulate.click(toggle('severeFirst')));
    expect(current.moduleJson.attrs.alarmListTools).toEqual({ quickFilter: true, severeFirst: true });
    expect(current.moduleJson.attrs.alarmListPlayback.intervalSeconds).toBe(5);
    expect(JSON.stringify(current.moduleJson.children)).toBe(originalChildren);
    await act(async () => root.render(null)); await act(async () => render());
    expect(toggle('quickFilter').getAttribute('aria-checked')).toBe('true');
    expect(toggle('severeFirst').getAttribute('aria-checked')).toBe('true');
    act(() => Simulate.change(container.querySelector('[aria-label="' + t('alarmListTools.backgroundColor') + '"]'), { target: { value: '#f2e5c4' } }));
    act(() => Simulate.click(toggle('severeFirst')));
    expect(current.moduleJson.attrs.alarmListTools).toEqual({ quickFilter: true, severeFirst: false, backgroundColor: '#f2e5c4' });
    expect(JSON.stringify(current.moduleJson.children)).toBe(originalChildren);
    await act(async () => root.render(null)); await act(async () => render());
    expect(container.querySelector('[aria-label="' + t('alarmListTools.backgroundColor') + '"]').value).toBe('#f2e5c4');
});
