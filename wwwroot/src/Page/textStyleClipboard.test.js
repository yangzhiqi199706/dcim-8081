import basic from './Data/BasicComponents.json';
import { updateTextBox, readTextBox } from './textBoxModel';
import { captureTextStyle, applyTextStyleToSelection, readTextStyleClipboard, writeTextStyleClipboard } from './textStyleClipboard';

const make = (index, id) => ({ ...JSON.parse(JSON.stringify(basic[index])), id, x: 50, y: 90, rotation: 10, scaleX: 1, scaleY: 1 });

test('copies only appearance between plain and data text without sharing objects', () => {
    const source = updateTextBox(make(0, 'source'), { borderEnabled: true, borderColor: '#123456', borderWidth: 3, borderStyle: 'dashed',
        backgroundColor: '#284e70', cornerRadius: 16, padding: 8, align: 'right', verticalAlign: 'bottom', overflow: 'ellipsis' });
    Object.assign(source.moduleJson.children[0].attrs, { fontSize: 26, fontFamily: 'Arial', fontStyle: 'bold', fill: '#ffffff', lineHeight: 1.4, opacity: 0.6 });
    const target = updateTextBox(make(1, 'target'), { width: 210, height: 70 });
    target.moduleJson.attrs.dataKey = [{ key: '7', name: 'Current' }];
    target.moduleJson.attrs.infoCardEnabled = true;
    const original = JSON.stringify(target), clipboard = captureTextStyle(source);
    expect(clipboard).not.toBeNull();
    expect(JSON.stringify(clipboard)).not.toContain('source');
    const [next] = applyTextStyleToSelection([target], ['target'], clipboard);
    expect(next).toMatchObject({ id: 'target', x: 50, y: 90, rotation: 10, scaleX: 1, scaleY: 1 });
    expect(readTextBox(next)).toMatchObject({ width: 210, height: 70, backgroundColor: '#284e70', cornerRadius: 16, borderColor: '#123456',
        borderWidth: 3, borderStyle: 'dashed', align: 'right', verticalAlign: 'bottom', padding: 8, overflow: 'ellipsis' });
    expect(next.moduleJson.children).toHaveLength(1);
    expect(next.moduleJson.children[0].attrs).toMatchObject({ text: target.moduleJson.children[0].attrs.text, fontSize: 26, fontStyle: 'bold', fill: '#ffffff', opacity: 0.6 });
    expect(next.moduleJson.attrs.dataKey).toEqual(target.moduleJson.attrs.dataKey);
    expect(next.moduleJson.attrs.infoCardEnabled).toBe(true);
    expect(JSON.stringify(target)).toBe(original);
    source.moduleJson.children[0].attrs.fontSize = 12;
    expect(next.moduleJson.children[0].attrs.fontSize).toBe(26);
});

test('batch paste skips locked, incompatible and unselected components and treats identical styles as a no-op', () => {
    const source = updateTextBox(make(1, 'source'), { backgroundColor: '#abcdef', cornerRadius: 10 });
    const first = make(0, 'first'), second = make(1, 'second'), other = make(2, 'other');
    const locked = { ...make(0, 'locked'), draggable: false }, outside = make(0, 'outside');
    const shapes = [first, second, locked, other, outside], clipboard = captureTextStyle(source);
    const next = applyTextStyleToSelection(shapes, ['first', 'second', 'locked', 'other'], clipboard);
    expect(next[0]).not.toBe(first); expect(next[1]).not.toBe(second);
    expect(next.slice(2)).toEqual(shapes.slice(2));
    expect(next[2]).toBe(locked); expect(next[3]).toBe(other); expect(next[4]).toBe(outside);
    expect(readTextBox(next[0]).backgroundColor).toBe('#abcdef');
    expect(readTextBox(next[1]).cornerRadius).toBe(10);
    const repeated = applyTextStyleToSelection(next, ['first', 'second'], clipboard);
    expect(repeated[0]).toBe(next[0]); expect(repeated[1]).toBe(next[1]);
    expect(captureTextStyle(other)).toBeNull();
    expect(applyTextStyleToSelection(shapes, ['first'], null)).toBe(shapes);
});

test('reloads a separate style clipboard and ignores damaged or incompatible payloads', () => {
    const storage = { getItem: jest.fn(), setItem: jest.fn() };
    const clipboard = captureTextStyle(make(0, 'source'));
    expect(writeTextStyleClipboard(clipboard, storage)).toBe(true);
    const [key, saved] = storage.setItem.mock.calls[0];
    expect(key).not.toBe('page_designer_clipboard_v1');
    storage.getItem.mockReturnValue(saved);
    expect(readTextStyleClipboard(storage)).toEqual(clipboard);
    for (const bad of ['bad json', 'null', '{"version":99}', JSON.stringify({ ...clipboard, text: { ...clipboard.text, fontSize: -10 } })]) {
        storage.getItem.mockReturnValue(bad);
        expect(readTextStyleClipboard(storage)).toBeNull();
    }
    storage.getItem.mockImplementation(() => { throw new Error('Storage disabled'); });
    storage.setItem.mockImplementation(() => { throw new Error('Storage disabled'); });
    expect(readTextStyleClipboard(storage)).toBeNull();
    expect(writeTextStyleClipboard(clipboard, storage)).toBe(false);
});
