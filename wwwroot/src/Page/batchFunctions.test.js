import basic from './Data/BasicComponents.json';
import templates from './Data/ScreenTemplate.json';
import { localizeDeep } from '../i18n';
import { COMPONENT_PALETTE_NAV_IDS, getCategoryPaletteItems } from './paletteCategories';
import { batchKind, editableSelection, matchingSelection, differingFields, planBatchEdit } from './batchFunctions';
import { normalizeDataFormatConfig } from './dataEnhancements';
import { normalizeDataMatrixConfig, normalizeSignalGridConfig, normalizeTabPanelConfig } from './industrialWidgets';
import { updateTextBox } from './textBoxModel';
import { normalizeAssetChartConfig } from './assetCapacityCharts';
import { createRope } from './leakRope';
import { reverseRoute } from './locatingRope';
import { initializeWetRows } from './wetRows';

const copy = obj => JSON.parse(JSON.stringify(obj));
const child = s => s.moduleJson.children[0].attrs;
const cfg = s => s.moduleJson.attrs;
const definitions = COMPONENT_PALETTE_NAV_IDS.reduce((all, id) =>
    all.concat(getCategoryPaletteItems(id, basic, templates)), []).map(item => localizeDeep(item.moduleJson));
const pair = kind => {
    const module = typeof kind === 'string' ? definitions.find(m => batchKind({moduleJson:m}) === kind) : kind;
    if (!module) throw new Error('Missing component: ' + kind);
    return ['a', 'b'].map((id, i) => ({ id, x: i * 150, y: 30, groupId: 'pair', draggable: true,
        width: module.width, height: module.height, moduleJson: copy(module) }));
};
const plan = (shapes, edit) => {
    const draft = copy(shapes[0]);
    edit(draft);
    return planBatchEdit(shapes, draft);
};
const edited = (shapes, edit) => {
    const before = copy(shapes);
    const result = plan(shapes, edit);
    expect(result.error).toBeUndefined();
    expect(result.changes.length).toBeGreaterThan(0);
    const outputs = shapes.map(result.apply);
    expect(shapes).toEqual(before);
    return outputs;
};

test.each(['signalGrid','tabPanel'])('editing one %s setting preserves custom secondary signals, even with a default reference', kind => {
    const shapes = pair(kind);
    const isGrid = kind === 'signalGrid';
    const normalize = isGrid ? normalizeSignalGridConfig : normalizeTabPanelConfig;
    const property = isGrid ? 'showSummary' : 'title';
    const draft = normalize(cfg(shapes[0])[kind]);
    expect(normalize(draft)).toEqual(draft);
    const local = normalize(cfg(shapes[1])[kind]);
    const signals = isGrid ? local : local.tabs[1].signalConfig;
    signals.items[0] = { ...signals.items[0], subDataKey: { key:'second', name:'load' },
        subUnit:'kW', subTemplatePoint:'local-load', subValue:'42' };
    cfg(shapes[1])[kind] = local;
    const value = isGrid ? !draft.showSummary : 'New title';
    const result = plan(shapes, s => { cfg(s)[kind] = { ...draft, [property]:value }; });
    expect(result.error).toBeUndefined();
    expect(result.changes.map(change => change.path)).toEqual([['config',kind,property]]);
    expect(result.sensitive).toBe(false);
    expect(cfg(result.apply(shapes[1]))[kind]).toEqual({ ...local, [property]:value });
    const short = copy(shapes);
    const target = cfg(short[1])[kind];
    (isGrid ? target.items : target.tabs[1].signalConfig.items).pop();
    const mixed = edited(short, s => { cfg(s)[kind] = { ...draft, [property]:value }; });
    expect(cfg(mixed[1])[kind]).toEqual({ ...target, [property]:value });
});

test('every visible preset plans a clean draft and applies only requested event changes', () => {
    expect(definitions.length).toBeGreaterThan(60);
    definitions.forEach(m => {
        const shapes = pair(m);
        expect(matchingSelection(shapes)).toBe(true);
        expect(planBatchEdit(shapes, copy(shapes[0])).changes).toEqual([]);
        const action = [{ weblink: 'details', openMode: 'replace' }];
        const result = plan(shapes, draft => { draft.clickEvnt = action; });
        expect(result.sensitive).toBe(true);
        expect(result.targets).toHaveLength(2);
        const out = result.apply(shapes[1]);
        expect(out.clickEvnt).toEqual(action);
        expect(out.moduleJson).toEqual(shapes[1].moduleJson);
        expect(out.x).toBe(shapes[1].x);
        expect(out.id).toBe('b');
    });
});

test('variant mismatches, stale IDs and locked targets cannot receive a bulk edit', () => {
    const [a, b] = pair('dataText');
    const wrong = pair('Text:description')[1];
    const locked = { ...b, draggable: false };
    expect(editableSelection([null, locked, a])).toEqual([a]);
    expect(matchingSelection([a, wrong])).toBe(false);
    expect(planBatchEdit([a, b], b).error).toBeTruthy();
    expect(planBatchEdit([a, locked], a).error).toBeTruthy();
    const result = plan([a, b], s => { cfg(s).infoCardEnabled = true; });
    expect(result.apply(locked)).toBe(locked);
    const other = { ...a, id: 'outside' };
    expect(result.apply(other)).toBe(other);
    expect(result.apply({ ...b, x: 278 }).x).toBe(278);
    for (const [x,y] of [['wetHtml','wetRows'], ['thermalMap','freeMap'],
        ['chart:gauge','chart:line'], ['setpointRegulator:temperature','setpointRegulator:humidity'],
        ['assetCapacityChart:overview','assetCapacityChart:assetType']]) {
        expect(matchingSelection([pair(x)[0], pair(y)[1]])).toBe(false);
    }
});

test('data text defaults emitted by an editor do not overwrite other formats or bindings', () => {
    const shapes = pair('dataText');
    const target = cfg(shapes[1]);
    target.dataKey = [{ key: 'UPS-B', name: 'Output', src: '1' }];
    target.dataFormat = { decimals: 3, prefix: 'B', thresholds: [{ id:'local', value:'90', color:'#abcdef' }] };
    const items = edited(shapes, draft => {
        cfg(draft).dataFormat = { ...normalizeDataFormatConfig(cfg(draft).dataFormat), suffix:'kW' };
        cfg(draft).infoCardEnabled = true;
    });
    expect(cfg(items[1])).toEqual({ ...target, infoCardEnabled:true, dataFormat:{ ...target.dataFormat, suffix:'kW' } });
    const box = updateTextBox(shapes[0], { borderColor:'#aabbcc', paddingLeft:9 });
    const output = planBatchEdit(shapes, box).apply(shapes[1]);
    expect(cfg(output).textBox).toMatchObject({ borderColor:'#aabbcc', paddingLeft:9 });
    expect(child(output).width).toBe(child(shapes[1]).width);
    expect(cfg(output).dataKey).toEqual(target.dataKey);
});

test('explicitly forcing one reference value does not import names, bindings or unrelated differences', () => {
    const shapes = pair('dataText');
    cfg(shapes[0]).dataFormat = { decimals: 2, suffix:'kW' };
    cfg(shapes[1]).dataFormat = { decimals: 4, suffix:'V' };
    cfg(shapes[1]).dataKey = [{ key:'B', name:'In' }];
    const fields = differingFields(shapes);
    expect(fields.some(f => f.path.includes('dataKey'))).toBe(false);
    const force = fields.find(f => f.path.includes('decimals'));
    expect(force).toBeDefined();
    const result = planBatchEdit(shapes, shapes[0], [force]);
    expect(cfg(result.apply(shapes[1])).dataFormat).toEqual({ decimals:2, suffix:'V' });
    expect(result.targets).toEqual([shapes[1]]);
});

[
    ['flowLine','flowSpeed',4], ['signalGrid','columns',5], ['kpiCard','unit','kWh'],
    ['progressBar','warnThreshold',68], ['headerBar','fontSize',27], ['panelCard','showDivider',false],
    ['cellArray','accentColor','#cadaaa'], ['deviceCard','subtitle','Area 3'], ['topoNode','title','Node A'],
    ['dataMatrix','fontSize',16], ['tabPanel','accentColor','#abc123'], ['pageCarousel','intervalSec',41],
    ['doorAttendance','refresh',120], ['doorStatusCard','layout','list'],
    ['doorRemoteControl','auditRows',8], ['doorStatsChart','chartType','topPeople'],
    ['cabinetAssets','refreshSeconds',15], ['assetKpiStrip','refreshSeconds',15],
    ['setpointRegulator:temperature','title','Supply','regulator'],
    ['setpointRegulator:humidity','title','Return','regulator'],
    ['alarmList','intervalSeconds',7,'alarmListPlayback'],
    ['alarmList','quickFilter',true,'alarmListTools'],
    ['Rect:myShape','gradientEnabled',true,'rectStyle'],
    ['Text:complexTextValue','enabled',true,'statusBadge'],
].forEach(([kind, field, value, config = kind]) => {
    test(kind + ' applies only ' + config + '.' + field, () => {
        const shapes = pair(kind);
        const local = cfg(shapes[1]);
        local.dataKey = [{ key:'device-B', name:'temperature' }];
        local[config] = { ...local[config], extension:'preserve' };
        const output = edited(shapes, draft => { cfg(draft)[config] = { ...cfg(draft)[config], [field]:value }; });
        expect(cfg(output[1])).toEqual({ ...local, [config]:{ ...local[config], [field]:value } });
    });
});

test('all capacity charts preserve their own filters and scope when editing a title', () => {
    const charts = definitions.filter(m => m.children[0].className === 'assetCapacityChart');
    expect(charts.length).toBeGreaterThan(0);
    charts.forEach(m => {
        const shapes = pair(m);
        const scope = { areaId:'B', cabinetIds:['11','42'], serverId:'2' };
        Object.assign(cfg(shapes[1]).assetCapacityChart, scope);
        const output = edited(shapes, s => { cfg(s).assetCapacityChart.title = 'Capacity'; });
        expect(cfg(output[1]).assetCapacityChart).toMatchObject({ ...scope, title:'Capacity' });
    });
});

test('nested tab cells update without replacing the target tab ID, row ID or point', () => {
    const shapes = pair('tabPanel');
    shapes.forEach(s => {
        const tab = { id:s.id, label:'Panel ' + s.id, mode:'matrix', matrixConfig: normalizeDataMatrixConfig({}) };
        tab.matrixConfig.rows[0].id = 'row-' + s.id;
        tab.matrixConfig.rows[0].cells[0].dataKey = { key:s.id, name:'AC' };
        cfg(s).tabPanel = normalizeTabPanelConfig({ tabs:[tab] });
    });
    const out = edited(shapes, s => { cfg(s).tabPanel.tabs[0].matrixConfig.rows[0].cells[0].decimals = 3; });
    const tab = cfg(out[1]).tabPanel.tabs[0];
    expect(tab.id).toBe('b');
    expect(tab.matrixConfig.rows[0].id).toBe('row-b');
    expect(tab.matrixConfig.rows[0].cells[0]).toMatchObject({ dataKey:{ key:'b',name:'AC' }, decimals:3 });
});

test('chart reorder and alias follow each target series without copying reference bindings', () => {
    const shapes = pair('chart:bar');
    shapes.forEach(s => {
        cfg(s).dataKey = ['1','2'].map(n => ({ devkey:s.id, name:'kW-' + n, alias:s.id + n }));
    });
    const output = edited(shapes, s => {
        cfg(s).dataKey.reverse();
        cfg(s).dataKey[0].alias = 'New alias';
        child(s).sortTopN = 6;
    });
    expect(cfg(output[1]).dataKey).toEqual([
        { devkey:'b', name:'kW-2', alias:'New alias' }, { devkey:'b', name:'kW-1', alias:'b1' },
    ]);
    expect(child(output[1]).sortTopN).toBe(6);
    cfg(shapes[1]).dataKey.pop();
    expect(plan(shapes, s => cfg(s).dataKey.reverse()).error).toBeTruthy();
});

test('wet sensor binding updates follow row IDs even when rebinding changes the stored order', () => {
    const shapes = pair('wetRows');
    shapes.forEach(s => {
        cfg(s).dataKey = [{ key:s.id }];
        initializeWetRows(s.moduleJson);
        child(s).rows.forEach((row, i) => { row.id = cfg(s).dataKey[i].rowId = s.id + i; });
    });
    const out = edited(shapes, s => {
        const list = cfg(s).dataKey;
        list.push({ ...list.shift(), key:'updated', name:'Probe' });
        child(s).rows[1].unit = 'pct';
    });
    expect(cfg(out[1]).dataKey).toEqual([cfg(shapes[1]).dataKey[1], { rowId:'b0', key:'updated', name:'Probe' }]);
    expect(child(out[1]).rows[1]).toMatchObject({ id:'b1', unit:'pct' });
});

test('locating ropes change only the edited signal and can reset local joints', () => {
    const ropes = ['a','b'].map(id => createRope([{ x:1,y:5 },{ x:50,y:1 }],id,true));
    ropes.forEach(s => {
        cfg(s).dataKey = ['status','distance'].map(ropeRole=>({ropeRole,key:s.id+ropeRole}));
        Object.assign(cfg(s).leakRope,{ sections:'2,5',joints:[0.25] });
    });
    const update = s => { cfg(s).dataKey[0].key = 'alarm'; };
    expect(plan(ropes,update).sensitive).toBe(true);
    const out = edited(ropes,update);
    expect(cfg(out[1]).dataKey).toEqual([{ropeRole:'distance',key:'bdistance'},{ropeRole:'status',key:'alarm'}]);
    const cleared = edited(ropes,s => { cfg(s).dataKey.pop(); cfg(s).leakRope.joints = null; });
    expect(cfg(cleared[1]).dataKey).toEqual([{ropeRole:'status',key:'bstatus'}]);
    expect(cfg(cleared[1]).leakRope.joints).toBeNull();
});

test('reversing locating ropes uses the target route, measured lengths and joints', () => {
    const ropes = [createRope([{ x:1,y:5 },{ x:50,y:1 }],'a',true),
        createRope([{ x:10,y:5 },{ x:80,y:10 },{ x:90,y:80 }],'b',true)];
    Object.assign(cfg(ropes[0]).leakRope,{ sections:'2,5',joints:[0.25] });
    Object.assign(cfg(ropes[1]).leakRope,{ sections:'3,7,8',joints:[0.15,0.75] });
    const out = edited(ropes, s => Object.assign(cfg(s).leakRope, reverseRoute(cfg(s).leakRope)));
    expect(cfg(out[1]).leakRope).toMatchObject({ sections:'8,7,3', joints:[0.25,0.85],
        reverse:true, points:cfg(ropes[1]).leakRope.points });
    expect(plan(ropes, s => { cfg(s).leakRope.sections = '1,0,2'; }).error).toBeTruthy();
});

test('commands and credentials are excluded from reference differences and are reviewed explicitly', () => {
    const shapes = pair('Rect:buttonRect');
    shapes.forEach(s => {
        s.clickEvnt = [{ devkey:s.id, command:'reset' }];
        s.commandPassword = { algorithm:'bcrypt', hash:'credential-' + s.id };
    });
    expect(differingFields(shapes)).toEqual([]);
    const result = plan(shapes, s => { s.clickEvnt = [{ backPage:true }]; s.commandPassword = null; });
    expect(result.sensitive).toBe(true);
    expect(result.apply(shapes[1]).commandPassword).toBeNull();
    const doors = pair('doorRemoteControl');
    expect(plan(doors, s => { cfg(s).doorRemoteControl.requirePassword = true; }).error).toBeTruthy();
});

test('replacing rules preserves local ids and avoids duplicates when expanding a shorter list', () => {
    const shapes = pair('kpiCard');
    cfg(shapes[0]).kpiCard.thresholds = [{id:'a',value:'50'},{id:'b',value:'80'}];
    cfg(shapes[1]).kpiCard.thresholds = [{id:'b',value:'20'}];
    const result = planBatchEdit(shapes, shapes[0], [{replace:true,path:['config','kpiCard','thresholds']}]);
    expect(result.targets.map(s=>s.id)).toEqual(['b']);
    const rules = cfg(result.apply(shapes[1])).kpiCard.thresholds;
    expect(rules.map(r=>r.value)).toEqual(['50','80']);
    expect(rules[0].id).toBe('b');
    expect(new Set(rules.map(r=>r.id)).size).toBe(2);
});

test('copying a navigation action skips a reference that has no credential', () => {
    const shapes = pair('Rect:buttonRect');
    shapes[0].clickEvnt = [{ backPage:true }];
    const result = planBatchEdit(shapes, shapes[0], [{replace:true,path:['clickEvnt']}]);
    expect(result.targets.map(s=>s.id)).toEqual(['b']);
    expect(result.apply(shapes[1]).clickEvnt).toEqual(shapes[0].clickEvnt);
});

test('one cabinet color and threshold leave other local color bands and thresholds intact', () => {
    const shapes = pair('cabinetAssets');
    const local = cfg(shapes[1]).cabinetAssets;
    local.colors = ['#102030','#223344','#aabbcc','#abcdef'];
    local.thresholds = [16, 51, 84];
    const output = edited(shapes, s => {
        cfg(s).cabinetAssets.colors[1] = '#335577';
        cfg(s).cabinetAssets.thresholds[1] = 55;
    });
    expect(cfg(output[1]).cabinetAssets).toMatchObject({
        colors:['#102030','#335577','#aabbcc','#abcdef'], thresholds:[16,55,84], capacityScaleVersion:2,
    });
});

test('capacity chart palette edits preserve target colors in both palettes', () => {
    const shapes = pair('assetCapacityChart:cabinetRank');
    shapes.forEach(s => { cfg(s).assetCapacityChart = normalizeAssetChartConfig('cabinetRank', {}); });
    cfg(shapes[1]).assetCapacityChart.capacityColors[2] = '#fedcba';
    cfg(shapes[1]).assetCapacityChart.colors[1] = '#abcdef';
    const output = edited(shapes, s => {
        cfg(s).assetCapacityChart.capacityColors[0] = '#334455';
        cfg(s).assetCapacityChart.colors[0] = '#112233';
    });
    expect(cfg(output[1]).assetCapacityChart.capacityColors[2]).toBe('#fedcba');
    expect(cfg(output[1]).assetCapacityChart.colors[1]).toBe('#abcdef');
});

test('a new alarm scope updates area identifiers and names together for all targets', () => {
    const shapes = pair('alarmList');
    shapes.forEach((s,i) => {
        const id = String(i + 1);
        cfg(s).alarmListFilter = { areaIds:[id], areas:[{ id, name:'Room ' + id }], deviceIds:[] };
    });
    const wanted = { areaIds:['3'], areas:[{ id:'3', name:'New room' }], deviceIds:[] };
    const output = edited(shapes, s => { cfg(s).alarmListFilter = wanted; });
    output.forEach(s => expect(cfg(s).alarmListFilter).toEqual(wanted));
});

test.each(['temperature','humidity'])('moving, adding and deleting %s tiers retains target commands and labels', kind => {
    const shapes = pair('setpointRegulator:' + kind);
    shapes.forEach(s => {
        cfg(s).regulator.tiers = [20,30,40].map(value => ({
            value, label:s.id + value, command:'cmd-' + s.id + value, commandId:'id-' + s.id + value,
        }));
    });
    const originals = copy(cfg(shapes[1]).regulator.tiers);
    const change = edit => cfg(edited(shapes, s => {
        cfg(s).regulator.tiers = edit(cfg(s).regulator.tiers);
    })[1]).regulator.tiers;
    expect(change(([a,b,c]) => [b,c,{ ...a,value:45 }]))
        .toEqual([originals[1],originals[2],{ ...originals[0],value:45 }]);
    expect(change(tiers => tiers.slice(1))).toEqual(originals.slice(1));
    const blank = { value:25, command:'', label:'' };
    expect(change(([a,b,c]) => [a,blank,b,c])).toEqual([originals[0],blank,...originals.slice(1)]);
    cfg(shapes[1]).regulator.tiers[1].value = 25;
    expect(plan(shapes,s => { cfg(s).regulator.tiers[0].value = 25; }).error).toBeTruthy();
});

test('removing the first unnamed rule or timeline track keeps each local successor', () => {
    const shapes = pair('faultTimeline');
    shapes.forEach(s => {
        cfg(s).faultTimeline = { title:s.id, tracks:[1,2,3].map(n=>({
            label:s.id + n, binding:{key:s.id, name:'Probe ' + n}, unit:'V', kind:'analog'
        })) };
    });
    const result = edited(shapes,s=>cfg(s).faultTimeline.tracks.shift());
    expect(cfg(result[1]).faultTimeline.tracks).toEqual(cfg(shapes[1]).faultTimeline.tracks.slice(1));
});

test('power and battery options do not merge node codes, references or site checks', () => {
    const nodes = pair('topoNode');
    cfg(nodes[1]).powerNode = { code:'UPS-B', role:'supply', feedback:{binding:{key:'B'}}, enabled:false };
    const changed = edited(nodes,s=>{ cfg(s).powerNode = {
        code:'a', role:'loadNode', enabled:true, feedback:{}, A:{}, B:{}, ttl:120, skew:30
    }; });
    expect(cfg(changed[1]).powerNode).toEqual({ ...cfg(nodes[1]).powerNode,enabled:true });
    expect(differingFields(nodes).some(e=>e.path.includes('code'))).toBe(false);
    const links = pair('flowLine');
    cfg(links[1]).powerLink = { from:'UPS-B', to:'PDU-B', confirmed:true };
    const rerouted = edited(links,s=>{ cfg(s).powerLink = { branch:'B', confirmed:false }; });
    expect(cfg(rerouted[1]).powerLink).toEqual({ from:'UPS-B', to:'PDU-B', branch:'B', confirmed:false });
    const cells = pair('cellArray');
    cfg(cells[1]).cellArray.comparison = { modeBinding:{ key:'B' },mode:'floating', modeCode:'Q', ttl:45 };
    const compared = edited(cells,s=>{cfg(s).cellArray.comparison = {
        enabled:true,mode:'',modeBinding:null,modeCode:'',ttl:120,minCells:3,skew:15,metric:'resistance',
    };});
    expect(cfg(compared[1]).cellArray.comparison).toEqual({ ...cfg(cells[1]).cellArray.comparison,enabled:true });
});

test('changing one remote action never activates other actions on a different door', () => {
    const doors = pair('doorRemoteControl');
    cfg(doors[0]).doorRemoteControl = {controls:['open']};
    cfg(doors[1]).doorRemoteControl = {controls:['unalarm']};
    const change = plan(doors,s=>{ cfg(s).doorRemoteControl.controls.push('unalarm'); });
    expect(change.sensitive).toBe(true);
    expect(change.targets).toEqual([doors[0]]);
    expect(cfg(change.apply(doors[1])).doorRemoteControl.controls).toEqual(['unalarm']);
    cfg(doors[0]).doorRemoteControl.controls.push('unalarm');
    const empty = plan(doors,s=>{ cfg(s).doorRemoteControl.controls = ['open']; });
    expect(empty.error).toBe('bulk.lastAction');
    expect(empty.targets).toEqual([]);
});

test.each(['doorAttendance','doorStatusCard','doorStatsChart'])('removing one brand retains the local devices on %s',kind=>{
    const shapes = pair(kind);
    shapes.forEach((s,i) => {
        cfg(s)[kind] = {brands:['zkt','hik'], devices:[
            {id:String(10+i),brand:'zkt',name:'Z'+i},{id:String(20+i),brand:'hik',name:'H'+i}
        ]};
    });
    const result = edited(shapes,s=>{
        cfg(s)[kind].brands = ['hik'];
        cfg(s)[kind].devices.shift();
    });
    expect(cfg(result[1])[kind].devices).toEqual([cfg(shapes[1])[kind].devices[1]]);
    expect(cfg(result[1])[kind].brands).toEqual(['hik']);
});

test('playlist durations, moves, insertions and deletions respect local page IDs',()=>{
    const shapes = pair('pageCarousel');
    shapes.forEach(s=>{
        cfg(s).pageCarousel = { pages:[1,2].map(n=>({ id:s.id+n,name:s.id+' name '+n,duration:10+n })) };
    });
    const before=cfg(shapes[1]).pageCarousel.pages;
    const change = run=>cfg(edited(shapes,s=>run(cfg(s).pageCarousel.pages))[1]).pageCarousel.pages;
    expect(change(list=>{list[1].duration=33;})).toEqual([before[0],{...before[1],duration:33}]);
    expect(change(list=>list.reverse())).toEqual([before[1],before[0]]);
    expect(change(list=>list.splice(0,1))).toEqual([before[1]]);
    const added={ id:'new',name:'New page',duration:0 };
    expect(change(list=>list.push(added))).toEqual(before.concat(added));
    expect(plan(shapes,s=>cfg(s).pageCarousel.pages.push(before[1])).error).toBeTruthy();
});

test('changing energy range keeps meter selection and changing meters requires review', () => {
    const shapes = pair('energyRanking');
    cfg(shapes[0]).energyRanking = { ids:['123'] };
    cfg(shapes[1]).energyRanking = { ids:['456'],threshold:75 };
    const changed = edited(shapes,s=>{ cfg(s).energyRanking.period='last7'; });
    expect(cfg(changed[1]).energyRanking).toEqual({ ids:['456'], threshold:75, period:'last7' });
    expect(plan(shapes,s=>{ cfg(s).energyRanking.ids = ['987']; }).sensitive).toBe(true);
    expect(cfg(edited(shapes,s=>cfg(s).energyRanking.ids.push('987'))[1]).energyRanking.ids).toEqual(['456','987']);
});

test('regulator command selection requires matching sources as well as device IDs', () => {
    const shapes = pair('setpointRegulator:temperature');
    shapes.forEach(s => { cfg(s).regulator.deviceId = '42'; });
    const setCommand = s => Object.assign(cfg(s).regulator.tiers[0], { command:'set', commandId:'18' });
    const result = plan(shapes, setCommand);
    expect(result.sensitive).toBe(true);
    expect(cfg(result.apply(shapes[1])).regulator.tiers[0]).toMatchObject({ command:'set', commandId:'18' });
    cfg(shapes[1]).regulator.sourceHost = 'remote';
    expect(plan(shapes, setCommand).error).toBeTruthy();
    expect(plan(shapes, s => {
        cfg(s).regulator.valueBinding = { name:'Probe', cmdtype:'1' };
    }).error).toBeTruthy();
});

test('malformed device sources and obsolete draft types fail closed without unmounting the inspector', () => {
    const shapes = pair('setpointRegulator:temperature');
    expect(planBatchEdit(shapes, pair('setpointRegulator:humidity')[0]).error).toBeTruthy();
    cfg(shapes[0]).regulator.sourceHost = 'bad host';
    expect(() => differingFields(shapes)).not.toThrow();
    expect(plan(shapes, s => { cfg(s).regulator.title = 'Updated'; }).error).toBeTruthy();
});

test('materializing a default matrix row never saves sparse arrays on older pages', () => {
    const shapes = pair('dataMatrix');
    cfg(shapes[1]).dataMatrix.rows = [];
    const output = edited(shapes, s => {
        const matrix = normalizeDataMatrixConfig(cfg(s).dataMatrix);
        matrix.rows[1].cells[1].unit = 'mV';
        cfg(s).dataMatrix = matrix;
    });
    const rows = copy(cfg(output[1]).dataMatrix.rows);
    expect(rows).toHaveLength(normalizeDataMatrixConfig({}).rows.length);
    expect(rows.every(Boolean)).toBe(true);
    expect(rows[1].cells[1].unit).toBe('mV');
});

test('changing the scope from an unassigned cabinet cannot leave an old cabinet under the new server', () => {
    const shapes = pair('cabinetAssets');
    Object.assign(cfg(shapes[1]).cabinetAssets, {
        serverId:'1', areaId:'2', column:'Col-A', cabinetId:'3', cabinetName:'Cab 3', refreshSeconds:30,
    });
    const result = plan(shapes, s => {
        Object.assign(cfg(s).cabinetAssets, { serverId:'4', areaId:'', column:'', cabinetId:'', cabinetName:'' });
    });
    expect(result.sensitive).toBe(true);
    expect(cfg(result.apply(shapes[1])).cabinetAssets).toMatchObject({
        serverId:'4', areaId:'', column:'', cabinetId:'', cabinetName:'', refreshSeconds:30,
    });
});

test('editing the second alias of a repeated point cannot overwrite other devices or series', () => {
    const shapes = pair('chart:line');
    cfg(shapes[0]).dataKey = ['A1','A2'].map(alias => ({ devkey:'a', name:'Load', alias }));
    cfg(shapes[1]).dataKey = ['B1','B2'].map(alias => ({ devkey:'b', name:alias, alias }));
    const output = edited(shapes, s => { cfg(s).dataKey[1].alias = 'Spare'; });
    expect(cfg(output[1]).dataKey).toEqual([
        { devkey:'b', name:'B1', alias:'B1' }, { devkey:'b', name:'B2', alias:'Spare' },
    ]);
});

test('modifying an individual rule keeps target IDs and rejects mismatched rule counts', () => {
    const shapes = pair('dataText');
    shapes.forEach(s => {
        cfg(s).dataFormat = { thresholds:[{ id:'t' + s.id, value:'15', color:'#112233' }] };
    });
    const update = draft => { cfg(draft).dataFormat.thresholds[0].value = '20'; };
    const out = edited(shapes, update);
    expect(cfg(out[1]).dataFormat.thresholds[0]).toEqual({ id:'tb', value:'20', color:'#112233' });
    cfg(shapes[1]).dataFormat.thresholds.push({ id:'extra', value:'35' });
    expect(plan(shapes, update).error).toBeTruthy();
});

test('changing a command does not reuse the reference credential on unrelated targets', () => {
    const shapes = pair('Rect:buttonRect');
    shapes.forEach(s => {
        s.clickEvnt = [{ devkey:s.id, command:'old' }];
        s.commandPassword = { algorithm:'bcrypt', hash:'value-' + s.id };
    });
    const result = plan(shapes, draft => { draft.clickEvnt = [{ devkey:'shared', command:'new' }]; });
    expect(result.sensitive).toBe(true);
    expect(result.apply(shapes[1]).commandPassword).toEqual(shapes[1].commandPassword);
});
