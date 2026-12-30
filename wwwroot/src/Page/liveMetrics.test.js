import PreviewDeal from './PreviewDeal';
import { updateConnections } from './deviceConnection';
import { createMetricReader } from './liveMetrics';
import { previewAlarmScope } from './previewAlarmScope';
import { t } from '../i18n';

const point = { key:'1', name:'Power', cmdtype:'A' };
const peers = [point,{ ...point, key:'2' }];
const now = Date.now();
const command = (id, value, time=now) => ({
    DevID:id, id:'5', CommandType:'A', LastCommandTime:time, LastReceiveData:{Power:value}
});
const chart = (cat, dataKey = peers, extra = {}) => ({
    id:'unit', moduleJson:{ attrs:{dataKey, ...extra}, children:[
        { className:cat === 'kpiCard' ? cat : 'Echart', attrs:{ cat,data:99 } }
    ] }
});
const run = (shape, rows, status = 1, context = {}, params = []) => {
    const connection = updateConnections(null, { values:{
        connection:{data:[{id:'1',DeviceStatus:1},{id:'2',DeviceStatus:status}]},
        realtime:{data:rows}
    }, failedKeys:[] }, '', now);
    return PreviewDeal.PreviewDeal([shape], {data:[]}, {data:rows}, null, {data:params},
        null,null,{data:[]},null,{connection,...context})[0].moduleJson;
};
const render = (...args) => run(...args).children[0].attrs;
test.each(['pie','huan'])('%s never silently changes the denominator',cat => {
    const shape = chart(cat);
    const data = [command('1',0),command('2','32(kW)')];
    expect(render(shape,data,0)).toMatchObject({ data:[],connection:{reason:'offline'} });
    expect(render(shape,data).data.map(d => d.value)).toEqual([0,32]);
    expect(render(shape,[command('1',0),command('2',null)]).connection.reason).toBe('missing');
    expect(shape.moduleJson.children[0].attrs.data).toBe(99);
});
test('zero total has no proportions and a bound water ball replaces its sample', () => {
    const data = [command('1',0),command('2',0)];
    expect(render(chart('pie'),data).connection.reason).toBe('zeroTotal');
    const water = chart('waterBall');
    water.moduleJson.children[0].attrs.value = 88;
    expect(render(water,data,0).value).toBe(0);
    expect(render(water,[command('1',22)]).value).toBe(22);
    expect(render(water,[]).connection.reason).toBe('missing');
});
test('gauge differentiates zero, stale, unavailable command and a missing parameter', () => {
    const gauge = chart('gauge',[point]);
    expect(render(gauge,[command('1',0)]).data).toBe(0);
    expect(render(gauge,[command('1',12,now-121000)]).connection.reason).toBe('stale');
    expect(render(gauge,[{...command('1',12),CommandType:'B'}]).connection.reason).toBe('missing');
    const param = chart('gauge',[{parkey:'8'}]);
    expect(render(param,[]).connection.reason).toBe('missing');
    expect(render(param,[],1,{},[{id:8,Result:0}]).data).toBe(0);
    expect(render(param,[],1,{paramFailed:true}).connection.reason).toBe('error');
});
test('KPI aggregation never silently drops a disconnected input, secondary is independent', () => {
    const shape = chart('kpiCard',peers,{kpiCard:{aggregateMode:'sum',unit:'kW',secondaryDataKey:point}});
    const data = [command('1',10),command('2',20)];
    const card = status => run(shape,data,status).attrs.kpiCard;
    expect(card(0).displayValue).toBe(t('connection.offline'));
    expect(card(0).secondaryDisplayValue).toContain('10');
    expect(card(1).displayValue).toContain('30');
});
test('KPI avg/max/min/countEq skip missing or unplugged probes and max/min display the winning source point', () => {
    const rackA1 = { key:'1', name:'A1-Top-Temp', cmdtype:'A' };
    const rackB6 = { key:'1', name:'B6-Top-Temp', cmdtype:'A' };
    const rackB12 = { key:'1', name:'B12-Top-Temp', cmdtype:'A' };
    const probes = [rackA1, rackB6, rackB12];
    const partialRow = [{
        DevID:'1', id:'5', CommandType:'A', LastCommandTime:now,
        LastReceiveData:{ 'A1-Top-Temp':'22.4(C)', 'B6-Top-Temp':'27.8(C)' },
    }];
    const maxShape = chart('kpiCard', probes, {
        kpiCard:{ aggregateMode:'max', unit:'C', decimals:1, secondaryLabel:'Old', secondaryDataKey:rackA1 },
    });
    const minShape = chart('kpiCard', probes, {
        kpiCard:{ aggregateMode:'min', unit:'C', decimals:1, secondaryLabel:'Old', secondaryDataKey:rackB6 },
    });
    const avgShape = chart('kpiCard', probes, {
        kpiCard:{ aggregateMode:'avg', unit:'C', decimals:1 },
    });
    const unrelatedSec = { key:'1', name:'Leakage', cmdtype:'A' };
    const maxWithUnrelatedSec = chart('kpiCard', probes, {
        kpiCard:{ aggregateMode:'max', unit:'C', decimals:1, secondaryLabel:'Leakage', secondaryDecimals:2, secondaryDataKey:unrelatedSec },
    });

    const maxCard = run(maxShape, partialRow).attrs.kpiCard;
    expect(maxCard.displayValue).toBe('27.8 C');
    expect(maxCard.secondaryLabel).toBe(t('industrialWidgets.maxSourceLabel'));
    expect(maxCard.secondaryDisplayValue).toBe('B6-Top-Temp');

    const minCard = run(minShape, partialRow).attrs.kpiCard;
    expect(minCard.displayValue).toBe('22.4 C');
    expect(minCard.secondaryLabel).toBe(t('industrialWidgets.minSourceLabel'));
    expect(minCard.secondaryDisplayValue).toBe('A1-Top-Temp');

    const avgCard = run(avgShape, partialRow).attrs.kpiCard;
    expect(avgCard.displayValue).toBe('25.1 C');

    // When secondaryDataKey points to an unrelated metric (not in bindings), auto mode preserves it.
    const unrelatedRow = [{
        DevID:'1', id:'5', CommandType:'A', LastCommandTime:now,
        LastReceiveData:{ 'A1-Top-Temp':'22.4(C)', 'B6-Top-Temp':'27.8(C)', Leakage:'0.04(A)' },
    }];
    const keepCard = run(maxWithUnrelatedSec, unrelatedRow).attrs.kpiCard;
    expect(keepCard.displayValue).toBe('27.8 C');
    expect(keepCard.secondaryLabel).toBe('Leakage');
    expect(keepCard.secondaryDisplayValue).toContain('0.04');

    // When ALL bound probes are missing, max/avg still report missing.
    expect(run(maxShape, []).attrs.kpiCard.displayValue).toBe(t('connection.missing'));

    // countEq tolerates a missing sensor and counts the valid matches instead of blanking out.
    const mods = [
        { key:'1', name:'M1', cmdtype:'A' },
        { key:'1', name:'M2', cmdtype:'A' },
        { key:'1', name:'M3', cmdtype:'A' },
    ];
    const modShape = chart('kpiCard', mods, {
        kpiCard:{ aggregateMode:'countEq', countTarget:'0', unit:'', decimals:0, totalSuffix:' / 3' },
    });
    const modRow = [{ DevID:'1', id:'5', CommandType:'A', LastCommandTime:now, LastReceiveData:{ M1:'0', M2:'0' } }];
    expect(run(modShape, modRow).attrs.kpiCard.displayValue).toBe('2 / 3');
});
test('identical device ids on two hosts contribute separately', () => {
    const shape = chart('pie',[point,{...point,sourceHost:'192.168.0.31'}]);
    const other = createMetricReader([{ DevID:1,CommandType:'A',collectData:{Power:88} }],[],{});
    const result = render(shape,[command('1',12)],1,{sourceHost:'',readerFor:host => host === '192.168.0.31:8086' && other});
    expect(result.data.map(d=>d.value)).toEqual([12,88]);
});
test('limit local alarm requests only for an explicit, complete device scope', () => {
    const group = {sourceHost:'', realtimeDeviceIds:['1','2']};
    const shapes = [chart('pie')];
    expect(previewAlarmScope(shapes,group)).toEqual({DevId:'1,2'});
    expect(previewAlarmScope(shapes,{...group,sourceHost:'192.168.0.31'})).toEqual({});
    expect(previewAlarmScope([...shapes,chart('alarmpie')],group)).toEqual({});
    expect(previewAlarmScope([chart('pie',[{eventskey:10}])],group)).toEqual({});
    expect(previewAlarmScope([chart('pie',[{key:3}])],group)).toEqual({});
    expect(previewAlarmScope([...shapes,{moduleJson:{attrs:{},children:[{className:'alarmList',attrs:{}}]}}],group)).toEqual({});
});
