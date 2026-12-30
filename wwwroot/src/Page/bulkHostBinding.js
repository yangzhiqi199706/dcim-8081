import { normalizeDataSourceHost } from '../Assets/dataSource';

const normalizeHostBinding = binding => {
    if (!binding || binding.key == null || !String(binding.key).trim() ||
        binding.type == null || binding.src == null) return null;
    try {
        const sourceHost = normalizeDataSourceHost(binding.sourceHost || '');
        return {
            key: String(binding.key), type: String(binding.type), src: String(binding.src),
            ...(sourceHost ? { sourceHost } : {}),
        };
    } catch (error) {
        return null;
    }
};

export const parseHostBindingOption = (value, sourceHost = '') => {
    const match = String(value || '').match(/^([^&]+)&([^/]+)\/(.+)$/);
    return match ? normalizeHostBinding({ key: match[1], type: match[2], src: match[3], sourceHost }) : null;
};

const editable = shape => shape && shape.draggable !== false;
const getAttrs = shape => (shape && shape.moduleJson && shape.moduleJson.attrs) || {};
const records = shape => Array.isArray(getAttrs(shape).dataKey) ? getAttrs(shape).dataKey : [];
const deviceRecord = record => record && !record.parkey && !record.paramskey && !record.commandId
    && (record.key != null || record.devkey != null || record.name);

export const isHostBindingEditable = shape => {
    const { moduleAttr } = getAttrs(shape);
    return !!editable(shape) && Array.isArray(moduleAttr) && moduleAttr.some(group =>
        group && Array.isArray(group.attrGroupContent) && group.attrGroupContent.some(attr =>
            attr && attr.attrType === 'hardwareInputNew' &&
            (attr.attrCode === 'dataDevKey' || attr.attrCode === 'dataKey')
        )
    );
};

const selectedTargets = shapes => (Array.isArray(shapes) ? shapes : []).filter(editable);

export const getBatchHostBindingState = selectedShapes => {
    const shapes = selectedTargets(selectedShapes);
    if (!shapes.length || !shapes.every(isHostBindingEditable)) {
        return { available: false, binding: null, mixed: false };
    }
    let first;
    let mixed = false;
    shapes.forEach(shape => {
        // Custom parameters and commands are independent of the protocol device.
        const items = records(shape).filter(deviceRecord);
        (items.length ? items : [null]).forEach(item => {
            const binding = item && normalizeHostBinding({ ...item, key: item.key != null ? item.key : item.devkey });
            if (first === undefined) first = binding;
            if (first !== binding && (!first || !binding || first.key !== binding.key ||
                first.type !== binding.type || first.src !== binding.src || first.sourceHost !== binding.sourceHost)) {
                mixed = true;
            }
        });
    });
    return { available: true, binding: mixed ? null : first, mixed };
};

export const getBatchHostDataSourceState = selectedShapes => {
    const hosts = new Set();
    let invalid = false;
    selectedTargets(selectedShapes).forEach(shape => records(shape).filter(deviceRecord).forEach(item => {
        try {
            hosts.add(normalizeDataSourceHost(item.sourceHost || ''));
        } catch (error) {
            invalid = true;
        }
    }));
    if (invalid) return { sourceHost: '', mixed: true, invalid: true };
    return { sourceHost: hosts.size === 1 ? Array.from(hosts)[0] : '', mixed: hosts.size > 1 };
};

const replaceRecord = (item, host, deviceName) => {
    if (!deviceRecord(item)) return item;
    const next = { ...item, ...host };
    if (!host.sourceHost) delete next.sourceHost;
    if (item.devkey != null) {
        next.devkey = host.key;
        if (item.key == null) delete next.key;
    }
    if (deviceName) {
        ['dev', 'devName', 'deviceName'].forEach(field => {
            if (item[field] !== undefined) next[field] = deviceName;
        });
    }
    return Object.keys(item).length === Object.keys(next).length &&
        Object.keys(next).every(key => next[key] === item[key]) ? item : next;
};

// Change only device fields. A row binding can be declared as dataDevKey, too.
export const planHostBinding = (allShapes, selectedIds, binding) => {
    const host = normalizeHostBinding(binding);
    const ids = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    const result = { shapes: allShapes, changed: 0, points: 0 };
    if (!Array.isArray(allShapes) || !host || !ids.size) return result;
    const selected = allShapes.filter(s => isHostBindingEditable(s) && ids.has(s.id));
    if (getBatchHostDataSourceState(selected).mixed) return result;
    const targets = new Set(selected);
    const shapes = allShapes.map(shape => {
        if (!targets.has(shape)) return shape;
        const moduleJson = shape.moduleJson;
        const child = (moduleJson.children || [])[0];
        const items = records(shape);
        let dataKey;
        if (items.length) {
            dataKey = items.map(item => replaceRecord(item, host, binding.deviceName));
            const changed = dataKey.filter((item, i) => item !== items[i]).length;
            if (!changed) return shape;
            result.points += changed;
        } else {
            // Once a sensor has explicit rows there is no root-level default device.
            if (child && child.className === 'wetHtml' && child.attrs && Array.isArray(child.attrs.rows)) return shape;
            dataKey = [{ ...host }];
            result.points++;
        }
        result.changed++;
        return { ...shape, moduleJson: { ...moduleJson, attrs: { ...moduleJson.attrs, dataKey } } };
    });
    if (result.changed) result.shapes = shapes;
    return result;
};

export const applyHostBindingToSelection = (allShapes, selectedIds, binding) =>
    planHostBinding(allShapes, selectedIds, binding).shapes;
