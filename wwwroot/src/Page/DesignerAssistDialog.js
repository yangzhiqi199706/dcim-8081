import React, { useMemo, useState, useEffect } from 'react';
import { Modal, ConfigProvider, theme, Input, InputNumber, Checkbox, Select, Button } from 'antd';
import { resolveI18nToken, t } from '../i18n';
import { buildSinglePointBinding, loadPickerDevicePoints, loadPickerDevices } from './PointBindPicker';
import { gridPlan, searchFields, arrayPoints, canNumber, matchArrayPoints, resolveDeviceColumn } from './designerAssist';
import { componentTypeName } from './batchScope';
import { getSafeMatches } from './searchSelection';
import './designerAssist.css';

const tr = key => t('assist.' + key);
const searchText = (key, n) => t('searchSelection.' + key).replace('{n}', String(n));
function Search({ images, label, locate, selectMatches }) {
    const input = React.useRef(null);
    useEffect(() => {
        const frame = requestAnimationFrame(() => { if (input.current) input.current.focus(); });
        return () => cancelAnimationFrame(frame);
    }, []);
    const [query, setQuery] = useState('');
    const [limit, setLimit] = useState(60);
    const index = useMemo(() => images.filter(s => s && s.moduleJson && s.id != null && String(s.id).trim()).map((shape, i) => {
        const title = resolveI18nToken(label(shape, i));
        const fields = Array.from(new Set([componentTypeName(shape), resolveI18nToken(shape.moduleName),
            resolveI18nToken(shape.moduleJson.moduleName), ...searchFields(shape)].filter(Boolean).map(String)));
        return { id: shape.id, title, fields, text: [title, ...fields].join('\n').toLowerCase() };
    }), [images, label]);
    const term = query.trim().toLowerCase();
    const words = term.split(/\s+/);
    const hits = term ? index.filter(item => words.every(word => item.text.includes(word))) : index;
    const { ids, locked, partial } = term ? getSafeMatches(images, hits.map(item => item.id))
        : { ids: [], locked: 0, partial: 0 };
    const invalid = term ? hits.length - ids.length - locked - partial : 0;
    const skipped = [locked && searchText('locked', locked), partial && searchText('partial', partial),
        invalid && searchText('invalid', invalid)].filter(Boolean);
    return <>
        <Input ref={input} allowClear placeholder={t('searchSelection.query')} value={query}
            onChange={e => { setQuery(e.target.value); setLimit(60); }}
            onPressEnter={() => hits.length && locate(hits[0].id)} />
        <div className="vi-search-summary">
            <span role="status">{tr('hits')} {hits.length} / {index.length}</span>
            {term ? <Button type="primary" disabled={!ids.length} onClick={() => selectMatches(ids)}>
                {searchText('select', ids.length)}
            </Button> : <span>{t('searchSelection.empty')}</span>}
        </div>
        {skipped.length > 0 && <div className="vi-search-skipped">{skipped.join(' · ')}</div>}
        <div className="vi-results">{hits.slice(0,limit).map((hit, i) =>
            <button type="button" key={hit.id + ':' + i} onClick={() => locate(hit.id)}>
                <strong>{hit.title}</strong><small>{hit.fields.join('  /  ')}</small>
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
    const sources = useMemo(() => context.sources || [source], [context, source]);
    const points = useMemo(() => arrayPoints(sources), [sources]);
    const binding = points.length ? points[0].binding : null;
    const canBind = !!binding;
    const sourceHost = host || (binding && binding.sourceHost) || '';
    const oversized = sources.length * count > 500;
    const [increment, setIncrement] = useState(false);
    const [bind, setBind] = useState(false);
    const [devices, setDevices] = useState(null);
    const [ids, setIds] = useState([]);
    const [column, setColumn] = useState('');
    const [columnError, setColumnError] = useState('');
    const importDevices = () => {
        const result = resolveDeviceColumn(column, devices, binding.key);
        if (result.errorLine || result.selected.length !== count) {
            setColumnError(result.errorLine ? tr('invalidRow') + result.errorLine : tr('expectedRows') + count);
            return;
        }
        setIds(result.selected);
        setColumn('');
        setColumnError('');
    };
    const [checks, setChecks] = useState(null);
    useEffect(() => {
        if (!bind) return undefined;
        let active = true;
        loadPickerDevices(sourceHost).then(list => { if (active) setDevices(list); })
            .catch(() => { if (active) setDevices([]); });
        return () => { active = false; };
    }, [bind, sourceHost]);
    useEffect(() => {
        if (!bind || !devices || !ids.length || ids.length !== count || oversized) return undefined;
        let active = true;
        let next = 0;
        const results = [];
        async function worker() {
            while (active && next < ids.length) {
                const index = next++;
                const device = devices.find(d => String(d.id) === ids[index]);
                results[index] = null;
                if (!device) continue;
                const list = await loadPickerDevicePoints(device, sourceHost).catch(() => []);
                if (active) results[index] = matchArrayPoints(points, list, p => buildSinglePointBinding(device, p, sourceHost));
            }
        }
        Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker)).then(() => {
            if (active) setChecks({ ids, results, sourceHost, devices });
        });
        return () => { active = false; };
    }, [bind, ids, devices, count, points, sourceHost, oversized]);
    const ready = checks && checks.ids === ids && checks.devices === devices && checks.sourceHost === sourceHost && ids.length === count;
    const disabled = oversized || !count || (bind && (!!column.trim() || !ready || checks.results.some(v => !v)));
    return <>
        <p>{tr('gridHint')}</p>
        {sources.length > 1 && <p>{tr('groupCount')} {sources.length} × {count} = {sources.length * count}</p>}
        {oversized && <p role="alert">{tr('tooMany')}</p>}
        <div className="vi-grid-settings">{Object.keys(settings).map(key => <label key={key}>{tr(key)}
            <InputNumber precision={0} min={key.startsWith('gap') ? 0 : 1} value={settings[key]}
                onChange={v => setSettings(old => ({ ...old, [key]: v }))} />
        </label>)}</div>
        {sources.some(canNumber) &&
            <p><Checkbox checked={increment} onChange={e => setIncrement(e.target.checked)}>{tr('increment')}</Checkbox></p>}
        {canBind && <p><Checkbox checked={bind} onChange={e => {setBind(e.target.checked); setChecks(null);}}>
            {tr('byDevice')} · {points.map(p => p.binding.name).join(' / ')}</Checkbox></p>}
        {bind && <>
            <p>{tr('order')} {ids.length} / {count}</p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} value={column}
                    placeholder={tr('deviceColumn')} aria-label={tr('deviceColumn')}
                    onChange={e => { setColumn(e.target.value); setColumnError(''); }} />
                <Button disabled={!devices || !column.trim()} onClick={importDevices}>{tr('matchColumn')}</Button>
            </div>
            {columnError && <p role="alert" style={{ color: '#ffbb62' }}>{columnError}</p>}
            <Select mode="multiple"  dropdownStyle={{zIndex: 12100}} style={{width:'100%'}} loading={!devices} value={ids} optionFilterProp="label"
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
