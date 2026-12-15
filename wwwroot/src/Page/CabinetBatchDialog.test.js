import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import CabinetBatchDialog from './CabinetBatchDialog';
import {loadCabinetCatalog} from './cabinetAssetsApi';
import {t} from '../i18n';
jest.mock('./cabinetAssetsApi', () => ({loadCabinetCatalog: jest.fn()}));
jest.mock('antd', () => ({Modal: ({children}) => <section>{children}</section>}));
const text = key => t('cabinetAssets.' + key);
let host, root, create, props;
const button = key => Array.from(host.querySelectorAll('button')).find(node => node.textContent === text(key));
const field = key => host.querySelector(`[aria-label="${text(key)}"]`);
const change = (key, value) => act(() => Simulate.change(field(key), {target: {value}}));
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    loadCabinetCatalog.mockReset().mockResolvedValue(Array.from({length: 26}, (_, i) => ({id: String(i + 1), name: 'A-' + (i + 1), column: 'A', serverId: '1', areaId: '2', serverName: 'Server', areaName: 'Room'})));
    create = jest.fn(); props = {source: {id: 'source', x: 0, y: 0, height: 96, moduleJson: {attrs: {cabinetAssets: {serverId: '1', areaId: '2'}}}},
        context: {stageWidth: 1920, stageHeight: 1080, existingCabinetIds: ['1']}, onCreate: create, onClose: jest.fn()};
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => {act(() => root.unmount()); host.remove();});
const open = async () => act(async () => root.render(<CabinetBatchDialog {...props}/>));

test('filtered select-all excludes existing bindings, previews 25 controls and only creates after confirmation', async () => {
    await open();
    expect(host.querySelector('[data-batch-cabinet="1"]').disabled).toBe(true);
    act(() => Simulate.click(button('batchSelectAll')));
    act(() => Simulate.click(button('batchPreview')));
    expect(create).not.toHaveBeenCalled();
    expect(host.querySelectorAll('[data-batch-preview]')).toHaveLength(25);
    await act(async () => Simulate.click(button('batchConfirm')));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].ids).toHaveLength(25);
    expect(create.mock.calls[0][0].sourceId).toBe('source');
});

test('search clears hidden selections and invalid placement never opens the review or creates controls', async () => {
    await open(); act(() => Simulate.click(button('batchSelectAll')));
    change('batchSearch', 'A-26');
    expect(host.querySelectorAll('[data-batch-cabinet]')).toHaveLength(1);
    expect(button('batchPreview').disabled).toBe(true);
    act(() => Simulate.click(button('batchSelectAll'))); change('batchY', '1080');
    expect(button('batchPreview').disabled).toBe(true);
    expect(host.textContent).toContain(text('batchBounds'));
    expect(create).not.toHaveBeenCalled();
});

test('load failure and cleared required scope disable generation while cancellation is read-only', async () => {
    await open(); change('server', '');
    expect(button('batchSelectAll').disabled).toBe(true);
    act(() => Simulate.click(button('operationCancel')));
    expect(props.onClose).toHaveBeenCalledTimes(1); expect(create).not.toHaveBeenCalled();
    loadCabinetCatalog.mockRejectedValueOnce(new Error('cabinetAssets.authRequired'));
    act(() => root.unmount()); root = createRoot(host);
    await open(); expect(host.textContent).toContain(text('authRequired'));
    expect(button('batchPreview').disabled).toBe(true);
});
