import { cabinetId, cabinetText } from './cabinetAssets';
import { cabinetAssetRequest, loadCabinetSnapshot } from './cabinetAssetsApi';
import { operationRows, readAllOperationRows, loadOperationChoices, runCabinetMutation, commitCabinetMutation } from './cabinetAssetOperations';

const fail = key => { throw new Error('cabinetAssets.' + key); };

const dataOf = response => {
    if (response === null || (response && [300, 401, 403].includes(Number(response.code)))) return fail('authRequired');
    if (!response || Number(response.code) !== 100 || response.data === false) return fail('operationFailed');
    return response.data;
};

const pickGroundingRow = (rows, cabinetIdValue, assetId) => {
    if (!Array.isArray(rows) || !rows.length) return null;
    const exact = rows.find(row => cabinetId(row && row.AssetsId) === assetId && cabinetId(row && row.CabinetId) === cabinetIdValue && cabinetId(row && row.id));
    if (exact) return exact;
    if (rows.length === 1 && cabinetId(rows[0] && rows[0].AssetsId) === assetId && cabinetId(rows[0] && rows[0].id)) return rows[0];
    return null;
};

const resolveCurrentDeptId = async (grounding, info, currentEmpId, departments, request) => {
    const directDeptId = cabinetId(grounding && grounding.DeptId) || cabinetId(info && info.DeptId);
    if (directDeptId && departments.some(row => cabinetId(row && row.id) === directDeptId)) return directDeptId;

    const deptName = cabinetText(grounding && grounding.DeptName) || cabinetText(info && info.DeptName);
    if (deptName) {
        const matched = departments.find(row => cabinetText(row && row.DeptName) === deptName && cabinetId(row && row.id));
        if (matched) return cabinetId(matched.id);
    }

    if (currentEmpId) {
        try {
            const people = await readAllOperationRows(request, 'GetEmpListKey', { ComboBox: 'all' });
            const person = people.find(row => cabinetId(row && row.id) === currentEmpId);
            const resolved = cabinetId(person && person.DeptId);
            if (resolved) return resolved;
        } catch (error) {
            if (error && error.message === 'cabinetAssets.authRequired') throw error;
        }
    }
    return directDeptId;
};

export const loadCabinetOwnerContext = async (cabinet, asset, request = cabinetAssetRequest) => {
    const cabinetIdValue = cabinetId(cabinet), assetId = cabinetId(asset);
    if (!cabinetIdValue || !assetId) return fail('invalidRequest');

    const [snapshot, raw, rows, choices] = await Promise.all([
        loadCabinetSnapshot(cabinetIdValue, request),
        request('GetAssetsStoreDetailKey', { id: assetId }),
        request('GetGroundingAssetsListKey', { AssetsId: assetId, pageNo: 1, pageSize: 5 }),
        loadOperationChoices('repair', request),
    ]);

    const info = dataOf(raw);
    const groundingList = operationRows(rows);
    const item = snapshot.summary.assets.find(value => value.id === assetId);
    if (!item || !info || cabinetId(info.id) !== assetId) return fail('operationUnavailable');

    const grounding = pickGroundingRow(groundingList, cabinetIdValue, assetId);
    const groundingId = cabinetId(grounding && grounding.id);
    const assetEmpId = cabinetId(info.EmpId);
    const groundingEmpId = cabinetId(grounding && grounding.EmpId);
    const currentEmpId = groundingEmpId || assetEmpId;
    const departments = Array.isArray(choices && choices.departments) ? choices.departments : [];
    const currentDeptId = await resolveCurrentDeptId(grounding, info, currentEmpId, departments, request);

    const deptRow = departments.find(row => cabinetId(row && row.id) === currentDeptId);
    const currentDeptName = cabinetText(grounding && grounding.DeptName) || cabinetText(info.DeptName) || cabinetText(deptRow && deptRow.DeptName);
    const currentPersonName = cabinetText(grounding && grounding.PersonName) || cabinetText(info.PersonName);

    return {
        cabinetId: cabinetIdValue,
        assetId,
        groundingId,
        positions: item.positions,
        status: cabinetText(info.AssetStatus),
        name: cabinetText(info.AssetsDescribe) || item.name,
        number: cabinetText(info.AssetsNumber) || item.number,
        assetEmpId,
        groundingEmpId,
        currentEmpId,
        currentDeptId,
        currentDeptName,
        currentPersonName,
        departments,
    };
};

export const validateOwnerFields = fields => {
    const DeptId = cabinetId(fields && fields.DeptId);
    const EmpId = cabinetId(fields && fields.EmpId);
    if (!DeptId || !EmpId) return fail('operationRequired');
    return { DeptId, EmpId };
};

export const submitCabinetAssetOwner = async (context, fields, dependencies = {}) => runCabinetMutation(context, async session => {
    const read = dependencies.read || cabinetAssetRequest;
    const load = dependencies.load || loadCabinetOwnerContext;
    const { DeptId, EmpId } = validateOwnerFields(fields);

    const [fresh, departments, people] = await Promise.all([
        load(context.cabinetId, context.assetId, read),
        readAllOperationRows(read, 'GetDeptListKey', { ComboBox: 'all' }),
        readAllOperationRows(read, 'GetEmpListKey', { ComboBox: 'all', DeptId }),
    ]);

    if (fresh.groundingId !== context.groundingId) return fail('operationChanged');
    if (!departments.some(row => cabinetId(row && row.id) === DeptId)) return fail('operationChanged');
    if (!people.some(row => cabinetId(row && row.id) === EmpId)) return fail('operationChanged');

    const groundingMatches = !fresh.groundingId || fresh.groundingEmpId === EmpId;
    if (fresh.currentEmpId === EmpId && fresh.assetEmpId === EmpId && groundingMatches) {
        return fail('ownerUnchanged');
    }

    if (fresh.groundingId) {
        if (fresh.assetEmpId !== EmpId) {
            return commitCabinetMutation(
                context,
                'ChangeAssetsLocationKey',
                { id: fresh.groundingId, AssetsId: fresh.assetId, EmpId },
                session,
                dependencies.write
            );
        }
        return commitCabinetMutation(
            context,
            'ChangeGroundingAssetsKey',
            { id: fresh.groundingId, AssetsId: fresh.assetId, EmpId },
            session,
            dependencies.write
        );
    }

    return commitCabinetMutation(
        context,
        'ChangeAssetsStoreKey',
        { id: fresh.assetId, EmpId },
        session,
        dependencies.write
    );
});
