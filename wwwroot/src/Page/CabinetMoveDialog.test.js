import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import CabinetMoveDialog from './CabinetMoveDialog';
import {loadMoveChoices,loadMoveTarget,loadMoveContext,submitCabinetMove} from './cabinetMove';
import {t} from '../i18n';
jest.mock('../Assets/httpsend',()=>({getData:jest.fn()}));
jest.mock('./cabinetMove',()=>({loadMoveChoices:jest.fn(),loadMoveTarget:jest.fn(),loadMoveContext:jest.fn(),submitCabinetMove:jest.fn()}));
jest.mock('antd',()=>({Modal:({children})=><section>{children}</section>}));
let host,root;const success=jest.fn();const button=key=>Array.from(host.querySelectorAll('button')).find(el=>el.textContent===t('cabinetAssets.'+key));
beforeEach(()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;jest.clearAllMocks();
 loadMoveChoices.mockResolvedValue({source:{cabinetId:'7',assetId:'12',name:'Server',positions:[1,2]},cabinets:[{id:'7',name:'A-1',column:'A'},{id:'8',name:'A-2',column:'A'}]});
 loadMoveTarget.mockResolvedValue({spans:[{start:3,end:4}]});loadMoveContext.mockResolvedValue({cabinetId:'7',assetId:'12',cabinetName:'A-1',targetId:'8',targetName:'A-2',positions:[1,2],start:3,end:4,height:2});submitCabinetMove.mockResolvedValue(true);
 host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();});
test('shows original and destination spans before one explicit submission',async()=>{
 await act(async()=>root.render(<CabinetMoveDialog cabinetId="7" asset={{id:'12',name:'Server'}} enabled onSuccess={success} onClose={()=>{}}/>));
 await act(async()=>Simulate.change(host.querySelector(`[aria-label="${t('cabinetAssets.moveTarget')}"]`),{target:{value:'8'}}));
 await act(async()=>Simulate.click(button('operationReview')));expect(host.textContent).toContain('A-2');expect(host.textContent).toContain('3–4 U');expect(submitCabinetMove).not.toHaveBeenCalled();
 await act(async()=>Simulate.click(button('operationConfirm')));expect(submitCabinetMove).toHaveBeenCalledTimes(1);expect(success).toHaveBeenCalledTimes(1);
});
test('target failures and stale parent state keep submission disabled',async()=>{
 loadMoveTarget.mockRejectedValueOnce(new Error('cabinetAssets.moveConflict'));
 await act(async()=>root.render(<CabinetMoveDialog cabinetId="7" asset={{id:'12'}} enabled={false} onSuccess={success} onClose={()=>{}}/>));
 expect(button('operationReview').disabled).toBe(true);expect(submitCabinetMove).not.toHaveBeenCalled();
});
