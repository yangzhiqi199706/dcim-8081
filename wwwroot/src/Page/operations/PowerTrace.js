import React, { useEffect, useMemo, useState } from 'react';
import { buildPowerGraph, traceView } from './powerGraph';
import { labelPoint } from './values';
import { formatHistoryRequestTime } from '../dataDetailsHistory';
import { o } from './shared';

const colors = {
    unknown:'#a4b8ce', bothOn:'#55dec1', powerOn:'#55dec1', closedState:'#55dec1', junction:'#7fcaff',
    onlyA:'#ffba58', onlyB:'#ffba58', bothOff:'#ff8895', powerOff:'#ff8895', openState:'#ffba58'
};
export function traceColor(label) { return colors[label] || colors.unknown; }
export function traceLine(marker) {
    const on = marker.label === 'powerOn';
    const color = marker.label === 'unknown' && marker.highlight ? '#e1edff' :
        on && marker.branch === 'B' ? '#72b8ff' : traceColor(marker.label);
    return { active:on, color, blink:false, reverse:false };
}
export function usePowerTrace(shapes, title) {
    const [id, select] = useState(null);
    useEffect(() => { select(null); }, [title]);
    const graph = useMemo(() => buildPowerGraph(shapes), [shapes]);
    const view = useMemo(() => traceView(graph, id), [graph, id]);
    return { ...view, select };
}

export function TraceNode({ marker, select, id, children }) {
    const pick = event => { event.stopPropagation(); select(marker.selected ? null : id); };
    return <div className={'ops-power-node' + (marker.highlight ? ' ops-path' : '')}
        style={{ opacity:marker.dim ? .48 : 1 }}
        title={o('powerTraceHint')} role="button" aria-pressed={marker.selected} tabIndex={0}
        onClick={pick} onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); }
        }}>{children}</div>;
}

function Path({ path, select }) {
    return <div className="ops-power-path">
        <div className="ops-title"><b>{path.branch} · {o(path.issue ? 'unknown' : path.on ? 'powerOn' : 'powerOff')}</b>
            {path.issue && <span className="ops-warning">{o(path.issue)}</span>}
        </div>
        {path.links.map(link => <div className="ops-cable" key={link.id}>
            {link.from} / {link.fromPort} → {link.to} / {link.toPort}
        </div>)}
        {path.checks.map(check => {
            const node = check.node;
            const sample = node.samples[check.slot];
            return <div className="ops-proof" key={node.id}>
                <div className="ops-title"><button type="button" onClick={() => select(node.id)}>{node.code} · {node.title}</button>
                    <span style={{color:traceColor(check.label)}}>{o(check.issue || check.label)}</span>
                </div>
                <small>{labelPoint(node[check.slot].binding) || o('noBinding')}</small>
                {sample && sample.time && <div>{sample.raw} {sample.unit} · <small>{formatHistoryRequestTime(sample.time)}</small></div>}
            </div>;
        })}
    </div>;
}

export function PowerTracePanel({ trace }) {
    const { selected, results, select } = trace;
    const [small, collapse] = useState(false);
    const [left, moveLeft] = useState(false);
    useEffect(() => { collapse(false); }, [selected && selected.id]);
    useEffect(() => {
        if (!selected) return undefined;
        const escape = event => {
            if (event.key === 'Escape' && !document.querySelector('.ops-shade')) select(null);
        };
        document.addEventListener('keydown',escape);
        return () => document.removeEventListener('keydown',escape);
    }, [selected, select]);
    if (!selected) return null;
    return <aside className="ops ops-power-panel" aria-label={o('powerTrace')} style={left ? { left:14, right:'auto' } : undefined}>
        <div className="ops-panel-title">
            <strong>{o('powerTrace')} · {selected.code}</strong>
            <button type="button" aria-label={o('movePanel')} title={o('movePanel')} onClick={() => moveLeft(!left)}>{left ? '→' : '←'}</button>
            <button type="button" aria-label={o(small ? 'expand' : 'minimize')} onClick={() => collapse(!small)}>{small ? '+' : '−'}</button>
            <button type="button" aria-label={o('traceExit')} onClick={() => select(null)}>×</button>
        </div>
        {!small && <div className="ops-body">
            <div className="ops-title"><strong>{selected.title || selected.code} · {o(selected.role)}</strong>
                <span>{o('loadList')} {results.length}</span></div>
            <div className="ops-muted">{o('powerModeHint')}</div>
            <div className="ops-muted">{o('proofLegend')}</div>
            {selected.issue && <div className="ops-warning">{o(selected.issue)}</div>}
            {!results.length && <div className="ops-message">{o('noLoad')}</div>}
            {results.map(result => <details key={result.load.id} open={results.length === 1} className="ops-power-result">
                <summary><strong>{result.load.code} · {result.load.title}</strong>
                    <b style={{color:traceColor(result.label)}}>{o(result.label)}</b>
                </summary>
                {result.shared && <div className="ops-warning">{o('sharedSupply')}</div>}
                {result.issue && <div className="ops-warning">{o(result.issue)}</div>}
                {result.paths.map(path => <Path path={path} key={path.branch} select={select} />)}
            </details>)}
        </div>}
    </aside>;
}
