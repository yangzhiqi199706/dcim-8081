import React, { useEffect, useMemo, useState } from 'react';
import httpsend from '../Assets/httpsend';
import { t } from '../i18n';
import { bubbleStyle, eventLabel, bubbleOptions, bindingId, clean } from './bubble';
import './bubble.css';

const text = key => t('bubble.' + key);
const notify = (id, alarm) => window.dispatchEvent(new CustomEvent('vi-bubble-preview', { detail: { id, alarm } }));

const pageSize = 30;

export function BubbleChoices({ options, draft, change, mode }) {
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const selected = new Set(draft.map(bindingId));
    const rows = useMemo(() => {
        const unique = new Map();
        options.forEach(binding => {
            const id = bindingId(binding);
            const label = eventLabel(binding);
            const number = binding.eventskey || binding.deveventskey;
            const match = [label, binding.eventsdevkey, number].join(' ').toLowerCase();
            unique.set(id, { id, binding, label, number, match });
        });
        return Array.from(unique.values());
    }, [options]);
    const words = search.trim().toLowerCase().split(/\s+/);
    const matches = rows.filter(row => words.every(word => row.match.includes(word)));
    const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
    const current = Math.min(page, last);
    function toggle(binding) {
        const id = bindingId(binding);
        change(previous => previous.some(b => bindingId(b) === id)
            ? previous.filter(b => bindingId(b) !== id) : [...previous, binding]);
    }
    return <div className="vi-event-picker">
        <input type="search" aria-label={text('search')} placeholder={text('search')} value={search}
            onChange={e => { setSearch(e.target.value); setPage(0); }} />
        <div className="vi-event-pages">
            <small>{text(mode)} · {matches.length}</small>
            {last > 0 && <>
                <button type="button" disabled={!current} aria-label={text('prev')} onClick={() => setPage(current - 1)}>‹</button>
                <small>{current + 1} / {last + 1}</small>
                <button type="button" disabled={current === last} aria-label={text('next')} onClick={() => setPage(current + 1)}>›</button>
            </>}
        </div>
        <div className="vi-event-options" key={current + ':' + search}>
            {!matches.length && <small>{text('noMatch')}</small>}
            {matches.slice(current * pageSize, (current + 1) * pageSize).map(row =>
                <button type="button" key={row.id} aria-pressed={selected.has(row.id)}
                    onClick={() => toggle(row.binding)}>
                    <span>{row.label}</span><small>#{row.number}</small>
                </button>)}
        </div>
        {!!draft.length && <div className="vi-event-picked">
            <small>{text('picked')} · {draft.length}</small>
            {draft.map((b,i) => <button key={bindingId(b) + ':' + i} type="button"
                onClick={() => toggle(b)}>{eventLabel(b)} ×</button>)}
        </div>}
    </div>;
}

// A malformed option must never unmount the rest of the designer.
export class BubbleBindings extends React.Component {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error) { console.error('Bubble binding panel:', error); }
    render() {
        if (this.state.failed) return <div className="vi-bubble-controls">
            <small role="alert">{text('panelError')}</small>
            <button type="button" onClick={() => this.setState({ failed: false })}>{text('retry')}</button>
        </div>;
        const value = Array.isArray(this.props.value) ? this.props.value.filter(b => b && typeof b === 'object') : [];
        return <BindingPanel {...this.props} value={value} />;
    }
}

function BindingPanel({ value, host, useSlave, save }) {
    const [open, setOpen] = useState(false);
    const [names, setNames] = useState([]);
    const needsNames = value.some(b => !clean(b.eventsdevname || b.deviceName));
    useEffect(() => {
        if (!needsNames) return;
        let active = true;
        httpsend.getDataFrom(host, 'GetDeviceListKey', { ComboBox: 'all' }).then(r => {
            if (active && r && Array.isArray(r.data)) setNames(bubbleOptions(r.data, [], useSlave, host).device);
        }).catch(() => { /* Fall back to the saved device ID. */ });
        return () => { active = false; };
    }, [host, needsNames, useSlave]);
    const enrich = b => {
        if (clean(b.eventsdevname || b.deviceName)) return b;
        const matches = names.filter(d => d.deveventskey === clean(b.eventsdevkey || b.deveventskey)
            && (!clean(b.src).includes('@') || b.src === d.src));
        if (matches.length !== 1) return b;
        return { ...b, [b.eventskey ? 'eventsdevname' : 'deviceName']: matches[0].deviceName };
    };
    const [mode, setMode] = useState('device');
    const [draft, setDraft] = useState([]);
    const [options, setOptions] = useState({ device: [], event: [] });
    const [status, setStatus] = useState('');
    useEffect(() => {
        if (!open) return;
        let active = true;
        setStatus('loading');
        setOptions({ device: [], event: [] });
        const fetchList = async key => {
            const r = await httpsend.getDataFrom(host, key, { ComboBox: 'all' });
            if (!r || !Array.isArray(r.data) || (r.code && Number(r.code) !== 100)) throw Error(key);
            return r.data;
        };
        Promise.all([fetchList('GetDeviceListKey'), mode === 'event' ? fetchList('GetEventListKey') : []])
            .then(([devices, events]) => {
                if (!active) return;
                setOptions(bubbleOptions(devices, events, useSlave, host));
                setStatus('');
            }).catch(() => { if (active) setStatus('failed'); });
        return () => { active = false; };
    }, [open, mode, host, useSlave]);
    function choose(next) {
        if (open && mode === next) return;
        setStatus('loading');
        setMode(next);
        setDraft(value.filter(b => Boolean(clean(b.eventskey)) === (next === 'event')));
        setOpen(true);
    }
    const invalid = (open ? draft : value).some(b => !clean(b.deveventskey) && (!clean(b.eventskey) || !clean(b.eventsdevkey)));
    const choices = useMemo(() => new Map(options[mode].map(b => [bindingId(b), b])), [options, mode]);
    const selected = draft.map(b => choices.get(bindingId(b)) || enrich(b));
    return <div className="vi-bubble-controls">
        <div className="vi-bubble-bound">{value.length ? value.map((b,i) =>
            <div key={i}>{eventLabel(enrich(b))}</div>) : text('empty')}</div>
        {invalid && <small role="alert">{text('invalid')}</small>}
        {!open ? <div className="vi-bubble-actions">
            <button type="button" onClick={() => choose(value.some(b => b.eventskey) ? 'event' : 'device')}>{text('choose')}</button>
            {!!value.length && <button type="button" onClick={() => save([])}>{text('clear')}</button>}
        </div> : <>
            <div className="vi-bubble-actions">{['device','event'].map(k =>
                <button type="button" key={k} aria-pressed={k === mode} onClick={() => choose(k)}>{text(k)}</button>)}</div>
            {status === 'loading' && <small>{text('loading')}</small>}
            {!status && <BubbleChoices key={mode} mode={mode} options={options[mode]} draft={selected} change={setDraft} />}
            {status === 'failed' && <small role="alert">{text('failed')}</small>}
            <small>{text('any')}</small>
            <div className="vi-bubble-actions">
                <button type="button" disabled={!!status || invalid || !selected.length} onClick={() => {
                    save(selected.map(b => {
                        if (!b.eventskey) return b;
                        return { ...b, eventsdevname: clean(b.eventsdevname) || '#' + clean(b.eventsdevkey) };
                    }));
                    setOpen(false);
                }}>{text('apply')}</button>
                <button type="button" onClick={() => setOpen(false)}>{text('cancel')}</button>
            </div>
        </>}
    </div>;
}

export function BubbleStyle({ shapes, apply }) {
    const first = shapes[0];
    const id = first.id;
    const batch = shapes.length > 1;
    const [alarm, setAlarm] = useState(false);
    useEffect(() => () => notify(id, false), [id]);
    const values = shapes.map(s => bubbleStyle(s.moduleJson.children[0].attrs));
    const a = values[0];
    const mixed = k => values.some(v => v[k] !== a[k]);
    const label = k => text(k) + (mixed(k) ? ' *' : '');
    const control = (k, type, min, max, step = 1) => <label key={k}>{label(k)}
        {type === 'checkbox' ? <input type="checkbox" checked={!!a[k]} ref={node => { if (node) node.indeterminate = mixed(k); }}
            onChange={e => apply({ [k]: e.target.checked })} /> :
            type === 'color' ? <input type="color" value={a[k]} onChange={e => apply({ [k]: e.target.value })} /> :
            <input type="number" min={min} max={max} step={step} key={String(a[k]) + mixed(k)}
                defaultValue={mixed(k) ? '' : a[k]} placeholder="—"
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                onBlur={e => {
                    if (!e.target.value) { e.target.value = mixed(k) ? '' : a[k]; return; }
                    const v = Math.min(max, Math.max(min, Number(e.target.value)));
                    e.target.value = v;
                    if (mixed(k) || v !== a[k]) apply({ [k]: v });
                }} />}
    </label>;
    const select = (k, choices) => <label>{label(k)}
        <select value={mixed(k) ? '' : a[k]} onChange={e => {
            const value = e.target.value;
            apply({ [k]: value });
        }}>
            {mixed(k) && <option value="" disabled>—</option>}
            {choices.map(v => <option key={v} value={v}>{text(v)}</option>)}
        </select>
    </label>;
    const custom = !mixed('skin') && a.skin === 'custom';
    return <div className="vi-bubble-controls">
        {batch ? <small>{text('batch')}</small> : <div className="vi-bubble-actions">
            {[false,true].map(v => <button type="button" key={String(v)} aria-pressed={alarm === v}
                onClick={() => { setAlarm(v); notify(id, v); }}>{text(v ? 'previewAlarm' : 'previewNormal')}</button>)}
        </div>}
        {select('skin',['classic','custom'])}
        {!custom && <small>{text('hint')}</small>}
        {control('fontSize','number',8,128)}
        {control('bold','checkbox')}
        {custom && <>
            {select('tail',['bottom','top','left','right','none'])}
            {control('tailSize','number',0,50)}
            {control('radius','number',0,100)}
            {control('borderWidth','number',0,10)}
        </>}
        <strong>{text('normal')}</strong>
        {control('fill','color')}
        {custom && <>
            {control('background','color')}
            {control('border','color')}
            {control('opacityPercent','number',0,100)}
        </>}
        <strong>{text('alarm')}</strong>
        {control('alarmFill','color')}
        {custom && <>
            {control('alarmBackground','color')}
            {control('alarmBorder','color')}
            {control('alarmOpacityPercent','number',0,100)}
        </>}
        {control('pulse','checkbox')}
        {(a.pulse || mixed('pulse')) && control('period','number',0.5,10,0.1)}
    </div>;
}
