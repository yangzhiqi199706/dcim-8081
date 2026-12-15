import {recommendCabinetPositions,loadRackCandidates,loadRackContext,submitCabinetRacking} from './cabinetRacking';
import {summarizeCabinetSlots} from './cabinetAssets';
jest.mock('../Assets/httpsend',()=>({getData:jest.fn()}));
const slots=()=>Array.from({length:8},(_,i)=>({CabinetId:'7',ULocation:i+1,AssetsId:i===2?'12':null,UStatus:i===2?'0':i===5?'1':null}));
const candidate={id:'61',AssetsId:'21',AssetsNumber:'N21',AssetsDescribe:'New server',AttributeVal:'2',PutoutWay:'W',PutoutStatus:'false'};
const request=async(route)=>({code:100,data:route==='GetCabinetDetailKey'?{id:'7',ServerCode:'1',AreaId:'2'}:route==='GetCabinetUKey'?slots():route==='GetAssetVisualizationKey'?{RatedU:8}:route==='GetAssetsStoreDetailKey'?{id:'21',AssetStatus:'W'}:route==='GetGroundingAssetsListKey'?{info:[]}:route==='GetAssetsPutoutListKey'?{info:[candidate],page:{p:1,p_n:1,total:1}}:[{id:route==='GetDeptListKey'?'4':'6'}]});
beforeEach(()=>localStorage.setItem('token','rack-tests'));
test('recommendations are contiguous low-to-high free spans and never cross reserved or occupied U positions',()=>{
    const summary=summarizeCabinetSlots(slots(),8,'7');
    expect(recommendCabinetPositions(summary,2)).toEqual([{start:1,end:2},{start:4,end:5},{start:7,end:8}]);
    expect(recommendCabinetPositions(summary,3)).toEqual([]);expect(recommendCabinetPositions({...summary,valid:false},2)).toEqual([]);
    expect(recommendCabinetPositions(summary,0)).toEqual([]);
});
test('candidate listing is scoped to the cabinet server/area and preserves pagination without inventing height',async()=>{
    const read=jest.fn(request);const data=await loadRackCandidates('7','New',1,read);
    expect(data.rows[0]).toMatchObject({putoutId:'61',assetId:'21',height:2});
    expect(read).toHaveBeenCalledWith('GetAssetsPutoutListKey',{PutoutWay:'W',PutoutStatus:'false',ServerCode:'1',AreaId:'2',search:'New',pageNo:1,pageSize:20});
    const missing=async(route,payload)=>route==='GetAssetsPutoutListKey'?{code:100,data:{info:[{...candidate,AttributeVal:null}],page:{p:1,p_n:1,total:1}}}:request(route,payload);
    expect((await loadRackCandidates('7','',1,missing)).rows[0].height).toBeNull();
});
test('racking rechecks the pending record, free span and person before one allowlisted write',async()=>{
    const listing=await loadRackCandidates('7','',1,request);const context=await loadRackContext('7',listing.rows[0],listing.query,4,request);
    const write=jest.fn(async()=>({code:100,data:{id:90}}));
    await submitCabinetRacking(context,{DeptId:'4',EmpId:'6',AssetsId:'99',UHigh:1},{read:request,write});
    expect(write).toHaveBeenCalledTimes(1);expect(write).toHaveBeenCalledWith('CreateGroundingAssetsKey',{AssetsId:'21',PutoutId:'61',CabinetId:'7',ULocation:4,UHigh:2,EmpId:'6',AssetsNumber:'N21',AssetsDescribe:'New server'});
});
test('wizard racking completes after the persisted asset state and full U span both match', async () => {
    const selected = { ...candidate, AssetsId: '28', AssetsNumber: 'N28' };
    const context = { assetId: '28', putoutId: '61', cabinetId: '7', number: 'N28', name: 'New server',
        scope: { ServerCode: '1', AreaId: '2' }, query: { search: 'N28', pageNo: 1 }, start: 4, end: 5, height: 2 };
    let written = false;
    const read = async (route, payload) => {
        if (route === 'GetAssetsStoreDetailKey') return { code: 100, data: { id: '28', AssetStatus: written ? 'F' : 'W' } };
        if (route === 'GetAssetsPutoutListKey') return { code: 100, data: { info: [selected] } };
        if (route === 'GetCabinetUKey' && written) return { code: 100, data: slots().map(row =>
            [4, 5].includes(row.ULocation) ? { ...row, UStatus: '0', AssetsId: '28' } : row) };
        return request(route, payload);
    };
    const write = jest.fn(async () => { written = true; return { code: 100, data: { id: 90 } }; });
    await expect(submitCabinetRacking(context, { DeptId: '4', EmpId: '6' }, { read, write, verifyResult: true })).resolves.toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
});
test('a partial persisted span requires reconciliation and cannot submit the same operation twice', async () => {
    const selected = { ...candidate, AssetsId: '29', AssetsNumber: 'N29' };
    const context = { assetId: '29', putoutId: '61', cabinetId: '7', number: 'N29', name: 'New server',
        scope: { ServerCode: '1', AreaId: '2' }, query: { search: 'N29', pageNo: 1 }, start: 4, end: 5, height: 2 };
    let written = false;
    const read = async (route, payload) => {
        if (route === 'GetAssetsStoreDetailKey') return { code: 100, data: { id: '29', AssetStatus: written ? 'F' : 'W' } };
        if (route === 'GetAssetsPutoutListKey') return { code: 100, data: { info: [selected] } };
        if (route === 'GetCabinetUKey' && written) return { code: 100, data: slots().map(row =>
            row.ULocation === 4 ? { ...row, UStatus: '0', AssetsId: '29' } : row) };
        return request(route, payload);
    };
    const write = jest.fn(async () => { written = true; return { code: 100, data: { id: 90 } }; });
    const submit = () => submitCabinetRacking(context, { DeptId: '4', EmpId: '6' }, { read, write, verifyResult: true });
    await expect(submit()).rejects.toThrow('cabinetAssets.operationUncertain');
    await expect(submit()).rejects.toThrow('cabinetAssets.operationUncertain');
    expect(write).toHaveBeenCalledTimes(1);
});
test('changed occupancy, changed height or already grounded assets block submission',async()=>{
    const listing=await loadRackCandidates('7','',1,request);const context=await loadRackContext('7',listing.rows[0],listing.query,4,request),write=jest.fn();
    const occupied=async(route,payload)=>route==='GetCabinetUKey'?{code:100,data:slots().map(row=>row.ULocation===4?{...row,UStatus:'1'}:row)}:request(route,payload);
    await expect(submitCabinetRacking(context,{DeptId:'4',EmpId:'6'},{read:occupied,write})).rejects.toThrow();
    const changed=async(route,payload)=>route==='GetAssetsPutoutListKey'?{code:100,data:{info:[{...candidate,AttributeVal:'3'}],page:{p:1,p_n:1,total:1}}}:request(route,payload);
    await expect(submitCabinetRacking(context,{DeptId:'4',EmpId:'6'},{read:changed,write})).rejects.toThrow();
    const grounded=async(route,payload)=>route==='GetGroundingAssetsListKey'?{code:100,data:{info:[{id:9}]}}:request(route,payload);
    await expect(submitCabinetRacking(context,{DeptId:'4',EmpId:'6'},{read:grounded,write})).rejects.toThrow();expect(write).not.toHaveBeenCalled();
});
