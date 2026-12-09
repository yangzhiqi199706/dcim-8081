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
