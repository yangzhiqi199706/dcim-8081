import { tr } from '../../i18n/dictionaries/thermal.js';
import { boundary, surfaces } from './outline.js';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { Image, Label, Tag, Text } from 'react-konva';
import { planes, rectZone, zone, clamp, config, position, quality, indexOf, center, colorOpacity, useAisles } from './model.js';
import { createFieldJob, makeField, sample, rgb, perimeter } from './field.js';
import { pickCell, selectedCell } from './selection.js';

function paint({ w, h, bar, c, points, field, editing, selected, mode, layer }) {
  const canvas = document.createElement('canvas');
  const factor = Math.min(2, 2048 / Math.max(w, h));
  canvas.width = Math.ceil(w * factor);
  canvas.height = Math.ceil(h * factor);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / w, canvas.height / h);
  const cw = w / c.cols,
    ch = (h - bar) / c.rows;
  const label = (text, x, y, size = 12, align = 'center', color = '#fff') => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.font = '500 ' + size + 'px "Microsoft YaHei",sans-serif';
    ctx.fillText(text, x, y);
  };
  const color = (t) => 'rgb(' + rgb(t, c).join(',') + ')';
  const valid = points.filter((p) => !p.reason);
  const showAisle = editing ? mode === 'cloud' && useAisles(c, points) : field && field.aisle && field.aisle.active;
  if (bar) {
    ctx.fillStyle = 'rgba(9,28,50,.93)';
    ctx.fillRect(0, 0, w, bar);
    label(planes[layer] + ' ▾', 9, bar / 2, 12, 'left');
    label(mode === 'cloud' ? tr('map') : tr('measured'), 96, bar / 2, 12, 'left', '#77e0ff');
    if (w >= 275)
      label(
        editing ? tr('placement') + ' ' + points.length : tr('valid') + ' ' + valid.length + '/' + points.length,
        158,
        bar / 2,
        12,
        'left',
      );
    if (showAisle && w >= 340)
      label(tr('aisle_simulation'), 265, bar / 2, 12, 'left', '#79dcff');
    if (w >= (showAisle ? 470 : 420)) {
      const a = Math.max(w - 230, showAisle ? 349 : 276),
        len = w - a - 64;
      const grad = ctx.createLinearGradient(a, 0, a + len, 0);
      for (let i = 0; i <= 80; i++) grad.addColorStop(i / 80, color(c.min + ((c.max - c.min) * i) / 80));
      ctx.fillStyle = grad;
      ctx.fillRect(a, bar / 2 - 4, len, 8);
      label(c.min + '', a - 7, bar / 2, 11, 'right');
      label(c.max + ' ℃', a + len + 7, bar / 2, 11, 'left');
    }
  }
  ctx.save();
  ctx.translate(0, bar);
  ctx.beginPath();
  ctx.rect(0, 0, w, h - bar);
  ctx.clip();
  const wall = boundary(c);
  if (wall) {
    ctx.beginPath();
    for(const ring of wall.rings){
      ring.forEach(({u,v},j)=>j ? ctx.lineTo(u*w,v*(h-bar)) : ctx.moveTo(u*w,v*(h-bar)));
      ctx.closePath();
    }
    if(editing){ctx.strokeStyle='#34dfc4';ctx.lineWidth=2;ctx.stroke();}
    ctx.clip('evenodd');
  }
  if (editing) {
    // The floor plan must remain visible while positioning the probes.
    if (showAisle) {
      const mask = Array.from({ length: c.cols * c.rows }, (_, i) => zone(center(i, c), c));
      const outer = perimeter(c, mask, new Set(points.map((p) => indexOf(p, c))));
      ctx.fillStyle = 'rgba(18,116,255,' + 0.28 * colorOpacity(c) + ')';
      outer.forEach((yes, i) => {
        if (yes && mask[i]) ctx.fillRect((i % c.cols) * cw, Math.floor(i / c.cols) * ch, cw, ch);
      });
    }
  }
  if (field) {
    const tmp = document.createElement('canvas');
    tmp.width = field.width;
    tmp.height = field.height;
    const g = tmp.getContext('2d'),
      img = g.createImageData(tmp.width, tmp.height);
    for (let i = 0; i < tmp.width * tmp.height; i++) {
      const v = sample(field, points, i);
      if (v !== null) {
        img.data.set(rgb(v, c), i * 4);
        img.data[i * 4 + 3] = Math.round(255 * colorOpacity(c, v));
      }
    }
    g.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = !c.areas.length;
    ctx.drawImage(tmp, 0, 0, w, h - bar);
  }
  if (c.areas.length) {
    for (let i = 0; i < c.cols * c.rows; i++) {
      const z = rectZone(center(i, c), c),
        x = (i % c.cols) * cw,
        y = Math.floor(i / c.cols) * ch;
      if (!z) {
        ctx.clearRect(x, y, cw, ch);
        if (editing) {
          ctx.fillStyle = '#48556d88';
          ctx.fillRect(x, y, cw, ch);
        }
      }
    }
    if (editing)
      c.areas.forEach((a) => {
        ctx.strokeStyle = a.zone ? '#f7d05b' : '#fa8594';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(
          a.left * w,
          a.top * (h - bar),
          (a.right - a.left) * w,
          (a.bottom - a.top) * (h - bar),
        );
        ctx.setLineDash([]);
        label(
          a.zone ? tr('area') + a.zone : tr('exclude'),
          a.left * w + 3,
          a.top * (h - bar) + 8,
          11,
          'left',
          '#ffdd84',
        );
      });
  }
  if (editing) {
    ctx.strokeStyle = 'rgba(121,177,213,.6)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i <= c.cols; i++) {
      ctx.moveTo(i * cw, 0);
      ctx.lineTo(i * cw, h - bar);
    }
    for (let i = 0; i <= c.rows; i++) {
      ctx.moveTo(0, i * ch);
      ctx.lineTo(w, i * ch);
    }
    ctx.stroke();
  }
  const occupied = new Set();
  for (const p of points) {
    const i = indexOf(p, c),
      x = (i % c.cols) * cw,
      y = Math.floor(i / c.cols) * ch;
    const px = p.u * w,
      py = p.v * (h - bar);
    if (!field || p.reason) {
      ctx.clearRect(x, y, cw, ch);
      ctx.fillStyle = editing ? '#0092eb' : p.disconnected ? '#ab1626cc' : p.reason ? '#525f70b0' : color(p.value);
      ctx.globalAlpha = editing ? 0.85 * colorOpacity(c) : p.reason ? 1 : colorOpacity(c, p.value);
      ctx.fillRect(x, y, cw, ch);
      ctx.globalAlpha = 1;
    }
    if (!editing && !p.reason && !c.labels) continue;
    const text = editing ? '●' : p.reason ? '×' : p.value.toFixed(1);
    const size = text.length * 7 + 10,
      tx = clamp(px, size / 2, w - size / 2),
      ty = clamp(py, 9, h - bar - 9);
    const key = Math.floor(tx / 40) + ',' + Math.floor(ty / 19);
    if (!p.reason && !editing && occupied.has(key)) continue;
    occupied.add(key);
    if (!editing) {
      ctx.fillStyle = 'rgba(4,21,40,.8)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(tx - size / 2, ty - 9, size, 18, 5);
      else ctx.rect(tx - size / 2, ty - 9, size, 18);
      ctx.fill();
      if (!p.reason && colorOpacity(c) > 0 && colorOpacity(c) < 0.55) {
        ctx.strokeStyle = color(p.value);
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#134974';
      ctx.beginPath();
      ctx.arc(tx, ty, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    label(text, tx, ty, editing ? 11 : 12, 'center', p.disconnected ? '#ff4545' : '#fff');
  }
  if (editing && selected != null) {
    ctx.strokeStyle = '#ffb937';
    ctx.lineWidth = 2;
    ctx.strokeRect((selected % c.cols) * cw + 1, Math.floor(selected / c.cols) * ch + 1, cw - 2, ch - 2);
  }
  if (!(editing && wall) && w >= 230 && h >= 75 && (!points.length || (!editing && !valid.length))) {
    const msg = editing
      ? tr('select_a_cell_and_bind')
      : points.length
        ? tr('no_valid_readings_hover_for')
        : tr('no_temperature_probes_bound');
    ctx.fillStyle = '#102c43df';
    ctx.fillRect(w / 2 - 111, (h - bar) / 2 - 15, 222, 30);
    label(msg, w / 2, (h - bar) / 2, 13);
  }
  ctx.restore();
  return canvas;
}

function dimensions(shape) {
  const attrs = shape.moduleJson.attrs,
    child = shape.moduleJson.children[0].attrs;
  const w = Math.max(20, Number(child.width) || 720),
    h = Math.max(20, Number(child.height) || 384);
  const c = config(attrs.temperatureMap),
    bar = c.legend && h >= 64 && w >= 148 ? 26 : 0;
  const aspect = (w * Math.abs(shape.scaleX || 1)) / ((h - bar) * Math.abs(shape.scaleY || 1));
  return { attrs, w, h, c, bar, aspect };
}

const fieldKey = (w, h, aspect, c, editing, points) =>
  JSON.stringify([w, h, aspect, c, editing, points.map((p) => [p.u, p.v, !!p.reason])]);

// Prepare only geometry while the requests are in flight. Never cache readings.
export function prepareThermalField(shape) {
  const { attrs, w, h, c, aspect } = dimensions(shape);
  if (c.mode !== 'cloud' || !Array.isArray(attrs.dataKey)) return null;
  const points = attrs.dataKey.filter(p => p && p.plane === c.plane).map(({ u, v }) => ({ u, v }));
  if (points.length < 3) return null;
  const key = fieldKey(w, h, aspect, c, false, points);
  const channel = new MessageChannel();
  let job;
  const stop = () => {
    channel.port1.close();
    channel.port2.close();
  };
  channel.port1.onmessage = () => {
    const end = performance.now() + 8;
    if (!job) job = createFieldJob(c, points, aspect);
    do {
      if (job.step()) return stop();
    } while (performance.now() < end);
    channel.port2.postMessage(null);
  };
  channel.port2.postMessage(null);
  return {
    id: shape.id,
    stop,
    resolve(geometry) {
      stop();
      const result = job && geometry === key ? job.finish() : null;
      job = null;
      return result;
    },
  };
}

export default function ThermalMap({
  shape,
  editing = false,
  active = false,
  prepared,
  aboveHtmlOverlay = false,
  HtmlContainer = null,
  htmlDivProps = null,
}) {
  const { attrs, w, h, c, bar, aspect } = dimensions(shape);
  const [selected, select] = useState(() => selectedCell(shape.id)),
    [tip, showTip] = useState(null),
    [outlineHidden, setOutlineHidden] = useState(false);
  const [layer, change] = useState(c.plane),
    [mode, switchMode] = useState(c.mode);
  const [now, tick] = useState(Date.now);
  const htmlCanvasRef = useRef(null);
  const isPromoted = Boolean(aboveHtmlOverlay && HtmlContainer);
  if (!editing) {
    c.plane = layer;
    c.mode = mode;
  }
  const bindings = attrs.dataKey || [],
    samples = attrs.thermalSamples || [];
  const points = bindings
    .map((p, i) => ({
      ...p,
      ...samples[i],
      reason: editing ? tr('design_point') : quality(samples[i], c.ttl, now),
    }))
    .filter((p) => p.plane === c.plane);
  const geometry = fieldKey(w, h, aspect, c, editing, points);
  const field = useMemo(() => {
    const ready = prepared && prepared.resolve(geometry);
    if (editing || c.mode !== 'cloud' || points.filter(p => !p.reason).length < 3) return null;
    return ready || makeField(c, points, aspect);
  }, [geometry]);
  const signature = JSON.stringify([
    geometry,
    active ? selected : null,
    points.map((p) => [p.value, p.reason, p.disconnected]),
  ]);
  const canvas = useMemo(
    () =>
      paint({
        w,
        h,
        bar,
        c,
        points,
        field,
        editing,
        selected: active ? selected : null,
        mode: c.mode,
        layer: c.plane,
      }),
    [signature],
  );
  useEffect(() => {
    if (!isPromoted || !htmlCanvasRef.current || !canvas) return;
    const target = htmlCanvasRef.current;
    if (target.width !== canvas.width) target.width = canvas.width;
    if (target.height !== canvas.height) target.height = canvas.height;
    const ctx = target.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(canvas, 0, 0);
    }
  }, [isPromoted, canvas]);
  useEffect(() => {
    if (editing) return;
    tick(Date.now());
    const timer = setInterval(() => tick(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [editing]);
  useEffect(() => {
    if (!editing) return;
    const listener = (e) => {
      if (e.detail.id === shape.id) select(e.detail.index);
    };
    window.addEventListener('vi-thermal-cell', listener);
    return () => window.removeEventListener('vi-thermal-cell', listener);
  }, [editing, shape.id]);
  useEffect(() => showTip(null), [signature]);
  function toCellPoint(pos) {
    if (!pos) return null;
    const u = clamp(pos.x / w, 0, 0.999999),
      v = clamp((pos.y - bar) / (h - bar), 0, 0.999999);
    return { ...pos, u, v, index: indexOf({ u, v }, c) };
  }
  function pointer(e) {
    const pos = e && e.target && typeof e.target.getRelativePointerPosition === 'function'
      ? e.target.getRelativePointerPosition()
      : null;
    return toCellPoint(pos);
  }
  function domPointer(e) {
    const el = e && e.currentTarget;
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = (e.clientX - rect.left) * (w / rect.width);
    const y = (e.clientY - rect.top) * (h / rect.height);
    return toCellPoint({ x, y });
  }
  function handlePointClick(p) {
    if (!p) return;
    if (editing && p.y >= bar) {
      pickCell(shape.id, p.index);
    } else if (!editing && p.y < bar) {
      if (p.x < 92) {
        const layers = [...new Set(bindings.map((b) => b.plane))].sort();
        if (layers.length) change(layers[(layers.indexOf(layer) + 1) % layers.length]);
      } else if (p.x < 152) switchMode(mode === 'cloud' ? 'measured' : 'cloud');
    } else if (!editing) handlePointHover(p);
  }
  function handlePointHover(p) {
    if (editing) return;
    if (!p || p.y < bar || !zone(p, c)) return showTip(null);
    const bound = points.find((q) => indexOf(q, c) === p.index);
    const value = field
      ? sample(
          field,
          points,
          Math.floor(p.v * field.height) * field.width + Math.floor(p.u * field.width),
        )
      : null;
    let lines = [position(p.index, c)];
    if (bound) {
      lines.push(
        bound.dev + ' \u00b7 ' + bound.name,
        bound.reason || tr('measured_208') + ' ' + bound.value.toFixed(1) + ' \u2103',
      );
      if (bound.raw) lines.push(tr('raw_value') + ' ' + bound.raw);
      if (bound.time) lines.push(bound.timeLabel + ' ' + bound.time);
    } else if (value !== null && zone(p, c)) {
      const prefix = field.aisle && field.aisle.outer[p.index] ? tr('aisle_estimate') + ' ' : tr('estimated') + ' ';
      lines.push(prefix + value.toFixed(1) + ' \u2103');
    }
    else return showTip(null);
    showTip({
      x: Math.max(0, Math.min(w - 245, p.x + 12)),
      y: p.y > h / 2 ? Math.max(0, p.y - 112) : p.y + 12,
      text: lines.join('\n'),
    });
  }
  function click(e) {
    handlePointClick(pointer(e));
  }
  function hover(e) {
    handlePointHover(pointer(e));
  }
  return (
    <>
      {isPromoted && (
        <HtmlContainer divProps={htmlDivProps}>
          <div
            style={{
              position: 'relative',
              width: w,
              height: h,
              display: outlineHidden ? 'none' : 'block',
            }}
          >
            <canvas
              ref={htmlCanvasRef}
              style={{ width: w, height: h, display: 'block' }}
              onClick={editing ? undefined : (e) => handlePointClick(domPointer(e))}
              onMouseMove={editing ? undefined : (e) => handlePointHover(domPointer(e))}
              onMouseLeave={editing ? undefined : () => showTip(null)}
            />
            {tip && !editing && (
              <div
                style={{
                  position: 'absolute',
                  left: tip.x,
                  top: tip.y,
                  width: 240,
                  boxSizing: 'border-box',
                  background: '#102a42',
                  borderRadius: 5,
                  padding: 9,
                  fontSize: 13,
                  lineHeight: 1.4,
                  color: '#ffffff',
                  whiteSpace: 'pre-wrap',
                  pointerEvents: 'none',
                }}
              >
                {tip.text}
              </div>
            )}
          </div>
        </HtmlContainer>
      )}
      <Image
        ref={node=>{
          if(!editing || !c.freeform) return;
          if(node) surfaces.set(shape.id,{node,w,h,bar,setHidden:setOutlineHidden});
          else surfaces.delete(shape.id);
        }}
        image={canvas}
        width={w}
        height={h}
        opacity={isPromoted ? 0.001 : 1}
        onClick={click}
        onTap={click}
        onMouseMove={editing || isPromoted ? undefined : hover}
        onMouseLeave={() => showTip(null)}
        hitFunc={
          editing
            ? undefined
            : (ctx, node) => {
                ctx.save();
                const wall=boundary(c);
                if(wall){
                  ctx.beginPath();
                  if(bar) ctx.rect(0,0,w,bar);
                  for(const ring of wall.rings){
                    ring.forEach(({u,v},j)=>j ? ctx.lineTo(u*w,bar+v*(h-bar)) : ctx.moveTo(u*w,bar+v*(h-bar)));
                    ctx.closePath();
                  }
                  ctx.clip('evenodd');
                }
                ctx.beginPath();
                if (bar) ctx.rect(0, 0, w, bar);
                if (field) {
                  for (let y = 0; y < field.height; y++) {
                    let start = -1;
                    for (let x = 0; x <= field.width; x++) {
                      const filled = x < field.width && field.ids[(y * field.width + x) * 8] !== -1;
                      if (filled && start === -1) start = x;
                      if (!filled && start !== -1) {
                        ctx.rect(
                          (start * w) / field.width,
                          bar + (y * (h - bar)) / field.height,
                          ((x - start) * w) / field.width,
                          (h - bar) / field.height,
                        );
                        start = -1;
                      }
                    }
                  }
                }
                points.forEach((p) => {
                  const i = indexOf(p, c);
                  ctx.rect(
                    ((i % c.cols) * w) / c.cols,
                    bar + (Math.floor(i / c.cols) * (h - bar)) / c.rows,
                    w / c.cols,
                    (h - bar) / c.rows,
                  );
                });
                ctx.closePath();
                ctx.fillStrokeShape(node);
                ctx.restore();
              }
        }
      />
      {tip && !editing && !isPromoted && (
        <Label x={tip.x} y={tip.y} listening={false}>
          <Tag fill="#102a42" cornerRadius={5} />
          <Text width={240} text={tip.text} fontSize={13} padding={9} lineHeight={1.4} fill="white" />
        </Label>
      )}
    </>
  );
}
