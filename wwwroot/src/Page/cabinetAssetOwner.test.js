import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { loadCabinetOwnerContext, submitCabinetAssetOwner } from './cabinetAssetOwner';
import CabinetAssetOwnerDialog from './CabinetAssetOwnerDialog';
import * as ownerModule from './cabinetAssetOwner';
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
        return { code: 100, data: { id: '12', AssetStatus: 'F', AssetsDescribe: 'Switch A', AssetsNumber: 'N12', EmpId: '6', DeptId: '4', PersonName: 'Alice', DeptName: 'IT Dept' } };
    }
    if (route === 'GetGroundingAssetsListKey') {
        return { code: 100, data: { info: [{ id: '31', AssetsId: '12', CabinetId: '7', EmpId: '6', DeptId: '4', PersonName: 'Alice', DeptName: 'IT Dept' }] } };
    }
    if (route === 'GetDeptListKey') {
        return { code: 100, data: [{ id: '4', DeptName: 'IT Dept' }, { id: '5', DeptName: 'Ops Dept' }] };
    }
    if (route === 'GetEmpListKey') {
        if (payload.DeptId === '4') return { code: 100, data: [{ id: '6', PersonName: 'Alice', DeptId: '4' }, { id: '7', PersonName: 'Bob', DeptId: '4' }] };
        if (payload.DeptId === '5') return { code: 100, data: [{ id: '8', PersonName: 'Carol', DeptId: '5' }] };
        return { code: 100, data: [{ id: '6', PersonName: 'Alice', DeptId: '4' }, { id: '8', PersonName: 'Carol', DeptId: '5' }] };
    }
    return { code: 100, data: [] };
});

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    localStorage.setItem('token', 'existing-session');
    jest.clearAllMocks();
});

test('loads owner context with current department and person from grounding and store records', async () => {
    const request = makeRequest();
    const ctx = await loadCabinetOwnerContext('7', '12', request);
    expect(ctx).toMatchObject({
        cabinetId: '7',
        assetId: '12',
        groundingId: '31',
        currentDeptId: '4',
        currentEmpId: '6',
        currentDeptName: 'IT Dept',
        currentPersonName: 'Alice',
    });
    expect(ctx.departments).toHaveLength(2);
});

test('submits owner change via ChangeAssetsLocationKey without location fields', async () => {
    const request = makeRequest();
    const write = jest.fn(async () => ({ code: 100, data: true }));
    const ctx = await loadCabinetOwnerContext('7', '12', request);

    await submitCabinetAssetOwner(ctx, { DeptId: '5', EmpId: '8' }, { read: request, write });

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('ChangeAssetsLocationKey', { id: '31', AssetsId: '12', EmpId: '8' });
    expect(write.mock.calls[0][1]).not.toHaveProperty('ULocation');
    expect(write.mock.calls[0][1]).not.toHaveProperty('CabinetId');
});

test('falls back to ChangeGroundingAssetsKey when store record already has target EmpId but grounding differs', async () => {
    const request = makeRequest({
        GetAssetsStoreDetailKey: () => ({ code: 100, data: { id: '12', AssetStatus: 'F', EmpId: '8', DeptId: '5' } }),
        GetGroundingAssetsListKey: () => ({ code: 100, data: { info: [{ id: '31', AssetsId: '12', CabinetId: '7', EmpId: '6', DeptId: '4' }] } }),
    });
    const write = jest.fn(async () => ({ code: 100, data: true }));
    const ctx = await loadCabinetOwnerContext('7', '12', request);

    await submitCabinetAssetOwner(ctx, { DeptId: '5', EmpId: '8' }, { read: request, write });

    expect(write).toHaveBeenCalledWith('ChangeGroundingAssetsKey', { id: '31', AssetsId: '12', EmpId: '8' });
});

test('falls back to ChangeAssetsStoreKey when no grounding row exists', async () => {
    const request = makeRequest({
        GetGroundingAssetsListKey: () => ({ code: 100, data: { info: [] } }),
    });
    const write = jest.fn(async () => ({ code: 100, data: true }));
    const ctx = await loadCabinetOwnerContext('7', '12', request);

    await submitCabinetAssetOwner(ctx, { DeptId: '5', EmpId: '8' }, { read: request, write });

    expect(write).toHaveBeenCalledWith('ChangeAssetsStoreKey', { id: '12', EmpId: '8' });
});

test('rejects unchanged owner and mismatched department/person pairs without writing', async () => {
    const request = makeRequest();
    const write = jest.fn();
    const ctx = await loadCabinetOwnerContext('7', '12', request);

    await expect(submitCabinetAssetOwner(ctx, { DeptId: '4', EmpId: '6' }, { read: request, write }))
        .rejects.toThrow('cabinetAssets.ownerUnchanged');
    await expect(submitCabinetAssetOwner(ctx, { DeptId: '4', EmpId: '8' }, { read: request, write }))
        .rejects.toThrow('cabinetAssets.operationChanged');
    expect(write).not.toHaveBeenCalled();
});

test('CabinetAssetOwnerDialog preloads current owner, cascades people on department change, and submits', async () => {
    const loadSpy = jest.spyOn(ownerModule, 'loadCabinetOwnerContext').mockResolvedValue({
        cabinetId: '7',
        assetId: '12',
        groundingId: '31',
        positions: [1, 2],
        status: 'F',
        name: 'Switch A',
        number: 'N12',
        assetEmpId: '6',
        groundingEmpId: '6',
        currentEmpId: '6',
        currentDeptId: '4',
        currentDeptName: 'IT Dept',
        currentPersonName: 'Alice',
        departments: [{ id: '4', DeptName: 'IT Dept' }, { id: '5', DeptName: 'Ops Dept' }],
    });
    const peopleSpy = jest.spyOn(opsModule, 'loadOperationPeople').mockImplementation(async deptId => (
        deptId === '4'
            ? [{ id: '6', PersonName: 'Alice' }, { id: '7', PersonName: 'Bob' }]
            : [{ id: '8', PersonName: 'Carol' }]
    ));
    const submitSpy = jest.spyOn(ownerModule, 'submitCabinetAssetOwner').mockResolvedValue(true);
    const onSuccess = jest.fn();

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
        root.render(
            <CabinetAssetOwnerDialog
                cabinetId="7"
                asset={{ id: '12', name: 'Switch A' }}
                focusField="DeptId"
                enabled
                onClose={() => {}}
                onSuccess={onSuccess}
            />
        );
    });

    const deptSelect = host.querySelector(`[aria-label="${t('cabinetAssets.operationDepartment')}"]`);
    const empSelect = host.querySelector(`[aria-label="${t('cabinetAssets.operationPerson')}"]`);
    const saveButton = Array.from(host.querySelectorAll('button')).find(btn => btn.textContent === t('cabinetAssets.ownerSave'));

    expect(deptSelect.value).toBe('4');
    expect(empSelect.value).toBe('6');
    expect(saveButton.disabled).toBe(true);

    await act(async () => {
        Simulate.change(deptSelect, { target: { value: '5' } });
    });
    expect(empSelect.value).toBe('');

    act(() => {
        Simulate.change(empSelect, { target: { value: '8' } });
    });
    expect(saveButton.disabled).toBe(false);

    await act(async () => {
        Simulate.click(saveButton);
    });

    expect(submitSpy).toHaveBeenCalledWith(expect.objectContaining({ assetId: '12' }), { DeptId: '5', EmpId: '8' });
    expect(onSuccess).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    host.remove();
    loadSpy.mockRestore();
    peopleSpy.mockRestore();
    submitSpy.mockRestore();
});
