import { test } from 'node:test';
import assert from 'node:assert/strict';
import { center, config, indexOf, rectangle, useAisles } from '../src/Page/thermal/model.js';
import { makeField, sample, rgb } from '../src/Page/thermal/field.js';

const c = config({ cols: 30, rows: 13, min: 18, max: 40 });
const pts = [];
for (let y = 3; y <= 8; y++) {
  for (const x of [1, 5, 9, 13, 18, 22, 26]) {
    if ((x === 1 && y !== 8) || (x === 18 && y === 4)) continue;
    for (const col of [x, x + 1]) pts.push({ ...center(y * c.cols + col, c), value: 46.1 });
  }
}
const read = (field, points, p) => sample(field, points,
  Math.floor(p.v * field.height) * field.width + Math.floor(p.u * field.width));
const at = (field, points, col, row) => read(field, points, center(row * c.cols + col, c));

// Sample fractional screen positions like the canvas scaler, including the 26 px header.
function along(f, points, p, dx, dy) {
  const x = (p.u + dx / 1800) * f.width - 0.5;
  const y = (p.v + dy / 874) * f.height - 0.5;
  const at = Math.floor(y) * f.width + Math.floor(x);
  const a = x - Math.floor(x), b = y - Math.floor(y);
  const row = (k) => (1 - a) * sample(f, points, k) + a * sample(f, points, k + 1);
  return (1 - b) * row(at) + b * row(at + f.width);
}

test('edge and interior peaks radiate from the centre and cool in all eight directions', () => {
  const points = pts.map(p => ({ ...p, value: 24 }));
  const f = makeField(c, points, 1800 / 874);
  for (const [x, y, radius] of [[22, 3, 32], [5, 4, 29], [9, 5, 53]]) {
    const p = points.find(q => indexOf(q, c) === y * c.cols + x);
    p.value = 44;
    assert.equal(read(f, points, p), 44);
    const mid = [];
    for (let j = 0; j < 8; j++) {
      const angle = j * Math.PI / 4;
      let previous = 44;
      for (let k = 1; k <= 8; k++) {
        const d = k * radius / 8;
        const t = along(f, points, p, d * Math.cos(angle), d * Math.sin(angle));
        assert.ok(t < previous, `peak ${x},${y}, direction ${j}, distance ${d}: ${t} >= ${previous}`);
        if (k === 4) mid.push(t);
        previous = t;
      }
      assert.ok(previous < 28);
    }
    assert.ok(Math.max(...mid) - Math.min(...mid) < 1.5);
    p.value = 24;
  }
});

test('without aisle simulation the edge probe still has a round core and blank surroundings', () => {
  const points = pts.map(p => ({ ...p, value: 24 }));
  const f = makeField({ ...c, aisleMode: 'off' }, points, 1800 / 874);
  const p = points.find(q => indexOf(q, c) === 3 * c.cols + 22);
  p.value = 44;
  assert.equal(read(f, points, p), 44);
  assert.equal(at(f, points, 22, 2), null);
  for (let j = 0; j < 8; j++) {
    const angle = j * Math.PI / 4;
    const ray = d => along(f, points, p, d * Math.cos(angle), d * Math.sin(angle));
    assert.ok(ray(8) < 44 && ray(8) > ray(16) && ray(16) > ray(25));
  }
});

test('both colour ramps retain endpoints, smooth joins, and bounded RGB channels', () => {
  for (const vivid of [false, true]) {
    const palette = { ...c, vivid };
    let last = rgb(c.min - 10, palette);
    assert.deepEqual(last, vivid ? [18, 92, 255] : [34, 95, 240]);
    for (let i = 1; i <= 1280; i++) {
      const next = rgb(c.min + i * (c.max - c.min) / 1280, palette);
      next.forEach((v, j) => {
        assert.ok(v >= 0 && v <= 255);
        assert.ok(Math.abs(v - last[j]) <= 1);
      });
      last = next;
    }
    assert.deepEqual(last, vivid ? [255, 41, 65] : [230, 56, 65]);
    assert.deepEqual(rgb(100, palette), last);
  }
});

test('72-point layout fills the four perimeter aisles without hot pixels or synthetic bindings', () => {
  assert.equal(pts.length, 72);
  const copy = structuredClone(pts);
  const f = makeField(c, pts, 2);
  assert.ok(f.aisle.active);
  let outerCount = 0;
  for (let i = 0; i < f.width * f.height; i++) {
    const col = Math.floor((i % f.width) * c.cols / f.width);
    const row = Math.floor(Math.floor(i / f.width) * c.rows / f.height);
    const outer = row < 3 || row > 8 || col >= 28 || col < (row === 8 ? 1 : 5);
    const v = sample(f, pts, i);
    assert.ok(Number.isFinite(v));
    assert.equal(!!f.aisle.outer[row * c.cols + col], outer);
    if (outer) {
      outerCount++;
      assert.ok(v >= 19 && v <= 24.6);
    }
  }
  assert.ok(outerCount > f.width * f.height / 2);
  for (const p of pts) assert.equal(read(f, pts, p), p.value);
  assert.ok(at(f, pts, 22, 2) > at(f, pts, 22, 0));
  assert.equal(at(f, pts, 0, 0), 19);
  assert.deepEqual(pts, copy);
  const changed = pts.map(p => ({ ...p, value: 20 }));
  assert.ok(at(f, changed, 22, 2) < at(f, pts, 22, 2));
  assert.equal(read(f, changed, pts[0]), 20);
});

test('expired rack cells stay empty and inactive zones never generate an aisle', () => {
  const failed = pts.map((p, i) => i ? p : { ...p, reason: '已超时' });
  const f = makeField(c, failed, 2);
  assert.equal(read(f, failed, pts[0]), null);
  assert.equal(f.aisle.outer[indexOf(pts[0], c)], 0);
  for (const z of [0, 2]) {
    const areas = [rectangle(3, 12 * 30 + 3, c, z)];
    const g = makeField({ ...c, areas }, pts, 2);
    assert.equal(at(g, pts, 3, 7), null);
    assert.equal(at(g, pts, 1, 2), null);
    assert.equal(at(g, pts, 1, 8), 46.1);
    assert.ok(at(g, pts, 5, 2) <= 24.6);
  }
  const noValid = pts.map(p => ({ ...p, reason: '离线' }));
  const g = makeField(c, noValid, 2);
  assert.equal(g.aisle.active, false);
  assert.equal(at(g, noValid, 5, 2), null);
});

test('manual, automatic, disabled, remote background, and saved settings', () => {
  const small = [pts[0], pts[1], pts[12]];
  assert.equal(useAisles(c, small), false);
  assert.equal(useAisles(c, pts), true);
  const manual = config({ ...c, aisleMode: 'outer', aisleBase: 21, aisleReach: 2 });
  assert.deepEqual(config(JSON.parse(JSON.stringify(manual))), manual);
  const f = makeField(manual, small, 2);
  assert.equal(at(f, small, 29, 12), 21);
  assert.equal(at(f, small, 5, 0), 21);
  const disabled = makeField({ ...c, aisleMode: 'off' }, pts, 2);
  assert.equal(at(disabled, pts, 0, 0), null);
  assert.equal(disabled.aisle, null);
  assert.equal(config({ ...c, aisleBase: 55 }).aisleBase, 22);
});
