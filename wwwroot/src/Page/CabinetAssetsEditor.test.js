import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import CabinetAssetsEditor from './CabinetAssetsEditor';
import { normalizeCabinetConfig } from './cabinetAssets';
import { loadCabinetCatalog } from './cabinetAssetsApi';
import { t } from '../i18n';
jest.mock('./cabinetAssetsApi', () => ({ loadCabinetCatalog: jest.fn() }));
jest.mock('antd', () => ({Modal: ({children}) => <section role="dialog">{children}</section>}));
const cabinets = [{ id: '7', name: 'A-1', column: 'A', serverId: '1', serverName: 'Server', areaId: '2', areaName: 'Room' },
    { id: '8', name: 'B-1', column: 'B', serverId: '1', areaId: '2' }];
let host, root, value, update;
const field = key => host.querySelector(`[aria-label="${t('cabinetAssets.' + key)}"]`);
const change = (key, val) => act(() => Simulate.change(field(key), { target: { value: val } }));
const render = () => root.render(<CabinetAssetsEditor value={value} onChange={update} />);
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true; loadCabinetCatalog.mockReset(); loadCabinetCatalog.mockResolvedValue(cabinets);
    value = normalizeCabinetConfig(); host = document.createElement('div');document.body.appendChild(host);root=createRoot(host);
    update = jest.fn(next => { value = JSON.parse(JSON.stringify(next)); render(); });
});
afterEach(() => { act(() => root.unmount());host.remove(); });
test('active designer batch entry forwards confirmed cabinets without changing the source binding', async () => {
    const create = jest.fn();
    const source = {id: 'source', y: 0, height: 96, moduleJson: {attrs: {cabinetAssets: {...value, serverId: '1', areaId: '2'}}}};
    await act(async () => root.render(<CabinetAssetsEditor value={value} onChange={update} batchSource={source}
        batchContext={{stageWidth: 1920, stageHeight: 1080, existingCabinetIds: ['7']}} onBatchCreate={create}/>));
    const entry = host.querySelector(`[aria-label="${t('cabinetAssets.batchTitle')}"]`);
    expect(entry).not.toBeNull();
    await act(async () => Simulate.click(entry));
    const click = key => Simulate.click(Array.from(host.querySelectorAll('button')).find(node => node.textContent === t('cabinetAssets.' + key)));
    act(() => click('batchSelectAll')); act(() => click('batchPreview'));
    expect(create).not.toHaveBeenCalled();
    act(() => click('batchConfirm'));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({sourceId: 'source', ids: ['8']}));
    expect(update).not.toHaveBeenCalled();
});
test('filters columns, selects one cabinet and clears the saved cabinet on explicit scope changes', async () => {
    await act(async () => render());
    change('column', 'A'); expect(field('cabinet').options).toHaveLength(2);
    change('cabinet', '7'); expect(value).toMatchObject({ cabinetId: '7', cabinetName: 'A-1' });
    change('column', 'B'); expect(value.cabinetId).toBe('');
    expect(update.mock.calls.every(args => args.length === 1)).toBe(true);
});
test('keeps a saved cabinet during loading failures and makes retry explicit', async () => {
    value = normalizeCabinetConfig({ cabinetId: '7', cabinetName: 'Saved cabinet' });
    loadCabinetCatalog.mockRejectedValueOnce(new Error('cabinetAssets.authRequired'));
    await act(async () => render());
    expect(value.cabinetId).toBe('7'); expect(field('cabinet').value).toBe('7'); expect(update).not.toHaveBeenCalled();
    await act(async () => Simulate.click(field('refreshCatalog')));
    expect(loadCabinetCatalog).toHaveBeenCalledTimes(2);expect(value.cabinetId).toBe('7');
});

test('saves the transparent appearance and retains it when applying the 25-column preset', async () => {
    const onResize = jest.fn();
    const renderWithSizePresets = () => root.render(<CabinetAssetsEditor value={value} onChange={update} onResize={onResize} />);
    update = jest.fn(next => {
        value = JSON.parse(JSON.stringify(next));
        renderWithSizePresets();
    });
    await act(async () => renderWithSizePresets());
    const choice = field('appearance').querySelector('option[value="transparent"]');
    expect(choice).not.toBeNull();
    expect(choice.textContent).toBe(t('cabinetAssets.appearance_transparent'));
    change('appearance', 'transparent');
    expect(field('appearance').value).toBe('transparent');
    act(() => Simulate.click(field('preset_25')));
    expect(onResize).toHaveBeenCalledWith(70, 96, { compact: true, appearance: 'transparent' });
});

test('invalid thresholds do not silently change saved colors or values, while valid edits preserve focus', async () => {
    await act(async () => render());
    const inputs=host.querySelectorAll('.ca-threshold input[type=number]');
    inputs[0].focus();act(()=>Simulate.change(inputs[0],{target:{value:'95'}}));act(()=>Simulate.blur(inputs[0]));
    expect(value.thresholds).toEqual([25,50,75]);expect(host.querySelector('[role=alert]')).not.toBeNull();
    act(()=>Simulate.change(inputs[0],{target:{value:'30'}}));act(()=>Simulate.blur(inputs[0]));
    expect(value.thresholds).toEqual([30,50,75]);expect(host.querySelectorAll('.ca-threshold input[type=number]')[0]).toBe(inputs[0]);
});

test('restores all default ranges and colors while keeping the cabinet binding', async () => {
    value = { cabinetId: '7', thresholds: [10, 40, 60], colors: ['#123456'] };
    await act(async () => render());
    const button = Array.from(host.querySelectorAll('button'))
        .find(node => node.textContent === t('cabinetAssets.resetCapacityScale'));
    act(() => Simulate.click(button));
    expect(value).toEqual(normalizeCabinetConfig({ cabinetId: '7' }));
    expect(Array.from(host.querySelectorAll('input[type=color]'), node => node.parentElement.textContent))
        .toEqual(['0%–25%', '25%–50%', '50%–75%', '75%–100%']);
});
