import fs from 'fs';
import path from 'path';
import { TextDecoder as NodeTextDecoder } from 'util';
import BasicComponents from '../Data/BasicComponents.json';
import { localizeDeep, t } from '../../i18n';
import { ASSET_COMPONENTS_NAV_ID, getCategoryPaletteItems } from '../paletteCategories';
import { getPaletteIcon } from '../paletteIcons';
import { isHtmlOverlayShape } from '../layerOrder';
import { validatePageElements } from '../pageValidation';
import { monitorsDevice, updateConnections } from '../deviceConnection';
import PreviewDeal from '../PreviewDeal';
import { collectPreviewDataSourceGroups, splitPreviewShapeByDataSource, mergePreviewShapesByDataSource } from '../../Assets/dataSource';
import { applyGlobalDataSourceToShapes } from '../../Assets/globalDataSource';
import { assetPath, configOf, DEFAULTS, inspectGlb, inlineFromBytes, bytesFromString, sitePath, replaceBinding,
    validateRoom, resizeRoom, bindingsByObject, POINT_LIMIT } from './model';
import { roomSamples, combineNodes, demoSample, primary } from './samples';
import { pickerPoints } from './Editor';

jest.mock('../../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));

const publicDir = path.resolve(__dirname, '../../../public');
const shape = (bindings = [], demo = false) => ({
    id: 'room', x: 12, y: 20, width: 960, height: 600, moduleJson: {
        attrs: { blenderRoom: { ...DEFAULTS, source: demo ? 'demo' : 'live' }, dataKey: bindings, moduleAttr: [] },
        children: [{ className: 'blenderRoom', attrs: { name: 'blenderRoom', width: 960, height: 600 } }]
    }
});
const device = { id: '81', name: 'Meter', linkMode: '1', src: 'host@1' };
const binding = (uid = 'A04', host = '') =>
    replaceBinding([], uid, device, [{ name: 'Temp', cmdtype: '1', roomUnit: 'C' }], host)[0];
const command = { id: 71, DevID: 81, CommandType: '1', LastReceiveData: '{"Temp":"0(C)"}' };
const conn = { states: new Map([['81','1']]), offline: new Set(), blocked: new Map(),
    commands: new Map([['81', [command]]]), now: Date.now() };
const arr = data => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
const glb = (nodes, options = {}) => {
    const json = JSON.stringify({ asset: { version: '2.0' }, nodes,
        scenes: [{ nodes: nodes.map((n, i) => i) }], ...options });
    const doc = Buffer.from(json + ' '.repeat((4 - json.length % 4) % 4));
    const head = Buffer.alloc(20);
    [0x46546c67, 2, doc.length + 20, doc.length, 0x4e4f534a].forEach((n, i) => head.writeUInt32LE(n, i * 4));
    return arr(Buffer.concat([head, doc]));
};
const decoder = global.TextDecoder;
beforeAll(() => { global.TextDecoder = NodeTextDecoder; });
afterAll(() => { global.TextDecoder = decoder; });

test('registers a local, resizable, independent asset component', () => {
    const entry = getCategoryPaletteItems(ASSET_COMPONENTS_NAV_ID, localizeDeep(BasicComponents), [])
        .find(i => i.moduleJson.children[0].className === 'blenderRoom');
    expect(entry.moduleName).toBe(t('blenderRoom.title'));
    expect(fs.existsSync(path.join(publicDir, getPaletteIcon(entry)))).toBe(true);
    expect(entry.moduleJson.attrs.dataKey).toEqual([]);
    expect(isHtmlOverlayShape(shape())).toBe(true);
    const start = { ...shape(), scaleX: .5, scaleY: .75 };
    const resized = resizeRoom(start);
    expect([resized.width, resized.height, resized.scaleX, resized.scaleY]).toEqual([480,450,1,1]);
    expect(resized.moduleJson.children[0].attrs.width).toBe(480);
    expect(start.moduleJson.children[0].attrs.width).toBe(960);
    expect(resizeRoom({ id: 'other' })).toEqual({ id: 'other' });
});

test('the exported Blender model has stable unique root IDs and round-trips through an inline page', () => {
    const buffer = arr(fs.readFileSync(path.join(publicDir, sitePath('DC01.glb'))));
    const nodes = inspectGlb(buffer);
    expect(nodes).toHaveLength(23);
    expect(nodes.filter(n => n.type === 'rack')).toHaveLength(16);
    expect(nodes.map(n => n.uid)).toEqual(expect.arrayContaining(['A04','B08','AC01','TH02','PDU01','UPS02']));
    const embedded = JSON.parse(JSON.stringify(inlineFromBytes(buffer, 'mine.glb')));
    expect(inspectGlb(bytesFromString(embedded.bytes))).toEqual(nodes);
    expect(configOf({ blenderRoom: { ...DEFAULTS, model: embedded } }).source).toBe('live');
});

test('supports Blender custom properties and DCIM_ name fallback', () => {
    const nodes = inspectGlb(glb([{ name: 'DCIM_rack-A' }, { name: 'DCIM_ignored', extras: { dcimId: 'TH1' } }]));
    expect(nodes.map(n => n.uid).sort()).toEqual(['TH1','rack-A']);
});
test('rejects unusable links and ambiguous geometry', () => {
    const root = { name: 'DCIM_1' };
    expect(() => inspectGlb(glb([{ name: 'Floor' }]))).toThrow('noNodes');
    expect(() => inspectGlb(glb([root,root]))).toThrow('duplicate');
    expect(() => inspectGlb(glb([{ ...root, children: [1] }, { name: 'DCIM_2' }]))).toThrow('nested');
    expect(() => inspectGlb(glb([root], { images: [{ uri: 'https://example.invalid/a' }] }))).toThrow('external');
    expect(() => inspectGlb(glb([root], { extensionsRequired: ['KHR_draco_mesh_compression'] }))).toThrow('compression');
    expect(() => inspectGlb(new ArrayBuffer(16))).toThrow('invalidGlb');
    expect(sitePath('a/hall 1.glb')).toEqual('Images/room3d/a/hall%201.glb');
    expect(assetPath('a.glb','/preview.html','/VIBuilder')).toEqual('/VIBuilder/Images/room3d/a.glb');
    expect(assetPath('a.glb','/VIBuilder/index.html','/VIBuilder')).toEqual('Images/room3d/a.glb');
    for (const name of ['../file.glb','/file.glb','a%2fb.glb','a\\b.glb','a.txt','b\na.glb','//example.invalid/x.glb']) {
        expect(() => sitePath(name)).toThrow('badPath');
    }
});
test('a rebind touches only one root and never leaves old device metrics', () => {
    const rows = [binding('A01'), binding('B01')];
    const newRows = replaceBinding(rows,'A01',{ id: 90, name:'TH90' },[]);
    expect(newRows).toHaveLength(2);
    expect(newRows[0]).toEqual(rows[1]);
    expect(newRows[1]).toMatchObject({ key:'90', name:'', roomUid:'A01' });
    expect(replaceBinding(newRows,'A01',null)).toEqual([rows[1]]);
    expect(replaceBinding([], 'A01', device, Array.from({ length: 14 }, (_,i)=>({name:String(i)})))).toHaveLength(POINT_LIMIT);
    expect(bindingsByObject(rows).size).toBe(2);
});
test('validation warns for demo or empty rooms and catches conflicting object mappings', () => {
    expect(validatePageElements([shape([],true)]).map(i => i.code)).toContain('room-demo');
    expect(validateRoom(shape([]))).toBe('room-unbound');
    expect(validateRoom(shape([binding(), { ...binding(),key:'82' }]))).toBe('invalid-data-binding');
    expect(validateRoom(shape([binding(), { ...binding(),cmdtype:'2' }]))).toBe('');
});
test('command channels stay distinct and value 0 is selectable', () => {
    const points = pickerPoints({ DeviceLastData: '{"Temp":12}' },
        [{CommandType:0,LastReceiveData:'{"Temp":"0(C)"}'}, {CommandType:2,Data:{Temp:'25(C)'}}]);
    expect(points.map(p=>p.cmdtype)).toEqual(['0','2']);
    expect(points[0]).toMatchObject({ name:'Temp',roomUnit:'C',sampleValue:'0(C)' });
});
test('rooms use one existing page batch and retain the global data source behavior', () => {
    const s = shape([binding(), { ...binding(), cmdtype:'2' }]);
    const groups = collectPreviewDataSourceGroups([s]);
    expect(groups[''].realtimeDeviceIds.map(String)).toEqual(['81']);
    expect(monitorsDevice(s.moduleJson)).toBe(true);
    const global = applyGlobalDataSourceToShapes([s], 'example.invalid:8086');
    expect(global[0].moduleJson.attrs.dataKey[0].sourceHost).toBe('example.invalid:8086');
    expect(s.moduleJson.attrs.dataKey[0].sourceHost).toBe('');
});
test('different source hosts can use the same device ID independently', () => {
    const bindings = [binding('A01'),binding('B01','example.invalid:8086')];
    const halves = splitPreviewShapeByDataSource(shape(bindings));
    expect(halves).toHaveLength(2);
    halves.forEach((s,i) => {
        const a = s.moduleJson.attrs;
        a.roomSamples = roomSamples(a.dataKey, () => ({ value: String(i) }), [], {connection:conn});
    });
    const merged = mergePreviewShapesByDataSource(halves)[0].moduleJson.attrs;
    const items = combineNodes([{ uid:'A01' },{ uid:'B01' }],merged,false);
    expect(items.map(i=>primary(i))).toEqual(['0C','1C']);
});
test('PreviewDeal translates measurement data, preserves zero and excludes unrelated alarms', () => {
    const empty = {data:[]};
    const alarms = {data:[
        { DevId:'81',AlarmLevel:3,TextMessage:'warm' },
        { DevID:81,AlarmLevel:5,TextMessage:'critical' },
        { DevId:'81',AlarmLevel:4,TextMessage:'ended',AlarmStatus:'0' },
        { DevId:'82',AlarmLevel:5,TextMessage:'another' }
    ]};
    const result = PreviewDeal.PreviewDeal([shape([binding()])], empty, {data:[{...command}]},
        empty,empty,empty,empty,alarms,[],{ connection:conn });
    const item = result[0].moduleJson.attrs.roomSamples[0];
    expect(item.alarms.map(a=>a.text)).toEqual(['critical','warm']);
    expect(item.status).toBe('alarm');
    expect(item.points[0].value).toBe('0');
});
test('offline, reconnect with an old timestamp, recovery and stale commands never leak old readings', () => {
    const now = Date.now();
    let previous;
    function sample(status,stamp) {
        const row = {...command,LastReceiveTime:stamp};
        const data = { values: { connection:{data:[{id:'81',DeviceStatus:status}]},
            alarm:{data:[]}, realtime:{data:[row]} }, failedKeys:[] };
        previous = updateConnections(previous,data,'',now);
        const empty = {data:[]};
        const r = PreviewDeal.PreviewDeal([shape([binding()])],empty,{data:[row]},empty,empty,empty,empty,empty,[],{connection:previous});
        return r[0].moduleJson.attrs.roomSamples[0];
    }
    expect(sample('0', now-2000).status).toBe('offline');
    expect(sample('1', now-2000).points[0].value).toBeNull();
    expect(sample('1', now-1000).points[0].value).toBe('0');
    expect(sample('1', now-300000).points[0].value).toBeNull();
});
test('unavailable alarms and data are never labelled normal', () => {
    expect(roomSamples([binding()],()=>({value:'38'}),[],{connection:conn,alarmUnavailable:true})[0].status).toBe('unknown');
    const node={uid:'A04',type:'rack'};
    expect(demoSample(node,0).status).toBe('alarm');
    expect(combineNodes([node],{dataKey:[]},false)[0].status).toBe('free');
    expect(combineNodes([node],{dataKey:[binding()]},false)[0].status).toBe('unknown');
    expect(combineNodes([node],{dataKey:[binding()]},false,0,true)[0].status).toBe('bound');
});
