import { loadCabinetOperationContext, submitCabinetAssetOperation } from './cabinetAssetOperations';
import httpsend from '../Assets/httpsend';
jest.mock('../Assets/httpsend',()=>({getData:jest.fn()}));
const context=()=>({cabinetId:'7',assetId:'12',groundingId:'31',positions:[1,2],status:'F',location:{StoreLocationId:'5',EmpId:'6'},name:'Server'});
const fields={RepairType:'FR',RepairTime:'2026-11-17T09:00',RepairEmp:'Technician',DeptId:'4',EmpId:'6',FaultDescribe:'Fan fault'};
const request=jest.fn(async(route)=>({code:100,data:route==='GetCabinetDetailKey'?{id:'7'}:route==='GetCabinetUKey'?[1,2].map(n=>({CabinetId:'7',ULocation:n,AssetsId:'12',UStatus:'0'})):route==='GetAssetVisualizationKey'?{RatedU:2}:route==='GetAssetsStoreDetailKey'?{id:'12',AssetStatus:'F',AssetsDescribe:'Server'}:route==='GetGroundingAssetsListKey'?{info:[{id:'31',AssetsId:'12',CabinetId:'7'}]}:route==='GetAssetsLocationKey'?{StoreLocationId:'5',EmpId:'6'}:[{id:route==='GetEmpListKey'?'6':route==='GetDeptListKey'?'4':'5'}]}));
beforeEach(()=>{localStorage.clear();localStorage.setItem('token','existing-session');jest.clearAllMocks();});
test('operation context requires an exact live grounding record, known cabinet capacity and installed asset status',async()=>{
    expect(await loadCabinetOperationContext('7','12',request)).toMatchObject(context());
    await expect(loadCabinetOperationContext('8','12',request)).rejects.toThrow();
    const wrong=async(route,payload)=>route==='GetAssetsStoreDetailKey'?{code:100,data:{id:'12',AssetStatus:'FR'}}:request(route,payload);
    await expect(loadCabinetOperationContext('7','12',wrong)).rejects.toThrow('cabinetAssets.operationUnavailable');
});
test('repair rechecks context and directory IDs before exactly one allowlisted write',async()=>{
    const write=jest.fn(async()=>({code:100,data:true}));
    const load=jest.fn(async()=>context());
    await submitCabinetAssetOperation(context(),'repair',{...fields,token:'injected',AssetsId:'99',InstallId:'99'}, {read:request,load,write});
    expect(load).toHaveBeenCalledWith('7','12',request);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('CreateRepairPlanKey',expect.objectContaining({AssetsId:'12',id:'31',RepairType:'FR',RepairTime:'2026-11-17 09:00:00'}));
    expect(write.mock.calls[0][1]).not.toHaveProperty('InstallId');expect(write.mock.calls[0][1]).not.toHaveProperty('token');
});
test('offrack old-location fields come from the fresh server context and close the correct grounding record',async()=>{
    const write=jest.fn(async()=>({code:100,data:true}));
    await submitCabinetAssetOperation(context(),'offrack',{mode:'old',StoreLocationId:'999',EmpId:'999'}, {read:request,load:async()=>context(),write});
    expect(write).toHaveBeenCalledWith('SubmitReturnAssetKey',{id:'31',AssetsId:'12',type:'offback',StoreLocationId:'5',EmpId:'6'});
});
test('a specified return location validates department, person and store before releasing the asset',async()=>{
    const write=jest.fn(async()=>({code:100,data:true}));
    await submitCabinetAssetOperation(context(),'offrack',{mode:'new',DeptId:'4',EmpId:'6',StoreLocationId:'5'},{read:request,load:async()=>context(),write});
    expect(write).toHaveBeenCalledWith('SubmitReturnAssetKey',{id:'31',AssetsId:'12',type:'offback',StoreLocationId:'5',EmpId:'6'});
    expect(request).toHaveBeenCalledWith('GetEmpListKey',{ComboBox:'all',DeptId:'4'});
});
test('default mutation transport retains the current token and never trusts submitted credentials',async()=>{
    httpsend.getData.mockResolvedValueOnce({code:100,data:true});
    await submitCabinetAssetOperation(context(),'repair',{...fields,token:'injected'},{read:request,load:async()=>context()});
    expect(httpsend.getData).toHaveBeenCalledWith('CreateRepairPlanKey',expect.objectContaining({token:'existing-session',AssetsId:'12'}),expect.objectContaining({timeout:20000,silentErrors:true}));
});
test('blocks changed membership/status, missing required fields and IDs outside the selected directory',async()=>{
    const write=jest.fn();
    await expect(submitCabinetAssetOperation(context(),'repair',fields,{read:request,load:async()=>({...context(),groundingId:'99'}),write})).rejects.toThrow('cabinetAssets.operationChanged');
    await expect(submitCabinetAssetOperation(context(),'repair',{...fields,FaultDescribe:''},{read:request,load:async()=>context(),write})).rejects.toThrow('cabinetAssets.operationRequired');
    await expect(submitCabinetAssetOperation(context(),'repair',{...fields,EmpId:'999'},{read:request,load:async()=>context(),write})).rejects.toThrow('cabinetAssets.operationChanged');
    await expect(submitCabinetAssetOperation(context(),'erase',fields,{read:request,load:async()=>context(),write})).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
});
test('requires the existing session and prevents concurrent repeated submission',async()=>{
    let finish;const write=jest.fn(()=>new Promise(resolve=>{finish=resolve;}));
    const args={read:request,load:async()=>context(),write};
    const pending=submitCabinetAssetOperation(context(),'repair',fields,args);
    await expect(submitCabinetAssetOperation(context(),'repair',fields,args)).rejects.toThrow('cabinetAssets.operationBusy');
    for(let i=0;i<12&&!finish;i++)await Promise.resolve();
    finish({code:100,data:true});await pending;
    localStorage.clear();
    await expect(submitCabinetAssetOperation(context(),'repair',fields,args)).rejects.toThrow('cabinetAssets.authRequired');
    expect(write).toHaveBeenCalledTimes(1);
});
test('denied responses remain failures; transport uncertainty never automatically repeats a write',async()=>{
    const args={read:request,load:async()=>context(),write:jest.fn(async()=>({code:403}))};
    await expect(submitCabinetAssetOperation(context(),'repair',fields,args)).rejects.toThrow('cabinetAssets.authRequired');
    args.write.mockRejectedValueOnce(new Error('timeout'));
    await expect(submitCabinetAssetOperation(context(),'repair',fields,args)).rejects.toThrow('cabinetAssets.operationUncertain');
    await expect(submitCabinetAssetOperation(context(),'repair',fields,args)).rejects.toThrow('cabinetAssets.operationUncertain');
    expect(args.write).toHaveBeenCalledTimes(2);
});
