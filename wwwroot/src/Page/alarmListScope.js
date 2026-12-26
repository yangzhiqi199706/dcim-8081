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

export const getAlarmRowMetricName = (textMessage, typeName = '') => {
    if (typeof textMessage !== 'string') return '';
    const parts = textMessage.split(',');
    if (parts.length < 3) return '';
    const rawMetric = id(parts[2]);
    const cleanType = id(typeName);
    return cleanType ? rawMetric.replace(cleanType, '').trim() : rawMetric;
};

export const matchBindingLiveAlarm = (binding, row) => {
    if (!binding || typeof binding !== 'object' || !row || typeof row !== 'object') return false;
    const eventId = id(binding.eventskey);
    const devId = eventId
        ? id(binding.eventsdevkey || binding.deveventskey)
        : id(binding.deveventskey !== undefined
            ? binding.deveventskey
            : (binding.key !== undefined ? binding.key : binding.devkey));
    const reportedDevId = alarmDeviceId(row);
    if (!devId || !reportedDevId || devId !== reportedDevId) return false;

    const src = id(binding.src);
    if (src.includes('@')) {
        const parts = src.split('@');
        const serverIp = id(parts[0]);
        const slaveId = id(parts[parts.length - 1]);
        const rowSlave = id(row.SlaveID);
        const rowServer = id(row.ServerIP);
        if (slaveId && rowSlave && slaveId !== rowSlave) return false;
        if (serverIp && rowServer && serverIp !== rowServer) return false;
    }

    // Whole-device event binding without a specific event id or point name matches any active alarm on that device.
    if (!eventId && id(binding.deveventskey) && !id(binding.name)) return true;

    if (eventId) {
        const notifyId = id(row.NotifyModeID);
        if (notifyId && notifyId !== '0') return notifyId === eventId;
    }

    const pointName = id(binding.name);
    if (!pointName) return false;
    const typeName = id(row.TypeName);
    const alarmName = id(row.AlarmName);
    const alarmNameStripped = typeName ? alarmName.replace(typeName, '').trim() : alarmName;
    const msgMetric = getAlarmRowMetricName(row.TextMessage, typeName);
    return pointName === msgMetric || pointName === alarmName || alarmNameStripped === pointName;
};

export const hasBindingLiveAlarm = (bindings, alarmData) => {
    const rows = Array.isArray(alarmData)
        ? alarmData
        : (alarmData && Array.isArray(alarmData.data) ? alarmData.data : []);
    if (rows.length === 0) return false;
    const bindingList = (Array.isArray(bindings) ? bindings : [bindings])
        .filter(item => item && typeof item === 'object');
    if (bindingList.length === 0) return false;
    return bindingList.some(binding => rows.some(row => matchBindingLiveAlarm(binding, row)));
};
