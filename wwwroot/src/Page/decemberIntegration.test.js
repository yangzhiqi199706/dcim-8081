import { createPreviewSessionCache } from './previewSessionCache';
import { resolveIndustrialWidgetPreview } from './industrialWidgets';
import { replaceDeviceAcrossShapes } from './dataEnhancements';
import { createDesignerHistory } from './designerHistory';

test('same-host frames share snapshots but errors are retried and expiry refreshes', async () => {
    const hostWindow = {};
    const one = createPreviewSessionCache({ hostWindow });
    const two = createPreviewSessionCache({ hostWindow });
    const load = jest.fn(async () => ({ code: 100, data: [{ DevID: 7 }] }));
    const first = await one.getOrFetchHistory('a', load);
    const next = await two.getOrFetchHistory('a', load);
    expect(next).toEqual(first);
    expect(next).not.toBe(first);
    expect(load).toHaveBeenCalledTimes(1);
    await two.getOrFetchHistory('b', load);
    await two.getOrFetchHistory('a', load, { now: Date.now() + 181000 });
    expect(load).toHaveBeenCalledTimes(3);
    const fail = jest.fn(async () => ({ code: 400, data: [] }));
    await one.getOrFetchHistory('c', fail);
    await one.getOrFetchHistory('c', fail);
    expect(fail).toHaveBeenCalledTimes(2);
});

test.each([['max', 'hot'], ['min', 'cool']])('KPI %s winner ignores the missing point', (aggregateMode, name) => {
    const attrs = { kpiCard: { aggregateMode }, dataKey: [
        { key: '1', name: 'bad' }, { key: '2', name: 'hot' }, { key: '3', name: 'cool' }
    ] };
    resolveIndustrialWidgetPreview({ moduleJson: { attrs, children: [{ className: 'kpiCard' }] } },
        b => ({ bad: null, hot: 28, cool: 21 })[b.name]);
    expect(attrs.kpiCard.secondaryDisplayValue).toBe(name);
});

test('nested V6 device replacement respects remote host and locked shapes', () => {
    const attrs = { dualArcGauge: { left: { dataKeys: [{ key: '7' }, { key: '7', sourceHost: 'remote' }] } } };
    const shape = { moduleJson: { attrs, children: [{ className: 'dualArcGauge' }] } };
    const result = replaceDeviceAcrossShapes([shape, { ...shape, draggable: false }], [{ oldId: '7', newId: '8' }]);
    expect(result.updatedCount).toBe(1);
    expect(result.shapes[0].moduleJson.attrs.dualArcGauge.left.dataKeys.map(b => b.key)).toEqual(['8','7']);
    expect(attrs.dualArcGauge.left.dataKeys[0].key).toBe('7');
});

test('background is restored together with movement history', () => {
    const history = createDesignerHistory();
    history.reset([], 'a');
    history.push([], 'b');
    history.move([], 'right', false);
    history.step(-1);
    expect(history.background()).toBe('b');
    history.step(-1);
    expect(history.background()).toBe('a');
    history.step(1);
    expect(history.background()).toBe('b');
});
