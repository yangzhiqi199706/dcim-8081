import { energyDates, energyConfig, loadEnergy, rankEnergy } from './energy';
const now = '2026-01-02', before = '2026-01-01', last = '2025-01-02';
const dates = [[now],[before],[last]];
const meter = (id, a, b, extra) => ({ id, values: { [now]:a, [before]:b, [last]:12 }, ...extra });
const rank = (objects, options = {}) => rankEnergy({ dates, objects }, energyConfig({ids:objects.map(m=>m.id),...options}),1);

test('limits selection to 20 different valid meters', () => {
    expect(energyConfig({ids:['0','-2','1',1,2,'abc',null]}).ids).toEqual(['1','2']);
    expect(energyConfig({ids:Array.from({length:22},(_,i)=>i+1)}).ids).toHaveLength(20);
});
test('chooses complete days ending yesterday across calendar boundaries', () => {
    expect(energyDates('2026-01-03','last7')).toEqual({start:'2025-12-27',end:now,base:'2025-12-20',days:7});
    expect(energyDates('2024-03-01','yesterday').start).toBe('2024-02-29');
    expect(()=>energyDates('2026-02-29','last30')).toThrow();
});
test('ranks by excess kWh with a visible zero baseline', () => {
    const rows = rank([meter(1,125,120),meter(2,90,60),meter(3,10,0),meter(4,20,25)]);
    expect(rows.map(r=>r.id)).toEqual(['2','3','1','4']);
    expect(rows[0].rate).toBe(50);
    expect(rows[1].rate).toBeNull();
    expect(rows[1].alert).toBe(true);
    expect(rows[2].alert).toBe(false);
    expect(rows[3].delta).toBe(-5);
    expect(rank([meter(4,24,25)],{baseline:'yearAgo'})[0].rate).toBe(100);
});
test('never fills missed days or rollover with zero', () => {
    const rows = rank([meter(1,100,''),meter(2,-1,10),meter(3,'invalid',0),meter(4,5,5),
        meter(5,50,40,{blocked:{1:true}}),meter(6,22,12,{excluded:{[before]:3}}),meter(7,5,6,{blockedPairs:{1:[true]}})]);
    expect(rows[0].id).toBe('4');
    expect(rows.slice(1).every(r=>r.delta === null && r.rate === null && !r.alert)).toBe(true);
    expect(rows[1].coverage).toBe(50);
    expect(rows.filter(r=>r.reason==='meterChanged')).toHaveLength(3);
});
test('rejects duplicate meters, missing leap days, mismatched periods and denied devices', () => {
    expect(rank([meter(1,1,2),meter(1,3,4)])[0].reason).toBe('absent');
    const config = energyConfig({ids:[1,2],baseline:'yearAgo'});
    const result = rankEnergy({dates:[['2024-02-29'],['2024-02-28'],[null]],objects:[meter(1,1,2)]},config,1);
    expect(result.map(r=>r.reason)).toEqual(['noMatchPeriod','absent']);
    expect(rankEnergy({dates:[[now],[now]],objects:[meter(1,2,1)]},energyConfig({ids:[1]}),1)[0].reason).toBe('noMatchPeriod');
});
test('only queries permitted ids with server calendar and drops stale responses', async () => {
    const send = jest.fn(async p => ({code:100,data:p.action ? {objects:[{id:1}],today:'2026-01-03'} :
        {dates,objects:[meter(1,2,1)]}}));
    const config = energyConfig({ids:[1,2]});
    const result = await loadEnergy(config,send,()=>true);
    expect(send.mock.calls[1][0]).toEqual({ids:'1',start:now,end:now,base:before});
    expect(result.rows[1].reason).toBe('absent');
    await expect(loadEnergy(config,send,()=>false)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(3);
});
