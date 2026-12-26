import { resolveI18nToken, t } from '../../i18n';
import {
    normalizeAlarmLightStripConfig,
    normalizeCommandControlConfig,
    normalizeRackAssetBinding,
    normalizeTelemetryBinding,
    normalizeThermalOverlayConfig,
    normalizeVideoMonitorConfig,
} from './telemetry';

export const MICRO_MODULE_3D_CLASS = 'microModule3D';
export const MICRO_MODULE_3D_SCHEMA_VERSION = 1;
export const DEFAULT_MODULE_FRAME = Object.freeze({ width: 960, height: 540 });

export const DEVICE_TYPES = Object.freeze(['it', 'cooling', 'power', 'blank']);
export const ROW_KEYS = Object.freeze(['A', 'B']);
export const ROW_MODES = Object.freeze(['double', 'single']);
export const SIDE_SCREEN_KINDS = Object.freeze([
    'none',
    'smallLandscape',
    'largeLandscape',
    'smallPortrait',
    'largePortrait',
]);
export const HEADER_SCREEN_KINDS = Object.freeze(['none', 'strip']);
export const COCKPIT_TOP_KINDS = Object.freeze([
    'assetKpi',
    'dcimKpi',
    'hybridKpi',
    'energyKpi',
    'alarmTicker',
    'moduleTitle',
    'none',
]);
export const COCKPIT_ASSET_SLOT_KINDS = Object.freeze([
    'asset:assetType',
    'asset:assetStatus',
    'asset:assetWarranty',
    'asset:assetModel',
    'asset:cabinetRank',
    'asset:columnCapacity',
    'asset:cabinetPower',
    'asset:cabinetWeight',
]);
export const COCKPIT_DCIM_SLOT_KINDS = Object.freeze([
    'dcim:customTelemetry',
    'dcim:alarmList',
    'dcim:coolingTelemetry',
    'dcim:powerTelemetry',
    'dcim:thermalProfile',
    'dcim:deviceStatus',
    'dcim:lightStripStatus',
]);
export const COCKPIT_ALL_SLOT_VALUES = Object.freeze([
    'none',
    ...COCKPIT_ASSET_SLOT_KINDS,
    ...COCKPIT_DCIM_SLOT_KINDS,
]);
export const COCKPIT_SLOT_KEYS = Object.freeze([
    'leftTop',
    'leftMid',
    'leftBottom',
    'rightTop',
    'rightMid',
    'rightBottom',
]);
export const COCKPIT_DEFAULT_SLOTS = Object.freeze({
    leftTop: 'asset:assetType',
    leftMid: 'asset:assetStatus',
    leftBottom: 'asset:assetWarranty',
    rightTop: 'asset:assetModel',
    rightMid: 'asset:cabinetRank',
    rightBottom: 'asset:columnCapacity',
});
export const COCKPIT_PRESETS = Object.freeze({
    asset: Object.freeze({
        topKind: 'assetKpi',
        showTop: true,
        showLeft: true,
        showRight: true,
        slots: COCKPIT_DEFAULT_SLOTS,
    }),
    dcim: Object.freeze({
        topKind: 'dcimKpi',
        showTop: true,
        showLeft: true,
        showRight: true,
        slots: Object.freeze({
            leftTop: 'dcim:alarmList',
            leftMid: 'dcim:coolingTelemetry',
            leftBottom: 'dcim:powerTelemetry',
            rightTop: 'dcim:thermalProfile',
            rightMid: 'dcim:deviceStatus',
            rightBottom: 'dcim:lightStripStatus',
        }),
    }),
    hybrid: Object.freeze({
        topKind: 'dcimKpi',
        showTop: true,
        showLeft: true,
        showRight: true,
        slots: Object.freeze({
            leftTop: 'dcim:alarmList',
            leftMid: 'dcim:coolingTelemetry',
            leftBottom: 'dcim:powerTelemetry',
            rightTop: 'asset:assetType',
            rightMid: 'asset:cabinetRank',
            rightBottom: 'asset:columnCapacity',
        }),
    }),
    topOnly: Object.freeze({
        topKind: 'assetKpi',
        showTop: true,
        showLeft: false,
        showRight: false,
        slots: COCKPIT_DEFAULT_SLOTS,
    }),
});

const normalizeCockpitPointBinding = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { label: '', deviceId: '', deviceName: '', pointKey: '', pointLabel: '', unit: '' };
    }
    return {
        label: String(raw.label || '').trim().slice(0, 48),
        deviceId: String(raw.deviceId || '').trim().slice(0, 64),
        deviceName: String(raw.deviceName || '').trim().slice(0, 120),
        pointKey: String(raw.pointKey || '').trim().slice(0, 120),
        pointLabel: String(raw.pointLabel || '').trim().slice(0, 120),
        unit: String(raw.unit || '').trim().slice(0, 24),
    };
};

export const normalizeAssetOverlayConfig = (raw) => {
    const rawObj = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : null;
    const rawSlots = (rawObj && rawObj.slots && typeof rawObj.slots === 'object' && !Array.isArray(rawObj.slots))
        ? rawObj.slots
        : {};
    const slots = {};
    COCKPIT_SLOT_KEYS.forEach((key) => {
        const candidate = rawSlots[key];
        slots[key] = COCKPIT_ALL_SLOT_VALUES.includes(candidate) ? candidate : COCKPIT_DEFAULT_SLOTS[key];
    });
    const rawTopKind = rawObj && rawObj.topKind;
    const topKind = COCKPIT_TOP_KINDS.includes(rawTopKind)
        ? rawTopKind
        : (rawObj && rawObj.showTop === false ? 'none' : 'assetKpi');
    const rawTopBindings = (rawObj && Array.isArray(rawObj.topBindings)) ? rawObj.topBindings : [];
    const topBindings = [0, 1, 2, 3].map((idx) => normalizeCockpitPointBinding(rawTopBindings[idx]));
    const rawSlotConfigs = (rawObj && rawObj.slotConfigs && typeof rawObj.slotConfigs === 'object' && !Array.isArray(rawObj.slotConfigs))
        ? rawObj.slotConfigs
        : {};
    const slotConfigs = {};
    COCKPIT_SLOT_KEYS.forEach((key) => {
        const sc = rawSlotConfigs[key];
        if (sc && typeof sc === 'object' && !Array.isArray(sc)) {
            const list = Array.isArray(sc.bindings) ? sc.bindings.slice(0, 8).map(normalizeCockpitPointBinding) : [];
            const title = String(sc.title || '').trim().slice(0, 48);
            if (title || list.some((b) => b.deviceId || b.pointKey || b.label)) {
                slotConfigs[key] = { title, bindings: list };
            }
        }
    });
    return {
        enabled: Boolean(rawObj && rawObj.enabled),
        defaultHidden: Boolean(rawObj && rawObj.defaultHidden),
        showTop: rawObj ? (rawObj.showTop !== false && topKind !== 'none') : true,
        showLeft: rawObj ? rawObj.showLeft !== false : true,
        showRight: rawObj ? rawObj.showRight !== false : true,
        topKind,
        slots,
        topBindings,
        slotConfigs,
    };
};

export const BACKGROUND_MODES = Object.freeze(['light', 'darkBlue', 'transparent']);
export const ROTATE_DIRECTIONS = Object.freeze(['cw', 'ccw']);

export const HEADER_BEAM_HEIGHT_MM = 240;
export const DEFAULT_CABINET_HEIGHT_MM = 2100;
export const DEFAULT_CABINET_DEPTH_MM = 1100;
export const DEFAULT_AISLE_WIDTH_MM = 1280;

export const SIDE_SCREEN_PRESETS = Object.freeze({
    smallLandscape: Object.freeze({ widthMm: 640, heightMm: 360, offsetXMm: 0, offsetYMm: 340 }),
    largeLandscape: Object.freeze({ widthMm: 920, heightMm: 520, offsetXMm: 0, offsetYMm: 180 }),
    smallPortrait: Object.freeze({ widthMm: 480, heightMm: 860, offsetXMm: 0, offsetYMm: 0 }),
    largePortrait: Object.freeze({ widthMm: 620, heightMm: 1450, offsetXMm: 0, offsetYMm: 0 }),
});

let uidCounter = 0;

export const deepClone = (value) => {
    if (value === undefined || value === null || typeof value !== 'object') {
        return value;
    }
    return JSON.parse(JSON.stringify(value));
};

export const generateDeviceUid = (prefix = 'd') => {
    uidCounter += 1;
    const stamp = Date.now().toString(36);
    const seq = uidCounter.toString(36);
    const rand = Math.random().toString(36).slice(2, 6);
    return `${prefix}-${stamp}-${seq}-${rand}`;
};

const resolveLabelText = (rawText, fallbackKey = 'microModule3D.defaultModuleName') => {
    if (typeof rawText === 'string' && rawText.trim() !== '') {
        return resolveI18nToken(rawText);
    }
    return t(fallbackKey);
};

export const createStandardSample01Rows = () => ({
    A: [
        { uid: 'd-a-pdu', code: 'A-PDU', type: 'power', widthMm: 600, depthMm: 1100, heightMm: 2100 },
        { uid: 'd-a01', code: 'A01', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-a02', code: 'A02', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-a-ac', code: 'A-AC', type: 'cooling', widthMm: 300, depthMm: 1100, heightMm: 2100 },
        { uid: 'd-a03', code: 'A03', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-a04', code: 'A04', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-a05', code: 'A05', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-a06', code: 'A06', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
    ],
    B: [
        { uid: 'd-b01', code: 'B01', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-b02', code: 'B02', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-b03', code: 'B03', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-b-ac', code: 'B-AC', type: 'cooling', widthMm: 300, depthMm: 1100, heightMm: 2100 },
        { uid: 'd-b04', code: 'B04', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-b05', code: 'B05', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-b06', code: 'B06', type: 'it', widthMm: 600, depthMm: 1100, heightMm: 2100, uCapacity: 42 },
        { uid: 'd-b-pdu', code: 'B-PDU', type: 'power', widthMm: 600, depthMm: 1100, heightMm: 2100 },
    ],
});

export const createDefaultMicroModule3DConfig = ({ freshUids = false, useI18nTokens = false } = {}) => {
    const defaultLabel = useI18nTokens
        ? '__i18n__.microModule3D.defaultModuleName'
        : t('microModule3D.defaultModuleName');
    const base = {
        schemaVersion: MICRO_MODULE_3D_SCHEMA_VERSION,
        name: defaultLabel,
        rowMode: 'double',
        aisleWidthMm: DEFAULT_AISLE_WIDTH_MM,
        rows: createStandardSample01Rows(),
        ends: {
            front: {
                left: { kind: 'smallLandscape', widthMm: 640, heightMm: 360, offsetXMm: 0, offsetYMm: 340 },
                right: { kind: 'largePortrait', widthMm: 620, heightMm: 1450, offsetXMm: 0, offsetYMm: 0 },
                header: { kind: 'strip', widthMm: 1160, heightMm: 180, offsetXMm: 0, offsetYMm: 0, text: defaultLabel },
            },
            rear: {
                left: { kind: 'none' },
                right: { kind: 'none' },
                header: { kind: 'none' },
            },
        },
        appearance: {
            roof: true,
            trays: true,
            labels: true,
            background: 'light',
        },
        view: {
            azimuthDeg: 40,
            elevationDeg: 20,
            zoom: 1,
            autoRotate: true,
            direction: 'cw',
            speedDegPerSec: 6,
            resumeDelayMs: 5000,
        },
    };
    return freshUids ? rekeyMicroModule3DConfig(base) : base;
};

export const isUnknownHigherSchemaVersion = (rawConfig) => {
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
        return false;
    }
    const ver = rawConfig.schemaVersion;
    return typeof ver === 'number' && Number.isFinite(ver) && ver > MICRO_MODULE_3D_SCHEMA_VERSION;
};

const prepareStoredSlot = (slotRaw) => {
    if (!slotRaw || typeof slotRaw !== 'object' || Array.isArray(slotRaw)) {
        return { kind: 'none' };
    }
    const cloned = deepClone(slotRaw);
    if (typeof cloned.text === 'string') {
        cloned.text = resolveI18nToken(cloned.text);
    }
    if (!cloned.kind) {
        cloned.kind = '';
    }
    return cloned;
};

export const normalizeEndLogoConfig = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {
            enabled: false,
            mode: 'image',
            text: '',
            imageUrl: '',
            color: '#e2f1ff',
            widthMm: 860,
            heightMm: 220,
        };
    }
    const rawW = Number(raw.widthMm);
    const rawH = Number(raw.heightMm);
    return {
        enabled: Boolean(raw.enabled),
        mode: raw.mode === 'text' ? 'text' : 'image',
        text: String(raw.text || '').trim().slice(0, 60),
        imageUrl: String(raw.imageUrl || '').trim(),
        color: /^#[0-9a-f]{6}$/i.test(String(raw.color || '')) ? String(raw.color) : '#e2f1ff',
        widthMm: Number.isFinite(rawW) ? Math.max(120, Math.min(1200, Math.round(rawW))) : 860,
        heightMm: Number.isFinite(rawH) ? Math.max(60, Math.min(500, Math.round(rawH))) : 220,
    };
};

const prepareStoredEnd = (endRaw) => {
    const src = endRaw && typeof endRaw === 'object' && !Array.isArray(endRaw) ? endRaw : {};
    const out = {
        left: prepareStoredSlot(src.left),
        right: prepareStoredSlot(src.right),
        header: prepareStoredSlot(src.header),
    };
    if (src.logo && typeof src.logo === 'object' && !Array.isArray(src.logo)) {
        out.logo = normalizeEndLogoConfig(src.logo);
    }
    return out;
};

const prepareStoredDevice = (item, rowKey = 'A', index = 0) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return {
            __invalidDevice: true,
            __tempKey: `__invalid_${rowKey}_${index}`,
            uid: `__invalid_${rowKey}_${index}`,
            code: '',
            type: '',
            widthMm: '',
            depthMm: '',
            heightMm: '',
        };
    }
    const cloned = deepClone(item);
    if (typeof cloned.uid !== 'string' || !cloned.uid.trim()) {
        cloned.__tempKey = `__missing_uid_${rowKey}_${index}`;
    }
    if (typeof cloned.code === 'string') {
        cloned.code = resolveI18nToken(cloned.code);
    }
    if (typeof cloned.name === 'string') {
        cloned.name = resolveI18nToken(cloned.name);
    }
    return cloned;
};

export const clearStoredCorruptedPath = (draft, path) => {
    if (!draft || typeof draft !== 'object' || !draft.__corrupted) {
        return draft;
    }
    const nextCorrupted = { ...draft.__corrupted };
    delete nextCorrupted[path];
    if ((path === 'rows.A' || path === 'rows.B') && !nextCorrupted['rows.A'] && !nextCorrupted['rows.B']) {
        delete nextCorrupted.rows;
    }
    if (path.startsWith('ends.front.') && !Object.keys(nextCorrupted).some((k) => k.startsWith('ends.front.'))) {
        delete nextCorrupted['ends.front'];
    }
    if (path.startsWith('ends.rear.') && !Object.keys(nextCorrupted).some((k) => k.startsWith('ends.rear.'))) {
        delete nextCorrupted['ends.rear'];
    }
    if ((path.startsWith('ends.')) && !Object.keys(nextCorrupted).some((k) => k !== 'ends' && k.startsWith('ends.'))) {
        delete nextCorrupted.ends;
    }
    const next = { ...draft };
    if (Object.keys(nextCorrupted).length > 0) {
        next.__corrupted = nextCorrupted;
    } else {
        delete next.__corrupted;
    }
    return next;
};

export const repairStoredCorruptedPath = (draft, path) => {
    if (!draft || typeof draft !== 'object') return draft;
    const defaults = createDefaultMicroModule3DConfig({ freshUids: false });
    let next = deepClone(draft);

    if (path === '') {
        next = {
            ...defaults,
            rows: { A: [], B: [] },
        };
        delete next.__corrupted;
        return next;
    }
    if (path === 'schemaVersion') {
        next.schemaVersion = MICRO_MODULE_3D_SCHEMA_VERSION;
    } else if (path === 'rowMode') {
        next.rowMode = ROW_MODES.includes(next.rowMode) ? next.rowMode : 'double';
    } else if (path === 'rows') {
        next.rows = {
            A: Array.isArray(next.rows && next.rows.A) ? next.rows.A : [],
            B: Array.isArray(next.rows && next.rows.B) ? next.rows.B : [],
        };
    } else if (path === 'rows.A') {
        if (!next.rows || typeof next.rows !== 'object') next.rows = { A: [], B: [] };
        if (!Array.isArray(next.rows.A)) next.rows.A = [];
    } else if (path === 'rows.B') {
        if (!next.rows || typeof next.rows !== 'object') next.rows = { A: [], B: [] };
        if (!Array.isArray(next.rows.B)) next.rows.B = [];
    } else if (path === 'ends') {
        next.ends = deepClone(defaults.ends);
        ['ends.front', 'ends.rear', 'ends.front.left', 'ends.front.right', 'ends.front.header', 'ends.rear.left', 'ends.rear.right', 'ends.rear.header'].forEach((sub) => {
            next = clearStoredCorruptedPath(next, sub);
        });
    } else if (path === 'ends.front' || path === 'ends.rear') {
        const ek = path.split('.')[1];
        if (!next.ends || typeof next.ends !== 'object') next.ends = deepClone(defaults.ends);
        next.ends[ek] = deepClone(defaults.ends[ek]);
        ['left', 'right', 'header'].forEach((sk) => {
            next = clearStoredCorruptedPath(next, `ends.${ek}.${sk}`);
        });
    } else if (path.startsWith('ends.front.') || path.startsWith('ends.rear.')) {
        const [, ek, sk] = path.split('.');
        if (!next.ends || typeof next.ends !== 'object') next.ends = deepClone(defaults.ends);
        if (!next.ends[ek] || typeof next.ends[ek] !== 'object') next.ends[ek] = { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } };
        next.ends[ek][sk] = { kind: 'none' };
    } else if (path === 'appearance') {
        next.appearance = deepClone(defaults.appearance);
    } else if (path === 'view') {
        next.view = deepClone(defaults.view);
    }

    return clearStoredCorruptedPath(next, path);
};

/**
 * Parses raw config while strictly distinguishing first creation vs stored readback:
 * - Only newly created widgets (rawConfig == null) receive the 16-device default sample.
 * - Stored configs preserve missing/malformed errors and rawSnapshot without silent device backfill.
 * - Unknown higher schema versions (> 1) are preserved read-only without mutation.
 */
export const parseMicroModule3DSource = (rawConfig) => {
    if (rawConfig === undefined || rawConfig === null) {
        return {
            mode: 'created',
            readOnly: false,
            unknownVersion: null,
            draft: createDefaultMicroModule3DConfig({ freshUids: false }),
            rawSnapshot: null,
        };
    }

    if (isUnknownHigherSchemaVersion(rawConfig)) {
        return {
            mode: 'unknown-version',
            readOnly: true,
            unknownVersion: rawConfig.schemaVersion,
            draft: deepClone(rawConfig),
            rawSnapshot: deepClone(rawConfig),
        };
    }

    const defaults = createDefaultMicroModule3DConfig({ freshUids: false });

    if (typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
        return {
            mode: 'invalid-root',
            readOnly: false,
            unknownVersion: null,
            draft: {
                schemaVersion: MICRO_MODULE_3D_SCHEMA_VERSION,
                name: '',
                rowMode: 'double',
                aisleWidthMm: DEFAULT_AISLE_WIDTH_MM,
                rows: { A: [], B: [] },
                ends: {
                    front: { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } },
                    rear: { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } },
                },
                appearance: deepClone(defaults.appearance),
                view: deepClone(defaults.view),
                __corrupted: {
                    '': { code: 'corrupted-root', path: '' },
                },
            },
            rawSnapshot: deepClone(rawConfig),
        };
    }

    const corrupted = {};
    const rowsValidObj = Boolean(rawConfig.rows && typeof rawConfig.rows === 'object' && !Array.isArray(rawConfig.rows));
    const rowsRaw = rowsValidObj ? rawConfig.rows : {};
    if (!rowsValidObj) {
        corrupted.rows = { code: 'corrupted-field', path: 'rows', field: 'rows' };
        corrupted['rows.A'] = { code: 'invalid-row-data', path: 'rows.A', rowKey: 'A' };
        corrupted['rows.B'] = { code: 'invalid-row-data', path: 'rows.B', rowKey: 'B' };
    } else {
        if (!Array.isArray(rowsRaw.A)) {
            corrupted['rows.A'] = { code: 'invalid-row-data', path: 'rows.A', rowKey: 'A' };
        }
        if (rawConfig.rowMode === 'single') {
            if (rowsRaw.B !== undefined && !Array.isArray(rowsRaw.B)) {
                corrupted['rows.B'] = { code: 'invalid-row-data', path: 'rows.B', rowKey: 'B' };
            }
        } else if (!Array.isArray(rowsRaw.B)) {
            corrupted['rows.B'] = { code: 'invalid-row-data', path: 'rows.B', rowKey: 'B' };
        }
    }

    const endsValidObj = Boolean(rawConfig.ends && typeof rawConfig.ends === 'object' && !Array.isArray(rawConfig.ends));
    const endsRaw = endsValidObj ? rawConfig.ends : {};
    if (!endsValidObj) {
        corrupted.ends = { code: 'corrupted-field', path: 'ends', field: 'ends' };
    } else {
        ['front', 'rear'].forEach((ek) => {
            const eVal = endsRaw[ek];
            if (!eVal || typeof eVal !== 'object' || Array.isArray(eVal)) {
                corrupted[`ends.${ek}`] = { code: 'corrupted-field', path: `ends.${ek}`, field: `ends.${ek}` };
            } else {
                ['left', 'right', 'header'].forEach((sk) => {
                    const sVal = eVal[sk];
                    if (!sVal || typeof sVal !== 'object' || Array.isArray(sVal) || typeof sVal.kind !== 'string') {
                        corrupted[`ends.${ek}.${sk}`] = { code: 'corrupted-field', path: `ends.${ek}.${sk}`, field: `ends.${ek}.${sk}` };
                    }
                });
            }
        });
    }

    const appValidObj = Boolean(rawConfig.appearance && typeof rawConfig.appearance === 'object' && !Array.isArray(rawConfig.appearance));
    const appearanceRaw = appValidObj ? rawConfig.appearance : {};
    if (!appValidObj) {
        corrupted.appearance = { code: 'corrupted-field', path: 'appearance', field: 'appearance' };
    }

    const viewValidObj = Boolean(rawConfig.view && typeof rawConfig.view === 'object' && !Array.isArray(rawConfig.view));
    const viewRaw = viewValidObj ? rawConfig.view : {};
    if (!viewValidObj) {
        corrupted.view = { code: 'corrupted-field', path: 'view', field: 'view' };
    }

    if (!ROW_MODES.includes(rawConfig.rowMode)) {
        corrupted.rowMode = { code: 'corrupted-field', path: 'rowMode', field: 'rowMode' };
    }

    const draft = {
        schemaVersion: rawConfig.schemaVersion,
        name: typeof rawConfig.name === 'string' ? resolveI18nToken(rawConfig.name) : rawConfig.name,
        rowMode: rawConfig.rowMode,
        aisleWidthMm: rawConfig.aisleWidthMm,
        rows: {
            A: Array.isArray(rowsRaw.A) ? rowsRaw.A.map((it, idx) => prepareStoredDevice(it, 'A', idx)) : [],
            B: Array.isArray(rowsRaw.B) ? rowsRaw.B.map((it, idx) => prepareStoredDevice(it, 'B', idx)) : [],
        },
        ends: {
            front: endsRaw.front ? prepareStoredEnd(endsRaw.front) : { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } },
            rear: endsRaw.rear ? prepareStoredEnd(endsRaw.rear) : { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } },
        },
        appearance: appValidObj
            ? {
                roof: appearanceRaw.roof,
                trays: appearanceRaw.trays,
                labels: appearanceRaw.labels,
                background: appearanceRaw.background,
            }
            : deepClone(defaults.appearance),
        view: viewValidObj
            ? {
                azimuthDeg: viewRaw.azimuthDeg,
                elevationDeg: viewRaw.elevationDeg,
                zoom: viewRaw.zoom,
                autoRotate: viewRaw.autoRotate,
                direction: viewRaw.direction,
                speedDegPerSec: viewRaw.speedDegPerSec,
                resumeDelayMs: viewRaw.resumeDelayMs,
            }
            : deepClone(defaults.view),
    };

    if (rawConfig.alarmLightStrip && typeof rawConfig.alarmLightStrip === 'object' && !Array.isArray(rawConfig.alarmLightStrip)) {
        const clonedStrip = deepClone(rawConfig.alarmLightStrip);
        if (Array.isArray(clonedStrip.areas)) {
            clonedStrip.areas = clonedStrip.areas.map((entry) => (
                entry && typeof entry === 'object' && typeof entry.name === 'string'
                    ? { ...entry, name: resolveI18nToken(entry.name) }
                    : entry
            ));
        }
        draft.alarmLightStrip = clonedStrip;
    }

    if (rawConfig.thermalOverlay && typeof rawConfig.thermalOverlay === 'object' && !Array.isArray(rawConfig.thermalOverlay)) {
        draft.thermalOverlay = deepClone(rawConfig.thermalOverlay);
    }

    if (rawConfig.assetOverlay && typeof rawConfig.assetOverlay === 'object' && !Array.isArray(rawConfig.assetOverlay)) {
        draft.assetOverlay = normalizeAssetOverlayConfig(rawConfig.assetOverlay);
    }

    if (rawConfig.commandControl && typeof rawConfig.commandControl === 'object' && !Array.isArray(rawConfig.commandControl)) {
        draft.commandControl = normalizeCommandControlConfig(rawConfig.commandControl);
    }

    if (rawConfig.videoMonitor && typeof rawConfig.videoMonitor === 'object' && !Array.isArray(rawConfig.videoMonitor)) {
        draft.videoMonitor = normalizeVideoMonitorConfig(rawConfig.videoMonitor);
    }

    if (Object.keys(corrupted).length > 0) {
        draft.__corrupted = corrupted;
    }

    return {
        mode: 'stored',
        readOnly: false,
        unknownVersion: null,
        draft,
        rawSnapshot: deepClone(rawConfig),
    };
};

const sanitizeScreenSlotForCommit = (slot, isHeader = false) => {
    if (!slot || typeof slot !== 'object' || slot.kind === 'none') {
        return { kind: 'none' };
    }
    const base = {
        kind: slot.kind,
        widthMm: Number(slot.widthMm),
        heightMm: Number(slot.heightMm),
        offsetXMm: Number(slot.offsetXMm || 0),
        offsetYMm: Number(slot.offsetYMm || 0),
    };
    if (isHeader) {
        base.text = String(slot.text == null ? '' : slot.text).trim();
    }
    const screenBinding = normalizeTelemetryBinding(slot.telemetryBinding, { isScreen: true });
    if (screenBinding) {
        base.telemetryBinding = screenBinding;
    }
    return base;
};

const sanitizeDeviceForCommit = (device) => {
    const item = {
        uid: String(device.uid || generateDeviceUid('d')).trim(),
        code: String(device.code == null ? '' : device.code).trim(),
        type: device.type,
        widthMm: Number(device.widthMm),
        depthMm: Number(device.depthMm),
        heightMm: Number(device.heightMm),
    };
    if (typeof device.name === 'string' && device.name.trim() !== '') {
        item.name = device.name.trim();
    }
    if (device.type === 'it') {
        item.uCapacity = Number(device.uCapacity);
        const assetBinding = normalizeRackAssetBinding(device.assetBinding);
        if (assetBinding) {
            item.assetBinding = assetBinding;
        }
    } else if (device.type === 'cooling' || device.type === 'power') {
        const telemetryBinding = normalizeTelemetryBinding(device.telemetryBinding);
        if (telemetryBinding) {
            item.telemetryBinding = telemetryBinding;
        }
    }
    return item;
};

export const sanitizeDraftForCommit = (draft) => {
    if (isUnknownHigherSchemaVersion(draft)) {
        return deepClone(draft);
    }
    const committed = {
        schemaVersion: MICRO_MODULE_3D_SCHEMA_VERSION,
        name: String(draft.name == null ? '' : draft.name).trim(),
        rowMode: draft.rowMode === 'single' ? 'single' : 'double',
        aisleWidthMm: Number(draft.aisleWidthMm),
        rows: {
            A: (Array.isArray(draft.rows && draft.rows.A) ? draft.rows.A : []).map(sanitizeDeviceForCommit),
            B: (Array.isArray(draft.rows && draft.rows.B) ? draft.rows.B : []).map(sanitizeDeviceForCommit),
        },
        ends: {
            front: (() => {
                const fe = {
                    left: sanitizeScreenSlotForCommit(draft.ends && draft.ends.front && draft.ends.front.left, false),
                    right: sanitizeScreenSlotForCommit(draft.ends && draft.ends.front && draft.ends.front.right, false),
                    header: sanitizeScreenSlotForCommit(draft.ends && draft.ends.front && draft.ends.front.header, true),
                };
                const fLogo = normalizeEndLogoConfig(draft.ends && draft.ends.front && draft.ends.front.logo);
                if (fLogo.enabled || fLogo.imageUrl || fLogo.text) fe.logo = fLogo;
                return fe;
            })(),
            rear: (() => {
                const re = {
                    left: sanitizeScreenSlotForCommit(draft.ends && draft.ends.rear && draft.ends.rear.left, false),
                    right: sanitizeScreenSlotForCommit(draft.ends && draft.ends.rear && draft.ends.rear.right, false),
                    header: sanitizeScreenSlotForCommit(draft.ends && draft.ends.rear && draft.ends.rear.header, true),
                };
                const rLogo = normalizeEndLogoConfig(draft.ends && draft.ends.rear && draft.ends.rear.logo);
                if (rLogo.enabled || rLogo.imageUrl || rLogo.text) re.logo = rLogo;
                return re;
            })(),
        },
        appearance: {
            roof: Boolean(draft.appearance && draft.appearance.roof),
            trays: Boolean(draft.appearance && draft.appearance.trays),
            labels: Boolean(draft.appearance && draft.appearance.labels),
            background: BACKGROUND_MODES.includes(draft.appearance && draft.appearance.background)
                ? draft.appearance.background
                : 'light',
        },
        view: {
            azimuthDeg: Number(draft.view && draft.view.azimuthDeg),
            elevationDeg: Number(draft.view && draft.view.elevationDeg),
            zoom: Number(draft.view && draft.view.zoom),
            autoRotate: Boolean(draft.view && draft.view.autoRotate),
            direction: draft.view && draft.view.direction === 'ccw' ? 'ccw' : 'cw',
            speedDegPerSec: Number(draft.view && draft.view.speedDegPerSec),
            resumeDelayMs: Number(draft.view && draft.view.resumeDelayMs),
        },
    };
    const cleanStrip = normalizeAlarmLightStripConfig(draft.alarmLightStrip);
    if (cleanStrip && (cleanStrip.enabled || cleanStrip.areaIds.length > 0)) {
        committed.alarmLightStrip = cleanStrip;
    }
    const cleanThermal = normalizeThermalOverlayConfig(draft.thermalOverlay);
    if (
        cleanThermal
        && (
            cleanThermal.enabled
            || cleanThermal.minTempC !== 18
            || cleanThermal.maxTempC !== 32
            || !cleanThermal.showHeatmap
            || !cleanThermal.showAirflow
            || (Array.isArray(cleanThermal.sensors) && cleanThermal.sensors.length > 0)
        )
    ) {
        committed.thermalOverlay = cleanThermal;
    }
    const cleanAssetOverlay = normalizeAssetOverlayConfig(draft.assetOverlay);
    const hasCustomSlots = COCKPIT_SLOT_KEYS.some((k) => cleanAssetOverlay.slots[k] !== COCKPIT_DEFAULT_SLOTS[k]);
    const hasManualBindings = cleanAssetOverlay.topBindings.some((b) => b.deviceId && b.pointKey)
        || Object.keys(cleanAssetOverlay.slotConfigs).length > 0;
    if (
        cleanAssetOverlay.enabled
        || cleanAssetOverlay.defaultHidden
        || !cleanAssetOverlay.showTop
        || !cleanAssetOverlay.showLeft
        || !cleanAssetOverlay.showRight
        || cleanAssetOverlay.topKind !== 'assetKpi'
        || hasCustomSlots
        || hasManualBindings
    ) {
        committed.assetOverlay = cleanAssetOverlay;
    }
    const cleanCommandControl = normalizeCommandControlConfig(draft.commandControl);
    if (
        cleanCommandControl.enabled
        || cleanCommandControl.commands.length > 0
        || cleanCommandControl.title
        || cleanCommandControl.requireConfirm === false
    ) {
        committed.commandControl = cleanCommandControl;
    }
    const cleanVideoMonitor = normalizeVideoMonitorConfig(draft.videoMonitor);
    if (
        cleanVideoMonitor.enabled
        || cleanVideoMonitor.channels.length > 0
        || cleanVideoMonitor.title
    ) {
        committed.videoMonitor = cleanVideoMonitor;
    }
    return committed;
};

export const createScreenSlotForKind = (slotKey, kind, { moduleName = '', aisleWidthMm = DEFAULT_AISLE_WIDTH_MM, previousSlot = null } = {}) => {
    if (!kind || kind === 'none') {
        return { kind: 'none' };
    }
    const prevTelemetry = previousSlot && previousSlot.telemetryBinding
        ? deepClone(previousSlot.telemetryBinding)
        : undefined;
    if (slotKey === 'header') {
        const defaultWidth = Math.max(240, Math.min(1160, (Number(aisleWidthMm) || DEFAULT_AISLE_WIDTH_MM) - 120));
        const prevText = previousSlot && typeof previousSlot.text === 'string' && previousSlot.text.trim()
            ? previousSlot.text
            : resolveLabelText(moduleName);
        const headerSlot = {
            kind: 'strip',
            widthMm: previousSlot && previousSlot.kind === 'strip' && Number(previousSlot.widthMm) > 0 ? Number(previousSlot.widthMm) : defaultWidth,
            heightMm: previousSlot && previousSlot.kind === 'strip' && Number(previousSlot.heightMm) > 0 ? Number(previousSlot.heightMm) : 180,
            offsetXMm: previousSlot && previousSlot.kind === 'strip' && Number.isInteger(Number(previousSlot.offsetXMm)) ? Number(previousSlot.offsetXMm) : 0,
            offsetYMm: previousSlot && previousSlot.kind === 'strip' && Number.isInteger(Number(previousSlot.offsetYMm)) ? Number(previousSlot.offsetYMm) : 0,
            text: prevText,
        };
        if (prevTelemetry) {
            headerSlot.telemetryBinding = prevTelemetry;
        }
        return headerSlot;
    }
    const preset = SIDE_SCREEN_PRESETS[kind] || SIDE_SCREEN_PRESETS.smallLandscape;
    const sideSlot = {
        kind,
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        offsetXMm: preset.offsetXMm,
        offsetYMm: preset.offsetYMm,
    };
    if (prevTelemetry) {
        sideSlot.telemetryBinding = prevTelemetry;
    }
    return sideSlot;
};

export const applyEndPreset = (endConfig, presetKey, { moduleName = '', aisleWidthMm = DEFAULT_AISLE_WIDTH_MM } = {}) => {
    const current = endConfig && typeof endConfig === 'object' ? deepClone(endConfig) : {
        left: { kind: 'none' },
        right: { kind: 'none' },
        header: { kind: 'none' },
    };
    if (presetKey === 'leftLargeRightSmall') {
        return {
            ...current,
            left: createScreenSlotForKind('left', 'largePortrait', { previousSlot: current.left }),
            right: createScreenSlotForKind('right', 'smallLandscape', { previousSlot: current.right }),
        };
    }
    if (presetKey === 'leftSmallRightLarge') {
        return {
            ...current,
            left: createScreenSlotForKind('left', 'smallLandscape', { previousSlot: current.left }),
            right: createScreenSlotForKind('right', 'largePortrait', { previousSlot: current.right }),
        };
    }
    if (presetKey === 'headerOnly') {
        return {
            ...(current.logo ? { logo: deepClone(current.logo) } : {}),
            left: { kind: 'none' },
            right: { kind: 'none' },
            header: createScreenSlotForKind('header', 'strip', {
                moduleName,
                aisleWidthMm,
                previousSlot: current.header,
            }),
        };
    }
    if (presetKey === 'allNone') {
        return {
            ...(current.logo ? { logo: deepClone(current.logo) } : {}),
            left: { kind: 'none' },
            right: { kind: 'none' },
            header: { kind: 'none' },
        };
    }
    return current;
};

export const swapEndSideScreens = (endConfig) => {
    const current = endConfig && typeof endConfig === 'object' ? deepClone(endConfig) : {
        left: { kind: 'none' },
        right: { kind: 'none' },
        header: { kind: 'none' },
    };
    return {
        ...(current.logo ? { logo: deepClone(current.logo) } : {}),
        left: deepClone(current.right || { kind: 'none' }),
        right: deepClone(current.left || { kind: 'none' }),
        header: deepClone(current.header || { kind: 'none' }),
    };
};

export const changeDeviceType = (device, nextType) => {
    if (!device || !DEVICE_TYPES.includes(nextType)) {
        return device;
    }
    const updated = {
        uid: device.uid,
        code: device.code,
        type: nextType,
        widthMm: device.widthMm,
        depthMm: device.depthMm,
        heightMm: device.heightMm,
    };
    if (typeof device.name === 'string' && device.name !== '') {
        updated.name = device.name;
    }
    if (nextType === 'it') {
        const existingU = Number(device.uCapacity);
        updated.uCapacity = Number.isInteger(existingU) && existingU > 0 ? existingU : 42;
        if (device.assetBinding) {
            updated.assetBinding = deepClone(device.assetBinding);
        }
    } else if (nextType === 'cooling' || nextType === 'power') {
        if (device.telemetryBinding) {
            updated.telemetryBinding = deepClone(device.telemetryBinding);
        }
    }
    return updated;
};

export const createNewDeviceForRow = (config, rowKey = 'A', type = 'it', customWidthMm) => {
    const targetRow = rowKey === 'B' ? 'B' : 'A';
    const safeType = DEVICE_TYPES.includes(type) ? type : 'it';
    const existingCodes = new Set();
    ROW_KEYS.forEach((rk) => {
        const list = (config && config.rows && Array.isArray(config.rows[rk])) ? config.rows[rk] : [];
        list.forEach((item) => {
            if (item && typeof item.code === 'string') {
                existingCodes.add(item.code.trim().toUpperCase());
            }
        });
    });

    const prefixMap = {
        it: targetRow,
        cooling: `${targetRow}-AC`,
        power: `${targetRow}-PDU`,
        blank: `${targetRow}-BLK`,
    };
    const basePrefix = prefixMap[safeType];
    let candidate = '';
    let seq = 1;
    while (!candidate) {
        const formatted = safeType === 'it'
            ? `${basePrefix}${String(seq).padStart(2, '0')}`
            : (seq === 1 ? basePrefix : `${basePrefix}${seq}`);
        if (!existingCodes.has(formatted.toUpperCase())) {
            candidate = formatted;
        } else {
            seq += 1;
        }
    }

    const defaultWidth = customWidthMm && Number(customWidthMm) > 0
        ? Math.round(Number(customWidthMm))
        : (safeType === 'cooling' || safeType === 'blank' ? 300 : 600);

    const item = {
        uid: generateDeviceUid(`d-${targetRow.toLowerCase()}`),
        code: candidate,
        type: safeType,
        widthMm: defaultWidth,
        depthMm: DEFAULT_CABINET_DEPTH_MM,
        heightMm: DEFAULT_CABINET_HEIGHT_MM,
    };
    if (safeType === 'it') {
        item.uCapacity = 42;
    }
    return item;
};

export const rekeyMicroModule3DConfig = (config) => {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
        return config;
    }
    if (isUnknownHigherSchemaVersion(config)) {
        return deepClone(config);
    }
    const cloned = deepClone(config);
    if (cloned.rows && typeof cloned.rows === 'object') {
        ROW_KEYS.forEach((rk) => {
            if (Array.isArray(cloned.rows[rk])) {
                cloned.rows[rk] = cloned.rows[rk].map((item) => (
                    item && typeof item === 'object'
                        ? { ...item, uid: generateDeviceUid(`d-${rk.toLowerCase()}`) }
                        : item
                ));
            }
        });
    }
    return cloned;
};

export const isMicroModule3DModuleJson = (moduleJson) => Boolean(
    moduleJson
    && typeof moduleJson === 'object'
    && Array.isArray(moduleJson.children)
    && moduleJson.children.some((child) => child && child.className === MICRO_MODULE_3D_CLASS)
);

export const isMicroModule3DShape = (shape) => Boolean(
    shape && isMicroModule3DModuleJson(shape.moduleJson)
);

export const rekeyMicroModule3DModuleJson = (moduleJson) => {
    if (!isMicroModule3DModuleJson(moduleJson)) {
        return moduleJson;
    }
    const cloned = deepClone(moduleJson);
    if (cloned.attrs && cloned.attrs.microModule3D) {
        cloned.attrs = {
            ...cloned.attrs,
            microModule3D: rekeyMicroModule3DConfig(cloned.attrs.microModule3D),
        };
    }
    return cloned;
};

export const rekeyMicroModule3DShape = (shape) => {
    if (!isMicroModule3DShape(shape)) {
        return shape;
    }
    const cloned = deepClone(shape);
    cloned.moduleJson = rekeyMicroModule3DModuleJson(cloned.moduleJson);
    return cloned;
};

export const resizeMicroModule3DShape = (shape, requestedWidth, requestedHeight) => {
    if (!isMicroModule3DShape(shape)) {
        return shape;
    }
    const module = shape.moduleJson;
    const child = module.children.find((item) => item && item.className === MICRO_MODULE_3D_CLASS);
    if (!child || !child.attrs) {
        return shape;
    }
    const scaleX = shape.scaleX === undefined ? 1 : Number(shape.scaleX);
    const scaleY = shape.scaleY === undefined ? 1 : Number(shape.scaleY);
    const rawW = requestedWidth === undefined ? Number(child.attrs.width) * scaleX : Number(requestedWidth);
    const rawH = requestedHeight === undefined ? Number(child.attrs.height) * scaleY : Number(requestedHeight);
    if (!Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW <= 0 || rawH <= 0) {
        return shape;
    }
    const nextWidth = Math.round(Math.max(240, Math.min(4000, rawW)) * 1000) / 1000;
    const nextHeight = Math.round(Math.max(180, Math.min(2400, rawH)) * 1000) / 1000;
    return {
        ...shape,
        width: nextWidth,
        height: nextHeight,
        scaleX: 1,
        scaleY: 1,
        moduleJson: {
            ...module,
            width: nextWidth,
            height: nextHeight,
            children: module.children.map((item) => (
                item === child
                    ? { ...item, attrs: { ...item.attrs, width: nextWidth, height: nextHeight } }
                    : item
            )),
        },
    };
};
