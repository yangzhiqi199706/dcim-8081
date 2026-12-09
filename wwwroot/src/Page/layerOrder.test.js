import { findFirstHtmlOverlayIndex, isHtmlOverlayShape, reorderLayerShapes } from './layerOrder';

const makeShapes = (ids) => ids.map((id) => ({ id }));
const idsOf = (res) => res.shapes.map((s) => s.id);

test('brings single and multiple selected shapes to top while preserving relative order', () => {
    const shapes = makeShapes(['a', 'b', 'c', 'd']);
    const single = reorderLayerShapes(shapes, ['b'], 'top');
    expect(single.changed).toBe(true);
    expect(idsOf(single)).toEqual(['a', 'c', 'd', 'b']);

    const multi = reorderLayerShapes(shapes, ['a', 'c'], 'top');
    expect(multi.changed).toBe(true);
    expect(idsOf(multi)).toEqual(['b', 'd', 'a', 'c']);

    const alreadyTop = reorderLayerShapes(shapes, ['c', 'd'], 'top');
    expect(alreadyTop.changed).toBe(false);
    expect(idsOf(alreadyTop)).toEqual(['a', 'b', 'c', 'd']);
});

test('sends single and multiple selected shapes to bottom while preserving relative order', () => {
    const shapes = makeShapes(['a', 'b', 'c', 'd']);
    const single = reorderLayerShapes(shapes, ['c'], 'bottom');
    expect(single.changed).toBe(true);
    expect(idsOf(single)).toEqual(['c', 'a', 'b', 'd']);

    const multi = reorderLayerShapes(shapes, ['b', 'd'], 'bottom');
    expect(multi.changed).toBe(true);
    expect(idsOf(multi)).toEqual(['b', 'd', 'a', 'c']);

    const alreadyBottom = reorderLayerShapes(shapes, ['a', 'b'], 'bottom');
    expect(alreadyBottom.changed).toBe(false);
});

test('moves single and multi-selected shapes up and down by one layer cleanly', () => {
    const shapes = makeShapes(['a', 'b', 'c', 'd']);
    const upOne = reorderLayerShapes(shapes, ['b'], 'up');
    expect(upOne.changed).toBe(true);
    expect(idsOf(upOne)).toEqual(['a', 'c', 'b', 'd']);

    const upMulti = reorderLayerShapes(shapes, ['a', 'b'], 'up');
    expect(upMulti.changed).toBe(true);
    expect(idsOf(upMulti)).toEqual(['c', 'a', 'b', 'd']);

    const downOne = reorderLayerShapes(shapes, ['c'], 'down');
    expect(downOne.changed).toBe(true);
    expect(idsOf(downOne)).toEqual(['a', 'c', 'b', 'd']);

    const downMulti = reorderLayerShapes(shapes, ['c', 'd'], 'down');
    expect(downMulti.changed).toBe(true);
    expect(idsOf(downMulti)).toEqual(['a', 'c', 'd', 'b']);
});

test('detects Html overlay widgets and finds first Html overlay index for canvas promotion', () => {
    const plainText = { id: 't1', moduleJson: { attrs: {}, children: [{ className: 'Text', attrs: { name: 'description', text: 'Hi' } }] } };
    const kpiCard = { id: 'k1', moduleJson: { attrs: {}, children: [{ className: 'kpiCard', attrs: {} }] } };
    const textAbove = { id: 't2', moduleJson: { attrs: {}, children: [{ className: 'Text', attrs: { name: 'description', text: 'Top' } }] } };
    expect(isHtmlOverlayShape(plainText)).toBe(false);
    expect(isHtmlOverlayShape(kpiCard)).toBe(true);
    expect(findFirstHtmlOverlayIndex([plainText, kpiCard, textAbove])).toBe(1);
    expect(findFirstHtmlOverlayIndex([plainText, textAbove])).toBe(-1);
});
