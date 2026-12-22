import { tr } from '../../i18n/dictionaries/thermal.js';
import React, { useEffect, useState, useMemo } from 'react';
import { Select } from 'antd';
import httpsend from '../../Assets/httpsend';
import { pickCell, selectedCell } from './selection.js';
import {
  config,
  useAisles,
  planes,
  zones,
  zone,
  position,
  indexOf,
  center,
  rectangle,
  readSamples,
  quality,
  validate,
  clamp,
  batchPlan,
  pointKey,
} from './model.js';
import { catalog, batchSequence, nextVacant } from './bindings.js';
import OutlineEditor from './OutlineEditor';
import {surfaces,unbind} from './outline.js';
import PointList from './PointList';
import './thermal.css';

const options = (list) => list.map((label, value) => ({ label, value }));
const list = (res) => {
  if (!Array.isArray((res && res.data))) throw Error(tr('no_list_returned'));
  return res.data;
};
const byName = (a, b) => a.label.localeCompare(b.label, 'zh-CN', { numeric: true });
const directions = [
  { value: 'down', label: tr('down') }, { value: 'right', label: tr('right') },
  { value: 'up', label: tr('up') }, { value: 'left', label: tr('left') },
];
const empty = [];
function Numeric({ label, value, min, max, onCommit }) {
  const [text, set] = useState(String(value));
  useEffect(() => set(String(value)), [value]);
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={text}
        aria-label={label}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={() => {
          const n = text === '' ? value : clamp(Math.round(Number(text)), min, max);
          set(String(value));
          if (Number.isFinite(n) && n !== value) onCommit(n);
        }}
      />
    </label>
  );
}
const Pick = ({ title, items, value, choose, loading = false, shortLabel = 'label' }) => (
  <div className="tm-pick">
    <span>{title}</span>
    <Select
      aria-label={title}
      showSearch
      optionFilterProp="label"
      optionLabelProp={shortLabel}
      loading={loading}
      value={value == null ? undefined : value}
      options={items}
      placeholder={tr('select') + title}
      onChange={choose}
      notFoundContent={loading ? tr('loading') : tr('no_matches')}
      popupMatchSelectWidth={320}
      getPopupContainer={() => document.body}
    />
  </div>
);

export default function ThermalEditor({ shape, host, onChange }) {
  const mod = shape.moduleJson,
    attrs = mod.attrs,
    size = mod.children[0].attrs,
    c = config(attrs.temperatureMap),
    points = attrs.dataKey || empty;
  const [index, setIndex] = useState(() => selectedCell(shape.id)),
    [tab, setTab] = useState(tr('points')),
    [error, warn] = useState('');
  const [devices, setDevices] = useState([]),
    [commands, setCommands] = useState([]),
    [snapshotTime, setSnapshotTime] = useState(0),
    [loading, load] = useState(false),
    [reload, refresh] = useState(0);
  const [device, selectDevice] = useState(),
    [selected, selectPoint] = useState(),
    [query, setQuery] = useState(''),
    [quick, setQuick] = useState(true),
    [advance, setAdvance] = useState('manual'),
    [descending, setDescending] = useState(false),
    [last, setLast] = useState(null),
    [unit, setUnit] = useState('auto');
  const [all, showAll] = useState(false),
    [moving, move] = useState(null),
    [anchor, start] = useState(null),
    [region, setRegion] = useState(2);
  const [direction, setDirection] = useState('right'),
    [count, setCount] = useState(4),
    [step, setStep] = useState(1),
    [field, setField] = useState('name');
  const [surface,trace]=useState(null);
  const [clearing,askClear]=useState(false);
  const [restore,keep]=useState(null);
  const [plan, review] = useState(null);
  const i = Math.min(index, c.cols * c.rows - 1);
  const here = points.find((p) => p.plane === c.plane && indexOf(p, c) === i);
  const layer = useMemo(() => points.filter(p => p.plane === c.plane), [points, c.plane]);
  const used = useMemo(() => new Set(layer.map(pointKey)), [layer]);
  const table = useMemo(() => catalog(devices, commands, host), [devices, commands, host]);
  const deviceItems = useMemo(() => devices.map(d => {
    const value = String(d.id);
    const list = (table.byDevice.get(value) || empty).filter(p => p.temperature);
    const left = list.filter(p => !used.has(p.key)).length;
    const short = d.DeviceName + ' #' + d.id;
    return { value, short, label: short + (list.length ? ' ' + tr('available_92') + left : ''),
      rank: left ? 0 : list.length ? 1 : 2 };
  }).sort((a, b) => a.rank - b.rank || byName(a, b)), [devices, table, used]);
  const entries = table.byDevice.get(device) || empty;
  const current = here && table.byKey.get(pointKey(here));
  const pending = selected && !used.has(selected) && entries.find(e => e.key === selected);
  const entry = pending || (current && current.binding.devkey === device ? current : null);
  const choice = entry ? { ...entry.binding, unit } : null;
  const example = choice ? readSamples([choice], [entry.row])[0] : null;
  const inRoom = !!zone(center(i, c), c);
  const canChange = !!pending || (here && entry && unit !== (here.unit || 'auto'));
  const canApply = inRoom && canChange && (example && example.value) != null;
  const undoPoint = last && layer.find(p => pointKey(p) === last.key && indexOf(p, c) === last.cell);
  function patch(next = {}, bindings = points, resize = null) {
    const cfg = config({ ...c, ...next }),
      msg = validate(bindings, cfg);
    if (msg) {
      warn(msg);
      return false;
    }
    warn('');
    askClear(false);
    keep(null);
    review(null);
    setLast(null);
    move(null);
    start(null);
    const m = { ...mod, attrs: { ...attrs, temperatureMap: cfg, dataKey: bindings } };
    if (next.freeform!==undefined) {
      m.children=[{...mod.children[0],attrs:{...size,name:cfg.freeform?'thermalFree':'thermalMap'}}];
    }
    if (resize) {
      Object.assign(m, resize);
      m.children = [{ ...mod.children[0], attrs: { ...size, ...resize } }];
    }
    onChange({ ...shape, moduleJson: m, ...(resize ? { ...resize, scaleX: 1, scaleY: 1 } : {}) });
    return true;
  }
  function removeBindings(plane){
    const next=unbind(points,plane);
    if(patch({},next)){
      keep({before:points,after:JSON.stringify(next)});
      clearSelection();
      setQuery('');
    }
  }
  function go(j) {
    pickCell(shape.id, j);
  }
  const w = Math.round(size.width * Math.abs(shape.scaleX || 1)),
    h = Math.round(size.height * Math.abs(shape.scaleY || 1));
  const gridHeight = Math.max(
    1,
    h - (c.legend && size.width >= 148 && size.height >= 64 ? 26 * Math.abs(shape.scaleY || 1) : 0),
  );
  useEffect(() => {
    if (index !== i) go(i);
  }, [index, i]);
  useEffect(() => {
    const listen = (e) => {
      if (e.detail.id === shape.id) {
        setIndex(e.detail.index);
        review(null);
        warn('');
      }
    };
    window.addEventListener('vi-thermal-cell', listen);
    return () => window.removeEventListener('vi-thermal-cell', listen);
  }, [shape.id]);
  useEffect(() => {
    let live = true;
    load(true);
    setDevices([]);
    setCommands([]);
    warn('');
    (async () => {
      const ds = list(await httpsend.getDataFrom(host, 'GetDeviceListKey', { ComboBox: 'all' }));
      if (!live) return;
      setDevices(ds);
      const data = [];
      for (let j = 0; j < ds.length; j += 100) {
        if (!live) return;
        const ids = ds
          .slice(j, j + 100)
          .map((d) => d.id)
          .join(',');
        if (ids)
          data.push(
            ...list(
              await httpsend.getDataFrom(host, 'GetDevCommandListKey', { ComboBox: 'all', DevIDs: ids }),
            ),
          );
      }
      // The editor binds identifiers from a snapshot. Only runtime ages live samples.
      if (live) {
        setSnapshotTime(Date.now());
        setCommands(data);
      }
    })()
      .catch(() => {
        if (live) warn(tr('unable_to_read_devices_or'));
      })
      .finally(() => {
        if (live) load(false);
      });
    return () => {
      live = false;
    };
  }, [host, reload]);
  useEffect(() => {
    selectPoint(undefined);
    if (here) {
      selectDevice(String(here.devkey));
      setUnit(here.unit || 'auto');
    } else {
      // An existing single-device layer already identifies its source.
      const ids = new Set(layer.map(p => String(p.devkey)));
      if (ids.size === 1) selectDevice(prev => prev == null ? [...ids][0] : prev);
      setUnit('auto');
    }
    review(null);
  }, [i, c.plane, (here && here.devkey), (here && here.commandId), (here && here.cmdtype), (here && here.name), (here && here.unit)]);
  useEffect(() => {
    setQuery('');
    showAll(false);
    selectPoint(undefined);
  }, [device, c.plane, host]);
  useEffect(() => review(null), [
    device, selected, unit, field, count, direction, step, descending, commands, all,
    JSON.stringify([points, c]),
  ]);
  const clearSelection = () => {
    selectPoint(undefined);
    review(null);
    warn('');
  };
  const chooseDevice = (value) => {
    selectDevice(value);
    clearSelection();
    setUnit('auto');
  };
  function bind(b) {
    const point = { ...b, ...center(i, c), plane: c.plane };
    const next = [...points.filter(p => p !== here), point];
    if (!patch({}, next)) return;
    clearSelection();
    if (here) return;
    const target = nextVacant(c, i, advance, next);
    setLast({ key: pointKey(point), cell: i, end: advance !== 'manual' && target === null });
    if (target !== null) go(target);
  }
  function chooseParam(option) {
    warn('');
    review(null);
    const b = { ...option.binding, unit };
    const sample = readSamples([b], [option.row])[0];
    if (tab === tr('points') && !here && inRoom && quick && option.temperature &&
        !used.has(option.key) && !quality(sample, c.ttl, snapshotTime)) {
      bind(b);
      return;
    }
    selectPoint(option.key);
  }
  const previewBatch = () => {
    if (!pending || !choice) return;
    const seq = batchSequence(table, choice, used, field, count, descending);
    if (!seq.length) {
      warn(tr('no_sequential_numbers_change_the'));
      return;
    }
    const result = batchPlan(c, i, seq, direction, step, points);
    if (result.error) {
      warn(result.error);
      return;
    }
    warn('');
    review({ ...result, seq });
  };
  function apply() {
    if (moving) {
      if (here) {
        warn(tr('choose_an_empty_cell'));
        return;
      }
      const from = points.findIndex((p) => p.plane === c.plane && pointKey(p) === pointKey(moving));
      if (from < 0) {
        warn(tr('binding_changed_select_it_again'));
        return;
      }
      patch(
        {},
        points.map((p, j) => (j === from ? { ...p, ...center(i, c) } : p)),
      );
      return;
    }
    if (choice && canApply) bind(choice);
  }
  const blockKeys = (e) => {
    if (e.target.tagName === 'INPUT' && !(e.ctrlKey || e.metaKey)) e.stopPropagation();
  };
  const num = (label, k, min, max) => (
    <Numeric label={label} value={c[k]} min={min} max={max} onCommit={(v) => patch({ [k]: v })} />
  );
  const extra = (
    <label className="tm-check">
      <input type="checkbox" checked={all} onChange={e => {
        showAll(e.target.checked);
        if (!(pending && pending.temperature)) clearSelection();
      }} />
      {tr('show_other_parameters_and_units')}
    </label>
  );
  return (
    <div className="vi-thermal" onKeyDown={blockKeys} onKeyUp={blockKeys}>
      {c.freeform && <div className="tm-row">
        <button className="tm-outline" type="button" onClick={()=>{
          const target=surfaces.get(shape.id);
          if(target) trace(target); else warn(tr('reselect_the_freeform_map_on'));
        }}>{c.outline?tr('edit_outline_curves_cutouts'):tr('trace_room_outline')}</button>
        {c.outline&&<button style={{flex:'0 0 68px'}} onClick={()=>patch({outline:null})}>{tr('reset_rectangle')}</button>}
      </div>}
      {surface && <OutlineEditor surface={surface} failure={error} c={c} points={points} save={outline=>{
        const next={...c,outline};
        const first=Array.from({length:c.rows*c.cols},(_,j)=>j).find(j=>zone(center(j,next),next));
        if(first===undefined){warn(tr('no_available_cells_inside_enlarge'));return false;}
        if(!patch({outline}))return false;
        if(!zone(center(i,next),next))go(first);
        return true;
      }} close={()=>trace(null)}/>}
      <Pick
        title={tr('layer')}
        items={options(planes)}
        value={c.plane}
        choose={(plane) => {
          patch({ plane });
          go(i);
        }}
      />
      <div className="tm-row tm-tabs">
        {[tr('points'), tr('batch'), tr('zones'), tr('settings')].map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={t === tab}
            onClick={() => {
              setTab(t);
              review(null);
              warn('');
              move(null);
              start(null);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="tm-hint">
        {position(i, c)} · {zones[zone(center(i, c), c)]} {tr('bound')} {layer.length} {tr('points_108')}
      </div>
      {points.length>0 && !clearing && <button className="tm-unbind" onClick={()=>askClear(true)}>{tr('unbind')}</button>}
      {clearing&&<div className="tm-confirm">
        {tr('only_this_widget_is_affected')}
        <div className="tm-row">
          {!!layer.length&&<button onClick={()=>removeBindings(c.plane)}>{tr('unbind_layer')} {layer.length} {tr('points_108')}</button>}
          {points.length>layer.length&&<button onClick={()=>removeBindings(null)}>{tr('unbind_all')} {points.length} {tr('points_108')}</button>}
          <button onClick={()=>askClear(false)}>{tr('cancel')}</button>
        </div>
      </div>}
      {restore && restore.after===JSON.stringify(points)&&<button onClick={()=>patch({},restore.before)}>{tr('undo_restore')} {restore.before.length-points.length} {tr('points_108')}</button>}
      {error && <div role="alert">{error}</div>}
      {tab !== tr('settings') && (
        <>
          <div className="tm-row">
            <Numeric
              label={tr('row')}
              value={Math.floor(i / c.cols) + 1}
              min={1}
              max={c.rows}
              onCommit={(r) => go((r - 1) * c.cols + (i % c.cols))}
            />
            <Numeric
              label={tr('column')}
              value={(i % c.cols) + 1}
              min={1}
              max={c.cols}
              onCommit={(x) => go(Math.floor(i / c.cols) * c.cols + x - 1)}
            />
          </div>
        </>
      )}
      {(tab === tr('points') || tab === tr('batch')) && (
        <>
          {here && (
            <div className="tm-current">
              {tr('bound_114')} {here.dev} / {here.name}（{here.cmdtype}）
            </div>
          )}
          {moving ? (
            <>
              <div className="tm-hint">{tr('select_an_empty_cell_then')}</div>
              <div className="tm-row">
                <button onClick={apply}>{tr('confirm_move')}</button>
                <button onClick={() => move(null)}>{tr('cancel')}</button>
              </div>
            </>
          ) : (
            <>
              <Pick title={tr('device')} items={deviceItems} value={device} shortLabel="short" choose={chooseDevice} loading={loading} />
              {tab === tr('points') && (
                <div className="tm-quick">
                  <label className="tm-check" title={tr('click_a_valid_reading_to')}>
                    <input type="checkbox" checked={quick} onChange={e => setQuick(e.target.checked)} />
                    {tr('click_to_bind')}
                  </label>
                  <Pick title={tr('next_cell')} items={[{ value: 'manual', label: tr('manual') }, ...directions]}
                    value={advance} choose={setAdvance} />
                </div>
              )}
              {!inRoom && <div className="tm-hint">{tr('select_a_cell_outside_the')}</div>}
              <PointList key={JSON.stringify([device, c.plane])} entries={entries} device={device}
                collapsed={tab === tr('batch') && !!pending} snapshotTime={snapshotTime}
                loading={loading} used={used} all={all} query={query} setQuery={setQuery}
                selected={selected} clearSelection={clearSelection} choose={chooseParam}
                refresh={() => { clearSelection(); refresh(n => n + 1); }} />
              {undoPoint && tab === tr('points') && (
                <div className="tm-done">
                  <span title={undoPoint.dev + ' / ' + undoPoint.name}>
                    {position(last.cell, c)} · {undoPoint.name}
                    {last.end && <small>{tr('boundary_reached_select_the_next')}</small>}
                  </span>
                  <button type="button" onClick={() => {
                    if (patch({}, points.filter(p => p !== undoPoint))) {
                      selectDevice(String(undoPoint.devkey));
                      go(last.cell);
                    }
                  }}>{tr('undo')}</button>
                </div>
              )}
              {entry && (
                <div className="tm-hint tm-sample" title={entry.source}>
                  {pending && <strong>{tr('selected')} {entry.binding.name}</strong>}
                  <div>{tr('sample')} {entry.binding.cmdtype} ·{' '}
                    {quality(example, c.ttl, snapshotTime) || example.value.toFixed(1) + ' ℃'}</div>
                  {example.value == null && <div>{tr('raw_value')} {example.raw || tr('no_value')}{tr('verify_unit')}</div>}
                  {example.time && <small>{example.timeLabel} {example.time}</small>}
                </div>
              )}
              {here && !current && !loading && <div role="alert">{tr('missing_point_check_device_and')}</div>}
              {(((example && example.value) == null && entry) || unit !== 'auto' || all) && (
                <Pick title={tr('unit')} items={[
                  { label: tr('detect'), value: 'auto' },
                  { label: tr('numbers_as_c'), value: 'C' },
                  { label: tr('numbers_as_f'), value: 'F' },
                ]} value={unit} choose={setUnit} />
              )}
              {tab === tr('points') ? (
                <>
                  {(here || pending || !quick) && (
                    <div className="tm-row">
                      <button type="button" className="tm-primary" disabled={!canApply} onClick={apply}>
                        {here ? tr('replace_binding') : tr('bind_cell')}
                      </button>
                      {here && (
                        <>
                          <button type="button" onClick={() => move(here)}>{tr('move')}</button>
                          <button type="button" onClick={() => patch({}, points.filter(p => p !== here))}>{tr('detach')}</button>
                        </>
                      )}
                    </div>
                  )}
                  {extra}
                  {layer.length > 0 && (
                    <Pick
                      title={tr('locate')}
                      items={layer.map((p) => ({
                        label: position(indexOf(p, c), c) + ' ' + p.dev + ' / ' + p.name,
                        value: indexOf(p, c),
                      }))}
                      value={here ? i : undefined}
                      choose={go}
                    />
                  )}
                </>
              ) : (
                <>
                  {here && <div className="tm-hint">{tr('choose_an_empty_starting_cell')}</div>}
                  {!pending && extra}
                  <Pick
                    title={tr('rule')}
                    value={field}
                    items={[
                      { label: tr('same_device_by_parameter_number'), value: 'name' },
                      { label: tr('same_parameter_by_device_number'), value: 'dev' },
                    ]}
                    choose={setField}
                  />
                  <Pick
                    title={tr('direction')}
                    items={directions}
                    value={direction}
                    choose={setDirection}
                  />
                  <div className="tm-row">
                    <Numeric label={tr('count')} min={1} max={240} value={count} onCommit={setCount} />
                    <Numeric label={tr('step')} min={1} max={240} value={step} onCommit={setStep} />
                  </div>
                  <div className="tm-row tm-tabs">
                    {[false, true].map(v => (
                      <button type="button" key={String(v)} aria-pressed={descending === v}
                        onClick={() => { setDescending(v); warn(''); }}>
                        {v ? tr('descending') : tr('ascending')}
                      </button>
                    ))}
                  </div>
                  <button type="button" disabled={!pending || !canApply || !!here} onClick={previewBatch}>
                    {tr('preview_batch')}
                  </button>
                  {plan && (
                    <>
                      <div className="tm-plan">
                        {plan.seq.map((p, j) => (
                          <div key={j}>
                            {position(
                              i +
                                j * step * { right: 1, left: -1, up: -c.cols, down: c.cols }[direction],
                              c,
                            )}{' '}
                            · {p ? p[field] : tr('skipped_used_missing_or_duplicate')}
                          </div>
                        ))}
                      </div>
                      <button className="tm-primary" onClick={() => patch({}, points.concat(plan.next))}>
                        {tr('apply')} {plan.next.length} {tr('probes')}
                      </button>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {tab === tr('zones') && (
        <>
          <div className="tm-hint">
            {tr('select_opposite_corners_zones_interpolate')}
          </div>
          <Pick title={tr('zone')} items={options(zones)} value={region} choose={setRegion} />
          <button onClick={() => start(i)}>
            {anchor === null ? tr('set_start') : tr('start') + ' ' + position(anchor, c) + ' ' + tr('reselect')}
          </button>
          <button
            className="tm-primary"
            disabled={anchor === null}
            onClick={() => patch({ areas: [...c.areas, rectangle(anchor, i, c, region)] })}
          >
            {tr('end_here_and_add_zone')}
          </button>
          {c.areas.map((a, j) => (
            <div className="tm-row" key={j}>
              <span>
                {j + 1} · {zones[a.zone]}
              </span>
              <button onClick={() => patch({ areas: c.areas.filter((_, k) => j !== k) })}>{tr('remove')}</button>
            </div>
          ))}
        </>
      )}
      {tab === tr('settings') && (
        <>
          {!c.outline && <button type="button" onClick={()=>{
            if(patch({freeform:!c.freeform}))setTab(tr('points'));
          }}>{c.freeform?tr('switch_to_standard_map'):tr('upgrade_to_freeform_map')} {tr('keep_bindings')}</button>}
          <Pick
            title={tr('display')}
            items={[
              { label: tr('continuous_map'), value: 'cloud' },
              { label: tr('measured_cells_only'), value: 'measured' },
            ]}
            value={c.mode}
            choose={(mode) => patch({ mode })}
          />
          <div className="tm-row">
            <Numeric
              label={tr('width_px')}
              value={Math.round(size.width * (shape.scaleX || 1))}
              min={160}
              max={8192}
              onCommit={(width) =>
                patch({}, points, { width, height: Math.round(size.height * (shape.scaleY || 1)) })
              }
            />
            <Numeric
              label={tr('height_px')}
              value={Math.round(size.height * (shape.scaleY || 1))}
              min={80}
              max={8192}
              onCommit={(height) =>
                patch({}, points, { height, width: Math.round(size.width * (shape.scaleX || 1)) })
              }
            />
          </div>
          <div className="tm-row">
            {num(tr('columns'), 'cols', 1, 240)}
            {num(tr('rows'), 'rows', 1, 160)}
          </div>
          <Numeric
            label={tr('cell_width_px')}
            min={1}
            max={Math.max(w, h)}
            value={Math.round(w / c.cols)}
            onCommit={(v) => patch({ cols: Math.round(w / v), rows: Math.round(gridHeight / v) })}
          />
          <div className="tm-hint">
            {tr('actual_cell_size')} {(w / c.cols).toFixed(1)} × {(gridHeight / c.rows).toFixed(1)}{' '}
            {tr('px_cells_divide_the_area')}
          </div>
          <div className="tm-row">
            {num(tr('min_c'), 'min', -200, c.max - 1)}
            {num(tr('max_c'), 'max', c.min + 1, 1000)}
          </div>
          <label className="tm-check">
            <input type="checkbox" checked={c.vivid} onChange={() => patch({ vivid: !c.vivid })} />
            {tr('vivid_colors')}
          </label>
          {num(tr('opacity'), 'opacity', 0, 100)}
          <label className="tm-check">
            <input type="checkbox" checked={c.emphasizeHeat}
              onChange={() => patch({ emphasizeHeat: !c.emphasizeHeat })} />
            {tr('highlight_hot_areas_over_background')}
          </label>
          {c.emphasizeHeat && <Numeric label={tr('hot_area_opacity')} min={c.opacity} max={100}
            value={Math.max(c.opacity, c.heatOpacity)} onCommit={(heatOpacity) => patch({ heatOpacity })} />}
          <div className="tm-hint">
            {c.opacity === 0 ? tr('colors_hidden_readings_and_warnings')
              : c.emphasizeHeat
                ? `${tr('from')} ${(c.min + 0.4 * (c.max - c.min)).toFixed(1)} ${tr('c_opacity_rises_from')} ${c.opacity}${tr('to')} ${Math.max(c.opacity, c.heatOpacity)}%。`
                : `${tr('color_layer')} ${c.opacity}${tr('background')} ${100 - c.opacity}${tr('vivid_colors_do_not_change')}`}
          </div>
          <Pick
            title={tr('aisle_simulation')}
            items={[
              { label: tr('auto_detect_rack_rows'), value: 'auto' },
              { label: tr('enable_outer_aisles'), value: 'outer' },
              { label: tr('off'), value: 'off' },
            ]}
            value={c.aisleMode}
            choose={(aisleMode) => patch({ aisleMode })}
          />
          {useAisles(c, layer) ? (
            <>
              <div className="tm-row">
                {num(tr('baseline_c'), 'aisleBase', c.min, Math.floor(c.min + (c.max - c.min) * 0.2))}
                {num(tr('spread_in_cells'), 'aisleReach', 1, 100)}
              </div>
              <div className="tm-hint">
                {tr('light_blue_indicates_outer_aisles')} {(c.min + (c.max - c.min) * 0.3).toFixed(1)} {tr('c_spread_is_limited_to')}
              </div>
            </>
          ) : c.aisleMode === 'auto' && (
            <div className="tm-hint">{tr('no_rack_rows_detected_enable')}</div>
          )}
          {num(tr('radius_in_cells'), 'radius', 1, 100)}
          {num(tr('timeout_s'), 'ttl', 10, 86400)}
          <label className="tm-check">
            <input type="checkbox" checked={c.labels} onChange={() => patch({ labels: !c.labels })} />
            {tr('show_readings')}
          </label>
          <label className="tm-check">
            <input type="checkbox" checked={c.legend} onChange={() => patch({ legend: !c.legend })} />
            {tr('legend_and_layer_switch')}
          </label>
          <div className="tm-hint">
            {tr('click_top_left_to_switch')}
          </div>
        </>
      )}
    </div>
  );
}
