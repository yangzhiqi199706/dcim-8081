import { inventory, readSnapshots, replacementRows, chosenReplacements } from './bindingInventory';
import { replaceDeviceAcrossShapes } from './dataEnhancements';
import { getDataSourceHealthReport } from './dataSourceHealth';
import { validateDataBindingAvailability } from './dataBindingAvailability';

const point = (host, src = '1') => ({ key: '11', name: 'temp', sourceHost: host, cmdtype: 'A', type: '1', src });
const shape = (id, dataKey) => ({ id, moduleJson: { attrs: {
    dataKey, moduleAttr: [{ attrGroupContent: [{ attrType: 'hardwareInputNew', attrCode: 'dataKey' }] }]
} } });
const devices = [{ id: 11, DeviceLastData: { temp: 20 } }, { id: 27, DeviceName: 'UPS27' }];

test('replacement includes navigation badges and the dual gauge footer without crossing stations', () => {
    const nav = { id: 'nav', moduleJson: { attrs: { navBar: { items: [
        { badgeDataKey: point('') }, { badgeDataKey: point('remote') }, { label: 'Home' }
    ] } } } };
    const gauge = { id: 'gauge', moduleJson: { attrs: { dualArcGauge: {
        left: { dataKey: point('remote') }, footerDataKey: point('')
    } } } };
    const shapes = [nav, gauge];
    const entries = inventory(shapes);
    expect(entries).toHaveLength(2);
    const local = entries.find(entry => !entry.host);
    expect(local).toMatchObject({ id: '11', count: 2 });
    const rows = replacementRows(entries, new Map([['', devices], ['remote', devices]]));
    const result = replaceDeviceAcrossShapes(shapes, chosenReplacements(rows, { [local.token]: '27' }));
    expect(result.updatedCount).toBe(2);
    const items = result.shapes[0].moduleJson.attrs.navBar.items;
    const dial = result.shapes[1].moduleJson.attrs.dualArcGauge;
    expect(items[0].badgeDataKey.key).toBe('27');
    expect(items[1].badgeDataKey.key).toBe('11');
    expect(dial.footerDataKey.key).toBe('27');
    expect(dial.left.dataKey.key).toBe('11');
    expect(nav.moduleJson.attrs.navBar.items[0].badgeDataKey.key).toBe('11');
    expect(gauge.moduleJson.attrs.dualArcGauge.footerDataKey.key).toBe('11');
});

test('replacement isolates stations even inside a mixed control and respects selection', () => {
    const shapes = [shape('one', [point(''), point('remote'), point('', 'old@11')]), shape('two', [point('remote')])];
    const rows = replacementRows(inventory(shapes, ['one']), new Map([['', devices], ['remote', devices]]));
    expect(rows).toHaveLength(3);
    const changes = chosenReplacements(rows, { [rows[1].token]: '27' });
    const result = replaceDeviceAcrossShapes(shapes, changes, ['one']);
    expect(result.updatedCount).toBe(1);
    expect(result.shapes[0].moduleJson.attrs.dataKey.map(p => p.key)).toEqual(['11', '27', '11']);
    expect(result.shapes[1]).toBe(shapes[1]);
    expect(shapes[0].moduleJson.attrs.dataKey[1].key).toBe('11');
    expect(replaceDeviceAcrossShapes(shapes, [{ oldId: '11', newId: '27' }]).updatedCount).toBe(1);
});

test('a failed remote station never inherits local values and nested points are checked', async () => {
    const grid = { id: 'matrix', moduleJson: { attrs: { signalGrid: { items: [{ dataKey: point('remote') }] } } } };
    const shapes = [shape('local', [point('')]), grid, shape('remote', [point('remote')])];
    const load = jest.fn(async host => { if (host) throw new Error('offline'); return devices; });
    const snapshots = await readSnapshots(inventory(shapes), load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(getDataSourceHealthReport(shapes, snapshots).counts).toMatchObject({ available: 1, unknown: 2 });
    expect(validateDataBindingAvailability(shapes, snapshots).map(x => x.code)).toEqual(['unchecked-data-binding', 'unchecked-data-binding']);
    snapshots.set('remote', []);
    expect(getDataSourceHealthReport(shapes, snapshots).counts.unavailable).toBe(2);
    snapshots.set('remote', devices);
    expect(getDataSourceHealthReport(shapes, snapshots).counts.available).toBe(3);
});

test('thermal command IDs require an explicit command match and cannot be copied to another device', () => {
    const sample = { devkey:'11', commandId:'8', cmdtype:'A', name:'temp' };
    const thermal = { id:'cloud', moduleJson:{ attrs:{ dataKey:[sample] }, children:[{ className:'thermalMap' }] } };
    const rows = replacementRows(inventory([thermal]), new Map([['', devices]]));
    expect(rows[0].options).toHaveLength(0);
    expect(replaceDeviceAcrossShapes([thermal], [{ oldId:'11', newId:'27' }]).updatedCount).toBe(0);
    expect(getDataSourceHealthReport([thermal], devices).counts.unknown).toBe(1);
    const snapshot = [{ id:11, DeviceLastDataArr:[{ commandId:8, cmdType:'A', data:{ temp:21 } }] }];
    expect(getDataSourceHealthReport([thermal], snapshot).counts.available).toBe(1);
});
