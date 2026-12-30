import { bindingHost, nestedBindings, indexSnapshots } from './bindingInventory';
export const HEALTH_STATUSES = ['available', 'missing', 'invalid', 'unavailable', 'unknown'];

const bindingRequirements = {
    thermal: [['devkey', 'commandId', 'cmdtype', 'name']],
    dataKey: [
        ['key', 'name', 'type', 'cmdtype', 'src'],
        ['parkey'],
    ],
    dataDevKey: [
        ['key', 'type', 'src'],
    ],
    dataParamsKey: [
        ['devkey', 'dev', 'name', 'type', 'cmdtype', 'src'],
        ['paramskey', 'name'],
    ],
    pageKey: [
        ['pagekey', 'name'],
    ],
    eventKey: [
        ['deveventskey', 'type', 'src'],
        ['eventsdevname', 'eventskey', 'name', 'eventsdevkey', 'src'],
    ],
};

const hasValue = (value) => value !== undefined && value !== null && String(value).trim() !== '';

const hasBindingValue = (binding, key) => binding[key] !== undefined
    && binding[key] !== null
    && String(binding[key]).trim() !== '';

const parsePayload = (value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
        return JSON.parse(value.replace(/'/g, '"'));
    } catch (error) {
        return null;
    }
};

const getDataPointAttributeCodes = (element) => {
    const attrs = element && element.moduleJson && element.moduleJson.attrs;
    const moduleAttr = attrs && attrs.moduleAttr;
    if (!Array.isArray(moduleAttr)) return [];

    return moduleAttr.reduce((codes, group) => {
        const contents = group && group.attrGroupContent;
        if (!Array.isArray(contents)) return codes;
        contents.forEach((attribute) => {
            if (attribute && attribute.attrType === 'hardwareInputNew' && hasValue(attribute.attrCode)
                && !codes.includes(attribute.attrCode)) {
                codes.push(attribute.attrCode);
            }
        });
        return codes;
    }, []);
};

const isValidBinding = (binding, attrCode) => {
    if (!binding || typeof binding !== 'object' || Array.isArray(binding)) return false;
    const alternatives = bindingRequirements[attrCode];
    if (!Array.isArray(alternatives)) return Object.keys(binding).some((key) => hasBindingValue(binding, key));
    return alternatives.some((requiredFields) => requiredFields.every((field) => hasBindingValue(binding, field)));
};

const getDevicePayloads = (device) => {
    const records = Array.isArray(device && device.DeviceLastDataArr)
        ? device.DeviceLastDataArr
        : (device && device.DeviceLastData ? [{ data: device.DeviceLastData }] : []);

    return records.map((record) => ({
        cmdType: record && (record.cmdType !== undefined ? record.cmdType : record.CmdType),
        values: parsePayload(record && (record.data !== undefined ? record.data : record.Data)),
    })).filter((record) => record.values && typeof record.values === 'object');
};

const getBindingDeviceId = (binding) => binding && (binding.key || binding.devkey || binding.deveventskey);

const isRemoteBinding = (binding) => typeof binding.src === 'string' && binding.src.indexOf('@') > -1;

const hasMatchingDataPoint = (device, binding) => {
    const dataPointName = String(binding.name || '').trim();
    const commandType = String(binding.cmdtype || '').trim();
    return getDevicePayloads(device).some((record) => {
        const commandMatches = !commandType || !hasValue(record.cmdType)
            || String(record.cmdType).trim() === commandType;
        return commandMatches && Object.prototype.hasOwnProperty.call(record.values, dataPointName);
    });
};

const getBindingHealth = (binding, attrCode, snapshots) => {
    const devicesById = snapshots.get(bindingHost(binding));
    if (!devicesById) return 'unknown';
    if (isRemoteBinding(binding)) return 'unknown';
    if (attrCode === 'pageKey' || attrCode === 'eventKey') return 'unknown';

    const deviceId = getBindingDeviceId(binding);
    if (!hasValue(deviceId)) return 'unknown';
    const device = devicesById.get(String(deviceId));
    if (!device) return 'unavailable';

    if (binding.commandId) {
        const records = Array.isArray(device.DeviceLastDataArr) ? device.DeviceLastDataArr : [];
        const commands = records.filter(row => row && (row.commandId != null || row.CommandId != null));
        if (!commands.length) return 'unknown';
        const matches = commands.filter(row => String(row.commandId != null ? row.commandId : row.CommandId) === String(binding.commandId));
        return hasMatchingDataPoint({ DeviceLastDataArr: matches }, binding) ? 'available' : 'unavailable';
    }
    if (attrCode === 'dataDevKey') return 'available';
    if ((attrCode === 'dataKey' || attrCode === 'dataParamsKey') && hasValue(binding.name)) {
        return hasMatchingDataPoint(device, binding) ? 'available' : 'unavailable';
    }
    return 'unknown';
};

const getBindingSummary = (bindingGroups) => {
    const names = bindingGroups.reduce((result, group) => result.concat(group.bindings), [])
        .map(binding => binding && binding.name && (bindingHost(binding) ? bindingHost(binding) + ' / ' : '') + binding.name)
        .filter(hasValue)
        .map((name) => String(name).trim());
    return [...new Set(names)].join(', ');
};

const getElementLabel = (element, bindingSummary, index) => {
    if (bindingSummary) return bindingSummary;
    const children = element && element.moduleJson && element.moduleJson.children;
    const firstChild = Array.isArray(children) ? children[0] : null;
    const attrs = firstChild && firstChild.attrs ? firstChild.attrs : {};
    const title = attrs.title || attrs.name;
    if (hasValue(title)) return String(title).trim();
    return `Element ${index + 1}`;
};

const getInitialCounts = () => HEALTH_STATUSES.reduce((counts, status) => ({
    ...counts,
    [status]: 0,
}), {});

export const getDataSourceHealthReport = (elements, devices) => {
    const snapshots = indexSnapshots(devices);
    const items = (Array.isArray(elements) ? elements : [])
        .map((element, index) => {
            if (!element || !element.moduleJson) return null;
            const attrs = element.moduleJson.attrs || {};
            const attrCodes = getDataPointAttributeCodes(element);
            const bindingGroups = attrCodes.map(attrCode => ({
                attrCode,
                bindings: Array.isArray(attrs[attrCode]) ? attrs[attrCode] : (Array.isArray(attrs.dataKey) ? attrs.dataKey : []),
            }));
            const child = (element.moduleJson.children || [])[0];
            if (!attrCodes.length && child && child.className === 'thermalMap' && Array.isArray(attrs.dataKey) && attrs.dataKey.length) {
                bindingGroups.push({ attrCode: 'thermal', bindings: attrs.dataKey });
            }
            const nested = nestedBindings(element);
            if (nested.length) bindingGroups.push({ attrCode: 'dataKey', bindings: nested });
            if (!bindingGroups.length) return null;
            const bindingSummary = getBindingSummary(bindingGroups);
            const isMissing = bindingGroups.some((group) => group.bindings.length === 0);
            const hasInvalidBinding = bindingGroups.some((group) => group.bindings
                .some((binding) => !isValidBinding(binding, group.attrCode)));
            const bindingStates = bindingGroups.reduce((states, group) => states.concat(group.bindings
                .map((binding) => getBindingHealth(binding, group.attrCode, snapshots))), []);
            let status = 'available';

            if (isMissing) status = 'missing';
            else if (hasInvalidBinding) status = 'invalid';
            else if (bindingStates.includes('unavailable')) status = 'unavailable';
            else if (bindingStates.includes('unknown')) status = 'unknown';

            return {
                elementId: element.id === undefined || element.id === null ? '' : String(element.id).trim(),
                index,
                label: getElementLabel(element, bindingSummary, index),
                bindingSummary,
                status,
            };
        }).filter(Boolean);

    const counts = items.reduce((result, item) => ({
        ...result,
        [item.status]: result[item.status] + 1,
    }), getInitialCounts());

    return { items, counts };
};

export default getDataSourceHealthReport;
