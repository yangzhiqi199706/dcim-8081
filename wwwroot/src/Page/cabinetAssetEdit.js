import { cabinetId, cabinetText } from './cabinetAssets';
import { cabinetAssetRequest, loadCabinetSnapshot } from './cabinetAssetsApi';
import { operationRows, readAllOperationRows, loadOperationChoices, runCabinetMutation, commitCabinetMutation } from './cabinetAssetOperations';

const fail = key => { throw new Error('cabinetAssets.' + key); };

const dataOf = response => {
    if (response === null || (response && [300, 401, 403].includes(Number(response.code)))) return fail('authRequired');
    if (!response || Number(response.code) !== 100 || response.data === false) return fail('operationFailed');
    return response.data;
};

const optionalRows = async (request, route, payload = { ComboBox: 'all' }) => {
    try {
        return await readAllOperationRows(request, route, payload);
    } catch (error) {
        if (error && error.message === 'cabinetAssets.authRequired') throw error;
        return [];
    }
};

const pickGroundingRow = (rows, cabinetIdValue, assetId) => {
    if (!Array.isArray(rows) || !rows.length) return null;
    const exact = rows.find(row => cabinetId(row && row.AssetsId) === assetId && cabinetId(row && row.CabinetId) === cabinetIdValue && cabinetId(row && row.id));
    if (exact) return exact;
    if (rows.length === 1 && cabinetId(rows[0] && rows[0].AssetsId) === assetId && cabinetId(rows[0] && rows[0].id)) return rows[0];
    return null;
};

const normalizeDate = value => {
    const raw = cabinetText(value);
    const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
};

const normalizeOptionalId = value => {
    const id = cabinetId(value);
    return id && id !== '0' ? id : '';
};

export const computeMaintenanceEndDate = maintenance => {
    const start = normalizeDate(maintenance && maintenance.StartTime);
    const months = Number(maintenance && maintenance.MaintenanceMonth);
    if (!start || !Number.isInteger(months) || months < 0) return '';
    const [year, month, day] = start.split('-').map(Number);
    let endYear = year + Math.floor(months / 12);
    let endMonth = month + (months % 12);
    if (endMonth > 12) {
        endYear += 1;
        endMonth -= 12;
    }
    const lastDay = new Date(endYear, endMonth, 0).getDate();
    const mm = String(endMonth).padStart(2, '0');
    const dd = String(Math.min(day, lastDay)).padStart(2, '0');
    return `${endYear}-${mm}-${dd}`;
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
        const people = await optionalRows(request, 'GetEmpListKey', { ComboBox: 'all' });
        const person = people.find(row => cabinetId(row && row.id) === currentEmpId);
        const resolved = cabinetId(person && person.DeptId);
        if (resolved) return resolved;
    }
    return directDeptId;
};

export const loadCabinetAssetEditContext = async (cabinet, asset, request = cabinetAssetRequest) => {
    const cabinetIdValue = cabinetId(cabinet), assetId = cabinetId(asset);
    if (!cabinetIdValue || !assetId) return fail('invalidRequest');

    const [snapshot, raw, rows, choices, suppliers, tenants, maintenances] = await Promise.all([
        loadCabinetSnapshot(cabinetIdValue, request),
        request('GetAssetsStoreDetailKey', { id: assetId }),
        request('GetGroundingAssetsListKey', { AssetsId: assetId, pageNo: 1, pageSize: 5 }),
        loadOperationChoices('repair', request),
        optionalRows(request, 'GetSupplierListKey', { ComboBox: 'all' }),
        optionalRows(request, 'GetTenantListKey', { ComboBox: 'all' }),
        optionalRows(request, 'GetMaintenanceListKey', { pageNo: 1, pageSize: 200 }),
    ]);

    const info = dataOf(raw);
    const groundingList = operationRows(rows);
    const item = snapshot.summary.assets.find(value => value.id === assetId);
    if (!item || !info || cabinetId(info.id) !== assetId) return fail('operationUnavailable');

    const grounding = pickGroundingRow(groundingList, cabinetIdValue, assetId);
    const groundingId = cabinetId(grounding && grounding.id);
    const assetEmpId = normalizeOptionalId(info.EmpId);
    const groundingEmpId = normalizeOptionalId(grounding && grounding.EmpId);
    const currentEmpId = groundingEmpId || assetEmpId;
    const departments = Array.isArray(choices && choices.departments) ? choices.departments : [];
    const currentDeptId = await resolveCurrentDeptId(grounding, info, currentEmpId, departments, request);

    const hasIpField = Object.prototype.hasOwnProperty.call(info, 'ip');
    const hasSerialField = Object.prototype.hasOwnProperty.call(info, 'SerialNumber');

    const initial = {
        AssetsNumber: cabinetText(info.AssetsNumber),
        AssetsDescribe: cabinetText(info.AssetsDescribe),
        BuyTime: normalizeDate(info.BuyTime),
        DeptId: currentDeptId,
        EmpId: currentEmpId,
        SupplierId: normalizeOptionalId(info.SupplierId),
        RentId: normalizeOptionalId(info.RentId),
        MaintenanceId: normalizeOptionalId(info.MaintenanceId),
        ...(hasIpField ? { ip: cabinetText(info.ip) } : {}),
        ...(hasSerialField ? { SerialNumber: cabinetText(info.SerialNumber) } : {}),
    };

    return {
        cabinetId: cabinetIdValue,
        assetId,
        groundingId,
        positions: item.positions,
        status: cabinetText(info.AssetStatus),
        name: initial.AssetsDescribe || item.name,
        number: initial.AssetsNumber || item.number,
        assetEmpId,
        groundingEmpId,
        hasIpField,
        hasSerialField,
        initial,
        choices: {
            departments,
            suppliers,
            tenants,
            maintenances: maintenances.map(row => ({
                ...row,
                endDate: computeMaintenanceEndDate(row),
            })),
        },
    };
};

export const normalizeEditValues = (fields, context) => {
    const raw = fields || {};
    const AssetsNumber = cabinetText(raw.AssetsNumber);
    const AssetsDescribe = cabinetText(raw.AssetsDescribe);
    const BuyTime = cabinetText(raw.BuyTime);
    const DeptId = normalizeOptionalId(raw.DeptId);
    const EmpId = normalizeOptionalId(raw.EmpId);
    const SupplierId = normalizeOptionalId(raw.SupplierId);
    const RentId = normalizeOptionalId(raw.RentId);
    const MaintenanceId = normalizeOptionalId(raw.MaintenanceId);

    if (AssetsNumber.length > 200 || AssetsDescribe.length > 500) return fail('operationRequired');
    if (BuyTime && (!/^\d{4}-\d{2}-\d{2}$/.test(BuyTime) || !Number.isFinite(new Date(BuyTime + 'T00:00:00Z').getTime()))) {
        return fail('operationRequired');
    }
    if ((DeptId && !EmpId) || (!DeptId && EmpId)) return fail('operationRequired');

    const normalized = {
        AssetsNumber,
        AssetsDescribe,
        BuyTime,
        DeptId,
        EmpId,
        SupplierId,
        RentId,
        MaintenanceId,
    };

    if (context && context.hasIpField) {
        const ip = cabinetText(raw.ip);
        if (ip.length > 100) return fail('operationRequired');
        normalized.ip = ip;
    }
    if (context && context.hasSerialField) {
        const SerialNumber = cabinetText(raw.SerialNumber);
        if (SerialNumber.length > 200) return fail('operationRequired');
        normalized.SerialNumber = SerialNumber;
    }
    return normalized;
};

export const diffAssetEditFields = (nextValues, context) => {
    const base = (context && context.initial) || {};
    const storePatch = {};
    const directKeys = ['AssetsNumber', 'AssetsDescribe', 'BuyTime', 'SupplierId', 'RentId'];
    if (context && context.hasIpField) directKeys.push('ip');
    if (context && context.hasSerialField) directKeys.push('SerialNumber');

    directKeys.forEach(key => {
        if ((nextValues[key] || '') !== (base[key] || '')) {
            storePatch[key] = nextValues[key] || '';
        }
    });

    const ownerChanged = Boolean(
        nextValues.EmpId
        && (
            nextValues.EmpId !== (context.assetEmpId || '')
            || (context.groundingId && nextValues.EmpId !== (context.groundingEmpId || ''))
        )
    );
    const maintenanceChanged = (nextValues.MaintenanceId || '') !== (base.MaintenanceId || '');

    return {
        storePatch,
        hasStorePatch: Object.keys(storePatch).length > 0,
        ownerChanged,
        maintenanceChanged,
        hasChanges: Object.keys(storePatch).length > 0 || ownerChanged || maintenanceChanged,
    };
};

export const submitCabinetAssetEdit = async (context, fields, dependencies = {}) => runCabinetMutation(context, async session => {
    const read = dependencies.read || cabinetAssetRequest;
    const load = dependencies.load || loadCabinetAssetEditContext;
    const nextValues = normalizeEditValues(fields, context);

    const fresh = await load(context.cabinetId, context.assetId, read);
    if (fresh.groundingId !== context.groundingId) return fail('operationChanged');

    const diff = diffAssetEditFields(nextValues, fresh);
    if (!diff.hasChanges) return fail('editUnchanged');

    if (diff.ownerChanged) {
        if (!nextValues.DeptId || !nextValues.EmpId) return fail('operationRequired');
        const [departments, people] = await Promise.all([
            readAllOperationRows(read, 'GetDeptListKey', { ComboBox: 'all' }),
            readAllOperationRows(read, 'GetEmpListKey', { ComboBox: 'all', DeptId: nextValues.DeptId }),
        ]);
        if (!departments.some(row => cabinetId(row && row.id) === nextValues.DeptId)) return fail('operationChanged');
        if (!people.some(row => cabinetId(row && row.id) === nextValues.EmpId)) return fail('operationChanged');
    }

    if (Object.prototype.hasOwnProperty.call(diff.storePatch, 'SupplierId') && nextValues.SupplierId) {
        if (!fresh.choices.suppliers.some(row => cabinetId(row && row.id) === nextValues.SupplierId)) return fail('operationChanged');
    }
    if (Object.prototype.hasOwnProperty.call(diff.storePatch, 'RentId') && nextValues.RentId) {
        if (!fresh.choices.tenants.some(row => cabinetId(row && row.id) === nextValues.RentId)) return fail('operationChanged');
    }
    if (diff.maintenanceChanged && nextValues.MaintenanceId) {
        if (!fresh.choices.maintenances.some(row => cabinetId(row && row.id) === nextValues.MaintenanceId)) return fail('operationChanged');
    }

    const storePayload = { ...diff.storePatch };
    let separateOwnerRoute = '';
    if (diff.ownerChanged) {
        if (fresh.groundingId) {
            separateOwnerRoute = fresh.assetEmpId !== nextValues.EmpId
                ? 'ChangeAssetsLocationKey'
                : 'ChangeGroundingAssetsKey';
        } else {
            storePayload.EmpId = nextValues.EmpId;
        }
    }

    if (Object.keys(storePayload).length > 0) {
        await commitCabinetMutation(
            context,
            'ChangeAssetsStoreKey',
            { id: fresh.assetId, ...storePayload },
            session,
            dependencies.write
        );
    }

    if (separateOwnerRoute) {
        await commitCabinetMutation(
            context,
            separateOwnerRoute,
            { id: fresh.groundingId, AssetsId: fresh.assetId, EmpId: nextValues.EmpId },
            session,
            dependencies.write
        );
    }

    if (diff.maintenanceChanged) {
        const oldMaintId = fresh.initial.MaintenanceId;
        const newMaintId = nextValues.MaintenanceId;
        if (oldMaintId) {
            await commitCabinetMutation(
                context,
                'CancelRelationMaintenanceKey',
                { id: fresh.assetId, MaintenanceId: oldMaintId },
                session,
                dependencies.write
            );
        }
        if (newMaintId) {
            await commitCabinetMutation(
                context,
                'RelationMaintenanceKey',
                { id: newMaintId, AssetsId: fresh.assetId },
                session,
                dependencies.write
            );
        }
    }

    return true;
});
