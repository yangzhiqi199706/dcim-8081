import { integer, text } from './values';

export const nodeRoles = ['supply','breaker','junction','loadNode','transfer'];
export const branches = ['A','B'];
export function powerNodeConfig(input, id) {
    const src = input || {};
    const role = nodeRoles.includes(src.role) ? src.role : (src.role ? 'transfer' : 'loadNode');
    return {
        enabled: src.enabled === true, role, code: text(src.code == null ? id : src.code),
        ttl: integer(src.ttl, 120, 1, 86400), skew: integer(src.skew, 30, 0, 3600),
        feedback: src.feedback || {}, A: src.A || {}, B: src.B || {}
    };
}
export function powerLinkConfig(input) {
    const src = input || {};
    return {
        enabled: src.enabled === true, confirmed: src.confirmed === true,
        from: text(src.from), to: text(src.to), fromPort: text(src.fromPort),
        toPort: text(src.toPort), branch: branches.includes(src.branch) ? src.branch : ''
    };
}
export const powerSlots = role => role === 'loadNode' ? branches :
    ['supply','breaker'].includes(role) ? ['feedback'] : [];

export function powerBindings(config) {
    if (!config || !config.enabled) return [];
    return powerSlots(powerNodeConfig(config).role).map(key => config[key] && config[key].binding).filter(Boolean);
}

export function powerSamples(node, read) {
    const cfg = powerNodeConfig(node);
    const result = {};
    powerSlots(cfg.role).forEach(key => {
        const binding = cfg[key].binding;
        result[key] = binding ? read(binding, cfg.ttl) : { reason:'noBinding' };
    });
    return result;
}
