import React, { useState } from 'react';
import { PointBindControl } from '../PointBindPicker';
import { formatHistoryRequestTime } from '../dataDetailsHistory';
import { Field, NumberField, o, Panel, Status, useQuery } from './shared';
import { request } from './requests';
import { loadTimeline, timelineConfig, timelineRange, timelineScope } from './timeline';
import { stamp } from './values';
import Plot from './Plot';

export function TimelineEditor({ config, onChange, host }) {
    const settings = timelineConfig(config);
    const { tracks } = settings;
    const update = (i, patch) => onChange({ ...settings, tracks: tracks.map((t,j) => i === j ? { ...t, ...patch } : t) });
    const scope = timelineScope(settings);
    return <div className="ops-fields">
        <small>{o('timelineHint')}</small>
        <Field label="extraDevices"><input value={config.devices || ''} placeholder="11,12"
            onChange={e => onChange({ ...config, devices: e.target.value, sourceHost: settings.sourceHost || host })} /></Field>
        <Field label="source"><input value={config.sourceHost || ''} placeholder={host || ''}
            onChange={e => onChange({ ...config, sourceHost: e.target.value.trim() })} /></Field>
        <NumberField label="timeLimit" min={1} max={720} value={settings.minutes} onChange={minutes => onChange({ ...config, minutes })} />
        {tracks.map((track,i) => <div key={i} className="ops-sub">
            <div className="ops-title"><strong>#{i + 1}</strong><button type="button"
                onClick={() => onChange({ ...config, tracks: tracks.filter((t,j) => j !== i) })}>{o('remove')}</button></div>
            <PointBindControl compact templatePoint={(track.binding && track.binding.name) || ''} dataKey={track.binding}
                title={o('faultTimeline')} placeholder={o('point')} sourceHost={settings.sourceHost || host}
                onPick={({ dataKey }) => {
                    const next = tracks.map((t,j) => i === j ? { ...t, binding: dataKey } : t);
                    onChange({ ...settings, tracks: next, sourceHost: settings.sourceHost || dataKey.sourceHost || '' });
                }} onClear={() => update(i, { binding: null })} />
            <Field label="trackName"><input value={track.label} onChange={e => update(i, { label: e.target.value })} /></Field>
            <Field label="unit"><input value={track.unit} onChange={e => update(i, { unit: e.target.value })} /></Field>
            <Field label="pointType"><select value={track.kind} onChange={e => update(i, { kind: e.target.value })}>
                <option value="analog">{o('analog')}</option><option value="switchState">{o('switchState')}</option>
            </select></Field>
            {track.kind === 'switchState' && <>
                <small>{o('switchHint')}</small>
                {['onCode','offCode'].map(k => <Field label={k} key={k}>
                    <input value={track[k]} onChange={e => update(i, { [k]: e.target.value })} />
                </Field>)}
            </>}
        </div>)}
        <button type="button" disabled={tracks.length >= 6} onClick={() => onChange({ ...config, tracks: tracks.concat({}) })}>+ {o('addPoint')}</button>
        <small>{o('trackLimit')}</small>
        {scope.issue && <small>{o(scope.issue)}</small>}
    </div>;
}

const timeText = time => formatHistoryRequestTime(time).slice(5);
const hues = { received:'#ff8c91', confirmed:'#ffca75', recovered:'#71e3ca', transition:'#7ebaff' };
function TimelineResult({ data, width, inDialog, center, onCenter }) {
    const [focus, setFocus] = useState(null);
    const [expanded, expand] = useState(false);
    const { events, tracks, range } = data;
    const initial = center || (events.length ? events[0].time : range.end);
    const selected = focus && focus >= range.start && focus <= range.end ? focus : initial;
    const marks = events.slice(0, 200).map(e => ({ time: e.time, color: hues[e.kind] }));
    const [shown, setShown] = useState(80);
    const split = !!tracks.length && (expanded || inDialog || width >= 540);
    const body = <>
        <div className="ops-title"><small>{timeText(range.start)} — {timeText(range.end)}</small>
            <b>{o('event')} {events.length}</b>
            <div className="ops-row">
                <button type="button" onClick={() => onCenter(selected)}>{o('recenter')}</button>
                {!inDialog && !expanded && <button type="button" onClick={() => expand(true)}>{o('expandedView')} ↗</button>}
            </div>
        </div>
        {['alarmsFailed', 'pointFailed', 'partial'].map(k => data[k] && <span className="ops-warning" key={k}>{o(k)} </span>)}
        <div className={'ops-scroll ops-time-result' + (split ? ' ops-time-split' : '')}>
            {events.length > 0 ? <div className="ops-events">
                {events.slice(0,shown).map((event, i) => <button type="button" className="ops-event" key={i}
                    aria-pressed={event.time === selected} onClick={() => setFocus(event.time)}>
                    <time>{formatHistoryRequestTime(event.time).slice(11)}</time>
                    <b style={{ color: hues[event.kind] }}>{o(event.kind)}</b>
                    <span>{event.name} · {event.detail} {event.level}</span>
                </button>)}
                {events.length > shown && <button type="button" onClick={() => setShown(shown + 80)}>{o('expand')}</button>}
            </div> : <div className="ops-message">{o('noEvents')}</div>}
            {tracks.length > 0 && <div className="ops-curves">
                <div className="ops-title ops-cursor"><b>{o('markTime')} · {timeText(selected)}</b>
                    <input aria-label={o('markTime')} type="range" min={range.start} max={range.end} step="1000" value={selected}
                        onChange={e => setFocus(Number(e.target.value))} /></div>
                {tracks.map((track, i) => <div key={i} className="ops-track">
                    <div className="ops-title"><strong>{track.name}</strong>{track.interval &&
                        <small>{o('sampleInterval')} {Array.from(new Set(track.interval)).map(n => n / 1000).join('–')} s</small>}</div>
                    {track.gaps && <small className="ops-warning">{o('gapWarning')}</small>}
                    {track.mixed ? <div className="ops-warning">{o('mixedUnits')}</div> :
                        <Plot range={range} lines={[track]} step={track.step} unit={track.unit} compactView={split && !expanded}
                            marks={marks} cursor={selected} onCursor={setFocus} />}
                </div>)}
                <small>{o('scaleHint')} {events.length > 200 && o('fewMarks')}</small>
            </div>}
        </div>
        <small>{o('sequenceHint')}</small>
    </>;
    return expanded ? <Panel title={o('faultTimeline')} className="ops-review" onClose={() => expand(false)}>
        <div className="ops-widget ops-timeline">{body}</div>
    </Panel> : body;
}

export default function FaultTimeline({ config = {}, width, height, designMode, initialTime }) {
    const settings = timelineConfig(config);
    const scope = timelineScope(settings);
    const [center, setCenter] = useState(initialTime || null);
    const [draft, setDraft] = useState(formatHistoryRequestTime(initialTime || Date.now()).replace(' ', 'T'));
    const [minutes, setMinutes] = useState(null);
    const [invalid, setInvalid] = useState(false);
    const span = minutes || settings.minutes;
    const key = !designMode && !scope.issue && JSON.stringify([scope, center, span]);
    const query = useQuery(key, active => {
        const now = Date.now(), range = timelineRange(center || now, span, now);
        if (!range) throw new Error('invalidScope');
        return loadTimeline(scope, range, request, active);
    }, center ? 0 : 60000);
    const submit = () => {
        const value = stamp(draft);
        if (!timelineRange(value, span, Date.now())) { setInvalid(true); return; }
        setInvalid(false);
        if (value === center) query.refresh();
        setCenter(value);
    };
    return <div className="ops ops-widget ops-timeline" style={{ width, height }}>
        <div className="ops-title"><strong>{settings.title || o('faultTimeline')}</strong>
            <div className="ops-row">
                {designMode && <small>{o('sample')}</small>}
                <button type="button" aria-pressed={!center} onClick={() => {
                    setCenter(null); setInvalid(false); if (!center) query.refresh();
                }}>{o('follow')}</button>
            </div>
        </div>
        <div className="ops-row">
            <input type="datetime-local" step="1" aria-label={o('center')} value={draft} onChange={e => setDraft(e.target.value)} />
            <select value={span} aria-label={o('timeLimit')} onChange={e => setMinutes(Number(e.target.value))}>
                {Array.from(new Set([5, 15, 30, 60, span])).sort((a,b) => a-b).map(n =>
                    <option key={n} value={n}>{o('around')} {n} {o('minutes')}</option>)}
            </select>
            <button type="button" disabled={query.loading} onClick={submit}>{o('load')}</button>
        </div>
        {invalid && <div className="ops-warning">{o('invalidScope')}</div>}
        {scope.issue && <div className="ops-message">{o(scope.issue)}</div>}
        {designMode && <div className="ops-events">
            {['received','transition','confirmed','recovered'].map((kind,i) => <div key={i} className="ops-event">
                <time>09:41:0{i+1}</time><b style={{ color: hues[kind] }}>{o(kind)}</b>
                <span>{i === 1 ? 'QF-01 · 1 → 0' : 'UPS-01'}</span>
            </div>)}
        </div>}
        <Status query={query} />
        {query.data && <TimelineResult data={query.data} key={key} width={width} inDialog={!!initialTime} center={center}
            onCenter={time => {
                setInvalid(false);
                setDraft(formatHistoryRequestTime(time).replace(' ', 'T'));
                if (time === center) query.refresh();
                setCenter(time);
            }} />}
    </div>;
}
