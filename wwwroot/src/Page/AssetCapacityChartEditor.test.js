import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import AssetCapacityChartEditor from './AssetCapacityChartEditor';
import { loadCabinetCatalog } from './cabinetAssetsApi';

jest.mock('./cabinetAssetsApi', () => ({ loadCabinetCatalog: jest.fn() }));
jest.mock('../i18n', () => ({ t: key => key }));

const cabinets = [
    { id: '7', name: 'A-1', column: 'A', serverId: '1', areaId: '2' },
    { id: '8', name: 'B-1', column: 'B', serverId: '1', areaId: '2' },
    { id: '9', name: 'A-1', column: 'A', serverId: '1', areaId: '3' },
];

let host;
let root;
let update;
let value;
let kind;

const field = key => host.querySelector(`[aria-label="assetCharts.${key}"]`);
const change = (key, next) => act(() => Simulate.change(field(key), { target: { value: next } }));
const checkbox = name => Array.from(host.querySelectorAll('label')).find(label => label.textContent === name).querySelector('input');
const render = () => root.render(<AssetCapacityChartEditor kind={kind} value={value} onChange={update} />);

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    loadCabinetCatalog.mockReset();
    loadCabinetCatalog.mockResolvedValue(cabinets);
    value = {};
    kind = 'columnCapacity';
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    update = jest.fn(next => { value = JSON.parse(JSON.stringify(next)); render(); });
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

test('asset status stays global without requesting the cabinet catalog', async () => {
    kind = 'assetStatus';
    await act(async () => render());
    expect(host.textContent).toContain('assetCharts.allAssets');
    expect(field('server')).toBeNull();
    expect(field('assetCategory')).toBeNull();
    expect(loadCabinetCatalog).not.toHaveBeenCalled();
    change('variant', 'pie');
    expect(value.variant).toBe('pie');
});

test('cabinet scope follows the hierarchy and saves multiple cabinet IDs', async () => {
    value = { serverId: '1', areaId: '2' };
    await act(async () => render());
    expect(host.textContent).not.toContain('A-1 / 3 / 1');
    act(() => Simulate.change(checkbox('A-1 / 2 / 1'), { target: { checked: true } }));
    act(() => Simulate.change(checkbox('B-1 / 2 / 1'), { target: { checked: true } }));
    expect(value.cabinetIds).toEqual(['7', '8']);
    change('area', '3');
    expect(value).toMatchObject({ areaId: '3', column: '', cabinetIds: [] });
    expect(checkbox('A-1 / 3 / 1').checked).toBe(false);
});

test('a failed catalog read retains saved cabinet IDs until the user edits the scope', async () => {
    value = { cabinetIds: ['9'] };
    loadCabinetCatalog.mockRejectedValueOnce(new Error('cabinetAssets.authRequired'));
    await act(async () => render());
    expect(host.querySelector('[role="alert"]').textContent).toBe('assetCharts.catalogAuthRequired');
    expect(checkbox('9').checked).toBe(true);
    expect(update).not.toHaveBeenCalled();
    await act(async () => Simulate.click(field('refreshCatalog')));
    expect(loadCabinetCatalog).toHaveBeenCalledTimes(2);
    expect(checkbox('A-1 / 3 / 1').checked).toBe(true);
});

test('an incomplete cabinet scope prompts for a server and area or a cabinet selection', async () => {
    await act(async () => render());
    expect(host.textContent).toContain('assetCharts.cabinetScopeHint');
    change('server', '1');
    expect(host.textContent).toContain('assetCharts.cabinetScopeHint');
    change('area', '2');
    expect(host.textContent).not.toContain('assetCharts.cabinetScopeHint');
    expect(host.querySelector('summary').textContent).toContain('assetCharts.allCabinets');
});

test('server and cabinet choices with matching names show their identifiers', async () => {
    loadCabinetCatalog.mockResolvedValue([
        { ...cabinets[0], serverName: 'Server', areaName: 'Room' },
        { ...cabinets[2], serverId: '2', serverName: 'Server', areaName: 'Room' },
    ]);
    await act(async () => render());
    expect(Array.from(field('server').options).map(option => option.textContent)).toEqual([
        'assetCharts.allServers', 'Server (1)', 'Server (2)',
    ]);
    expect(checkbox('A-1 / Room / Server (7)').checked).toBe(false);
    expect(checkbox('A-1 / Room / Server (9)').checked).toBe(false);
});

test('rank thresholds save only a valid ascending set and retain the capacity palette', async () => {
    kind = 'cabinetRank';
    value = { thresholds: [50, 70, 90], capacityColors: ['#112233', '#223344', '#334455', '#445566'] };
    await act(async () => render());
    const first = host.querySelector('.asset-chart-editor-thresholds input[type="number"]');
    act(() => Simulate.change(first, { target: { value: '95' } }));
    act(() => Simulate.blur(first));
    expect(host.querySelector('[role="alert"]').textContent).toBe('assetCharts.invalidThresholds');
    expect(update).not.toHaveBeenCalled();
    act(() => Simulate.change(first, { target: { value: '60' } }));
    act(() => Simulate.blur(first));
    expect(value.thresholds).toEqual([60, 70, 90]);
    expect(value.capacityColors).toEqual(['#112233', '#223344', '#334455', '#445566']);
});
