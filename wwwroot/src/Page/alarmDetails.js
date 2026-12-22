import { t } from '../i18n';
import { alarmDeviceId, alarmAreaId } from './alarmListScope';
import { createCsv } from './dataDetailsExport';

const field = (row, keys) => {
    const value = keys.map(key => row[key]).find(item => (typeof item === 'string' || typeof item === 'number') && String(item).trim() !== '');
    return value === undefined ? '' : String(value);
};
export const alarmDeviceName = (row, catalogName = '') => {
    const explicit = field(row, ['DeviceName', 'DevName', 'deviceName', 'devName']).trim();
    if (explicit) return explicit;
    const parts = field(row, ['TextMessage']).split(',');
    if (parts[2] && parts[2].trim()) return parts[1].trim();
    return catalogName || '';
};
export const alarmDetailsTableColumns = ['deviceName', 'name', 'levelName', 'areaName', 'time'];

export const normalizeAlarmDetails = (rows, catalog = {}) => {
    const devices = new Map((catalog.devices || []).map(device => [String(device.id), device]));
    const areas = new Map((catalog.areas || []).map(area => [String(area.id), area]));
    return (Array.isArray(rows) ? rows : []).filter(Boolean).map(row => {
        const deviceId = alarmDeviceId(row), device = devices.get(deviceId);
        const areaId = device ? String(device.areaId || '') : alarmAreaId(row);
        const rawLevel = field(row, ['AlarmLevel', 'alarmLevel', 'level']);
        const level = /^\d+$/.test(rawLevel) ? String(Math.min(5, Math.max(1, Number(rawLevel)))) : '';
        const message = field(row, ['TextMessage']);
        const name = field(row, ['AlarmName']) || message.split(',')[2] || field(row, ['TypeName', 'AlarmContent', 'TextMessage']);
        const time = field(row, ['AlarmTime', 'update_time', 'create_time']);
        return {
            key: field(row, ['id', 'AlarmId', 'AlarmID']) || JSON.stringify([deviceId, name, time, level]),
            deviceId, areaId, name, time, level,
            levelName: field(row, ['LevelName']) || (level ? t('auto.k060' + (Number(level) + 1)) : ''),
            deviceName: alarmDeviceName(row, device && device.name) || deviceId,
            areaName: field(row, ['AreaName']) || (areas.get(areaId) || {}).name || areaId,
            content: field(row, ['TextMessage', 'AlarmContent', 'AlarmName', 'TypeName']),
            value: field(row, ['AlarmValue', 'CurrentValue', 'Value']),
            threshold: field(row, ['Threshold', 'LimitValue', 'AlarmThreshold']),
            unit: field(row, ['Unit', 'unit']),
        };
    });
};
export const filterAlarmDetails = (rows, { level = '', deviceId = '', query = '' } = {}) => {
    const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    return rows.filter(row => (!level || row.level === level) && (!deviceId || row.deviceId === deviceId)
        && words.every(word => [row.name, row.content, row.deviceName, row.deviceId, row.areaName, row.levelName, row.time].join(' ').toLocaleLowerCase().includes(word)));
};
export const alarmDetailsColumns = [...alarmDetailsTableColumns, 'value', 'threshold', 'content'];
export const createAlarmDetailsCsv = rows => createCsv(
    [...alarmDetailsColumns, 'deviceId'].map(key => t(key === 'deviceName' ? 'alarmDetails.alarmDevice' : 'alarmDetails.' + key)),
    rows.map(row => [...alarmDetailsColumns, 'deviceId'].map(key => row[key]))
);
