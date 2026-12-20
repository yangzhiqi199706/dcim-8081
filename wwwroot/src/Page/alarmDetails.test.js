import { normalizeAlarmDetails, filterAlarmDetails, createAlarmDetailsCsv } from './alarmDetails';
import { setLocale, t } from '../i18n';

afterEach(() => setLocale('zh-CN'));
test('resolves catalog names, five levels, missing fields and numeric zero without mutating payloads', () => {
    const raw = { DevID: 11, AlarmLevel: 5, TypeName: 'Power alarm', AlarmValue: 0, Threshold: 0, TextMessage: 'Full\nmessage' };
    const before = JSON.stringify(raw);
    const [row] = normalizeAlarmDetails([null, raw], { devices: [{ id: '11', name: 'UPS', areaId: '2' }], areas: [{ id: '2', name: 'Room' }] });
    expect(row).toMatchObject({ deviceName: 'UPS', areaName: 'Room', level: '5', levelName: t('auto.k0606'), value: '0', threshold: '0', time: '', content: 'Full\nmessage' });
    expect(JSON.stringify(raw)).toBe(before); expect(normalizeAlarmDetails(null)).toEqual([]);
});

test('matches all search words across fields and combines device and severity filters', () => {
    const rows = normalizeAlarmDetails([{ DevId: '11', DevName: 'UPS', AreaName: 'Room A', AlarmName: 'Power', AlarmLevel: '4', TextMessage: 'input high' }]);
    expect(filterAlarmDetails(rows, { query: 'UPS INPUT', level: '4', deviceId: '11' })).toHaveLength(1);
    expect(filterAlarmDetails(rows, { query: 'UPS missing' })).toHaveLength(0);
    expect(filterAlarmDetails(rows, { level: '2' })).toHaveLength(0);
    expect(filterAlarmDetails(rows, { deviceId: '21' })).toHaveLength(0);
});

test('exports full messages with escaped CSV formulas, quotes, commas and newlines', () => {
    const rows = normalizeAlarmDetails([{ DevId: '11', AlarmName: '=SUM(A1)', TextMessage: 'line,"quoted"\nnext' }]);
    const csv = createAlarmDetailsCsv(rows);
    expect(csv.charCodeAt(0)).toBe(0xfeff); expect(csv).toContain("'=SUM(A1)");
    expect(csv).toContain('"line,""quoted""\nnext"');
});

test('localizes severity and exported headers in English', () => {
    setLocale('en-US');
    const rows = normalizeAlarmDetails([{ AlarmLevel: '5', TypeName: 'Power alarm' }]);
    expect(rows[0].levelName).toBe(t('auto.k0606'));
    expect(createAlarmDetailsCsv(rows)).toContain('Alarm device,Alarm name,Severity,Area,Triggered at');
});

test('keeps the compact alarm name consistent when a manual refresh returns raw messages', () => {
    const [row] = normalizeAlarmDetails([{ DevId: '11', TypeName: 'Voltage', TextMessage: 'UPS,Power,Input voltage high,Full condition', update_time: 'now' }]);
    expect(row.name).toBe('Input voltage high'); expect(row.content).toBe('UPS,Power,Input voltage high,Full condition');
});
