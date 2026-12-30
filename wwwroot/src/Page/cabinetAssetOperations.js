import httpsend from '../Assets/httpsend';
import { cabinetId, cabinetText } from './cabinetAssets';
import { cabinetSession, cabinetAssetRequest, loadCabinetSnapshot, invalidateCabinetSnapshot } from './cabinetAssetsApi';

const fail = key => { throw new Error('cabinetAssets.' + key); };
const dataOf = response => {
    if (response === null || (response && [300, 401, 403].includes(Number(response.code)))) return fail('authRequired');
    if (!response || Number(response.code) !== 100 || response.data === false) return fail('operationFailed');
    return response.data;
};
export const operationRows = response => {
    const value = dataOf(response);
    if (Array.isArray(value)) return value;
    if (value && Array.isArray(value.info)) return value.info;
    return fail('loadFailed');
};
export const readAllOperationRows = async (request, route, payload = { ComboBox: 'all' }, maxPageLimit = 50) => {
    const first = await request(route, payload);
    const rows = [...operationRows(first)];
    const meta = first && first.data && first.data.page;
    const totalPages = meta ? Number(meta.p_n) : 1;
    if (Number.isInteger(totalPages) && totalPages > 1) {
        const limit = Math.min(totalPages, maxPageLimit);
        for (let pageNo = 2; pageNo <= limit; pageNo += 1) {
            const next = await request(route, { ...payload, pageNo });
            rows.push(...operationRows(next));
        }
    }
    return rows;
};
export const loadCabinetOperationContext = async (cabinet, asset, request = cabinetAssetRequest) => {
    const cabinetIdValue = cabinetId(cabinet), assetId = cabinetId(asset);
    if (!cabinetIdValue || !assetId) return fail('invalidRequest');
    const [snapshot, raw, rows, location] = await Promise.all([
        loadCabinetSnapshot(cabinetIdValue, request), request('GetAssetsStoreDetailKey', { id: assetId }),
        request('GetGroundingAssetsListKey', { AssetsId: assetId, pageNo: 1, pageSize: 2 }), request('GetAssetsLocationKey', { id: assetId }),
    ]);
    const info = dataOf(raw), grounding = operationRows(rows), old = dataOf(location);
    const item = snapshot.summary.assets.find(value => value.id === assetId);
    if (!snapshot.summary.valid || !item || item.statuses.some(status => status !== 'installed') || !info || cabinetId(info.id) !== assetId || info.AssetStatus !== 'F'
        || grounding.length !== 1 || cabinetId(grounding[0].AssetsId) !== assetId || cabinetId(grounding[0].CabinetId) !== cabinetIdValue || !cabinetId(grounding[0].id)) return fail('operationUnavailable');
    return { cabinetId: cabinetIdValue, assetId, groundingId: cabinetId(grounding[0].id), positions: item.positions,
        status: info.AssetStatus, name: cabinetText(info.AssetsDescribe) || item.name, number: cabinetText(info.AssetsNumber) || item.number,
        scope: {serverId:cabinetText(snapshot.cabinet.ServerCode),areaId:cabinetText(snapshot.cabinet.AreaId)},
        cabinetName: cabinetText(snapshot.cabinet.CabinetName)||[cabinetText(snapshot.cabinet.column),cabinetText(snapshot.cabinet.position)].filter(Boolean).join('-')||cabinetIdValue,
        location: { StoreLocationId: cabinetId(old && old.StoreLocationId), EmpId: cabinetId(old && old.EmpId),
            StoreLocationName: cabinetText(old && old.StoreLocationName), PersonName: cabinetText(old && old.PersonName) } };
};
export const loadOperationChoices = async (action, request = cabinetAssetRequest) => {
    const [departments, stores] = await Promise.all([
        readAllOperationRows(request, 'GetDeptListKey', { ComboBox: 'all' }),
        action === 'offrack' ? readAllOperationRows(request, 'GetStoreLocationListKey', { ComboBox: 'all' }) : Promise.resolve([]),
    ]);
    return { departments, stores };
};
export const loadOperationPeople = async (department, request = cabinetAssetRequest) => {
    if (!cabinetId(department)) return [];
    return readAllOperationRows(request, 'GetEmpListKey', { ComboBox: 'all', DeptId: cabinetId(department) });
};
const requireChoice = async (route, id, payload, read) => {
    if (!cabinetId(id)) return fail('operationRequired');
    const rows = await readAllOperationRows(read, route, { ComboBox: 'all', ...payload });
    if (!rows.some(row => cabinetId(row.id) === id)) return fail('operationChanged');
};
const requiredText = (input, limit) => {
    if (typeof input !== 'string' || !input.trim() || input.trim().length > limit) return fail('operationRequired');
    return input.trim();
};
export const validateOperationFields = (action, fields, context) => {
    if (action === 'repair') {
        if (!['FR', 'DF'].includes(fields.RepairType)) return fail('operationRequired');
        const date = requiredText(fields.RepairTime, 19);
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date) || !Number.isFinite(new Date(date).getTime()) || !cabinetId(fields.DeptId) || !cabinetId(fields.EmpId)) return fail('operationRequired');
        return { AssetsId: context.assetId, id: context.groundingId, RepairType: fields.RepairType,
            RepairTime: date.replace('T', ' ') + (date.length === 16 ? ':00' : ''), RepairEmp: requiredText(fields.RepairEmp, 100),
            DeptId: cabinetId(fields.DeptId), EmpId: cabinetId(fields.EmpId), FaultDescribe: requiredText(fields.FaultDescribe, 2000) };
    }
    if (action !== 'offrack' || !['old', 'new'].includes(fields.mode)) return fail('invalidRequest');
    const store = fields.mode === 'old' ? context.location.StoreLocationId : cabinetId(fields.StoreLocationId);
    const emp = fields.mode === 'old' ? context.location.EmpId : cabinetId(fields.EmpId);
    if (!store || !emp || (fields.mode === 'new' && !cabinetId(fields.DeptId))) return fail('operationRequired');
    return { id: context.groundingId, AssetsId: context.assetId, type: 'offback', StoreLocationId: store, EmpId: emp };
};
const busy = new Set(), uncertain = new Set();
export const runCabinetMutation = async (context, task) => {
    const session = cabinetSession();
    if (!session) return fail('authRequired');
    if (!context || !cabinetId(context.assetId) || !cabinetId(context.cabinetId)) return fail('invalidRequest');
    const key = JSON.stringify([session, context.assetId]);
    if (uncertain.has(key)) return fail('operationUncertain');
    if (busy.has(key)) return fail('operationBusy');
    busy.add(key);
    try { return await task(session); } finally { busy.delete(key); }
};
export const commitCabinetMutation = async (context, route, payload, session, write, verify) => {
    if (!['CreateRepairPlanKey', 'SubmitReturnAssetKey', 'FinishRepairPlanKey', 'ReturnFacilityRepairKey', 'CreateGroundingAssetsKey', 'ChangeAssetsLocationKey', 'ChangeGroundingAssetsKey', 'ChangeAssetsStoreKey', 'RelationMaintenanceKey', 'CancelRelationMaintenanceKey'].includes(route)) return fail('invalidRequest');
    if (cabinetSession() !== session) return fail('authRequired');
    const transport = write || ((path, body) => httpsend.getData(path, { ...body, token: session }, { timeout: 20000, silentErrors: true }));
    const markUncertain = () => {
        uncertain.add(JSON.stringify([session, context.assetId]));
        invalidateCabinetSnapshot(context.cabinetId);
        return fail('operationUncertain');
    };
    let response;
    try { response = await transport(route, payload); }
    catch (error) {
        if (error && [401, 403].includes(error.status)) return fail('authRequired');
        return markUncertain();
    }
    dataOf(response);
    if (verify) {
        let verified;
        try { verified = await verify(); }
        catch (error) { return markUncertain(); }
        if (!verified || cabinetSession() !== session) return markUncertain();
    }
    invalidateCabinetSnapshot(context.cabinetId);
    return true;
};
export const submitCabinetAssetOperation = async (context, action, fields, dependencies = {}) => runCabinetMutation(context, async session => {
    if (context.status !== 'F' || !['repair', 'offrack'].includes(action)) return fail('invalidRequest');
    const read = dependencies.read || cabinetAssetRequest, load = dependencies.load || loadCabinetOperationContext;
        validateOperationFields(action, fields, context);
        const fresh = await load(context.cabinetId, context.assetId, read);
        if (fresh.groundingId !== context.groundingId || fresh.status !== 'F' || JSON.stringify(fresh.positions) !== JSON.stringify(context.positions)
            || (action === 'offrack' && fields.mode === 'old' && (fresh.location.StoreLocationId !== context.location.StoreLocationId || fresh.location.EmpId !== context.location.EmpId))) return fail('operationChanged');
        const payload = validateOperationFields(action, fields, fresh);
        if (action === 'repair' || fields.mode === 'new') {
            await requireChoice('GetDeptListKey', cabinetId(fields.DeptId), {}, read);
            await requireChoice('GetEmpListKey', cabinetId(fields.EmpId), { DeptId: cabinetId(fields.DeptId) }, read);
        }
        if (action === 'offrack') await requireChoice('GetStoreLocationListKey', payload.StoreLocationId, {}, read);
        return commitCabinetMutation(context, action === 'repair' ? 'CreateRepairPlanKey' : 'SubmitReturnAssetKey', payload, session, dependencies.write);
});
