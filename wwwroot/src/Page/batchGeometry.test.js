import { Transform } from 'konva/lib/Util';
import { localizeDeep, t } from '../i18n';
import basic from './Data/BasicComponents.json';
import templates from './Data/ScreenTemplate.json';
import { createRope } from './leakRope';
import { applyBatchGeometry as edit, applyBatchRotation, getBatchGeometry, repairAssetKpiLabels } from './batchGeometry';

const items = basic.concat(templates);
const fromItem = item => {
    const mod = JSON.parse(JSON.stringify(item.moduleJson));
    return { id: 'fixture', x: 83, y: 17, draggable: true, width: mod.width, height: mod.height, moduleJson: mod };
};
const fromName = name => fromItem(items.find(item => item.moduleJson.children[0].attrs.name === name));
const checkSize = (shape, width, height) => {
    const size = { width, height };
    expect(getBatchGeometry(shape)).toEqual(size);
    expect(shape).toMatchObject(size);
    expect(shape.moduleJson).toMatchObject(size);
    expect(shape.moduleJson.children[0].attrs).toMatchObject(size);
};

test('every palette preset supports sizing without replacing bindings or business settings', () => {
    items.forEach(item => {
        const original = fromItem(item);
        const before = JSON.stringify(original);
        const next = edit(edit(original, 'width', '640'), 'height', 360);
        checkSize(next, 640, 360);
        expect(next.moduleJson.attrs).toBe(original.moduleJson.attrs);
        expect(JSON.stringify(original)).toBe(before);
    });
});

test('buttons keep their text box and frame aligned and repair stale outer sizes', () => {
    const button = fromName('buttonRect');
    button.width = button.moduleJson.width = 99;
    expect(getBatchGeometry(button)).toEqual({ width: 58, height: 38 });
    const next = edit(button, 'height', 77);
    checkSize(next, 58, 77);
    expect(next.moduleJson.children[1].attrs).toMatchObject({ ...button.moduleJson.children[1].attrs, width: 58, height: 77 });
    expect(edit(next, 'height', 77)).toBe(next);
    const card = edit(fromName('kpiCard'), 'width', 321);
    checkSize(card, 321, 116);
});

test('table edits regenerate both paths, background and border for each instance', () => {
    const table = fromName('rectBackground');
    const tall = edit(table, 'rowNum', '8');
    checkSize(tall, 500, 400);
    expect(tall.moduleJson.children[1].attrs.points).toHaveLength(36);
    expect(tall.moduleJson.children[1].attrs.points.slice(-4)).toEqual([0, 400, 500, 400]);
    expect(tall.moduleJson.children[2].attrs.points.slice(-4)).toEqual([500, 400, 500, 0]);
    const resized = edit(edit(edit(tall, 'colNum', 4), 'cellHeight', 25), 'cellWidth', 31.5);
    checkSize(resized, 126, 200);
    const [, horizontal, vertical, border] = resized.moduleJson.children;
    expect(horizontal.attrs).toMatchObject({ rowNum: 8, colNum: 4, cellWidth: 31.5, cellHeight: 25 });
    expect(vertical.attrs.rowNum).toBeUndefined();
    expect(vertical.attrs.points.slice(-4)).toEqual([126, 0, 126, 200]);
    expect(border.attrs).toMatchObject({ width: 126, height: 200 });
    const fit = edit(edit(resized, 'width', 256), 'height', 480);
    expect(fit.moduleJson.children[1].attrs).toMatchObject({ rowNum: 8, colNum: 4, cellWidth: 64, cellHeight: 60 });
    expect(table.moduleJson.children[1].attrs.rowNum).toBe(5);
});

test('a manually sized text axis does not disable automatic sizing on the other axis', () => {
    const text = fromName('description');
    const next = edit(text, 'width', 123);
    expect(next.moduleJson.children[0].attrs.width).toBe(123);
    expect(next.moduleJson.children[0].attrs.height).toBeUndefined();
    expect(next.moduleJson.attrs).toBe(text.moduleJson.attrs);
    expect(getBatchGeometry({moduleJson: {children: [{ className: 'Text', attrs: {} }]}}))
        .toEqual({ width: 120, height: 38 });
});

test('component-specific limits and existing scaled heights survive width changes', () => {
    const special = [
        ['cabinetAssets', 48, 264],
        ['microModule3D', 240, 1080],
        ['blenderRoom', 260, 1200],
        ['thermalMap', 160, 772],
        ['thermalFree', 160, 772],
    ];
    special.forEach(([name, minWidth, height]) => {
        const shape = { ...fromName(name), scaleX: 2, scaleY: 2 };
        const resized = edit(shape, 'width', 1);
        checkSize(resized, minWidth, height);
        expect(resized).toMatchObject({ scaleX: 1, scaleY: 1 });
    });
    checkSize(edit(fromName('pageCarousel'), 'width', 1), 24, 540);
});

test('rope geometry leaves normalized paths, section lengths and joint fractions intact', () => {
    [true, false].forEach(locating => {
        const rope = createRope([{x: 10, y: 10}, {x: 25, y: 60}, {x: 96, y: 75}], 'rope', locating);
        if (locating) rope.moduleJson.attrs.leakRope.joints = [0.4, 0.8];
        const resized = edit(rope, 'width', 640);
        checkSize(resized, 640, 75);
        expect(resized.moduleJson.attrs.leakRope).toBe(rope.moduleJson.attrs.leakRope);
    });
});

test('rotation fixes the center under the actual Konva transform for each target', () => {
    const center = shape => {
        const child = shape.moduleJson.children[0].attrs;
        const matrix = new Transform();
        matrix.translate(shape.x, shape.y);
        matrix.rotate(shape.rotation * Math.PI / 180);
        matrix.skew(shape.skewX, shape.skewY);
        matrix.scale(shape.scaleX, shape.scaleY);
        matrix.translate(-shape.offsetX, -shape.offsetY);
        return matrix.point({ x: child.width / 2, y: child.height / 2 });
    };
    ['thermalMap', 'kpiCard', 'buttonRect'].forEach(name => {
        const shape = { ...fromName(name), rotation: -41, scaleX: 1.6, scaleY: 2.5, offsetX: 20, offsetY: 8, skewX: .1, skewY: -.2 };
        const rotated = applyBatchRotation(shape, '90');
        expect(rotated.rotation).toBe(90);
        expect(center(rotated).x).toBeCloseTo(center(shape).x, 7);
        expect(center(rotated).y).toBeCloseTo(center(shape).y, 7);
        expect(rotated.moduleJson).toBe(shape.moduleJson);
        expect(applyBatchRotation(rotated, 90)).toBe(rotated);
    });
});

test('invalid inputs, unrelated fields and locked instances are left alone', () => {
    const table = fromName('rectBackground');
    const locked = { ...table, draggable: false };
    expect(getBatchGeometry({})).toBeNull();
    [0, -1, '', null, NaN, Infinity, 1.5, 100000000].forEach(v => expect(edit(table, 'rowNum', v)).toBe(table));
    expect(edit(table, 'invalid', 42)).toBe(table);
    expect(edit(locked, 'height', 40)).toBe(locked);
    expect(applyBatchRotation(locked, 30)).toBe(locked);
    expect(applyBatchRotation(table, '')).toBe(table);
});

test('asset KPI titles use localized keys and old corrupted labels are repaired without touching settings', () => {
    const item = fromName('assetKpiStrip');
    const group = item.moduleJson.attrs.moduleAttr[0];
    expect(group.attrGroupContent.map(a => a.attrName.endsWith('bulk.' + a.attrCode))).toEqual([true, true]);
    const localized = localizeDeep(item);
    group.attrGroupName = 'auto.k0324';
    group.attrGroupContent[0].attrName = ' onClick={() => ...}';
    group.attrGroupContent[1].attrName = 'auto.k0326';
    const restored = repairAssetKpiLabels(item);
    const fixed = restored.moduleJson.attrs.moduleAttr[0];
    expect(fixed.attrGroupName).toBe(t('itemBox.appearance'));
    expect(fixed.attrGroupContent.map(a => a.attrName)).toEqual([t('bulk.width'), t('bulk.height')]);
    expect(fixed).toEqual(localized.moduleJson.attrs.moduleAttr[0]);
    expect(restored.moduleJson.attrs.assetKpiStrip).toBe(item.moduleJson.attrs.assetKpiStrip);
    expect(repairAssetKpiLabels(restored)).toBe(restored);
});
