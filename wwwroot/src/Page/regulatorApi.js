import httpsend from '../Assets/httpsend';
import { normalizeDataSourceHost } from '../Assets/dataSource';
import { loadDetailRows } from './dataDetails';

const requestDefault = (host, route, payload) => httpsend.getDataFrom(host, route, payload);
const number = value => typeof value === 'number' && Number.isFinite(value) ? value
    : typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim()) ? Number(value) : null;
const sameBinding = (row, binding) => binding && row.name === binding.name && String(row.cmdtype || '') === String(binding.cmdtype || '');

export async function loadRegulatorSnapshot(config, request = requestDefault) {
    if (!config.deviceId) return { value: null, state: '', updatedAt: null, online: 'unknown', partial: true };
    const result = await loadDetailRows('devices', { id: config.deviceId, sourceHost: config.sourceHost }, request);
    const value = result.rows.find(row => sameBinding(row, config.valueBinding));
    const state = result.rows.find(row => sameBinding(row, config.stateBinding));
    const summary = result.deviceSummaries.find(item => item.id === String(config.deviceId));
    const rawValue = value && number(value.rawValue);
    return { value: value ? (rawValue === null ? number(value.value) : rawValue) : null,
        state: state && state.rawValue !== undefined && state.rawValue !== null ? String(state.rawValue) : '',
        stateUpdatedAt: state && state.updatedAt,
        commands: summary ? summary.commands : [],
        updatedAt: value && value.updatedAt, online: summary ? summary.online : 'unknown', partial: result.partial };
}

export const isRegulatorReadingValid = (snapshot, now = Date.now()) => Boolean(snapshot)
    && !snapshot.partial && snapshot.online === 'online' && Number.isFinite(snapshot.value)
    && Number.isFinite(snapshot.updatedAt) && snapshot.updatedAt > 0
    && now - snapshot.updatedAt >= -5000 && now - snapshot.updatedAt <= 60000;

export async function submitRegulatorCommand(config, tier, request = requestDefault, options = {}) {
    const host = normalizeDataSourceHost(config.sourceHost);
    const current = options.isCurrent || (() => true);
    const checkCurrent = () => { if (!current()) throw new Error('regulator.cancelled'); };
    if (!config.deviceId || !tier || typeof tier.command !== 'string' || !tier.command.trim() || tier.command.length > 4096
        || !config.tiers.some(item => item.value === tier.value && item.command === tier.command)) throw new Error('regulator.invalidCommand');
    const call = async (source, route, payload) => {
        const response = await request(source, route, payload);
        if (!response || response.code !== 100) throw new Error('regulator.sendFailed');
        return response;
    };
    checkCurrent();
    const payload = { DevID: String(config.deviceId), Command: tier.command, RecvData: '', SendState: '0' };
    if (options.useSlaveId) {
        const detail = await call(host, 'GetDeviceDetailKey', { id: config.deviceId });
        checkCurrent();
        const device = detail.data;
        if (!device || typeof device !== 'object' || Array.isArray(device)) throw new Error('regulator.sendFailed');
        if (device.SlaveID) {
            const servers = await call(host, 'GetServerListKey', { ComboBox: 'all' });
            checkCurrent();
            const server = Array.isArray(servers.data) && servers.data.find(item => String(item.ServerCode) === String(device.ServerCode));
            if (!server || !server.ServerIP) throw new Error('regulator.sendFailed');
            const serverHost = normalizeDataSourceHost(server.ServerIP);
            if (!serverHost) throw new Error('regulator.sendFailed');
            checkCurrent();
            await call(serverHost, 'CreateDeviceCommandSendKey', { DevID: String(device.SlaveID), Command: tier.command });
            // Recording an accepted slave command is an audit write, not a second device command.
            payload.RecvData = 'Accepted by slave server'; payload.SendState = '1';
            try { await call(host, 'CreateDeviceCommandSendKey', payload); }
            catch (error) { throw new Error('regulator.recordFailed'); }
            return;
        }
    }
    checkCurrent();
    await call(host, 'CreateDeviceCommandSendKey', payload);
}
