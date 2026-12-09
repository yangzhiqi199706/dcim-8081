import {planCabinetBatch, createCabinetBatch} from './cabinetBatch';
import BasicComponents from './Data/BasicComponents.json';
import {normalizeStageForPersistence} from './stagePersistence';

const rows = Array.from({length: 26}, (_, i) => ({id: String(i + 1), name: 'A-' + (i + 1), column: 'A', serverId: '1', areaId: '2'})).reverse();
const options = {serverId: '1', areaId: '2', column: 'A', columns: 25, preset: 'dense', x: 32, y: 64, gapX: 4, gapY: 12};
const context = {stageWidth: 1920, stageHeight: 1080, existingCabinetIds: [], existingShapeIds: []};
const ids = rows.map(row => row.id);
const source = () => ({id: 'source', x: 500, y: 80, groupId: 'old-group', draggable: false, scaleX: 3,
    moduleJson: JSON.parse(JSON.stringify(BasicComponents.find(row => row.moduleJson.children[0].className === 'cabinetAssets').moduleJson))});

test('naturally orders cabinets and fits 25 dense independent positions per row', () => {
    const plan = planCabinetBatch(rows, ids, options, context);
    expect(plan.items).toHaveLength(26);
    expect(plan.items[0]).toMatchObject({cabinet: {id: '1'}, x: 32, y: 64});
    expect(plan.items[24]).toMatchObject({cabinet: {id: '25'}, x: 1808, y: 64});
    expect(plan.items[25]).toMatchObject({cabinet: {id: '26'}, x: 32, y: 172});
    expect(plan).toMatchObject({width: 1846, height: 204, columns: 25, rows: 2});
});

test('rejects wrong scope, missing catalogue IDs, invalid sizes and out-of-canvas placement', () => {
    for (const patch of [{serverId: ''}, {areaId: '9'}, {columns: 26}, {columns: 1.5}, {x: -1}, {gapX: -1}, {preset: 'invalid'}, {preset: 'toString'}, {y: 1000}]) {
        expect(() => planCabinetBatch(rows, ids, {...options, ...patch}, context)).toThrow(/^cabinetAssets\./);
    }
    expect(() => planCabinetBatch(rows, ['999'], options, context)).toThrow('cabinetAssets.batchChanged');
    expect(() => planCabinetBatch(rows, [], options, context)).toThrow('cabinetAssets.batchSelection');
    expect(() => planCabinetBatch(rows, Array(101).fill('1'), options, context)).toThrow('cabinetAssets.batchSelection');
});

test('skips current bindings and builds clean independent shapes without mutating or grouping the source', () => {
    const original = source(); original.moduleJson.attrs.cabinetAssets.thresholds = [40, 60, 80];
    original.moduleJson.attrs.clickEvnt = [{evil: true}];
    const before = JSON.stringify(original);
    let n = 0;
    const result = createCabinetBatch(original, rows, ['1', '2', '3'], options,
        {...context, existingCabinetIds: ['2'], existingShapeIds: ['new-1']}, () => 'new-' + (++n));
    expect(result.shapes.map(shape => shape.moduleJson.attrs.cabinetAssets.cabinetId)).toEqual(['1', '3']);
    expect(result.shapes.map(shape => shape.id)).toEqual(['new-2', 'new-3']);
    expect(result.plan.skipped).toEqual(['2']);
    expect(JSON.stringify(original)).toBe(before);
    expect(result.shapes[0]).toMatchObject({draggable: true, scaleX: 1, scaleY: 1, width: 70, height: 96});
    expect(result.shapes[0].groupId).toBeUndefined();
    expect(result.shapes[0].moduleJson.attrs.clickEvnt).toBeUndefined();
    result.shapes[0].moduleJson.attrs.cabinetAssets.thresholds[0] = 10;
    expect(result.shapes[1].moduleJson.attrs.cabinetAssets.thresholds).toEqual([40, 60, 80]);
    expect(() => planCabinetBatch(rows, ['2'], options, {...context, existingCabinetIds: ['2']})).toThrow('cabinetAssets.batchSelection');
});

test('generated bindings and logical coordinates survive the existing stage serialization', () => {
    let i = 0;
    const original = source();
    original.moduleJson.attrs.cabinetAssets.appearance = 'transparent';
    const {shapes} = createCabinetBatch(original, rows, ids, options, context, () => 'cab-' + (++i));
    const stage = {className: 'Stage', attrs: {width: 960, height: 540, scaleX: .5, scaleY: .5},
        children: [{className: 'Layer', children: shapes.map(shape => ({className: 'Group', attrs: shape}))}]};
    const restored = JSON.parse(JSON.stringify(normalizeStageForPersistence(stage, 1920, 1080)));
    const groups = restored.children[0].children;
    expect(groups).toHaveLength(26);
    expect(groups[24].attrs).toMatchObject({x: 1808, y: 64, scaleX: 1, scaleY: 1});
    expect(groups[24].attrs.moduleJson.attrs.cabinetAssets).toMatchObject({ cabinetId: '25', appearance: 'transparent' });
});
