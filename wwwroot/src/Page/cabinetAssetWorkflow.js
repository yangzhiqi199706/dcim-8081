import { cabinetId, cabinetText } from './cabinetAssets';
import { cabinetAssetRequest, loadCabinetSnapshot } from './cabinetAssetsApi';
import { operationRows, runCabinetMutation, commitCabinetMutation } from './cabinetAssetOperations';

const fail = key => { throw new Error('cabinetAssets.' + key); };
const infoOf = response => {
    if (response === null || (response && [300,401,403].includes(Number(response.code)))) return fail('authRequired');
    if (!response || Number(response.code) !== 100 || !response.data || typeof response.data !== 'object' || Array.isArray(response.data)) return fail('loadFailed');
    return response.data;
};
export const assetWorkflowStatus = (asset, repair) => {
    const statuses = asset.statuses || [];
    if (statuses.length !== 1) return 'unverified';
    if (statuses[0] !== 'maintenance') return ['installed','reserved','disabled','rented','other'].includes(statuses[0]) ? statuses[0] : 'unverified';
    if (!repair || cabinetId(repair.AssetsId) !== asset.id || !['FR','DF'].includes(repair.RepairType) || !['false','returning'].includes(repair.RepairStatus)) return 'unverified';
    if (repair.RepairType === 'FR') return repair.RepairStatus === 'false' ? 'repairing' : 'unverified';
    return repair.RepairStatus === 'returning' ? 'returning' : 'external';
};
export const filterWorkflowAssets = (assets, filter) => assets.filter(asset => filter === 'all' || (filter === 'abnormal' ? asset.workflowStatus !== 'installed' : asset.workflowStatus === filter));
const pageNumber = value => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 100000 ? Number(value) : 1;
const pageOf = (response, requested) => {
    const rows = operationRows(response), metadata = response.data && response.data.page;
    const total = Number(metadata && metadata.total), pages = Number(metadata && metadata.p_n);
    return { rows, page: pageNumber((metadata && metadata.p) || requested), pages: Number.isInteger(pages) && pages >= 0 ? Math.max(1,pages) : 1,
        total: Number.isInteger(total) && total >= 0 ? total : rows.length };
};
export const loadAssetHistory = async (id, allowed, kind, page = 1, request = cabinetAssetRequest) => {
    if (!cabinetId(id) || !allowed.includes(String(id)) || !['changes','repairs'].includes(kind)) return fail('invalidRequest');
    const result = pageOf(await request(kind === 'changes' ? 'GetAssetChangeInfoKey' : 'GetRepairPlanKey', {AssetsId:String(id),pageNo:pageNumber(page),pageSize:20}),page);
    if (result.rows.some(row => cabinetId(row.AssetsId) !== String(id))) return fail('workflowMismatch');
    return result;
};
export const loadPendingRepair = async (id, request = cabinetAssetRequest) => {
    if (!cabinetId(id)) return fail('invalidRequest');
    const response = await request('GetRepairPlanKey', {AssetsId:String(id),PendingOnly:'1',pageNo:1,pageSize:2});
    const rows = operationRows(response), total = Number(response.data && response.data.page && response.data.page.total);
    if (rows.some(row => cabinetId(row.AssetsId) !== String(id)) || rows.length > 1 || total > 1) return fail('workflowMismatch');
    return rows[0] || null;
};
export const loadRepairTransitionContext = async (cabinet, asset, repairId, action, request = cabinetAssetRequest) => {
    if (![cabinet,asset,repairId].every(value => cabinetId(value)) || !['finish','return'].includes(action)) return fail('invalidRequest');
    const [snapshot, raw, groundingResponse, detailResponse, pending] = await Promise.all([
        loadCabinetSnapshot(String(cabinet),request),request('GetAssetsStoreDetailKey',{id:String(asset)}),
        request('GetGroundingAssetsListKey',{AssetsId:String(asset),pageNo:1,pageSize:2}),request('GetRepairPlanDetailKey',{id:String(repairId)}),loadPendingRepair(String(asset),request),
    ]);
    const info = infoOf(raw), repair = infoOf(detailResponse), grounding = operationRows(groundingResponse);
    if (cabinetId(repair.id) !== String(repairId) || cabinetId(repair.AssetsId) !== String(asset) || !pending || cabinetId(pending.id) !== String(repairId)
        || pending.RepairStatus !== repair.RepairStatus || pending.RepairType !== repair.RepairType) return fail('workflowMismatch');
    const item = snapshot.summary.assets.find(value => value.id === String(asset));
    if (!snapshot.summary.valid || !item || item.statuses.length !== 1 || item.statuses[0] !== 'maintenance' || cabinetId(info.id) !== String(asset)
        || info.AssetStatus !== repair.RepairType || !['FR','DF'].includes(repair.RepairType) || cabinetId(repair.InstallId)
        || grounding.length !== 1 || cabinetId(grounding[0].AssetsId) !== String(asset) || cabinetId(grounding[0].CabinetId) !== String(cabinet) || !cabinetId(grounding[0].id)
        || repair.RepairStatus !== (action === 'finish' ? 'false' : 'returning') || (action === 'return' && repair.RepairType !== 'DF')) return fail('operationUnavailable');
    return {cabinetId:String(cabinet),assetId:String(asset),repairId:String(repairId),groundingId:cabinetId(grounding[0].id),positions:item.positions,status:info.AssetStatus,
        repairType:repair.RepairType,stage:repair.RepairStatus,repairTime:cabinetText(repair.RepairTime),name:item.name,number:item.number,
        technician:cabinetText(repair.RepairEmp),fault:cabinetText(repair.FaultDescribe),result:cabinetText(repair.RepairResult),finishTime:cabinetText(repair.FinishTime)};
};
export const repairCompletionFields = (context, fields) => {
    const date = typeof fields.FinishDate === 'string' ? fields.FinishDate.trim() : '', value = date.replace('T',' ') + (date.length === 16 ? ':00' : '');
    const parsed = new Date(date);
    const canonical = Number.isFinite(parsed.getTime()) ? [parsed.getFullYear(),String(parsed.getMonth()+1).padStart(2,'0'),String(parsed.getDate()).padStart(2,'0')].join('-')+' '+String(parsed.getHours()).padStart(2,'0')+':'+String(parsed.getMinutes()).padStart(2,'0')+':'+String(parsed.getSeconds()).padStart(2,'0') : '';
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date) || canonical !== value || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(context.repairTime) || value < context.repairTime) return fail('workflowDateInvalid');
    const result = typeof fields.Result === 'string' ? fields.Result.trim() : '';
    if (!result || Array.from(result).length > 255) return fail('operationRequired');
    return {RepairId:context.repairId,RepairStatus:'true',FinishDate:value,Result:result};
};
export const submitRepairTransition = (context, action, fields, dependencies = {}) => runCabinetMutation(context, async session => {
    if (!['finish','return'].includes(action)) return fail('invalidRequest');
    const payload = action === 'finish' ? repairCompletionFields(context,fields) : {RepairId:context.repairId};
    const fresh = await loadRepairTransitionContext(context.cabinetId,context.assetId,context.repairId,action,dependencies.read || cabinetAssetRequest);
    if (['repairId','groundingId','status','stage','repairType','repairTime'].some(field => fresh[field] !== context[field]) || JSON.stringify(fresh.positions) !== JSON.stringify(context.positions)) return fail('operationChanged');
    return commitCabinetMutation(context,action === 'finish' ? 'FinishRepairPlanKey' : 'ReturnFacilityRepairKey',payload,session,dependencies.write);
});
