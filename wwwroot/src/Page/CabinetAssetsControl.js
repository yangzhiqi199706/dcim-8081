import React, { useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t, getLocale } from '../i18n';
import { cabinetText, normalizeCabinetConfig, normalizeCabinetCatalog, capacityColor, capacityRangeLabel, filterCabinetAssets, buildCabinetUBlocks } from './cabinetAssets';
import { cabinetSession, readCabinetOverview, readCabinetSnapshot, loadCabinetAssetDetail } from './cabinetAssetsApi';
import { createCsv, downloadCsv, exportFilename } from './dataDetailsExport';
import { popupAppearanceProps, popupPalette } from './popupAppearance';
import './CabinetAssets.css';
import CabinetAssetOperationDialog from './CabinetAssetOperationDialog';
import CabinetAssetOwnerDialog from './CabinetAssetOwnerDialog';
import CabinetAssetEditDialog from './CabinetAssetEditDialog';
import CabinetAssetRouteDialog from './CabinetAssetRouteDialog';
import CabinetAssetWorkflowDialog from './CabinetAssetWorkflowDialog';
import CabinetRackingDialog from './CabinetRackingDialog';
import CabinetAssetIntakeDialog, { getLastIntakeOwner } from './CabinetAssetIntakeDialog';
import CabinetMoveDialog from './CabinetMoveDialog';
import CabinetSpacePlanner from './CabinetSpacePlanner';
import {assetWorkflowStatus,filterWorkflowAssets,loadPendingRepair} from './cabinetAssetWorkflow';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';

const text = key => t('cabinetAssets.' + key);
const display = value => value === null || value === undefined || value === '' ? '\u2014' : value;
const failureKey = error => error && error.message === 'cabinetAssets.authRequired' ? error.message : 'cabinetAssets.loadFailed';
const detailFields = ['AssetsNumber', 'AssetsDescribe', 'AssetsTypeName', 'BrandModel', 'ServerName', 'AreaName', 'ULocation',
    'PersonName', 'DeptName', 'GroundingTime', 'GroundingPersonName', 'BuyTime', 'SupplierName', 'WeiBaoEndTime', 'TenantName', 'UTag'];

export default function CabinetAssetsControl({ config: input, width = 220, height = 132, designMode = false, backgroundColor, onCloseDetails }) {
    const config = normalizeCabinetConfig(input);
    const session = cabinetSession(), key = JSON.stringify([config.cabinetId, session]);
    const [state, setState] = useState({ key: '', data: null, full: false, error: '', loading: false });
    const [reload, setReload] = useState(0), [open, setOpen] = useState(false), [now, setNow] = useState(Date.now());
    const lastReload = useRef(reload);
    const full = open || Boolean(onCloseDetails);
    const [visible, setVisible] = useState(() => isFrameActive());
    useEffect(() => {
        setVisible(isFrameActive());
        return subscribeFrameActivity((active) => setVisible(active));
    }, []);
    useEffect(() => { setOpen(false); }, [key, designMode]);
    useEffect(() => {
        const changed = event => {
            if (event.detail && event.detail.cabinetId === config.cabinetId) {
                setState(previous => ({ ...previous, error: 'cabinetAssets.stale' }));
                setReload(n => n + 1);
            }
        };
        window.addEventListener('cabinet-assets-changed', changed);
        return () => window.removeEventListener('cabinet-assets-changed', changed);
    }, [config.cabinetId]);
    useEffect(() => {
        if (designMode || !visible || !config.cabinetId) return undefined;
        let active = true, timer;
        const update = async () => {
            const force = lastReload.current !== reload;
            lastReload.current = reload;
            setState(previous => previous.key === key
                ? { ...previous, loading: true } : { key, data: null, full: false, error: '', loading: true });
            try {
                const read = full ? readCabinetSnapshot : readCabinetOverview;
                const data = await read(config.cabinetId, force);
                if (active && cabinetSession() === session) {
                    setState({ key, data, full, loading: false, error: '' });
                    setNow(Date.now());
                }
            } catch (error) {
                if (active && cabinetSession() === session) setState(previous => ({
                    ...previous, key, loading: false, error: failureKey(error),
                }));
            }
            if (active && config.refreshSeconds) timer = setTimeout(update, config.refreshSeconds * 1000);
        };
        update();
        return () => { active = false; clearTimeout(timer); };
        // key scopes every result to its cabinet and existing authenticated session.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, config.refreshSeconds, reload, designMode, visible, full]);
    useEffect(() => {
        if (designMode || !visible) return undefined;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 5000);
        return () => clearInterval(timer);
    }, [designMode, visible]);
    const current = state.key === key ? state : { data: null, error: '', loading: Boolean(config.cabinetId) };
    const data = current.data;
    const stale = data && now - data.checkedAt > Math.max(120000, config.refreshSeconds * 2000);
    const enabled = Boolean(data) && !current.error && !stale;
    const dialogData = current.full ? data : null;
    const dialogLoading = current.loading || (!dialogData && !current.error);
    const summary = data && data.summary;
    const cabinet = data && normalizeCabinetCatalog([data.cabinet])[0];
    const name = cabinet ? cabinet.name : config.cabinetName || text('title');
    const rate = enabled && summary ? summary.rate : null;
    const fill = capacityColor(rate, config);
    const useCapacityStrip = config.appearance !== 'fill';
    const cardBackground = { dark: '#13253a', transparent: 'transparent' }[config.appearance] || fill;
    const appearanceClass = useCapacityStrip ? ' ca-card-' + config.appearance : '';
    const compact = config.compact || Number(height) < 112 || Number(width) < 180;
    const micro = Number(width) < 110;
    const percent = rate === null ? '\u2014' : rate.toFixed(1).replace(/\.0$/, '') + '%';
    const hint = designMode ? text('designHint') : !config.cabinetId ? text('unbound') : current.error ? t(current.error)
        : !data ? text('loading') : stale ? text('stale') : !summary.valid ? text('capacityUnknown') : `${text('assetCount')}: ${summary.assets.length}`;
    const microHint = text(designMode ? 'micro_design' : !config.cabinetId ? 'micro_unbound' : current.error ? 'micro_error'
        : !data ? 'micro_loading' : stale ? 'micro_stale' : !summary.valid ? 'micro_unknown' : 'free');
    if (onCloseDetails) return <CabinetAssetsDialog key={key} name={name} config={config} data={dialogData} enabled={enabled && Boolean(dialogData)}
        error={current.error} loading={dialogLoading} onRefresh={() => setReload(n => n + 1)} onClose={onCloseDetails} readOnly />;
    return <div className="cabinet-assets-control" style={{ width, height }} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
        <button type="button" className={`cabinet-assets-card${compact ? ' ca-card-compact' : ''}${micro ? ' ca-card-micro' : ''}${appearanceClass}`}
            style={{ width, height, backgroundColor: cardBackground, color: useCapacityStrip ? '#e2edf8' : popupPalette(fill).text,
                borderColor: useCapacityStrip ? fill : undefined }} title={`${name} / ${text('occupied')}: ${percent} / ${hint}`}
            aria-label={`${text('open')}: ${name}`} aria-haspopup="dialog" disabled={designMode || !config.cabinetId} onClick={() => setOpen(true)}>
            <span className="ca-card-heading"><svg aria-hidden="true" width="18" height="22" viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="2" y="1" width="16" height="22" rx="2" /><path d="M5 7h10M5 12h10M5 17h10" />
            </svg><strong>{name}</strong><span className="ca-card-percent" title={text('occupied')}>{percent}</span></span>
            {config.showLocation && !compact && <span className="ca-card-location">{cabinet ? [cabinet.areaName, cabinet.serverName].filter(Boolean).join(' / ') : '\u00a0'}</span>}
            {config.showCapacity && (micro ? <span className="ca-card-capacity"><b>{display(enabled && summary ? summary.free : null)}</b><small>U</small></span>
                : <span className="ca-card-capacity">{text('free')} <b>{display(enabled && summary ? summary.free : null)}</b> U <small>/ {display(summary && summary.total)} U</small></span>)}
            <span className="ca-card-hint">{micro ? microHint : hint}</span>
            <span className="ca-meter" aria-hidden="true"><span className="ca-meter-fill" style={{ width: `${rate === null ? 0 : rate}%`, backgroundColor: useCapacityStrip ? fill : 'currentColor' }} /></span>
        </button>
        {open && <CabinetAssetsDialog key={key} name={name} config={config} data={dialogData} enabled={enabled && Boolean(dialogData)} error={current.error} loading={dialogLoading}
            onRefresh={() => setReload(n => n + 1)} onClose={() => setOpen(false)} backgroundColor={backgroundColor} />}
    </div>;
}

function CabinetAssetsDialog({ name, config, data, enabled, error, loading, onRefresh, onClose, backgroundColor, readOnly = false }) {
    const { cabinetId, thresholds, colors } = config;
    const [query, setQuery] = useState(''), [sort, setSort] = useState('u'), [selected, setSelected] = useState('');
    const [detail, setDetail] = useState({ id: '', data: null, error: '', loading: false }), [retry, setRetry] = useState(0);
    const [exportState, setExportState] = useState('');
    const [operation, setOperation] = useState(null), [operationMessage, setOperationMessage] = useState('');
    const [ownerEdit, setOwnerEdit] = useState(null), [assetEdit, setAssetEdit] = useState(null), [routeQuery, setRouteQuery] = useState(null), [detailMessage, setDetailMessage] = useState('');
    const [statusFilter,setStatusFilter]=useState('all'),[records,setRecords]=useState(null);
    const [rack,setRack]=useState(null);
    const [intake, setIntake] = useState(null);
    const [moving,setMoving]=useState(null);
    const [location,setLocation]=useState(null);
    const uNodes=useRef(new Map());
    const [workflow,setWorkflow]=useState({key:'',loading:false,failed:false,repairs:{}});
    const summary = data && data.summary;
    const allAssets = summary ? summary.assets : [];
    const assetKey = JSON.stringify(allAssets.map(asset => asset.id));
    const snapshotKey=JSON.stringify([cabinetId,data && data.checkedAt,allAssets.map(asset=>[asset.id,asset.statuses])]);
    const canLocate=Boolean(enabled&&!loading&&summary&&summary.valid);
    const layoutKey=JSON.stringify([snapshotKey,canLocate,summary&&summary.slots.map(slot=>[slot.position,slot.assetId,slot.status])]);
    const located=canLocate&&location&&location.key===layoutKey?location:null;
    useEffect(()=>setLocation(null),[layoutKey]);
    useEffect(()=>{
        if(!located)return;
        const node=uNodes.current.get(Math.max(...located.positions));
        if(node&&node.scrollIntoView)node.scrollIntoView({block:'nearest',inline:'nearest'});
    },[located]);
    const locateSpace=span=>setLocation(previous=>span?{key:layoutKey,kind:'space',positions:Array.from({length:span.end-span.start+1},(_,i)=>span.start+i)}
        :previous&&previous.kind==='space'?null:previous);
    useEffect(()=>{
        if(!enabled || !data)return undefined;
        let active=true;
        const ids=allAssets.filter(asset=>asset.statuses.includes('maintenance')).map(asset=>asset.id);
        setWorkflow({key:snapshotKey,loading:ids.length>0,failed:false,repairs:{}});
        if(ids.length)Promise.allSettled(ids.map(id=>loadPendingRepair(id))).then(results=>{
            if(!active)return;
            const repairs={};let failed=false;
            results.forEach((result,index)=>{if(result.status==='fulfilled')repairs[ids[index]]=result.value;else failed=true;});
            setWorkflow({key:snapshotKey,loading:false,failed,repairs});
        });
        return ()=>{active=false;};
        // Metadata is queried only for maintenance assets in the open cabinet dialog.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    },[snapshotKey,enabled]);
    const currentWorkflow=workflow.key===snapshotKey?workflow:{loading:false,failed:false,repairs:{}};
    const workflowAssets=allAssets.map(asset=>({...asset,workflowStatus:assetWorkflowStatus(asset,currentWorkflow.repairs[asset.id])}));
    const selectedAsset = workflowAssets.find(asset => asset.id === selected);
    useEffect(()=>{if(records && !allAssets.some(asset=>asset.id===records.asset.id))setRecords(null);},[assetKey,records,allAssets]);
    useEffect(() => { if (routeQuery && !allAssets.some(asset => asset.id === routeQuery.id)) setRouteQuery(null); }, [assetKey, routeQuery, allAssets]);
    useEffect(() => { if (!selectedAsset) { setSelected(''); setOwnerEdit(null); setAssetEdit(null); } }, [assetKey, selectedAsset]);
    useEffect(() => { setDetailMessage(''); }, [selected]);
    useEffect(() => {
        if (!selected || !selectedAsset || !enabled) return undefined;
        let active = true;setDetail({ id: selected, data: null, error: '', loading: true });
        loadCabinetAssetDetail(selected, JSON.parse(assetKey)).then(value => { if (active) setDetail({ id: selected, data: value, error: '', loading: false }); })
            .catch(error => { if (active) setDetail({ id: selected, data: null, error: failureKey(error), loading: false }); });
        return () => { active = false; };
        // Only an ID from the current cabinet can be requested.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected, assetKey, enabled, retry]);
    const assets = filterWorkflowAssets(filterCabinetAssets(workflowAssets, query),statusFilter).slice().sort((a, b) => sort === 'name'
        ? a.name.localeCompare(b.name, getLocale(), { numeric: true }) : sort === 'number' ? a.number.localeCompare(b.number, getLocale(), { numeric: true }) : a.positions[0] - b.positions[0]);
    const appearance = popupAppearanceProps(backgroundColor);
    const exportRows = () => {
        try {
            const headers = ['cabinet', 'name', 'number', 'model', 'positions', 'assetStatus', 'ip', 'serial', 'queriedAt'].map(text);
            const csv = createCsv(headers, assets.map(asset => [name, asset.name, asset.number, asset.model, asset.positions.join(', '), text('workflow_'+asset.workflowStatus),asset.ip, asset.serial,
                new Date(data.checkedAt).toLocaleString(getLocale(), { hour12: false })]));
            downloadCsv(exportFilename('cabinet-assets', name), csv);setExportState(text('exported'));
        } catch (error) { setExportState(text('exportFailed')); }
    };
    const checked = data ? new Date(data.checkedAt).toLocaleString(getLocale(), { hour12: false }) : '\u2014';
    const item = selectedAsset;
    const currentDetail = detail.id === selected ? detail : { data: null, loading: true, error: '' };
    const showRecords=(asset,kind)=>{setOperationMessage('');setRecords({asset,kind});};
    const actions = (asset, includeEdit = false) => <span className="ca-asset-actions"><button type="button" className="ca-action" disabled={!canLocate}
        onClick={()=>setLocation({key:layoutKey,kind:'asset',assetId:asset.id,name:asset.name||asset.id,positions:asset.positions})}>{text('locateAction')}</button>
        <button type="button" className="ca-action" data-asset-routes={asset.id} disabled={!enabled}
            onClick={()=>{setOperationMessage('');setDetailMessage('');setRouteQuery(asset);}}>{text('routeQueryAction')}</button>
        {!readOnly && <><button type="button" className="ca-action" disabled={!enabled} onClick={()=>showRecords(asset,'changes')}>{text('assetRecords')}</button>
        {asset.statuses.includes('maintenance')?<button type="button" className="ca-action" disabled={!enabled} onClick={()=>showRecords(asset,'repairs')}>{text('repairProgress')}</button>
            :['repair', 'offrack'].map(action => <button type="button" key={action} className="ca-action"
        disabled={!enabled || loading || !summary.valid || asset.statuses.some(status => status !== 'installed')}
        onClick={() => { setOperationMessage('');setOperation({ asset, action }); }}>{text(action === 'repair' ? 'repairAction' : 'offrackAction')}</button>)}
        <button type="button" className="ca-action" disabled={!enabled||loading||!summary.valid||asset.statuses.some(status=>status!=='installed')} onClick={()=>{setOperationMessage('');setMoving(asset);}}>{text('moveAction')}</button>
        {includeEdit && <button type="button" className="ca-action ca-action-primary" data-asset-edit={asset.id} disabled={!enabled||loading||currentDetail.loading} onClick={()=>{setDetailMessage('');setAssetEdit(asset);}}>{text('editAssetAction')}</button>}</>}</span>;
    return <Modal open centered title={`${text('title')} \u00b7 ${name}`} footer={null} onCancel={onClose} width={1240}
        className={`cabinet-assets-modal ${appearance.className}`} style={appearance.style} zIndex={2100} maskClosable={false}>
        <div className="ca-panel" onClick={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}
            onKeyDown={event => { if (event.key !== 'Escape') event.stopPropagation(); }}>
            <div className="ca-summary">{['total', 'used', 'free', 'reserved', 'longestFree'].map(field => <div key={field}>
                <span>{text(field)}</span><strong>{display(summary && (enabled || field === 'total' || field === 'reserved') ? summary[field] : null)} <small>U</small></strong>
            </div>)}<div><span>{text('assetCount')}</span><strong>{allAssets.length}</strong></div></div>
            <div className="ca-capacity-legend" role="group" aria-label={text('capacityLegend')}>
                <span>{text('capacityLegend')}</span>
                {colors.map((color, index) => <span key={index}>
                    <i aria-hidden="true" style={{ backgroundColor: color }} />{capacityRangeLabel(thresholds, index)}
                </span>)}
            </div>
            <p className="ca-hint">{text('capacityHint')}</p>
            {error && <p role="alert" className="ca-warning">{t(error)} {data ? text('cachedHint') : ''}</p>}
            {!error && data && !enabled && <p role="alert" className="ca-warning">{text('stale')}</p>}
            {summary && !summary.valid && <p role="alert" className="ca-warning">{text('capacityUnknown')}</p>}
            {currentWorkflow.loading && <p role="status" className="ca-hint">{text('workflowLoading')}</p>}
            {currentWorkflow.failed && <p role="alert" className="ca-warning">{text('workflowPartial')}</p>}
            <div className="ca-tools"><input aria-label={text('search')} placeholder={text('search')} value={query} onChange={event => setQuery(event.target.value)} />
                <select aria-label={text('statusFilter')} value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}>{['all','abnormal','installed','repairing','external','returning','reserved','disabled','rented','other','unverified'].map(value=><option key={value} value={value}>{text('workflow_'+value)}</option>)}</select>
                <select aria-label={text('sort')} value={sort} onChange={event => setSort(event.target.value)}>{['u', 'name', 'number'].map(key => <option key={key} value={key}>{text('sort_' + key)}</option>)}</select>
                <button type="button" onClick={onRefresh} disabled={loading}>{text(loading ? 'loading' : 'refresh')}</button>
                <button type="button" onClick={exportRows} disabled={!enabled || !assets.length}>{text('export')}</button>
                {!readOnly && <button type="button" disabled={!enabled || loading} onClick={() => { setOperationMessage(''); setIntake({}); }}>{text('intakeAction')}</button>}
                {!readOnly && <button type="button" disabled={!enabled||loading||!summary.valid} onClick={()=>setRack({})}>{text('rackAction')}</button>}
            </div>
            <CabinetSpacePlanner resetKey={layoutKey} summary={summary} enabled={canLocate}
                activeStart={located&&located.kind==='space'?located.positions[0]:null} onLocate={locateSpace} onRack={readOnly ? undefined : start=>setRack({preferredStart:start})}/>
            {located&&<p className="ca-location" role="status">{text('locateCurrent')}: {located.name&&`${located.name} · `}{located.positions.join(', ')} U
                <button type="button" onClick={()=>setLocation(null)}>{text('locateClear')}</button></p>}
            <div className="ca-content"><div className="ca-u-view"><h3>{text('uView')}</h3><div className="ca-u-scroll">
                {buildCabinetUBlocks(summary ? summary.slots : []).map(block => <div key={block.positions[0]} data-u-position={block.positions[0]}
                    ref={node=>block.positions.forEach(position=>node?uNodes.current.set(position,node):uNodes.current.delete(position))}
                    className={`ca-u-block ca-slot-${block.status}${located&&block.positions.some(position=>located.positions.includes(position))?' ca-u-located':''}`} style={{ height: block.span * 28 }}>
                    <div className="ca-u-labels">{block.positions.map(position => <b className="ca-u-label" key={position}>{position} U</b>)}</div>
                    <button type="button" className={block.span === 2 ? 'ca-u-asset ca-u-asset-compact' : 'ca-u-asset'} data-asset-id={block.assetId || undefined} disabled={!enabled||(!block.assetId&&(readOnly||block.status!=='free'||loading||!summary.valid))}
                        onClick={() => block.assetId?setSelected(block.assetId):setRack({preferredStart:block.positions[0]})} title={`${block.positions.slice().reverse().join(', ')} U / ${text('status_' + block.status)}`}>
                        <strong>{block.assetId ? block.name || block.assetId : text('status_' + block.status)}</strong>
                        {block.assetId && block.span > 1 && <><span>{block.number}</span><small>{block.positions[block.span - 1]}{'\u2013'}{block.positions[0]} U · {block.span} U</small></>}
                        {block.assetId && block.span > 1 && <small>{text('workflow_'+(workflowAssets.find(asset=>asset.id===block.assetId)||{}).workflowStatus)}</small>}
                    </button>
                </div>)}
                {(!summary || !summary.slots.length) && <p className="ca-empty">{text(loading ? 'loading' : 'noSlots')}</p>}
            </div></div>
                <div className="ca-assets-table"><table><thead><tr>{['name', 'number', 'model', 'positions', 'assetStatus','ip', 'serial', 'operations'].map(key => <th key={key}>{text(key)}</th>)}</tr></thead>
                    <tbody>{assets.map(asset => <tr key={asset.id} className={located&&located.assetId===asset.id?'ca-asset-located':undefined}><td><button type="button" data-cabinet-asset={asset.id} disabled={!enabled}
                        onClick={() => setSelected(asset.id)}>{asset.name || asset.id}</button></td><td>{display(asset.number)}</td><td>{display(asset.model)}</td>
                        <td>{asset.positions.join(', ')}</td><td><span className={`ca-status ca-status-${asset.workflowStatus}`}>{text('workflow_'+asset.workflowStatus)}</span></td><td>{display(asset.ip)}</td><td>{display(asset.serial)}</td><td>{actions(asset)}</td></tr>)}
                    {!assets.length && <tr><td colSpan={8} className="ca-empty">{text(query || statusFilter!=='all' ? 'noMatches' : 'noAssets')}</td></tr>}
                    </tbody></table></div>
            </div>
            <div className="ca-footer"><span>{text('queriedAt')}: {checked}</span><span>{assets.length} / {allAssets.length}</span></div>
            {exportState && <p role="status">{exportState}</p>}
            {operationMessage && <p role="status">{operationMessage}</p>}
            {selected && item && enabled && <Modal open centered width={750} title={`${text('assetDetail')} \u00b7 ${item.name || item.id}`} footer={null}
                onCancel={() => { setSelected(''); setOwnerEdit(null); setAssetEdit(null); setDetailMessage(''); }} className={`cabinet-assets-modal ${appearance.className}`} style={appearance.style} zIndex={2200} maskClosable={false}>
                <div className="ca-detail" onClick={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}
                    onKeyDown={event => { if (event.key !== 'Escape') event.stopPropagation(); }}>
                    {currentDetail.loading && <p role="status">{text('loading')}</p>}
                    {currentDetail.error && <p role="alert">{t(currentDetail.error)} <button type="button" onClick={() => setRetry(n => n + 1)}>{text('refresh')}</button></p>}
                    {detailMessage && <p role="status" className="ca-detail-status">{detailMessage}</p>}
                    {actions(item, true)}
                    <dl>{[['ip', item.ip], ['serial', item.serial], ...detailFields.map(key => [key, currentDetail.data && currentDetail.data[key]])].map(([key, value]) => {
                        const editableOwner = !readOnly && (key === 'PersonName' || key === 'DeptName');
                        return <div key={key} className={editableOwner ? 'ca-detail-editable-item' : undefined}>
                            <dt>{text('detail_' + key)}</dt>
                            <dd className={editableOwner ? 'ca-detail-editable-value' : undefined}>
                                <span>{display(cabinetText(value))}</span>
                                {editableOwner && <button
                                    type="button"
                                    className="ca-detail-edit-btn"
                                    data-owner-edit={key}
                                    disabled={!enabled || loading || currentDetail.loading}
                                    onClick={() => {
                                        setDetailMessage('');
                                        setOwnerEdit({ asset: item, focusField: key === 'PersonName' ? 'EmpId' : 'DeptId' });
                                    }}
                                >{text('ownerEditAction')}</button>}
                            </dd>
                        </div>;
                    })}</dl>
                </div>
            </Modal>}
            {ownerEdit && <CabinetAssetOwnerDialog cabinetId={cabinetId} asset={ownerEdit.asset} focusField={ownerEdit.focusField}
                enabled={enabled && !loading} backgroundColor={backgroundColor} onClose={() => setOwnerEdit(null)}
                onSuccess={() => { setOwnerEdit(null); setDetailMessage(text('ownerUpdated')); setRetry(n => n + 1); }} />}
            {assetEdit && <CabinetAssetEditDialog cabinetId={cabinetId} asset={assetEdit}
                enabled={enabled && !loading} backgroundColor={backgroundColor} onClose={() => setAssetEdit(null)}
                onSuccess={() => { setAssetEdit(null); setDetailMessage(text('editAssetUpdated')); setRetry(n => n + 1); }} />}
            {operation && <CabinetAssetOperationDialog cabinetId={cabinetId} asset={operation.asset} action={operation.action}
                enabled={enabled && !loading && Boolean(summary && summary.valid)} backgroundColor={backgroundColor} onClose={() => setOperation(null)}
                onSuccess={() => { setOperation(null);setSelected('');setOperationMessage(text('operationSucceeded')); }} />}
            {records && <CabinetAssetWorkflowDialog cabinetId={cabinetId} asset={records.asset} allowedIds={JSON.parse(assetKey)} initialKind={records.kind}
                enabled={enabled && !loading && Boolean(summary && summary.valid)} backgroundColor={backgroundColor} onClose={()=>setRecords(null)} onChanged={()=>setSelected('')}/>}
            {routeQuery && <CabinetAssetRouteDialog asset={routeQuery} allowedIds={JSON.parse(assetKey)}
                backgroundColor={backgroundColor} onClose={()=>setRouteQuery(null)} />}
            {intake && <CabinetAssetIntakeDialog cabinetId={cabinetId} cabinet={data && data.cabinet} cabinetName={name}
                summary={summary} preferredStart={intake.preferredStart}
                enabled={enabled && !loading} backgroundColor={backgroundColor} onClose={() => setIntake(null)}
                onSuccess={() => { setIntake(null); setOperationMessage(text('operationSucceeded')); }}
                onRack={selection => {
                    const savedOwner = getLastIntakeOwner();
                    setIntake(null);
                    setRack({
                        ...(intake.preferredStart ? { preferredStart: intake.preferredStart } : {}),
                        ...(savedOwner ? { preferredDepartment: savedOwner.DeptId, preferredPerson: savedOwner.EmpId } : {}),
                        ...(selection || {}),
                    });
                }} />}
            {rack&&<CabinetRackingDialog cabinetId={cabinetId} preferredStart={rack.preferredStart} preferredAssetId={rack.preferredAssetId}
                preferredPutoutId={rack.preferredPutoutId} preferredSearch={rack.preferredSearch} preferredPage={rack.preferredPage}
                preferredDepartment={rack.preferredDepartment} preferredPerson={rack.preferredPerson}
                onOpenIntake={readOnly ? undefined : () => { const start = rack.preferredStart; setRack(null); setIntake({ preferredStart: start }); }}
                enabled={enabled&&!loading&&Boolean(summary&&summary.valid)} backgroundColor={backgroundColor}
                onClose={()=>setRack(null)} onSuccess={()=>{setRack(null);setOperationMessage(text('operationSucceeded'));}}/>}
            {moving&&<CabinetMoveDialog cabinetId={cabinetId} asset={moving} enabled={enabled&&!loading&&Boolean(summary&&summary.valid)} backgroundColor={backgroundColor} onClose={()=>setMoving(null)}
                onSuccess={()=>{setMoving(null);setSelected('');setOperationMessage(text('operationSucceeded'));}}/>}
        </div>
    </Modal>;
}
