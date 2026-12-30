import { createRope, paintRope, ropeState, snapRopePoint } from './leakRope';
import { resolveIndustrialWidgetPreview } from './industrialWidgets';

const points = [{ x: 30, y: 10 }, { x: 230, y: 10 }, { x: 230, y: 130 }];
test('preserves vertices across page serialization and handles straight lines', () => {
    expect(createRope([], 'a')).toBeNull();
    expect(createRope([points[0], points[0]], 'a')).toBeNull();
    expect(createRope(points.slice(0, 2), 'a').height).toBe(10);
    const shape = JSON.parse(JSON.stringify(createRope(points, 'b')));
    const restored = shape.moduleJson.attrs.leakRope.points.map(([u,v]) =>
        ({ x: shape.x + u * shape.width, y: shape.y + v * shape.height }));
    expect(restored).toEqual(points);
});
test('axis lock uses the last vertex', () => {
    expect(snapRopePoint(points, { x: 233, y: 20 }, true)).toEqual({ x: 230, y: 20 });
    expect(snapRopePoint(points, { x: 23, y: 120 }, true)).toEqual({ x: 23, y: 130 });
});
test('never treats missing or invalid readings as normal', () => {
    const cfg = createRope(points, 'a').moduleJson.attrs.leakRope;
    expect(ropeState(cfg, [0, '0'])).toBe('normal');
    expect(ropeState(cfg, [0, 2])).toBe('broken');
    expect(ropeState(cfg, [null, 2, '1'])).toBe('wet');
    [[], [null], [''], [0, 3]].forEach(vals => expect(ropeState(cfg, vals)).toBe('unknown'));
});
test('uses custom raw codes before display text', () => {
    const shape = createRope(points, 'a');
    shape.moduleJson.attrs.leakRope.wet = '17';
    shape.moduleJson.attrs.dataKey = [{ key: 1, name: 'water' }];
    resolveIndustrialWidgetPreview(shape, () => '0', () => 17);
    expect(shape.moduleJson.attrs.ropeState).toBe('wet');
});

test('each visible twist has the same handedness along a returning route', () => {
    let strokes, seams;
    const ctx = {
        save() {}, restore() {}, stroke() {},
        beginPath() { strokes = []; },
        fill() { if (strokes.length > 1) seams = strokes; },
        moveTo(x, y) { strokes.push([[x, y]]); },
        lineTo(x, y) { strokes[strokes.length - 1].push([x, y]); },
    };
    paintRope(ctx, [[0, 0], [200, 0], [200, 200], [0, 200]], 8, true, 'normal');
    const directions = new Set();
    expect(seams.length).toBeGreaterThan(10);
    for (const turn of seams) {
        const [x, y] = turn[0];
        const [endX, endY] = turn[turn.length / 2 - 1];
        if (Math.max(x, endX) < 180) {
            const sign = y < 100 ? 1 : -1;
            directions.add(sign);
            expect((endY - y) * sign).toBeLessThan(0);
        } else if (y > 20 && endY < 180) {
            directions.add(0);
            expect(endX).toBeGreaterThan(x);
        }
    }
    expect(directions.size).toBe(3);
});