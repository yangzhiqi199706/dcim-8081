import { arrayBounds, arrayPoints, canNumber, createArrayCopies, matchArrayPoints, resolveDeviceColumn, supportsGroupArray, createCopies, gridPlan, paint, searchFields } from './designerAssist';
import { applyBatchDeviceBinding } from './dataEnhancements';
import { monitorRequests } from './PreviewDiagnostics';

const shape = (id, fill = 'red') => ({
    id, x: 12, y: 30, groupId: 'g',
    moduleJson: { attrs: { dataKey: [{key:'55',name:'temp',sourceHost:'10.0.0.8'}] },
        children: [{className:'Rect',attrs:{fill,text:'A09',width:60}}] }
});

test('array bounds, numbering, unique copies and unchanged original', () => {
    const src = shape('a');
    const box = {x:12,y:30,width:60,height:20};
    expect(gridPlan(box,140,74,2,2,9,4).error).toBe('bounds');
    expect(gridPlan(box,140,74,101,1,0,0).error).toBe('limits');
    const plan = gridPlan(box,140,74,2,2,8,4);
    const copies = createCopies(src, plan.cells, ['b','c','d'], [{key:1},{key:3},{key:10}], true);
    expect(copies[2]).toMatchObject({id:'d',x:80,y:54,groupId:null});
    expect(copies[2].moduleJson.children[0].attrs.text).toBe('A12');
    expect(copies[2].moduleJson.attrs.dataKey).toEqual([{key:10}]);
    expect(src).toEqual(shape('a'));
});
test('paint preserves bindings, positions and locks', () => {
    const target = shape('b','blue');
    const locked = {...target,draggable:false};
    const result = paint(shape('a'),[target,locked]);
    expect(result[0]).toEqual(shape('b'));
    expect(result[1]).toBe(locked);
    expect(target).toEqual(shape('b','blue'));
    expect(searchFields(target)).toEqual(expect.arrayContaining(['55','temp','10.0.0.8','A09']));
});
test('duplicates require a choice and partial matches preserve previous series', () => {
    const src = shape('a');
    src.moduleJson.attrs.bindTemplatePoints = ['temp','power'];
    const points = [{name:'temp',cmdtype:'A'},{name:'temp',cmdtype:'B'},{name:'power'}];
    const match = overrides => applyBatchDeviceBinding([src],{id:88},points,{overrides});
    const partial = match();
    expect(partial.shapes[0]).toEqual(src);
    expect(partial.details[0].status).toBe('ambiguous');
    expect(partial.matchedCount).toBe(0);
    const fixed = match({[partial.details[0].token]:1});
    expect(fixed.matchedCount).toBe(2);
    expect(fixed.shapes[0].moduleJson.attrs.dataKey[0].cmdtype).toBe('B');
});
test('diagnostics preserve request outcomes and store no response or error body', async () => {
    const meter = monitorRequests();
    const response = {code:100,data:'secret'};
    expect(await meter.measure('a','cmd',() => response)).toBe(response);
    await expect(meter.measure('a','cmd',() => Promise.reject(new Error('secret')))).rejects.toThrow('secret');
    await meter.measure('b','cmd',() => ({code:400}));
    const report = meter.snapshot();
    expect(report.rows).toHaveLength(2);
    expect(report.rows[0]).toMatchObject({calls:2,failures:1,status:'failed'});
    expect(JSON.stringify(report)).not.toContain('secret');
});

test('repeated template names support independent manual command selection', () => {
    const src = shape('same');
    src.moduleJson.attrs.bindTemplatePoints = ['temp', 'temp'];
    const points = [{ name: 'temp', cmdtype: 'A' }, { name: 'temp', cmdtype: 'B' }];
    const match = overrides => applyBatchDeviceBinding([src], {id:27}, points, {overrides});
    const rows = match().details;
    const result = match({[rows[0].token]: 1, [rows[1].token]: 0});
    expect(result.shapes[0].moduleJson.attrs.dataKey.map(p => p.cmdtype)).toEqual(['B', 'A']);
});

test('group arrays keep offsets, independent groups, numbering and point assignments', () => {
    const title = shape('label');
    title.moduleJson.children[0].className = 'Text';
    title.moduleJson.attrs.dataKey = [];
    const value = shape('temp');
    value.y = 60;
    value.moduleJson.children[0].className = 'Text';
    value.moduleJson.children[0].attrs.name = 'description';
    const sources = [title, value];
    const bounds = arrayBounds([{ x:12, y:30, width:60, height:20 }, { x:12, y:60, width:65, height:20 }]);
    expect(bounds).toEqual({ x:12, y:30, width:65, height:50 });
    expect(canNumber(title)).toBe(true);
    expect(canNumber(value)).toBe(false);
    const points = arrayPoints(sources);
    const candidates = [{ name:'temp' }];
    const bindings = ['56','57'].map(key => matchArrayPoints(points, candidates, () => ({ key })));
    const copies = createArrayCopies(sources, gridPlan(bounds, 400, 300, 3, 1, 5, 5).cells, 'unique_', bindings, true);
    expect(copies.map(c => c.x)).toEqual([82,82,152,152]);
    expect(copies.map(c => c.y)).toEqual([30,60,30,60]);
    expect(new Set(copies.map(c => c.id)).size).toBe(4);
    expect(copies[0].groupId).toEqual(copies[1].groupId);
    expect(copies[0].groupId).not.toEqual(copies[2].groupId);
    expect(copies[0].groupId).not.toEqual('g');
    expect(copies[0].moduleJson.children[0].attrs.text).toBe('A10');
    expect(copies[3].moduleJson.attrs.dataKey[0].key).toBe('57');
    expect(value.moduleJson.attrs.dataKey[0].key).toBe('55');
    expect(matchArrayPoints(points, candidates.concat(candidates), () => ({}))).toBeNull();
    expect(matchArrayPoints(points, [], () => ({}))).toBeNull();
    expect(supportsGroupArray({ ...value, clickEvnt:[{}] })).toBe(false);
    const other = JSON.parse(JSON.stringify(value));
    other.moduleJson.attrs.dataKey[0].sourceHost = 'other';
    expect(arrayPoints([other, value])).toEqual([]);
});

test('device list paste preserves row order and rejects duplicates and ambiguous devices', () => {
    const devices = ['UPS01','UPS02','UPS03','UPS03','2'].map((DeviceName, id) => ({ id, DeviceName }));
    expect(resolveDeviceColumn('UPS02\r\n0\n', devices, 3).selected).toEqual(['1','0']);
    expect(resolveDeviceColumn('UPS01\n0', devices, 3).errorLine).toBe(2);
    expect(resolveDeviceColumn('UPS01', devices, 0).errorLine).toBe(1);
    expect(resolveDeviceColumn('UPS03', devices, 0).errorLine).toBe(1);
    expect(resolveDeviceColumn('2', devices, 0).errorLine).toBe(1);
});

test('prefers unique typed command point when an untyped DeviceLastData duplicate exists', () => {
    const src = shape('ac1');
    src.moduleJson.attrs.bindTemplatePoint = 'temp';
    const points = [{ name: 'temp', cmdtype: '3' }, { name: 'temp', cmdtype: '' }];
    const result = applyBatchDeviceBinding([src], { id: 1, DeviceName: 'AC-1', LinkMode: '3' }, points);
    expect(result.matchedCount).toBe(1);
    expect(result.unmatchedCount).toBe(0);
    expect(result.details[0].status).toBe('exact');
    expect(result.shapes[0].moduleJson.attrs.dataKey[0].cmdtype).toBe('3');
});
