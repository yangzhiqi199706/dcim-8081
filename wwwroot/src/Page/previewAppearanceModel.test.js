import { paintPreview, previewPalette } from './previewAppearanceModel';

test('day KPI labels adapt stock colors and preserve live, custom and offline colors', () => {
    const day = (card, attrs = {}) => {
        const shape = { moduleJson:{ attrs:{ ...attrs, kpiCard:card }, children:[{ className:'kpiCard', attrs:{} }] } };
        return paintPreview(shape, true).moduleJson.attrs.kpiCard;
    };
    const winner = { displayValue:'23.5', secondaryDisplayValue:'Rack A', secondaryFromAggregate:true };
    expect(day(winner)).toEqual({ ...winner, valueColor:'#145ECA' });
    expect(winner.valueColor).toBeUndefined();
    expect(day({ ...winner, valueColor:'#50ddff' }).valueColor).toBe('#145ECA');
    expect(day({ valueColor:'#EAF7FF' }).valueColor).toBe('#145ECA');
    for (const valueColor of ['#ff4545', '#ffbe55', '#12ad76']) {
        expect(day({ displayValue:'Offline', valueColor }).valueColor).toBe(valueColor);
    }
    const status = { displayValue:'State', valueColor:'#50ddff' };
    expect(day(status, { connectionStyle:{color:'#50DDFF'} })).toEqual(status);
    expect(day(status, { where:[{statusSelectColor:'#50DDFF'}] })).toEqual(status);
    expect(day({ ...status, thresholds:[{color:'#50DDFF'}] }).valueColor).toBe('#50ddff');
});

test('bar samples use readable day labels without changing the saved chart or threshold colors', () => {
    const attrs = { cat:'bar', chartBarStyle:'gradientCylinder', xColor:'#d7e7f4', yColor:'#D7E7F4',
        dataColor:'#d7e7f4', titleColor:'#ff485b', cylinderColor:'#3986ff', splitColor:'#617587' };
    const shape = { moduleJson:{ attrs:{}, children:[{ className:'Echart', attrs }] } };
    const day = paintPreview(shape, true).moduleJson.children[0].attrs;
    expect(day).toMatchObject({ xColor:'#233F66', yColor:'#233F66', dataColor:'#233F66',
        titleColor:'#ff485b', cylinderColor:'#3986ff', splitColor:'#B6C8DE' });
    expect(paintPreview(shape, false)).toBe(shape);
    expect(paintPreview(shape, true, false, true).moduleJson.children[0].attrs).toBe(attrs);
    expect(attrs.dataColor).toBe('#d7e7f4');
});

test('a native light chart can switch to night while a water ball keeps its own foreground', () => {
    const shape = { moduleJson:{ attrs:{}, children:[
        { className:'Echart', attrs:{ cat:'line', xColor:'#000000', dataColor:'#000000' } },
        { className:'Echart', attrs:{ cat:'waterBall', dataColor:'#ffffff' } }
    ] } };
    const night = paintPreview(shape, false, true).moduleJson.children;
    expect(night[0].attrs).toMatchObject({ xColor:'#D7E7F4', dataColor:'#D7E7F4' });
    expect(paintPreview(shape, true).moduleJson.children[1]).toBe(shape.moduleJson.children[1]);
});

const tech = 'techbg:{"mode":"radial","endColor":"#050C28","gridSize":56}';
const props = { id:72, x:126, y:324, clickEvnt:[{type:'jump'}], moduleJson:{
    moduleName:'KPI', attrs:{dataKey:[{key:'12'}], where:[{ value:2 }], kpiCard:{valueColor:'#50DDFF'},
        dataMatrix:{ rows:[{cells:[{color:'#50DDFF',dataKey:{key:'22'}}]}]}},
    children:[{className:'Text',attrs:{fill:'#EEF6FF',text:'37.82'}},
        {className:'Rect',attrs:{fill:'#0A1B42'}}]
} };

test('system and explicit policies resolve independently', () => {
    expect(previewPalette(tech,false,'follow','night').background).toBe(tech);
    expect(previewPalette(tech,false,'night','day').light).toBe(false);
    expect(previewPalette(tech,false,'original','day').background).toBe(tech);
    const light = previewPalette(tech,false,'day','night');
    expect(light.light).toBe(true);
    expect(light).toEqual(previewPalette(tech,false,'follow','day'));
    expect(JSON.parse(light.background.slice(7)).gridSize).toBe(56);
});
test('unsupported and malformed backgrounds retain the entire palette', () => {
    ['techbg:{invalid','techbg:[]','custom',null,undefined].forEach(bg => {
        expect(previewPalette(bg,false,'day','night')).toEqual({light:false,reason:'image',background:bg});
    });
    expect(previewPalette(tech,true,'follow','day').light).toBe(true);
});
test('bitmap sources stay intact while surrounding panels change', () => {
    ['floor.png','data:image/png;base64,aaa','walls.jpg?v=2','/media/room.svg#zone'].forEach(bg => {
        expect(previewPalette(bg,false,'day','night')).toEqual({light:true,photo:true,reason:'photo',background:bg});
        expect(previewPalette(bg,false,'original','day').background).toBe(bg);
    });
});
test('legacy bright and dark pages keep independent display copies', () => {
    expect(previewPalette('#050D27',false,'day','night').light).toBe(true);
    expect(previewPalette('#f2f5f9',false,'night','day').dark).toBe(true);
    const shapes = {moduleJson:{attrs:{},children:[{className:'Text',attrs:{fill:'#192232'}}]}};
    expect(paintPreview(shapes,false,true).moduleJson.children[0].attrs.fill).toBe('#F0F6FF');
    expect(shapes.moduleJson.children[0].attrs.fill).toBe('#192232');
});
test('3D switch preserves bindings, transparent floor, thermal overlay and camera', () => {
    const config = {appearance:{background:'darkBlue'},view:{zoom:2},thermal:{enabled:true},rows:{A:[{uid:'a'}]}};
    const shape = {moduleJson:{attrs:{microModule3D:config},children:[]}};
    const result = paintPreview(shape,true).moduleJson.attrs.microModule3D;
    expect(result.appearance.background).toBe('light');
    expect(config.appearance.background).toBe('darkBlue');
    ['view','thermal','rows'].forEach(key=>expect(result[key]).toBe(config[key]));
    const transparent = { ...config, appearance:{background:'transparent'} };
    expect(paintPreview({moduleJson:{attrs:{microModule3D:transparent},children:[]}},true).moduleJson.attrs.microModule3D).toBe(transparent);
});
test('only visual copies change, bindings and stateful rectangles are preserved', () => {
    const before = JSON.stringify(props);
    const day = paintPreview(props,true);
    expect(day).toBe(paintPreview(props,true));
    expect(day.moduleJson.children[0].attrs.fill).toBe('#172F52');
    expect(day.moduleJson.children[1]).toBe(props.moduleJson.children[1]);
    expect(day.moduleJson.attrs.dataKey).toBe(props.moduleJson.attrs.dataKey);
    expect(day.moduleJson.attrs.where).toBe(props.moduleJson.attrs.where);
    expect(day.moduleJson.attrs.dataMatrix.rows[0].cells[0].dataKey).toBe(props.moduleJson.attrs.dataMatrix.rows[0].cells[0].dataKey);
    expect(day.clickEvnt).toBe(props.clickEvnt);
    expect(paintPreview(props,false)).toBe(props);
    expect(JSON.stringify(props)).toBe(before);
});
test('unrecognized signal colors and images keep their original meaning', () => {
    const node = { ...props, moduleJson:{...props.moduleJson, children:[
        { className:'Text',attrs:{fill:'#f42e2e',text:'Alarm'} },
        { className:'Image',attrs:{image:'critical.png'} }
    ]} };
    expect(paintPreview(node,true).moduleJson.children).toEqual(node.moduleJson.children);
});

test('legacy SVG panels support short white fill and preserve signal stops', () => {
    const url = 'data:image/svg+xml;base64,' + btoa('<svg><rect fill="#fff"/><stop stop-color="#FF485B"/></svg>');
    const panel = {moduleJson:{moduleName:'\u5706\u89d2\u5e95\u677f',attrs:{},children:[{className:'Image',attrs:{image:url}}]}};
    const dark = paintPreview(panel,false,true);
    expect(atob(dark.moduleJson.children[0].attrs.image.split(',')[1])).toBe('<svg><rect fill="#10274B"/><stop stop-color="#FF485B"/></svg>');
    expect(panel.moduleJson.children[0].attrs.image).toBe(url);
});
test('3D dark preference and protected photo copies cannot leak to the original view', () => {
    const appearance = {background:'light'};
    const room = {moduleJson:{attrs:{microModule3D:{appearance}},children:[]}};
    const dark = paintPreview(room,false,false,false,true);
    expect(dark.moduleJson.attrs.microModule3D.appearance.background).toBe('darkBlue');
    expect(paintPreview(room,false)).toBe(room);
    expect(appearance.background).toBe('light');
    const label = {moduleJson:{attrs:{},children:[{className:'Text',attrs:{name:'description',fill:'#EFF7FF'}}]}};
    expect(paintPreview(label,true,false,true).moduleJson.children[0].attrs.strokeWidth).toBeGreaterThan(0);
    expect(paintPreview(label,true).moduleJson.children[0].attrs.strokeWidth).toBeUndefined();
});

test('legacy text contrast never replaces signal glyphs, alarm fills or implicit badge dots', () => {
    const shape = (text, fill) => ({moduleJson:{
        attrs:{statusBadge:{enabled:true,bgColor:'#0A253D'},dataKey:[{key:'55'}]},
        children:[{className:'Text',attrs:{name:'complexTextValue',text,fill}}]
    }});
    const alarm = shape('Alert','#FF7282');
    const before = JSON.stringify(alarm);
    const view = paintPreview(alarm,true).moduleJson;
    expect(view.children[0].attrs).toMatchObject({fill:'#FF7282',stroke:'#AE233D'});
    expect(view.attrs.statusBadge.dotColor).toBe('#FF7282');
    expect(view.attrs.dataKey).toBe(alarm.moduleJson.attrs.dataKey);
    expect(JSON.stringify(alarm)).toBe(before);
    const dot = shape('\u25cf','#34E5A2');
    expect(paintPreview(dot,true).moduleJson.children[0]).toBe(dot.moduleJson.children[0]);
    expect(paintPreview(shape('Online','#43E4BC'),true).moduleJson.children[0].attrs.fill).toBe('#036E5D');
    expect(paintPreview(shape('Unknown','#A2B9D9'),true).moduleJson.children[0].attrs.fill).toBe('#445F84');
    const other = shape('Custom','#FE5782');
    expect(paintPreview(other,true).moduleJson.children[0]).toBe(other.moduleJson.children[0]);
    expect(paintPreview(alarm,false)).toBe(alarm);
});
