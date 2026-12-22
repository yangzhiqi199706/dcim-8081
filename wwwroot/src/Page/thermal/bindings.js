import { boundary } from './outline.js';
import { tr } from '../../i18n/dictionaries/thermal.js';
import { candidate, center, indexOf, pointKey, rawData, sequence, zone } from './model.js';

const order = new Intl.Collator('zh-CN', { numeric: true });
const commandKey = (row) => JSON.stringify([String(row.DevID), String(row.id), String(row.CommandType)]);

// Parse each command just once per refresh. Only the original binding schema is persisted.
export function catalog(devices, commands, host) {
  const byDevice = new Map(devices.map((dev) => [String(dev.id), []]));
  const byKey = new Map(), unique = new Map();
  for (const r of commands) {
    if (r.id == null || String(r.CommandType) === '2') continue;
    const key = commandKey(r);
    unique.set(key, unique.has(key) ? null : r);
  }
  const devicesById = new Map(devices.map((d) => [String(d.id), d]));
  for (const row of unique.values()) {
    if (!row) continue; // Runtime treats duplicate command identities as ambiguous too.
    const dev = devicesById.get(String(row.DevID));
    if (!dev) continue;
    const fields = rawData(row);
    for (const name of Object.keys(fields)) {
      const binding = {
        devkey: String(dev.id),
        dev: dev.DeviceName,
        type: String(dev.LinkMode != null ? dev.LinkMode : '1'),
        src: '1',
        sourceHost: host || '',
        commandId: String(row.id),
        cmdtype: String(row.CommandType),
        protocol: String(row.ProtocolCode || ''),
        name,
        unit: 'auto',
      };
      const key = pointKey(binding);
      const source = binding.cmdtype + ' · ' + (row.CommandDesc || tr('reading')) + ' #' + binding.commandId;
      const option = {
        key, row, binding, source,
        temperature: candidate(name),
        raw: String(fields[name] != null ? fields[name] : '').slice(0, 90),
        search: (name + ' ' + source).toLowerCase(),
      };
      byDevice.get(binding.devkey).push(option);
      byKey.set(key, option);
    }
  }
  for (const entries of byDevice.values()) {
    const names = new Set(), duplicate = new Set();
    for (const { binding: { name } } of entries) {
      if (names.has(name)) duplicate.add(name);
      names.add(name);
    }
    for (const entry of entries) entry.duplicate = duplicate.has(entry.binding.name);
    entries.sort((a, b) => order.compare(a.binding.name, b.binding.name) || order.compare(a.source, b.source));
  }
  return { byDevice, byKey };
}

export function remaining(entries, used, all = false, query = '') {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return entries.filter(e => (all || e.temperature) && !used.has(e.key) &&
    words.every(word => e.search.includes(word)));
}

// Keep a physical slot for missing/used numbers. The operator can see each gap in the preview.
export function batchSequence(data, choice, used, field, count, descending) {
  const entries = field === 'name' ? data.byDevice.get(choice.devkey) : data.byKey.values();
  const items = [];
  for (const entry of entries) {
    const b = entry.binding;
    if (field === 'dev' && (b.cmdtype !== choice.cmdtype || b.name !== choice.name)) continue;
    items.push({ ...b, unit: choice.unit });
  }
  const seq = sequence(items, choice, field, count, descending ? -1 : 1);
  if (seq.length) seq[0] = choice; // Explicit selection disambiguates the first command.
  return seq.map(p => p && !used.has(pointKey(p)) ? p : null);
}

// Never wrap into a different row, jump a wall, or select an occupied cell.
export function nextVacant(c, start, direction, bindings) {
  const delta = { up: -c.cols, down: c.cols, left: -1, right: 1 }[direction];
  const z = zone(center(start, c), c);
  if (!delta || !z) return null;
  const used = new Set(bindings.filter(p => p.plane === c.plane).map(p => indexOf(p, c)));
  for (let i = start + delta; i >= 0 && i < c.cols * c.rows; i += delta) {
    if ((direction === 'left' || direction === 'right') &&
        Math.floor(i / c.cols) !== Math.floor(start / c.cols)) break;
    if (zone(center(i, c), c) !== z || (boundary(c) && !boundary(c).clear(center(start,c),center(i,c)))) break;
    if (!used.has(i)) return i;
  }
  return null;
}
