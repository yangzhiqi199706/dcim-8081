import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import PreviewDeal from '../PreviewDeal';
import IndustrialWidgetView from '../IndustrialWidgetRenderer';
import { normalizeAlarmDetails } from '../alarmDetails';
import { RelatedAlarms } from './RelatedAlarms';
import { o, useQuery } from './shared';
import AnalysisWidget from './AnalysisWidget';
import { normalizeCellArrayConfig } from '../industrialWidgets';
import { buildPowerGraph } from './powerGraph';
import { collectHistory } from './history';

jest.mock('../../Assets/httpsend', () => ({getDataFrom:jest.fn(),getData:jest.fn()}));
jest.mock('../PointBindPicker', () => ({ PointBindControl: () => null }));
jest.mock('../alarmListCatalog', () => ({ loadAlarmCatalog:jest.fn() }));

const empty = {data:[]};
const run = (shapes,rows=[],alarms=[],context={}) => PreviewDeal.PreviewDeal(shapes, empty, {data:rows}, empty, empty, empty, empty, {data:alarms}, [], context);
const make = (kind,attrs) => ({id:kind,moduleJson:{attrs,children:[{className:kind,attrs:{width:560,height:260}}]}});
const point = name => ({key:'12',cmdtype:'4',name});
const live = (data,time = Date.now()) => ({DevID:'12',CommandType:'4',LastReceiveTime:time,LastReceiveData:JSON.stringify(data)});
let root, target;
beforeEach(()=>{
    global.IS_REACT_ACT_ENVIRONMENT=true;
    target=document.createElement('div');
    document.body.appendChild(target);
    root=createRoot(target);
});
afterEach(()=>{
    act(()=>root.unmount());
    target.remove();
    delete global.IS_REACT_ACT_ENVIRONMENT;
});
const render = jsx => act(()=>root.render(jsx));
const find = name=>Array.from(target.querySelectorAll('button')).find(button=>button.textContent===o(name));
const click = button=>act(()=>button.click());

test('preview retains enhanced cell data without using example values in either display mode', () => {
    const cells = normalizeCellArrayConfig({comparison:{ enabled:true,mode:'floating',metric:'voltage' },
        items:['a','b','c',''].map(name=>({primaryValue:'99999',secondaryValue:'88888',primaryDataKey:name ? point(name) : null}))});
    const source = make('cellArray',{cellArray:cells});
    const [shape] = run([source],[live({a:'13(V)',b:'12000(mV)',c:'11.8(V)'})]);
    const view = value => <IndustrialWidgetView interactive className="cellArray" childAttrs={{width:560,height:260}} shapeProps={value} />;
    render(view(shape));
    expect(target.textContent).toContain('12 V');
    expect(target.textContent).toContain('3/4');
    click(find('rawCells'));
    expect(target.textContent).not.toMatch(/99999|88888/);
    expect(target.textContent).toContain(o('unknown'));
    click(find('compareCells'));
    render(view(run([source],[live({a:13,b:12,c:11},Date.now()-180000)])[0]));
    expect(target.textContent).toContain(o('insufficient'));
    expect(target.textContent).not.toContain('12 V');
    expect(source.moduleJson.attrs.comparisonSamples).toBeUndefined();
});

test('uses live DCIM alarms for battery markers even without a separate status point, independently of deviations', () => {
    const cells = normalizeCellArrayConfig({ comparison:{enabled:true,mode:'floating',metric:'voltage'},
        items:['v1','v2','v3'].map((name,i)=>({primaryDataKey:point(name),statusDataKey:i ? point('s'+i) : null})) });
    const source = make('cellArray',{cellArray:cells});
    const data = [live({v1:13.5,v2:12,v3:13.5,s1:1,s2:0})];
    const preview = (alarms,ctx={})=>{
        const [runtime] = run([source],data,alarms,ctx);
        render(<IndustrialWidgetView interactive className="cellArray" childAttrs={{width:560,height:260}} shapeProps={runtime} />);
    };
    const alarm = {DevId:'12',AlarmStatus:'1',AlarmName:'v1'};
    preview([]);
    expect(target.querySelectorAll('.ops-alarm')).toHaveLength(0);
    expect(target.querySelector('.ops-extreme').textContent).toContain('02#');
    preview([alarm]);
    expect(target.querySelector('.ops-alarm').textContent).toContain('01#');
    expect(target.querySelector('.ops-extreme').textContent).toContain('02#');
    preview([{...alarm,__sourceHost:'other'},{...alarm,AlarmStatus:0}]);
    expect(target.querySelectorAll('.ops-alarm')).toHaveLength(0);
    preview([alarm],{alarmUnavailable:true});
    click(find('rawCells'));
    expect(target.querySelectorAll('.iw-cell-card.is-alarm')).toHaveLength(0);
    expect(target.textContent).toContain(o('unknown')+' 3');
});

test('locates a ranked cell on its physical page and keeps the selected metric and order on return', () => {
    const cells=normalizeCellArrayConfig({ comparison:{enabled:true,mode:'floating',metric:'voltage'},
        pageSize:4, allowDrilldown:false, showToolbar:false, items:Array.from({length:8},(_,i)=>({
            secondaryDataKey:point('r'+i), secondaryUnit:'mOhm'
        })) });
    const shape = make('cellArray',{cellArray:cells});
    const [runtime] = run([shape],[live({r0:4,r1:4,r2:4,r3:4,r4:4,r5:5,r6:7,r7:4})]);
    render(<IndustrialWidgetView interactive className="cellArray" childAttrs={{width:560,height:260}} shapeProps={runtime} />);
    click(find('resistance'));
    click(find('compareRank'));
    const top=target.querySelector('.ops-tile');
    expect(top.textContent).toContain('07#');
    click(top);
    expect(target.querySelector('.iw-cell-page').textContent).toBe('2/2');
    expect(target.querySelector('.iw-cell-card[aria-current="true"]').textContent).toContain('07#');
    expect(document.querySelector('.ops-shade')).toBeNull();
    click(find('compareCells'));
    expect(target.querySelector('.ops-tile').textContent).toContain('07#');
    expect(find('resistance').getAttribute('aria-pressed')).toBe('true');
});

test('unmodified lists retain their display time and cannot mutate correlated raw alarms', () => {
    const row={id:7,TypeName:'AlarmType',AlarmName:'Actual',update_time:'2026-12-01 10:00:00'};
    const source=[make('alarmList',{}),make('alarmList',{alarmCorrelation:{enabled:true}})];
    const result = run(source,[],[row]).map(s=>s.moduleJson.children[0].attrs.data[0]);
    expect(result[0]).toMatchObject({AlarmName:'AlarmType',AlarmTime:row.update_time});
    expect(result[1].AlarmTime).toBeUndefined();
    expect(result[1].AlarmName).toBe('Actual');
    expect(row.colorName).toBeUndefined();
    expect(run(source,[],[row],{alarmUnavailable:true})[1].moduleJson.children[0].attrs.alarmUnavailable).toBe(true);
});

test('group expands, retains main priority, passes exact devices to history and releases orphan alarms', () => {
    const rule={ master:'1',mainName:'Mains',slaves:'2',otherNames:'Battery',window:10,advice:'Check circuit' };
    const raw=[{id:1,DevId:1,ServerCode:'A',AlarmName:'Mains',create_time:Date.now(),AlarmLevel:2},
        {id:2,DevId:2,ServerCode:'A',AlarmName:'Battery',create_time:Date.now()+1000,AlarmLevel:5}];
    const onReplay=jest.fn(), open=jest.fn();
    const view=rows=><RelatedAlarms rows={rows} display={normalizeAlarmDetails(rows)} config={{rules:[rule]}}
        host="" onReplay={onReplay} open={open} />;
    render(view(raw));
    expect(target.querySelector('.ops-alarm-line .ops-level-2')).toBeTruthy();
    expect(target.querySelector('.ops-unfold .ops-level-5')).toBeTruthy();
    click(target.querySelector('.ops-unfold'));
    expect(target.textContent).toContain(rule.advice);
    click(find('openTimeline'));
    expect(onReplay).toHaveBeenCalledWith({devices:'1,2',time:raw[0].create_time,sourceHost:''});
    click(target.querySelector('.ops-alarm-children .ops-alarm-line'));
    expect(open.mock.calls[0][1]).toBe(raw[1]);
    render(view(raw.slice(1)));
    expect(target.querySelector('.ops-unfold')).toBeNull();
    expect(target.textContent).toContain('Battery');
});

test('power feedback is read from raw samples and cannot be established by static RUN text', () => {
    const shape=make('topoNode',{topoNode:{statusText:'RUN'},powerNode:{enabled:true,role:'breaker',code:'QF',
        feedback:{kind:'byCode',on:'1',off:'0',binding:point('switch')}}});
    expect(buildPowerGraph(run([shape])).nodes[0].proofs.feedback.on).toBeUndefined();
    expect(buildPowerGraph(run([shape],[live({switch:0})])).nodes[0].proofs.feedback.on).toBe(false);
    expect(buildPowerGraph(run([shape],[live({switch:1})])).nodes[0].proofs.feedback.on).toBe(true);
});

test('historical data checks its source, command, device and timestamp', () => {
    const date=Date.now(),row={DevID:12,CommandType:4,create_time:date,Data:{x:1}};
    const values=collectHistory([{...row,__sourceHost:'other',Data:{x:2}},row],[point('x')],{start:date-1,end:date+1});
    expect(values[0][0].raw).toBe('1');
});

test('new controls never substitute design samples in live mode without authorization or bindings', () => {
    const module={attrs:{energyRanking:{ids:['1']},faultTimeline:{}}};
    const view=(kind,designMode)=><AnalysisWidget kind={kind} module={module} attrs={{width:600,height:400}} designMode={designMode}/>;
    render(view('energyRanking',true));
    expect(target.textContent).toContain('AC-03');
    render(view('energyRanking',false));
    expect(target.textContent).not.toContain('AC-03');
    expect(target.textContent).toContain(o('noSession'));
    render(view('faultTimeline',false));
    expect(target.textContent).toContain(o('timelineEmpty'));
    expect(target.querySelectorAll('.ops-event')).toHaveLength(0);
});

test('discard a slow response when the query is replaced or cleared', async () => {
    const calls = {};
    const Widget=({id})=>{
        const state=useQuery(id,()=>new Promise(resolve=>{ calls[id]=resolve; }));
        return <span>{state.data || '-'}</span>;
    };
    await act(async()=>{root.render(<Widget id="left"/>);});
    await act(async()=>{root.render(<Widget id="right"/>);});
    await act(async()=>{calls.right('latest');});
    await act(async()=>{calls.left('stale');});
    expect(target.textContent).toBe('latest');
    render(<Widget id=""/>);
    expect(target.textContent).toBe('-');
});
