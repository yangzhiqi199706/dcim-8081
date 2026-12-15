import basic from './Data/BasicComponents.json';
import { isTextBoxShape, readTextBox, updateTextBox, resizeTextBox } from './textBoxModel';
import { isDataTextShape, getDataTextHistoryTarget } from './dataTextInfoCard';

const shape = (index = 0) => {
    const legacy = { ...JSON.parse(JSON.stringify(basic[index])), id: 'text-box', x: 20, y: 30 };
    delete legacy.moduleJson.attrs.textBox;
    return legacy;
};

test.each([0, 1])('persists overflow, card fill and radius without changing data bindings for %s', index => {
    const original = shape(index);
    expect(readTextBox(original)).toMatchObject({ overflow: 'wrap', backgroundColor: 'transparent', cornerRadius: 0 });
    for (const overflow of ['wrap', 'clip', 'ellipsis']) {
        const saved = JSON.parse(JSON.stringify(updateTextBox(original, { overflow, backgroundColor: '#123456', cornerRadius: 18 })));
        expect(readTextBox(saved)).toMatchObject({ overflow, backgroundColor: '#123456', cornerRadius: 18 });
        expect(saved.moduleJson.children).toHaveLength(1);
        expect(saved.moduleJson.attrs.dataKey).toEqual(original.moduleJson.attrs.dataKey);
        const resized = resizeTextBox({ ...saved, scaleX: 2, scaleY: 1.5 });
        expect(readTextBox(resized)).toMatchObject({ overflow, backgroundColor: '#123456', cornerRadius: 18 });
        expect(resized.moduleJson.children[0].attrs.fontSize).toBe(original.moduleJson.children[0].attrs.fontSize);
    }
});

test('preserves legacy wrapping and rejects invalid fill, overflow and radius', () => {
    const legacy = shape();
    legacy.moduleJson.children[0].attrs.wrap = 'none';
    expect(readTextBox(legacy).overflow).toBe('clip');
    legacy.moduleJson.children[0].attrs.ellipsis = true;
    expect(readTextBox(legacy).overflow).toBe('ellipsis');
    const current = updateTextBox(legacy, { overflow: 'wrap', backgroundColor: '#123456', cornerRadius: 12 });
    expect(readTextBox(updateTextBox(current, { overflow: 'bad', backgroundColor: 'url(bad)', cornerRadius: -1 })))
        .toMatchObject({ overflow: 'wrap', backgroundColor: '#123456', cornerRadius: 12 });
    expect(readTextBox(updateTextBox(current, { backgroundColor: 'transparent', cornerRadius: 0 })))
        .toMatchObject({ backgroundColor: 'transparent', cornerRadius: 0 });
    expect(readTextBox(updateTextBox(current, { cornerRadius: 100000 })).cornerRadius).toBe(5000);
});

test.each([0, 1])('defaults to a transparent border and preserves chosen colors through save/reload for %s', index => {
    const initial = shape(index);
    expect(readTextBox(initial).borderColor).toBe('transparent');
    const enabled = updateTextBox(initial, { borderEnabled: true });
    expect(readTextBox(JSON.parse(JSON.stringify(enabled)))).toMatchObject({ borderEnabled: true, borderColor: 'transparent' });
    const colored = updateTextBox(enabled, { borderColor: '#315f9e' });
    expect(readTextBox(updateTextBox(colored, { borderEnabled: false })).borderColor).toBe('#315f9e');
    const transparent = updateTextBox(colored, { borderColor: 'transparent' });
    expect(readTextBox(JSON.parse(JSON.stringify(transparent)))).toMatchObject({ borderEnabled: true, borderColor: 'transparent' });
    expect(readTextBox(updateTextBox(transparent, { borderColor: 'bad' })).borderColor).toBe('transparent');
});

test('recognizes only plain text and data text while keeping old pages unchanged', () => {
    expect(isTextBoxShape(shape())).toBe(true);
    expect(isTextBoxShape(shape(1))).toBe(true);
    expect(isTextBoxShape(shape(2))).toBe(false);
    expect(isTextBoxShape(shape(7))).toBe(false);
    const old = shape(); const original = JSON.stringify(old);
    expect(readTextBox(old)).toMatchObject({ width: 56, height: 38, borderEnabled: false, align: 'center', verticalAlign: 'middle' });
    expect(JSON.stringify(old)).toBe(original);
    expect(old.moduleJson.attrs.textBox).toBeUndefined();
});

test.each([0, 1])('persists independent box border and all nine alignments without changing bindings for %s', index => {
    const old = shape(index);
    old.moduleJson.attrs.dataKey = [{ key: '7', name: 'Current', cmdtype: 'A1' }];
    old.moduleJson.attrs.infoCardEnabled = true;
    const original = JSON.stringify(old);
    for (const align of ['left', 'center', 'right']) for (const verticalAlign of ['top', 'middle', 'bottom']) {
        const next = updateTextBox(old, { width: 260, height: 100, padding: 8, borderEnabled: true, borderColor: '#ed5724', borderWidth: 3, borderStyle: 'dashed', align, verticalAlign });
        expect(readTextBox(JSON.parse(JSON.stringify(next)))).toMatchObject({ width: 260, height: 100, padding: 8, borderEnabled: true, borderColor: '#ed5724', borderWidth: 3, borderStyle: 'dashed', align, verticalAlign });
        expect(next.moduleJson.children).toHaveLength(1);
        expect(next.moduleJson.children[0].attrs).toMatchObject({ width: 260, height: 100, fontSize: 18, align, verticalAlign });
        expect(next.moduleJson.attrs.dataKey).toEqual(old.moduleJson.attrs.dataKey);
        if (index === 1) {
            expect(isDataTextShape(next)).toBe(true);
            expect(getDataTextHistoryTarget(next)).toMatchObject({ deviceId: '7', name: 'Current' });
        }
    }
    expect(JSON.stringify(old)).toBe(original);
});

test('rejects invalid box settings without corrupting geometry and resizes the box without scaling fonts', () => {
    const current = updateTextBox(shape(1), { width: 220, height: 90, borderEnabled: true });
    const invalid = updateTextBox(current, { width: -1, height: Infinity, padding: -5, borderWidth: NaN, borderColor: 'bad', align: 'bad', verticalAlign: 'bad' });
    expect(readTextBox(invalid)).toMatchObject({ width: 220, height: 90, padding: 10, borderWidth: 1, align: 'center', verticalAlign: 'middle' });
    const resized = resizeTextBox({ ...current, scaleX: 2, scaleY: 3 });
    expect(resized).toMatchObject({ x: 20, y: 30, scaleX: 1, scaleY: 1 });
    expect(readTextBox(resized)).toMatchObject({ width: 440, height: 270 });
    expect(resized.moduleJson.children[0].attrs.fontSize).toBe(18);
    expect(resizeTextBox({ ...shape(), scaleX: 2 })).toMatchObject({ scaleX: 2 });
});
