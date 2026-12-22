import { boundary } from './outline.js';
import { clamp, rectZone as zone, center, indexOf, useAisles } from './model.js';

const colors = [
  [34, 95, 240],
  [0, 190, 232],
  [33, 199, 143],
  [247, 216, 74],
  [250, 136, 45],
  [230, 56, 65],
];
const vividColors = [
  [18, 92, 255],
  [0, 221, 255],
  [0, 255, 157],
  [255, 234, 38],
  [255, 123, 12],
  [255, 41, 65],
];
// Round off the joins between colour ramps. Cache the ramp so the legend,
// measured cells, labels and field all use the same colours without per-pixel allocations.
const steps = 1280;
function ramp(palette) {
  return Array.from({ length: steps + 1 }, (_, step) => {
    const v = (step * 5) / steps, i = Math.min(Math.floor(v), 4), t = v - i;
    return palette[i].map((start, j) => {
      const end = palette[i + 1][j];
      const slope = end - start;
      let channel = start + slope * t;
      if (i && t < 0.25)
        channel += (slope - start + palette[i - 1][j]) * (0.25 - t) ** 2;
      if (i < 4 && t > 0.75)
        channel += (palette[i + 2][j] - end - slope) * (t - 0.75) ** 2;
      return Math.round(channel);
    });
  });
}
const normalRamp = ramp(colors), vividRamp = ramp(vividColors);
export function rgb(t, c) {
  const k = clamp(Math.round(((t - c.min) * steps) / (c.max - c.min)), 0, steps);
  return (c.vivid ? vividRamp : normalRamp)[k];
}
const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y);
function hull(points) {
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-7) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return half(sorted).concat(half(sorted.reverse()));
}
// A segment cannot pass through a wall or a zone with a different id.
function visible(p, q, mask, c, z) {
  const steps = Math.ceil(Math.max(Math.abs(p.u - q.u) * c.cols, Math.abs(p.v - q.v) * c.rows) * 2);
  for (let j = 1; j < steps; j++) {
    const i =
      Math.floor((p.u + ((q.u - p.u) * j) / steps) * c.cols) +
      Math.floor((p.v + ((q.v - p.v) * j) / steps) * c.rows) * c.cols;
    if (mask[i] !== z) return false;
  }
  return true;
}
// An odd number of samples per cell keeps each probe on a texture pixel.
const resolution = (cells, pixels) => cells * (2 * Math.floor(pixels / (2 * cells)) + 1);
const smooth = (t) => t * t * (3 - 2 * t);

// Preserve the spaces between cabinets. Only cells outside both the row and
// column spans of the bindings are perimeter aisles. Walls split each span.
export function perimeter(c, mask, cells) {
  const outer = new Uint8Array(mask.length).fill(1);
  function scan(lines, length, step, stride) {
    for (let line = 0; line < lines; line++) {
      let last = -1;
      for (let j = 0; j < length; j++) {
        const i = line * stride + j * step;
        if (j && mask[i] !== mask[i - step]) last = -1;
        if (!mask[i] || !cells.has(i)) continue;
        for (let k = last < 0 ? i : last; k <= i; k += step) outer[k] = 0;
        last = i;
      }
    }
  }
  scan(c.rows, c.cols, 1, c.cols);
  scan(c.cols, c.rows, c.cols, 1);
  return outer;
}

// Keep disconnected pieces of the same numbered zone independent, including
// the ambient background at distances beyond the last sensor's radius.
function components(mask, cols) {
  const result = new Int32Array(mask.length);
  let id = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || result[i]) continue;
    result[i] = ++id;
    const queue = [i];
    for (let j = 0; j < queue.length; j++) {
      const k = queue[j];
      for (const n of [k - cols, k + cols, k % cols ? k - 1 : -1, (k + 1) % cols ? k + 1 : -1]) {
        if (mask[n] !== mask[i] || result[n]) continue;
        result[n] = id;
        queue.push(n);
      }
    }
  }
  return result;
}

// The support of a sensor is a disc in screen space. Compute its radius once
// per probe, rather than cutting an entire temperature field along cell edges.
// Stop before the next probe centre or the nearest simulated walkway.
function support(q, c, scale, cells, outer, mask) {
  const ch = scale / c.rows;
  let radius = Math.min(1.35, c.radius);
  const firstY = Math.max(0, Math.floor((q.y - radius) / ch));
  const lastY = Math.min(c.rows - 1, Math.floor((q.y + radius) / ch));
  const firstX = Math.max(0, Math.floor(q.x - radius));
  const lastX = Math.min(c.cols - 1, Math.floor(q.x + radius));
  const z = mask[indexOf(q, c)];
  for (let y = firstY; y <= lastY; y++) {
    for (let x = firstX; x <= lastX; x++) {
      const k = y * c.cols + x;
      if (mask[k] !== z) continue;
      if (outer[k]) {
        const dx = q.x - clamp(q.x, x, x + 1);
        const dy = q.y - clamp(q.y, y * ch, (y + 1) * ch);
        radius = Math.min(radius, Math.hypot(dx, dy));
      } else {
        const other = cells.get(k);
        if (other && other !== q)
          radius = Math.min(radius, Math.hypot(q.x - other.x, q.y - other.y));
      }
    }
  }
  return Math.max(radius, 1e-6);
}

// Estimate the broad temperature field separately from the compact peaks.
// A shared corner has zero weight wherever it adjoins an aisle. Interpolating
// the four corner weights keeps the transition continuous across cell seams.
function interior(c, mask, outer) {
  const stride = c.cols + 1;
  const corners = new Uint8Array(stride * (c.rows + 1)).fill(1);
  outer.forEach((outside, i) => {
    if (!outside || !mask[i]) return;
    const k = i + Math.floor(i / c.cols);
    corners[k] = corners[k + 1] = corners[k + stride] = corners[k + stride + 1] = 0;
  });
  return (i, u, v) => {
    const row = Math.floor(i / c.cols), k = i + row;
    const x = smooth(u * c.cols - i % c.cols), y = smooth(v * c.rows - row);
    const top = (1 - x) * corners[k] + x * corners[k + 1];
    const bottom = (1 - x) * corners[k + stride] + x * corners[k + stride + 1];
    return (1 - y) * top + y * bottom;
  };
}
export function makeField(c, pts, aspect) {
  return createFieldJob(c, pts, aspect).finish();
}

export function createFieldJob(c, pts, aspect) {
  const wall = boundary(c);
  const simulate = useAisles(c, pts);
  const pixels = simulate ? 540 : 384;
  const width = resolution(c.cols, clamp(pixels * Math.min(1, aspect), 64, pixels));
  const height = resolution(c.rows, clamp(pixels / Math.max(1, aspect), 48, pixels));
  const zones = Array.from({ length: c.cols * c.rows }, (_, i) => zone(center(i, c), c));
  const mask = c.areas.length ? components(zones, c.cols) : zones;
  const cells = new Map(pts.map((p, i) => [indexOf(p, c), i]));
  const outer = perimeter(c, mask, cells);
  const inside = simulate ? interior(c, mask, outer) : null;
  const aisle = simulate ? {
    outer, base: c.aisleBase, limit: c.min + (c.max - c.min) * 0.3,
    fade: new Float32Array(width * height),
    room: new Float32Array(width * height),
    core: new Float32Array(width * height * 8),
    active: false,
  } : null;
  const groups = new Map(),
    polys = new Map(),
    grid = new Map();
  const scale = c.cols / aspect,
    r = c.radius;
  const bucket = (x, y, z) => z * 100000000 + Math.floor(x / r) * 10000 + Math.floor(y / r);
  pts.forEach((p, i) => {
    if (p.reason) return;
    const z = mask[indexOf(p, c)],
      node = { x: p.u * c.cols, y: p.v * scale, i, u: p.u, v: p.v };
    if (!z) return;
    if (!groups.has(z)) groups.set(z, []);
    groups.get(z).push(node);
    const k = bucket(node.x, node.y, z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(node);
  });
  for (const [z, group] of groups) {
    polys.set(z, hull(group));
    const valid = new Map(group.map((q) => [indexOf(q, c), q]));
    for (const q of group) q.radius = support(q, c, scale, valid, outer, mask);
  }
  // Only bridge a single empty cell. A failed binding is never treated as empty.
  // Virtual samples are local to rendering and cannot seed further bridges.
  const nodes = mask.map((z, i) => {
    const j = cells.get(i);
    if (!z) return null;
    if (j !== undefined) return pts[j].reason || zone(pts[j], c) !== zones[i] ? null : [j];
    if (simulate) return null;
    if (i % c.cols === 0 || i % c.cols === c.cols - 1 || ((polys.get(z) || []).length || 0) < 3) return null;
    const pair = [cells.get(i - 1), cells.get(i + 1)];
    const mid = center(i, c);
    return pair.every((k) => {
      const q = pts[k];
      return q && !q.reason && (!wall || (wall.contains(mid) && wall.clear(mid,q))) && mask[indexOf(q, c)] === z &&
        Math.hypot((mid.u - q.u) * c.cols, (mid.v - q.v) * scale) <= r &&
        (!c.areas.length || visible(mid, q, mask, c, z));
    }) ? pair : null;
  });
  const ids = new Int32Array(width * height * 8).fill(-1),
    weights = new Float32Array(ids.length);
  // A missing single column keeps its exact two-probe average along the
  // centre line. Taper toward the radial field on either side and between rows.
  function bridge(i, u, v, offset) {
    const dx = u * c.cols - (i % c.cols) - 0.5;
    const dy = v * c.rows - Math.floor(i / c.cols) - 0.5;
    const other = i + Math.sign(dy) * c.cols;
    const between = mask[other] === mask[i] && nodes[other];
    const amount = smooth(1 - 2 * Math.abs(dx)) * (between ? smooth(1 - 2 * Math.abs(dy)) : 1);
    for (let j = offset; j < offset + 6; j++) weights[j] *= 1 - amount;
    let cursor = offset;
    while (cursor < offset + 6 && ids[cursor] >= 0) cursor++;
    for (const k of nodes[i]) {
      ids[cursor] = k;
      weights[cursor++] = amount / 2;
    }
  }
  // Reuse nine slots instead of allocating and splicing neighbours for every pixel.
  const pool = Array.from({ length: 9 }, () => ({ q: null, d: 0, core: 0 }));
  const near = [];
  function drawRow(y) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width,
        v = (y + 0.5) / height,
        i = indexOf({ u, v }, c),
        z = mask[i],
        offset = (y * width + x) * 8;
      if (!z || (wall && !wall.contains({u,v}))) continue;
      const h = polys.get(z);
      let dense = nodes[i];
      if (wall && (dense && dense.length)===2 && dense.some(k=>!wall.clear({u,v},pts[k]))) dense=null;
      if (!h || h.length < 3) {
        if (dense && (!wall || wall.clear({u,v},pts[dense[0]]))) {
          ids[offset] = nodes[i][0];
          weights[offset] = 1;
          if (aisle) aisle.core[offset] = 1;
        }
        continue;
      }
      if (cells.has(i) && !nodes[i]) continue;
      const p = { x: u * c.cols, y: v * scale, u, v };
      if (!simulate && !dense && h.some((a, j) => cross(a, h[(j + 1) % h.length], p) < -1e-7)) continue;
      near.length = 0;
      const gap = (dense && dense.length) === 2;
      const count = gap ? 7 : 9;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const chunk = grid.get(bucket(p.x + dx * r, p.y + dy * r, z));
          if (!chunk) continue;
          for (const q of chunk) {
            const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
            if (d >= r * r || (near.length === count && d >= near[count - 1].d)) continue;
            if (wall && !wall.clear(p,q)) continue;
            if (c.areas.length && !visible(p, q, mask, c, z)) continue;
            let j = near.length === count ? count - 1 : near.length;
            const a = near.length === count ? near[j] : pool[j];
            while (j && near[j - 1].d > d) {
              near[j] = near[j - 1];
              j--;
            }
            a.q = q;
            a.d = d;
            near[j] = a;
          }
        }
      if (simulate && outer[i]) aisle.active = true;
      if (!near.length) {
        if (simulate && outer[i]) ids[offset] = -2; // Ambient only.
        else if (dense && !wall) {
          ids[offset] = dense[0];
          weights[offset] = 1;
          if (aisle) aisle.core[offset] = 1;
          if (gap) bridge(i, u, v, offset);
        }
        continue;
      }
      if (!simulate && !dense && (near.length < 3 ||
        !near.some((e) => Math.abs(cross(near[0].q, near[1].q, e.q)) > 1e-7))) continue;
      if (near[0].d < 1e-12) {
        ids[offset] = near[0].q.i;
        weights[offset] = 1;
        if (aisle) aisle.core[offset] = 1;
        continue;
      }
      // Reserve the last neighbour only for a smooth cutoff as neighbours change.
      const cutoff = near.length === count ? Math.max(near.pop().d, 1.01 * near[0].d) : r * r;
      let sum = 0, fade = 0, total = 0;
      for (let j = 0; j < near.length; j++) {
        const { q, d } = near[j];
        ids[offset + j] = q.i;
        const edge = clamp((1 - d / cutoff) * 2, 0, 1);
        const w = smooth(edge) * (simulate
          ? Math.exp((near[0].d - d) * 0.48)
          : 1 / (1 + d));
        weights[offset + j] = w;
        sum += w;
        const dist = Math.sqrt(d);
        const core = dist < q.radius ? smooth(1 - dist / q.radius) : 0;
        if (simulate) {
          fade += w * smooth(Math.max(0, 1 - dist / Math.min(c.aisleReach, r)));
          if (!outer[i]) aisle.core[offset + j] = core;
        } else {
          near[j].core = core;
          total += core;
        }
      }
      if (simulate) {
        aisle.fade[offset / 8] = fade / sum;
        const density = sum * Math.exp(-near[0].d * 0.48);
        aisle.room[offset / 8] = inside(i, u, v) * density / (density + 0.8);
      }
      for (let j = 0; j < near.length; j++) {
        const broad = weights[offset + j] / sum;
        weights[offset + j] = simulate ? broad :
          (near[j].core + broad * Math.max(0, 1 - total)) / Math.max(1, total);
      }
      if (gap) bridge(i, u, v, offset);
    }
  }
  let row = 0;
  const field = { width, height, ids, weights, aisle };
  return {
    step() {
      if (row < height) drawRow(row++);
      return row === height;
    },
    finish() {
      while (row < height) drawRow(row++);
      return field;
    },
  };
}
export function sample(field, pts, index) {
  const start = index * 8;
  if (!field || field.ids[start] === -1) return null;
  const a = field.aisle;
  if (field.ids[start] === -2) return a.base;
  let value = 0, source = 0, strength = 0;
  for (let j = start; j < start + 8 && field.ids[j] >= 0; j++) {
    const t = pts[field.ids[j]].value;
    value += t * field.weights[j];
    if (a && a.core[j]) {
      source += t * a.core[j];
      strength += a.core[j];
    }
  }
  if (!a) return value;
  if (strength >= 1) return source / strength;
  const span = a.limit - a.base;
  const cool = a.base + span * Math.tanh((value - a.base) / span) * a.fade[index];
  const shoulder = a.base + 2 * span * Math.tanh((value - a.base) / (2 * span));
  const background = cool + (shoulder - cool) * a.room[index] * a.fade[index];
  return source + background * (1 - strength);
}
