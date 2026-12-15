import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import CabinetRackingDialog from './CabinetRackingDialog';
import {loadRackCandidates,loadRackContext,submitCabinetRacking} from './cabinetRacking';
import {loadOperationChoices,loadOperationPeople} from './cabinetAssetOperations';
import {t} from '../i18n';
jest.mock('../Assets/httpsend',()=>({getData:jest.fn()}));
jest.mock('./cabinetRacking',()=>({...jest.requireActual('./cabinetRacking'),loadRackCandidates:jest.fn(),loadRackContext:jest.fn(),submitCabinetRacking:jest.fn()}));
jest.mock('./cabinetAssetOperations',()=>({...jest.requireActual('./cabinetAssetOperations'),loadOperationChoices:jest.fn(),loadOperationPeople:jest.fn()}));
jest.mock('antd',()=>({Modal:({open,children})=>open?<section role="dialog">{children}</section>:null}));
let host,root;const done=jest.fn();
const button=key=>Array.from(host.querySelectorAll('button')).find(el=>el.textContent===t('cabinetAssets.'+key));
const candidate={assetId:'21',putoutId:'61',height:2,name:'Server',number:'N21'};
beforeEach(()=>{
    global.IS_REACT_ACT_ENVIRONMENT=true;jest.clearAllMocks();
    loadRackCandidates.mockResolvedValue({rows:[candidate],snapshot:{summary:{valid:true,total:4,slots:[1,2,3,4].map(position=>({position,free:true,status:'free',assetId:''}))}},query:{search:'',pageNo:1},page:1,pages:1,total:1});
    loadOperationChoices.mockResolvedValue({departments:[{id:'4',DeptName:'Operations'}]});loadOperationPeople.mockResolvedValue([{id:'6',PersonName:'Owner'}]);
    loadRackContext.mockResolvedValue({...candidate,cabinetId:'7',start:1,end:2});submitCabinetRacking.mockResolvedValue(true);
    host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();});
test('requires candidate and person then reviews exact U span before the explicit racking submission',async()=>{
    await act(async()=>root.render(<CabinetRackingDialog cabinetId="7" enabled onClose={()=>{}} onSuccess={done}/>));
    act(()=>Simulate.click(host.querySelector('[data-rack-candidate="61"]')));
    await act(async()=>Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.operationDepartment')}"]`),{target:{value:'4'}}));
    act(()=>Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.operationPerson')}"]`),{target:{value:'6'}}));
    await act(async()=>Simulate.click(button('operationReview')));
    expect(host.textContent).toContain('1–2 U');expect(submitCabinetRacking).not.toHaveBeenCalled();
    await act(async()=>Simulate.click(button('operationConfirm')));expect(submitCabinetRacking).toHaveBeenCalledTimes(1);expect(done).toHaveBeenCalledTimes(1);
});
test('a conflicting position or stale cabinet prevents final submission',async()=>{
    await act(async()=>root.render(<CabinetRackingDialog cabinetId="7" enabled={false} onClose={()=>{}} onSuccess={done}/>));
    expect(button('operationReview').disabled).toBe(true);expect(submitCabinetRacking).not.toHaveBeenCalled();
});
test('handoff from stock checks the verified asset and outbound IDs together', async () => {
    const listing = await loadRackCandidates();
    const unrelated = { ...candidate, assetId: '99', putoutId: '62', name: 'Other server' };
    jest.clearAllMocks();
    loadRackCandidates.mockResolvedValue({ ...listing, rows: [unrelated, candidate], page: 2, pages: 2 });
    await act(async () => root.render(<CabinetRackingDialog cabinetId="7" preferredAssetId="21" preferredPutoutId="61"
        preferredSearch="N21" preferredPage={2} enabled onClose={() => {}} onSuccess={done} />));
    expect(loadRackCandidates).toHaveBeenCalledWith('7', 'N21', 2);
    expect(host.querySelector('[data-rack-candidate="61"]').getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('[data-rack-candidate="62"]')).toBeNull();
    expect(submitCabinetRacking).not.toHaveBeenCalled();

    loadRackCandidates.mockResolvedValue({ ...listing, rows: [{ ...candidate, putoutId: '63' }] });
    await act(async () => Simulate.click(button('refresh')));
    expect(button('operationReview').disabled).toBe(true);
    expect(host.textContent).toContain(t('cabinetAssets.rackTargetUnavailable'));
});
test('identifies a pending asset in the confirmation even when the site has no asset name or number', async () => {
    const unnamed = {...candidate, name: '', number: '', model: '5552'};
    const listing = await loadRackCandidates();
    jest.clearAllMocks();
    loadRackCandidates.mockResolvedValue({...listing, rows: [unnamed]});
    loadRackContext.mockResolvedValue({...unnamed, cabinetId: '7', start: 1, end: 2});

    await act(async () => root.render(<CabinetRackingDialog cabinetId="7" enabled onClose={() => {}} onSuccess={done}/>));
    act(() => Simulate.click(host.querySelector('[data-rack-candidate="61"]')));
    expect(host.querySelector('.ca-operation-identity').textContent).toContain('21');
    await act(async () => Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.operationDepartment')}"]`), {target: {value: '4'}}));
    act(() => Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.operationPerson')}"]`), {target: {value: '6'}}));
    await act(async () => Simulate.click(button('operationReview')));

    const review = host.querySelector('.ca-operation-review');
    expect(review.textContent).toContain('21');
    expect(review.textContent).toContain('5552');
    expect(review.textContent).toContain('1–2 U');
    expect(submitCabinetRacking).not.toHaveBeenCalled();
});
test('inherits preferred department and person from wizard handoff and offers direct shortcut when pending list is empty', async () => {
    const openIntake = jest.fn();
    await act(async () => root.render(
        <CabinetRackingDialog
            cabinetId="7"
            preferredAssetId="21"
            preferredPutoutId="61"
            preferredDepartment="4"
            preferredPerson="6"
            enabled
            onClose={() => {}}
            onSuccess={done}
        />
    ));
    expect(host.querySelector(`[aria-label="${t('cabinetAssets.operationDepartment')}"]`).value).toBe('4');
    expect(host.querySelector(`[aria-label="${t('cabinetAssets.operationPerson')}"]`).value).toBe('6');

    loadRackCandidates.mockResolvedValueOnce({
        rows: [],
        snapshot: { summary: { valid: true, total: 4, slots: [] } },
        query: { search: '', pageNo: 1 },
        page: 1,
        pages: 1,
        total: 0,
    });
    await act(async () => root.render(
        <CabinetRackingDialog
            key="empty-mode"
            cabinetId="7"
            onOpenIntake={openIntake}
            enabled
            onClose={() => {}}
            onSuccess={done}
        />
    ));
    await act(async () => Simulate.click(button('intakeOpenFromRack')));
    expect(openIntake).toHaveBeenCalledTimes(1);
});
