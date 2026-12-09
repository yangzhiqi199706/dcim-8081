import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import CabinetAssetsControl from './CabinetAssetsControl';
import {summarizeCabinetSlots} from './cabinetAssets';
import {readCabinetOverview, readCabinetSnapshot, loadCabinetAssetDetail} from './cabinetAssetsApi';
import {t} from '../i18n';

jest.mock('./cabinetAssetsApi', () => ({cabinetSession: () => 'test', readCabinetOverview: jest.fn(), readCabinetSnapshot: jest.fn(), loadCabinetAssetDetail: jest.fn()}));
jest.mock('../Assets/httpsend', () => ({getData: jest.fn()}));
jest.mock('./CabinetRackingDialog', () => props => <div data-rack-start={props.preferredStart}/>);
jest.mock('antd', () => ({Modal: ({open, children}) => open ? <section role="dialog">{children}</section> : null}));
const text = key => t('cabinetAssets.' + key);
let host, root, current, scroll, originalScroll;
const button = label => Array.from(host.querySelectorAll('button')).find(node => node.textContent === text(label));
const renderOpen = async () => {
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId: '7'}}/>));
    await act(async () => Simulate.click(host.querySelector('.cabinet-assets-card')));
};
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    current = {cabinet: {id: '7', column: 'A', position: '1'}, checkedAt: Date.now(), summary: summarizeCabinetSlots(
        Array.from({length: 8}, (_, i) => ({CabinetId: '7', ULocation: i + 1, AssetsId: i >= 1 && i <= 3 ? '12' : null,
            AssetsDescribe: 'Server A', UStatus: i >= 1 && i <= 3 ? '0' : i === 4 ? '1' : null})), 8, '7')};
    readCabinetOverview.mockReset().mockResolvedValue(current);
    readCabinetSnapshot.mockReset().mockResolvedValue(current); loadCabinetAssetDetail.mockReset();
    originalScroll = Element.prototype.scrollIntoView; scroll = jest.fn(); Element.prototype.scrollIntoView = scroll;
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => {act(() => root.unmount()); host.remove(); Element.prototype.scrollIntoView = originalScroll;});

test('locates a merged multi-U asset without opening detail and scrolls to its U block', async () => {
    await renderOpen();
    expect(button('locateAction')).toBeDefined();
    act(() => Simulate.click(button('locateAction')));
    const block = host.querySelector('.ca-u-block.ca-u-located');
    expect(block.querySelectorAll('.ca-u-label')).toHaveLength(3);
    expect(block.dataset.uPosition).toBe('4');
    expect(scroll).toHaveBeenCalledWith({block: 'nearest', inline: 'nearest'});
    expect(loadCabinetAssetDetail).not.toHaveBeenCalled();
    expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(host.querySelector('tr.ca-asset-located')).not.toBeNull();
});

test('range planning highlights exact free U positions and only explicitly opens the existing rack workflow', async () => {
    await renderOpen();
    const input = host.querySelector(`[aria-label="${text('spaceHeight')}"]`);
    expect(input).not.toBeNull();
    act(() => Simulate.change(input, {target: {value: '2'}}));
    act(() => Simulate.click(host.querySelector('[data-space-start="6"]')));
    expect(Array.from(host.querySelectorAll('.ca-u-located')).map(node => node.dataset.uPosition)).toEqual(['7', '6']);
    expect(host.querySelector('[data-rack-start]')).toBeNull();
    act(() => Simulate.click(button('spaceRack')));
    expect(host.querySelector('[data-rack-start]').dataset.rackStart).toBe('6');
});

test('failed refresh clears the previous highlight and disables all capacity planning actions', async () => {
    await renderOpen();
    const candidate = host.querySelector('[data-space-start="6"]'); expect(candidate).not.toBeNull();
    act(() => Simulate.click(candidate));
    readCabinetSnapshot.mockRejectedValueOnce(new Error('cabinetAssets.loadFailed'));
    await act(async () => Simulate.click(button('refresh')));
    expect(host.querySelectorAll('.ca-u-located')).toHaveLength(0);
    expect(host.querySelectorAll('[data-space-start]')).toHaveLength(0);
    expect(button('spaceRack').disabled).toBe(true);
    expect(button('locateAction').disabled).toBe(true);
});

test('refresh preserves the entered height but never restores a cleared asset location from the same snapshot', async () => {
    await renderOpen();
    const input = host.querySelector(`[aria-label="${text('spaceHeight')}"]`);
    act(() => Simulate.change(input, {target: {value: '2'}}));
    act(() => Simulate.click(button('locateAction')));
    expect(host.querySelector('.ca-u-located')).not.toBeNull();
    await act(async () => Simulate.click(button('refresh')));
    expect(host.querySelector(`[aria-label="${text('spaceHeight')}"]`).value).toBe('2');
    expect(host.querySelectorAll('.ca-u-located')).toHaveLength(0);
});
