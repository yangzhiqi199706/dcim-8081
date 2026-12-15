import React,{useEffect,useRef,useState} from 'react';
import {Modal} from 'antd';
import {t} from '../i18n';
import {cabinetId,cabinetText} from './cabinetAssets';
import {loadRackCandidates,recommendCabinetPositions,loadRackContext,submitCabinetRacking,verifyCabinetRacking} from './cabinetRacking';
import {invalidateCabinetSnapshot} from './cabinetAssetsApi';
import {loadOperationChoices,loadOperationPeople} from './cabinetAssetOperations';
import {popupAppearanceProps} from './popupAppearance';
const text=key=>t('cabinetAssets.'+key);
const errorKey=error=>error&&/^cabinetAssets\.[a-zA-Z]+$/.test(error.message)?error.message:'cabinetAssets.loadFailed';
const rackAssetIdentity = asset => [
    asset.name,
    asset.number && `${text('number')}: ${asset.number}`,
    `${text('rackAssetId')}: ${asset.assetId}`,
    asset.model && `${text('model')}: ${asset.model}`,
    `${asset.height} U`,
].filter(Boolean).join(' · ');

const pickStart = (snapshot, row, preferredStart) => {
    const positions = recommendCabinetPositions(snapshot.summary, row.height);
    const position = positions.find(value => value.start === preferredStart) || positions[0];
    return position ? String(position.start) : '';
};

export default function CabinetRackingDialog({cabinetId:cabinet,preferredStart,preferredAssetId,preferredPutoutId,preferredSearch,preferredPage,
    preferredDepartment,preferredPerson,onOpenIntake,enabled,onClose,onSuccess,backgroundColor}){
    const targetAsset = cabinetId(preferredAssetId);
    const targetPutout = cabinetId(preferredPutoutId);
    const targeted = preferredAssetId != null || preferredPutoutId != null;
    const [search,setSearch]=useState(cabinetText(preferredSearch)),[query,setQuery]=useState(cabinetText(preferredSearch));
    const [page,setPage]=useState(Number.isInteger(preferredPage) && preferredPage > 0 ? preferredPage : 1),[retry,setRetry]=useState(0);
    const [listing,setListing]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[departments,setDepartments]=useState([]),[people,setPeople]=useState([]);
    const [candidate,setCandidate]=useState(null),[start,setStart]=useState('');
    const [department,setDepartment]=useState(()=>cabinetId(preferredDepartment)),[person,setPerson]=useState(()=>cabinetId(preferredPerson));
    const initialPersonRef = useRef(cabinetId(preferredPerson));
    const [context,setContext]=useState(null),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false),[peopleLoading,setPeopleLoading]=useState(false);
    const gate=useRef(false),mounted=useRef(true),appearance=popupAppearanceProps(backgroundColor);
    useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
    useEffect(()=>{
        let active=true;setLoading(true);setCandidate(null);setContext(null);setListing(null);setError('');
        Promise.all([loadRackCandidates(cabinet,query,page),loadOperationChoices('repair')]).then(([value,choices]) => {
            if (!active) return;
            if (targeted) {
                const row = value.rows.find(item => item.assetId === targetAsset && item.putoutId === targetPutout);
                setListing({ ...value, rows: row ? [row] : [] });
                if (row && row.height) {
                    setCandidate(row);
                    setStart(pickStart(value.snapshot, row, preferredStart));
                }
            } else {
                setListing(value);
            }
            setDepartments(choices.departments);
            setLoading(false);
        })
            .catch(err=>{if(active){setError(errorKey(err));setLoading(false);}});
        return()=>{active=false;};
    },[cabinet,query,page,retry,targeted,targetAsset,targetPutout,preferredStart]);
    useEffect(()=>{
        let active=true;setPeople([]);
        const presetPerson = initialPersonRef.current;
        initialPersonRef.current = '';
        setPerson('');
        if(!department){setPeopleLoading(false);return undefined;}
        setPeopleLoading(true);loadOperationPeople(department).then(rows=>{if(active){
            setPeople(rows);
            if(presetPerson && rows.some(row=>cabinetId(row.id)===presetPerson))setPerson(presetPerson);
            setPeopleLoading(false);
        }})
            .catch(err=>{if(active){setPeopleLoading(false);setError(errorKey(err));}});
        return()=>{active=false;};
    },[department]);
    const positions=recommendCabinetPositions(listing&&listing.snapshot.summary,candidate&&candidate.height);
    const select=row=>{
        setCandidate(row);setStart(pickStart(listing.snapshot,row,preferredStart));setError('');
    };
    const prepare=async()=>{
        if(gate.current||!enabled||!candidate||!start||!department||!person||!people.some(row=>cabinetId(row.id)===person)){setError('cabinetAssets.operationRequired');return;}
        gate.current=true;setBusy(true);setError('');
        try{const value=await loadRackContext(cabinet,candidate,listing.query,Number(start));if(mounted.current)setContext(value);}
        catch(err){if(mounted.current)setError(errorKey(err));}
        finally{gate.current=false;if(mounted.current)setBusy(false);}
    };
    const submit=async()=>{
        if(gate.current||!enabled||!context||locked)return;
        gate.current=true;setBusy(true);setError('');
        try{await submitCabinetRacking(context,{DeptId:department,EmpId:person},{verifyResult:targeted});if(mounted.current)onSuccess();}
        catch(err){if(mounted.current){setError(errorKey(err));setLocked(true);}}
        finally{gate.current=false;if(mounted.current)setBusy(false);}
    };
    const checkResult = async () => {
        if (gate.current || !context) return;
        gate.current = true;
        setBusy(true);
        try {
            const verified = await verifyCabinetRacking(context);
            if (mounted.current && verified) {
                invalidateCabinetSnapshot(context.cabinetId);
                onSuccess();
            } else if (mounted.current) {
                setError('cabinetAssets.intakeStillUncertain');
            }
        } catch (failure) { if (mounted.current) setError(errorKey(failure)); }
        finally { gate.current = false; if (mounted.current) setBusy(false); }
    };
    const close=()=>{if(!gate.current)onClose();};
    const nameOf=(rows,id,field)=>{const row=rows.find(value=>String(value.id)===id);return row?row[field]||id:id;};
    return <Modal open centered title={text('rackAction')} width={900} footer={null} onCancel={close} closable={!busy} keyboard={!busy} maskClosable={false} zIndex={2300}
        className={`cabinet-assets-modal ${appearance.className}`} style={appearance.style}>
        <div className="ca-operation" onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()}>
            <p className="ca-hint">{text('rackHint')}</p>{error&&<p role="alert" className="ca-warning">{t(error)}</p>}{loading&&<p role="status">{text('loading')}</p>}
            {!enabled&&<p role="alert" className="ca-warning">{text('operationRefreshHint')}</p>}
            {!context?<>
                <div className="ca-tools">{!targeted && <><input aria-label={text('rackSearch')} placeholder={text('rackSearch')} value={search} onChange={event=>setSearch(event.target.value)}/>
                    <button type="button" disabled={loading||busy} onClick={()=>{setQuery(search);setPage(1);setRetry(n=>n+1);}}>{text('rackSearchButton')}</button></>}
                    <button type="button" disabled={loading||busy} onClick={()=>setRetry(n=>n+1)}>{text('refresh')}</button></div>
                {listing&&<><div className="ca-rack-candidates">{listing.rows.map(row=><button type="button" key={row.putoutId} data-rack-candidate={row.putoutId} aria-pressed={candidate&&candidate.putoutId===row.putoutId} disabled={!row.height||busy} onClick={()=>select(row)}>
                    <strong>{row.name||row.number||row.assetId}</strong><span>{row.number} · {row.model} · {row.height?row.height+' U':text('rackHeightMissing')}</span></button>)}{!listing.rows.length&&<div><p>{text(targeted ? 'rackTargetUnavailable' : 'rackNoCandidates')}</p>{!targeted && onOpenIntake && <button type="button" className="ca-operation-primary" disabled={busy || !enabled} onClick={onOpenIntake}>{text('intakeOpenFromRack')}</button>}</div>}</div>
                    <div className="ca-history-pagination"><button type="button" disabled={loading||busy||page<=1} onClick={()=>setPage(n=>n-1)}>{text('historyPrevious')}</button><span>{listing.page} / {listing.pages} · {listing.total}</span><button type="button" disabled={loading||busy||page>=listing.pages} onClick={()=>setPage(n=>n+1)}>{text('historyNext')}</button></div></>}
                {candidate&&<><p className="ca-operation-identity">{rackAssetIdentity(candidate)}</p>{!positions.length&&<p className="ca-warning">{text('rackNoSpace')}</p>}
                    <div className="ca-operation-fields"><label className="ca-operation-field"><span>{text('rackPosition')} *</span><select aria-label={text('rackPosition')} value={start} disabled={busy} onChange={event=>setStart(event.target.value)}><option value="">{text('operationChoose')}</option>{positions.map(position=><option key={position.start} value={String(position.start)}>{position.start}–{position.end} U</option>)}</select></label>
                        <label className="ca-operation-field"><span>{text('operationDepartment')} *</span><select aria-label={text('operationDepartment')} value={department} disabled={busy} onChange={event=>setDepartment(event.target.value)}><option value="">{text('operationChoose')}</option>{departments.filter(row=>cabinetId(row.id)).map(row=><option key={row.id} value={String(row.id)}>{row.DeptName||row.id}</option>)}</select></label>
                        <label className="ca-operation-field"><span>{text('operationPerson')} *</span><select aria-label={text('operationPerson')} value={person} disabled={busy||peopleLoading} onChange={event=>setPerson(event.target.value)}><option value="">{text('operationChoose')}</option>{people.filter(row=>cabinetId(row.id)).map(row=><option key={row.id} value={String(row.id)}>{row.PersonName||row.id}</option>)}</select></label></div>
                </>}
            </>:<div className="ca-operation-review"><h3>{text('operationConfirmHint')}</h3><p>{rackAssetIdentity(context)}</p><p>{text('rackPosition')}: {context.start}–{context.end} U</p><p>{text('operationDepartment')}: {nameOf(departments,department,'DeptName')} · {text('operationPerson')}: {nameOf(people,person,'PersonName')}</p><p className="ca-warning">{text('rackImpact')}</p></div>}
            <div className="ca-operation-buttons"><button type="button" disabled={busy} onClick={close}>{text('operationCancel')}</button>{context?<><button type="button" disabled={busy||locked} onClick={()=>setContext(null)}>{text('operationBack')}</button>
                {targeted && locked ? <button type="button" disabled={busy} onClick={checkResult}>{text('intakeCheckResult')}</button>
                    : <button type="button" className="ca-operation-primary" disabled={busy||locked||!enabled} onClick={submit}>{text(busy?'operationSubmitting':'operationConfirm')}</button>}</>
                :<button type="button" className="ca-operation-primary" disabled={loading||busy||!enabled||!candidate||!start||peopleLoading} onClick={prepare}>{text('operationReview')}</button>}</div>
        </div>
    </Modal>;
}
