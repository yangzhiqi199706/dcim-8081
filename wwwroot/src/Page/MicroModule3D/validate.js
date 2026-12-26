import { t } from '../../i18n';
import {
    BACKGROUND_MODES,
    DEVICE_TYPES,
    HEADER_SCREEN_KINDS,
    MICRO_MODULE_3D_CLASS,
    MICRO_MODULE_3D_SCHEMA_VERSION,
    ROTATE_DIRECTIONS,
    ROW_KEYS,
    ROW_MODES,
    SIDE_SCREEN_KINDS,
    deepClone,
    isUnknownHigherSchemaVersion,
} from './model';
import { computeMicroModuleLayout } from './layout';
import { isValidOptionalSourceHost } from './telemetry';

const isPositiveInteger = (value) => typeof value === 'number' && Number.isInteger(value) && value > 0;
const isAnyInteger = (value) => typeof value === 'number' && Number.isInteger(value);
const isFiniteInRange = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const formatTemplate = (key, params = {}) => {
    let text = t(key);
    Object.keys(params).forEach((paramKey) => {
        text = text.replace(new RegExp(`\\{${paramKey}\\}`, 'g'), String(params[paramKey]));
    });
    return text;
};

export const formatValidationIssueMessage = (issue) => {
    if (!issue) return '';
    const p = issue.params || {};
    const rowLabel = (rk) => (rk === 'B' ? t('microModule3D.rowB') : t('microModule3D.rowA'));
    const endLabel = (ek) => (ek === 'rear' ? t('microModule3D.rearEndLabel') : t('microModule3D.frontEndLabel'));
    const slotLabel = (sk) => {
        if (sk === 'left') return t('microModule3D.slotLeft');
        if (sk === 'right') return t('microModule3D.slotRight');
        return t('microModule3D.slotHeader');
    };
    const dimLabel = (field) => {
        if (field === 'depthMm') return t('microModule3D.depthMm');
        if (field === 'heightMm') return t('microModule3D.heightMm');
        return t('microModule3D.widthMm');
    };

    switch (issue.code) {
        case 'unsupported-schema-version':
            return formatTemplate('microModule3D.readOnlyVersionNotice', { version: p.version });
        case 'empty-module-name':
            return t('microModule3D.err_emptyModuleName');
        case 'invalid-aisle-width':
            return t('microModule3D.err_invalidAisleWidth');
        case 'empty-active-row':
            return formatTemplate('microModule3D.err_emptyActiveRow', { row: rowLabel(p.rowKey) });
        case 'empty-device-code':
            return formatTemplate('microModule3D.err_emptyDeviceCode', {
                row: rowLabel(p.rowKey),
                index: p.index + 1,
            });
        case 'duplicate-device-code':
            return formatTemplate('microModule3D.err_duplicateCode', {
                code: p.code,
                firstRow: rowLabel(p.firstRow),
                firstIndex: p.firstIndex + 1,
                secondRow: rowLabel(p.secondRow),
                secondIndex: p.secondIndex + 1,
            });
        case 'invalid-device-dimension':
            return formatTemplate('microModule3D.err_invalidDimension', {
                code: p.code || `#${(p.index || 0) + 1}`,
                row: rowLabel(p.rowKey),
                field: dimLabel(p.field),
            });
        case 'missing-u-capacity':
            return formatTemplate('microModule3D.err_missingUCapacity', {
                code: p.code || `#${(p.index || 0) + 1}`,
                row: rowLabel(p.rowKey),
            });
        case 'unexpected-u-capacity':
            return formatTemplate('microModule3D.err_unexpectedUCapacity', {
                code: p.code || `#${(p.index || 0) + 1}`,
                row: rowLabel(p.rowKey),
            });
        case 'empty-header-text':
            return formatTemplate('microModule3D.err_emptyHeaderText', { end: endLabel(p.endKey) });
        case 'invalid-screen-size':
            return formatTemplate('microModule3D.err_invalidScreenSize', {
                end: endLabel(p.endKey),
                slot: slotLabel(p.slotKey),
            });
        case 'screen-out-of-bounds':
            return formatTemplate('microModule3D.err_screenOutOfBounds', {
                end: endLabel(p.endKey),
                slot: slotLabel(p.slotKey),
                reqW: p.reqW,
                reqH: p.reqH,
                availW: p.availW,
                availH: p.availH,
            });
        case 'invalid-view-param':
            return t('microModule3D.err_invalidViewParam');
        case 'corrupted-root':
            return t('microModule3D.err_corruptedRoot');
        case 'corrupted-field':
            return formatTemplate('microModule3D.err_corruptedField', { field: p.field || issue.path || 'root' });
        case 'invalid-row-data':
            return formatTemplate('microModule3D.err_invalidRowData', { row: rowLabel(p.rowKey) });
        case 'invalid-source-host':
            return formatTemplate('microModule3D.err_invalidSourceHost', { target: p.target || issue.path });
        case 'row-length-mismatch':
            return formatTemplate('microModule3D.warn_rowLengthGap', {
                shortRow: rowLabel(p.shortRow),
                gap: p.gapMm,
                lenA: p.lengthAMm,
                lenB: p.lengthBMm,
            });
        case 'height-enclosure-gap': {
            let loc = `${rowLabel(p.rowKey)} ${p.code || ''}`.trim();
            if (p.isFrontEnd && p.frontSlotKey) {
                loc = `${endLabel('front')} ${slotLabel(p.frontSlotKey)} (${loc})`;
            } else if (p.isRearEnd && p.rearSlotKey) {
                loc = `${endLabel('rear')} ${slotLabel(p.rearSlotKey)} (${loc})`;
            }
            return formatTemplate('microModule3D.warn_heightEnclosureGap', {
                location: loc,
                gap: p.gapMm,
                actualH: p.actualHeightMm,
                targetH: p.targetHeightMm,
            });
        }
        case 'invalid-root':
            return t('microModule3D.err_corruptedRoot');
        case 'invalid-appearance':
        case 'invalid-row-mode':
        case 'invalid-device-type':
        case 'invalid-ends':
        case 'invalid-end':
        case 'invalid-screen-slot':
        case 'invalid-screen-kind':
        case 'invalid-class':
        case 'invalid-row':
        case 'invalid-device':
        case 'invalid-uid':
            return formatTemplate('microModule3D.err_corruptedField', { field: issue.path || issue.code });
        default:
            return issue.code;
    }
};

export const validateMicroModule3DConfig = (rawConfig) => {
    const issues = [];
    const addIssue = (code, severity, path, params = {}) => {
        const entry = { code, severity, path, params };
        entry.message = formatValidationIssueMessage(entry);
        issues.push(entry);
    };

    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
        addIssue('invalid-root', 'error', '', {});
        return {
            valid: false,
            readOnly: false,
            unknownVersion: null,
            errors: issues,
            warnings: [],
            issues,
            byPath: { '': issues.slice() },
        };
    }

    // 1. Always recognize schemaVersion first; preserve higher unknown versions read-only.
    if (isUnknownHigherSchemaVersion(rawConfig)) {
        addIssue('unsupported-schema-version', 'warning', 'schemaVersion', {
            version: rawConfig.schemaVersion,
        });
        return {
            valid: true,
            readOnly: true,
            unknownVersion: rawConfig.schemaVersion,
            errors: [],
            warnings: issues,
            issues,
            byPath: { schemaVersion: issues.slice() },
        };
    }

    // Surface unrepaired stored structural corruption tracked by parseMicroModule3DSource (P1-04).
    const corruptedMap = rawConfig.__corrupted && typeof rawConfig.__corrupted === 'object'
        ? rawConfig.__corrupted
        : null;
    if (corruptedMap) {
        Object.keys(corruptedMap).forEach((cPath) => {
            const meta = corruptedMap[cPath] || {};
            addIssue(meta.code || 'corrupted-field', 'error', cPath, {
                field: meta.field || cPath,
                rowKey: meta.rowKey,
                repairable: true,
            });
        });
    }

    if (rawConfig.schemaVersion !== MICRO_MODULE_3D_SCHEMA_VERSION) {
        addIssue('invalid-schema-version', 'error', 'schemaVersion', {
            version: rawConfig.schemaVersion,
        });
    }

    if (typeof rawConfig.name !== 'string' || rawConfig.name.trim() === '') {
        addIssue('empty-module-name', 'error', 'name', {});
    }

    if (!ROW_MODES.includes(rawConfig.rowMode)) {
        addIssue('invalid-row-mode', 'error', 'rowMode', {});
    }

    const aisleNum = Number(rawConfig.aisleWidthMm);
    if (!isPositiveInteger(aisleNum)) {
        addIssue('invalid-aisle-width', 'error', 'aisleWidthMm', {});
    }

    const rowsIsObject = Boolean(rawConfig.rows && typeof rawConfig.rows === 'object' && !Array.isArray(rawConfig.rows));
    const rowsObj = rowsIsObject ? rawConfig.rows : {};
    if (!rowsIsObject && !(corruptedMap && corruptedMap.rows)) {
        addIssue('corrupted-field', 'error', 'rows', { field: 'rows' });
    }

    const activeRows = rawConfig.rowMode === 'single' ? ['A'] : ['A', 'B'];

    ROW_KEYS.forEach((rk) => {
        const list = rowsObj[rk];
        const isActive = activeRows.includes(rk);
        if (!Array.isArray(list)) {
            if (isActive || list !== undefined) {
                if (!(corruptedMap && corruptedMap[`rows.${rk}`])) {
                    addIssue('invalid-row-data', 'error', `rows.${rk}`, { rowKey: rk });
                }
            }
        } else if (isActive && list.length === 0) {
            addIssue('empty-active-row', 'error', `rows.${rk}`, { rowKey: rk });
        }
    });

    const seenUids = new Map();
    const seenCodes = new Map();

    ROW_KEYS.forEach((rk) => {
        const list = Array.isArray(rowsObj[rk]) ? rowsObj[rk] : [];
        // When single-row mode is selected, hidden Row B items still retain their integrity checks if present.
        list.forEach((device, idx) => {
            const basePath = `rows.${rk}[${idx}]`;
            if (!device || typeof device !== 'object' || Array.isArray(device) || device.__invalidDevice) {
                addIssue('invalid-device', 'error', basePath, { rowKey: rk, index: idx });
                return;
            }

            const uid = typeof device.uid === 'string' ? device.uid.trim() : '';
            if (!uid) {
                addIssue('missing-device-uid', 'error', `${basePath}.uid`, { rowKey: rk, index: idx });
            } else if (seenUids.has(uid)) {
                addIssue('duplicate-device-uid', 'error', `${basePath}.uid`, { rowKey: rk, index: idx, uid });
            } else {
                seenUids.set(uid, { rowKey: rk, index: idx });
            }

            const rawCode = typeof device.code === 'string' ? device.code.trim() : '';
            if (!rawCode) {
                addIssue('empty-device-code', 'error', `${basePath}.code`, { rowKey: rk, index: idx });
            } else {
                const normalizedCode = rawCode.toUpperCase();
                if (seenCodes.has(normalizedCode)) {
                    const first = seenCodes.get(normalizedCode);
                    addIssue('duplicate-device-code', 'error', `${basePath}.code`, {
                        code: rawCode,
                        firstRow: first.rowKey,
                        firstIndex: first.index,
                        secondRow: rk,
                        secondIndex: idx,
                    });
                } else {
                    seenCodes.set(normalizedCode, { rowKey: rk, index: idx, code: rawCode });
                }
            }

            if (!DEVICE_TYPES.includes(device.type)) {
                addIssue('invalid-device-type', 'error', `${basePath}.type`, { rowKey: rk, index: idx, code: rawCode });
            }

            ['widthMm', 'depthMm', 'heightMm'].forEach((dimField) => {
                const val = Number(device[dimField]);
                if (device[dimField] === '' || device[dimField] === null || device[dimField] === undefined || !isPositiveInteger(val)) {
                    addIssue('invalid-device-dimension', 'error', `${basePath}.${dimField}`, {
                        rowKey: rk,
                        index: idx,
                        code: rawCode,
                        field: dimField,
                    });
                }
            });

            if (device.type === 'it') {
                const uVal = Number(device.uCapacity);
                if (device.uCapacity === '' || device.uCapacity === null || device.uCapacity === undefined || !isPositiveInteger(uVal)) {
                    addIssue('missing-u-capacity', 'error', `${basePath}.uCapacity`, {
                        rowKey: rk,
                        index: idx,
                        code: rawCode,
                    });
                }
            } else if (device.uCapacity !== undefined && device.uCapacity !== null && device.uCapacity !== '') {
                addIssue('unexpected-u-capacity', 'error', `${basePath}.uCapacity`, {
                    rowKey: rk,
                    index: idx,
                    code: rawCode,
                });
            }

            if (device.telemetryBinding && typeof device.telemetryBinding === 'object'
                && !isValidOptionalSourceHost(device.telemetryBinding.sourceHost)) {
                addIssue('invalid-source-host', 'error', `${basePath}.telemetryBinding.sourceHost`, {
                    rowKey: rk,
                    index: idx,
                    target: rawCode || `${rk}#${idx + 1}`,
                });
            }
        });
    });

    const layout = computeMicroModuleLayout(rawConfig);

    // 2. Validate 6 end-door screen slots against physical mounting surfaces.
    const endsObj = rawConfig.ends && typeof rawConfig.ends === 'object' ? rawConfig.ends : null;
    if (!endsObj || !endsObj.front || !endsObj.rear) {
        addIssue('invalid-ends', 'error', 'ends', {});
    } else {
        ['front', 'rear'].forEach((endKey) => {
            const endRaw = endsObj[endKey];
            if (!endRaw || typeof endRaw !== 'object') {
                addIssue('invalid-end', 'error', `ends.${endKey}`, { endKey });
                return;
            }
            ['left', 'right', 'header'].forEach((slotKey) => {
                const slotRaw = endRaw[slotKey];
                const slotPath = `ends.${endKey}.${slotKey}`;
                if (!slotRaw || typeof slotRaw !== 'object' || Array.isArray(slotRaw)) {
                    addIssue('invalid-screen-slot', 'error', slotPath, { endKey, slotKey });
                    return;
                }
                const allowedKinds = slotKey === 'header' ? HEADER_SCREEN_KINDS : SIDE_SCREEN_KINDS;
                if (!allowedKinds.includes(slotRaw.kind)) {
                    addIssue('invalid-screen-kind', 'error', `${slotPath}.kind`, { endKey, slotKey });
                    return;
                }
                if (slotRaw.kind === 'none') {
                    return;
                }

                if (slotRaw.telemetryBinding && typeof slotRaw.telemetryBinding === 'object'
                    && slotRaw.telemetryBinding.mode === 'device'
                    && !isValidOptionalSourceHost(slotRaw.telemetryBinding.sourceHost)) {
                    addIssue('invalid-source-host', 'error', `${slotPath}.telemetryBinding.sourceHost`, {
                        endKey,
                        slotKey,
                        target: `${endKey}.${slotKey}`,
                    });
                }

                if (slotKey === 'header') {
                    if (typeof slotRaw.text !== 'string' || slotRaw.text.trim() === '') {
                        addIssue('empty-header-text', 'error', `${slotPath}.text`, { endKey, slotKey });
                    }
                }

                const w = Number(slotRaw.widthMm);
                const h = Number(slotRaw.heightMm);
                const dx = slotRaw.offsetXMm === undefined ? 0 : Number(slotRaw.offsetXMm);
                const dy = slotRaw.offsetYMm === undefined ? 0 : Number(slotRaw.offsetYMm);
                const missingSize = slotRaw.widthMm === '' || slotRaw.widthMm == null || slotRaw.heightMm === '' || slotRaw.heightMm == null;
                const invalidOffset = slotRaw.offsetXMm === '' || slotRaw.offsetYMm === '';

                if (missingSize || invalidOffset || !isPositiveInteger(w) || !isPositiveInteger(h) || !isAnyInteger(dx) || !isAnyInteger(dy)) {
                    addIssue('invalid-screen-size', 'error', slotPath, { endKey, slotKey });
                    return;
                }

                if (rawConfig.rowMode !== 'single') {
                    const surface = layout.endSurfaces[endKey][slotKey];
                    const reqW = 2 * Math.abs(dx) + w;
                    const reqH = 2 * Math.abs(dy) + h;
                    if (reqW > surface.widthMm || reqH > surface.heightMm) {
                        addIssue('screen-out-of-bounds', 'error', slotPath, {
                            endKey,
                            slotKey,
                            reqW,
                            reqH,
                            availW: surface.widthMm,
                            availH: surface.heightMm,
                        });
                    }
                }
            });
        });
    }

    // 3. Appearance & View ranges
    const app = rawConfig.appearance;
    if (!app || typeof app !== 'object'
        || typeof app.roof !== 'boolean'
        || typeof app.trays !== 'boolean'
        || typeof app.labels !== 'boolean'
        || !BACKGROUND_MODES.includes(app.background)) {
        addIssue('invalid-appearance', 'error', 'appearance', {});
    }

    const view = rawConfig.view;
    if (!view || typeof view !== 'object') {
        addIssue('invalid-view-param', 'error', 'view', {});
    } else {
        const az = Number(view.azimuthDeg);
        const el = Number(view.elevationDeg);
        const zm = Number(view.zoom);
        const spd = Number(view.speedDegPerSec);
        const delay = Number(view.resumeDelayMs);
        const badNumbers = view.azimuthDeg === '' || view.elevationDeg === '' || view.zoom === ''
            || view.speedDegPerSec === '' || view.resumeDelayMs === '';
        if (badNumbers
            || !isFiniteInRange(az, -180, 180)
            || !isFiniteInRange(el, 5, 85)
            || !isFiniteInRange(zm, 0.5, 3)
            || typeof view.autoRotate !== 'boolean'
            || !ROTATE_DIRECTIONS.includes(view.direction)
            || !isFiniteInRange(spd, 1, 30)
            || !isAnyInteger(delay)
            || delay < 0
            || delay > 60000) {
            addIssue('invalid-view-param', 'error', 'view', {});
        }
    }

    if (rawConfig.alarmLightStrip && typeof rawConfig.alarmLightStrip === 'object' && !Array.isArray(rawConfig.alarmLightStrip)) {
        if (!isValidOptionalSourceHost(rawConfig.alarmLightStrip.sourceHost)) {
            addIssue('invalid-source-host', 'error', 'alarmLightStrip.sourceHost', {
                target: t('microModule3D.lightStripSection'),
            });
        }
    }

    if (rawConfig.thermalOverlay && typeof rawConfig.thermalOverlay === 'object' && !Array.isArray(rawConfig.thermalOverlay)) {
        const tMin = rawConfig.thermalOverlay.minTempC === undefined ? 18 : Number(rawConfig.thermalOverlay.minTempC);
        const tMax = rawConfig.thermalOverlay.maxTempC === undefined ? 32 : Number(rawConfig.thermalOverlay.maxTempC);
        if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMin < 0 || tMax > 60 || tMax <= tMin) {
            addIssue('invalid-appearance', 'error', 'thermalOverlay', {});
        }
    }

    // 4. Row length mismatch & cabinet height-enclosure gap warnings.
    if (layout.gap.hasGap) {
        addIssue('row-length-mismatch', 'warning', `rows.${layout.gap.shortRow}`, {
            shortRow: layout.gap.shortRow,
            gapMm: layout.gap.gapMm,
            lengthAMm: layout.lengthAMm,
            lengthBMm: layout.lengthBMm,
        });
    }

    if (Array.isArray(layout.heightGaps) && layout.heightGaps.length > 0) {
        layout.heightGaps.forEach((hg) => {
            addIssue('height-enclosure-gap', 'warning', `rows.${hg.rowKey}[${hg.index}].heightMm`, {
                uid: hg.uid,
                code: hg.code,
                rowKey: hg.rowKey,
                index: hg.index,
                actualHeightMm: hg.actualHeightMm,
                targetHeightMm: hg.targetHeightMm,
                gapMm: hg.gapMm,
                isFrontEnd: hg.isFrontEnd,
                isRearEnd: hg.isRearEnd,
                frontSlotKey: hg.frontSlotKey,
                rearSlotKey: hg.rearSlotKey,
            });
        });
    }

    const errors = issues.filter((item) => item.severity === 'error');
    const warnings = issues.filter((item) => item.severity === 'warning');
    const byPath = {};
    issues.forEach((item) => {
        if (!byPath[item.path]) byPath[item.path] = [];
        byPath[item.path].push(item);
    });

    return {
        valid: errors.length === 0,
        readOnly: false,
        unknownVersion: null,
        errors,
        warnings,
        issues,
        byPath,
        layout,
    };
};

/**
 * Deep-copies an end door's 3 screen slots to the opposite end by identical external observer
 * slot names (left->left, right->right, header->header, NOT mirrored). Rejects and preserves
 * original target end if any active screen overflows the target end's physical panel.
 */
export const copyEndConfigToOpposite = (config, sourceEndKey) => {
    const srcKey = sourceEndKey === 'rear' ? 'rear' : 'front';
    const dstKey = srcKey === 'front' ? 'rear' : 'front';
    const layout = computeMicroModuleLayout(config);
    const sourceEnd = config && config.ends && config.ends[srcKey]
        ? deepClone(config.ends[srcKey])
        : { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } };

    const conflicts = [];
    ['left', 'right', 'header'].forEach((slotKey) => {
        const slot = sourceEnd[slotKey];
        if (!slot || slot.kind === 'none') return;
        const w = Number(slot.widthMm);
        const h = Number(slot.heightMm);
        const dx = Number(slot.offsetXMm || 0);
        const dy = Number(slot.offsetYMm || 0);
        const targetSurface = layout.endSurfaces[dstKey][slotKey];
        const reqW = 2 * Math.abs(dx) + w;
        const reqH = 2 * Math.abs(dy) + h;
        if (!isPositiveInteger(w) || !isPositiveInteger(h) || reqW > targetSurface.widthMm || reqH > targetSurface.heightMm) {
            const slotName = slotKey === 'left'
                ? t('microModule3D.slotLeft')
                : (slotKey === 'right' ? t('microModule3D.slotRight') : t('microModule3D.slotHeader'));
            conflicts.push({
                code: 'screen-out-of-bounds',
                path: `ends.${dstKey}.${slotKey}`,
                slotKey,
                reqW,
                reqH,
                availW: targetSurface.widthMm,
                availH: targetSurface.heightMm,
                message: formatTemplate('microModule3D.copyFitError', {
                    slot: slotName,
                    availW: targetSurface.widthMm,
                    availH: targetSurface.heightMm,
                    reqW,
                    reqH,
                }),
            });
        }
    });

    if (conflicts.length > 0) {
        return {
            ok: false,
            targetEndKey: dstKey,
            conflicts,
            nextConfig: config,
        };
    }

    const nextConfig = deepClone(config);
    if (!nextConfig.ends) nextConfig.ends = {};
    nextConfig.ends[dstKey] = deepClone(sourceEnd);
    return {
        ok: true,
        targetEndKey: dstKey,
        conflicts: [],
        nextConfig,
    };
};

/**
 * Page-level preflight validation hook for pageValidation.js.
 * Emits component-scoped findings without altering legacy elements' semantics.
 */
export const validateMicroModule3DPageElements = (elements) => {
    const findings = [];
    (Array.isArray(elements) ? elements : []).forEach((element, index) => {
        const moduleJson = element && element.moduleJson;
        if (!moduleJson || !Array.isArray(moduleJson.children)) return;
        const hasMicroModule = moduleJson.children.some((child) => child && child.className === MICRO_MODULE_3D_CLASS);
        if (!hasMicroModule) return;

        const elementId = element.id == null ? '' : String(element.id).trim();
        const rawConfig = moduleJson.attrs && moduleJson.attrs.microModule3D;
        if (rawConfig === undefined || rawConfig === null) {
            return;
        }
        const report = validateMicroModule3DConfig(rawConfig);
        if (report.readOnly) {
            findings.push({
                code: 'unsupported-micromodule3d-version',
                severity: 'warning',
                elementId,
                index,
            });
            return;
        }
        if (!report.valid) {
            findings.push({
                code: 'invalid-micromodule3d-config',
                severity: 'error',
                elementId,
                index,
            });
        } else {
            if (report.warnings.some((w) => w.code === 'row-length-mismatch')) {
                findings.push({
                    code: 'micromodule3d-row-gap',
                    severity: 'warning',
                    elementId,
                    index,
                });
            }
            if (report.warnings.some((w) => w.code === 'height-enclosure-gap')) {
                findings.push({
                    code: 'micromodule3d-height-gap',
                    severity: 'warning',
                    elementId,
                    index,
                });
            }
        }
    });
    return findings;
};
