import { tr, readingPattern, temperatureName, nonReadingName } from '../../i18n/dictionaries/thermal.js';
import { boundary } from './outline.js';
export const planes = [tr('ambient'), tr('rack_front'), tr('rack_rear'), tr('top'), tr('middle'), tr('bottom'), tr('supply_air'), tr('return_air')];
export const zones = [
  tr('excluded'),
  tr('zone_1'),
  tr('zone_2'),
  tr('zone_3'),
  tr('zone_4'),
  tr('zone_5'),
  tr('zone_6'),
  tr('zone_7'),
  tr('zone_8'),
];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const defaults = {
  version: 1,
  cols: 24,
  rows: 12,
  mode: 'cloud',
  aisleMode: 'auto',
  aisleBase: 19,
  aisleReach: 5,
  vivid: true,
  plane: 0,
  opacity: 65,
  emphasizeHeat: false,
  heatOpacity: 80,
  radius: 8,
  min: 18,
  max: 36,
  ttl: 120,
  labels: true,
  legend: true,
  areas: [],
};
// Normal source-over alpha. Changing the palette must never change transparency.
export function colorOpacity(c, value) {
  const alpha = c.opacity / 100;
  if (!c.emphasizeHeat || !alpha || value == null || c.heatOpacity <= c.opacity) return alpha;
  const f = clamp(((value - c.min) / (c.max - c.min) - 0.4) / 0.5, 0, 1);
  return alpha + (c.heatOpacity / 100 - alpha) * f * f * (3 - 2 * f);
}
export function config(a = {}) {
  const c = { ...defaults, ...a };
  for (const [k, min, max] of [
    ['cols', 1, 240],
    ['rows', 1, 160],
    ['opacity', 0, 100],
    ['heatOpacity', 0, 100],
    ['radius', 1, 100],
    ['aisleReach', 1, 100],
    ['ttl', 10, 86400],
    ['plane', 0, planes.length - 1],
  ]) {
    c[k] = Number.isFinite(+c[k]) ? clamp(Math.round(+c[k]), min, max) : defaults[k];
  }
  if (!Number.isFinite(+c.min) || !Number.isFinite(+c.max) || +c.min >= +c.max) {
    c.min = 18;
    c.max = 36;
  }
  c.areas = Array.isArray(c.areas) ? c.areas : [];
  c.min = Number(c.min);
  c.max = Number(c.max);
  if (!['auto', 'outer', 'off'].includes(c.aisleMode)) c.aisleMode = 'auto';
  c.aisleBase = clamp(Number.isFinite(+c.aisleBase) ? +c.aisleBase : defaults.aisleBase,
    c.min, Math.floor(c.min + (c.max - c.min) * 0.2));
  return c;
}
// Detect parallel banks in either orientation from bindings, independent of live quality.
export function useAisles(c, points) {
  if (c.aisleMode !== 'auto') return c.aisleMode === 'outer';
  const used = new Set(points.map((p) => indexOf(p, c)));
  function banks(lines, length, step, stride) {
    let matches = 0;
    for (let line = 0; line < lines; line++) {
      let runs = 0, count = 0;
      for (let j = 0; j < length; j++) {
        count = used.has(line * stride + j * step) ? count + 1 : 0;
        if (count === 2) runs++;
      }
      if (runs >= 3 && ++matches >= 2) return true;
    }
    return false;
  }
  return banks(c.rows, c.cols, 1, c.cols) || banks(c.cols, c.rows, c.cols, 1);
}
export const indexOf = (p, c) =>
  clamp(Math.floor(p.v * c.rows), 0, c.rows - 1) * c.cols +
  clamp(Math.floor(p.u * c.cols), 0, c.cols - 1);
export const center = (i, c) => ({
  u: ((i % c.cols) + 0.5) / c.cols,
  v: (Math.floor(i / c.cols) + 0.5) / c.rows,
});
export const position = (i, c) => Math.floor(i / c.cols) + 1 + ' ' + tr('row') + ((i % c.cols) + 1) + ' ' + tr('column');
export const pointKey = (p) =>
  JSON.stringify([p.sourceHost || '', String(p.devkey), String(p.commandId), String(p.cmdtype), p.name]);
export function zone(p, c) {
  if (boundary(c) && !boundary(c).contains(p)) return 0;
  return rectZone(p,c);
}
export function rectZone(p,c) {
  for (let i = c.areas.length - 1; i >= 0; i--) {
    const r = c.areas[i];
    if (p.u >= r.left && p.u < r.right && p.v >= r.top && p.v < r.bottom) return r.zone;
  }
  return 1;
}
export function rectangle(a, b, c, z) {
  const x = a % c.cols,
    y = Math.floor(a / c.cols),
    u = b % c.cols,
    v = Math.floor(b / c.cols);
  return {
    left: Math.min(x, u) / c.cols,
    top: Math.min(y, v) / c.rows,
    right: (Math.max(x, u) + 1) / c.cols,
    bottom: (Math.max(y, v) + 1) / c.rows,
    zone: z,
  };
}
export function validate(list, c) {
  const cells = new Set(),
    probes = new Set();
  for (const p of list) {
    const cell = p.plane + '-' + indexOf(p, c),
      probe = p.plane + pointKey(p);
    if (cells.has(cell)) return tr('move_overlapping_probes_first');
    if (probes.has(probe)) return tr('this_probe_is_already_on');
    if (boundary(c) && (!boundary(c).contains(p) || !boundary(c).contains(center(indexOf(p,c),c)))) return tr('move_probes_inside_the_outline');
    if (!zone(p, c)) return tr('move_or_unbind_probes_in');
    if ((list[0].sourceHost || '') !== (p.sourceHost || '')) return tr('use_one_data_source_per');
    cells.add(cell);
    probes.add(probe);
  }
  return '';
}
export function rawData(row) {
  const raw = row.LastReceiveData != null ? row.LastReceiveData : row.Data;
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return {};
  for (const str of [raw, raw.replace(/'/g, '"')]) {
    try {
      const v = JSON.parse(str);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch {}
  }
  return {};
}
export function celsius(raw, unit = 'auto') {
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  const s = String(raw).trim().replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/\s+/g, '');
  const m = s.match(readingPattern);
  if (!m || (!m[2] && unit === 'auto')) return null;
  const x = Number(m[1]),
    limit = Number(m[4]);
  if (
    m[3] &&
    { '>=': x >= limit, '<=': x <= limit, '>': x > limit, '<': x < limit, '=': x === limit }[m[3]]
  )
    return null;
  const y = /F|℉/i.test(m[2] || unit) ? ((x - 32) * 5) / 9 : x;
  return Number.isFinite(y) ? y : null;
}
export const candidate = (name) =>
  temperatureName.test(name) &&
  !nonReadingName.test(name);
const cmdKey = (id, cmd, type) => JSON.stringify([String(id), String(cmd), String(type)]);
export function readSamples(points, commands) {
  const map = new Map();
  for (const row of commands || []) {
    const key = cmdKey(row.DevID, row.id, row.CommandType);
    map.set(key, map.has(key) ? null : { row, raw: rawData(row) });
  }
  return points.map((p) => {
    const hit = map.get(cmdKey(p.devkey, p.commandId, p.cmdtype));
    if (
      !hit ||
      !Object.prototype.hasOwnProperty.call(hit.raw, p.name) ||
      (p.protocol && p.protocol !== String(hit.row.ProtocolCode || ''))
    )
      return { reason: tr('binding_mismatch') };
    const { row, raw } = hit;
    const time = String(row.LastReceiveTime || row.LastCommandTime || '');
    const value = celsius(raw[p.name], p.unit);
    const reason =
      String(row.Online) === '0' || String(row.IsOnline) === '0'
        ? tr('offline')
        : value === null
          ? tr('invalid_value_or_unknown_unit')
          : '';
    return {
      value,
      time,
      timeLabel: row.LastReceiveTime ? tr('received') : tr('command_time'),
      raw: String(raw[p.name] != null ? raw[p.name] : '').slice(0, 90),
      reason,
    };
  });
}
export function quality(s, ttl, now = Date.now()) {
  if (!s) return tr('awaiting_data');
  if (s.reason) return s.reason;
  if (!Number.isFinite(s.value)) return tr('invalid_value');
  const t = Date.parse(String(s.time || '').replace(' ', 'T'));
  if (!Number.isFinite(t)) return tr('unknown_time');
  if (t > now + 60000) return tr('clock_error');
  return now - t > ttl * 1000 ? tr('timed_out') : '';
}
// The last numeric run before the temperature suffix identifies the cabinet.
export function family(s) {
  const m = s.match(/^(.*?)(\d+)([^\d]*)$/);
  return m ? { prefix: m[1], number: Number(m[2]), suffix: m[3] } : null;
}
export function sequence(entries, first, field, count, increment = 1) {
  const f = family(first[field]);
  if (!f) return [];
  const map = new Map();
  for (const e of entries) {
    const x = family(e[field]);
    if (x && x.prefix === f.prefix && x.suffix === f.suffix)
      map.set(x.number, map.has(x.number) ? null : e);
  }
  return Array.from({ length: count }, (_, i) => map.get(f.number + i * increment) || null);
}
export function batchPlan(c, start, items, direction, step, existing) {
  const dx = direction === 'left' ? -1 : direction === 'right' ? 1 : 0,
    dy = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
  const taken = new Set(existing.filter((p) => p.plane === c.plane).map((p) => indexOf(p, c)));
  const next = [];
  for (let j = 0; j < items.length; j++) {
    const x = (start % c.cols) + dx * step * j,
      y = Math.floor(start / c.cols) + dy * step * j;
    if (x < 0 || x >= c.cols || y < 0 || y >= c.rows)
      return { error: tr('outside_grid_adjust_count_direction') };
    const i = y * c.cols + x;
    if (!items[j]) continue;
    if (boundary(c) && !boundary(c).clear(center(start,c),center(i,c))) return {error:tr('path_crosses_a_wall_or')};
    if (taken.has(i)) return { error: position(i, c) + ' ' + tr('already_bound') };
    next.push({ ...items[j], ...center(i, c), plane: c.plane });
  }
  return { next, error: !next.length ? tr('no_available_probes') : validate([...existing, ...next], c) };
}
