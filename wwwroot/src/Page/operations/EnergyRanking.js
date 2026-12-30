import React, { useState } from 'react';
import { Field, NumberField, o, Panel, Tabs, Status, useQuery } from './shared';
import { energyConfig, energyCatalog, loadEnergy } from './energy';
import { energyRequest, energySession } from './requests';
import { compact, text } from './values';

const periods = ['yesterday', 'last7', 'last30'];
const baselines = ['previous', 'yearAgo'];
export function EnergyEditor({ config, onChange }) {
    const settings = energyConfig(config);
    const [filter, setFilter] = useState('');
    const token = energySession();
    const query = useQuery(token && 'energy:' + token, () => energyCatalog(energyRequest));
    const save = change => onChange({ ...config, ...change });
    const ids = settings.ids;
    const meters = (query.data && query.data.objects) || [];
    const catalog = new Map(meters.map(entry => [text(entry.id), entry]));
    const toggle = id => save({ ids: ids.includes(id) ? ids.filter(v => v !== id) : ids.concat(id) });
    return <div className="ops-fields">
        <small>{o('meterHint')}</small>
        <Field label="period"><select value={settings.period} onChange={e => save({ period: e.target.value })}>
            {periods.map(p => <option key={p} value={p}>{o(p)}</option>)}
        </select></Field>
        <Field label="compareTo"><select value={settings.baseline} onChange={e => save({ baseline: e.target.value })}>
            {baselines.map(p => <option key={p} value={p}>{o(p)}</option>)}
        </select></Field>
        <NumberField label="threshold" min={0} max={100000000} step={0.01} value={settings.threshold} onChange={threshold => save({ threshold })} />
        <div className="ops-title"><strong>{o('selectedCount')} {ids.length}/20</strong>
            <button type="button" disabled={!token || query.loading} onClick={query.refresh}>{o('refresh')}</button></div>
        {!token && <small>{o('noSession')}</small>}<Status query={query} />
        <input type="search" className="ops-input" placeholder={o('search')} value={filter} onChange={e => setFilter(e.target.value)} />
        <div className="ops-meter-list">
            {ids.filter(id => !catalog.has(id)).map(id => <button type="button" key={id} onClick={() => toggle(id)}>#{id} ×</button>)}
            {meters.filter(m => [m.room, m.name, m.id].join(' ').toLowerCase().includes(filter.toLowerCase())).map(m => {
                const id = text(m.id);
                return <label key={id}><input type="checkbox" checked={ids.includes(id)}
                    disabled={ids.length >= 20 && !ids.includes(id)} onChange={() => toggle(id)} /> {m.room} · {m.name} (#{id})</label>;
            })}
        </div>
    </div>;
}

const display = val => compact(val, 2);
const signed = val => (val > 0 ? '+' : '') + display(val);
const demo = ['AC-03','UPS-01','AC-02'].map((name,i) => ({
    id: name, name, room:'DC01', sum: [90,125,55][i], baseline: [60,120,57][i],
    delta: [30,5,-2][i], rate: [50,4.17,-3.51][i], coverage:100, alert: !i, days:[]
}));

function DailyBars({ days }) {
    const max = Math.max(1, ...days.map(d => Math.max(d.a || 0, d.b || 0)));
    const bar = (v,i,color) => <rect key={color} x={i} width="7" y={94 - v * 88 / max} height={v * 88 / max} fill={color} rx="1.5" />;
    return <div style={{ padding: '6px 0 12px' }}>
        <div className="ops-title"><b>{o('meterBars')}</b><span>
            <span style={{ color:'#58d9c4' }}>■ {o('current')}</span>　<span style={{ color:'#82aff9' }}>■ {o('baseline')}</span>
        </span></div>
        <svg role="img" aria-label={o('meterBars')} viewBox="0 0 660 115" style={{ width:'100%', display:'block' }}>
            <path stroke="#557795" d="M0 94h660" />
            {days.map(({ date,a,b },i) => <g key={i} transform={'translate(' + (660 * (i + .5) / days.length) + ' 0)'}>
                <title>{date + ' · ' + display(a) + ' / ' + display(b) + ' kWh'}</title>
                {bar(a, -8, '#58d9c4')}{bar(b, 1, '#82aff9')}
                {(days.length < 16 || i % 4 === 0) && <text textAnchor="middle" fontSize="11" fill="#b5d6f0" y="110">{date.slice(5)}</text>}
            </g>)}
        </svg>
    </div>;
}

function EnergyTable({ rows, dates, baseline, threshold, designMode }) {
    const [selected, select] = useState(null);
    const [onlyGrowth, setOnlyGrowth] = useState(false);
    const visible = rows.filter(r => !onlyGrowth || r.delta > 0);
    const meter = rows.find(r => r.id === selected);
    const days = dates && dates[0], base = dates && dates[baseline === 'previous' ? 1 : 2];
    const label = d => d.length === 1 ? d[0] : d[0] + ' ~ ' + d[d.length - 1];
    const valid = rows.filter(r => !r.reason).length;
    return <>
        <div className="ops-title">
            <small>{o('compareCount')} {valid}/{rows.length} · {o('notRanked')} {rows.length - valid} · {o('overLimit')} {rows.filter(r => r.alert).length}</small>
            <button type="button" aria-pressed={onlyGrowth} onClick={() => setOnlyGrowth(!onlyGrowth)}>{o('increasesOnly')}</button>
        </div>
        {dates && <small>{o('current')} {label(days)}　{ o('baseline')} {label(base)}　{ o('atLeast')} {threshold} kWh</small>}
        <div className="ops-scroll">
            <table className="ops-grid"><thead><tr>
                <th>{o('meters')}</th><th className="ops-number">{o('current')}</th><th className="ops-number">{o('baseline')}</th>
                <th className="ops-number">{o('increase')} kWh</th><th className="ops-number">{o('rate')}</th><th className="ops-number">{o('coverage')}</th>
            </tr></thead><tbody>
                {visible.map(m => <tr key={m.id}>
                    <td><button type="button" disabled={designMode} onClick={() => select(m.id)}>{m.name}</button><br/><small>{m.room} · #{m.id}</small></td>
                    <td className="ops-number">{display(m.sum)}</td><td className="ops-number">{display(m.baseline)}</td>
                    {m.reason ? <td className="ops-number ops-warning" colSpan={2}>{o(m.reason)}</td> : <>
                        <td className={'ops-number ' + (m.alert ? 'ops-warning' : m.delta < 0 ? 'ops-good' : '')}><b>{signed(m.delta)}</b></td>
                        <td className="ops-number">{m.rate === null ? o('zeroBase') : signed(m.rate) + '%'}</td>
                    </>}
                    <td className="ops-number">{display(m.coverage)}%</td>
                </tr>)}
            </tbody></table>
            {!visible.length && <div className="ops-message">{o('noIncrease')}</div>}
        </div>
        <small>{o('energyHint')}</small>
        {meter && <Panel title={meter.name + ' · ' + o('trendDays') + ' (kWh)'} onClose={() => select(null)}>
            {meter.reason && <div className="ops-warning">{o(meter.reason)}</div>}
            {!meter.reason && meter.days.length > 1 && <DailyBars days={meter.days} />}
            <table className="ops-grid"><thead><tr><th>{o('date')}</th><th>{o('current')}</th><th>{o('date')}</th><th>{o('baseline')}</th><th>{o('increase')}</th></tr></thead>
                <tbody>{meter.days.map((day,i) => <tr key={i}><td>{day.date}</td><td>{display(day.a)}</td><td>{day.base || '--'}</td><td>{display(day.b)}</td>
                    <td>{meter.reason || day.a == null || day.b == null ? '--' : signed(day.a - day.b)}</td></tr>)}</tbody>
            </table>
        </Panel>}
    </>;
}

export default function EnergyRanking({ config = {}, width, height, designMode }) {
    const [period, setPeriod] = useState('');
    const [baseline, setBaseline] = useState('');
    const cfg = energyConfig(config);
    if (period) cfg.period = period;
    if (baseline) cfg.baseline = baseline;
    const token = energySession();
    const query = useQuery(!designMode && token && cfg.ids.length && JSON.stringify([cfg,token]),
        active => loadEnergy(cfg,energyRequest,active), 900000);
    return <div className="ops ops-widget" style={{ width,height }}>
        <div className="ops-title"><strong>{cfg.title || o('energyRanking')}</strong>
            <Tabs items={periods} value={cfg.period} onChange={setPeriod} />
            <Tabs items={baselines} value={cfg.baseline} onChange={setBaseline} />
            {designMode ? <small>{o('sample')}</small> :
                <button type="button" onClick={query.refresh} disabled={query.loading || query.refreshing || !cfg.ids.length}>{o('refresh')}</button>}
        </div>
        {!designMode && (!token || !cfg.ids.length) && <div className="ops-message">{o(!token ? 'noSession' : 'noMeter')}</div>}
        <Status query={query} />
        {(designMode || query.data) && <EnergyTable rows={designMode ? demo : query.data.rows} dates={query.data && query.data.dates}
            threshold={cfg.threshold} baseline={cfg.baseline} designMode={designMode} />}
    </div>;
}
