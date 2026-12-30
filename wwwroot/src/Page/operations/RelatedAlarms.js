import React, { useMemo, useState } from 'react';
import { loadAlarmCatalog } from '../alarmListCatalog';
import { normalizeAlarmDetails } from '../alarmDetails';
import { formatHistoryRequestTime } from '../dataDetailsHistory';
import { buildAlarmGroups, normalizeRule, sameSource, validRule } from './correlation';
import { Field, NumberField, o, Toggle, useQuery } from './shared';
import { list } from './values';

export function CorrelationEditor({ value = {}, onChange, sourceHost }) {
    const rules = list(value.rules);
    const mismatch = !!(rules.length || value.singleSite) && !sameSource(value.sourceHost, sourceHost);
    const [picker, setPicker] = useState(false);
    const catalog = useQuery(value.enabled && picker && 'devices:' + sourceHost, () => loadAlarmCatalog(sourceHost));
    const patch = update => onChange({ ...value, ...update });
    const update = (i, change) => patch({ rules: rules.map((rule, index) => i === index ? { ...rule, ...change } : rule) });
    const add = () => patch({ sourceHost, rules: rules.concat({
        name: '', master: '', mainName: '', slaves: '', otherNames: '', window: 15, advice: ''
    }) });
    return <div className="ops-fields">
        <Toggle label="correlation" checked={value.enabled} onChange={enabled => patch({ enabled, ...(rules.length || value.singleSite ? {} : { sourceHost }) })} />
        {value.enabled && <>
            <small>{o('alarmRuleHint')}</small>
            {mismatch && <><strong>{o('ruleLocked')}</strong>
                <button type="button" onClick={() => patch({ sourceHost, singleSite:false })}>{o('confirmHost')}</button></>}
            {!mismatch && <Toggle label="singleSite" checked={value.singleSite} onChange={singleSite => patch({ sourceHost,singleSite })} />}
            <small>{o('siteHint')}</small>
            <button type="button" onClick={() => setPicker(!picker)}>{o('lookUp')}</button>
            {picker && !catalog.data && <small>{o(catalog.loading ? 'loading' : 'error')}</small>}
            {rules.map((rule, i) => <div className="ops-sub" key={i}>
                <div className="ops-title"><strong>#{i + 1}</strong><button type="button"
                    onClick={() => patch({ rules: rules.filter((r, idx) => i !== idx) })}>{o('remove')}</button></div>
                {['name', 'master', 'mainName', 'slaves'].map(key => <Field key={key} label={key === 'name' ? 'rule' : key}>
                    <input value={rule[key] || ''} onChange={e => update(i, { [key]: e.target.value })} />
                </Field>)}
                {picker && catalog.data && ['master', 'slaves'].map(key => <Field key={key} label={key}>
                    <select value="" onChange={e => {
                        const id = e.target.value;
                        if (!id) return;
                        const ids = normalizeRule(rule).ids;
                        ids.add(id);
                        update(i, { [key]: key === 'master' ? id : Array.from(ids).join(',') });
                    }}>
                        <option value="">{o('pickDevice')}</option>
                        {catalog.data.devices.map(d => <option key={d.id} value={d.id}>{d.id} · {d.name}</option>)}
                    </select>
                </Field>)}
                <label>{o('otherNames')}<textarea rows="2" value={rule.otherNames || ''}
                    onChange={e => update(i, { otherNames: e.target.value })} /></label>
                <NumberField label="window" min={1} max={3600} value={rule.window} onChange={window => update(i, { window })} />
                <label>{o('advice')}<textarea rows="2" value={rule.advice || ''} onChange={e => update(i, { advice: e.target.value })} /></label>
                {!validRule(normalizeRule(rule)) && <small>{o('missingRule')}</small>}
            </div>)}
            <button type="button" disabled={mismatch} onClick={add}>+ {o('addRule')}</button>
        </>}
    </div>;
}

export function RelatedAlarms({ rows, display, config, host, severeFirst, open, size, onReplay, catalog }) {
    const [expanded, setExpanded] = useState(new Set());
    const result = useMemo(() => buildAlarmGroups(rows, display, config, host, severeFirst, catalog),
        [rows, display, config, host, severeFirst, catalog]);
    const line = item => <button type="button" className="ops-alarm-line" title={o('alarmRaw')}
        onClick={e => open(e, item.raw)}>
        <strong>{item.info.deviceName} · {item.info.name}</strong>
        <span className="ops-alarm-meta"><span className={'ops-level ops-level-' + item.info.level}
            title={item.info.levelName}>{item.children.length ? o('masterLevel') + ' · ' : ''}{item.info.levelName || item.info.level}</span>
            <time>{item.time ? formatHistoryRequestTime(item.time) : '--'}</time></span>
    </button>;
    return <div className="ops ops-related" style={{ fontSize: size || 13 }}>
        <div className="ops-muted">{o('alarmTotals').replace('{rows}', rows.length).replace('{groups}', result.count)}</div>
        {(!result.valid || result.locked) && <div className="ops-warning">{o(result.locked ? 'ruleLocked' : 'noRules')}</div>}
        {result.unverified && <div className="ops-warning">{o('siteUnknown')}</div>}
        {result.groups.map(item => {
            const key = JSON.stringify([item.site, item.info.key, item.info.deviceId, item.time]);
            const isOpen = expanded.has(key);
            const rules = Array.from(new Set(item.children.map(child => child.rule)));
            return <div className={'ops-alarm-group alarm-list-row' + (item.children.length ? ' has-children' : '')}
                key={key + ':' + item.index}>
                {line(item)}
                {item.children.length > 0 && <>
                    <button type="button" className="ops-unfold" aria-expanded={isOpen} onClick={e => {
                        e.stopPropagation();
                        const next = new Set(expanded);
                        if (isOpen) next.delete(key); else next.add(key);
                        setExpanded(next);
                    }}><span>{isOpen ? '− ' : '+ '}{o('relatedCount').replace('{count}', item.children.length)} · {o('highest')} <b
                        className={'ops-level ops-level-' + item.level}>{item.highest.levelName || item.highest.level}</b></span></button>
                    {isOpen && <div className="ops-alarm-children">
                        {onReplay && <button type="button" onClick={e => {
                            e.stopPropagation();
                            const devices = Array.from(new Set([item.info.deviceId, ...item.children.map(c => c.info.deviceId)]));
                            onReplay({ time: item.time, devices: devices.join(','), sourceHost: host });
                        }}>{o('openTimeline')}</button>}
                        {rules.map((rule, i) => <div key={i} className="ops-alarm-reason">
                            <b>{o('byRule')} · {rule.name || rule.mainName} · {rule.window} {o('seconds')}</b>
                            {rule.advice && <div>{o('advice')}　{rule.advice}</div>}
                        </div>)}
                        {item.children.map(child => <div key={child.index}>{line(child)}</div>)}
                    </div>}
                </>}
            </div>;
        })}
    </div>;
}

export function AlarmCardSample({ config, attrs }) {
    const rule = list(config.rules).map(normalizeRule).find(validRule);
    const rows = rule ? [
        { ServerCode:'sample', DevId: rule.master, AlarmName: rule.mainName, AlarmTime: '2026-01-01 12:00:00', AlarmLevel: 3 },
        { ServerCode:'sample', DevId: Array.from(rule.ids)[0], AlarmName: Array.from(rule.names)[0], AlarmTime: '2026-01-01 12:00:01', AlarmLevel: 5 }
    ] : list(attrs.data);
    return <div className="ops ops-widget" style={{ width: attrs.width, height: attrs.height }}>
        <small>{o('correlation')} · {o('sample')}</small>
        <RelatedAlarms rows={rows} display={normalizeAlarmDetails(rows)} config={config} host={config.sourceHost}
            open={() => {}} size={attrs.tbodySize} />
    </div>;
}
