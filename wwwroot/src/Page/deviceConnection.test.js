import { updateConnections, connectionIssue, applyConnection, compactDeviceStates } from './deviceConnection';
import PreviewDeal from './PreviewDeal';
import { tagDataSourceResponse } from '../Assets/dataSource';
import { t } from '../i18n';

const now = new Date('2026-12-16T10:00:00').getTime();
const b = { key:'15', name:'Temp', cmdtype:'A1' };
const sample = { DevID:15, id:20, CommandType:'A1', LastCommandTime:'2026-12-16 09:59:40', LastReceiveData:{ Temp:'22(C)' } };
const batch = (status, rows=[sample], alarms=[]) => ({
    values:{ connection:{data:[{id:15,DeviceStatus:status},{id:16,DeviceStatus:1}]}, realtime:{data:rows}, alarm:{data:alarms} },
    failedKeys:[]
});
const snapshot = (status, rows, prev) => updateConnections(prev, batch(status,rows),'',now);
const make = (kind,name,bindings) => ({ attrs:{dataKey:bindings},children:[{className:kind,attrs:{name,text:'AC',image:'ok.png',dataWen:22,dataWet:55}}] });

test.each([['wetHtml','wetHtml'],['Image','statusImage'],['Image','myImage'],['Text','description'],['Text','complexTextValue'],['leakWater','leakWater']])('suppresses the last value for %s/%s', (kind,name) => {
    const m = make(kind,name,[b]);
    expect(applyConnection(m,snapshot(0))).toBe(true);
    const attrs = m.children[0].attrs;
    expect(attrs.connection.reason).toBe('offline');
    if (kind==='wetHtml') expect(attrs.dataWet).toBeNull();
    if (kind==='Image') expect(attrs.image).toBe('');
    if (kind==='Text') expect(attrs.text).toBe(t('connection.offline'));
});

test('device and event bubbles prioritize disconnection without matching their own alarm', () => {
    const s=snapshot('0');
    for (const binding of [{deveventskey:'15'},{eventsdevkey:'15',eventskey:'1512'}]) {
        const m=make('paoHtml','paoHtml',[{deveventskey:'16'},binding]);
        const source={id:'a',moduleJson:m};
        const render = connection => PreviewDeal.PreviewDeal([source],{data:[]},{data:[]},null,null,null,null,{data:[]},null,{connection})[0].moduleJson.children[0].attrs;
        expect(render(s).connection.reason).toBe('offline');
        expect(render(snapshot(1)).connection).toBeUndefined();
        expect(m.children[0].attrs.connection).toBeUndefined();
    }
});

test('recovery waits for a newer sample for the same command', () => {
    const offline=snapshot('0');
    const waiting=snapshot('1',[sample],offline);
    expect(connectionIssue(waiting,b,'Text')).toBe('waiting');
    const fresh=snapshot('1',[{...sample,LastCommandTime:'2026-12-16 10:00:00'}],waiting);
    expect(connectionIssue(fresh,b,'Text')).toBe('');
    expect(connectionIssue(snapshot(1,[]),b,'Text')).toBe('missing');
    expect(connectionIssue(snapshot(1),b,'Text',10)).toBe('stale');
});

test('an API failure cannot present cached data as live or mark every device offline', () => {
    for (const key of ['connection','realtime']) {
        const result=batch(1);
        result.values[key].failedSourceHosts=[''];
        expect(connectionIssue(updateConnections(null,result,'',now),b,'Text')).toBe('error');
    }
    const result=batch(1,[],[{AlarmType:5,AlarmStatus:1,TypeName:t('connection.communicationAlarm'),DevId:15}]);
    expect(connectionIssue(updateConnections(null,result,'',now),b,'Text')).toBe('offline');
});

test('matching IDs at another source do not alter local status', () => {
    const result=batch(1);
    const remote=tagDataSourceResponse({data:[{id:15,DeviceStatus:0}]},'192.168.1.5');
    result.values.connection.data.push(...remote.data);
    expect(connectionIssue(updateConnections(null,result,'',now),b,'Text')).toBe('');
    expect(connectionIssue(updateConnections(null,result,'192.168.1.5',now),b,'Text')).toBe('offline');
});

test('mixed rows and thermal layers only suppress affected points', () => {
    const s=snapshot(0,[sample,{...sample,DevID:'16'}]);
    const wet=make('wetHtml','wetHtml',[{...b,rowId:1},{...b,key:16,rowId:2}]);
    const a=wet.children[0].attrs;
    a.hoverOnly=true;
    a.rows=[{id:1,unit:'C',value:22},{id:2,unit:'%',value:55}];
    applyConnection(wet,s);
    expect(a.rows[0].unit).toBe('');
    expect(a.rows[1].value).toBe(55);
    const map=make('thermalMap','thermalFree',[{devkey:'15'},{devkey:'16'}]);
    map.attrs.thermalSamples=[{value:22},{value:23}];
    applyConnection(map,s);
    expect(map.attrs.thermalSamples[0].value).toBeUndefined();
    expect(map.attrs.thermalSamples[1].value).toBe(23);
});

test('bar keeps valid zero, suppresses a disconnected peer and waits for a fresh command', () => {
    const chart = make('Echart', 'bar', [
        { devkey:'15',name:'Temp',cmdtype:'A1' }, { devkey:'16',name:'Temp',cmdtype:'A1' }
    ]);
    chart.children[0].attrs.cat = 'bar';
    chart.attrs.moduleAttr = [{attrGroupName:t('auto.k0601'),attrGroupContent:[{attrCode:'dataParamsKey'}]}];
    const rows = [sample,{...sample, DevID:16, LastReceiveData:'{"Temp":0}'}];
    const render = (connection,data) => PreviewDeal.PreviewDeal([{id:'bar',moduleJson:chart}],{data:[]},{data},
        null,null,null,null,{data:[]},null,{connection})[0].moduleJson.children[0].attrs;
    const offline = snapshot(0,rows);
    const result = render(offline,rows);
    expect(result.data[0].data).toEqual([null,0]);
    expect(result.xdata[0]).toContain(t('connection.offline'));
    chart.attrs.connectionStyle = { label:'Link lost', color:'#1199bb' };
    const customized = render(offline, rows);
    expect(customized.xdata[0]).toContain('[Link lost]');
    expect(customized.xdata[1]).toBe('Temp');
    expect(customized.categoryNotices).toEqual([{value:customized.xdata[0],color:'#1199bb'}]);
    const waiting = snapshot(1,rows,offline);
    expect(render(waiting,rows).data[0].data).toEqual([null,0]);
    const fresh = [{...sample,LastCommandTime:now},rows[1]];
    expect(render(snapshot(1,fresh,waiting),fresh).data[0].data).toEqual([22,0]);
    expect(render(snapshot(1,fresh,waiting),fresh).categoryNotices).toEqual([]);
});

test('status snapshots keep only the required fields for monitored numeric and string IDs', () => {
    const rows = Array.from({length:2000}, (_,i) => ({id:i+1,DeviceStatus:i%2, DeviceLastData:'unrelated'}));
    rows.push({DevID:'2001',DeviceStatus:'0'});
    expect(compactDeviceStates(rows,new Set(['2','2001']))).toEqual([
        {id:'2',DeviceStatus:1},{id:'2001',DeviceStatus:'0'}
    ]);
    expect(rows[1].DeviceLastData).toBe('unrelated');
});
test('analysis display timeout is independent of the sample validity window', () => {
    const { analysisNotice } = require('./liveMetrics');
    const point = {key:'15',name:'Temp'};
    const module = {
        attrs:{ dataKey:[point], connectionStyle:{timeout:121,label:'Disconnected',color:'#1199bb'} },
        children:[{className:'blenderRoom',attrs:{}}]
    };
    const read = jest.fn(() => ({reason:'offline'}));
    const context = {connection:{}};
    expect(analysisNotice(module,read,context)).toMatchObject({reason:'offline',label:'Disconnected',color:'#1199bb'});
    expect(read).toHaveBeenCalledWith(point,121,true);
    expect(analysisNotice(module,()=>({reason:'stale'}),context).reason).toBe('stale');
    expect(analysisNotice(module,()=>({value:0}),context)).toBeNull();
});
