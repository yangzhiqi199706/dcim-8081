import { test } from 'node:test';
import assert from 'node:assert/strict';
import { box, edge, boundary, checkOutline, unbind } from '../src/Page/thermal/outline.js';
import { config, validate, center, zone, batchPlan } from '../src/Page/thermal/model.js';
import { nextVacant } from '../src/Page/thermal/bindings.js';
import { makeField, sample } from '../src/Page/thermal/field.js';
const ring = (a) => a.map(([u, v]) => ({ u, v }));
const hole = ring([
  [0.49, 0.1],
  [0.51, 0.1],
  [0.51, 0.9],
  [0.49, 0.9],
]);
const outline = { aspect: 1, rings: [box, hole] };
const c = config({ freeform: true, outline, cols: 10, rows: 10, aisleMode: 'outer', radius: 10 });
test('regular map ignores outlines, arc midpoint and diagonal follow scaled shape', () => {
  assert.equal(zone({ u: 0.5, v: 0.5 }, { ...c, freeform: false }), 1);
  assert.deepEqual(edge({ u: 0, v: 1, bend: -1 }, { u: 1, v: 1 }, 2, 0.5), { u: 0.5, v: 0 });
  assert.equal(zone({ u: 0.5, v: 0.5 }, c), 0);
  const b = boundary({
    ...c,
    outline: {
      rings: [
        ring([
          [0, 0],
          [0.6, 0],
          [1, 0.4],
          [1, 1],
          [0.5, 1],
          [0.5, 0.6],
          [0, 0.6],
        ]),
      ],
    },
  });
  assert(!b.contains({ u: 0.9, v: 0.1 }));
  assert(!b.contains({ u: 0.1, v: 0.8 }));
  assert(b.contains({ u: 0.7, v: 0.5 }));
});
test('reject self intersections, exterior or nested holes and lost bindings', () => {
  assert.equal(checkOutline(outline), '');
  assert(
    checkOutline({
      rings: [
        ring([
          [0, 0],
          [1, 1],
          [1, 0],
          [0, 1],
        ]),
      ],
    }),
  );
  assert(checkOutline({ rings: [hole, box] }));
  assert(checkOutline({ rings: [box, hole, hole] }));
  assert(validate([{ u: 0.5, v: 0.5, plane: 0 }], c));
});
test('narrow wall prevents stepping, batch and interpolation even within a grid interval', () => {
  assert.equal(nextVacant(c, 44, 'right', []), null);
  assert(batchPlan(c, 44, [{}, {}], 'right', 1, []).error);
  const pts = [24, 42, 74, 25, 47, 75].map((i, j) => ({ ...center(i, c), value: j < 3 ? 35 : 19 }));
  const f = makeField(c, pts, 1);
  const at = (u) => Math.floor(f.height * 0.46) * f.width + Math.floor(f.width * u);
  assert.equal(sample(f, pts, at(0.5)), null);
  for (let i = 0; i < 8; i++) assert(f.ids[at(0.47) * 8 + i] < 3);
  assert(sample(f, pts, at(0.47)) > 19);
});
test('unbind only specified layer, all or undo via original snapshot', () => {
  const a = [{ plane: 0 }, { plane: 2 }, { plane: 0 }];
  assert.deepEqual(unbind(a, 0), [a[1]]);
  assert.deepEqual(unbind(a, null), []);
  assert.equal(a.length, 3);
});
