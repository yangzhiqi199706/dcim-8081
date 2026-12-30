import { timelineConfig, timelineScope, timelineRange, pointTrack, alarmEvents, loadTimeline } from './timeline';
import { readPages } from './history';
import { applyGlobalDataSourceToShapes } from '../../Assets/globalDataSource';
import { nestedBindings } from '../bindingInventory';
import { normalizeDataSourceHost } from '../../Assets/dataSource';

const now = Date.parse('2026-12-27T04:05:06');
const start = now - 120000;
const range = { start, end: now };
const scope = { ids: ['55'], host: '', bindings: [], tracks: [] };
const event = { Id: 63, DevId: '55', AlarmName:'QF01', AlarmTime: start, update_time: start + 5500 };
const binding = { key:'55', name:'P' };
test('rejects invalid times and uses the current time as the upper bound', () => {
    expect(timelineRange(now + 1, 5, now)).toBeNull();
    expect(timelineRange(NaN, 5, now)).toBeNull();
    expect(timelineRange(now - 60000, 2, now)).toEqual({ start: now - 180000, end: now });
});
test('queries one specific source and deduplicates devices', () => {
    const cfg = timelineConfig({ devices:'55,55,56', tracks:[{ binding }] });
    expect(timelineScope(cfg).ids).toEqual(['55','56']);
    expect(timelineScope({ ...cfg, sourceHost:'10.1.2.3' }).issue).toBe('multiHost');
    expect(timelineScope(timelineConfig({ devices:'*' })).issue).toBe('invalidScope');
    expect(timelineScope(timelineConfig({})).issue).toBe('timelineEmpty');
    expect(timelineScope(timelineConfig({devices: Array.from({length:21},(_,i)=>i+1).join(',')})).issue).toBe('invalidScope');
});
test('source and binding replacement also cover timeline tracks without changing the original', () => {
    const shape = { moduleJson: { attrs:{ faultTimeline:{ tracks:[{ binding }] } } } };
    const [next] = applyGlobalDataSourceToShapes([shape], '10.1.2.3');
    expect(nestedBindings(next)[0].sourceHost).toBe(normalizeDataSourceHost('10.1.2.3'));
    expect(next.moduleJson.attrs.faultTimeline.sourceHost).toBe(normalizeDataSourceHost('10.1.2.3'));
    expect(binding.sourceHost).toBeUndefined();
});
test('does not use an update or layer of confirmation to infer recovery', () => {
    const rows = [event, event, { ...event, DevId:'2' }, { ...event, AlarmTime:now+5 }];
    expect(alarmEvents(rows, scope, range).map(e => e.kind)).toEqual(['received']);
    const row = { ...event, ConfirmTime:start+1000, RecoveryTime:start+2000 };
    expect(alarmEvents([row],scope,range).map(e=>e.kind)).toEqual(['received','confirmed','recovered']);
    expect(alarmEvents([{ ...event, ConfirmTime:start-1, RestoreTime:now+1 }],scope,range)).toHaveLength(1);
});
test('does not infer transitions across gaps, bad samples or mixed units', () => {
    const conf = { kind:'switchState', label:'QF' };
    const readings = ['1', '0', '', '1', '0'].map((raw,i) => ({ time: start + (i === 4 ? 75 : i) * 1000, raw }));
    const track = pointTrack(conf, readings);
    expect(track.changes).toHaveLength(1);
    expect(track.changes[0].detail).toBe('1 → 0');
    expect(track.interval).toEqual([1000,72000]);
    expect(track.gaps).toBe(true);
    expect(pointTrack(conf,[{ unit:'V',raw:'1' },{ unit:'mV',raw:'0' }]).changes).toHaveLength(0);
    expect(pointTrack({ ...conf, kind:'analog' }, readings).changes).toHaveLength(0);
});
test('optional switch codes match exact values', () => {
    const conf = { binding, kind:'switchState', onCode:'OPEN', offCode:'CLOSED' };
    const track = pointTrack(conf, ['OPEN','CLOSED','open'].map((raw,time)=>({ raw,time })));
    expect(track.samples.map(s=>s.value)).toEqual([1,0,null]);
    expect(track.changes).toHaveLength(1);
    expect(timelineScope(timelineConfig({ tracks:[{ ...conf, onCode:'' }] })).issue).toBe('badCodes');
});
test('retains healthy branches when one timeline source fails and sorts by event time', async () => {
    const req = jest.fn(async (host,route,params) => {
        if (params.type === '0') throw new Error('closed');
        if (params.type === '1') return { code:100,data:[{ ...event, AlarmTime:now }] };
        return { code:100,data:['1','0'].map((P,i)=>({ DevID:55,create_time:start + i * 1000, Data:{ P } })) };
    });
    const data = await loadTimeline(timelineScope(timelineConfig({ tracks:[{ binding,kind:'switchState' }] })), range, req, () => true);
    expect(data.alarmsFailed).toBe(true);
    expect(data.events.map(e=>e.kind)).toEqual(['transition','received']);
    expect(req).toHaveBeenCalledTimes(3);
});
test('pagination has a ceiling, flags incomplete pages and aborts on unmount', async () => {
    const req = jest.fn(async () => ({code:100, data:{ info:[event], page:{p_n:10} }}));
    expect((await readPages(req,'','x',{},()=>true,2)).partial).toBe(true);
    expect(req).toHaveBeenCalledTimes(2);
    await expect(readPages(req,'','x',{},()=>false)).rejects.toThrow('cancelled');
    expect(req).toHaveBeenCalledTimes(2);
});
