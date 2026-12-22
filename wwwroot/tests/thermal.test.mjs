import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  config,
  colorOpacity,
  center,
  celsius,
  readSamples,
  quality,
  candidate,
  indexOf,
  validate,
  sequence,
  batchPlan,
  rectangle,
} from '../src/Page/thermal/model.js';
import { createFieldJob, makeField, sample } from '../src/Page/thermal/field.js';
const cfg = config({ rows: 8, cols: 12, radius: 12 });
const point = (i, value = 24) => ({
  ...center(i, cfg),
  devkey: '2',
  cmdtype: 'A1',
  commandId: '9',
  name: '机柜' + i + '温度',
  unit: 'auto',
  plane: 0,
  value,
});
const grid = [0, 11, 84, 95].map((i) => point(i));
test('units, special values and protocol guard', () => {
  assert.equal(celsius('0(℃)'), 0);
  assert.equal(celsius(0, 'C'), 0);
  assert.equal(celsius('0'), null);
  assert.equal(celsius('77.0(℉)'), 25);
  assert.equal(celsius('23.5(℃(>=3276.7无效))'), 23.5);
  for (const s of ['3276.7(℃(>=3276.7无效))', '--', '99%', '', null, undefined, Infinity])
    assert.equal(celsius(s), null);
  for (const key of ['排气温度1异常', '温度上限', '设定回风温度', '温度告警'])
    assert.equal(candidate(key), false);
  assert.ok(candidate('A-10机柜前温度'));
});
test('device, command id and command type must all match', () => {
  const cmd = {
    id: 9,
    DevID: 2,
    CommandType: 'A1',
    LastReceiveData: JSON.stringify({ 机柜0温度: '25℃' }),
  };
  const other = { ...cmd, id: 10, LastReceiveData: JSON.stringify({ 机柜0温度: '42℃' }) };
  assert.equal(readSamples([grid[0]], [other, cmd])[0].value, 25);
  for (const rows of [[cmd, cmd], [other], [{ ...cmd, CommandType: 'A2' }], [{ ...cmd, DevID: 3 }], []])
    assert.equal(readSamples([grid[0]], rows)[0].reason, '绑定失配');
});
test('timestamps and disconnects', () => {
  const now = Date.now(),
    s = { time: new Date(now - 20000).toISOString(), value: 0 };
  assert.equal(quality(s, 20, now), '');
  assert.equal(quality(s, 19, now), '已超时');
  assert.equal(quality({ ...s, time: '' }, 20, now), '时间未知');
  assert.equal(quality({ ...s, reason: '离线' }, 20, now), '离线');
});
test('batch respects gaps, conflicts, layer and bounds', () => {
  const seq = sequence([point(9), point(11)], point(9), 'name', 3);
  assert.deepEqual(
    seq.map((p) => p?.name || null),
    ['机柜9温度', null, '机柜11温度'],
  );
  const plan = batchPlan(cfg, 2, seq, 'right', 2, []);
  assert.equal(plan.error, '');
  assert.deepEqual(
    plan.next.map((p) => indexOf(p, cfg)),
    [2, 6],
  );
  assert.ok(batchPlan(cfg, 2, seq, 'left', 2, []).error);
  assert.ok(batchPlan(cfg, 2, seq, 'right', 2, plan.next).error);
  assert.ok(validate([point(1), { ...point(1), ...center(2, cfg) }], cfg));
  assert.equal(validate([point(1), { ...point(1), plane: 1 }], cfg), '');
  assert.ok(validate([point(1), point(2)], { ...cfg, cols: 1 }));
});
test('constant field remains constant, preserves exact samples and excludes stale cells', () => {
  const pts = grid.concat({ ...point(40), reason: '已超时' });
  const field = makeField(cfg, pts, 1.5);
  let n = 0;
  for (let i = 0; i < field.width * field.height; i++) {
    const v = sample(field, pts, i);
    if (v !== null) {
      assert.ok(Math.abs(v - 24) < 0.00001);
      n++;
    }
  }
  assert.ok(n > 10000);
  const centerIndex = (p) =>
    Math.floor(p.v * field.height) * field.width + Math.floor(p.u * field.width);
  assert.equal(sample(field, pts, centerIndex(pts[4])), null);
  pts[0].value = 35;
  assert.equal(sample(field, pts, centerIndex(pts[0])), 35);
});
test('no extrapolation from collinear points or across a barrier', () => {
  const line = [0, 4, 10, 11].map((i) => point(i));
  const mid = (f) => f.width * Math.floor(f.height / 2) + Math.floor(f.width / 3);
  const f = makeField(cfg, line, 1.5);
  assert.equal(sample(f, line, mid(f)), null);
  for (const areas of [[rectangle(5, 89, cfg, 0)], [rectangle(5, 95, cfg, 2)]]) {
    const g = makeField({ ...cfg, areas }, grid, 1.5);
    assert.equal(sample(g, grid, mid(g)), null);
  }
});
test('grid positions survive page JSON round-trip', () => {
  const saved = JSON.parse(JSON.stringify({ temperatureMap: cfg, dataKey: grid }));
  assert.deepEqual(
    saved.dataKey.map((p) => indexOf(p, saved.temperatureMap)),
    [0, 11, 84, 95],
  );
  assert.equal(indexOf(saved.dataKey[1], { ...cfg, cols: 24 }), 23);
});

const panel = config({ cols: 12, rows: 7, opacity: 30 });
const readings = [
  [46.1, 23.2, 24.6, 25.9],
  [30.7, 21.4, 25.6, 26.7],
  [29.4, 20.2, 24.9, 31.9],
  [22.7, 18.9, 22.3, 26.3],
  [23.5, 19.2, 21.6, 22.2],
  [24.8, 19.5, 23.8, 31.7],
];
const rack = readings.flatMap((row, y) => [7, 8, 10, 11].map((x, k) => ({
  ...center(y * panel.cols + x, panel), value: row[k],
})));
const at = (field, pts, x, y) => sample(field, pts,
  Math.floor(y * field.height / panel.rows) * field.width + Math.floor(x * field.width / panel.cols));
test('24 probes: fill just the six-row rack, including both half-cell end gaps', () => {
  for (const height of [360,386]) {
    const f = makeField(panel, rack, 720 / height);
    const last = 6 * f.height / 7 - 1;
    for(let y=0; y<f.height; y++) for(let x=0; x<f.width; x++){
      const v = sample(f,rack,y*f.width+x);
      assert.equal(v!==null, y<=last && x>=7*f.width/12);
    }
    for (const p of rack) assert.equal(at(f,rack,p.u*12,p.v*7),p.value);
    assert.ok(Math.abs(at(f,rack,9.5,0)-23.9)<1e-5);
    assert.ok(Math.abs(at(f,rack,9.5,5.999)-21.65)<1e-5);
  }
});
test('no filling an expired point, an excluded column or a gap across zones', () => {
  const bad = [...rack, {...center(9, panel),reason:'已超时'}];
  assert.equal(at(makeField(panel,bad,2),bad,9.5,0),null);
  for (const area of [rectangle(9,69,panel,0),rectangle(10,71,panel,2)]) {
    const f=makeField({...panel,areas:[area]},rack,2);
    assert.equal(at(f,rack,9.5,0),null);
    assert.equal(at(f,rack,9.5,5.999),null);
  }
});
test('palette and temperature do not change the configured alpha in normal mode', () => {
  for (const vivid of [false, true])
    for (const opacity of [0, 1, 10, 30, 65, 80, 100])
      for (const t of [undefined, 18, 24, 31, 36, 46.1])
        assert.equal(colorOpacity({ ...panel, vivid, opacity }, t), opacity / 100);
});
test('optional warm overlay preserves aisles and respects zero, low and high alpha limits', () => {
  const c = config({ opacity: 10, min: 18, max: 40, emphasizeHeat: true, heatOpacity: 80 });
  assert.equal(colorOpacity(c, 24.6), 0.1);
  assert.equal(colorOpacity(c, 44), 0.8);
  let last = 0;
  for (let v = 18; v <= 45; v += 0.25) {
    const alpha = colorOpacity(c, v);
    assert.ok(alpha >= last && alpha >= 0.1 && alpha <= 0.8);
    last = alpha;
  }
  for (const opacity of [0, 90, 100])
    assert.equal(colorOpacity({ ...c, opacity }, 44), opacity / 100);
  assert.deepEqual(config(JSON.parse(JSON.stringify(c))), c);
});

test('partial and complete warmup preserve the full field, including missing probes', () => {
  const points = [13, 16, 19, 37, 40, 43, 61, 64, 67, 73, 76, 79].map(i => point(i));
  points[4].reason = 'offline';
  for (const aisleMode of ['off', 'outer']) {
    const c = config({ ...cfg, aisleMode });
    const job = createFieldJob(c, points, 1.6);
    for (let row = 0; row < 12; row++) assert.equal(job.step(), false);
    if (aisleMode === 'outer') while (!job.step()) {}
    assert.deepEqual(job.finish(), makeField(c, points, 1.6));
  }
});
