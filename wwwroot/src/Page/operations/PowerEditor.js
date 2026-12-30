import React from 'react';
import { t } from '../../i18n';
import { PointBindControl } from '../PointBindPicker';
import { Field, Toggle, NumberField, o } from './shared';
import { branches, nodeRoles, powerNodeConfig, powerLinkConfig, powerSlots } from './powerConfig';
import { buildPowerGraph } from './powerGraph';
import { text } from './values';

function ProofEditor({ role, slot, spec, status, host, onChange }) {
    const title = o(slot === 'feedback' ? 'feedback' : slot === 'A' ? 'terminalA' : 'terminalB');
    const kind = spec.kind || (role === 'breaker' ? 'byCode' : 'byVoltage');
    const patch = change => onChange({ ...spec, kind, ...change });
    return <div className="ops-sub">
        <strong>{title}</strong>
        <PointBindControl compact title={title} sourceHost={host} dataKey={spec.binding}
            templatePoint={(spec.binding && spec.binding.name) || ''} placeholder={o('point')}
            onPick={({ dataKey }) => patch({ binding:dataKey })}
            onClear={() => patch({ binding:null })} />
        {status && slot === 'feedback' && <button type="button" onClick={() => patch({ binding:{ ...status } })}>{o('useStatus')}</button>}
        {role !== 'breaker' && <Field label="powerSignal">
            <select value={kind} onChange={e => patch({ kind:e.target.value, on:'', off:'' })}>
                {['byVoltage','byCode'].map(k => <option value={k} key={k}>{o(k)}</option>)}
            </select>
        </Field>}
        {kind === 'byVoltage' && <Field label="unit">
            <select value={spec.unit || ''} onChange={e => patch({ unit:e.target.value })}>
                <option value="">{o('select')}</option>
                {['V','mV','kV'].map(u => <option value={u} key={u}>{u}</option>)}
            </select>
        </Field>}
        {['on','off'].map(k => <Field key={k} label={kind === 'byVoltage' ? k === 'on' ? 'thresholdOn' : 'thresholdOff' : k + 'Code'}>
            <input inputMode={kind === 'byVoltage' ? 'decimal' : 'text'} value={spec[k] == null ? '' : spec[k]}
                onChange={e => patch({ [k]:e.target.value })} />
        </Field>)}
    </div>;
}

export default function PowerEditor({ shape, host, shapes, onChange, batch = false }) {
    const module = shape.moduleJson;
    const attrs = module.attrs;
    const node = module.children[0].className === 'topoNode';
    const key = node ? 'powerNode' : 'powerLink';
    const cfg = node ? powerNodeConfig(attrs[key],shape.id) : powerLinkConfig(attrs[key]);
    const patch = change => onChange({ ...shape, moduleJson:{ ...module, attrs:{ ...attrs, [key]:{
        ...cfg, ...(!node && !Object.prototype.hasOwnProperty.call(change,'confirmed') ? { confirmed:false } : {}),
        ...change
    } } } });
    const graph = cfg.enabled ? buildPowerGraph(shapes || []) : null;
    const entry = graph && (node ? graph.nodes : graph.links).find(item => item.id === shape.id);
    const selectNode = field => <Field label={field}>
        <select value={cfg[field]} onChange={e => patch({ [field]:e.target.value })}>
            <option value="">{o('select')}</option>
            {cfg[field] && !graph.byCode.has(cfg[field]) && <option value={cfg[field]} disabled>{cfg[field]} · {o('invalidEndpoint')}</option>}
            {graph.nodes.map(n => <option key={n.id} value={n.code}
                disabled={(!!n.issue && n.issue !== 'unsupported') || cfg[field === 'to' ? 'from' : 'to'] === n.code ||
                    (field === 'from' ? n.role === 'loadNode' : n.role === 'supply')}>
                {n.code} · {n.title}
            </option>)}
        </select>
    </Field>;
    return <div className="ops-fields">
        <Toggle label={node ? 'powerTrace' : 'powerLink'} checked={cfg.enabled} onChange={enabled => patch({ enabled })} />
        {cfg.enabled && (node ? <>
            <small>{o('powerHint')}</small>
            {batch ? <small>{t('bulk.nodeCodeHint')}</small> :
                <Field label="nodeCode"><input value={cfg.code} onChange={e => patch({ code:e.target.value })} /></Field>}
            <Field label="nodeType"><select value={cfg.role}
                onChange={e => patch({ role:e.target.value, ...(e.target.value === 'breaker' && cfg.feedback.kind === 'byVoltage'
                    ? { feedback:{ binding:cfg.feedback.binding,kind:'byCode' } } : {}) })}>
                {nodeRoles.map(r => <option value={r} key={r}>{o(r)}</option>)}
            </select></Field>
            <small>{o('changeNode')}</small>
            {entry && entry.issue && <strong>{o(entry.issue)}</strong>}
            {powerSlots(cfg.role).length > 0 && <>
                <NumberField label="powerAge" min={1} max={86400} value={cfg.ttl} onChange={ttl => patch({ ttl })} />
                {cfg.role === 'loadNode' && <NumberField label="powerSkew" min={0} max={3600} value={cfg.skew} onChange={skew => patch({ skew })} />}
                <small>{o('fieldCheck')}</small>
                {powerSlots(cfg.role).map(slot => <ProofEditor key={slot} slot={slot} role={cfg.role} host={host}
                    status={attrs.topoNode && attrs.topoNode.statusDataKey} spec={cfg[slot]} onChange={spec => patch({ [slot]:spec })} />)}
            </>}
            {cfg.role === 'junction' && <small>{o('junctionHint')}</small>}
        </> : <>
            <small>{o('linkHint')}</small>
            <Field label="branch"><select value={cfg.branch} onChange={e => patch({ branch:e.target.value })}>
                <option value="">{o('select')}</option>
                {branches.map(b => <option key={b} value={b}>{b}</option>)}
            </select></Field>
            {selectNode('from')}
            <Field label="outPort"><input value={cfg.fromPort} placeholder="QF01" onChange={e => patch({ fromPort:e.target.value })} /></Field>
            {selectNode('to')}
            <Field label="inPort"><input value={cfg.toPort} placeholder="IN-A" onChange={e => patch({ toPort:e.target.value })} /></Field>
            {batch ? <small>{t('bulk.linkReviewHint')}</small> :
                <Toggle label="confirmedLink" checked={cfg.confirmed} onChange={confirmed => patch({ confirmed })} />}
            {(!text(cfg.fromPort) || !text(cfg.toPort) || !cfg.branch || !cfg.from || !cfg.to) ?
                <strong>{o('invalidEndpoint')}</strong> : entry && entry.issue && <strong>{o(entry.issue)}</strong>}
        </>)}
    </div>;
}
