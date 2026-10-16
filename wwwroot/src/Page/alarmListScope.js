const list = value => Array.isArray(value) ? value : [];
const id = value => (typeof value === 'string' || typeof value === 'number') ? String(value).trim() : '';
const ids = values => Array.from(new Set(list(values).map(id).filter(Boolean)));
const firstId = (record, keys) => keys.map(key => id(record && record[key])).find(Boolean) || '';

export const alarmDeviceId = row => firstId(row, ['DevId', 'DevID', 'DeviceId', 'DeviceID', 'deviceId', 'devId']);
export const alarmAreaId = row => firstId(row, ['AreaId', 'AreaID', 'areaId', 'areaID']);

export const normalizeAlarmListScope = value => ({
    ...(value && typeof value === 'object' ? value : {}),
    areaIds: ids(value && value.areaIds),
    deviceIds: ids(value && value.deviceIds),
});

export const expandAlarmAreaIds = (selected, areas) => {
    const result = new Set(ids(selected));
    const children = new Map();
    list(areas).forEach(area => {
        const parent = id(area.parentId);
        if (!children.has(parent)) children.set(parent, []);
        children.get(parent).push(id(area.id));
    });
    const queue = Array.from(result);
    for (let index = 0; index < queue.length; index += 1) {
        (children.get(queue[index]) || []).forEach(child => {
            if (child && !result.has(child)) { result.add(child); queue.push(child); }
        });
    }
    return Array.from(result);
};

export const selectAlarmDevices = (devices, areaIds, areas) => {
    const selected = ids(areaIds);
    if (!selected.length) return list(devices);
    const expanded = new Set(expandAlarmAreaIds(selected, areas));
    return list(devices).filter(device => expanded.has(id(device.areaId)));
};

export const filterAlarmListRows = (rows, value, catalog = {}) => {
    const scope = normalizeAlarmListScope(value);
    const selectedDevices = new Set(scope.deviceIds);
    const selectedAreas = new Set(expandAlarmAreaIds(scope.areaIds, catalog.areas));
    const deviceAreas = new Map(list(catalog.devices).map(device => [id(device.id), id(device.areaId)]));
    return list(rows).filter(Boolean).filter(row => {
        const device = alarmDeviceId(row);
        if (selectedDevices.size && !selectedDevices.has(device)) return false;
        const area = deviceAreas.has(device) ? deviceAreas.get(device) : alarmAreaId(row);
        return !selectedAreas.size || selectedAreas.has(area);
    });
};
