import {cabinetId, normalizeCabinetConfig} from './cabinetAssets';

export const validateCabinetElements = elements => {
    const records = [], bindings = new Map();
    (Array.isArray(elements) ? elements : []).forEach((element, index) => {
        const module = element && element.moduleJson;
        if (!module || !Array.isArray(module.children) || !module.children.some(child => child && child.className === 'cabinetAssets')) return;
        const raw = module.attrs && module.attrs.cabinetAssets;
        const config = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        const binding = cabinetId(config.cabinetId);
        const normalized = normalizeCabinetConfig(config, { migrateLegacyScale: false });
        const invalidConfig = (raw != null && raw !== config) || ['thresholds', 'colors', 'refreshSeconds', 'appearance', 'compact', 'showCapacity', 'showLocation']
            .some(key => Object.prototype.hasOwnProperty.call(config, key) && JSON.stringify(config[key]) !== JSON.stringify(normalized[key]));
        records.push({elementId: element.id == null ? '' : String(element.id).trim(), index, binding, invalidConfig, hasBinding: config.cabinetId != null && config.cabinetId !== '' && !(typeof config.cabinetId === 'string' && !config.cabinetId.trim())});
        if (binding) bindings.set(binding, (bindings.get(binding) || 0) + 1);
    });
    const findings = [];
    records.forEach(record => {
        const add = code => findings.push({code, severity: 'warning', elementId: record.elementId, index: record.index});
        if (!record.binding) add(record.hasBinding ? 'invalid-cabinet-binding' : 'missing-cabinet-binding');
        else if (bindings.get(record.binding) > 1) add('duplicate-cabinet-binding');
        if (record.invalidConfig) add('invalid-cabinet-config');
    });
    return findings;
};
