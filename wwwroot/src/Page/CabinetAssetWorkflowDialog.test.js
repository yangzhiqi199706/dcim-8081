import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import CabinetAssetWorkflowDialog from './CabinetAssetWorkflowDialog';
import {loadAssetHistory,loadRepairTransitionContext,submitRepairTransition} from './cabinetAssetWorkflow';
import {t} from '../i18n';
jest.mock('../Assets/httpsend',()=>({getData:jest.fn()}));
jest.mock('./cabinetAssetWorkflow',()=>({...jest.requireActual('./cabinetAssetWorkflow'),loadAssetHistory:jest.fn(),loadRepairTransitionContext:jest.fn(),submitRepairTransition:jest.fn()}));
jest.mock('antd',()=>({Modal:({open,title,children,onCancel})=>open?<section role="dialog"><h2>{title}</h2><button onClick={onCancel}>Close</button>{children}</section>:null}));
let host,root;const changed=jest.fn();
const button=key=>Array.from(host.querySelectorAll('button')).find(el=>el.textContent===t('cabinetAssets.'+key));
const repair={id:'41',AssetsId:'12',RepairType:'DF',RepairStatus:'false',RepairTime:'2026-11-18 08:00:00',RepairNumber:'WX41',FaultDescribe:'Fan',RepairEmp:'Tech'};
const render=(enabled=true)=>root.render(<CabinetAssetWorkflowDialog cabinetId="7" asset={{id:'12',name:'Server'}} allowedIds={['12']} enabled={enabled} initialKind="repairs" onClose={()=>{}} onChanged={changed}/>);
beforeEach(()=>{
    global.IS_REACT_ACT_ENVIRONMENT=true;jest.clearAllMocks();
    loadAssetHistory.mockResolvedValue({rows:[repair],page:1,pages:2,total:21});
    loadRepairTransitionContext.mockResolvedValue({cabinetId:'7',assetId:'12',repairId:'41',status:'DF',repairType:'DF',stage:'false',repairTime:'2026-11-18 08:00:00',positions:[1,2],name:'Server',fault:'Fan',result:''});
    submitRepairTransition.mockResolvedValue(true);
    host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();});
test('repair history paginates independently and shows server records as escaped text',async()=>{
    loadAssetHistory.mockResolvedValueOnce({rows:[{...repair,FaultDescribe:'<script>bad()</script>'}],page:1,pages:2,total:21});
    await act(async()=>render());expect(host.textContent).toContain('<script>bad()</script>');expect(host.querySelector('script')).toBeNull();
    await act(async()=>Simulate.click(button('historyNext')));
    expect(loadAssetHistory).toHaveBeenLastCalledWith('12',['12'],'repairs',2);
});
test('DF completion requires a result, review, and explicit confirmation; it never automatically returns the asset',async()=>{
    await act(async()=>render());await act(async()=>Simulate.click(button('finishRepair')));
    act(()=>Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.finishTime')}"]`),{target:{value:'2026-11-18T09:00'}}));
    act(()=>Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.repairResult')}"]`),{target:{value:'Fan replaced'}}));
    act(()=>Simulate.click(button('operationReview')));
    expect(host.textContent).toContain(t('cabinetAssets.finishDFImpact'));expect(submitRepairTransition).not.toHaveBeenCalled();
    await act(async()=>Simulate.click(button('operationConfirm')));
    expect(submitRepairTransition).toHaveBeenCalledTimes(1);expect(submitRepairTransition.mock.calls[0][1]).toBe('finish');expect(changed).toHaveBeenCalledTimes(1);
});
test('only DF returning exposes return confirmation and disables writes for stale data',async()=>{
    loadAssetHistory.mockResolvedValue({rows:[{...repair,RepairStatus:'returning'}],page:1,pages:1,total:1});
    await act(async()=>render(false));expect(button('confirmReturn').disabled).toBe(true);expect(button('finishRepair')).toBeUndefined();
});
test('history failures show retry instead of an empty successful record list',async()=>{
    loadAssetHistory.mockRejectedValueOnce(new Error('cabinetAssets.authRequired'));
    await act(async()=>render());expect(host.textContent).toContain(t('cabinetAssets.authRequired'));expect(button('refresh')).toBeDefined();
});
