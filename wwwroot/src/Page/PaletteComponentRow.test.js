import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import PaletteComponentRow from './PaletteComponentRow';
import { getPaletteIcon } from './paletteIcons';
import BasicComponents from './Data/BasicComponents';
import ScreenTemplate from './Data/ScreenTemplate';

jest.mock('@ant-design/icons', () => ({ StarFilled: () => null, StarOutlined: () => null, CloseCircleOutlined: () => null }));

let container, root;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div'); document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

test('dragging the named row passes a fresh copy of the original component definition', () => {
    const item = { ...BasicComponents[7], moduleName: 'Button', paletteSource: 'basic', favoriteId: 'button' };
    const onDrag = jest.fn();
    act(() => root.render(<PaletteComponentRow item={item} onDrag={onDrag} onFavorite={() => {}} />));
    const transfer = { setData: jest.fn() };
    act(() => Simulate.dragStart(container.querySelector('[draggable="true"]'), { dataTransfer: transfer }));
    expect(onDrag).toHaveBeenCalledTimes(1);
    expect(onDrag.mock.calls[0][1]).toEqual(item.moduleJson);
    expect(onDrag.mock.calls[0][1]).not.toBe(item.moduleJson);
    onDrag.mock.calls[0][1].children[0].attrs.width = 999;
    expect(item.moduleJson.children[0].attrs.width).not.toBe(999);
    expect(transfer.setData).toHaveBeenCalledWith('text/plain', 'Button');
});

test('favorite and delete controls do not start a canvas drag', () => {
    const onDrag = jest.fn(), onFavorite = jest.fn(), onRemove = jest.fn();
    const item = { ...BasicComponents[7], moduleName: 'Button', favoriteId: 'button' };
    act(() => root.render(<PaletteComponentRow item={item} favorite onFavorite={onFavorite} onDrag={onDrag} onRemove={onRemove} removing />));
    const button = container.querySelector('button');
    act(() => Simulate.click(button));
    act(() => Simulate.dragStart(button, { dataTransfer: { setData: jest.fn() } }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onFavorite).not.toHaveBeenCalled();
    expect(onDrag).not.toHaveBeenCalled();
});

test('favorites retain their original identity and page-template Stage drag payload', () => {
    const item = { moduleName: 'Custom template', paletteSource: 'tpl', favoriteId: 'tpl:original', moduleJson: '{"className":"Stage","children":[]}' };
    const onDrag = jest.fn(), onFavorite = jest.fn();
    act(() => root.render(<PaletteComponentRow item={item} onDrag={onDrag} onFavorite={onFavorite} />));
    act(() => Simulate.click(container.querySelector('button')));
    expect(onFavorite).toHaveBeenCalledWith(item);
    act(() => Simulate.dragStart(container.querySelector('[draggable="true"]'), { dataTransfer: { setData: jest.fn() } }));
    expect(onDrag.mock.calls[0][1]).toBe(item.moduleJson);
});

test('chart variations and text bindings use distinct icons independent of translated names', () => {
    expect(getPaletteIcon(BasicComponents[0])).not.toBe(getPaletteIcon(BasicComponents[1]));
    const bars = BasicComponents.filter(item => item.moduleJson.children[0].attrs.cat === 'bar');
    expect(new Set(bars.map(getPaletteIcon)).size).toBe(3);
    expect(getPaletteIcon({ ...bars[0], moduleName: 'Translated name' })).toBe(getPaletteIcon(bars[0]));
    expect(new Set(ScreenTemplate.map(getPaletteIcon)).size).toBe(ScreenTemplate.length);
});

test('gallery favorites keep their image thumbnail', () => {
    expect(getPaletteIcon({ paletteSource: 'upload', iconBase64: 'Images/uploads/example.png' })).toBe('Images/uploads/example.png');
});

test.each(['system', 'upload'])('gallery row keeps the original thumbnail, preview and cloned image drag payload (%s)', paletteSource => {
    const item = { paletteSource, favoriteId: paletteSource + ':image', moduleName: 'Room overview with a long name',
        iconBase64: 'Images/uploads/room.png', moduleJson: { children: [{ className: 'Image', attrs: { name: 'myImage', image: 'Images/uploads/room.png' } }] } };
    const onDrag = jest.fn(), onPreview = jest.fn();
    act(() => root.render(<PaletteComponentRow item={item} onDrag={onDrag} onPreview={onPreview} onFavorite={() => {}} />));
    const row = container.querySelector('.paletteImageRow');
    expect(row).not.toBeNull();
    expect(row.title).toBe(item.moduleName);
    expect(row.querySelector('img').getAttribute('src')).toBe(item.iconBase64);
    expect(row.querySelector('img').getAttribute('draggable')).toBe('false');
    act(() => Simulate.mouseEnter(row));
    expect(onPreview).toHaveBeenCalledWith(expect.anything(), item);
    act(() => Simulate.dragStart(row, { dataTransfer: { setData: jest.fn() } }));
    expect(onDrag).toHaveBeenCalledWith(new URL(item.iconBase64, document.baseURI).href, item.moduleJson);
    expect(onDrag.mock.calls[0][1]).not.toBe(item.moduleJson);
});

test('removing a gallery image disables preview and drag and uses the same image identity', () => {
    const item = { paletteSource: 'upload', favoriteId: 'upload:room', moduleName: 'Room', iconBase64: 'room.png', moduleJson: { children: [] } };
    const onDrag = jest.fn(), onPreview = jest.fn(), onRemove = jest.fn();
    act(() => root.render(<PaletteComponentRow item={item} removing onDrag={onDrag} onPreview={onPreview} onRemove={onRemove} />));
    const row = container.querySelector('.paletteImageRow');
    expect(row.getAttribute('draggable')).toBe('false');
    act(() => Simulate.mouseEnter(row));
    act(() => Simulate.dragStart(row, { dataTransfer: { setData: jest.fn() } }));
    act(() => Simulate.click(row.querySelector('button')));
    expect(onPreview).not.toHaveBeenCalled();
    expect(onDrag).not.toHaveBeenCalled();
    expect(onRemove).toHaveBeenCalledWith(item);
});
