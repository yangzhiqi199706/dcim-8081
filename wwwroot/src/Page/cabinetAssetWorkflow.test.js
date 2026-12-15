import { assetWorkflowStatus, filterWorkflowAssets, loadAssetHistory, loadPendingRepair, loadRepairTransitionContext, submitRepairTransition } from './cabinetAssetWorkflow';
import httpsend from '../Assets/httpsend';
jest.mock('../Assets/httpsend',()=>({getData:jest.fn()}));
const asset={id:'12',statuses:['maintenance'],positions:[1,2],name:'Server'};
const repair=(type='DF',stage='false')=>({id:'41',AssetsId:'12',RepairType:type,RepairStatus:stage,RepairTime:'2026-11-18 08:00:00',FaultDescribe:'Fan',RepairEmp:'Technician',EmpId:'6'});
const read=async(route,payload)=>({code:100,data:route==='GetCabinetDetailKey'?{id:'7'}:route==='GetCabinetUKey'?[1,2].map(n=>({CabinetId:'7',ULocation:n,AssetsId:'12',UStatus:'2'})):route==='GetAssetVisualizationKey'?{RatedU:2}:route==='GetAssetsStoreDetailKey'?{id:'12',AssetStatus:'DF'}:route==='GetGroundingAssetsListKey'?{info:[{id:'31',AssetsId:'12',CabinetId:'7'}]}:route==='GetRepairPlanDetailKey'?repair():{info:[repair()],page:{p:1,p_n:1,total:1}}});
beforeEach(()=>{localStorage.setItem('token','workflow-session');jest.clearAllMocks();});
test('resolves installed, maintenance, external and awaiting-return states without treating uncertainty as normal',()=>{
    expect(assetWorkflowStatus({statuses:['installed']})).toBe('installed');
    expect(assetWorkflowStatus(asset,repair('FR'))).toBe('repairing');
    expect(assetWorkflowStatus(asset,repair())).toBe('external');
    expect(assetWorkflowStatus(asset,repair('DF','returning'))).toBe('returning');
    expect(assetWorkflowStatus(asset)).toBe('unverified');
    expect(assetWorkflowStatus(asset,{...repair(),AssetsId:'99'})).toBe('unverified');
    expect(filterWorkflowAssets([{...asset,workflowStatus:'external'},{id:'13',workflowStatus:'installed'}],'abnormal')).toHaveLength(1);
});
test('history requests only the selected current-cabinet asset and honors server pagination',async()=>{
    const request=jest.fn(async()=>({code:100,data:{info:[{id:'51',AssetsId:'12',ChangeType:'Repair',ChangeDescribe:'Registered',PersonName:'Owner',create_time:'2026-11-18'}],page:{p:2,p_n:3,total:41}}}));
    const result=await loadAssetHistory('12',['12'],'changes',2,request);
    expect(request).toHaveBeenCalledWith('GetAssetChangeInfoKey',{AssetsId:'12',pageNo:2,pageSize:20});
    expect(result).toMatchObject({page:2,pages:3,total:41,rows:[{id:'51'}]});
    await expect(loadAssetHistory('99',['12'],'changes',1,request)).rejects.toThrow();
    await expect(loadAssetHistory('12',['12'],'changes',1,async()=>({code:100,data:{info:[{id:'9',AssetsId:'99'}],page:{p:1,p_n:1,total:1}}}))).rejects.toThrow('cabinetAssets.workflowMismatch');
});
test('pending repair lookup rejects ambiguity and authenticated failures',async()=>{
    expect(await loadPendingRepair('12',read)).toMatchObject(repair());
    await expect(loadPendingRepair('12',async()=>({code:100,data:{info:[repair(),{...repair(),id:'42'}],page:{total:2}}}))).rejects.toThrow('cabinetAssets.workflowMismatch');
    await expect(loadPendingRepair('12',async()=>({code:403}))).rejects.toThrow('cabinetAssets.authRequired');
});
test('DF finish writes only completion fields and never advances return in the same submission',async()=>{
    const context=await loadRepairTransitionContext('7','12','41','finish',read);
    const write=jest.fn(async()=>({code:100,data:{RepairStatus:'returning'}}));
    await submitRepairTransition(context,'finish',{FinishDate:'2026-11-18T09:00',Result:'Replaced fan',RepairId:'999'},{read,write});
    expect(write).toHaveBeenCalledTimes(1);expect(write).toHaveBeenCalledWith('FinishRepairPlanKey',{RepairId:'41',RepairStatus:'true',FinishDate:'2026-11-18 09:00:00',Result:'Replaced fan'});
    await expect(loadRepairTransitionContext('7','12','41','return',read)).rejects.toThrow('cabinetAssets.operationUnavailable');
});
test('return requires the exact DF returning record and a final fresh state check',async()=>{
    const returning=async(route,payload)=>['GetRepairPlanDetailKey','GetRepairPlanKey'].includes(route)?{code:100,data:route==='GetRepairPlanKey'?{info:[repair('DF','returning')],page:{total:1}}:repair('DF','returning')}:read(route,payload);
    const context=await loadRepairTransitionContext('7','12','41','return',returning),write=jest.fn(async()=>({code:100,data:{RepairStatus:'true'}}));
    await submitRepairTransition(context,'return',{}, {read:returning,write});
    expect(write).toHaveBeenCalledWith('ReturnFacilityRepairKey',{RepairId:'41'});
    await expect(submitRepairTransition(context,'return',{}, {read,write})).rejects.toThrow();expect(write).toHaveBeenCalledTimes(1);
});
test('finish validates dates/results and guards changed record IDs before issuing writes',async()=>{
    const context=await loadRepairTransitionContext('7','12','41','finish',read),write=jest.fn();
    await expect(submitRepairTransition(context,'finish',{FinishDate:'2026-11-18T07:00',Result:'x'},{read,write})).rejects.toThrow('cabinetAssets.workflowDateInvalid');
    await expect(submitRepairTransition(context,'finish',{FinishDate:'2026-11-18T09:00',Result:''},{read,write})).rejects.toThrow('cabinetAssets.operationRequired');
    await expect(loadRepairTransitionContext('7','12','42','finish',read)).rejects.toThrow('cabinetAssets.workflowMismatch');expect(write).not.toHaveBeenCalled();
});
test('FR completes in one finish call while wrong assets, installations and repaired stages cannot advance',async()=>{
    const inPlace=async(route,payload)=>route==='GetAssetsStoreDetailKey'?{code:100,data:{id:'12',AssetStatus:'FR'}}:['GetRepairPlanDetailKey','GetRepairPlanKey'].includes(route)?{code:100,data:route==='GetRepairPlanKey'?{info:[repair('FR')],page:{total:1}}:repair('FR')}:read(route,payload);
    const context=await loadRepairTransitionContext('7','12','41','finish',inPlace),write=jest.fn(async()=>({code:100,data:true}));
    await submitRepairTransition(context,'finish',{FinishDate:'2026-11-18T09:00',Result:'Fixed'},{read:inPlace,write});expect(write).toHaveBeenCalledTimes(1);
    await expect(loadRepairTransitionContext('7','12','41','return',inPlace)).rejects.toThrow('cabinetAssets.operationUnavailable');
    const foreign=async(route,payload)=>route==='GetRepairPlanDetailKey'?{code:100,data:{...repair(),AssetsId:'99'}}:read(route,payload);
    await expect(loadRepairTransitionContext('7','12','41','finish',foreign)).rejects.toThrow('cabinetAssets.workflowMismatch');
    const installed=async(route,payload)=>route==='GetRepairPlanDetailKey'?{code:100,data:{...repair(),InstallId:'9'}}:read(route,payload);
    await expect(loadRepairTransitionContext('7','12','41','finish',installed)).rejects.toThrow('cabinetAssets.operationUnavailable');
});
test('stale session and transport uncertainty do not silently repeat completion',async()=>{
    localStorage.setItem('token','transition-uncertain');
    const context=await loadRepairTransitionContext('7','12','41','finish',read),write=jest.fn(async()=>{throw new Error('timeout');});
    const fields={FinishDate:'2026-11-18T09:00',Result:'Fixed'};
    await expect(submitRepairTransition(context,'finish',fields,{read,write})).rejects.toThrow('cabinetAssets.operationUncertain');
    await expect(submitRepairTransition(context,'finish',fields,{read,write})).rejects.toThrow('cabinetAssets.operationUncertain');expect(write).toHaveBeenCalledTimes(1);
    localStorage.clear();await expect(submitRepairTransition(context,'finish',fields,{read,write})).rejects.toThrow('cabinetAssets.authRequired');
});
