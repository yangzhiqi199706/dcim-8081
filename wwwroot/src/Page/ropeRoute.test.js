import { applyRouteEdit, editRoute, segmentLayout } from './ropeRoute';
import { buildRopePath, createRope } from './leakRope';
import { jointFractions, pointOnRope, resolveLocation } from './locatingRope';

const points = [[5, 5], [205, 5], [205, 205], [5, 205]];
const cfg = { thickness: 8, sections: '5,10,5', joints: [.15, .85], reverse: false, meterScale: 1, calibrated: true };
const line = [[5, 5], [405, 5]];
const readPoints = shape => shape.moduleJson.attrs.leakRope.points.map(([x, y]) =>
    [x * shape.moduleJson.children[0].attrs.width, y * shape.moduleJson.children[0].attrs.height]);
const world = (p, shape, [a,b,c,d]) => [shape.x + a * p[0] + c * p[1], shape.y + b * p[0] + d * p[1]];
const expectPoint = (a, b) => {
    expect(a[0]).toBeCloseTo(b[0], 6);
    expect(a[1]).toBeCloseTo(b[1], 6);
};

test('editing a straight line into a bend and back keeps the two endpoints', () => {
    const inserted = editRoute({}, line, 'insert', 1, [210, -80]);
    expect(inserted.points).toEqual([line[0], [210, -80], line[1]]);
    expect(editRoute({}, inserted.points, 'remove', 1).points).toEqual(line);
    expect(editRoute({}, line, 'remove', 0)).toBeNull();
    expect(editRoute({}, line, 'remove', 1)).toBeNull();
    expect(editRoute({}, points, 'remove', 3)).toBeNull();
    expect(editRoute({}, line, 'move', 1, line[0])).toBeNull();
    expect(editRoute({}, line, 'insert', 1, line[0])).toBeNull();
    expect(editRoute({}, line, 'move', 0, [NaN, 42])).toBeNull();
    expect(editRoute({}, [line[0], line[1], line[0]], 'remove', 1)).toBeNull();
});

test.each([true, false])('rebases negative edits without translating unaffected vertices or altering bindings, locator=%s', locating => {
    const shape = createRope(points.map(([x, y]) => ({ x:x+90, y:y+120 })), 'x', locating);
    const attrs = shape.moduleJson.attrs;
    attrs.dataKey = [{ key:3, name:'alarm' }];
    attrs.clickEvent = [{ page:'p2' }];
    if (locating) Object.assign(attrs.leakRope, cfg);
    const input = JSON.stringify(shape);
    const edit = editRoute(attrs.leakRope, points, 'move', 1, [-60, -30]);
    for (const transform of [[1,0,0,1], [0,2,-3,0], [.5,.15,.12,1.2]]) {
        const changed = JSON.parse(JSON.stringify(applyRouteEdit(shape, edit, transform)));
        expect(changed.id).toBe('x');
        expect(changed.width).toEqual(275);
        expect(changed.height).toEqual(245);
        expect(changed.moduleJson.width).toBe(changed.width);
        expect(changed.moduleJson.children[0].attrs.height).toBe(changed.height);
        expect(changed.moduleJson.attrs.dataKey).toEqual(attrs.dataKey);
        expect(changed.moduleJson.attrs.clickEvent).toEqual(attrs.clickEvent);
        readPoints(changed).forEach((p, i) =>
            expectPoint(world(p, changed, transform), world(edit.points[i], shape, transform)));
        if (locating) {
            expect(changed.moduleJson.attrs.leakRope.sections).toBe('5,10,5');
            expect(changed.moduleJson.attrs.leakRope.calibrated).toBe(true);
        } else expect(changed.moduleJson.attrs.leakRope.joints).toBeUndefined();
    }
    expect(JSON.stringify(shape)).toBe(input);
});

test.each([false,true])('localized rerouting keeps distant calibrated connectors in place, reverse=%s', reverse => {
    const settings = { ...cfg, reverse };
    const beforePath = buildRopePath(points, 8);
    const added = editRoute(settings, points, 'insert', 2, [350,105]);
    const afterPath = buildRopePath(added.points, 8);
    expect(added.joints[0]).toBeLessThan(added.joints[1]);
    cfg.joints.forEach((f,i) => {
        const a = pointOnRope(beforePath, f, reverse);
        const b = pointOnRope(afterPath, added.joints[i], reverse);
        expectPoint([a.x, a.y], [b.x, b.y]);
    });
    const changed = { ...settings, joints: added.joints };
    expect(resolveLocation(changed,5).fraction).toBeCloseTo(added.joints[0]);
    expect(resolveLocation(changed,10).fraction).toBeCloseTo((added.joints[0] + added.joints[1])/2);
    const back = editRoute(changed, added.points, 'remove', 2);
    back.joints.forEach((f,i) => expect(f).toBeCloseTo(cfg.joints[i]));
});

test('joints on the edited run follow the bend; automatic layouts stay automatic', () => {
    const settings = { ...cfg, sections: '5,15', joints: [.5] };
    const added = editRoute(settings, line, 'insert', 1, [205,205]);
    const marker = pointOnRope(buildRopePath(added.points, 8), added.joints[0]);
    expect(marker.x).toBeCloseTo(205);
    expect(marker.y).toBeGreaterThan(195);
    const moved = editRoute(settings, added.points, 'move', 1, [315,150]);
    const adjusted = pointOnRope(buildRopePath(moved.points, 8), moved.joints[0]);
    expect(Math.hypot(adjusted.x-315, adjusted.y-150)).toBeLessThan(9);
    const automatic = { ...settings, joints:null };
    const edited = editRoute(automatic, line, 'move', 0, [-55,80]);
    expect(jointFractions({ ...automatic, joints:edited.joints })).toEqual([.25]);
});

const runs = [[15, 25], [15, 125], [215, 125], [215, 235], [415, 235], [415, 335]];

test.each([false, true])('a segment moves both corners in one direction only, locator=%s', locating => {
    const settings = locating ? cfg : {};
    const before = JSON.stringify([runs, settings]);
    const horizontal = editRoute(settings, runs, 'segment', 2, [120, -45]);
    expect(horizontal.points).toEqual([runs[0], [15, 80], [215, 80], ...runs.slice(3)]);
    const vertical = editRoute(settings, horizontal.points, 'segment', 3, [68, 70]);
    expect(vertical.points).toEqual([runs[0], [15, 80], [283, 80], [283, 235], ...runs.slice(4)]);
    const backwards = editRoute(settings, runs.slice().reverse(), 'segment', 4, [84, -45]);
    expect(backwards.points.reverse()).toEqual(horizontal.points);
    expect(JSON.stringify([runs, settings])).toBe(before);
});

test('first, last and single segments include the corresponding endpoints', () => {
    expect(editRoute({}, runs, 'segment', 1, [-25, 11]).points)
        .toEqual([[-10, 25], [-10, 125], ...runs.slice(2)]);
    expect(editRoute({}, runs, 'segment', 5, [44, 11]).points)
        .toEqual([...runs.slice(0, 4), [459, 235], [459, 335]]);
    const moved = editRoute(cfg, line, 'segment', 1, [-100, 22]);
    expect(moved.points).toEqual([[5, 27], [405, 27]]);
    moved.joints.forEach((v, i) => expect(v).toBeCloseTo(cfg.joints[i]));
});

test('ignores movement along the segment, degenerate edits and invalid indices', () => {
    expect(editRoute(cfg, runs, 'segment', 2, [200, 0])).toBeNull();
    expect(editRoute(cfg, runs, 'segment', 3, [0, 100])).toBeNull();
    expect(editRoute(cfg, runs, 'segment', 2, [2, -100])).toBeNull();
    expect(editRoute(cfg, runs, 'segment', 0, [3, 12])).toBeNull();
    expect(editRoute(cfg, runs, 'segment', runs.length, [3, 12])).toBeNull();
    expect(editRoute(cfg, runs, 'segment', 1, [NaN, 20])).toBeNull();
    expect(editRoute(cfg, runs, 'segment', 1, [5, 11], { matrix: [0, 0, 0, 1, 0, 0] })).toBeNull();
});

test('diagonals stay parallel and stop as a unit at the first canvas boundary', () => {
    const diagonal = [[40, 10], [140, 110]];
    const frame = { width: 160, height: 170 };
    const edit = editRoute({}, diagonal, 'segment', 1, [-75, 125], frame);
    expectPoint(edit.points[0], [0, 50]);
    expectPoint(edit.points[1], [100, 150]);
    const back = editRoute({}, diagonal, 'segment', 1, [80, -115], frame);
    expectPoint(back.points[0], [50, 0]);
    expectPoint(back.points[1], [150, 100]);
});

test('compact segments leave the midpoint available for sliding and keep the insert grip on the canvas', () => {
    const frame = { width: 300, height: 220 };
    const top = segmentLayout([45, 10], [65, 10], 8, frame);
    expect(top.mid).toEqual([55, 10]);
    expect(top.insert).toEqual([55, 34]);
    expect(top.cursor).toBe('ns-resize');
    const right = segmentLayout([290, 45], [290, 65], 8, frame);
    expect(right.mid).toEqual([290, 55]);
    expect(right.insert).toEqual([266, 55]);
    expect(right.cursor).toBe('ew-resize');
    const normal = segmentLayout([20, 25], [220, 25], 8, frame);
    expect(normal.insert).toEqual(normal.mid);
});

test('a ninety-degree rotation does not block motion along a canvas edge', () => {
    const cos = Math.cos(Math.PI / 2);
    const frame = { matrix: [cos, 1, -1, cos, 150, 0], width: 300, height: 250 };
    const edge = [[0, 0], [120, 0]];
    expect(segmentLayout(...edge, 8, frame).cursor).toBe('ew-resize');
    const result = editRoute({}, edge, 'segment', 1, [50, 130], frame);
    expectPoint(result.points[0], [0, -50]);
    expectPoint(result.points[1], [120, -50]);
});

test('a rotated and scaled rope uses the canvas normal and zoom, then rebases correctly', () => {
    const matrix = [0, 1.4, -.35, 0, 150, 20];
    const frame = { matrix, width: 450, height: 680 };
    const changed = editRoute(cfg, runs, 'segment', 2, [42, 17], frame);
    expectPoint(changed.points[1], [15, 5]);
    expectPoint(changed.points[2], [215, 5]);
    const shape = createRope(runs.map(([x, y]) => ({x, y})), 'v', true);
    const saved = applyRouteEdit(shape, changed, matrix);
    readPoints(saved).forEach((p,i) => {
        const original = world(runs[i], shape, matrix);
        if (i === 1 || i === 2) original[0] += 42;
        expectPoint(world(p, saved, matrix), original);
    });
});

test.each([false, true])('manual connectors follow their own segments without changing calibration, reverse=%s', reverse => {
    const path = buildRopePath(runs, cfg.thickness);
    const total = path[path.length - 1].length;
    const joints = [190 / total, 1 - .5 * 100 / total];
    const settings = { ...cfg, joints: reverse ? joints.map(f => 1-f).reverse() : joints, reverse };
    const moved = editRoute(settings, runs, 'segment', 2, [50, -48]);
    const after = buildRopePath(moved.points, cfg.thickness);
    const changed = { ...settings, joints:moved.joints };
    settings.joints.forEach((fraction, i) => {
        const previous = pointOnRope(path, fraction, reverse);
        const current = pointOnRope(after, moved.joints[i], reverse);
        expectPoint([current.x, current.y], [previous.x, previous.y - (previous.y < 200 ? 48 : 0)]);
    });
    expect(resolveLocation(changed, 5).fraction).toBeCloseTo(moved.joints[0]);
    expect(resolveLocation(changed, 10).fraction).toBeCloseTo((moved.joints[0] + moved.joints[1]) / 2);
    expect(resolveLocation(changed, 15).fraction).toBeCloseTo(moved.joints[1]);
    expect(editRoute({ ...cfg, joints:null }, runs, 'segment', 2, [1, 25]).joints).toBeNull();
});
