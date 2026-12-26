import {
    SELECTION_CHROME_Z_INDEX,
    buildPromotedRectStyle,
    computeElementHtmlZIndex,
    findFirstHtmlOverlayIndex,
    isHtmlOverlayShape,
    reorderLayerShapes,
    resolveLocalSelectionBox,
    resolveSelectionChromeState,
} from './layerOrder';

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


test('recognizes assetKpiStrip and V5 industrial widgets as Html overlays and computes monotonic child zIndex', () => {
    const assetStrip = { id: 'a1', moduleJson: { attrs: {}, children: [{ className: 'assetKpiStrip', attrs: {} }] } };
    const navBar = { id: 'n1', moduleJson: { attrs: {}, children: [{ className: 'navBar', attrs: {} }] } };
    expect(isHtmlOverlayShape(assetStrip)).toBe(true);
    expect(isHtmlOverlayShape(navBar)).toBe(true);

    expect(computeElementHtmlZIndex(0, 0)).toBe(100);
    expect(computeElementHtmlZIndex(2, 0)).toBe(120);
    expect(computeElementHtmlZIndex(2, 1)).toBe(121);
    expect(computeElementHtmlZIndex(2, 1)).toBeGreaterThan(computeElementHtmlZIndex(2, 0));
    expect(computeElementHtmlZIndex(3, 0)).toBeGreaterThan(computeElementHtmlZIndex(2, 5));

    const gradStyle = buildPromotedRectStyle({
        fillLinearGradientStartPoint: { x: 0, y: 0 },
        fillLinearGradientEndPoint: { x: 100, y: 0 },
        fillLinearGradientColorStops: [0, '#122866', 1, '#1E72E8'],
        stroke: '#47DCFF',
        strokeWidth: 1,
        cornerRadius: 8,
    }, 100, 36);
    expect(gradStyle.background).toContain('linear-gradient');
    expect(gradStyle.border).toBe('1px solid #47DCFF');
    expect(gradStyle.borderRadius).toBe('8px');
});

test('resolves selection and hover chrome above all HTML widget overlays and measures local box safely', () => {
    expect(resolveSelectionChromeState({})).toBeNull();

    const selected = resolveSelectionChromeState({ isSelected: true, draggable: true });
    expect(selected).toMatchObject({ kind: 'selected', showAnchors: true, showRotateAnchor: true, zIndex: SELECTION_CHROME_Z_INDEX.selected });
    expect(selected.zIndex).toBeGreaterThan(computeElementHtmlZIndex(1000, 9));

    const locked = resolveSelectionChromeState({ isSelected: true, draggable: false });
    expect(locked).toMatchObject({ kind: 'locked', showAnchors: false, zIndex: SELECTION_CHROME_Z_INDEX.selected });

    const multi = resolveSelectionChromeState({ showSelectionFrame: true, draggable: true });
    expect(multi).toMatchObject({ kind: 'multi', borderColor: '#52c41a', showAnchors: false });

    const anchor = resolveSelectionChromeState({ showSelectionFrame: true, isAlignmentAnchor: true, draggable: true });
    expect(anchor).toMatchObject({ kind: 'anchor', borderColor: '#9254de' });

    const hover = resolveSelectionChromeState({ isElementHover: true, draggable: true });
    expect(hover).toMatchObject({ kind: 'canvasHover', borderColor: '#13c2c2' });
    expect(hover.zIndex).toBeGreaterThan(computeElementHtmlZIndex(1000, 9));

    const fromNode = resolveLocalSelectionBox({}, { getClientRect: () => ({ x: 4, y: 6, width: 320, height: 180 }) });
    expect(fromNode).toEqual({ x: 4, y: 6, width: 320, height: 180 });

    const fallback = resolveLocalSelectionBox({ moduleJson: { children: [{ attrs: { x: 10, y: 20, width: 200, height: 80 } }] } }, null);
    expect(fallback).toEqual({ x: 10, y: 20, width: 200, height: 80 });
});
