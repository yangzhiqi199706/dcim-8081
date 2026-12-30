import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import CabinetAssetIntakeDialog, { __clearIntakeDraftsForTests } from './CabinetAssetIntakeDialog';
import * as intake from './cabinetAssetIntake';
import { loadOperationChoices, loadOperationPeople } from './cabinetAssetOperations';
import * as racking from './cabinetRacking';
import { t } from '../i18n';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn() }));
jest.mock('./cabinetRacking', () => ({
    ...jest.requireActual('./cabinetRacking'),
    loadRackContext: jest.fn(),
    submitCabinetRacking: jest.fn(),
    verifyCabinetRacking: jest.fn(),
}));
jest.mock('./cabinetAssetIntake', () => ({
    ...jest.requireActual('./cabinetAssetIntake'),
    loadIntakeCatalog: jest.fn(),
    loadIntakeModels: jest.fn(),
    loadIntakeModel: jest.fn(),
    loadIntakeStock: jest.fn(),
    prepareIntakeInbound: jest.fn(),
    prepareIntakeOutbound: jest.fn(),
    submitIntakeInbound: jest.fn(),
    verifyIntakeInbound: jest.fn(),
    submitIntakeOutbound: jest.fn(),
    verifyIntakeOutbound: jest.fn(),
}));
jest.mock('./cabinetAssetOperations', () => ({
    ...jest.requireActual('./cabinetAssetOperations'),
    loadOperationChoices: jest.fn(),
    loadOperationPeople: jest.fn(),
}));
jest.mock('antd', () => ({ Modal: ({ open, children }) => open ? <section role="dialog">{children}</section> : null }));

const asset = { id: '21', name: 'Server', number: 'S-21', model: 'Model A' };
const scope = { cabinetId: '7', cabinetName: 'A-7', ServerCode: '1001', AreaId: '2' };
const ready = { scope, asset, fields: { DeptId: '4', EmpId: '9' }, height: 2 };
const pending = { ...asset, putoutId: '55', search: 'S-21', page: 2 };
const handoff = { preferredAssetId: '21', preferredPutoutId: '55', preferredSearch: 'S-21', preferredPage: 2 };
const onRack = jest.fn();
const onClose = jest.fn();
const text = key => t('cabinetAssets.' + key);
let host;
let root;
const byText = (tag, value) => Array.from(host.querySelectorAll(tag)).find(node => node.textContent === value);
const button = key => byText('button', text(key));
const click = key => act(async () => Simulate.click(button(key)));
const change = (key, value) => act(async () => Simulate.change(host.querySelector(`[aria-label="${text(key)}"]`), { target: { value } }));
const review = () => act(async () => Simulate.submit(host.querySelector('form')));
const render = (enabled = true) => act(async () => root.render(<CabinetAssetIntakeDialog cabinetId="7" cabinetName="A-7"
    enabled={enabled} onRack={onRack} onClose={onClose} />));

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    __clearIntakeDraftsForTests();
    intake.loadIntakeCatalog.mockResolvedValue({
        types: [{ id: '1', name: 'Servers' }], suppliers: [{ id: '2', name: 'Supplier' }], stores: [{ id: '3', name: 'Warehouse' }],
    });
    intake.loadIntakeModels.mockResolvedValue([{ id: '19', name: 'Model A' }]);
    intake.loadIntakeModel.mockResolvedValue({ height: 2, attrs: [{ id: '50', AttrName: 'Mount', AttributeVal: 'Rack' }] });
    intake.loadIntakeStock.mockResolvedValue({ page: 1, pages: 1, rows: [asset] });
    intake.prepareIntakeInbound.mockImplementation(async fields => ({ body: intake.validateIntakeInbound(fields), height: 2 }));
    intake.prepareIntakeOutbound.mockResolvedValue(ready);
    intake.submitIntakeInbound.mockResolvedValue(asset);
    intake.submitIntakeOutbound.mockResolvedValue(pending);
    intake.verifyIntakeInbound.mockResolvedValue(asset);
    intake.verifyIntakeOutbound.mockResolvedValue(pending);
    loadOperationChoices.mockResolvedValue({ departments: [{ id: '4', DeptName: 'Operations' }] });
    loadOperationPeople.mockResolvedValue([{ id: '9', PersonName: 'Owner' }]);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

const enterOwner = async () => {
    await change('operationDepartment', '4');
    await change('operationPerson', '9');
};
const enterNew = async () => {
    await click('intakeNew');
    await change('intakeType', '1');
    await change('model', '19');
    await change('number', 'S-21');
    await change('intakeBuyTime', '2026-12-09');
    await change('intakeWarranty', '0');
    await change('returnStore', '3');
    await change('intakeSupplier', '2');
    await enterOwner();
};

test('requires separate inbound and outbound confirmation and hands off the verified pending row', async () => {
    await render();
    await enterNew();
    expect(host.textContent).toContain('2 U');
    expect(host.textContent).toContain('Warehouse');
    await review();
    expect(intake.submitIntakeInbound).not.toHaveBeenCalled();
    await click('intakeConfirmInbound');
    expect(intake.submitIntakeInbound).toHaveBeenCalledWith(expect.objectContaining({
        body: expect.objectContaining({ number: 1, AssetsNumber: 'S-21' }),
        height: 2,
    }));
    expect(onRack).not.toHaveBeenCalled();
    expect(button('intakeContinueOutbound')).toBeDefined();
    await click('intakeContinueOutbound');
    await review();
    expect(intake.submitIntakeOutbound).not.toHaveBeenCalled();
    await click('intakeConfirmOutbound');
    expect(intake.submitIntakeOutbound).toHaveBeenCalledWith(ready);
    expect(onRack).not.toHaveBeenCalled();
    await click('intakeContinueRack');
    expect(onRack).toHaveBeenCalledWith(handoff);
});

test('checks an uncertain result without submitting again or advancing on an unverified response', async () => {
    intake.submitIntakeOutbound.mockRejectedValueOnce(new Error('cabinetAssets.operationUncertain'));
    intake.verifyIntakeOutbound.mockResolvedValueOnce(null);
    await render();
    await click('intakeStock');
    await act(async () => Simulate.click(byText('button', 'Server · S-21 · Model A · 21')));
    await enterOwner();
    await review();
    await click('intakeConfirmOutbound');
    expect(button('intakeConfirmOutbound')).toBeUndefined();
    await click('intakeCheckResult');
    expect(button('intakeContinueRack')).toBeUndefined();
    expect(onRack).not.toHaveBeenCalled();
    await click('intakeCheckResult');
    expect(intake.verifyIntakeOutbound).toHaveBeenCalledTimes(2);
    expect(intake.submitIntakeOutbound).toHaveBeenCalledTimes(1);
    await click('intakeContinueRack');
    expect(onRack).toHaveBeenCalledWith(handoff);
});

test('pending entry reuses the existing workflow and paused operations cannot write', async () => {
    await render(false);
    expect(button('intakePending').disabled).toBe(true);
    await render(true);
    await click('intakePending');
    expect(onRack).toHaveBeenCalledWith({});
    expect(intake.submitIntakeInbound).not.toHaveBeenCalled();
    expect(intake.submitIntakeOutbound).not.toHaveBeenCalled();
});

test('one-stop racking mode prechecks cabinet U space and executes inbound -> outbound -> rack with a single owner entry and checkpoint safety', async () => {
    const onSuccess = jest.fn();
    const tightSummary = {
        valid: true,
        total: 4,
        used: 3,
        free: 1,
        longestFree: 1,
        slots: [
            { position: 1, free: false, status: 'installed', assetId: '10' },
            { position: 2, free: true, status: 'free', assetId: '' },
            { position: 3, free: false, status: 'installed', assetId: '11' },
            { position: 4, free: false, status: 'installed', assetId: '12' },
        ],
    };
    const roomySummary = {
        valid: true,
        total: 4,
        used: 1,
        free: 3,
        longestFree: 3,
        slots: [
            { position: 1, free: false, status: 'installed', assetId: '10' },
            { position: 2, free: true, status: 'free', assetId: '' },
            { position: 3, free: true, status: 'free', assetId: '' },
            { position: 4, free: true, status: 'free', assetId: '' },
        ],
    };

    // 1) Prechecks continuous U space BEFORE any inbound write when cabinet cannot fit 2U device.
    await act(async () => root.render(
        <CabinetAssetIntakeDialog
            cabinetId="7"
            cabinetName="A-7"
            summary={tightSummary}
            enabled
            onRack={onRack}
            onClose={onClose}
            onSuccess={onSuccess}
        />
    ));
    await click('intakeNew');
    await change('intakeType', '1');
    await change('model', '19');
    await act(async () => Simulate.click(button('intakeAutoNumber')));
    await enterOwner();
    await review();
    expect(intake.prepareIntakeInbound).not.toHaveBeenCalled();
    expect(host.textContent).toContain('1 U');

    // 2) With sufficient space (2-4 U free), completes all 3 phases and recovers from uncertain phase 3 without repeating phase 1 or 2.
    racking.loadRackContext.mockResolvedValue({
        putoutId: '55',
        assetId: '21',
        cabinetId: '7',
        number: 'S-21',
        name: 'Server',
        height: 2,
        start: 2,
        end: 3,
    });
    racking.submitCabinetRacking.mockRejectedValueOnce(new Error('cabinetAssets.operationUncertain'));
    racking.verifyCabinetRacking.mockResolvedValueOnce(true);

    await act(async () => root.render(
        <CabinetAssetIntakeDialog
            cabinetId="7"
            cabinetName="A-7"
            summary={roomySummary}
            preferredStart={2}
            enabled
            onRack={onRack}
            onClose={onClose}
            onSuccess={onSuccess}
        />
    ));
    await change('number', 'S-21');
    await review();
    expect(host.textContent).toContain('2\u20133 U');
    await click('intakeConfirmOneStop');

    expect(intake.submitIntakeInbound).toHaveBeenCalledTimes(1);
    expect(intake.submitIntakeOutbound).toHaveBeenCalledTimes(1);
    expect(racking.submitCabinetRacking).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();

    // Reconciling phase 3 finishes without re-submitting inbound or outbound!
    await click('intakeCheckResult');
    expect(intake.submitIntakeInbound).toHaveBeenCalledTimes(1);
    expect(intake.submitIntakeOutbound).toHaveBeenCalledTimes(1);
    expect(racking.verifyCabinetRacking).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
});

test('opens catalog maintenance pages inside an embedded modal instead of a new window and refreshes on close', async () => {
    await render();
    await click('intakeNew');
    expect(host.querySelector('.ca-intake-catalog a[target="_blank"]')).toBeNull();
    expect(intake.loadIntakeCatalog).toHaveBeenCalledTimes(1);

    const typeBtn = host.querySelector('[data-catalog-page="asset-type-list.html"]');
    expect(typeBtn).not.toBeNull();
    await act(async () => Simulate.click(typeBtn));

    let frame = host.querySelector('iframe.ca-catalog-frame');
    expect(frame).not.toBeNull();
    expect(frame.getAttribute('src')).toContain('asset-type-list.html');

    const supplierTab = host.querySelector('[data-catalog-tab="system-supplier-list.html"]');
    await act(async () => Simulate.click(supplierTab));
    frame = host.querySelector('iframe.ca-catalog-frame');
    expect(frame.getAttribute('src')).toContain('system-supplier-list.html');

    await click('intakeCatalogDone');
    expect(host.querySelector('iframe.ca-catalog-frame')).toBeNull();
    expect(intake.loadIntakeCatalog).toHaveBeenCalledTimes(2);
});
