import { buildPowerGraph, traceView, readProof } from './powerGraph';
import { powerSamples } from './powerConfig';
import { metricBindings } from '../liveMetrics';
import { monitorsDevice } from '../deviceConnection';
import { arePreviewElementPropsEqual } from '../previewElementMemo';
import { collectPreviewDataSourceGroups } from '../../Assets/dataSource';
import { nestedBindings } from '../bindingInventory';

const time = Date.parse('2026-12-27T04:05:06');
const spec = name => ({ kind:'byCode', on:'1', off:'0', binding:{ key:'9', name } });
const sample = raw => ({ raw, time });
const shape = (id, className, attrs) => ({id, moduleJson:{attrs,children:[{className,attrs:{}}]}});
const node = (id, role, raw = '1') => shape(id, 'topoNode', {
    topoNode:{title:id}, powerNode:{enabled:true, code:id, role, feedback:spec(id), A:spec(id+'A'),B:spec(id+'B')},
    powerSamples:{feedback:sample(raw),A:sample('0'),B:sample('1')}
});
const line = (id, branch, from, to) => shape(id,'flowLine',{
    powerLink:{ enabled:true, confirmed:true, from, to, fromPort:id, toPort:'IN-'+branch, branch }
});
const layout = () => [
    node('SA','supply'),node('SB','supply'),node('QF1','breaker','0'),node('QF2','breaker'),node('R07','loadNode'),
    line('L1','A','SA','QF1'),line('L2','A','QF1','R07'),
    line('L3','B','SB','QF2'),line('L4','B','QF2','R07')
];
const result = shapes => buildPowerGraph(shapes).loads[0];
const attrs = (shapes,i) => shapes[i].moduleJson.attrs;

test('traces a load upstream and a breaker downstream, including the other feed', () => {
    const shapes = layout(), graph = buildPowerGraph(shapes);
    const trace = traceView(graph,'QF1');
    expect(trace.results[0].label).toBe('onlyB');
    expect(trace.markers.get('R07').label).toBe('onlyB');
    expect(trace.markers.get('L1').label).toBe('powerOn');
    expect(trace.markers.get('L2').label).toBe('powerOff');
    expect(trace.markers.get('L4')).toMatchObject({highlight:true,label:'powerOn'});
    expect(trace.results[0].paths[0].nodes.map(n=>n.code)).toEqual(['SA','QF1','R07']);
    expect(traceView(graph,'R07').results[0].paths[1].links.map(e=>e.id)).toEqual(['L3','L4']);
    expect(traceView(graph,null).results).toHaveLength(0);
    expect(arePreviewElementPropsEqual({traceMarker:1},{traceMarker:2})).toBe(false);
});
test('both inputs must be fresh and compatible even if one route is open', () => {
    const shapes = layout();
    attrs(shapes,4).powerSamples.B = {reason:'stale'};
    expect(result(shapes)).toMatchObject({label:'unknown',issue:'unreadable'});
    attrs(shapes,4).powerSamples.B = {raw:'1',time:time-31000};
    expect(result(shapes).issue).toBe('offBatch');
    attrs(shapes,4).powerSamples.B = sample('1');
    attrs(shapes,4).powerSamples.A = sample('1');
    expect(result(shapes).issue).toBe('powerConflict');
    attrs(shapes,2).powerSamples.feedback = sample('1');
    expect(result(shapes).label).toBe('bothOn');
    attrs(shapes,4).powerNode.A.binding.sourceHost='10.1.1.2';
    expect(result(shapes).issue).toBe('checkSource');
});
test('rejects port collisions and duplicate codes after copying', () => {
    const shapes = layout();
    shapes.push({ ...node('SA','supply'),id:'copy' });
    expect(result(shapes).issue).toBe('duplicateNode');
    shapes.pop();
    shapes.push(line('L5','A','SA','QF2'));
    attrs(shapes,9).powerLink.fromPort='L1';
    expect(result(shapes).issue).toBe('portConflict');
});
test('does not chase geometry, unchecked endpoints, loops and ATS links', () => {
    const shapes = layout();
    const link = attrs(shapes,5).powerLink;
    link.confirmed = false;
    expect(result(shapes).issue).toBe('linkNotConfirmed');
    link.confirmed = true;
    link.from = 'unused';
    expect(result(shapes).issue).toBe('invalidEndpoint');
    link.from = 'QF1';
    expect(result(shapes).issue).toBe('powerLoop');
    link.from = 'SA';
    attrs(shapes,2).powerNode.role='transfer';
    expect(result(shapes).issue).toBe('unsupported');
    attrs(shapes,2).powerNode.enabled=false;
    expect(result(shapes).issue).toBe('invalidEndpoint');
});
test('does not infer paths through a two-input breaker or re-used evidence', () => {
    const shapes = layout();
    shapes.push(line('L5','B','SB','QF1'));
    expect(result(shapes).issue).toBe('multipleFeeds');
    shapes.pop();
    attrs(shapes,4).powerNode.A.binding.name='R07B';
    expect(result(shapes).issue).toBe('sharedPoint');
});
test('flags a common source and never treats two live paths as independent', () => {
    const shapes = layout();
    attrs(shapes,7).powerLink.from='SA';
    expect(result(shapes)).toMatchObject({shared:true,label:'onlyB'});
});
test('uses configured voltage units, dead band and exact raw states', () => {
    const voltage = { ...spec('volt'),kind:'byVoltage',on:'190',off:'40',unit:'V' };
    expect(readProof(voltage,sample('0'),'loadNode').on).toBe(false);
    expect(readProof(voltage,{...sample('.22'),unit:'kV'},'loadNode').on).toBe(true);
    expect(readProof(voltage,sample('105'),'loadNode').issue).toBe('invalidProof');
    expect(readProof(voltage,{...sample('200'),unit:'A'},'loadNode').issue).toBe('unitMismatch');
    expect(readProof(voltage,sample('220'),'breaker').issue).toBe('invalidProof');
    expect(readProof(spec('x'),sample('11'),'breaker').issue).toBe('invalidProof');
    expect(readProof(spec('x'),{raw:'1'},'breaker').issue).toBe('unreadable');
});
test('all active feedback points reach the source and replacement inventories', () => {
    const item=layout()[4], module=item.moduleJson;
    const points=metricBindings(module);
    expect(points.map(p=>p.name)).toEqual(['R07A','R07B']);
    expect(nestedBindings(item)).toEqual(expect.arrayContaining(points));
    expect(monitorsDevice(module)).toBe(true);
    expect(JSON.stringify(collectPreviewDataSourceGroups([{attrs:item}]))).toContain('9');
    expect(powerSamples(module.attrs.powerNode, b=>sample(b.name)).A.raw).toBe('R07A');
    module.attrs.powerNode.enabled=false;
    expect(metricBindings(module)).toEqual([]);
    expect(buildPowerGraph([item]).nodes).toHaveLength(0);
});
