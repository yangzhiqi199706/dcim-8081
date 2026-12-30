import { summarizeCabinetSlots } from '../cabinetAssets';
import { normalizeAssetChartConfig } from '../assetCapacityCharts';
import { parseNeeds, readRackBatch, checkCabinet, scopedCabinets } from './rackCapacity';

jest.mock('../../Assets/httpsend',()=>({getData:jest.fn()}));
const cabinet = {id:'7',areaId:'A',serverId:'P'};
const needs = parseNeeds({height:'2', weight:'30',power:'1.5',cooling:'1'});
const checks = { measured:'2',cooling:'2',feed:'yes' };
const capacityMetrics = { RatedPower:5000, UsedPower:3000, PreUsedPower:500, RatedWeight:300, UsedWeight:240, PreUsedWeight:30 };
const slots = Array.from({length:11},(_,i)=>({CabinetId:'7', ULocation:i+1,
    UStatus:i%3===2?'1':null, AssetsId:null}));
const summary = summarizeCabinetSlots(slots,11,'7');
const snapshot = {cabinet,summary,capacityMetrics,checkedAt:1};
const row = {cabinet,snapshot};

test('parses required dimensions without accepting blank values or invalid cooling', () => {
    expect(needs).toEqual({height:2,weight:30,power:1.5,cooling:1});
    expect(parseNeeds({...needs,height:1.5})).toBeNull();
    expect(parseNeeds({...needs,height:0})).toBeNull();
    expect(parseNeeds({...needs,weight:''})).toBeNull();
    expect(parseNeeds({...needs,cooling:''}).cooling).toBeNull();
    expect(parseNeeds({...needs,cooling:-5})).toBeNull();
});
test('rejects a 4U request when 8 slots are free but contiguous runs are only 2U', () => {
    const r = checkCabinet(row,{...needs,height:4},checks);
    expect(r.summary.free).toBe(8);
    expect(r.summary.longestFree).toBe(2);
    expect(r.positions).toHaveLength(0);
    expect(r.status).toBe('rackRejected');
    expect(r.rejected).toEqual(['rackSpace']);
});
test('deducts both reservations, normalizes to kW, handles exact fits and enumerates valid positions', () => {
    const r = checkCabinet(row,needs,checks);
    expect(r.positions.map(p=>p.start)).toEqual([1,4,7,10]);
    expect(r.power.remaining).toBe(1.5);
    expect(r.weight.remaining).toBe(30);
    expect(r.status).toBe('rackPass');
    expect(checkCabinet(row,{...needs,weight:31,power:2},checks).rejected).toEqual(['rackPowerShort','rackMassShort']);
});
test('keeps physical evidence separate, refuses to certify with missing data', () => {
    const pending = checkCabinet(row,needs);
    expect(pending.status).toBe('rackPending');
    expect(pending.unknown).toEqual(['rackLiveMissing','rackCoolMissing','rackFeedMissing']);
    expect(checkCabinet(row,needs,{measured:4,cooling:0,feed:'no'}).rejected)
        .toEqual(['rackLiveShort','rackCoolShort','rackFeedShort']);
    const bad = checkCabinet({cabinet,snapshot:{summary:{valid:false},capacityMetrics:{}}},needs,checks);
    expect(bad.unknown).toEqual(['rackSlotError','rackPowerMissing','rackMassMissing']);
    expect(bad.status).toBe('rackPending');
});
test('scope filters and v2 colors survive overview editing', () => {
    const cfg = normalizeAssetChartConfig('overview',{rackCheck:true,capacityScaleVersion:2,cabinetIds:['7','9'],serverId:'P',areaId:'A'});
    expect(cfg.rackCheck).toBe(true);
    expect(cfg.capacityScaleVersion).toBe(2);
    const cabinets = scopedCabinets([cabinet,{id:'9',serverId:'X'}],cfg);
    expect(cabinets[1].missing).toBe(true);
    expect(cabinets).toHaveLength(2);
    expect(normalizeAssetChartConfig('overview',{...cfg,rackCheck:false}).rackCheck).toBeFalsy();
});
test('refreshes only selected cabinets and never reads denied or missing ones', async () => {
    const read = jest.fn(async () => snapshot);
    const data = await readRackBatch([cabinet,{id:'9',missing:true}], read, ()=>true);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('7',true);
    expect(data[0].snapshot).toBe(snapshot);
    expect(data[1].snapshot).toBeNull();
    const wrong = await readRackBatch([{id:'4'}],read,()=>true);
    expect(wrong[0].snapshot).toBeNull();
    await expect(readRackBatch([cabinet],read,()=>false)).rejects.toThrow('cancelled');
    await expect(readRackBatch([cabinet],async()=>{ throw new Error('cabinetAssets.authRequired'); },()=>true)).rejects.toThrow('authRequired');
});
test('limits concurrent requests and isolates unreadable cabinets', async () => {
    let busy=0, peak=0;
    const rows = Array.from({length:20},(_,i)=>({id:String(i+1)}));
    const read = async () => { busy++;peak=Math.max(peak,busy);await Promise.resolve();busy--;throw new Error('loadFailed'); };
    const result = await readRackBatch(rows,read,()=>true);
    expect(peak).toBe(2);
    expect(result.every(r=>!r.snapshot)).toBe(true);
    await expect(readRackBatch(rows.concat(cabinet),read,()=>true)).rejects.toThrow('scope');
});
