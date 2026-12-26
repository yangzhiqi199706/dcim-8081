import { tr } from '../../i18n/dictionaries/thermal.js';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { box, edge, flatten, checkOutline, boundary } from './outline.js';
import { center, indexOf, position, planes } from './model.js';

export default function OutlineEditor({ surface, failure, c, points, save, close }) {
  const { node, w, h, bar } = surface;
  const H = h - bar,
    aspect = (c.outline && c.outline.aspect) || w / H;
  const [state, set] = useState(() => ({ rings: (c.outline && c.outline.rings) || [[]], drawing: c.outline ? -1 : 0 }));
  const { rings, drawing } = state;
  const history = useRef([]),
    drag = useRef(),
    group = useRef();
  const [error, warn] = useState(''),
    [snap, toggle] = useState(true);
  const [cursor, aim] = useState(null);
  const [matrix, place] = useState(null);
  useEffect(() => {
    // Hide the old grid and contour so the new outline can follow the floor plan.
    const alpha = node.opacity();
    node.opacity(0);
    if (typeof surface.setHidden === 'function') surface.setHidden(true);
    function update() {
      const stage = node.getStage();
      if (!stage) return close();
      const rect = stage.content.getBoundingClientRect();
      const [a, b, d, e, x, y] = node.getAbsoluteTransform().getMatrix();
      const sx = rect.width / stage.width(),
        sy = rect.height / stage.height();
      place([a * sx, b * sy, d * sx, e * sy, rect.left + (x + d * bar) * sx, rect.top + (y + e * bar) * sy]);
    }
    update();
    window.addEventListener('resize', update);
    return () => {
      node.opacity(alpha);
      if (typeof surface.setHidden === 'function') surface.setHidden(false);
      window.removeEventListener('resize', update);
    };
  }, [node]);
  const zoom = matrix
    ? Math.max(0.05, Math.min(Math.hypot(matrix[0], matrix[1]), Math.hypot(matrix[2], matrix[3])))
    : 1;
  const R = 6 / zoom;
  useEffect(() => {
    const key = (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') close();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  function preset(name) {
    const width = Math.min(0.84, 1.12 / aspect);
    const y = 0.06 + (width * aspect) / 2;
    const room =
      name === 'arc'
        ? [
            { u: 0.5 - width / 2, v: y, bend: -1 },
            { u: 0.5 + width / 2, v: y },
            { u: 0.5 + width / 2, v: 0.94 },
            { u: 0.5 - width / 2, v: 0.94 },
          ]
        : [
            [0.1, 0.07],
            [0.54, 0.07],
            [0.92, 0.24],
            [0.92, 0.91],
            [0.55, 0.91],
            [0.55, 0.57],
            [0.1, 0.57],
          ].map(([u, v]) => ({ u, v }));
    commit([room]);
  }
  function commit(rings, drawing = -1) {
    history.current.push(state);
    warn('');
    aim(null);
    set({ rings, drawing });
  }
  function undo() {
    if (history.current.length) set(history.current.pop());
    warn('');
    aim(null);
  }
  function finish() {
    if (drawing >= 0 && rings[drawing].length < 3) return warn(tr('mark_at_least_three_corners'));
    const outline = { rings, aspect };
    const msg = checkOutline(outline);
    if (msg) return warn(msg);
    const wall = boundary({ freeform: true, outline });
    const outside = points.filter((p) => !wall.contains(p) || !wall.contains(center(indexOf(p, c), c)));
    if (outside.length)
      return warn(
        tr('found') + ' ' +
          outside.length +
          ' ' + tr('probes_outside_including') +
          planes[outside[0].plane] +
          ' ' +
          position(indexOf(outside[0], c), c) +
          tr('adjust_the_boundary'),
      );
    if (save(outline)) close();
  }
  function point(e) {
    const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(group.current.getScreenCTM().inverse());
    const p = { u: Math.min(1, Math.max(0, pos.x / w)), v: Math.min(1, Math.max(0, pos.y / H)) };
    if (drawing >= 0 && snap && !e.shiftKey) {
      const r = rings[drawing];
      for (const a of [r[0], r[r.length - 1]])
        if (a) {
          if (Math.abs(p.u - a.u) * w < R) p.u = a.u;
          if (Math.abs(p.v - a.v) * H < R) p.v = a.v;
        }
    }
    return p;
  }
  function down(e) {
    if (e.button !== 0) return;
    const p = point(e);
    if (drawing >= 0) {
      const ring = rings[drawing];
      const near = (a) => a && Math.hypot((p.u - a.u) * w, (p.v - a.v) * H) < R * 1.6;
      if (ring.length >= 3 && near(ring[0])) return commit(rings);
      if (near(ring[ring.length - 1])) return;
      commit(
        rings.map((r, i) => (i === drawing ? [...r, p] : r)),
        drawing,
      );
    } else if (e.target.dataset.handle) {
      const [i, j, arc] = e.target.dataset.handle.split(',').map(Number);
      drag.current = { i, j, arc, state };
      e.currentTarget.setPointerCapture(e.pointerId);
      warn('');
    }
  }
  function move(e) {
    if (!drag.current && drawing < 0) return;
    const p = point(e);
    if (!drag.current) return aim(p);
    const { i, j, arc, state: base } = drag.current;
    const ring = base.rings[i],
      a = ring[j],
      b = ring[(j + 1) % ring.length];
    let next = { ...a, ...p };
    if (arc) {
      const dx = b.u - a.u,
        dy = (b.v - a.v) / aspect;
      const s = (2 * ((dx * (p.v - a.v)) / aspect - dy * (p.u - a.u))) / (dx * dx + dy * dy || 1);
      next = { ...a, bend: Math.abs(s) < 0.035 ? 0 : Math.min(1, Math.max(-1, s)) };
    }
    set({
      drawing: -1,
      rings: base.rings.map((r, k) => (k === i ? r.map((v, l) => (l === j ? next : v)) : r)),
    });
  }
  function up() {
    if (drag.current) history.current.push(drag.current.state);
    drag.current = null;
  }
  const xy = (p) => p.u * w + ',' + p.v * H;
  const path = rings
    .map((r, i) =>
      r.length
        ? 'M' +
          flatten(r, aspect, i !== drawing)
            .map(xy)
            .join(' L') +
          (i === drawing ? (cursor ? ' L' + xy(cursor) : '') : ' Z')
        : '',
    )
    .join(' ');
  return createPortal(
    <div className="tm-trace" role="dialog" aria-label={tr('edit_room_outline')} onKeyDown={(e) => e.stopPropagation()}>
      <svg
        width="100%"
        height="100%"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={() => drawing >= 0 && rings[drawing].length >= 3 && commit(rings)}
      >
        {matrix && (
          <g ref={group} transform={'matrix(' + matrix.join(' ') + ')'}>
            <rect
              width={w}
              height={H}
              fill="#07192925"
              stroke="#fff"
              strokeDasharray="5 5"
              strokeWidth={1 / zoom}
            />
            <path
              d={path}
              fill={drawing < 0 ? '#15d9c92a' : 'none'}
              fillRule="evenodd"
              stroke="#13edcf"
              strokeWidth={2 / zoom}
            />
            {points.map((p, i) => (
              <circle
                key={'p' + i}
                cx={p.u * w}
                cy={p.v * H}
                r={R * 0.63}
                fill={p.plane === c.plane ? '#59bcff' : '#bec5db'}
                stroke="#102745"
                strokeWidth={1 / zoom}
              />
            ))}
            {rings.map((ring, i) =>
              ring.map((a, j) => {
                const m = edge(a, ring[(j + 1) % ring.length], aspect, 0.5);
                return (
                  <g key={i + ':' + j} stroke="#073c4d" strokeWidth={1.5 / zoom}>
                    {drawing < 0 && (
                      <circle
                        data-handle={[i, j, 1].join(',')}
                        cx={m.u * w}
                        cy={m.v * H}
                        r={R}
                        fill="#ffbb51"
                      />
                    )}
                    <circle
                      data-handle={[i, j, 0].join(',')}
                      cx={a.u * w}
                      cy={a.v * H}
                      r={R}
                      fill={j === 0 ? '#39ffd7' : 'white'}
                    />
                  </g>
                );
              }),
            )}
          </g>
        )}
      </svg>
      <div className="tm-tools">
        <div>
          {drawing >= 0 ? (
            <>
              <b>{drawing ? tr('draw_cutout') : tr('trace_walls')}</b>
              <label>
                <input type="checkbox" checked={snap} onChange={() => toggle(!snap)} /> {tr('snap_to_right_angles')}
              </label>
              <button disabled={rings[drawing].length < 3} onClick={() => commit(rings)}>
                {tr('close_outline')}
              </button>
            </>
          ) : (
            <>
              <button onClick={() => commit([[]], 0)}>{tr('redraw')}</button>
              <button onClick={() => commit([...rings, []], rings.length)}>{tr('cutout')}</button>
              {rings.length > 1 && <button onClick={() => commit(rings.slice(0, -1))}>{tr('remove_last_cutout')}</button>}
            </>
          )}
          <button onClick={() => commit([box])}>{tr('rectangle')}</button>
          <button onClick={() => preset('corner')}>{tr('slanted_l')}</button>
          <button onClick={() => preset('arc')}>{tr('dome')}</button>
          <button onClick={undo} disabled={!history.current.length}>
            {tr('undo')}
          </button>
          <button onClick={close}>{tr('cancel')}</button>
          <button className="tm-save" onClick={finish}>
            {tr('apply_outline')}
          </button>
        </div>
        <span style={{ color: error ? '#ffbd81' : '#c9dae9' }}>
          {error ||
            failure ||
            (drawing >= 0
              ? tr('click_corners_along_the_walls')
              : tr('drag_white_handles_to_move'))}
        </span>
      </div>
    </div>,
    document.body,
  );
}
