import React, { useMemo, useState, useEffect } from 'react';
import { Modal, ConfigProvider, theme, Input, InputNumber, Checkbox, Select, Button } from 'antd';
import { t } from '../i18n';
import { buildSinglePointBinding, loadPickerDevicePoints, loadPickerDevices } from './PointBindPicker';
import { gridPlan, searchFields } from './designerAssist';
import './designerAssist.css';

const tr = key => t('assist.' + key);
function Search({ images, label, locate }) {
    const input = React.useRef(null);
    useEffect(() => {
        const frame = requestAnimationFrame(() => { if (input.current) input.current.focus(); });
        return () => cancelAnimationFrame(frame);
    }, []);
    const [query, setQuery] = useState('');
    const [limit, setLimit] = useState(60);
    const index = useMemo(() => images.filter(s => s.moduleJson && s.id).map((shape, i) => ({
        id: shape.id, label: label(shape, i), fields: searchFields(shape)
    })), [images, label]);
    const words = query.trim().toLowerCase().split(/\s+/);
    const hits = index.filter(item => words.every(word => item.fields.some(v => v.toLowerCase().includes(word))));
    return <>
        <Input ref={input} allowClear placeholder={tr('query')} value={query}
            onChange={e => { setQuery(e.target.value); setLimit(60); }}
            onPressEnter={() => hits.length && locate(hits[0].id)} />
        <p>{tr('hits')} {hits.length} / {index.length}</p>
        <div className="vi-results">{hits.slice(0,limit).map(hit =>
            <button type="button" key={hit.id} onClick={() => locate(hit.id)}>
                <strong>{hit.label}</strong><small>{hit.fields.join('  /  ')}</small>
            </button>)}
            {hits.length > limit && <Button onClick={() => setLimit(limit + 60)}>{tr('more')}</Button>}
        </div>
    </>;
}

function Grid({ context, width, height, host, apply }) {
    const { source, box } = context;
    const [settings, setSettings] = useState({ cols: 2, rows: 1, gapX: 12, gapY: 12 });
    const { cols, rows, gapX, gapY } = settings;
    const plan = gridPlan(box, width, height, cols, rows, gapX, gapY);
    const count = plan.cells ? plan.cells.length - 1 : 0;
    const first = source.moduleJson.children[0];
    const attrs = source.moduleJson.attrs || {};
    const binding = Array.isArray(attrs.dataKey) && attrs.dataKey.length === 1 && attrs.dataKey[0];
    const canBind = binding && binding.key && binding.name && !binding.parkey && !binding.paramskey
        && first.className === 'Text' && first.attrs.name === 'description';
    const sourceHost = host || (binding && binding.sourceHost) || '';
    const [increment, setIncrement] = useState(false);
    const [bind, setBind] = useState(false);
    const [devices, setDevices] = useState(null);
    const [ids, setIds] = useState([]);
    const [checks, setChecks] = useState(null);
    useEffect(() => {
        if (!bind) return undefined;
        let active = true;
        loadPickerDevices(sourceHost).then(list => { if (active) setDevices(list); })
            .catch(() => { if (active) setDevices([]); });
        return () => { active = false; };
    }, [bind, sourceHost]);
    useEffect(() => {
        if (!bind || !devices || !ids.length || ids.length !== count) return undefined;
        let active = true;
        const results = [];
        async function check() {
            for (const id of ids) {
                if (!active) return;
                const device = devices.find(d => String(d.id) === id);
                const points = await loadPickerDevicePoints(device, sourceHost).catch(() => []);
                const hits = points.filter(p => p.name === binding.name && (!binding.cmdtype || p.cmdtype === binding.cmdtype));
                results.push(hits.length === 1 ? { ...binding, ...buildSinglePointBinding(device, hits[0], sourceHost) } : null);
            }
            if (active) setChecks({ ids, results, sourceHost, devices });
        }
        check();
        return () => { active = false; };
    }, [bind, ids, devices, count, binding, sourceHost]);
    const ready = checks && checks.ids === ids && checks.devices === devices && checks.sourceHost === sourceHost && ids.length === count;
    const disabled = !count || (bind && (!ready || checks.results.some(v => !v)));
    return <>
        <p>{tr('gridHint')}</p>
        <div className="vi-grid-settings">{Object.keys(settings).map(key => <label key={key}>{tr(key)}
            <InputNumber precision={0} min={key.startsWith('gap') ? 0 : 1} value={settings[key]}
                onChange={v => setSettings(old => ({ ...old, [key]: v }))} />
        </label>)}</div>
        {first.className === 'Text' && !(attrs.dataKey && attrs.dataKey.length) && /\d/.test(first.attrs.text) &&
            <p><Checkbox checked={increment} onChange={e => setIncrement(e.target.checked)}>{tr('increment')}</Checkbox></p>}
        {canBind && <p><Checkbox checked={bind} onChange={e => {setBind(e.target.checked); setChecks(null);}}>
            {tr('byDevice')} · {binding.name}</Checkbox></p>}
        {bind && <>
            <p>{tr('order')} {ids.length} / {count}</p>
            <Select mode="multiple" dropdownStyle={{zIndex: 12100}} style={{width:'100%'}} loading={!devices} value={ids} optionFilterProp="label"
                placeholder={tr('devices')} onChange={setIds} options={(devices || []).map(d => ({
                    value: String(d.id), label: d.DeviceName + ' #' + d.id, disabled: String(d.id) === String(binding.key)
                }))} />
            {ids.length === count && count > 0 && !ready && <p>{tr('checking')}</p>}
        </>}
        {plan.error ? <p role="alert" style={{color:'#ffbb62'}}>{tr(plan.error)}</p> :
            <div className="vi-array" style={{gridTemplateColumns:'repeat(' + cols + ',minmax(78px,1fr))'}}>
                {plan.cells.map((cell,i) => <span key={i} className={i && bind && ready && !checks.results[i-1] ? 'bad' : ''}>
                    {!i ? tr('original') : bind ? (ready && !checks.results[i-1] ? tr('invalid') : '#' + (ids[i-1] || '?')) : '+' + i}
                    <small>{Math.round(box.x + cell.dx)}, {Math.round(box.y + cell.dy)}</small>
                </span>)}
            </div>}
        <Button type="primary" disabled={disabled} onClick={() => apply(plan.cells, bind ? checks.results : null, increment)}>
            {tr('create')} {count}
        </Button>
    </>;
}

export default function DesignerAssistDialog(props) {
    const search = props.context.kind === 'search';
    return <ConfigProvider theme={{algorithm:theme.darkAlgorithm,token:{colorPrimary:'#13b8a6'}}}>
        <Modal open centered width={610} zIndex={12000} title={tr(search ? 'search' : 'grid')} footer={null} onCancel={props.close}>
            {search ? <Search {...props} /> : <Grid {...props} />}
        </Modal>
    </ConfigProvider>;
}
