import { buildDataSourceApiUrl } from '../Assets/dataSource';

export const DETAIL_FAVORITES_KEY = 'vibuilder_data_details_favorites_v1';
export const detailSourceHost = target => new URL(buildDataSourceApiUrl(target && target.sourceHost, '')).host;
export const detailFavoriteKey = target => {
    if (!target) return '';
    try {
        const host = detailSourceHost(target);
        if (target.kind === 'custom' && target.paramId != null && String(target.paramId)) {
            return JSON.stringify([host, 'custom', String(target.paramId)]);
        }
        if (target.kind === 'device' && target.deviceId != null && String(target.deviceId) && target.name) {
            return JSON.stringify([host, 'device', String(target.deviceId), String(target.cmdtype || ''), String(target.name)]);
        }
    } catch (error) { return ''; }
    return '';
};
const uniqueKeys = keys => Array.from(new Set(Array.isArray(keys) ? keys.filter(key => typeof key === 'string' && key) : []));
export const readDetailFavorites = storage => {
    try {
        const raw = (storage || window.localStorage).getItem(DETAIL_FAVORITES_KEY);
        const value = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(value)) return { keys: [], failed: true };
        return { keys: uniqueKeys(value), failed: false };
    } catch (error) { return { keys: [], failed: true }; }
};
export const writeDetailFavorites = (keys, storage) => {
    try {
        (storage || window.localStorage).setItem(DETAIL_FAVORITES_KEY, JSON.stringify(uniqueKeys(keys)));
        return true;
    } catch (error) { return false; }
};
