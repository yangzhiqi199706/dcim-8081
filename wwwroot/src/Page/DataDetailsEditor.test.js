import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import DataDetailsEditor from './DataDetailsEditor';
import { detailDeviceKey, loadDetailCatalog } from './dataDetails';
import { t } from '../i18n';

jest.mock('./dataDetails', () => ({ ...jest.requireActual('./dataDetails'), loadDetailCatalog: jest.fn() }));
jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));
jest.mock('antd', () => ({
    Select: ({ options = [], value = [], onChange, mode, labelInValue, ...props }) => <>
        {labelInValue && <span className="selected-parameter-labels">{value.map(item => item.label).join(' | ')}</span>}
        <select multiple={mode === 'multiple'} value={labelInValue ? value.map(item => item.value) : value}
            aria-label={props['aria-label']} onChange={event => {
                const selected = Array.from(event.target.options).filter(option => option.selected);
                onChange(labelInValue ? selected.map(option => ({ value: option.value, label: option.textContent })) : selected.map(option => option.value));
            }}>
            {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
    </>,
}));

const devices = [{ id: '1', name: 'UPS', sourceHost: '' }, { id: '2', name: 'AC', sourceHost: '' }];
const parameter = (deviceId, name, cmdtype = 'A') => ({ kind: 'device', deviceId, deviceName: deviceId === '1' ? 'UPS' : 'AC', name, cmdtype, sourceHost: '' });
const parameters = [parameter('1', 'Current'), parameter('1', 'Current', 'B'), parameter('1', 'Voltage'), parameter('2', 'Current'),
    { kind: 'custom', paramId: '9', name: 'Total current', sourceHost: '' }];
let container, root, current, changed, source;
const render = () => root.render(<DataDetailsEditor value={current} onChange={changed} sourceHost={source} />);
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    loadDetailCatalog.mockResolvedValue({ devices, parameters, partial: false });
    source = '';
    current = { mode: 'parameters', devices: [], groups: [{ id: 'g1', name: 'Power', parameters: [] }, { id: 'g2', name: 'Cooling', parameters: [] }] };
    changed = jest.fn(next => { current = next; render(); });
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const groupAt = index => container.querySelectorAll('.data-details-group-editor')[index];
const filterDevices = (group, keys) => {
    const select = group.querySelector(`select[aria-label="${t('dataDetails.filterDevices')}"]`);
    expect(select).not.toBeNull();
    Array.from(select.options).forEach(option => { option.selected = keys.includes(option.value); });
    act(() => Simulate.change(select));
};
const search = (group, value) => {
    const input = group.querySelector(`input[aria-label="${t('dataDetails.searchParameters')}"]`);
    expect(input).not.toBeNull();
    act(() => Simulate.change(input, { target: { value } }));
};
const optionLabels = group => Array.from(group.querySelector(`select[aria-label="${t('dataDetails.parameters')}"]`).options).map(option => option.textContent);
const selectAll = group => {
    const button = group.querySelector('.data-details-select-all');
    expect(button).not.toBeNull();
    act(() => Simulate.click(button));
};

test('combines device filtering and case-insensitive partial parameter search without changing selections', async () => {
    await act(async () => render());
    filterDevices(groupAt(0), [detailDeviceKey(devices[0])]);
    search(groupAt(0), '  CuRr  ');
    expect(optionLabels(groupAt(0))).toEqual(['UPS / Current (A)', 'UPS / Current (B)']);
    expect(optionLabels(groupAt(1))).toHaveLength(5);
    expect(changed).not.toHaveBeenCalled();
    filterDevices(groupAt(0), [detailDeviceKey(devices[0]), detailDeviceKey(devices[1])]);
    expect(optionLabels(groupAt(0))).toHaveLength(3);
    filterDevices(groupAt(0), []);
    expect(optionLabels(groupAt(0))).toHaveLength(4);
});

test('selects only filtered results, retains other selections and never duplicates parameters', async () => {
    current.groups[0].parameters = [parameters[3], parameters[0]];
    await act(async () => render());
    filterDevices(groupAt(0), [detailDeviceKey(devices[0])]);
    search(groupAt(0), 'curr');
    selectAll(groupAt(0));
    expect(current.groups[0].parameters).toEqual([parameters[3], parameters[0], parameters[1]]);
    expect(current.groups[1].parameters).toEqual([]);
    expect(groupAt(0).querySelector('.data-details-select-all').disabled).toBe(true);
    expect(groupAt(0).querySelector('.selected-parameter-labels').textContent).toContain('AC / Current (A)');
    search(groupAt(0), 'volt');
    expect(current.groups[0].parameters).toHaveLength(3);
    selectAll(groupAt(0));
    expect(current.groups[0].parameters).toEqual([parameters[3], parameters[0], parameters[1], parameters[2]]);
});

test('filters custom parameters separately from device parameters', async () => {
    await act(async () => render());
    const select = groupAt(0).querySelector(`select[aria-label="${t('dataDetails.filterDevices')}"]`);
    expect(select).not.toBeNull();
    const customOption = Array.from(select.options).find(option => option.textContent === t('dataDetails.customParameter'));
    expect(customOption).toBeDefined();
    filterDevices(groupAt(0), [customOption.value]);
    search(groupAt(0), 'current');
    expect(optionLabels(groupAt(0))).toEqual([`${t('dataDetails.customParameter')} / Total current`]);
    selectAll(groupAt(0));
    expect(current.groups[0].parameters).toEqual([parameters[4]]);
});

test('keeps saved unavailable parameters selectable and disables select all when no results match', async () => {
    const saved = { kind: 'device', deviceId: 'offline', deviceName: 'Saved device', name: 'Saved current', cmdtype: 'C', sourceHost: '' };
    current.groups[0].parameters = [saved];
    loadDetailCatalog.mockResolvedValue({ devices: [], parameters: [], partial: true });
    await act(async () => render());
    filterDevices(groupAt(0), [detailDeviceKey({ id: saved.deviceId, sourceHost: '' })]);
    search(groupAt(0), 'saved');
    expect(optionLabels(groupAt(0))).toEqual(['Saved device / Saved current (C)']);
    search(groupAt(0), 'no-match');
    expect(optionLabels(groupAt(0))).toEqual([]);
    expect(groupAt(0).querySelector('.data-details-select-all').disabled).toBe(true);
    expect(current.groups[0].parameters).toEqual([saved]);
    expect(groupAt(0).querySelector('.selected-parameter-labels').textContent).toContain('Saved current');
});

test('resets transient filters when the data source changes', async () => {
    await act(async () => render());
    filterDevices(groupAt(0), [detailDeviceKey(devices[0])]);
    search(groupAt(0), 'no-match');
    source = '192.168.0.22';
    await act(async () => render());
    expect(groupAt(0).querySelector(`input[aria-label="${t('dataDetails.searchParameters')}"]`).value).toBe('');
    expect(optionLabels(groupAt(0))).toHaveLength(5);
    expect(changed).not.toHaveBeenCalled();
});
