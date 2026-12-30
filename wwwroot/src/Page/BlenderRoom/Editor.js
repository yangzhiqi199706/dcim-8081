import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { normalizeDataSourceHost } from '../../Assets/dataSource';
import httpsend from '../../Assets/httpsend';
import { t } from '../../i18n';
import { buildSinglePointBinding, extractPointsFromDeviceAndCommands, loadPickerDevices } from '../PointBindPicker';
import { bindingKey, bindingsByObject, clean, configOf, DEFAULTS, inlineFromBytes, INLINE_LIMIT,
    list, POINT_LIMIT, replaceBinding, sitePath, validateRoom } from './model';
import RoomView, { Icon, loadError } from './View';
import { typeLabel } from './samples';
import './editor.css';

const tx = k => t('blenderRoom.' + k);
const pointKey = pt => clean(pt.name) + (pt.cmdtype ? ' · ' + pt.cmdtype : '');
const describe = item => item.uid + '  /  ' + typeLabel(item.type);
const labelDevice = d => clean(d.DeviceName || d.name) + '  (#' + d.id + ')';
const search = (str, term) => str.toLowerCase().includes(term.trim().toLowerCase());

export function RoomSummary({ attrs, disabled, onEdit }) {
    const conf = configOf(attrs);
    const count = bindingsByObject(attrs.dataKey).size;
    return <div className="br-summary">
        <strong><Icon name="box" />{tx('title')}</strong>
        <span title={conf.model.name}>{conf.model.name}</span>
        <span>{conf.source === 'demo' ? tx('demo') : tx('bound') + ' · ' + count}</span>
        <button type="button" disabled={disabled || conf.version !== 1} onClick={onEdit}
            title={disabled ? tx('noEdit') : tx('edit')}>{tx('edit')}</button>
    </div>;
}

export function pickerPoints(device, commands) {
    const normalized = list(commands).filter(Boolean).map(row => ({
        ...row, LastReceiveData: row.LastReceiveData || row.Data,
        CommandType: clean(row.CommandType == null ? row.cmdType : row.CommandType)
    }));
    const source = { ...device, DeviceLastDataArr: list(device.DeviceLastDataArr).filter(Boolean)
        .map(entry => ({ ...entry, data: entry.data || entry.Data,
            cmdType: clean(entry.cmdType == null ? entry.CmdType : entry.cmdType) || clean(entry.CommandType) })) };
    const merged = extractPointsFromDeviceAndCommands(source, normalized);
    const withCmd = new Set(merged.filter(pt => pt.cmdtype).map(pt => pt.name));
    return merged.filter(pt => pt.cmdtype || !withCmd.has(pt.name)).map(pt => {
        const match = clean(pt.sampleValue).match(/^(.+?)\(([^()]{1,20})\)$/);
        return { ...pt, roomUnit: match ? match[2] : '' };
    });
}

function BindPanel({ uid, rows, onChange, globalHost }) {
    const bound = useMemo(() => bindingsByObject(rows).get(uid) || [], [rows, uid]);
    const first = bound[0];
    const [inputHost, setInputHost] = useState(clean(globalHost || (first && first.sourceHost)));
    const [host, setHost] = useState(clean(globalHost || (first && first.sourceHost)));
    const [refresh, request] = useState(0);
    const [problem, setProblem] = useState('');
    const [devices, setDevices] = useState(null);
    const [points, setPoints] = useState(null);
    const [deviceSearch, setDeviceSearch] = useState('');
    const [pointSearch, setPointSearch] = useState('');
    const sourceMatches = first && (globalHost || clean(first.sourceHost) === host);
    const deviceId = sourceMatches ? clean(first.key) : '';
    const device = list(devices).find(d => clean(d.id) === deviceId);
    const chosen = bound.filter(pt => pt.name);
    const linked = new Set(chosen.map(bindingKey));
    const fetchSource = () => {
        try {
            const next = normalizeDataSourceHost(inputHost) || globalHost || '';
            setHost(next); setInputHost(next); setProblem('');
            request(v => v + 1);
        } catch (error) { setProblem(tx('invalidHost')); }
    };
    useEffect(() => {
        let alive = true;
        setDevices(null); setDeviceSearch('');
        loadPickerDevices(host, refresh > 0).then(data => {
            if (alive) setDevices(list(data).filter(d => d && clean(d.id)));
        }).catch(() => { if (alive) setDevices([]); });
        return () => { alive = false; };
    }, [host, refresh]);
    useEffect(() => {
        if (!device) { setPoints([]); return undefined; }
        let alive = true;
        setPointSearch(''); setPoints(null);
        const apply = data => {
            if (!alive) return;
            setPoints(pickerPoints(device, data));
        };
        httpsend.getDataFrom(host, 'GetDevCommandListKey',
            { ComboBox: 'all', DevIDs: String(device.id) }, { timeout: 15000 })
            .then(res => apply(list(res && res.data).filter(r =>
                r && clean(r.DevID != null ? r.DevID : r.DevId) === clean(device.id))))
            .catch(() => apply([]));
        return () => { alive = false; };
    }, [device, host, refresh]);
    const bind = (dev, picked) => {
        if (!dev) { onChange(replaceBinding(rows, uid, null)); return; }
        const entry = buildSinglePointBinding(dev, {}, host);
        onChange(replaceBinding(rows, uid, { id: entry.key, name: entry.devName, src: entry.src, linkMode: entry.type }, picked, host));
    };
    const toggle = pt => {
        const key = bindingKey(pt);
        bind(device, linked.has(key) ? chosen.filter(p => bindingKey(p) !== key) : chosen.concat([pt]));
    };
    const active = list(devices).filter(d => clean(d.id) === deviceId || search(labelDevice(d), deviceSearch));
    return <>
        <div className="br-prop">
            <label htmlFor="br-host">{tx('server')}</label>
            <div className="br-hstack">
                <input id="br-host" type="text" value={inputHost} placeholder={tx('defaultHost')} title={tx('hostHint')}
                    readOnly={!!globalHost} onChange={e => setInputHost(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') fetchSource(); }} />
                <button type="button" className="br-small" onClick={fetchSource}>{clean(inputHost) !== host ? tx('switch') : tx('refresh')}</button>
            </div>
            {problem && <p className="br-warn">{problem}</p>}
        </div>
        <div className="br-prop">
            <div className="br-hstack">
                <label htmlFor="br-device">{tx('catalog')}</label>
                {first && <button type="button" className="br-small" onClick={() => bind(null)}>{tx('unbind')}</button>}
            </div>
            <input aria-label={tx('search')} value={deviceSearch} placeholder={tx('search')} onChange={e => setDeviceSearch(e.target.value)} />
            <select id="br-device" value={deviceId} disabled={!uid || !devices || !!problem || clean(inputHost) !== host}
                onChange={e => { const target = devices.find(d => clean(d.id) === e.target.value); if (target) bind(target, []); }}>
                <option value="" disabled>{devices ? tx('pick') : tx('reading')}</option>
                {deviceId && !device && <option value={deviceId}>{first.devName} (#{deviceId})</option>}
                {active.map(d => <option key={d.id} value={clean(d.id)}>{labelDevice(d)}</option>)}
            </select>
            {!device && devices && !devices.length && <p className="br-warn">{tx('unavailable')}</p>}
            {first && !sourceMatches && <p className="br-warn">{tx('sourceChanged')}</p>}
            {devices && deviceId && !device && <p className="br-warn">{tx('missing')}</p>}
        </div>
        {!!chosen.length && <div className="br-prop">
            <label>{tx('selected')} · {chosen.length}/{POINT_LIMIT}</label>
            <div className="br-chips">
                {chosen.map((pt, index) => <button type="button" key={bindingKey(pt)}
                    title={tx('first')} disabled={!device} data-primary={index === 0}
                    onClick={() => bind(device, [pt, ...chosen.filter(p => p !== pt)])}>{index === 0 && <Icon name="tags" size={12} />}{pointKey(pt)}</button>)}
            </div>
        </div>}
        {device && <div className="br-prop br-metric-picker">
            <label>{tx('lastReading')}</label>
            <p>{tx('deviceHint')}</p>
            <input value={pointSearch} aria-label={tx('searchPoint')} onChange={e => setPointSearch(e.target.value)} placeholder={tx('searchPoint')} />
            {points == null && <p>{tx('reading')}</p>}
            {points && !points.length && <p className="br-warn">{tx('nothing')}</p>}
            {list(points).filter(pt => search(pointKey(pt), pointSearch)).map(pt =>
                <label key={bindingKey(pt)} title={pointKey(pt)}>
                    <input type="checkbox" checked={linked.has(bindingKey(pt))} onChange={() => toggle(pt)}
                        disabled={!linked.has(bindingKey(pt)) && linked.size >= POINT_LIMIT} />
                    <span>{pointKey(pt)}</span><small>{pt.sampleValue}</small>
                </label>)}
        </div>}
    </>;
}

function ModelPanel({ config, change, hasBindings }) {
    const [path, setPath] = useState(config.model.kind === 'site' ? config.model.name : '');
    const [error, setError] = useState('');
    const file = useRef(null);
    const update = model => {
        setError('');
        change({ model, source: 'live' });
    };
    const importFile = async event => {
        const input = event.target;
        const selected = input.files && input.files[0];
        input.value = '';
        if (!selected) return;
        try {
            if (selected.size > INLINE_LIMIT) throw new Error('tooLarge');
            update(inlineFromBytes(await selected.arrayBuffer(), selected.name));
        } catch (err) { setError(loadError(err)); }
    };
    return <>
        <div className="br-prop">
            <label htmlFor="br-name">{tx('heading')}</label>
            <input id="br-name" value={config.title} maxLength="48" placeholder={tx('roomName')} onChange={e => change({ title: e.target.value })} />
        </div>
        <div className="br-prop">
            <label>{tx('modelName')}</label>
            <div className="br-current">{config.model.name}</div>
            <div className="br-hstack">
                <input hidden type="file" accept=".glb" ref={file} onChange={importFile} />
                <button type="button" className="br-small" onClick={() => file.current.click()}>{tx('file')}</button>
                <button type="button" className="br-small" disabled={config.model.kind === 'sample'} onClick={() => update(DEFAULTS.model)}>{tx('sample')}</button>
            </div>
            <label htmlFor="br-path">{tx('site')}</label>
            <div className="br-hstack">
                <input id="br-path" placeholder={tx('path')} value={path} onChange={e => setPath(e.target.value)} />
                <button type="button" className="br-small" onClick={() => {
                    try { sitePath(path); update({ kind: 'site', name: clean(path) }); }
                    catch (e) { setError(loadError(e)); }
                }}>{tx('loadModel')}</button>
            </div>
            {error && <p className="br-warn">{error}</p>}
            <p>{tx('modelHint')}</p><p>{tx('nodeHint')}</p>
            {hasBindings && <p className="br-warn">{tx('replaceWarn')}</p>}
        </div>
        <div className="br-prop">
            <label htmlFor="br-tags">{tx('labels')}</label>
            <select id="br-tags" value={config.tags} onChange={e => change({ tags: e.target.value })}>
                {['alerts', 'points', 'off'].map(value => <option value={value} key={value}>{tx(value)}</option>)}
            </select>
            <label><input type="checkbox" checked={config.summary !== false} onChange={e => change({ summary: e.target.checked })} />{tx('summary')}</label>
            <label><input type="checkbox" checked={config.background === 'clear'} onChange={e => change({ background: e.target.checked ? 'clear' : 'night' })} />{tx('clear')}</label>
        </div>
    </>;
}

export default function RoomEditor({ initial, onClose, onApply, globalHost = '' }) {
    const [config, setConfig] = useState(() => configOf(initial));
    const [rows, setRows] = useState(() => list(initial.dataKey));
    const [tab, setTab] = useState('live');
    const [catalog, setCatalog] = useState([]);
    const [uid, setUid] = useState('');
    const [issue, setIssue] = useState('');
    const [size, resize] = useState([0, 0]);
    const main = useRef(null), room = useRef(null);
    const demo = config.source === 'demo';
    const current = catalog.some(n => n.uid === uid) ? uid : (catalog[0] && catalog[0].uid) || '';
    const map = bindingsByObject(rows);
    const lost = Array.from(map.keys()).filter(id => !catalog.some(n => n.uid === id));
    const attrs = { blenderRoom: config, dataKey: demo ? [] : rows };
    const invalid = validateRoom({ moduleJson: { attrs, children: [{ className: 'blenderRoom' }] } }) === 'invalid-data-binding';
    const change = patch => setConfig(c => ({ ...c, ...patch }));
    const toDemo = () => {
        if (rows.length && !window.confirm(tx('demoReset'))) return;
        setRows([]);
        change({ source: 'demo' });
    };
    useLayoutEffect(() => {
        const update = () => resize([main.current.clientWidth, main.current.clientHeight]);
        const observer = new ResizeObserver(update);
        observer.observe(main.current); update();
        return () => observer.disconnect();
    }, []);
    return createPortal(<div className="br-backdrop" onKeyDown={e => e.stopPropagation()}>
        <div className="br-modal" role="dialog" aria-label={tx('edit')} aria-modal="true">
            <header><Icon name="box" size={22}/><b>{tx('edit')}</b>
                <button type="button" aria-label={tx('close')} onClick={onClose}><Icon name="close" size={22}/></button></header>
            <div className="br-editor-body">
                <div className="br-editor-stage" ref={main}>
                    {!!size[0] && <RoomView editing ref={room} attrs={attrs} width={size[0]} height={size[1]}
                        onCatalog={setCatalog} editorSelection={uid} onLocation={setUid} />}
                </div>
                <aside>
                    <nav>{['live', 'model'].map(key => <button type="button" key={key}
                        className={tab === key ? 'selected' : ''} onClick={() => setTab(key)}>{tx(key)}</button>)}</nav>
                    <div className="br-panel-scroll">
                        {tab === 'model' ? <ModelPanel config={config} change={change} hasBindings={!!rows.length} /> : <>
                            <div className="br-prop">
                                <label>{tx('source')}</label>
                                <div className="br-modes">
                                    <button type="button" disabled={config.model.kind !== 'sample'} className={demo ? 'selected' : ''}
                                        onClick={toDemo}>{tx('demo')}</button>
                                    <button type="button" className={!demo ? 'selected' : ''} onClick={() => change({ source: 'live' })}>{tx('live')}</button>
                                </div>
                                {demo && <p className="br-warn">{tx('demoHint')}</p>}
                            </div>
                            <div className="br-prop">
                                <label htmlFor="br-object">{tx('object')} · {catalog.length}</label>
                                <div className="br-hstack">
                                    <select id="br-object" value={current} onChange={e => room.current.locate(e.target.value)}>
                                        {catalog.map(n => <option value={n.uid} key={n.uid}>{describe(n)}{map.has(n.uid) ? '  \u2713' : ''}</option>)}
                                    </select>
                                    <button type="button" aria-label={tx('locate')} className="br-small"
                                        disabled={!current} onClick={() => room.current.locate(current)}><Icon name="focus" /></button>
                                </div>
                                <p>{tx('bindHint')}</p>
                            </div>
                            {!demo && current && <BindPanel key={current} uid={current} rows={rows} onChange={setRows} globalHost={globalHost} />}
                        </>}
                        {catalog.length > 0 && lost.length > 0 && <div className="br-prop">
                            <p className="br-warn">{tx('orphan')} · {lost.join(', ')}</p>
                            <button type="button" className="br-small" onClick={() => setRows(rows.filter(b => !lost.includes(b.roomUid)))}>{tx('removeLost')}</button>
                        </div>}
                    </div>
                </aside>
            </div>
            <footer>
                <span className={issue || invalid ? 'br-warn' : ''}>{issue || (invalid ? tx('conflictBinding') :
                    (demo ? tx('demo') : tx('bound') + ' ' + (map.size - lost.length) + ' / ' + catalog.length + '　' + tx('saved')))}</span>
                <button type="button" onClick={onClose}>{tx('cancel')}</button>
                <button type="button" className="br-apply" disabled={invalid || !catalog.length || !!lost.length}
                    onClick={() => { if (!onApply(attrs)) setIssue(tx('conflict')); }}>{tx('apply')}</button>
            </footer>
        </div>
    </div>, document.body);
}
