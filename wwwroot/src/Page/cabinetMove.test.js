import {movePositions,loadMoveContext,submitCabinetMove} from './cabinetMove';
import {summarizeCabinetSlots} from './cabinetAssets';
jest.mock('../Assets/httpsend',()=>({getData:jest.fn()}));
const rows=cid=>[1,2,3,4,5,6].map(n=>({CabinetId:cid,ULocation:n,AssetsId:cid==='7'&&n<=2?'12':null,UStatus:cid==='7'&&n<=2?'0':null}));
const read=async(route,payload)=>({code:100,data:route==='GetCabinetDetailKey'?{id:payload.id,ServerCode:'1',AreaId:'2'}:route==='GetCabinetUKey'?rows(payload.id):route==='GetAssetVisualizationKey'?{RatedU:6}:route==='GetAssetsStoreDetailKey'?{id:'12',AssetStatus:'F'}:route==='GetAssetsLocationKey'?{EmpId:'6'}:{info:[{id:'31',AssetsId:'12',CabinetId:'7'}]}});
beforeEach(()=>localStorage.setItem('token','move-tests'));
test('same-cabinet shift can reuse its own U positions, excludes no-op and never reuses another asset or reserved position',()=>{
 const summary=summarizeCabinetSlots(rows('7'),6,'7');
 expect(movePositions(summary,'12',[1,2],true)).toEqual([{start:2,end:3},{start:3,end:4},{start:4,end:5},{start:5,end:6}]);
 const blocked=summarizeCabinetSlots(rows('7').map(row=>row.ULocation===3?{...row,UStatus:'1'}:row),6,'7');
 expect(movePositions(blocked,'12',[1,2],true)).toEqual([{start:4,end:5},{start:5,end:6}]);
 expect(movePositions(summary,'12',[1,3],true)).toEqual([]);
});
test('move requires exact installed source membership, matching area/server and a continuous destination',async()=>{
 expect(await loadMoveContext('7','12','8',3,read)).toMatchObject({cabinetId:'7',assetId:'12',groundingId:'31',targetId:'8',start:3,end:4,height:2});
 const otherArea=async(route,payload)=>route==='GetCabinetDetailKey'&&payload.id==='8'?{code:100,data:{id:'8',ServerCode:'1',AreaId:'99'}}:read(route,payload);
 await expect(loadMoveContext('7','12','8',3,otherArea)).rejects.toThrow('cabinetAssets.moveScope');
 await expect(loadMoveContext('7','12','7',1,read)).rejects.toThrow('cabinetAssets.moveConflict');
});
test('final recheck sends only the existing location mutation fields and refuses changed target occupancy',async()=>{
 const context=await loadMoveContext('7','12','8',3,read),write=jest.fn(async()=>({code:100,data:true}));
 await submitCabinetMove(context,{read,write});
 expect(write).toHaveBeenCalledWith('ChangeAssetsLocationKey',{id:'31',AssetsId:'12',CabinetId:'8',ULocation:3,UHigh:2});expect(write).toHaveBeenCalledTimes(1);
 const occupied=async(route,payload)=>route==='GetCabinetUKey'&&payload.id==='8'?{code:100,data:rows('8').map(row=>row.ULocation===3?{...row,UStatus:'1'}:row)}:read(route,payload);
 await expect(submitCabinetMove(context,{read:occupied,write})).rejects.toThrow('cabinetAssets.moveConflict');expect(write).toHaveBeenCalledTimes(1);
});
