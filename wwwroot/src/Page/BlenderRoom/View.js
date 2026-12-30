import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';
import { bindingsByObject, configOf, loadModel } from './model';
import { alarmColor, combineNodes, objectColor, primary, STATUS, typeLabel } from './samples';
import { createStage } from './scene';
import './room.css';

const tx = key => t('blenderRoom.' + key);
const ERRORS = ['badPath', 'tooLarge', 'invalidGlb', 'external', 'compression', 'duplicate',
    'nested', 'noNodes', 'fetchFailed', 'siteTooLarge', 'emptyNode', 'version'];
export const loadError = e => tx(ERRORS.includes(e && e.message) ? e.message : 'fetchFailed');
const iconPaths = {
    box: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
    list: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
    home: 'M3 9V4h5M16 4h5v5M3 15v5h5M16 20h5v-5M8 10l4-2.5 4 2.5v4l-4 2.5L8 14z',
    top: 'M3 4h18v16H3zM6 7h4v10H6zM14 7h4v10h-4z',
    tags: 'M3 4h9l9 9-8 8-10-9zM7 8h1',
    plus: 'M5 12h14M12 5v14', minus: 'M5 12h14', close: 'M6 6l12 12M6 18L18 6',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
    focus: 'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0M12 2v5M12 17v5M2 12h5M17 12h5',
    chevron: 'M9 6l6 6-6 6', alert: 'M12 3L2 21h20L12 3zM12 9v4M12 17v.1',
    back: 'M20 12H4M11 5l-7 7 7 7'
};
export const Icon = ({ name, size = 17 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={iconPaths[name]} />
    </svg>
);
function Tool({ icon, text, action, active, disabled }) {
    return <button type="button" title={text} aria-label={text} onClick={action}
        className={'br-tool' + (active ? ' is-on' : '')} disabled={disabled}><Icon name={icon} /></button>;
}
function Detail({ item, close, locate, demo }) {
    return <section className="br-sheet br-detail" data-testid="room-detail">
        <header><b>{item.uid}</b><Tool icon="focus" text={tx('locate')} action={locate} />
            <Tool icon="close" text={tx('close')} action={close} /></header>
        <div className="br-scroll">
            <div className="br-item-name">{item.name}</div>
            <div className="br-meta"><i style={{ background: objectColor(item) }} />
                <span data-br-state={item.status} style={{ color: objectColor(item) }}>{tx(item.status)}</span>
                <span>{typeLabel(item.type)}</span></div>
            {item.id && <div className="br-secondary">{item.host || (demo ? tx('demo') : tx('local'))} · ID {item.id}</div>}
            {item.invalid && <div className="br-message">{tx('conflictBinding')}</div>}
            {item.alarms.map((alarm, i) => <div key={i} className="br-alert" style={{ '--alarm': alarmColor(alarm.level) }}>
                <b><Icon name="alert" size={14} />{tx('alarm')} L{alarm.level}</b>
                <div>{alarm.text}</div>{alarm.time && <small>{alarm.time}</small>}
            </div>)}
            {item.alarmMissing && <div className="br-message">{tx('alarmMissing')}</div>}
            <h4>{demo ? tx('demoPoints') : tx('livePoints')}</h4>
            {item.points.map((pt, i) => <div key={i} className="br-reading">
                <span title={pt.name}>{pt.name}{pt.cmdtype && <small> · {pt.cmdtype}</small>}</span>
                <strong>{pt.value == null ? '\u2014' : pt.value}
                    {!!pt.unit && pt.value != null && <small> {pt.unit}</small>}</strong>
                {pt.reason && pt.reason !== 'offline' && <em>{t('connection.' + pt.reason)}</em>}
            </div>)}
            {!item.points.length && <p>{item.id ? tx('noPoints') : tx('noBinding')}</p>}
        </div>
    </section>;
}
function IndexPanel({ items, filter, close, choose }) {
    const [query, setQuery] = useState('');
    const visible = items.filter(item => (filter === 'all' || (filter === 'alarm' ? item.alarms.length : item.status === filter))
        && [item.uid, item.id, item.name, item.host, typeLabel(item.type)].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
    return <section className="br-sheet br-index" data-testid="room-index">
        <header><b>{filter === 'all' ? tx('devices') : tx(filter)} · {visible.length}</b>
            <Tool icon="close" text={tx('close')} action={close} /></header>
        <label className="br-search"><Icon name="search" size={15} />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={tx('search')} aria-label={tx('search')} /></label>
        <div className="br-scroll">
            {visible.map(item => <button type="button" className="br-line" key={item.uid} onClick={() => choose(item.uid)}
                data-locate={item.uid} title={item.name}>
                <i style={{ background: objectColor(item) }} /><span><b>{item.uid}</b><small>{item.name}</small></span>
                <strong data-br-state={item.status} style={{ color: objectColor(item) }}>{primary(item)}</strong><Icon name="chevron" size={14} />
            </button>)}
            {!visible.length && <p>{tx('empty')}</p>}
        </div>
    </section>;
}

function placeLabels(parent, positions) {
    if (!parent) return;
    const w = parent.clientWidth, h = parent.clientHeight;
    const byId = new Map(positions.map(p => [p.uid, p]));
    const used = [];
    for (const button of parent.children) {
        const p = byId.get(button.dataset.uid);
        const width = button.offsetWidth;
        const height = button.offsetHeight;
        let show = p && p.visible;
        if (show) {
            const x = Math.min(w - width - 4, Math.max(4, p.x - width / 2));
            const y = p.y - height - 13;
            const overlaps = used.some(rect => x < rect.x + rect.width + 3 && x + width + 3 > rect.x
                && y < rect.y + rect.height + 5 && y + height + 5 > rect.y);
            show = !overlaps && y >= 0 && y + height <= h - 2;
            if (show) {
                button.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
                used.push({ x, y, width, height });
            }
        }
        button.style.visibility = show ? 'visible' : 'hidden';
    }
}

const RoomView = forwardRef(function RoomView({
    attrs, width, height, design = false, editing = false, bundled, onCatalog, onLocation, onItems, editorSelection
}, ref) {
    const config = configOf(attrs);
    const { kind, name, bytes } = config.model;
    const demo = config.source === 'demo';
    const [nodes, setNodes] = useState([]);
    const [uid, setUid] = useState('');
    const [mode, setMode] = useState('loading');
    const [error, setError] = useState('');
    const [tagMode, setTagMode] = useState(config.tags);
    const [tick, setTick] = useState(0);
    const [filter, setFilter] = useState('');
    const [retry, setRetry] = useState(0);
    const canvas = useRef(null);
    const labels = useRef(null);
    const stage = useRef(null);
    const latest = useRef({});
    const selected = editing ? editorSelection : uid;
    const compact = width < 690 || height < 340;
    const mini = width < 460 || height < 250;
    const { dataKey, roomSamples } = attrs;
    const items = useMemo(() => combineNodes(nodes, { dataKey, roomSamples }, demo, tick, design || editing),
        [nodes, dataKey, roomSamples, demo, tick, design, editing]);
    const missing = useMemo(() => {
        if (demo || !nodes.length) return [];
        const ids = new Set(nodes.map(n => n.uid));
        return Array.from(bindingsByObject(dataKey).keys()).filter(id => !ids.has(id));
    }, [nodes, dataKey, demo]);
    const chosen = items.find(it => it.uid === selected);
    const choose = id => {
        if (design) return;
        setFilter('');
        setUid(id);
        if (onLocation) onLocation(id);
        if (stage.current) stage.current.focus(id, editing || width < 460 ? 0 : Math.min(278, width * .4));
    };
    const reset = (top = false) => {
        setUid('');
        setFilter('');
        if (stage.current) stage.current.home(top);
        if (onLocation && !editing) onLocation('');
    };
    latest.current = { choose, onCatalog, onItems };
    useImperativeHandle(ref, () => ({ locate: choose, reset, open: status => { setUid(''); setFilter(status); } }));
    useEffect(() => { setTagMode(config.tags); }, [config.tags]);
    useEffect(() => {
        if (!demo || design || editing) return undefined;
        const timer = setInterval(() => { if (!document.hidden) setTick(n => n + 1); }, 5000);
        return () => clearInterval(timer);
    }, [demo, editing, design]);
    useEffect(() => {
        const stop = new AbortController();
        let disposed = false;
        setNodes([]); setMode('loading'); setUid(''); setFilter(''); setError('');
        if (latest.current.onCatalog) latest.current.onCatalog([]);
        const failed = e => {
            if (disposed) return;
            setMode('error'); setError(loadError(e));
            if (latest.current.onCatalog) latest.current.onCatalog([]);
        };
        const load = async () => {
            if (config.version !== 1) throw new Error('version');
            const asset = await loadModel({ kind, name, bytes }, stop.signal, bundled);
            if (disposed) return;
            const done = fallback => {
                if (disposed) return;
                setNodes(asset.manifest); setMode(fallback ? 'fallback' : 'ready');
                if (latest.current.onCatalog) latest.current.onCatalog(asset.manifest);
            };
            stage.current = createStage(canvas.current, asset, {
                interactive: !design, select: id => latest.current.choose(id),
                ready: () => done(false), fallback: () => done(true), fail: failed,
                project: positions => placeLabels(labels.current, positions)
            });
        };
        load().catch(failed);
        return () => {
            disposed = true;
            stop.abort();
            if (stage.current) stage.current.dispose();
            stage.current = null;
        };
    }, [config.version, kind, name, bytes, bundled, design, retry]);
    useEffect(() => {
        if (stage.current && mode === 'ready') stage.current.paint(items, selected);
        if (latest.current.onItems) latest.current.onItems(items);
    }, [items, selected, tagMode, mode]);
    const open = key => {
        setUid('');
        setFilter(key === filter ? '' : key);
        if (uid && stage.current) stage.current.home();
    };
    const counts = { all: items.length };
    const statuses = (design || editing) && !demo ? ['bound', 'free'] : STATUS;
    statuses.forEach(key => {
        counts[key] = items.filter(it => key === 'alarm' ? it.alarms.length > 0 : it.status === key).length;
    });
    const labelsForView = items.filter(item => item.uid === selected || (tagMode !== 'off'
        && (['alarm', 'offline'].includes(item.status) || tagMode === 'points')))
        .sort((a, b) => Number(b.uid === selected) - Number(a.uid === selected)
            || b.alarms.length - a.alarms.length || Number(b.status === 'offline') - Number(a.status === 'offline'));
    return <div className={['br-room', mini ? 'br-mini' : '', compact ? 'br-compact' : '',
        editing ? 'br-editing' : '', design ? 'br-design' : '', config.background === 'clear' ? 'br-clear' : ''].join(' ')}
        style={{ width, height }} data-testid="room-view" data-state={mode}
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); reset(); } }}
        onDoubleClick={e => e.stopPropagation()}>
        <div className="br-head">
            <div className="br-title">
                <Icon name="box" size={21} /><b>{config.title || tx('roomName')}</b>
                {demo && <em>{tx('demo')}</em>}
            </div>
            {config.summary && !!items.length && <div className="br-counts">
                {['all', ...statuses].filter(k => counts[k] || k === 'all').map(k =>
                    <button type="button" data-status={k} key={k} onClick={() => open(k)} title={tx(k)}
                        className={filter === k ? 'active' : ''}>
                        {k !== 'all' && <i />}<span>{tx(k)}</span><b>{counts[k]}</b>
                    </button>)}
            </div>}
            <Tool icon="list" text={tx('devices')} active={!!filter} action={() => open('all')} />
        </div>
        <div className="br-stage">
            <div ref={canvas} className="br-canvas" />
            {mode === 'loading' && <div className="br-center"><i className="br-spinner" />{tx('loading')}</div>}
            {mode === 'error' && <div className="br-center"><Icon name="alert" size={24} />
                <div>{error}</div><button type="button" onClick={() => setRetry(i => i + 1)}>{tx('retry')}</button></div>}
            {mode === 'fallback' && <div className="br-fallback">
                <p>{tx('fallback')}</p>
                <div>{items.map(it => <button type="button" key={it.uid} onClick={() => choose(it.uid)}
                    style={{ borderColor: objectColor(it) }}><b>{it.uid}</b><span>{primary(it)}</span></button>)}</div>
            </div>}
            <div ref={labels} className="br-tags">
                {mode === 'ready' && labelsForView.map(it => <button type="button" key={it.uid} data-uid={it.uid}
                    style={{ '--mark': it.uid === selected ? '#41dbff' : objectColor(it) }}
                    title={it.name} onClick={() => choose(it.uid)}>
                    <i />{it.uid}{!mini && <span>{primary(it)}</span>}
                </button>)}
            </div>
        </div>
        {mode === 'ready' && <div className="br-foot">
            <div className="br-tools">
                <Tool icon="home" text={tx('reset')} action={() => reset()} />
                <Tool icon="top" text={tx('top')} action={() => reset(true)} />
                {!mini && <><Tool icon="plus" text={tx('in')} action={() => stage.current.zoom(1.25)} />
                    <Tool icon="minus" text={tx('out')} action={() => stage.current.zoom(.8)} /></>}
                <Tool icon="tags" active={tagMode === 'points'} text={tx('tags') + ' · ' + tx(tagMode)}
                    action={() => setTagMode(tagMode === 'alerts' ? 'points' : tagMode === 'points' ? 'off' : 'alerts')} />
            </div>
            {!compact && !chosen && !filter && <span className="br-hint">{design ? tx('dblClick') : tx('hint')}</span>}
        </div>}
        {!editing && (missing.length > 0 || (!design && items.some(i => i.alarmMissing))) &&
            <div className="br-alarm-missing">
                {!!missing.length && <div title={missing.join(', ')}>{tx('orphan')} · {missing.slice(0, 3).join(', ')}
                    {missing.length > 3 && ' +' + (missing.length - 3)}</div>}
                {!design && items.some(i => i.alarmMissing) && <div>{tx('alarmMissing')}</div>}
            </div>}
        {filter && <IndexPanel key={filter} items={items} filter={filter} close={() => setFilter('')} choose={choose} />}
        {!editing && chosen && !filter && <Detail item={chosen} demo={demo} close={() => reset()} locate={() => choose(chosen.uid)} />}
    </div>;
});
export default RoomView;
