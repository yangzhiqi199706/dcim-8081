import React, {useEffect,useRef,useState} from 'react';
import {Modal} from 'antd';
import {t} from '../i18n';
import {cabinetId,cabinetText} from './cabinetAssets';
import {loadAssetHistory,loadRepairTransitionContext,repairCompletionFields,submitRepairTransition} from './cabinetAssetWorkflow';
import {popupAppearanceProps} from './popupAppearance';

const text = key => t('cabinetAssets.'+key);
const errorKey = error => error && /^cabinetAssets\.[a-zA-Z]+$/.test(error.message) ? error.message : 'cabinetAssets.loadFailed';
const shown = value => cabinetText(value) || '\u2014';
const dateNow = () => {const value=new Date();return new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const repairStatus = row => row.RepairStatus === 'true' ? 'repairComplete' : row.RepairStatus === 'returning' && row.RepairType === 'DF' ? 'workflow_returning' : row.RepairStatus === 'false' ? 'repairPending' : 'workflow_unverified';

export default function CabinetAssetWorkflowDialog({cabinetId: cabinet,asset,allowedIds,enabled,initialKind='changes',onClose,onChanged,backgroundColor}) {
    const [kind,setKind]=useState(initialKind),[page,setPage]=useState(1),[retry,setRetry]=useState(0),[transition,setTransition]=useState(null);
    const [state,setState]=useState({loading:true,error:'',data:null}),[notice,setNotice]=useState('');
    const scope=JSON.stringify(allowedIds),appearance=popupAppearanceProps(backgroundColor);
    useEffect(()=>{
        let active=true;setState({loading:true,error:'',data:null});
        loadAssetHistory(asset.id,JSON.parse(scope),kind,page).then(data=>{if(active)setState({loading:false,error:'',data});})
            .catch(error=>{if(active)setState({loading:false,error:errorKey(error),data:null});});
        return ()=>{active=false;};
    },[asset.id,scope,kind,page,retry]);
    const switchKind=value=>{setKind(value);setPage(1);setNotice('');};
    return <Modal open centered title={`${text('assetRecords')} · ${asset.name || asset.id}`} footer={null} width={900} onCancel={onClose} maskClosable={false} zIndex={2250}
        className={`cabinet-assets-modal ${appearance.className}`} style={appearance.style}>
        <div className="ca-workflow" onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
            <div className="ca-history-tabs" role="tablist" aria-label={text('assetRecords')}>{['changes','repairs'].map(value=><button type="button" role="tab" key={value} aria-selected={kind===value} onClick={()=>switchKind(value)}>{text(value==='changes'?'changeRecords':'repairRecords')}</button>)}
                <button type="button" disabled={state.loading} onClick={()=>setRetry(n=>n+1)}>{text('refresh')}</button></div>
            {notice && <p role="status">{notice}</p>}
            {state.loading && <p role="status">{text('loading')}</p>}
            {state.error && <p role="alert" className="ca-warning">{t(state.error)}</p>}
            <div className="ca-history-scroll">{state.data && state.data.rows.map((row,index)=><article className="ca-history-record" key={cabinetId(row.id)||index}>
                {kind==='changes'?<><h3>{shown(row.ChangeType)}</h3><p>{shown(row.ChangeDescribe)}</p><div className="ca-history-meta"><span>{text('historyOperator')}: {shown(row.PersonName)}</span><time>{shown(row.create_time)}</time></div></>
                    :<><div className="ca-history-heading"><h3>{shown(row.RepairNumber)}</h3><span className="ca-status ca-status-repairing">{text(repairStatus(row))}</span></div>
                        <dl>{[['repairType',row.RepairType==='FR'?text('repairFR'):row.RepairType==='DF'?text('repairDF'):row.RepairType],['repairTime',row.RepairTime],['repairHandler',row.RepairEmp],['operationPerson',row.PersonName],['repairFault',row.FaultDescribe],['repairResult',row.RepairResult],['finishTime',row.FinishTime],['returnTime',row.ReturnTime],['returnPerson',row.ReturnPersonName]].map(([key,value])=><div key={key}><dt>{text(key)}</dt><dd>{shown(value)}</dd></div>)}</dl>
                        {!cabinetId(row.InstallId) && ['FR','DF'].includes(row.RepairType) && cabinetId(row.id) && <div className="ca-asset-actions">
                            {row.RepairStatus==='false' && <button type="button" disabled={!enabled} onClick={()=>{setNotice('');setTransition({repairId:String(row.id),action:'finish'});}}>{text('finishRepair')}</button>}
                            {row.RepairStatus==='returning' && row.RepairType==='DF' && <button type="button" disabled={!enabled} onClick={()=>{setNotice('');setTransition({repairId:String(row.id),action:'return'});}}>{text('confirmReturn')}</button>}
                        </div>}
                    </>}
            </article>)}</div>
            {state.data && !state.data.rows.length && <p className="ca-empty">{text('historyEmpty')}</p>}
            {state.data && <div className="ca-history-pagination"><button type="button" disabled={state.loading||page<=1} onClick={()=>setPage(n=>n-1)}>{text('historyPrevious')}</button>
                <span>{state.data.page} / {state.data.pages} · {text('historyTotal')}: {state.data.total}</span>
                <button type="button" disabled={state.loading||page>=state.data.pages} onClick={()=>setPage(n=>n+1)}>{text('historyNext')}</button></div>}
            {transition && <RepairTransitionDialog key={transition.repairId+transition.action} cabinet={cabinet} asset={asset} {...transition} enabled={enabled} backgroundColor={backgroundColor}
                onClose={()=>setTransition(null)} onSuccess={()=>{setTransition(null);setNotice(text('operationSucceeded'));setRetry(n=>n+1);onChanged();}}/>}
        </div>
    </Modal>;
}

function RepairTransitionDialog({cabinet,asset,repairId,action,enabled,backgroundColor,onClose,onSuccess}) {
    const [context,setContext]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[loading,setLoading]=useState(true);
    const [fields,setFields]=useState({FinishDate:dateNow(),Result:''}),[review,setReview]=useState(false),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false);
    const guard=useRef(false),active=useRef(true),appearance=popupAppearanceProps(backgroundColor);
    useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
    useEffect(()=>{
        let current=true;setLoading(true);setError('');setContext(null);
        loadRepairTransitionContext(cabinet,asset.id,repairId,action).then(value=>{if(current){setContext(value);setLoading(false);}})
            .catch(err=>{if(current){setError(errorKey(err));setLoading(false);}});
        return()=>{current=false;};
    },[cabinet,asset.id,repairId,action,retry]);
    const prepare=()=>{try{if(action==='finish')repairCompletionFields(context,fields);setReview(true);setError('');}catch(err){setError(errorKey(err));}};
    const submit=async()=>{
        if(guard.current||!context||!review||!enabled||locked)return;
        guard.current=true;setBusy(true);setError('');
        try{await submitRepairTransition(context,action,fields);if(active.current)onSuccess();}
        catch(err){if(active.current){setError(errorKey(err));setLocked(true);}}
        finally{guard.current=false;if(active.current)setBusy(false);}
    };
    const close=()=>{if(!guard.current)onClose();};
    return <Modal open centered title={`${text(action==='finish'?'finishRepair':'confirmReturn')} · ${asset.name || asset.id}`} width={690} footer={null} onCancel={close} closable={!busy} keyboard={!busy} maskClosable={false} zIndex={2400}
        className={`cabinet-assets-modal ${appearance.className}`} style={appearance.style}>
        <div className="ca-operation" onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
            {loading && <p role="status">{text('loading')}</p>}{error && <p role="alert" className="ca-warning">{t(error)}</p>}
            {!enabled && <p role="alert" className="ca-warning">{text('operationRefreshHint')}</p>}
            {!loading&&!context&&<button type="button" onClick={()=>setRetry(n=>n+1)}>{text('refresh')}</button>}
            {context && <><p className="ca-operation-identity">{context.name} · {context.positions.join(', ')} U · {text(context.repairType==='DF'?'repairDF':'repairFR')}</p>
                <p>{text('repairTime')}: {context.repairTime}</p><p>{text('repairFault')}: {shown(context.fault)}</p>
                {action==='finish'&&!review&&<div className="ca-operation-fields"><label className="ca-operation-field"><span>{text('finishTime')} *</span><input type="datetime-local" aria-label={text('finishTime')} value={fields.FinishDate} onChange={event=>setFields({...fields,FinishDate:event.target.value})}/></label>
                    <label className="ca-operation-field"><span>{text('repairResult')} *</span><textarea rows={3} maxLength={255} aria-label={text('repairResult')} value={fields.Result} onChange={event=>setFields({...fields,Result:event.target.value})}/></label></div>}
                {action==='return'&&<><p>{text('finishTime')}: {shown(context.finishTime)}</p><p>{text('repairResult')}: {shown(context.result)}</p></>}
                {review&&<div className="ca-operation-review"><h3>{text('operationConfirmHint')}</h3>{action==='finish'&&<><p>{text('finishTime')}: {fields.FinishDate.replace('T',' ')}</p><p>{text('repairResult')}: {fields.Result}</p></>}
                    <p className="ca-warning">{text(action==='return'?'returnImpact':context.repairType==='DF'?'finishDFImpact':'finishFRImpact')}</p></div>}
            </>}
            <div className="ca-operation-buttons"><button type="button" disabled={busy} onClick={close}>{text('operationCancel')}</button>
                {review?<><button type="button" disabled={busy||locked} onClick={()=>setReview(false)}>{text('operationBack')}</button><button type="button" className="ca-operation-primary" disabled={!enabled||busy||locked} onClick={submit}>{text(busy?'operationSubmitting':'operationConfirm')}</button></>
                    :<button type="button" className="ca-operation-primary" disabled={!context||loading||!enabled} onClick={prepare}>{text('operationReview')}</button>}
            </div>
        </div>
    </Modal>;
}
