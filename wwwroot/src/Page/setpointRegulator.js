import { normalizeDataSourceHost } from '../Assets/dataSource';

const text = value => value === undefined || value === null ? '' : String(value);
const regulatorKind = kind => kind === 'humidity' ? 'humidity' : 'temperature';
const binding = value => value && typeof value === 'object' && typeof value.name === 'string' && value.name.trim()
    ? { name: value.name, cmdtype: text(value.cmdtype) } : null;
const passwordCredential = value => {
    if (value === undefined || value === null) return null;
    if (value && typeof value === 'object' && !Array.isArray(value)
        && value.algorithm === 'bcrypt' && typeof value.hash === 'string') {
        return { algorithm: 'bcrypt', hash: value.hash };
    }
    // Malformed protected configurations must still require verification.
    return { algorithm: 'invalid', hash: '' };
};

export const regulatorNumber = value => {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    const raw = String(value).trim();
    if (!/^[+-]?(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(raw)) return null;
    const result = Number(raw);
    return Number.isFinite(result) ? result : null;
};

export const createRegulatorConfig = kind => {
    const normalizedKind = regulatorKind(kind);
    return {
        kind: normalizedKind, title: '', sourceHost: '', deviceId: '', deviceName: '',
        valueBinding: null, stateBinding: null, showState: true, onValue: '1', offValue: '0',
        tiers: Array.from({ length: normalizedKind === 'humidity' ? 9 : 13 }, (_, index) => ({
            value: normalizedKind === 'humidity' ? 40 + index * 5 : 16 + index, command: '', label: '',
        })), confirm: true, password: null,
    };
};

export const normalizeRegulatorConfig = (value, kind) => {
    const defaults = createRegulatorConfig(kind);
    const input = value && typeof value === 'object' ? value : {};
    const seen = new Set();
    const tiers = (Array.isArray(input.tiers) ? input.tiers : defaults.tiers).reduce((result, tier) => {
        const number = regulatorNumber(tier && tier.value);
        if (number === null || seen.has(number) || (defaults.kind === 'humidity' && (number < 0 || number > 100))) return result;
        seen.add(number);
        const commandId = typeof tier.commandId === 'string' || (typeof tier.commandId === 'number' && Number.isFinite(tier.commandId)) ? String(tier.commandId) : '';
        result.push({ value: number, command: typeof tier.command === 'string' ? tier.command : '', label: text(tier.label),
            ...(commandId ? { commandId } : {}) });
        return result;
    }, []).sort((left, right) => left.value - right.value).slice(0, 200);
    return {
        kind: defaults.kind, title: text(input.title), sourceHost: normalizeDataSourceHost(input.sourceHost),
        deviceId: text(input.deviceId), deviceName: text(input.deviceName),
        valueBinding: binding(input.valueBinding), stateBinding: binding(input.stateBinding),
        showState: input.showState !== false, onValue: input.onValue === undefined ? '1' : text(input.onValue),
        offValue: input.offValue === undefined ? '0' : text(input.offValue), tiers, confirm: input.confirm !== false,
        password: passwordCredential(input.password),
    };
};

export const getRegulatorTarget = (config, current, direction) => {
    const number = regulatorNumber(current);
    if (number === null || !config || !Array.isArray(config.tiers) || !['up', 'down'].includes(direction)) return null;
    return config.tiers.reduce((nearest, tier) => {
        const candidate = regulatorNumber(tier && tier.value);
        if (candidate === null || (direction === 'up' ? candidate <= number : candidate >= number)) return nearest;
        return !nearest || (direction === 'up' ? candidate < Number(nearest.value) : candidate > Number(nearest.value)) ? tier : nearest;
    }, null);
};
