import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ElementAttr from './ElementAttr';
import components from './Data/BasicComponents.json';
import { getPaletteIcon } from './paletteIcons';
import { loadCabinetCatalog } from './cabinetAssetsApi';
import { localizeDeep, t } from '../i18n';
jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(async () => ({code:100,data:[]})), getDataFrom: jest.fn(async () => ({code:100,data:[]})) }));
jest.mock('./cabinetAssetsApi', () => ({ loadCabinetCatalog: jest.fn(async () => [{id:'7',name:'A-1',column:'A',serverId:'1',areaId:'2'}]) }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('antd', () => ({ Button: ({children}) => <button>{children}</button>, Select: () => null }));
test('actual palette and inspector save a cabinet binding without changing another component or losing focus', async () => {
    global.IS_REACT_ACT_ENVIRONMENT=true;
    const definition=components.find(item=>item.moduleJson.children[0].className==='cabinetAssets');
    expect(definition).toBeDefined();expect(getPaletteIcon(definition)).toBe('Images/icon/palette/cabinet-assets.svg');
    let shape={...localizeDeep(JSON.parse(JSON.stringify(definition))),id:'cabinet',x:50,y:50};
    const original=JSON.stringify(definition);
    const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
    const render=()=>root.render(<ElementAttr dragShape={shape} onChange={next=>{shape=JSON.parse(JSON.stringify(next));render();}} />);
    try {
        await act(async()=>render());
        const select=host.querySelector(`[aria-label="${t('cabinetAssets.cabinet')}"]`);
        expect(loadCabinetCatalog).toHaveBeenCalled();
        act(()=>Simulate.change(select,{target:{value:'7'}}));
        expect(shape.moduleJson.attrs.cabinetAssets.cabinetId).toBe('7');
        expect(JSON.stringify(definition)).toBe(original);
        act(()=>Simulate.click(host.querySelector(`[aria-label="${t('cabinetAssets.preset_25')}"]`)));
        expect(shape).toMatchObject({width:70,height:96,scaleX:1,scaleY:1});
        expect(shape.moduleJson.children[0].attrs).toMatchObject({width:70,height:96});
        expect(shape.moduleJson.attrs.cabinetAssets).toMatchObject({cabinetId:'7',appearance:'dark',compact:true});
        await act(async()=>root.render(null));await act(async()=>render());
        expect(host.querySelector(`[aria-label="${t('cabinetAssets.cabinet')}"]`).value).toBe('7');
    } finally {act(()=>root.unmount());host.remove();}
});
