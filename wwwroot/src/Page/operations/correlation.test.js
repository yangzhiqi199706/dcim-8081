import { normalizeAlarmDetails } from '../alarmDetails';
import { buildAlarmGroups, eventTime } from './correlation';
import { stamp } from './values';
const rule = { master:'11', mainName:'Breaker off', slaves:'12,13', otherNames:'Input failed\nBattery mode', window:15, advice:'Review panel' };
const raw = (id, DevId, AlarmName, seconds, AlarmLevel=2, extra={}) => ({ id, DevId, AlarmName, AlarmLevel, ServerCode:'s1',
    create_time:'2026-10-08 09:10:' + String(seconds).padStart(2,'0'), ...extra });
const master = raw(1,11,'Breaker off',1);
const secondary = raw(2,12,'Input failed',16,5);
test('accepts valid local, zoned and Unix times, without coalescing impossible or date-only records', () => {
    const ms = Date.parse('2024-02-29T12:34:56.000+08:00');
    expect(stamp('2024-02-29T12:34:56.000+08:00')).toBe(ms);
    expect(stamp(ms)).toBe(ms);
    expect(stamp(ms / 1000)).toBe(ms);
    expect(stamp('2024/2/29 8:45:12')).toBe(Date.parse('2024-02-29T08:45:12'));
    expect(stamp('2024-02-29T08:45')).toBe(Date.parse('2024-02-29T08:45'));
    ['2026-02-29 10:00:00','2026-02-30 23:59:59','2026-01-31 24:00:00','2026-01-01','1','0000000000']
        .forEach(v => expect(stamp(v)).toBeNull());
    expect(groups([{ ...master, create_time:'2026-02-30 09:10:01' },
        { ...secondary, create_time:'2026-03-02 09:10:10' }]).count).toBe(0);
});
function groups(rows, rules=[rule], host='') {
    return buildAlarmGroups(rows, normalizeAlarmDetails(rows), {rules,sourceHost:''}, host,true);
}
test('checks catalog station when absent from the event, including ambiguous device IDs and manually verified single sites', () => {
    const rows = [master,secondary].map(row=>({...row,ServerCode:''}));
    const group = (devices,singleSite=false,source=rows)=>buildAlarmGroups(source,normalizeAlarmDetails(source),{rules:[rule],singleSite},'',true,{devices});
    const a = {id:'11',serverCode:'a'}, b = {id:'12',serverCode:'a'};
    expect(group([])).toMatchObject({count:0,unverified:true});
    expect(group([],true).count).toBe(1);
    expect(group([a,b]).count).toBe(1);
    expect(group([a,{...b,serverCode:'b'}],true).count).toBe(0);
    expect(group([a,{...b,ambiguousSite:true}],true).count).toBe(0);
    expect(group([a,b],true,[master,secondary]).count).toBe(0);
});
test('correlates by host, station, time, device and exact event. Preserves all rows and surfaces highest severity', () => {
    const rows = [secondary, raw(3,13,'Battery mode',2), raw(4,12,'Input failed',17),
        raw(5,13,'Battery mode',3,4,{ ServerCode:'other' }),
        raw(6,12,'Input failed',4,4,{ __sourceHost:'remote' }),
        raw(7,12,'Input failed again',5), raw(8,14,'Input failed',2),
        raw(9,12,'Input failed',0), master];
    const before = JSON.stringify(rows);
    const result = groups(rows);
    expect(result.count).toBe(1);
    expect(result.groups[0].raw).toBe(master);
    expect(result.groups[0].highest.level).toBe('5');
    expect(result.groups[0].children.map(c=>c.raw.id)).toEqual([3,2]);
    expect(result.groups[0].children[0].rule.advice).toBe('Review panel');
    expect(result.groups.reduce((sum,r)=>sum+1+r.children.length,0)).toBe(9);
    expect(JSON.stringify(rows)).toBe(before);
    expect(groups(rows,[rule],'remote').locked).toBe(true);
});
test('no collapse with competing rules, missing main, late main, closed alarms or uncertain times', () => {
    expect(groups([master,secondary],[rule,rule]).count).toBe(0);
    expect(groups([master,raw(12,11,'Breaker off',3),secondary]).groups.length).toBe(3);
    expect(groups([secondary]).groups[0].raw).toBe(secondary);
    expect(groups([{...master, AlarmStatus:0},secondary]).count).toBe(0);
    expect(groups([master,{...secondary,create_time:'bad'}]).count).toBe(0);
    expect(groups([{...master,ServerCode:'srv',SiteId:1},{...secondary,ServerCode:'srv',SiteId:2}]).count).toBe(0);
    expect(eventTime({ update_time:'2026-01-01 12:23:45' })).toBe(null);
    expect(eventTime({...master,TextMessage:'1,2,3,4,10\u670808\u65e5 09:10:02'})).toBe(Date.parse('2026-10-08T09:10:02'));
});
