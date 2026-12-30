import React, { useEffect, useState } from 'react';
import { cabinetSession, loadCabinetCatalog, readCabinetSnapshot } from '../cabinetAssetsApi';
import { formatHistoryRequestTime } from '../dataDetailsHistory';
import { batchSize, checkCabinet, parseNeeds, readRackBatch, scopedCabinets, snapshotTtl } from './rackCapacity';
import { compact } from './values';
import { o, Panel, Status, Tabs, useQuery } from './shared';

const labelByField = { height:'rackHeight',weight:'rackWeight',power:'rackDemand',cooling:'rackCooling' };
const numberInput = (label, current, update, integer) => <label key={label}>
    <span>{o(label)}</span>
    <input type="number" min={integer ? 1 : 0} max={integer ? 1000 : undefined} step={integer ? 1 : 'any'}
        value={current || ''} onChange={event => update(event.target.value)} />
</label>;
const list = ['rackAll','rackPass','rackPending','rackRejected'];
const colors = { rackPass:'ops-good',rackPending:'ops-warning',rackRejected:'ops-error' };
const remaining = metric => metric ? compact(metric.remaining) : '--';

function RackDetail({ result, checks, change }) {
    const { power, weight, checkedAt, positions } = result;
    return <div className="ops-rack-detail">
        <div className="ops-title"><strong>{o('rackSlots')} · {positions.length}</strong>
            <small>{o('rackSampleTime')} {checkedAt ? formatHistoryRequestTime(checkedAt) : '--'}</small></div>
        {!!positions.length && <div className="ops-positions">
            {positions.map(p => <span key={p.start}>U{p.start}{p.end === p.start ? '' : '–U'+p.end}</span>)}
        </div>}
        {[power,weight].map((metric,i) => metric && <div key={i} className="ops-row">
            <b>{i ? 'kg' : 'kW'}</b>
            <span>{o('rackRated')} {compact(metric.total)}</span>
            <span>{o('rackUsed')} {compact(metric.occupied)}</span>
            <span>{o('rackHeld')} {compact(metric.reserved)}</span>
            <span>{o('rackRemaining')} {remaining(metric)}</span>
        </div>)}
        <div className="ops-title"><strong>{o('rackField')}</strong>
            <button type="button" onClick={() => change({})}>{o('rackClear')}</button></div>
        <div className="ops-rack-form">
            {numberInput('rackLive', checks.measured, measured => change({ ...checks,measured }))}
            {numberInput('rackCoolLeft',checks.cooling,cooling => change({ ...checks,cooling }))}
            <label><span>{o('rackFeed')}</span>
                <select value={checks.feed || ''} onChange={e => change({ ...checks,feed:e.target.value })}>
                    <option value="">{o('unknown')}</option>
                    <option value="yes">{o('rackYes')}</option><option value="no">{o('rackNo')}</option>
                </select>
            </label>
        </div>
        <small>{o('rackReviewNote')}</small>
    </div>;
}

function Results({ data, needs, refresh }) {
    const [opened, open] = useState('');
    const [checks, setChecks] = useState({});
    const [filter, setFilter] = useState('rackAll');
    const [expired, expire] = useState(false);
    useEffect(() => {
        const onChange = () => expire(true);
        const times = data.map(d=>d.snapshot && d.snapshot.checkedAt).filter(Number.isFinite);
        const delay = times.length ? Math.max(0,Math.min(...times) + snapshotTtl - Date.now()) : snapshotTtl;
        const timer = setTimeout(onChange,delay);
        window.addEventListener('cabinet-assets-changed',onChange);
        return () => { clearTimeout(timer); window.removeEventListener('cabinet-assets-changed',onChange); };
    }, [data]);
    if (expired) return <div className="ops-message ops-warning">{o('rackOutdated')}<button type="button" onClick={refresh}>{o('refresh')}</button></div>;
    const rows = data.map(record => checkCabinet(record,needs,checks[record.cabinet.id]))
        .sort((a,b) => list.indexOf(a.status) - list.indexOf(b.status));
    const visible = filter === 'rackAll' ? rows : rows.filter(r => r.status === filter || r.cabinet.id === opened);
    return <>
        <div className="ops-row"><Tabs items={list} value={filter} onChange={value => { open('');setFilter(value); }} />
            <small>{list.slice(1).map(k=>o(k) + ' ' + rows.filter(r=>r.status === k).length).join(' · ')}</small>
        </div>
        {!visible.length && <div className="ops-message">{o('rackNone')}</div>}
        {visible.length > 0 && <div className="ops-rack-table">
            <table className="ops-grid"><thead><tr>
                <th>{o('rackCabinet')}</th><th>{o('rackFree')}</th>
                <th>{o('rackPower')}<br/>kW</th><th>{o('rackMass')}<br/>kg</th><th>{o('rackReason')}</th>
            </tr></thead><tbody>{visible.map(result => {
                const { cabinet, summary, power, weight, status, rejected, unknown } = result;
                const { id, name } = cabinet;
                const expanded = id === opened;
                return <React.Fragment key={id}><tr>
                    <td><strong>{name}</strong><br/><small>{cabinet.areaName} · #{id}</small><br/>
                        {result.checkedAt && <button type="button" aria-expanded={expanded} onClick={() => open(expanded ? '' : id)}>
                            {o(expanded ? 'rackCollapse' : 'rackDetail')}</button>}
                    </td>
                    <td>{summary && summary.valid ? summary.free + ' / ' + summary.longestFree + ' U' : '--'}</td>
                    <td>{remaining(power)}</td><td>{remaining(weight)}</td>
                    <td className="ops-reasons">
                        <strong className={colors[status]}>{o(status)}</strong>
                        {!!rejected.length && <div className="ops-error">{rejected.map(o).join(' · ')}</div>}
                        {!!unknown.length && <div className="ops-muted">{unknown.map(o).join(' · ')}</div>}
                    </td>
                </tr>
                {expanded && <tr><td colSpan={5}><RackDetail result={result} checks={checks[id] || {}}
                    change={value => setChecks({ ...checks,[id]:value })} /></td></tr>}
                </React.Fragment>;
            })}</tbody></table>
        </div>}
    </>;
}

export default function RackCheck({ scope, onClose }) {
    const [draft, edit] = useState({});
    const [submit, setSubmit] = useState(null);
    const [keyword, search] = useState('');
    const [page, go] = useState(0);
    const [revision, refresh] = useState(0);
    const session = cabinetSession();
    const validScope = scope.includeAllCabinets || scope.cabinetIds.length || (scope.serverId && scope.areaId);
    const catalog = useQuery(session && validScope && JSON.stringify([session,scope,revision]), () => loadCabinetCatalog());
    const cabinets = scopedCabinets(catalog.data || [],scope).filter(c => [c.name,c.id].join(' ').toLowerCase().includes(keyword.trim().toLowerCase()));
    const pages = Math.ceil(cabinets.length / batchSize);
    const current = cabinets.slice(page * batchSize, (page + 1) * batchSize);
    const needs = parseNeeds(draft);
    const key = session && catalog.data && submit && current.length && JSON.stringify([session,scope,current,revision,submit]);
    const query = useQuery(key, active => readRackBatch(current, readCabinetSnapshot, () => active() && cabinetSession() === session));
    const reload = () => { refresh(revision+1); go(0);setSubmit(null); };
    const move = to => { go(to);setSubmit(null); };
    return <Panel title={o('rackCheck')} className="ops-rack" onClose={onClose}>
        <small>{o('rackHelp')}</small>
        <form className="ops-rack-form" onSubmit={e => {
            e.preventDefault();
            if (needs && current.length) setSubmit({ needs, run:Date.now() });
        }}>
            {Object.keys(labelByField).map(k => numberInput(labelByField[k], draft[k], value => {
                edit({ ...draft,[k]:value }); setSubmit(null);
            },k === 'height'))}
            <button type="submit" disabled={!session || !catalog.data || !needs || !current.length || query.loading}>{o('rackApply')}</button>
        </form>
        {!needs && <small>{o(Object.keys(draft).length >= 3 ? 'rackInvalid' : 'rackInput')}</small>}
        {!session ? <div className="ops-warning">{o('error')}</div> : !validScope && <div className="ops-warning">{o('rackScope')}</div>}
        <Status query={catalog} />
        {catalog.data && <>
            <div className="ops-row">
                <input type="search" aria-label={o('rackCart')} placeholder={o('rackCart')} value={keyword}
                    onChange={e=>{ search(e.target.value);move(0); }} />
                <button type="button" onClick={reload}>{o('refresh')}</button>
                <small>{o('rackRange')} {cabinets.length} · {o('rackCurrent')} {current.length}</small>
                {pages > 1 && <>
                    <button type="button" disabled={!page} onClick={() => move(page-1)}>{o('rackPrev')}</button>
                    <span>{page+1}/{pages}</span>
                    <button type="button" disabled={page+1 >= pages} onClick={() => move(page+1)}>{o('rackNext')}</button>
                </>}
            </div>
            {pages > 1 && <small>{o('rackBatch')}</small>}
            {!cabinets.length && <div className="ops-message">{o('rackEmpty')}</div>}
        </>}
        <Status query={query} />
        {query.data && submit && <Results data={query.data} needs={submit.needs} refresh={reload} />}
        <small>{o('rackNote')}</small>
    </Panel>;
}
