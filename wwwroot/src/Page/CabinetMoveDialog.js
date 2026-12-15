import React,{useEffect,useRef,useState} from 'react';
import {Modal} from 'antd';
import {t} from '../i18n';
import {loadMoveChoices,loadMoveTarget,loadMoveContext,submitCabinetMove} from './cabinetMove';
import {popupAppearanceProps} from './popupAppearance';
const text=key=>t('cabinetAssets.'+key);
const errorKey=error=>error&&/^cabinetAssets\.[a-zA-Z]+$/.test(error.message)?error.message:'cabinetAssets.loadFailed';
export default function CabinetMoveDialog({cabinetId:cabinet,asset,enabled,onClose,onSuccess,backgroundColor}){
 const [choices,setChoices]=useState(null),[target,setTarget]=useState(''),[column,setColumn]=useState(''),[search,setSearch]=useState('');
 const [spans,setSpans]=useState([]),[start,setStart]=useState(''),[loading,setLoading]=useState(true),[targetLoading,setTargetLoading]=useState(false);
 const [context,setContext]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false);
 const gate=useRef(false),mounted=useRef(true),appearance=popupAppearanceProps(backgroundColor);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  let active=true;setLoading(true);setError('');setChoices(null);setTarget('');setContext(null);
  loadMoveChoices(cabinet,asset.id).then(value=>{if(active){setChoices(value);setTarget(cabinet);setLoading(false);}}).catch(err=>{if(active){setError(errorKey(err));setLoading(false);}});
  return()=>{active=false;};
 },[cabinet,asset.id,retry]);
 useEffect(()=>{
  let active=true;setSpans([]);setStart('');setContext(null);
  if(!choices||!target){setTargetLoading(false);return undefined;}
  setTargetLoading(true);setError('');loadMoveTarget(choices.source,target).then(value=>{if(active){setSpans(value.spans);setStart(value.spans.length?String(value.spans[0].start):'');setTargetLoading(false);}})
   .catch(err=>{if(active){setError(errorKey(err));setTargetLoading(false);}});
  return()=>{active=false;};
 },[choices,target]);
 const prepare=async()=>{
  if(gate.current||!enabled||!target||!start||!choices)return;
  gate.current=true;setBusy(true);setError('');
  try{const value=await loadMoveContext(cabinet,asset.id,target,Number(start));if(mounted.current)setContext(value);}
  catch(err){if(mounted.current)setError(errorKey(err));}finally{gate.current=false;if(mounted.current)setBusy(false);}
 };
 const submit=async()=>{
  if(gate.current||!context||!enabled||locked)return;
  gate.current=true;setBusy(true);setError('');
  try{await submitCabinetMove(context);if(mounted.current)onSuccess();}
  catch(err){if(mounted.current){setError(errorKey(err));setLocked(true);}}finally{gate.current=false;if(mounted.current)setBusy(false);}
 };
 const close=()=>{if(!gate.current)onClose();};
 const filtered=choices?choices.cabinets.filter(row=>(!column||row.column===column)&&row.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())):[];
 return <Modal open centered title={`${text('moveAction')} · ${asset.name||asset.id}`} width={750} footer={null} onCancel={close} closable={!busy} keyboard={!busy} maskClosable={false} zIndex={2300}
  className={`cabinet-assets-modal ${appearance.className}`} style={appearance.style}>
  <div className="ca-operation" onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
   <p className="ca-hint">{text('moveHint')}</p>{error&&<p role="alert" className="ca-warning">{t(error)}</p>}{(loading||targetLoading)&&<p role="status">{text('loading')}</p>}
   {!enabled&&<p role="alert" className="ca-warning">{text('operationRefreshHint')}</p>}
   {!context?<>{choices&&<><p className="ca-operation-identity">{text('moveSource')}: {choices.source.cabinetName||cabinet} · {choices.source.positions.join(', ')} U · {choices.source.positions.length} U</p>
    <div className="ca-operation-fields"><label className="ca-operation-field"><span>{text('column')}</span><select aria-label={text('column')} disabled={busy} value={column} onChange={event=>{setColumn(event.target.value);setTarget('');}}><option value="">{text('all')}</option>{Array.from(new Set(choices.cabinets.map(row=>row.column))).filter(Boolean).map(value=><option key={value} value={value}>{value}</option>)}</select></label>
     <label className="ca-operation-field"><span>{text('moveSearch')}</span><input aria-label={text('moveSearch')} value={search} disabled={busy} onChange={event=>{setSearch(event.target.value);setTarget('');}}/></label>
     <label className="ca-operation-field"><span>{text('moveTarget')} *</span><select aria-label={text('moveTarget')} value={target} disabled={busy} onChange={event=>setTarget(event.target.value)}><option value="">{text('operationChoose')}</option>{filtered.map(row=><option key={row.id} value={row.id}>{row.name}{row.id===cabinet?' · '+text('moveSame'):''}</option>)}</select></label>
     <label className="ca-operation-field"><span>{text('rackPosition')} *</span><select aria-label={text('rackPosition')} value={start} disabled={busy||targetLoading} onChange={event=>setStart(event.target.value)}><option value="">{text('operationChoose')}</option>{spans.map(span=><option key={span.start} value={String(span.start)}>{span.start}–{span.end} U</option>)}</select></label></div>
    {target&&!targetLoading&&!spans.length&&<p className="ca-warning">{text('rackNoSpace')}</p>}</>}
    <button type="button" disabled={busy||loading} onClick={()=>setRetry(n=>n+1)}>{text('refresh')}</button></>
    :<div className="ca-operation-review"><h3>{text('operationConfirmHint')}</h3><p>{asset.name||asset.id} · {context.height} U</p><p>{text('moveSource')}: {context.cabinetName} · {context.positions.join(', ')} U</p><p>{text('moveTarget')}: {context.targetName} · {context.start}–{context.end} U</p><p className="ca-warning">{text('moveImpact')}</p></div>}
   <div className="ca-operation-buttons"><button type="button" disabled={busy} onClick={close}>{text('operationCancel')}</button>{context?<><button type="button" disabled={busy||locked} onClick={()=>setContext(null)}>{text('operationBack')}</button><button type="button" className="ca-operation-primary" disabled={busy||locked||!enabled} onClick={submit}>{text(busy?'operationSubmitting':'operationConfirm')}</button></>
    :<button type="button" className="ca-operation-primary" disabled={!enabled||loading||targetLoading||busy||!start} onClick={prepare}>{text('operationReview')}</button>}</div>
  </div>
 </Modal>;
}
