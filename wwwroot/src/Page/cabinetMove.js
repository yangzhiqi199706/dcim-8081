import {cabinetId,cabinetText,normalizeCabinetCatalog} from './cabinetAssets';
import {cabinetAssetRequest,loadCabinetSnapshot,loadCabinetCatalog,invalidateCabinetSnapshot} from './cabinetAssetsApi';
import {loadCabinetOperationContext,runCabinetMutation,commitCabinetMutation} from './cabinetAssetOperations';
import {recommendCabinetPositions} from './cabinetRacking';
const fail=key=>{throw new Error('cabinetAssets.'+key);};
export const movePositions=(summary,assetId,positions,same)=>{
    if(!Array.isArray(positions)||!positions.length||positions.some((n,i)=>!Number.isInteger(n)||n<1||(i>0&&n!==positions[i-1]+1)))return [];
    const target={...summary,slots:((summary&&summary.slots)||[]).map(slot=>same&&slot.assetId===assetId&&slot.status==='installed'?{...slot,assetId:'',status:'free',free:true}:slot)};
    return recommendCabinetPositions(target,positions.length).filter(span=>!same||span.start!==positions[0]);
};
export const loadMoveChoices=async(cabinet,asset,request=cabinetAssetRequest)=>{
    const [source,catalog]=await Promise.all([loadCabinetOperationContext(cabinet,asset,request),loadCabinetCatalog(request)]);
    if(!source.scope.serverId||!source.scope.areaId)return fail('moveScope');
    return {source,cabinets:catalog.filter(row=>row.serverId===source.scope.serverId&&row.areaId===source.scope.areaId)};
};
export const loadMoveTarget=async(source,target,request=cabinetAssetRequest)=>{
    if(!cabinetId(target))return fail('invalidRequest');
    const snapshot=await loadCabinetSnapshot(String(target),request);
    if(!source.scope||!source.scope.serverId||!source.scope.areaId||cabinetText(snapshot.cabinet.ServerCode)!==source.scope.serverId||cabinetText(snapshot.cabinet.AreaId)!==source.scope.areaId)return fail('moveScope');
    return {targetId:String(target),targetName:normalizeCabinetCatalog([snapshot.cabinet])[0].name,
        spans:movePositions(snapshot.summary,source.assetId,source.positions,String(target)===source.cabinetId)};
};
export const loadMoveContext=async(cabinet,asset,target,start,request=cabinetAssetRequest)=>{
    const source=await loadCabinetOperationContext(String(cabinet),String(asset),request);
    const destination=await loadMoveTarget(source,target,request),span=destination.spans.find(value=>value.start===Number(start));
    if(!span)return fail('moveConflict');
    return {...source,targetId:destination.targetId,targetName:destination.targetName,start:span.start,end:span.end,height:source.positions.length};
};
export const submitCabinetMove=(context,dependencies={})=>runCabinetMutation(context,async session=>{
    const fresh=await loadMoveContext(context.cabinetId,context.assetId,context.targetId,context.start,dependencies.read||cabinetAssetRequest);
    if(fresh.groundingId!==context.groundingId||JSON.stringify(fresh.positions)!==JSON.stringify(context.positions)||JSON.stringify(fresh.scope)!==JSON.stringify(context.scope))return fail('operationChanged');
    try{return await commitCabinetMutation(context,'ChangeAssetsLocationKey',{id:fresh.groundingId,AssetsId:fresh.assetId,CabinetId:fresh.targetId,ULocation:fresh.start,UHigh:fresh.height},session,dependencies.write);}
    finally{if(context.targetId!==context.cabinetId)invalidateCabinetSnapshot(context.targetId);}
});
