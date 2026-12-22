import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalog, remaining, batchSequence, nextVacant } from '../src/Page/thermal/bindings.js';
import {
  batchPlan, center, config, indexOf, pointKey, readSamples, rectangle, validate, quality,
} from '../src/Page/thermal/model.js';

const devices = [{ id: 53, DeviceName: '接收器1' }, { id: 54, DeviceName: '接收器2' }];
const label = (n, side = '前') => 'B-' + n + '机柜' + side + '温度';
const command = (id, type, start, count, dev = '53') => ({
  DevID: dev, id, CommandType: type, ProtocolCode: 'P' + type, CommandDesc: '采集' + type,
  LastReceiveData: JSON.stringify(Object.fromEntries(
    Array.from({ length: count }, (_, i) => start + i).flatMap(n => [
      [label(n), (20 + n / 10).toFixed(1) + '(℃)'],
      [label(n, '后'), (28 + n / 10).toFixed(1) + '(℃)'],
      ['B-' + n + '湿度', '45%'],
    ]))),
});
const a1 = command(94, 'A1', 1, 19), a2 = command(95, 'A2', 20, 17);
const commands = [a2, a1, command(97, '2', 50, 1), command(99, 'A1', 1, 3, '54')];
const data = catalog(devices, commands, 'local');
const all = data.byDevice.get('53'), free = remaining(all, new Set());
const c = config({ cols: 30, rows: 13 });
const bindAt = (entry, i, plane = 0) => ({ ...entry.binding, ...center(i, c), plane });
const get = (n, side = '前') => free.find(e => e.binding.name === label(n, side));
const taken = (list, plane = 0) => new Set(list.filter(p => p.plane === plane).map(pointKey));

test('merge 38 and 34 temperatures with natural numbering, preserving the actual command and source', () => {
  assert.equal(free.length, 72);
  assert.equal(all.length, 108);
  assert.ok(free.findIndex(e => e.binding.name === label(2)) < free.findIndex(e => e.binding.name === label(10)));
  assert.deepEqual(remaining(all, new Set(), false, 'b-2 柜前').map(e => e.binding.name),
    [2, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29].map(n => label(n)));
  assert.equal(remaining(all, new Set(), false, 'A2 机柜后').length, 17);
  const chosen = [get(19), get(20)].map(e => e.binding);
  assert.deepEqual(chosen.map(p => [p.commandId, p.cmdtype, p.protocol, p.sourceHost]),
    [['94','A1','PA1','local'], ['95','A2','PA2','local']]);
  assert.deepEqual(readSamples(JSON.parse(JSON.stringify(chosen)), commands).map(r => r.value), [21.9, 22]);
  assert.ok(chosen.every(p => !('raw' in p) && !('row' in p) && !('key' in p)));
});

test('a used point is hidden in its layer, including search and all-parameter mode; undo restores it', () => {
  const list = free.map((e, i) => bindAt(e, i));
  assert.equal(validate(list, c), '');
  assert.equal(remaining(all, taken(list)).length, 0);
  assert.equal(remaining(all, taken(list, 1)).length, 72);
  assert.equal(remaining(all, taken(list), true, '机柜').length, 0);
  assert.equal(remaining(all, taken(list), true).length, 36);
  assert.equal(remaining(data.byDevice.get('54'), taken(list)).length, 6);
  const last = list.pop();
  assert.deepEqual(remaining(all, taken(list)).map(e => e.key), [pointKey(last)]);
  assert.equal(remaining(catalog(devices, commands, 'other').byDevice.get('53'), taken(list)).length, 72);
});

test('same name on different commands has distinct ids, ambiguous command records are not offered', () => {
  const second = command(98, 'A3', 1, 1);
  const menu = catalog(devices, [a1, second], 'local');
  const same = menu.byDevice.get('53').filter(e => e.binding.name === label(1));
  assert.equal(same.length, 2);
  assert.ok(same.every(e => e.duplicate));
  assert.notEqual(same[0].source, same[1].source);
  assert.notEqual(same[0].key, same[1].key);
  assert.equal(remaining(same, new Set([same[0].key]))[0].binding.commandId, '98');
  assert.equal(catalog(devices, [a1, a1, second], 'local').byDevice.get('53').length, 3);
  const seq = batchSequence(menu, same[1].binding, new Set(), 'name', 2, false);
  assert.equal(seq[0].commandId, '98');
});

test('descending batch can pass from A2 to A1 and leaves used locations empty without shifting', () => {
  const start = get(21).binding;
  const prior = [bindAt(get(19), 90)];
  const series = batchSequence(data, start, taken(prior), 'name', 4, true);
  assert.deepEqual(series.map(p => p?.cmdtype ?? null), ['A2','A2',null,'A1']);
  assert.deepEqual(series.map(p => p?.name ?? null), [label(21),label(20),null,label(18)]);
  const plan = batchPlan(c, 30, series, 'down', 1, prior);
  assert.equal(plan.error, '');
  assert.deepEqual(plan.next.map(p => indexOf(p, c)), [30,60,120]);
  const byDevice = batchSequence(data, get(1).binding, new Set(), 'dev', 2, false);
  assert.deepEqual(byDevice.map(p => p.devkey), ['53','54']);
});

test('advance skips bound positions, respects layers, walls, zone changes and all four edges', () => {
  const used = [bindAt(get(1), 31), bindAt(get(2), 61), bindAt(get(3), 91, 1)];
  assert.equal(nextVacant(c, 1, 'down', used), 91);
  assert.equal(nextVacant(c, 91, 'up', used), 1);
  assert.equal(nextVacant(c, 30, 'right', used), 32);
  assert.equal(nextVacant(c, 32, 'left', used), 30);
  for (const [i, direction] of [[30,'left'],[29,'right'],[0,'up'],[389,'down'],[0,'manual']])
    assert.equal(nextVacant(c, i, direction, []), null);
  for (const z of [0, 2])
    assert.equal(nextVacant({ ...c, areas: [rectangle(61, 61, c, z)] }, 1, 'down', used), null);
});

test('the original freshness of a binding snapshot and runtime freshness are independent', () => {
  const time = Date.now();
  const sample = { time: new Date(time - 30000).toISOString(), value: 22.5 };
  assert.equal(quality(sample, 120, time), '');
  assert.equal(quality(sample, 120, time + 180000), '已超时');
  assert.equal(quality({ ...sample, reason: '离线' }, 120, time), '离线');
});
