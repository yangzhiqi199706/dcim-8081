import { actionSurface, overlayProps } from './previewActions';
import { chartNotice, inlineConnectionNotice, sensorFaceStyle, waterBallTitle } from './sensorPresentation';

const back = [{backPage:true}];
test('a rope keeps its route and shows its own connection message until recovery', () => {
    const connection = {reason:'offline', label:'Link lost', color:'#1199bb'};
    expect(inlineConnectionNotice({className:'leakRope',attrs:{connection}},{})).toBe(connection);
    expect(inlineConnectionNotice({className:'leakRope',attrs:{}},{})).toBeFalsy();
    expect(inlineConnectionNotice({className:'Image',attrs:{connection}},{})).toBeFalsy();
    expect(inlineConnectionNotice({className:'cellArray'},{analysisNotice:connection})).toBe(connection);
});
const child = (className, attrs = {}) => ({className, attrs});
test('only named water ball points add a native hover title in binding order', () => {
    const ball = child('Echart', {cat:'waterBall'});
    const bindings = [{alias:' A ',name:'L1'},null,{name:'Unused'},{alias:'B',name:'B'}];
    expect(waterBallTitle(ball, bindings)).toBe('A (L1)\nB');
    expect(waterBallTitle(ball, [{name:'No alias'}])).toBeUndefined();
    expect(waterBallTitle(child('Echart', {cat:'pie'}),bindings)).toBeUndefined();
});
test('ordinary sensors use both saved dimensions and preserve the original grid', () => {
    expect(sensorFaceStyle({width:156,height:72}).transform).toBe('scale(2, 1.5)');
    expect(sensorFaceStyle({width:'bad',height:-1}).transform).toBe('scale(1, 1)');
});
test('unbound PUE shows an explicit notice, never a saved sample', () => {
    const c = child('pueHtml',{data:2.5});
    expect(chartNotice(c,[]).reason).toBe('unbound');
    expect(chartNotice(c,[{key:1}])).toBeNull();
    c.attrs.connection={reason:'offline'};
    expect(chartNotice(c,[{key:1}])).toBe(c.attrs.connection);
    expect(chartNotice(child('Echart'),[])).toBeNull();
});
test('only interactive components with configured actions need a separate target', () => {
    for (const type of ['doorRemoteControl','thermalMap','setpointRegulator','assetCapacityChart','microModule3D']) {
        expect(actionSurface(child(type),back)).toBe('button');
        expect(actionSurface(child(type),[])).toBe('stage');
    }
    expect(actionSurface(child('Echart'),back)).toBe('html');
    expect(actionSurface(child('Echart'),[{command:'sample'}])).toBe('button');
    expect(actionSurface(child('wetHtml',{hoverOnly:true}),back)).toBe('stage');
    expect(actionSurface(child('wetHtml'),back)).toBe('html');
    expect(actionSurface(child('Text'),back)).toBe('stage');
});
test('HTML surface receives clicks once, ignores nested controls and clears stale handlers', () => {
    const host=document.createElement('div'), activate=jest.fn();
    host.innerHTML='<button><span></span></button><canvas></canvas>';
    host.onclick=overlayProps(1,activate).onclick;
    host.querySelector('span').click();
    expect(activate).not.toHaveBeenCalled();
    host.querySelector('canvas').click();
    expect(activate).toHaveBeenCalledTimes(1);
    host.onclick=overlayProps(1,null).onclick;
    host.click();
    expect(activate).toHaveBeenCalledTimes(1);
});
