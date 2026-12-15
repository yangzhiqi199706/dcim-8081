import {cabinetId,cabinetText} from './cabinetAssets';
import {cabinetAssetRequest,loadCabinetSnapshot} from './cabinetAssetsApi';
import {operationRows,readAllOperationRows,runCabinetMutation,commitCabinetMutation} from './cabinetAssetOperations';
const fail=key=>{throw new Error('cabinetAssets.'+key);};
const heightOf=value=>{
    const match=/^0*(\d+)(?:\s*u)?$/i.exec(cabinetText(value));
    if(!match)return null;
    const num=Number(match[1]);
    return Number.isInteger(num)&&num>0&&num<=1000?num:null;
};
export const recommendCabinetPositions=(summary,height)=>{
    const size=heightOf(height);
    if(!summary||!summary.valid||!size||size>summary.total)return [];
    const free=new Set(summary.slots.filter(slot=>slot.free&&!slot.assetId&&slot.status==='free').map(slot=>slot.position)),result=[];
    let run=0;
    for(let position=1;position<=summary.total;position++){
        run=free.has(position)?run+1:0;
        if(run>=size)result.push({start:position-size+1,end:position});
    }
    return result;
};
const normalizeCandidate=row=>{
    const declared=heightOf(row.UHigh),attribute=heightOf(row.AttributeVal);
    const height=declared&&attribute&&declared!==attribute?null:attribute||declared;
    return {putoutId:cabinetId(row.id),assetId:cabinetId(row.AssetsId),number:cabinetText(row.AssetsNumber),name:cabinetText(row.AssetsDescribe),model:cabinetText(row.BrandModel),height};
};
export const loadRackCandidates=async(cabinet,search='',page=1,request=cabinetAssetRequest)=>{
    const snapshot=await loadCabinetSnapshot(String(cabinet),request);
    const query={search:cabinetText(search),pageNo:Number.isInteger(Number(page))&&Number(page)>0?Number(page):1};
    const scope={ServerCode:cabinetText(snapshot.cabinet.ServerCode),AreaId:cabinetText(snapshot.cabinet.AreaId)};
    if(!scope.ServerCode||!scope.AreaId)return fail('rackScopeMissing');
    const response=await request('GetAssetsPutoutListKey',{PutoutWay:'W',PutoutStatus:'false',...scope,...query,pageSize:20});
    const rows=operationRows(response),meta=response.data&&response.data.page;
    if(rows.some(row=>(row.PutoutWay!=null&&row.PutoutWay!=='W')||(row.PutoutStatus!=null&&String(row.PutoutStatus)!=='false')))return fail('operationChanged');
    return {snapshot,scope,query,rows:rows.map(normalizeCandidate).filter(row=>row.putoutId&&row.assetId),
        page:query.pageNo,pages:Math.max(1,Number(meta&&meta.p_n)||1),total:Number(meta&&meta.total)||rows.length};
};
export const loadRackContext=async(cabinet,candidate,query,start,request=cabinetAssetRequest)=>{
    if(!candidate||!cabinetId(candidate.assetId)||!cabinetId(candidate.putoutId))return fail('invalidRequest');
    const [listing,rawResponse,groundedResponse]=await Promise.all([
        loadRackCandidates(cabinet,query.search,query.pageNo,request),request('GetAssetsStoreDetailKey',{id:candidate.assetId}),request('GetGroundingAssetsListKey',{AssetsId:candidate.assetId,pageNo:1,pageSize:2}),
    ]);
    if(rawResponse===null||[300,401,403].includes(Number(rawResponse&&rawResponse.code)))return fail('authRequired');
    const raw=rawResponse&&Number(rawResponse.code)===100&&rawResponse.data,grounded=operationRows(groundedResponse);
    const fresh=listing.rows.find(row=>row.putoutId===candidate.putoutId&&row.assetId===candidate.assetId);
    if(!fresh||!fresh.height||fresh.height!==candidate.height||!raw||cabinetId(raw.id)!==candidate.assetId||raw.AssetStatus!=='W'||grounded.length)return fail('rackAssetChanged');
    const position=recommendCabinetPositions(listing.snapshot.summary,fresh.height).find(item=>item.start===Number(start));
    if(!position)return fail('rackPositionChanged');
    return {...fresh,cabinetId:String(cabinet),query:listing.query,scope:listing.scope,start:position.start,end:position.end};
};

export const verifyCabinetRacking = async (context, read = cabinetAssetRequest) => {
    const [snapshot, response] = await Promise.all([
        loadCabinetSnapshot(context.cabinetId, read),
        read('GetAssetsStoreDetailKey', { id: context.assetId }),
    ]);
    const raw = response && Number(response.code) === 100 && response.data;
    if (!raw || cabinetId(raw.id) !== context.assetId || raw.AssetStatus !== 'F' || !snapshot.summary.valid) return false;
    const assigned = snapshot.summary.slots.filter(slot => slot.assetId === context.assetId);
    return assigned.length === context.height && assigned.every(slot =>
        slot.status === 'installed' && slot.position >= context.start && slot.position <= context.end);
};

export const submitCabinetRacking=(context,fields,dependencies={})=>runCabinetMutation(context,async session=>{
    const read=dependencies.read||cabinetAssetRequest;
    if(!cabinetId(fields.DeptId)||!cabinetId(fields.EmpId))return fail('operationRequired');
    const fresh=await loadRackContext(context.cabinetId,context,context.query,context.start,read);
    if(fresh.number!==context.number||fresh.name!==context.name||JSON.stringify(fresh.scope)!==JSON.stringify(context.scope))return fail('rackAssetChanged');
    const [departments,people]=await Promise.all([
        readAllOperationRows(read,'GetDeptListKey',{ComboBox:'all'}),
        readAllOperationRows(read,'GetEmpListKey',{ComboBox:'all',DeptId:fields.DeptId}),
    ]);
    if(!departments.some(row=>cabinetId(row.id)===fields.DeptId)||!people.some(row=>cabinetId(row.id)===fields.EmpId))return fail('operationChanged');
    return commitCabinetMutation(context,'CreateGroundingAssetsKey',{AssetsId:fresh.assetId,PutoutId:fresh.putoutId,CabinetId:fresh.cabinetId,
        ULocation:fresh.start,UHigh:fresh.height,EmpId:fields.EmpId,AssetsNumber:fresh.number,AssetsDescribe:fresh.name},session,dependencies.write,
        dependencies.verifyResult ? () => verifyCabinetRacking(fresh, read) : undefined);
});
