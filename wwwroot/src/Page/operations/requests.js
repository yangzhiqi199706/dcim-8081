// Loading a renderer does not require an HTTP client until a query is issued.
const client = () => {
    const module = require('../../Assets/httpsend');
    return module.default || module;
};

export const request = (host, route, params) => client().getDataFrom(host, route, params, { timeout: 20000, silentErrors: true });

// Energy history uses the current platform account. Never forward it to a point's remote host.
export const energySession = () => localStorage.getItem('token') || localStorage.getItem('wl') || '';
export const energyRequest = async params => {
    const token = energySession();
    if (!token) throw new Error('session');
    const response = await client().getData('GetEnergyHistoryKey',
        { ...params, kind: 'meter', token }, { timeout: 20000, silentErrors: true });
    if (energySession() !== token) throw new Error('session');
    return response;
};
