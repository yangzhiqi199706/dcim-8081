import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import {
    loadCabinetAssetEditContext,
    computeMaintenanceEndDate,
    submitCabinetAssetEdit,
} from './cabinetAssetEdit';
import CabinetAssetEditDialog from './CabinetAssetEditDialog';
import * as editModule from './cabinetAssetEdit';
import * as opsModule from './cabinetAssetOperations';
import { t } from '../i18n';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn() }));
jest.mock('antd', () => ({
    Modal: ({ open, title, children, onCancel }) => open
        ? <section role="dialog"><h2>{title}</h2><button onClick={onCancel}>Close</button>{children}</section>
        : null,
}));

const makeRequest = (overrides = {}) => jest.fn(async (route, payload = {}) => {
    if (overrides[route]) return overrides[route](payload);
    if (route === 'GetCabinetDetailKey') return { code: 100, data: { id: '7' } };
    if (route === 'GetCabinetUKey') {
        return { code: 100, data: [1, 2].map(n => ({ CabinetId: '7', ULocation: n, AssetsId: '12', UStatus: '0' })) };
    }
    if (route === 'GetAssetVisualizationKey') return { code: 100, data: { RatedU: 2 } };
    if (route === 'GetAssetsStoreDetailKey') {
        return {
            code: 100,
            data: {
                id: '12',
                AssetStatus: 'F',
                AssetsDescribe: 'Core Switch',
                AssetsNumber: 'AST-001',
                BuyTime: '2024-03-15 00:00:00',
                EmpId: '6',
                DeptId: '4',
                SupplierId: '10',
                RentId: '20',
                MaintenanceId: '30',
            },
        };
    }
    if (route === 'GetGroundingAssetsListKey') {
        return { code: 100, data: { info: [{ id: '31', AssetsId: '12', CabinetId: '7', EmpId: '6', DeptId: '4' }] } };
    }
    if (route === 'GetDeptListKey') {
        return { code: 100, data: [{ id: '4', DeptName: 'IT Dept' }, { id: '5', DeptName: 'Ops Dept' }] };
    }
    if (route === 'GetEmpListKey') {
        if (payload.DeptId === '4') return { code: 100, data: [{ id: '6', PersonName: 'Alice', DeptId: '4' }] };
        if (payload.DeptId === '5') return { code: 100, data: [{ id: '8', PersonName: 'Carol', DeptId: '5' }] };
        return { code: 100, data: [{ id: '6', PersonName: 'Alice', DeptId: '4' }, { id: '8', PersonName: 'Carol', DeptId: '5' }] };
    }
    if (route === 'GetSupplierListKey') {
        return { code: 100, data: [{ id: '10', SupplierName: 'Vendor A' }, { id: '11', SupplierName: 'Vendor B' }] };
    }
    if (route === 'GetTenantListKey') {
        return { code: 100, data: [{ id: '20', TenantName: 'Tenant A' }, { id: '21', TenantName: 'Tenant B' }] };
    }
    if (route === 'GetMaintenanceListKey') {
        return {
            code: 100,
            data: {
                info: [
                    { id: '30', MaintenanceName: 'Gold Care', StartTime: '2025-01-31 00:00:00', MaintenanceMonth: 13 },
                    { id: '31', MaintenanceName: 'Silver Care', StartTime: '2026-06-01 00:00:00', MaintenanceMonth: 12 },
                ],
                page: { p_n: 1 },
            },
        };
    }
    return { code: 100, data: [] };
});

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    localStorage.setItem('token', 'existing-session');
    jest.clearAllMocks();
});

test('computes maintenance end date matching backend month clamping rules', () => {
    expect(computeMaintenanceEndDate({ StartTime: '2025-01-31 00:00:00', MaintenanceMonth: 1 })).toBe('2025-02-28');
    expect(computeMaintenanceEndDate({ StartTime: '2025-01-31 00:00:00', MaintenanceMonth: 13 })).toBe('2026-02-28');
});

test('loads edit context with initial values and only exposes ip/SerialNumber when present in backend schema', async () => {
    const request = makeRequest();
    const ctx = await loadCabinetAssetEditContext('7', '12', request);
    expect(ctx.hasIpField).toBe(false);
    expect(ctx.hasSerialField).toBe(false);
    expect(ctx.initial).toEqual({
        AssetsNumber: 'AST-001',
        AssetsDescribe: 'Core Switch',
        BuyTime: '2024-03-15',
        DeptId: '4',
        EmpId: '6',
        SupplierId: '10',
        RentId: '20',
        MaintenanceId: '30',
    });
    expect(ctx.choices.maintenances[0].endDate).toBe('2026-02-28');
});

test('submits store patch, owner change, and maintenance rebind in exact backend order', async () => {
    const request = makeRequest();
    const write = jest.fn(async () => ({ code: 100, data: true }));
    const ctx = await loadCabinetAssetEditContext('7', '12', request);

    await submitCabinetAssetEdit(ctx, {
        AssetsNumber: 'AST-002',
        AssetsDescribe: 'Edge Switch',
        BuyTime: '2025-04-01',
        DeptId: '5',
        EmpId: '8',
        SupplierId: '11',
        RentId: '',
        MaintenanceId: '31',
    }, { read: request, write });

    expect(write.mock.calls).toEqual([
        ['ChangeAssetsStoreKey', {
            id: '12',
            AssetsNumber: 'AST-002',
            AssetsDescribe: 'Edge Switch',
            BuyTime: '2025-04-01',
            SupplierId: '11',
            RentId: '',
        }],
        ['ChangeAssetsLocationKey', { id: '31', AssetsId: '12', EmpId: '8' }],
        ['CancelRelationMaintenanceKey', { id: '12', MaintenanceId: '30' }],
        ['RelationMaintenanceKey', { id: '31', AssetsId: '12' }],
    ]);
});

test('rejects submission when nothing changed', async () => {
    const request = makeRequest();
    const write = jest.fn();
    const ctx = await loadCabinetAssetEditContext('7', '12', request);

    await expect(submitCabinetAssetEdit(ctx, ctx.initial, { read: request, write }))
        .rejects.toThrow('cabinetAssets.editUnchanged');
    expect(write).not.toHaveBeenCalled();
});

test('CabinetAssetEditDialog loads fields, enables save on change, and submits', async () => {
    const loadSpy = jest.spyOn(editModule, 'loadCabinetAssetEditContext').mockResolvedValue({
        cabinetId: '7',
        assetId: '12',
        groundingId: '31',
        positions: [1, 2],
        status: 'F',
        name: 'Core Switch',
        number: 'AST-001',
        assetEmpId: '6',
        groundingEmpId: '6',
        hasIpField: false,
        hasSerialField: false,
        initial: {
            AssetsNumber: 'AST-001',
            AssetsDescribe: 'Core Switch',
            BuyTime: '2024-03-15',
            DeptId: '4',
            EmpId: '6',
            SupplierId: '10',
            RentId: '',
            MaintenanceId: '',
        },
        choices: {
            departments: [{ id: '4', DeptName: 'IT Dept' }],
            suppliers: [{ id: '10', SupplierName: 'Vendor A' }, { id: '11', SupplierName: 'Vendor B' }],
            tenants: [{ id: '20', TenantName: 'Tenant A' }],
            maintenances: [{ id: '31', MaintenanceName: 'Silver Care', endDate: '2027-06-01' }],
        },
    });
    const peopleSpy = jest.spyOn(opsModule, 'loadOperationPeople').mockResolvedValue([{ id: '6', PersonName: 'Alice' }]);
    const submitSpy = jest.spyOn(editModule, 'submitCabinetAssetEdit').mockResolvedValue(true);
    const onSuccess = jest.fn();

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
        root.render(
            <CabinetAssetEditDialog
                cabinetId="7"
                asset={{ id: '12', name: 'Core Switch' }}
                enabled
                onClose={() => {}}
                onSuccess={onSuccess}
            />
        );
    });

    const descInput = host.querySelector(`[aria-label="${t('cabinetAssets.detail_AssetsDescribe')}"]`);
    const saveButton = Array.from(host.querySelectorAll('button')).find(btn => btn.textContent === t('cabinetAssets.ownerSave'));
    expect(descInput.value).toBe('Core Switch');
    expect(saveButton.disabled).toBe(true);

    act(() => {
        Simulate.change(descInput, { target: { value: 'Core Switch v2' } });
    });
    expect(saveButton.disabled).toBe(false);

    await act(async () => {
        Simulate.click(saveButton);
    });

    expect(submitSpy).toHaveBeenCalledWith(
        expect.objectContaining({ assetId: '12' }),
        expect.objectContaining({ AssetsDescribe: 'Core Switch v2' })
    );
    expect(onSuccess).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    host.remove();
    loadSpy.mockRestore();
    peopleSpy.mockRestore();
    submitSpy.mockRestore();
});
