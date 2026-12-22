import { tr } from '../../i18n/dictionaries/thermal.js';
// Normalized coordinates keep the saved geometry independent of the probe grid.
export const box = [
  { u: 0, v: 0 },
  { u: 1, v: 0 },
  { u: 1, v: 1 },
  { u: 0, v: 1 },
];
export const surfaces = new Map();
export function edge(a, b, aspect, t) {
  const dx = b.u - a.u,
    dy = (b.v - a.v) / aspect,
    s = a.bend || 0;
  if (!s) return { u: a.u + t * dx, v: a.v + t * dy * aspect };
  // Circular segment. Signed sagitta is expressed in half-chord lengths.
  const angle = (2 * t - 1) * 2 * Math.atan(s),
    r = (1 + s * s) / (4 * s);
  const x = 0.5 + r * Math.sin(angle),
    y = s / 2 + r * (Math.cos(angle) - 1);
  return { u: a.u + dx * x - dy * y, v: a.v + (dy * x + dx * y) * aspect };
}
export function flatten(ring, aspect = 1, closed = true) {
  return ring.flatMap((a, i) => {
    if (!a.bend || (!closed && i === ring.length - 1)) return [a];
    return Array.from({ length: 64 }, (_, j) => edge(a, ring[(i + 1) % ring.length], aspect, j / 64));
  });
}
const edges = (ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
const side = (a, b, p) => (b.u - a.u) * (p.v - a.v) - (b.v - a.v) * (p.u - a.u);
function inside(p, ring) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if ((a.v > p.v) !== (b.v > p.v) && p.u < a.u + ((b.u - a.u) * (p.v - a.v)) / (b.v - a.v)) yes = !yes;
  }
  return yes;
}
const cache = new WeakMap();
export function boundary(c) {
  if (!c.freeform || !(c.outline && c.outline.rings && c.outline.rings.length)) return null;
  if (cache.has(c.outline)) return cache.get(c.outline);
  const rings = c.outline.rings.map((r) => flatten(r, c.outline.aspect));
  // Edges on the convex hull cannot block two interior points.
  const segments = rings.flatMap((ring, i) =>
    edges(ring).filter(([a, b]) => {
      if (i) return true;
      return ring.some((p) => side(a, b, p) < -1e-10) && ring.some((p) => side(a, b, p) > 1e-10);
    }),
  );
  const shape = {
    rings,
    contains: (p) => inside(p, rings[0]) && !rings.some((r, i) => i > 0 && inside(p, r)),
    clear: (p, q) => {
      for (let i = 0; i < segments.length; i++) {
        const [a, b] = segments[i];
        if (side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) <= 0) return false;
      }
      return true;
    },
  };
  cache.set(c.outline, shape);
  return shape;
}
export function checkOutline(outline) {
  const rings = outline.rings.map((r) => flatten(r, outline.aspect));
  const all = [];
  for (const [i, ring] of rings.entries()) {
    if (outline.rings[i].length < 3) return tr('at_least_three_corners_required');
    if (ring.some((p) => !(p.u >= -1e-8 && p.v >= -1e-8 && p.u <= 1.00000001 && p.v <= 1.00000001)))
      return tr('arc_extends_beyond_canvas');
    if (
      i &&
      (!inside(ring[0], rings[0]) || rings.slice(1, i).some((r) => inside(ring[0], r) || inside(r[0], ring)))
    )
      return tr('cutouts_must_be_inside_the');
    let area = 0;
    for (const [j, [a, b]] of edges(ring).entries()) {
      area += a.u * b.v - a.v * b.u;
      if (Math.hypot(a.u - b.u, a.v - b.v) < 1e-7) return tr('separate_coincident_corners_or_undo');
      for (const [p, q, k, l] of all) {
        if (k === i && (l === j - 1 || (!l && j === ring.length - 1))) continue;
        if (
          Math.max(a.u, b.u) < Math.min(p.u, q.u) ||
          Math.min(a.u, b.u) > Math.max(p.u, q.u) ||
          Math.max(a.v, b.v) < Math.min(p.v, q.v) ||
          Math.min(a.v, b.v) > Math.max(p.v, q.v)
        )
          continue;
        if (side(a, b, p) * side(a, b, q) <= 0 && side(p, q, a) * side(p, q, b) <= 0)
          return tr('edges_cannot_cross_or_touch');
      }
      all.push([a, b, i, j]);
    }
    if (Math.abs(area) < 1e-6) return tr('draw_an_outline_with_nonzero');
  }
  return '';
}
export function unbind(points, plane) {
  return plane === null ? [] : points.filter((p) => p.plane !== plane);
}
