import httpsend from '../Assets/httpsend';
import { normalizeDataSourceHost } from '../Assets/dataSource';

const field = (row, keys) => keys.map(key => row && row[key]).find(value =>
    (typeof value === 'string' || typeof value === 'number') && String(value).trim() !== '');
const text = value => value === undefined || value === null ? '' : String(value);
const normalizeAreas = rows => {
    const result = new Map(), visited = new Set();
    const visit = (items, parent = '') => (Array.isArray(items) ? items : []).forEach(row => {
        if (!row || typeof row !== 'object' || visited.has(row)) return;
        visited.add(row);
        const id = text(field(row, ['id', 'AreaId', 'AreaID', 'value']));
        if (!id) return;
        result.set(id, { id, parentId: text(field(row, ['AreaParentId', 'parentId', 'ParentId', 'pid'])) || parent,
            name: text(field(row, ['AreaName', 'name', 'label', 'title'])) || id });
        visit(row.children, id);
    });
    visit(rows);
    return Array.from(result.values());
};
const normalizeDevices = rows => {
    const devices = new Map();
    rows.filter(Boolean).forEach(row => {
        const id = text(field(row, ['id', 'DeviceId', 'DevId', 'value']));
        if (!id) return;
        const serverCode = text(field(row, ['ServerCode','serverCode','ServerId','ServerID'])).trim();
        const siteId = text(field(row, ['SiteId','SiteID','siteId','SiteCode'])).trim();
        const prior = devices.get(id);
        const ambiguous = prior && (prior.ambiguousSite || (prior.serverCode || '') !== serverCode || (prior.siteId || '') !== siteId);
        devices.set(id, { id, name: text(field(row, ['DeviceName', 'DevName', 'name', 'label'])) || id,
            areaId: text(field(row, ['AreaId', 'AreaID', 'areaId'])),
            ...(serverCode ? { serverCode } : {}), ...(siteId ? { siteId } : {}), ...(ambiguous ? { ambiguousSite:true } : {}) });
    });
    return Array.from(devices.values());
};

export const createAlarmCatalogLoader = (request, now = Date.now) => {
    const cache = new Map(), pending = new Map();
    return (sourceHost = '', { force = false } = {}) => {
        const host = normalizeDataSourceHost(sourceHost);
        if (pending.has(host)) return pending.get(host);
        const previous = cache.get(host);
        if (!force && previous && now() - previous.time < 30000) return Promise.resolve(previous.value);
        const load = route => Promise.resolve().then(() => request(host, route, { ComboBox: 'all' })).then(response => {
            if (!response || response.code !== 100 || !Array.isArray(response.data)) throw new Error('Invalid alarm catalog');
            return response.data;
        });
        const promise = Promise.allSettled([load('GetAreaListKey'), load('GetDeviceListKey')]).then(([areas, devices]) => {
            const areasLoaded = areas.status === 'fulfilled', devicesLoaded = devices.status === 'fulfilled';
            if (!areasLoaded && !devicesLoaded) throw new Error('Alarm catalog unavailable');
            const value = { areas: areasLoaded ? normalizeAreas(areas.value) : [],
                devices: devicesLoaded ? normalizeDevices(devices.value) : [],
                areasLoaded, devicesLoaded, partial: !areasLoaded || !devicesLoaded };
            if (!value.partial) cache.set(host, { time: now(), value });
            return value;
        }).finally(() => pending.delete(host));
        pending.set(host, promise);
        return promise;
    };
};

export const loadAlarmCatalog = createAlarmCatalogLoader((host, route, payload) => httpsend.getDataFrom(host, route, payload));
