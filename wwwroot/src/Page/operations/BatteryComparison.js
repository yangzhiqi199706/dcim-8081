import React, { useState } from 'react';
import { t } from '../../i18n';
import { PointBindControl } from '../PointBindPicker';
import { createHistoryRange } from '../dataDetailsHistory';
import { batteryConfig, batteryUnits, compare, comparisonPlan, deltaText, historicalComparison, modes } from './battery';
import { compact, pointId } from './values';
import { readPointHistory } from './history';
import { Field, NumberField, Toggle, Panel, o, Status, Tabs, useQuery } from './shared';
import { request } from './requests';
import Plot from './Plot';

const metrics = ['voltage', 'resistance'];
const reasonText = key => ['offline', 'error', 'unknown', 'missing', 'waiting', 'stale'].includes(key) ? t('connection.' + key) : o(key);

export function BatteryEditor({ value, onChange }) {
    const opts = batteryConfig(value);
    const patch = change => onChange({ ...opts, ...change });
    return <div className="ops-fields">
        <Toggle label="battery" checked={opts.enabled} onChange={enabled => patch({ enabled })} />
        {opts.enabled && <>
            <small>{o('compareHint')}</small>
            <Field label="defaultMetric"><select value={opts.metric} onChange={e => patch({ metric: e.target.value })}>
                {metrics.map(name => <option key={name} value={name}>{o(name)}</option>)}
            </select></Field>
            <Field label="mode"><select value={opts.mode} onChange={e => patch({ mode: e.target.value })}>
                <option value="">{o('select')}</option>
                {modes.map(name => <option key={name} value={name}>{o(name)}</option>)}
            </select></Field>
            <strong>{o('modeBind')}</strong>
            <PointBindControl compact title={o('modeBind')} dataKey={opts.modeBinding}
                templatePoint={(opts.modeBinding && opts.modeBinding.name) || ''} placeholder={o('modeBind')}
                onPick={({ dataKey }) => patch({ modeBinding: dataKey, modeCode: '' })}
                onClear={() => patch({ modeBinding: null, modeCode: '' })} />
            {opts.modeBinding && <Field label="modeCode"><input value={opts.modeCode}
                onChange={e => patch({ modeCode: e.target.value })} /></Field>}
            <small>{o('modeHint')}</small>
            <NumberField label="minCells" min={2} max={64} value={opts.minCells} onChange={minCells => patch({ minCells })} />
            <NumberField label="expiry" min={1} max={604800} value={opts.ttl} onChange={ttl => patch({ ttl })} />
            <NumberField label="skew" min={0} max={3600} value={opts.skew} onChange={skew => patch({ skew })} />
        </>}
    </div>;
}

function BatteryHistory({ plan, index, code }) {
    const [period, setPeriod] = useState('hour');
    const bindings = plan.bindings.concat(plan.opts.modeBinding || []);
    const enabled = !plan.mixed && plan.opts.mode && pointId(plan.bindings[index]) && bindings.filter(pointId).length >= plan.opts.minCells;
    const query = useQuery(enabled && JSON.stringify([bindings, index, plan.opts, period, plan.metric]), async active => {
        const range = createHistoryRange({ hour: '1h', day: '24h', week: '7d' }[period]);
        const response = await readPointHistory(bindings, range, request, active);
        return { ...historicalComparison(plan, response.series, index), range, partial: response.partial };
    });
    if (!enabled) return <div className="ops-message">{o('historyLimit')}</div>;
    const data = query.data;
    return <>
        <div className="ops-title"><strong>{o('trend')}</strong>
            <Tabs value={period} items={['hour', 'day', 'week']} onChange={setPeriod} /></div>
        <Status query={query} />
        {data && <>
            {data.partial && <small className="ops-warning">{o('partial')}</small>}
            <Plot range={data.range} unit={batteryUnits[plan.metric]} lines={[
                { name: code, samples: data.selected }, { name: o('median'), samples: data.group }
            ]} />
        </>}
        <small>{o('trendHint')}</small>
    </>;
}

export function BatteryComparison({ config, readings, width, height, interactive, onOriginal, initialView = {} }) {
    const opts = batteryConfig(config.comparison);
    const [choice, setChoice] = useState(initialView.choice || null);
    const [sorted, setSorted] = useState(!!initialView.sorted);
    const [selection, setSelection] = useState(null);
    const metric = choice || opts.metric, unit = batteryUnits[metric];
    const plan = comparisonPlan(config, metric);
    const cells = config.items;
    const sample = !interactive;
    const result = sample ? compare({ ...plan, mixed: false, opts: { ...opts, mode: 'floating', modeBinding: null },
        items: plan.items.map(item => ({ ...item, reason: '', unit })) },
    cells.map((cell, i) => ({ raw: metric === 'voltage' ? 13.5 - (i === 2 ? .3 : i % 4 * .01) : (i === 6 ? 5.7 : 4 + i % 4 * .03), time: 1 }))) :
        compare(plan, (readings && readings[metric]) || [], readings && readings.mode);
    const { rank, rows, problem } = result;
    const ordered = sorted && rank.length ? rank.concat(rows.filter(r => r.reason)) : rows;
    const high = rank.reduce((best, r) => !best || r.value > best.value ? r : best, null);
    const low = rank.reduce((best, r) => !best || r.value < best.value ? r : best, null);
    const body = <Tabs value={metric} items={metrics} onChange={setChoice} />;
    const title = config.title || o('battery');
    const mode = !opts.mode ? o('unconfirmed') : !opts.modeBinding ? o(opts.mode) + ' · ' + o('manualMode') :
        problem === 'modeMismatch' || plan.mixed ? o('modeRequired') + ' · ' + o(opts.mode) : o(opts.mode);
    const selected = cells[selection];
    const original = index => onOriginal({ index, choice, sorted });
    const open = index => {
        if (!interactive) return;
        if (config.allowDrilldown) setSelection(index);
        else original(index);
    };
    return <div className="ops ops-widget ops-battery" style={{ width, height, background: config.bgColor }}>
        <div className="ops-title"><strong title={title}>{title}</strong>{body}
            <button type="button" onClick={() => setSorted(!sorted)}>{o(sorted ? 'physical' : 'compareRank')}</button>
            <button type="button" onClick={() => original(null)}>{o('rawCells')}</button>
        </div>
        <div className="ops-stat">
            <small>{sample ? o('sample') : mode}</small>
            <span>{o('batteryValid')} {result.count}/{cells.length}</span>
            {problem ? <span className="ops-warning">{o(problem)}</span> : <>
                <span>{o('median')} <b>{compact(result.base)} {unit}</b></span>
                <button type="button" onClick={() => open(rank[0].index)}>
                    {o('maxDelta')} {cells[rank[0].index].code} {deltaText(rank[0], metric)}
                </button>
            </>}
        </div>
        <div className="ops-tile-grid" style={{ gridTemplateColumns: 'repeat(' + config.columns + ', minmax(0, 1fr))' }}>
            {ordered.map(row => {
                const cell = cells[row.index], delta = deltaText(row, metric);
                const value = row.reason ? reasonText(row.reason) : compact(row.value) + ' ' + unit;
                return <button type="button" key={row.index} onClick={() => open(row.index)}
                    title={[cell.code, cell.label, value, delta].join(' · ')}
                    className={'ops-tile' + (row.reason ? ' ops-inactive' : '') + (row === rank[0] && row.delta ? ' ops-extreme' : '') +
                        (cell.activeAlarm ? ' ops-alarm' : '')}>
                    <span><small>{cell.code}</small>{cell.activeAlarm && <i aria-label={t('industrialWidgets.stateAbnormal')} />}
                        <span>{delta}</span></span><b>{value}</b>
                </button>;
            })}
        </div>
        {selected && interactive && <Panel title={title + ' · ' + selected.code + ' · ' + selected.label} onClose={() => setSelection(null)}>
            <div className="ops-title">{body}<div>{mode}</div>
                <button type="button" onClick={() => original(selection)}>{o('locateCell')}</button>
            </div>
            <div className="ops-stat" style={{ margin: '12px 0' }}>
                {rows[selection].reason ? reasonText(rows[selection].reason) : <b>{compact(rows[selection].value)} {unit}</b>}
                {problem ? <span className="ops-warning">{o(problem)}</span> : <>
                    <span>{o('delta')} {deltaText(rows[selection], metric)}</span>
                    <span>{o('median')} {compact(result.base)} {unit}</span>
                    {[high, low].map((r, i) => <button key={i} type="button" onClick={() => setSelection(r.index)}>
                        {o(i ? 'minCell' : 'maxCell')} {cells[r.index].code} · {compact(r.value)} {unit}</button>)}
                </>}
            </div>
            <BatteryHistory plan={plan} index={selection} code={selected.code} />
        </Panel>}
    </div>;
}
