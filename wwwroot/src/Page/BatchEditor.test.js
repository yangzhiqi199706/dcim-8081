jest.mock('../Assets/httpsend', () => ({
    getData: async () => ({data:[]}), getDataLocal: async () => ({data:[]}),
    getDataFrom: async () => ({data:[]}), getDataVideo: async () => ({data:[]}),
    mainURL: ()=>'/', viewURL: ()=>'/',
}));
jest.mock('./cabinetAssetsApi', () => ({ loadCabinetCatalog: async()=>[], cabinetSession:()=>null }));
jest.mock('./alarmListCatalog',()=>({loadAlarmCatalog:async()=>({devices:[],areas:[]})}));

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { localizeDeep, t } from '../i18n';
import Basic from './Data/BasicComponents.json';
import Templates from './Data/ScreenTemplate.json';
import { COMPONENT_PALETTE_NAV_IDS, getCategoryPaletteItems } from './paletteCategories';
import { createRope } from './leakRope';
import { batchKind } from './batchFunctions';
import ElementAttr, { applyCommonAttributeToSelection } from './ElementAttr';

const presets = COMPONENT_PALETTE_NAV_IDS.reduce((a,id)=>a.concat(getCategoryPaletteItems(id,Basic,Templates)),[])
    .map(item=>localizeDeep(item.moduleJson));
const data = s => s.moduleJson.attrs;
const pair = module => ['a','b'].map((id,i)=>({
    id, x: i*200, y: 100, width:module.width, height:module.height, draggable:true,
    moduleJson:JSON.parse(JSON.stringify(module))
}));
const sample = kind => pair(presets.find(m=>batchKind({moduleJson:m})===kind));
let div, root, selection, commits;
const draw = (props={}) => root.render(<ElementAttr MultiSelect selectedShapes={selection}
    onBatchPatch={(apply,ids)=>{
        selection = selection.map(s=>ids.includes(s.id) ? apply(s) : s);
        commits++;
        draw();
        return true;
    }}
    onBatchCommonAttributeChange={(attr,value,ids)=>{
        selection=applyCommonAttributeToSelection(selection,ids,attr,value);
        commits++;
        draw();
    }} {...props} />);
const mount = async (shapes,props) => {
    selection = shapes;
    await act(async()=>draw(props));
};
const button = selector => div.querySelector(selector);
const click = async selector => { await act(async()=>Simulate.click(button(selector))); };
const open = ()=>click('.vi-bulk-open');
const set = async (selector, value) => {
    const el = button(selector);
    expect(el).toBeTruthy();
    el.value = value;
    await act(async()=>Simulate.change(el));
};
const savedShadow = global.ShadowRoot;
const savedMatch = window.matchMedia;
beforeEach(()=>{
    global.IS_REACT_ACT_ENVIRONMENT = true;
    if (!global.ShadowRoot) global.ShadowRoot = class {};
    window.matchMedia=()=>({matches:false,addListener:()=>{},removeListener:()=>{}});
    div = document.createElement('div');
    document.body.appendChild(div);
    root=createRoot(div);
    commits=0;
});
afterEach(()=>{
    act(()=>root.unmount());
    div.remove();
    global.ShadowRoot=savedShadow;
    window.matchMedia=savedMatch;
    delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('every visible preset and both rope tools open a draft without any edit or side effects',async()=>{
    expect(presets.length).toBe(75);
    const all = presets.concat([false,true].map(flag=>createRope([{x:2,y:4},{x:130,y:45}],'rope',flag).moduleJson));
    for (const [index,module] of all.entries()) {
        const list=pair(module);
        const initial=JSON.stringify(list);
        await mount(list,{pageToken:index});
        expect(button('.vi-bulk-open')).toBeTruthy();
        expect(button('.vi-bulk-size')).toBeTruthy();
        await open();
        expect(button('.vi-bulk-draft #defClickKey')).toBeTruthy();
        expect(button('.vi-bulk-apply').disabled).toBe(true);
        expect(JSON.stringify(list)).toBe(initial);
    }
    expect(commits).toBe(0);
},40000);

test.each(['faultTimeline', 'energyRanking'])('the %s editor applies the title to the selected pair',async kind=>{
    const list=sample(kind);
    list.forEach(s=>{
        data(s)[kind]={ title:'initial ' + s.id, ...(kind==='faultTimeline' ? {devices:s.id} : {ids:[s.id==='a'?'23':'41']}) };
    });
    await mount(list);
    await open();
    await set('.vi-bulk-draft .ops-fields .ops-field input','Shared title');
    await click('.vi-bulk-apply');
    expect(commits).toBe(1);
    selection.forEach((s,i)=>expect(data(s)[kind]).toEqual({...data(list[i])[kind],title:'Shared title'}));
});

test.each(['topoNode','flowLine'])('enabling power analysis on %s never copies a node ID or confirms a link',async kind=>{
    const isNode=kind==='topoNode', key=isNode?'powerNode':'powerLink';
    const list=sample(kind);
    list.forEach(s=>{data(s)[key]=isNode ? {code:s.id} : {from:s.id,confirmed:true};});
    await mount(list,{diagramShapes:list});
    await open();
    const toggle=button('.vi-bulk-draft .ops-fields input[type="checkbox"]');
    expect(toggle).toBeTruthy();
    await act(async()=>{ toggle.checked=true; Simulate.change(toggle); });
    expect(button('.vi-bulk-draft').textContent).toContain(t(isNode?'bulk.nodeCodeHint':'bulk.linkReviewHint'));
    await click('.vi-bulk-apply');
    expect(commits).toBe(0);
    await click('.vi-bulk-apply');
    expect(commits).toBe(1);
    selection.forEach(s=>expect(data(s)[key]).toMatchObject(isNode
        ? {code:s.id,enabled:true} : {from:s.id,enabled:true,confirmed:false}));
});

test('unit and decimals share one commit while preserving each binding, title and geometry',async()=>{
    const list=sample('dataText');
    list.forEach((s,i)=>{
        data(s).dataKey=[{key:s.id,name:'P'+i,type:'X',src:'1'}];
        data(s).dataFormat={suffix:i?'A':'V',prefix:'T'+i,decimals:i};
    });
    await mount(list);
    await open();
    expect(button('.vi-bulk-explain').textContent).toContain(t('bulk.mixed'));
    await set('.vi-bulk-draft [placeholder="V / A / kW / %"]','kW');
    await set('.vi-bulk-draft input[max="6"][min="0"]','3');
    expect(commits).toBe(0);
    await click('.vi-bulk-apply');
    expect(commits).toBe(1);
    selection.forEach((s,i)=>{
        expect(data(s).dataFormat).toMatchObject({suffix:'kW',decimals:3,prefix:'T'+i});
        expect(data(s).dataKey).toEqual(data(list[i]).dataKey);
        expect(s.x).toBe(list[i].x);
    });
});

test('selecting the same type starts from the clicked reference, not the lowest layer', async()=>{
    const list=sample('dataText');
    data(list[0]).dataFormat={suffix:'A'};
    data(list[1]).dataFormat={suffix:'V'};
    await mount(list,{batchReferenceId:list[1].id});
    await open();
    expect(button('.vi-bulk-explain select').value).toBe('1');
    expect(button('.vi-bulk-draft [placeholder="V / A / kW / %"]').value).toBe('V');
    expect(commits).toBe(0);
});

test('mixed-size edit skips locked members, simulation is read-only, changing selection drops the draft',async()=>{
    const list=[sample('dataText')[0],sample('Rect:buttonRect')[1]];
    list.push({...list[0],id:'z',draggable:false});
    await mount(list);
    expect(button('.vi-bulk-open')).toBeNull();
    const width=button('.vi-bulk-size input');
    width.value='230';
    await act(async()=>Simulate.blur(width));
    expect(commits).toBe(1);
    expect(selection.map(s=>s.width)).toEqual([230,230,list[2].width]);
    await mount(sample('dataText'));
    await open();
    await set('.vi-bulk-draft [placeholder="V / A / kW / %"]','kW');
    await mount(sample('dataText').map(s=>({...s,id:'x'+s.id})));
    expect(button('.vi-bulk-draft')).toBeNull();
    await mount(selection,{isSimulationMode:true});
    expect(button('.vi-bulk-size')).toBeNull();
    expect(commits).toBe(1);
});

test('type filter scopes quick format, common styles and advanced edits inside mixed groups',async()=>{
    const list=sample('dataText');
    list.forEach((s,i)=>{
        s.groupId='equipment'+i;
        data(s).dataKey=[{key:s.id,name:'P'+i,type:'X',src:'1'}];
        data(s).dataFormat={suffix:i?'A':'V',prefix:'T'+i,decimals:i,extra:i,thresholds:[{value:'18'}]};
    });
    const other={...sample('Rect:buttonRect')[0],id:'button',groupId:list[0].groupId};
    const locked={...list[0],id:'locked',draggable:false};
    await mount([...list,other,locked]);
    expect(button('.vi-bulk-format')).toBeNull();
    await click('.vi-bulk-types button:nth-child(2)');
    const input=button('.vi-bulk-unit input');
    expect(input.placeholder).toBe(t('bulk.mixed'));
    await act(async()=>Simulate.blur(input));
    expect(commits).toBe(0);
    input.value='kW';
    await act(async()=>Simulate.blur(input));
    await set('.vi-bulk-format select','0');
    expect(commits).toBe(2);
    selection.slice(0,2).forEach((s,i)=>{
        expect(data(s).dataFormat).toEqual({...data(list[i]).dataFormat,suffix:'kW',decimals:0});
        expect(data(s).dataKey).toEqual(data(list[i]).dataKey);
        expect(s.groupId).toBe(list[i].groupId);
    });
    await set('.vi-bulk-format select','auto');
    await click('.vi-bulk-unit button');
    await set('.vi-bulk-panel input[type=color]','#112233');
    await open();
    await set('.vi-bulk-draft [placeholder="V / A / kW / %"]','mA');
    await click('.vi-bulk-apply');
    expect(commits).toBe(6);
    expect(selection[2]).toBe(other);
    expect(selection[3]).toBe(locked);
    selection.slice(0,2).forEach(s=>{
        expect(data(s).dataFormat).toMatchObject({decimals:null,suffix:'mA'});
        expect(s.moduleJson.children[0].attrs.fill).toBe('#112233');
    });
    await click('.vi-bulk-types button:first-child');
    expect(button('.vi-bulk-format')).toBeNull();
    expect(button('.vi-bulk-open')).toBeNull();
});

test('single type within mixed selection only changes the chosen member and resets on selection change',async()=>{
    const list=[sample('dataText')[0],sample('Rect:buttonRect')[1]];
    await mount(list);
    await click('.vi-bulk-types button:nth-child(3)');
    const width=button('.vi-bulk-size input');
    width.value='238';
    await act(async()=>Simulate.blur(width));
    expect(selection[0]).toBe(list[0]);
    expect(selection[1].width).toBe(238);
    await mount([...selection,{...list[0],id:'new'}]);
    expect(button('.vi-bulk-types button:first-child').getAttribute('aria-pressed')).toBe('true');
    expect(button('.vi-bulk-open')).toBeNull();
});

test('sorting, chart appearance and animation are staged without changing series',async()=>{
    const list=sample('chart:bar');
    list.forEach(s=>{data(s).dataKey=[{name:s.id,devkey:s.id}];});
    await mount(list);
    await open();
    const field=code=>'.vi-bulk-draft [data-attrcode="'+code+'"]';
    for(const k of ['chartStyle','chartAnimation','chartBarStyle','titleSwitch']) {
        const sel=button(field(k));
        expect(sel).toBeTruthy();
        await set(field(k),Array.from(sel.options).find(o=>o.value!==sel.value).value);
    }
    await click('.vi-bulk-apply');
    expect(commits).toBe(1);
    selection.forEach((s,i)=>{
        expect(data(s).dataKey).toEqual(data(list[i]).dataKey);
        for(const k of ['chartStyle','chartAnimation','chartBarStyle','titleSwitch'])
            expect(s.moduleJson.children[0].attrs[k]).not.toEqual(list[i].moduleJson.children[0].attrs[k]);
    });
});

test('explicit reference actions require confirmation, discard makes no changes, cloned selections are valid',async()=>{
    const list=sample('Rect:buttonRect');
    list[0].clickEvnt=[{link:'alpha'}];
    list[1].clickEvnt=[{backPage:true}];
    await mount(list);
    await open();
    await set('.vi-bulk-explain select','1');
    const toggle=async()=>{
        const el=button('.vi-bulk-check input');
        el.checked=true;
        await act(async()=>Simulate.change(el));
    };
    await toggle();
    await click('.vi-bulk-apply');
    expect(commits).toBe(0);
    expect(button('[role="alert"]').textContent).toContain('#a');
    await click('.vi-bulk-actions button:last-child');
    await click('.vi-bulk-actions button:last-child');
    expect(selection).toBe(list);
    await open();
    await set('.vi-bulk-explain select','1');
    await toggle();
    await mount(JSON.parse(JSON.stringify(list)));
    await click('.vi-bulk-apply');
    await click('.vi-bulk-apply');
    expect(commits).toBe(1);
    expect(selection[0].clickEvnt).toEqual(list[1].clickEvnt);
    expect(list[0].clickEvnt).toEqual([{link:'alpha'}]);
});

test('image switch rule is applied to the same slot only, without a stale form state',async()=>{
    const list=pair(presets.find(m=>m.children[0].attrs.name==='statusImage'));
    const before=JSON.parse(JSON.stringify(list));
    await mount(list);
    await open();
    await set('.vi-bulk-draft [name=conditionNum]','11');
    await click('.vi-bulk-apply');
    expect(commits).toBe(1);
    selection.forEach((s,i)=>{
        expect(data(s).where[0]).toEqual({...data(before[i]).where[0],conditionNum:'11'});
        expect(data(s).where.slice(1)).toEqual(data(before[i]).where.slice(1));
    });
});
test('mixed text styles modify the label of a button, never its background',async()=>{
    const list=[sample('dataText')[0],sample('Rect:buttonRect')[1]];
    const original=list[1].moduleJson.children[0].attrs.fill;
    await mount(list);
    const color=button('.vi-bulk-panel input[type=color]');
    expect(color).toBeTruthy();
    color.value='#111222';
    await act(async()=>Simulate.change(color));
    expect(selection[0].moduleJson.children[0].attrs.fill).toBe('#111222');
    expect(selection[1].moduleJson.children[1].attrs.fill).toBe('#111222');
    expect(selection[1].moduleJson.children[0].attrs.fill).toBe(original);
});
test('identical rule contents with independent row ids offer no replacement',async()=>{
    const list=sample('kpiCard');
    list.forEach(s=>{data(s).kpiCard.thresholds=[{id:s.id,value:'80',operator:'gte',color:'#aaaaaa'}];});
    await mount(list);
    await open();
    expect(button('.vi-bulk-explain > .vi-bulk-check')).toBeNull();
});

test('replacing unlike rule lists is deliberate and retains the devices',async()=>{
    const list=sample('dataText');
    data(list[0]).dataFormat={thresholds:[{id:'T',value:'29',operator:'gte',color:'#aaaaaa'}]};
    data(list[1]).dataFormat={thresholds:[]};
    list.forEach(s=>{data(s).dataKey=[{key:'1',name:'Load',type:'A',src:'1'}];});
    await mount(list);
    await open();
    const el=button('.vi-bulk-explain > .vi-bulk-check input');
    el.checked=true;
    await act(async()=>Simulate.change(el));
    await click('.vi-bulk-apply');
    expect(commits).toBe(0);
    await click('.vi-bulk-apply');
    expect(commits).toBe(1);
    expect(data(selection[1]).dataFormat.thresholds[0].value).toBe('29');
    expect(data(selection[1]).dataKey).toEqual(data(list[1]).dataKey);
});
