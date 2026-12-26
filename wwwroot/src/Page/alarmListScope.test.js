import { expandAlarmAreaIds, filterAlarmListRows, hasBindingLiveAlarm, normalizeAlarmListScope, selectAlarmDevices } from './alarmListScope';
import { collectPreviewDataSourceGroups, groupPreviewSourcesByDataSource } from '../Assets/dataSource';
import { applyGlobalDataSourceToShapes } from '../Assets/globalDataSource';

const areas = [{ id: '1', parentId: '0', name: 'Building' }, { id: '2', parentId: '1', name: 'Room A' }, { id: '3', parentId: '2', name: 'Cabinet' }, { id: '4', parentId: '0', name: 'Room B' }];
const devices = [{ id: '11', name: 'UPS', areaId: '2' }, { id: '12', name: 'AC', areaId: '3' }, { id: '21', name: 'Sensor', areaId: '4' }];
const rows = [{ id: 'a', DevId: 11 }, { id: 'b', DevID: '12' }, { id: 'c', DeviceId: '21' }, { id: 'd', AreaId: '4' }, { id: 'unknown' }];

test('keeps all alarms by default and filters selected devices using stable ids', () => {
    expect(filterAlarmListRows(rows, {}, { areas, devices })).toEqual(rows);
    expect(filterAlarmListRows(rows, { deviceIds: ['11', '21'] }, { areas, devices })).toEqual([rows[0], rows[2]]);
    expect(filterAlarmListRows(rows, { deviceIds: ['missing'] }, { areas, devices })).toEqual([]);
});

test('includes descendant areas, links device options and intersects area/device criteria', () => {
    expect(expandAlarmAreaIds(['1'], areas).sort()).toEqual(['1', '2', '3']);
    expect(selectAlarmDevices(devices, ['1'], areas)).toEqual(devices.slice(0, 2));
    expect(filterAlarmListRows(rows, { areaIds: ['1'] }, { areas, devices })).toEqual(rows.slice(0, 2));
    expect(filterAlarmListRows(rows, { areaIds: ['1'], deviceIds: ['12', '21'] }, { areas, devices })).toEqual([rows[1]]);
    expect(filterAlarmListRows(rows, { areaIds: ['1', '4'] }, { areas, devices })).toEqual(rows.slice(0, 4));
});

test('uses alarm area fields when a device is absent and never broadens unresolved filters', () => {
    expect(filterAlarmListRows(rows, { areaIds: ['4'] }, { areas: [], devices: [] })).toEqual([rows[3]]);
    expect(filterAlarmListRows(rows, { areaIds: ['missing'] }, { areas, devices })).toEqual([]);
    expect(filterAlarmListRows(rows, { areaIds: ['1'] }, { areas: [], devices: [] })).toEqual([]);
    const moved = devices.map(device => device.id === '11' ? { ...device, areaId: '4' } : device);
    expect(filterAlarmListRows(rows, { areaIds: ['1'] }, { areas, devices: moved })).toEqual([rows[1]]);
});

test('normalizes ids, handles hierarchy cycles and leaves shared alarm/catalog arrays intact', () => {
    expect(normalizeAlarmListScope({ areaIds: [1, '1', null, ''], deviceIds: ['12', 12, {}] })).toMatchObject({ areaIds: ['1'], deviceIds: ['12'] });
    const cyclic = [{ id: '1', parentId: '2' }, { id: '2', parentId: '1' }];
    expect(expandAlarmAreaIds(['1'], cyclic).sort()).toEqual(['1', '2']);
    const original = JSON.stringify({ rows, areas, devices });
    filterAlarmListRows(rows, { areaIds: ['1'] }, { areas, devices });
    filterAlarmListRows(rows, { deviceIds: ['21'] }, { areas, devices });
    expect(JSON.stringify({ rows, areas, devices })).toBe(original);
});

test('registers an alarm-only remote source and applies the global source override without mutating the saved scope', () => {
    const shape = { id: 'alarm', moduleJson: { attrs: { alarmListFilter: { areaIds: ['1'], deviceIds: ['11'], sourceHost: '192.168.0.22' } }, children: [{ className: 'alarmList', attrs: {} }] } };
    expect(collectPreviewDataSourceGroups([shape])['192.168.0.22:8086']).toBeDefined();
    expect(groupPreviewSourcesByDataSource([shape])['192.168.0.22:8086']).toEqual([shape]);
    const overridden = applyGlobalDataSourceToShapes([shape], '192.168.0.23');
    expect(overridden[0].moduleJson.attrs.alarmListFilter).toMatchObject({ areaIds: ['1'], deviceIds: ['11'], sourceHost: '192.168.0.23:8086' });
    expect(shape.moduleJson.attrs.alarmListFilter.sourceHost).toBe('192.168.0.22');
});

test('hasBindingLiveAlarm matches linked DCIM live alarms strictly by device id and metric/event identity', () => {
    const liveAlarms = {
        data: [
            { DevId: '17', AlarmName: 'QF24 Fault', TypeName: '', TextMessage: '[Srv]Zone,PDU2,QF24 Fault,Minor,12-24 15:52:26' },
            { DevId: '1', AlarmName: 'Fan1 Speed Low', TypeName: 'Low', TextMessage: '[Srv]Zone,AC1,Fan1 SpeedLow,Low,12-25 12:00:00', NotifyModeID: '901' },
        ],
    };
    expect(hasBindingLiveAlarm({ key: '17', name: 'QF24 Fault' }, liveAlarms)).toBe(true);
    expect(hasBindingLiveAlarm({ key: '16', name: 'QF24 Fault' }, liveAlarms)).toBe(false);
    expect(hasBindingLiveAlarm({ key: '1', name: 'Fan1 Speed' }, liveAlarms)).toBe(true);
    expect(hasBindingLiveAlarm({ key: '1', name: 'Fan2 Speed' }, liveAlarms)).toBe(false);
    expect(hasBindingLiveAlarm({ eventskey: '901', eventsdevkey: '1', name: 'Any' }, liveAlarms)).toBe(true);
    expect(hasBindingLiveAlarm({ key: '1', name: 'Fan1 Speed' }, { data: [] })).toBe(false);
});
