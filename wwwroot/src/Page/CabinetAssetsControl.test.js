import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import CabinetAssetsControl from './CabinetAssetsControl';
import { summarizeCabinetSlots } from './cabinetAssets';
import { readCabinetOverview, readCabinetSnapshot, loadCabinetAssetDetail } from './cabinetAssetsApi';
import { t } from '../i18n';
import { downloadCsv } from './dataDetailsExport';
import {loadPendingRepair} from './cabinetAssetWorkflow';
jest.mock('./cabinetAssetWorkflow',()=>({...jest.requireActual('./cabinetAssetWorkflow'),loadPendingRepair:jest.fn()}));
jest.mock('./dataDetailsExport', () => ({ ...jest.requireActual('./dataDetailsExport'), downloadCsv: jest.fn() }));
jest.mock('./cabinetAssetsApi', () => ({ cabinetSession: () => 'test', readCabinetOverview: jest.fn(), readCabinetSnapshot: jest.fn(), loadCabinetAssetDetail: jest.fn(), cabinetAssetRequest: jest.fn().mockResolvedValue({ code: 100, data: { info: [], page: { total: 0 } } }) }));
jest.mock('../Assets/httpsend',()=>({getData:jest.fn()}));
jest.mock('antd', () => ({ Modal: ({open,title,children,onCancel}) => open ? <section role="dialog"><h2>{title}</h2><button onClick={onCancel}>Close</button>{children}</section> : null }));
let host, root;
const value = () => ({ cabinet: { id: '7', column: 'A', position: '1' }, checkedAt: Date.now(), summary: summarizeCabinetSlots([
    { CabinetId: '7', ULocation: '1', AssetsId: '12', UStatus: '0', AssetsDescribe: 'Server A', AssetsNumber: 'N12' },
    { CabinetId: '7', ULocation: '2', AssetsId: null, UStatus: null }], 2, '7') });
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true; jest.clearAllMocks();
    readCabinetOverview.mockImplementation(async () => value());
    readCabinetSnapshot.mockImplementation(async () => value());loadCabinetAssetDetail.mockResolvedValue({ AssetsNumber: 'N12', AssetsDescribe: 'Details' });
    host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(() => {act(() => root.unmount());host.remove();});
test('design mode names the saved cabinet and performs no read requests', async () => {
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId:'7',cabinetName:'A-1'}} designMode />));
    expect(host.textContent).toContain('A-1'); expect(host.querySelector('button').disabled).toBe(true);
    expect(host.textContent).not.toMatch(/\\u[0-9a-f]{4}/i);
    expect(readCabinetOverview).not.toHaveBeenCalled();
    expect(readCabinetSnapshot).not.toHaveBeenCalled();
});
test('opens the intake wizard from the cabinet dialog and keeps chart drilldown read-only', async () => {
    const action = () => Array.from(host.querySelectorAll('button'))
        .find(button => button.textContent === t('cabinetAssets.intakeAction'));
    await act(async () => root.render(<CabinetAssetsControl config={{ cabinetId: '7' }} />));
    await act(async () => Simulate.click(host.querySelector('.cabinet-assets-card')));
    await act(async () => Simulate.click(action()));
    expect(host.querySelector('.ca-intake-sources').textContent).toContain(t('cabinetAssets.intakeNew'));
    expect(host.querySelector('.ca-intake .ca-operation-identity').textContent).toContain('A-1');

    await act(async () => root.render(<CabinetAssetsControl config={{ cabinetId: '7' }} onCloseDetails={() => {}} />));
    expect(action()).toBeUndefined();
    expect(host.querySelector('.ca-intake-sources')).toBeNull();
});
test('shows capacity, opens assets, searches, and opens only an asset from the bound cabinet', async () => {
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId:'7'}} />));
    expect(host.textContent).toContain('50%'); expect(host.querySelector('.cabinet-assets-card').style.backgroundColor).toBe('rgb(23, 184, 244)');
    expect(readCabinetOverview).toHaveBeenCalledWith('7', false);
    expect(readCabinetSnapshot).not.toHaveBeenCalled();
    await act(async () => Simulate.click(host.querySelector('.cabinet-assets-card')));
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    const legend = host.querySelector('.ca-capacity-legend');
    expect(Array.from(legend.querySelectorAll('span i'), swatch => [swatch.parentElement.textContent, swatch.style.backgroundColor]))
        .toEqual([['0%–25%', 'rgb(68, 213, 96)'], ['25%–50%', 'rgb(23, 184, 244)'],
            ['50%–75%', 'rgb(243, 175, 44)'], ['75%–100%', 'rgb(244, 46, 46)']]);
    const asset = host.querySelector('[data-cabinet-asset="12"]');
    await act(async () => Simulate.click(asset));
    expect(loadCabinetAssetDetail).toHaveBeenCalledWith('12', ['12']);
    expect(host.textContent).toContain('Details');
    const search=host.querySelector(`[aria-label="${t('cabinetAssets.search')}"]`);
    act(() => Simulate.change(search,{target:{value:'not-present'}}));
    expect(host.querySelectorAll('tbody [data-cabinet-asset]')).toHaveLength(0);
});
test('failed refresh marks the old capacity gray, and late results from another cabinet cannot replace the current one', async () => {
    let finish;
    readCabinetOverview.mockImplementationOnce(() => new Promise(resolve => { finish=resolve; }));
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId:'7'}} />));
    readCabinetOverview.mockRejectedValueOnce(new Error('cabinetAssets.loadFailed'));
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId:'8',cabinetName:'B-1'}} />));
    await act(async () => finish(value()));
    expect(host.textContent).toContain('B-1');expect(host.textContent).not.toContain('50%');
    expect(host.querySelector('.cabinet-assets-card').style.backgroundColor).toBe('rgb(100, 116, 139)');
});

test('a failed refresh preserves the last list, grays the card and pauses asset drill-down', async () => {
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId:'7'}} />));
    await act(async () => Simulate.click(host.querySelector('.cabinet-assets-card')));
    readCabinetSnapshot.mockRejectedValueOnce(new Error('cabinetAssets.loadFailed'));
    const refresh=Array.from(host.querySelectorAll('button')).find(el=>el.textContent===t('cabinetAssets.refresh'));
    await act(async () => Simulate.click(refresh));
    expect(host.querySelector('.cabinet-assets-card').style.backgroundColor).toBe('rgb(100, 116, 139)');
    expect(host.querySelector('[data-cabinet-asset="12"]').disabled).toBe(true);
    expect(host.textContent).toContain(t('cabinetAssets.cachedHint'));
    expect(loadCabinetAssetDetail).not.toHaveBeenCalled();
    let finishRetry;
    readCabinetSnapshot.mockImplementationOnce(()=>new Promise(resolve=>{finishRetry=resolve;}));
    await act(async()=>Simulate.click(refresh));
    expect(host.querySelector('.cabinet-assets-card').style.backgroundColor).toBe('rgb(100, 116, 139)');
    await act(async()=>finishRetry(value()));
    expect(host.querySelector('.cabinet-assets-card').style.backgroundColor).toBe('rgb(23, 184, 244)');
});

test('asset details escape text and never render fields outside the explicit detail allowlist', async () => {
    loadCabinetAssetDetail.mockResolvedValueOnce({AssetsNumber:'N12',AssetsDescribe:'<script>doBad()</script>',password:'must-not-render'});
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId:'7'}} />));
    await act(async () => Simulate.click(host.querySelector('.cabinet-assets-card')));
    await act(async () => Simulate.click(host.querySelector('[data-cabinet-asset="12"]')));
    expect(host.textContent).toContain('<script>doBad()</script>');
    expect(host.querySelector('script')).toBeNull(); expect(host.textContent).not.toContain('must-not-render');
});

test('supports a compact dark card with capacity coloring retained on its indicator', async () => {
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId:'7',appearance:'dark',compact:true}} height={96} />));
    const card=host.querySelector('.cabinet-assets-card');
    expect(card.className).toContain('ca-card-compact');expect(card.className).toContain('ca-card-dark');
    expect(card.style.backgroundColor).toBe('rgb(19, 37, 58)');
    expect(host.querySelector('.ca-meter-fill').style.backgroundColor).toBe('rgb(23, 184, 244)');
    expect(host.textContent).toContain('50%');
});

test('CSV includes the current cabinet and only the filtered assets, with safe text cells', async () => {
    const current=value();current.summary.assets[0].name='=DANGEROUS()';
    readCabinetSnapshot.mockResolvedValueOnce(current);
    await act(async () => root.render(<CabinetAssetsControl config={{cabinetId:'7'}} />));
    await act(async () => Simulate.click(host.querySelector('.cabinet-assets-card')));
    act(() => Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.search')}"]`),{target:{value:'not-present'}}));
    let button=Array.from(host.querySelectorAll('button')).find(el=>el.textContent===t('cabinetAssets.export'));
    expect(button.disabled).toBe(true);
    act(() => Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.search')}"]`),{target:{value:'N12'}}));
    button=Array.from(host.querySelectorAll('button')).find(el=>el.textContent===t('cabinetAssets.export'));
    act(() => Simulate.click(button));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [filename,csv]=downloadCsv.mock.calls[0];
    expect(filename).toContain('A-1');expect(csv).toContain("'=DANGEROUS()");expect(csv.trim().split('\r\n')).toHaveLength(2);
});

test('the 70px micro layout keeps the cabinet name and remaining U while suppressing verbose labels', async () => {
    await act(async()=>root.render(<CabinetAssetsControl config={{cabinetId:'7',appearance:'transparent'}} width={70} height={96} />));
    const card = host.querySelector('.ca-card-micro');
    expect(card.style.backgroundColor).toBe('transparent');
    const meter = card.querySelector('.ca-meter-fill');
    expect(meter.style.backgroundColor).toBe('rgb(23, 184, 244)');
    expect(meter.style.width).toBe('50%');
    expect(host.querySelector('.ca-card-capacity').textContent).toBe('1U');
    expect(host.textContent).toContain('A-1');expect(host.textContent).not.toContain(' / 2 U');
    await act(async () => Simulate.click(card));
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
});

test('the rack renders one spanning information block for a multi-U asset and separate empty slots', async () => {
    const current=value();
    current.summary=summarizeCabinetSlots([1,2,3,4].map(n=>({CabinetId:'7',ULocation:n,AssetsId:n<4?'12':null,UStatus:n<4?'0':null,AssetsDescribe:'Server A',AssetsNumber:'N12'})),4,'7');
    readCabinetSnapshot.mockResolvedValueOnce(current);
    await act(async()=>root.render(<CabinetAssetsControl config={{cabinetId:'7'}} />));
    await act(async()=>Simulate.click(host.querySelector('.cabinet-assets-card')));
    expect(host.querySelectorAll('.ca-u-asset[data-asset-id="12"]')).toHaveLength(1);
    expect(host.querySelector('.ca-u-asset[data-asset-id="12"]').textContent).toContain('1–3 U');
    expect(host.querySelectorAll('.ca-u-label')).toHaveLength(4);
    await act(async()=>Simulate.click(host.querySelector('.ca-u-asset[data-asset-id="12"]')));
    expect(loadCabinetAssetDetail).toHaveBeenCalledWith('12',['12']);
});

test('maintenance status filtering and CSV use verified per-asset repair states and never call them normal on failure',async()=>{
    const current=value();current.summary.assets[0].statuses=['maintenance'];current.summary.slots[1].status='maintenance';
    readCabinetSnapshot.mockResolvedValue(current);loadPendingRepair.mockResolvedValue({id:'41',AssetsId:'12',RepairType:'DF',RepairStatus:'returning'});
    await act(async()=>root.render(<CabinetAssetsControl config={{cabinetId:'7'}}/>));
    await act(async()=>Simulate.click(host.querySelector('.cabinet-assets-card')));
    expect(host.querySelector('tbody').textContent).toContain(t('cabinetAssets.workflow_returning'));
    const filter=host.querySelector(`[aria-label="${t('cabinetAssets.statusFilter')}"]`);
    act(()=>Simulate.change(filter,{target:{value:'installed'}}));expect(host.querySelectorAll('[data-cabinet-asset]')).toHaveLength(0);
    act(()=>Simulate.change(filter,{target:{value:'returning'}}));expect(host.querySelectorAll('[data-cabinet-asset]')).toHaveLength(1);
    const exportButton=Array.from(host.querySelectorAll('button')).find(el=>el.textContent===t('cabinetAssets.export'));
    act(()=>Simulate.click(exportButton));expect(downloadCsv.mock.calls[0][1]).toContain(t('cabinetAssets.workflow_returning'));
    loadPendingRepair.mockRejectedValueOnce(new Error('cabinetAssets.authRequired'));
    const refreshed={...current,checkedAt:Date.now()+1};readCabinetSnapshot.mockResolvedValueOnce(refreshed);
    await act(async()=>Simulate.click(Array.from(host.querySelectorAll('button')).find(el=>el.textContent===t('cabinetAssets.refresh'))));
    act(()=>Simulate.change(filter,{target:{value:'all'}}));expect(host.querySelector('tbody').textContent).toContain(t('cabinetAssets.workflow_unverified'));
    expect(host.textContent).toContain(t('cabinetAssets.workflowPartial'));
});

test('asset detail renders edit buttons for department and person and hides them in read-only drilldown', async () => {
    loadCabinetAssetDetail.mockResolvedValue({ AssetsNumber: 'N12', AssetsDescribe: 'Details', DeptName: 'IT Dept', PersonName: 'Alice' });
    await act(async () => root.render(<CabinetAssetsControl config={{ cabinetId: '7' }} />));
    await act(async () => Simulate.click(host.querySelector('.cabinet-assets-card')));
    await act(async () => Simulate.click(host.querySelector('[data-cabinet-asset="12"]')));
    const deptEdit = host.querySelector('[data-owner-edit="DeptName"]');
    const personEdit = host.querySelector('[data-owner-edit="PersonName"]');
    expect(deptEdit).not.toBeNull();
    expect(personEdit).not.toBeNull();
    expect(deptEdit.textContent).toBe(t('cabinetAssets.ownerEditAction'));
    expect(personEdit.textContent).toBe(t('cabinetAssets.ownerEditAction'));
    await act(async () => Simulate.click(deptEdit));
    expect(host.textContent).toContain(t('cabinetAssets.ownerEditTitle'));

    const editAssetBtn = host.querySelector('[data-asset-edit="12"]');
    expect(editAssetBtn).not.toBeNull();
    expect(editAssetBtn.textContent).toBe(t('cabinetAssets.editAssetAction'));
    await act(async () => Simulate.click(editAssetBtn));
    expect(host.textContent).toContain(t('cabinetAssets.editAssetTitle'));

    await act(async () => root.render(<CabinetAssetsControl config={{ cabinetId: '7' }} onCloseDetails={() => {}} />));
    await act(async () => Simulate.click(host.querySelector('[data-cabinet-asset="12"]')));
    expect(host.querySelector('[data-owner-edit="DeptName"]')).toBeNull();
    expect(host.querySelector('[data-owner-edit="PersonName"]')).toBeNull();
    expect(host.querySelector('[data-asset-edit="12"]')).toBeNull();
    const readOnlyRouteBtn = host.querySelector('.ca-detail [data-asset-routes="12"]');
    expect(readOnlyRouteBtn).not.toBeNull();
    expect(readOnlyRouteBtn.textContent).toBe(t('cabinetAssets.routeQueryAction'));
    await act(async () => Simulate.click(readOnlyRouteBtn));
    expect(host.textContent).toContain(t('cabinetAssets.routeQueryTitle'));
});
