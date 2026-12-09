import { cabinetId, cabinetText } from './cabinetAssets';

export const assetReportKind = kind => ['assetType', 'assetModel', 'assetWarranty'].includes(kind);
export const equipmentCapacityKind = kind => kind === 'cabinetPower' || kind === 'cabinetWeight';

const dayOf = value => {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(cabinetText(value));
    if (!match) return null;
    const day = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return new Date(day).toISOString().slice(0, 10) === match[0].slice(0, 10) ? day : null;
};

const localDate = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');

export const assetReportGroup = (kind, record, today) => {
    if (kind === 'assetModel') {
        const id = cabinetId(record.ModelId);
        return id ? { key: id, name: cabinetText(record.BrandModel) || id } : { key: 'unclassified', name: '' };
    }
    if (kind === 'assetWarranty') {
        const end = dayOf(record.WeiBaoEndTime);
        const days = end == null ? null : (end - dayOf(today)) / 86400000;
        const key = days == null ? 'unknownDate' : days < 0 ? 'expired' : days <= 30 ? 'dueMonth' : days <= 90 ? 'dueQuarter' : 'later';
        return { key, name: '' };
    }
    const id = cabinetId(record.AssetsTypeId);
    return { key: id || 'unclassified', name: cabinetText(record.AssetsTypeName) || id };
};

export const buildAssetAnalysisRows = (kind, rows, observedAt) => {
    const today = localDate(new Date(observedAt));
    const buckets = new Map();
    rows.forEach(record => {
        const { key, name } = assetReportGroup(kind, record, today);
        const group = buckets.get(key) || { key, name, detailKeys: [key], value: 0 };
        group.value += 1;
        buckets.set(key, group);
    });
    return [...buckets.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
};

export const assetGroupMatches = (kind, record, observedAt, keys) =>
    keys.has(assetReportGroup(kind, record, localDate(new Date(observedAt))).key);

const metricNumber = value => {
    const text = cabinetText(value);
    return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) ? Number(text) : null;
};

export const normalizeEquipmentCapacity = (kind, capacity) => {
    if (!capacity) return null;
    const suffix = kind === 'cabinetPower' ? 'Power' : 'Weight';
    const divisor = kind === 'cabinetPower' ? 1000 : 1;
    const rated = metricNumber(capacity['Rated' + suffix]);
    const used = metricNumber(capacity['Used' + suffix]);
    const reserved = metricNumber(capacity['PreUsed' + suffix]);
    if (rated === null || rated <= 0 || used === null || reserved === null) return null;
    return { total: rated / divisor, occupied: used / divisor, reserved: reserved / divisor,
        remaining: (rated - used - reserved) / divisor, rate: (used + reserved) / rated * 100 };
};
