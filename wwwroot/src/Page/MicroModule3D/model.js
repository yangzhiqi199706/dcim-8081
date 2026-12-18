import { resolveI18nToken, t } from '../../i18n';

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
export const BACKGROUND_MODES = Object.freeze(['light', 'transparent']);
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
        cloned.kind = 'none';
    }
    return cloned;
};

const prepareStoredEnd = (endRaw) => {
    const src = endRaw && typeof endRaw === 'object' && !Array.isArray(endRaw) ? endRaw : {};
    return {
        left: prepareStoredSlot(src.left),
        right: prepareStoredSlot(src.right),
        header: prepareStoredSlot(src.header),
    };
};

const prepareStoredDevice = (item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return {
            uid: generateDeviceUid('d'),
            code: '',
            type: 'it',
            widthMm: 600,
            depthMm: DEFAULT_CABINET_DEPTH_MM,
            heightMm: DEFAULT_CABINET_HEIGHT_MM,
            uCapacity: 42,
        };
    }
    const cloned = deepClone(item);
    if (typeof cloned.uid !== 'string' || !cloned.uid.trim()) {
        cloned.uid = generateDeviceUid('d');
    }
    if (typeof cloned.code === 'string') {
        cloned.code = resolveI18nToken(cloned.code);
    }
    if (typeof cloned.name === 'string') {
        cloned.name = resolveI18nToken(cloned.name);
    }
    return cloned;
};

/**
 * Parses raw config while strictly distinguishing first creation vs stored readback
 * and preserving unknown higher schema versions read-only without mutation.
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

    if (typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
        return {
            mode: 'invalid-root',
            readOnly: false,
            unknownVersion: null,
            draft: createDefaultMicroModule3DConfig({ freshUids: false }),
            rawSnapshot: rawConfig,
        };
    }

    const defaults = createDefaultMicroModule3DConfig({ freshUids: false });
    const rowsRaw = rawConfig.rows && typeof rawConfig.rows === 'object' ? rawConfig.rows : {};
    const endsRaw = rawConfig.ends && typeof rawConfig.ends === 'object' ? rawConfig.ends : {};
    const appearanceRaw = rawConfig.appearance && typeof rawConfig.appearance === 'object' ? rawConfig.appearance : {};
    const viewRaw = rawConfig.view && typeof rawConfig.view === 'object' ? rawConfig.view : {};

    const draft = {
        schemaVersion: rawConfig.schemaVersion === undefined ? MICRO_MODULE_3D_SCHEMA_VERSION : rawConfig.schemaVersion,
        name: rawConfig.name === undefined ? defaults.name : (typeof rawConfig.name === 'string' ? resolveI18nToken(rawConfig.name) : rawConfig.name),
        rowMode: rawConfig.rowMode === undefined ? defaults.rowMode : rawConfig.rowMode,
        aisleWidthMm: rawConfig.aisleWidthMm === undefined ? defaults.aisleWidthMm : rawConfig.aisleWidthMm,
        rows: {
            A: Array.isArray(rowsRaw.A) ? rowsRaw.A.map(prepareStoredDevice) : deepClone(defaults.rows.A),
            B: Array.isArray(rowsRaw.B) ? rowsRaw.B.map(prepareStoredDevice) : deepClone(defaults.rows.B),
        },
        ends: {
            front: endsRaw.front ? prepareStoredEnd(endsRaw.front) : deepClone(defaults.ends.front),
            rear: endsRaw.rear ? prepareStoredEnd(endsRaw.rear) : deepClone(defaults.ends.rear),
        },
        appearance: {
            roof: appearanceRaw.roof === undefined ? defaults.appearance.roof : appearanceRaw.roof,
            trays: appearanceRaw.trays === undefined ? defaults.appearance.trays : appearanceRaw.trays,
            labels: appearanceRaw.labels === undefined ? defaults.appearance.labels : appearanceRaw.labels,
            background: appearanceRaw.background === undefined ? defaults.appearance.background : appearanceRaw.background,
        },
        view: {
            azimuthDeg: viewRaw.azimuthDeg === undefined ? defaults.view.azimuthDeg : viewRaw.azimuthDeg,
            elevationDeg: viewRaw.elevationDeg === undefined ? defaults.view.elevationDeg : viewRaw.elevationDeg,
            zoom: viewRaw.zoom === undefined ? defaults.view.zoom : viewRaw.zoom,
            autoRotate: viewRaw.autoRotate === undefined ? defaults.view.autoRotate : viewRaw.autoRotate,
            direction: viewRaw.direction === undefined ? defaults.view.direction : viewRaw.direction,
            speedDegPerSec: viewRaw.speedDegPerSec === undefined ? defaults.view.speedDegPerSec : viewRaw.speedDegPerSec,
            resumeDelayMs: viewRaw.resumeDelayMs === undefined ? defaults.view.resumeDelayMs : viewRaw.resumeDelayMs,
        },
    };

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
    }
    return item;
};

export const sanitizeDraftForCommit = (draft) => {
    if (isUnknownHigherSchemaVersion(draft)) {
        return deepClone(draft);
    }
    return {
        schemaVersion: MICRO_MODULE_3D_SCHEMA_VERSION,
        name: String(draft.name == null ? '' : draft.name).trim(),
        rowMode: draft.rowMode === 'single' ? 'single' : 'double',
        aisleWidthMm: Number(draft.aisleWidthMm),
        rows: {
            A: (Array.isArray(draft.rows && draft.rows.A) ? draft.rows.A : []).map(sanitizeDeviceForCommit),
            B: (Array.isArray(draft.rows && draft.rows.B) ? draft.rows.B : []).map(sanitizeDeviceForCommit),
        },
        ends: {
            front: {
                left: sanitizeScreenSlotForCommit(draft.ends && draft.ends.front && draft.ends.front.left, false),
                right: sanitizeScreenSlotForCommit(draft.ends && draft.ends.front && draft.ends.front.right, false),
                header: sanitizeScreenSlotForCommit(draft.ends && draft.ends.front && draft.ends.front.header, true),
            },
            rear: {
                left: sanitizeScreenSlotForCommit(draft.ends && draft.ends.rear && draft.ends.rear.left, false),
                right: sanitizeScreenSlotForCommit(draft.ends && draft.ends.rear && draft.ends.rear.right, false),
                header: sanitizeScreenSlotForCommit(draft.ends && draft.ends.rear && draft.ends.rear.header, true),
            },
        },
        appearance: {
            roof: Boolean(draft.appearance && draft.appearance.roof),
            trays: Boolean(draft.appearance && draft.appearance.trays),
            labels: Boolean(draft.appearance && draft.appearance.labels),
            background: draft.appearance && draft.appearance.background === 'transparent' ? 'transparent' : 'light',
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
};

export const createScreenSlotForKind = (slotKey, kind, { moduleName = '', aisleWidthMm = DEFAULT_AISLE_WIDTH_MM, previousSlot = null } = {}) => {
    if (!kind || kind === 'none') {
        return { kind: 'none' };
    }
    if (slotKey === 'header') {
        const defaultWidth = Math.max(240, Math.min(1160, (Number(aisleWidthMm) || DEFAULT_AISLE_WIDTH_MM) - 120));
        const prevText = previousSlot && typeof previousSlot.text === 'string' && previousSlot.text.trim()
            ? previousSlot.text
            : resolveLabelText(moduleName);
        return {
            kind: 'strip',
            widthMm: previousSlot && previousSlot.kind === 'strip' && Number(previousSlot.widthMm) > 0 ? Number(previousSlot.widthMm) : defaultWidth,
            heightMm: previousSlot && previousSlot.kind === 'strip' && Number(previousSlot.heightMm) > 0 ? Number(previousSlot.heightMm) : 180,
            offsetXMm: previousSlot && previousSlot.kind === 'strip' && Number.isInteger(Number(previousSlot.offsetXMm)) ? Number(previousSlot.offsetXMm) : 0,
            offsetYMm: previousSlot && previousSlot.kind === 'strip' && Number.isInteger(Number(previousSlot.offsetYMm)) ? Number(previousSlot.offsetYMm) : 0,
            text: prevText,
        };
    }
    const preset = SIDE_SCREEN_PRESETS[kind] || SIDE_SCREEN_PRESETS.smallLandscape;
    return {
        kind,
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        offsetXMm: preset.offsetXMm,
        offsetYMm: preset.offsetYMm,
    };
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
            left: createScreenSlotForKind('left', 'largePortrait'),
            right: createScreenSlotForKind('right', 'smallLandscape'),
        };
    }
    if (presetKey === 'leftSmallRightLarge') {
        return {
            ...current,
            left: createScreenSlotForKind('left', 'smallLandscape'),
            right: createScreenSlotForKind('right', 'largePortrait'),
        };
    }
    if (presetKey === 'headerOnly') {
        return {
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
