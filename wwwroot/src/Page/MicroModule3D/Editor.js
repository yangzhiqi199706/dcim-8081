import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';
import {
    BACKGROUND_MODES,
    DEVICE_TYPES,
    ROTATE_DIRECTIONS,
    ROW_KEYS,
    changeDeviceType,
    clearStoredCorruptedPath,
    createNewDeviceForRow,
    deepClone,
    COCKPIT_ASSET_SLOT_KINDS,
    COCKPIT_DCIM_SLOT_KINDS,
    COCKPIT_PRESETS,
    COCKPIT_SLOT_KEYS,
    COCKPIT_TOP_KINDS,
    normalizeAssetOverlayConfig,
    parseMicroModule3DSource,
    repairStoredCorruptedPath,
    sanitizeDraftForCommit,
} from './model';
import { computeMicroModuleLayout } from './layout';
import { validateMicroModule3DConfig } from './validate';
import MicroModule3DViewport from './Viewport';
import MicroModule3DEndPanels from './EndPanels';
import { CockpitPointBindingEditor } from './DcimCockpitPanel';
import {
    AlarmLightStripEditor,
    CommandControlEditor,
    RackAssetBindingEditor,
    TelemetryDeviceBindingEditor,
    ThermalOverlayEditor,
    VideoMonitorEditor,
} from './BindingEditors';
import './styles.css';

const parseInputNumber = (raw) => {
    if (raw === '') return '';
    const num = Number(raw);
    return Number.isNaN(num) ? raw : num;
};

const getDeviceSelectKey = (item, rowKey, index) => {
    if (item && typeof item.uid === 'string' && item.uid.trim()) {
        return item.uid;
    }
    if (item && item.__tempKey) {
        return item.__tempKey;
    }
    return `${rowKey}-${index}`;
};

/**
 * Designer-only independent modal editor for 3D Micro-Module.
 * - Maintains local draft with undo/redo stack
 * - Protects global DesignerApp keyboard shortcuts while open
 * - Commits at most once on Apply via DesignerApp callback; no-op Apply and Cancel push zero history
 * - Detects concurrent canvas changes and offers safe reload without losing draft
 */
export default function MicroModule3DEditorModal({
    open,
    session,
    onClose,
    onApply,
    onReloadLatest,
}) {
    const parsedInitial = useMemo(
        () => parseMicroModule3DSource(session ? session.initialConfig : null),
        [session]
    );

    const [historyStack, setHistoryStack] = useState(() => ({
        past: [],
        present: deepClone(parsedInitial.draft),
        future: [],
    }));
    const [activeTab, setActiveTab] = useState('devices'); // 'devices' | 'endDoors' | 'global'
    const [selectedUid, setSelectedUid] = useState(null);
    const [dragState, setDragState] = useState(null); // { uid, fromRow, targetRow, targetIndex }
    const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
    const [conflictError, setConflictError] = useState(false);
    const [applyBlockedPrompt, setApplyBlockedPrompt] = useState(false);

    const sceneApiRef = useRef(null);

    // Reset local draft session when opened on a target shape
    useEffect(() => {
        if (!open || !session) return;
        const fresh = parseMicroModule3DSource(session.initialConfig);
        const firstUid = (fresh.draft && fresh.draft.rows && Array.isArray(fresh.draft.rows.A) && fresh.draft.rows.A[0])
            ? fresh.draft.rows.A[0].uid
            : null;
        setHistoryStack({
            past: [],
            present: deepClone(fresh.draft),
            future: [],
        });
        setActiveTab('devices');
        setSelectedUid(firstUid);
        setDragState(null);
        setShowDiscardConfirm(false);
        setConflictError(false);
        setApplyBlockedPrompt(false);
    }, [open, session]);

    const draft = historyStack.present;
    const layout = useMemo(() => computeMicroModuleLayout(draft), [draft]);
    const validation = useMemo(() => validateMicroModule3DConfig(draft), [draft]);

    const baselineSignature = useMemo(
        () => JSON.stringify(parsedInitial.draft),
        [parsedInitial.draft]
    );
    const isDirty = useMemo(
        () => JSON.stringify(draft) !== baselineSignature,
        [draft, baselineSignature]
    );

    const pushDraft = useCallback((updater) => {
        setApplyBlockedPrompt(false);
        setHistoryStack((curr) => {
            const nextDraft = typeof updater === 'function'
                ? updater(deepClone(curr.present))
                : deepClone(updater);
            if (JSON.stringify(nextDraft) === JSON.stringify(curr.present)) {
                return curr;
            }
            const nextPast = curr.past.concat([deepClone(curr.present)]).slice(-50);
            return {
                past: nextPast,
                present: nextDraft,
                future: [],
            };
        });
    }, []);

    const handleLocalUndo = useCallback(() => {
        setHistoryStack((curr) => {
            if (curr.past.length === 0) return curr;
            const prev = curr.past[curr.past.length - 1];
            return {
                past: curr.past.slice(0, -1),
                present: deepClone(prev),
                future: [deepClone(curr.present)].concat(curr.future),
            };
        });
    }, []);

    const handleLocalRedo = useCallback(() => {
        setHistoryStack((curr) => {
            if (curr.future.length === 0) return curr;
            const next = curr.future[0];
            return {
                past: curr.past.concat([deepClone(curr.present)]),
                present: deepClone(next),
                future: curr.future.slice(1),
            };
        });
    }, []);

    const requestCancelOrClose = useCallback(() => {
        if (isDirty && !parsedInitial.readOnly) {
            setShowDiscardConfirm(true);
            return;
        }
        if (onClose) onClose();
    }, [isDirty, onClose, parsedInitial.readOnly]);

    // Capture keyboard events inside modal so DesignerApp window listener never fires canvas undo/delete
    useEffect(() => {
        if (!open) return undefined;
        const onCaptureKeyDown = (event) => {
            const tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
            const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
            const mod = event.ctrlKey || event.metaKey;

            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                if (showDiscardConfirm) {
                    setShowDiscardConfirm(false);
                } else {
                    requestCancelOrClose();
                }
                return;
            }

            if (mod && !isInput && (event.key === 'z' || event.key === 'Z')) {
                event.preventDefault();
                event.stopPropagation();
                if (event.shiftKey) {
                    handleLocalRedo();
                } else {
                    handleLocalUndo();
                }
                return;
            }

            if (mod && !isInput && (event.key === 'y' || event.key === 'Y')) {
                event.preventDefault();
                event.stopPropagation();
                handleLocalRedo();
                return;
            }

            // Shield host canvas shortcuts (Delete, Backspace, Ctrl+C/V/X/G/K, Arrow nudge)
            event.stopPropagation();
        };

        window.addEventListener('keydown', onCaptureKeyDown, true);
        return () => window.removeEventListener('keydown', onCaptureKeyDown, true);
    }, [open, showDiscardConfirm, requestCancelOrClose, handleLocalUndo, handleLocalRedo]);

    if (!open || !session) {
        return null;
    }

    // Locate selected device in draft.rows
    let selectedLocation = null;
    ROW_KEYS.forEach((rk) => {
        const list = (draft.rows && Array.isArray(draft.rows[rk])) ? draft.rows[rk] : [];
        list.forEach((item, index) => {
            if (item && getDeviceSelectKey(item, rk, index) === selectedUid) {
                selectedLocation = { rowKey: rk, index, device: item, rowLength: list.length };
            }
        });
    });

    const handleRepairCorrupted = (path) => {
        pushDraft((next) => repairStoredCorruptedPath(next, path));
    };

    const handleAddDevice = (rowKey, type, customWidthMm, prepend = false) => {
        const created = createNewDeviceForRow(draft, rowKey, type, customWidthMm);
        pushDraft((next) => {
            if (!next.rows) next.rows = { A: [], B: [] };
            if (!Array.isArray(next.rows[rowKey])) next.rows[rowKey] = [];
            if (prepend) {
                next.rows[rowKey].unshift(created);
            } else {
                next.rows[rowKey].push(created);
            }
            return clearStoredCorruptedPath(next, `rows.${rowKey}`);
        });
        setSelectedUid(created.uid);
        setActiveTab('devices');
    };

    const handleMoveDevice = (uid, targetRow, targetIndex) => {
        if (draft.rowMode === 'single' && targetRow === 'B') return;
        pushDraft((next) => {
            if (next.rowMode === 'single' && targetRow === 'B') return next;
            let removed = null;
            let sourceRow = null;
            let sourceIndex = -1;
            ROW_KEYS.forEach((rk) => {
                const arr = Array.isArray(next.rows[rk]) ? next.rows[rk] : [];
                const idx = arr.findIndex((it, i) => it && getDeviceSelectKey(it, rk, i) === uid);
                if (idx >= 0) {
                    sourceRow = rk;
                    sourceIndex = idx;
                    [removed] = arr.splice(idx, 1);
                }
            });
            if (!removed) return next;
            const destArr = Array.isArray(next.rows[targetRow]) ? next.rows[targetRow] : [];
            let insertAt = Math.max(0, Math.min(destArr.length, targetIndex));
            if (sourceRow === targetRow && sourceIndex < targetIndex) {
                insertAt = Math.max(0, Math.min(destArr.length, targetIndex - 1));
            }
            destArr.splice(insertAt, 0, removed);
            next.rows[targetRow] = destArr;
            return clearStoredCorruptedPath(next, `rows.${targetRow}`);
        });
    };

    const handleStepSelected = (delta) => {
        if (!selectedLocation) return;
        const { rowKey, index, rowLength } = selectedLocation;
        const nextIndex = index + delta;
        if (nextIndex < 0 || nextIndex >= rowLength) return;
        pushDraft((next) => {
            const arr = next.rows[rowKey];
            const tmp = arr[index];
            arr[index] = arr[nextIndex];
            arr[nextIndex] = tmp;
            return next;
        });
    };

    const handleSwitchSelectedRow = (targetRow) => {
        if (!selectedLocation || selectedLocation.rowKey === targetRow) return;
        if (draft.rowMode === 'single' && targetRow === 'B') return;
        const { index, device } = selectedLocation;
        pushDraft((next) => {
            if (next.rowMode === 'single' && targetRow === 'B') return next;
            next.rows[selectedLocation.rowKey] = (next.rows[selectedLocation.rowKey] || []).filter((_, i) => i !== index);
            if (!Array.isArray(next.rows[targetRow])) next.rows[targetRow] = [];
            next.rows[targetRow].push(deepClone(device));
            return clearStoredCorruptedPath(next, `rows.${targetRow}`);
        });
    };

    const handleRemoveSelected = () => {
        if (!selectedLocation) return;
        const { rowKey, index } = selectedLocation;
        let fallbackUid = null;
        const sameRow = draft.rows[rowKey] || [];
        if (sameRow[index + 1]) fallbackUid = getDeviceSelectKey(sameRow[index + 1], rowKey, index + 1);
        else if (sameRow[index - 1]) fallbackUid = getDeviceSelectKey(sameRow[index - 1], rowKey, index - 1);

        pushDraft((next) => {
            next.rows[rowKey] = (next.rows[rowKey] || []).filter((_, i) => i !== index);
            return next;
        });
        setSelectedUid(fallbackUid);
    };

    const handleUpdateSelectedField = (field, value) => {
        if (!selectedLocation) return;
        const { rowKey, index } = selectedLocation;
        pushDraft((next) => {
            const current = next.rows[rowKey][index];
            if (!current) return next;
            if (field === 'type') {
                next.rows[rowKey][index] = changeDeviceType(current, value);
            } else {
                const updated = { ...current };
                if (value === undefined) {
                    delete updated[field];
                } else {
                    updated[field] = value;
                }
                next.rows[rowKey][index] = updated;
            }
            return next;
        });
    };

    const handleAimEndDoor = (endKey) => {
        if (!sceneApiRef.current) return;
        sceneApiRef.current.setViewMode('orbit');
        // Rotate camera to clearly inspect front (+X) or rear (-X) door
        const current = sceneApiRef.current.getCameraAngles();
        const targetAz = endKey === 'rear' ? -72 : 68;
        const deltaAz = targetAz - current.azimuthDeg;
        sceneApiRef.current.applyOrbitDelta(-deltaAz / 0.42, 0);
    };

    const handleCaptureCurrentCamera = () => {
        if (!sceneApiRef.current) return;
        const angles = sceneApiRef.current.getCameraAngles();
        pushDraft((next) => {
            next.view = {
                ...next.view,
                azimuthDeg: angles.azimuthDeg,
                elevationDeg: angles.elevationDeg,
                zoom: angles.zoom,
            };
            return clearStoredCorruptedPath(next, 'view');
        });
    };

    const handleApplyClick = () => {
        if (parsedInitial.readOnly) {
            if (onClose) onClose();
            return;
        }
        if (!validation.valid) {
            setApplyBlockedPrompt(true);
            return;
        }
        const committedConfig = sanitizeDraftForCommit(draft);
        const initialSanitized = sanitizeDraftForCommit(parsedInitial.draft);

        // No-op Apply closes cleanly without creating an extra undo step on the host canvas,
        // unless the user explicitly repaired a structurally corrupted stored configuration.
        if (!parsedInitial.draft.__corrupted && JSON.stringify(committedConfig) === JSON.stringify(initialSanitized)) {
            if (onClose) onClose();
            return;
        }

        if (typeof onApply === 'function') {
            const outcome = onApply(committedConfig, session);
            if (outcome && outcome.conflict) {
                setConflictError(true);
                return;
            }
        }
        if (onClose) onClose();
    };

    // Projected row lengths while dragging across rows
    const projectedLengths = (() => {
        if (!dragState) {
            return {
                lenA: layout.lengthAMm,
                lenB: layout.lengthBMm,
                diff: Math.abs(layout.lengthAMm - layout.lengthBMm),
            };
        }
        const item = layout.allByUid[dragState.uid];
        const w = item ? item.widthMm : 0;
        let lenA = layout.lengthAMm;
        let lenB = layout.lengthBMm;
        if (dragState.fromRow !== dragState.targetRow) {
            if (dragState.fromRow === 'A') {
                lenA -= w;
                lenB += w;
            } else {
                lenB -= w;
                lenA += w;
            }
        }
        return { lenA, lenB, diff: Math.abs(lenA - lenB) };
    })();

    const getDeviceIssues = (rowKey, idx) => {
        const prefix = `rows.${rowKey}[${idx}]`;
        return validation.issues.filter((it) => it.path === prefix || it.path.startsWith(`${prefix}.`));
    };

    const renderRowStrip = (rowKey) => {
        const items = (draft.rows && Array.isArray(draft.rows[rowKey])) ? draft.rows[rowKey] : [];
        const rowLabel = rowKey === 'B' ? t('microModule3D.rowB') : t('microModule3D.rowA');
        const isShortGapRow = layout.rowMode === 'double' && layout.gap.hasGap && layout.gap.shortRow === rowKey;
        const rowEmptyErrors = validation.errors.filter((e) => e.path === `rows.${rowKey}`);

        return (
            <div key={rowKey}>
                <div className="mm3d-row-strip-line" data-row-strip={rowKey}>
                    <span className="mm3d-row-strip-label">{rowLabel}</span>
                    <div
                        className="mm3d-row-strip-scroll"
                        onDragOver={(e) => {
                            e.preventDefault();
                            if (dragState && (dragState.targetRow !== rowKey || dragState.targetIndex !== items.length)) {
                                setDragState((prev) => (prev ? { ...prev, targetRow: rowKey, targetIndex: items.length } : prev));
                            }
                        }}
                        onDrop={(e) => {
                            e.preventDefault();
                            if (dragState) {
                                handleMoveDevice(dragState.uid, dragState.targetRow, dragState.targetIndex);
                                setDragState(null);
                            }
                        }}
                    >
                        {isShortGapRow && (
                            <button
                                type="button"
                                className="mm3d-strip-add-btn is-gap-fill"
                                onClick={() => handleAddDevice(rowKey, 'blank', layout.gap.gapMm, true)}
                            >
                                {t('microModule3D.fillGapBlank').replace('{gap}', String(layout.gap.gapMm))}
                            </button>
                        )}
                        {items.map((item, idx) => {
                            const itemKey = getDeviceSelectKey(item, rowKey, idx);
                            const isSelected = itemKey === selectedUid;
                            const isDropBefore = Boolean(
                                dragState
                                && dragState.targetRow === rowKey
                                && dragState.targetIndex === idx
                            );
                            const hasItemError = getDeviceIssues(rowKey, idx).some((i) => i.severity === 'error');
                            const isItemBound = Boolean(
                                item && (
                                    (item.type === 'it' && item.assetBinding && item.assetBinding.cabinetId)
                                    || ((item.type === 'cooling' || item.type === 'power') && item.telemetryBinding && item.telemetryBinding.deviceId)
                                )
                            );
                            return (
                                <button
                                    key={itemKey}
                                    type="button"
                                    draggable={!parsedInitial.readOnly}
                                    data-strip-uid={itemKey}
                                    data-strip-code={item && item.code}
                                    data-bound={isItemBound ? 'true' : undefined}
                                    className={`mm3d-strip-chip is-${(item && item.type) || 'it'}${isSelected ? ' is-selected' : ''}${isDropBefore ? ' is-drop-before' : ''}${isItemBound ? ' is-bound' : ''}`}
                                    style={hasItemError ? { borderColor: '#dc2626', background: '#fef2f2', color: '#b91c1c' } : undefined}
                                    onClick={() => {
                                        setSelectedUid(itemKey);
                                        setActiveTab('devices');
                                    }}
                                    onDragStart={(e) => {
                                        if (e.dataTransfer) {
                                            e.dataTransfer.effectAllowed = 'move';
                                            e.dataTransfer.setData('text/plain', itemKey);
                                        }
                                        setDragState({
                                            uid: itemKey,
                                            fromRow: rowKey,
                                            targetRow: rowKey,
                                            targetIndex: idx,
                                        });
                                    }}
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const after = e.clientX > rect.left + rect.width / 2;
                                        const nextIdx = after ? idx + 1 : idx;
                                        if (dragState && (dragState.targetRow !== rowKey || dragState.targetIndex !== nextIdx)) {
                                            setDragState((prev) => (prev ? { ...prev, targetRow: rowKey, targetIndex: nextIdx } : prev));
                                        }
                                    }}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (dragState) {
                                            handleMoveDevice(dragState.uid, dragState.targetRow, dragState.targetIndex);
                                            setDragState(null);
                                        }
                                    }}
                                    onDragEnd={() => setDragState(null)}
                                >
                                    <span className="mm3d-strip-grip" aria-hidden="true">{'\u22ee\u22ee'}</span>
                                    <span>{(item && item.code) || `#${idx + 1}`}</span>
                                    {isItemBound && <span className="mm3d-strip-bound-dot" aria-hidden="true" />}
                                </button>
                            );
                        })}

                        <div className="mm3d-strip-add-group">
                            <button
                                type="button"
                                className="mm3d-strip-add-btn"
                                onClick={() => handleAddDevice(rowKey, 'it')}
                            >
                                {t('microModule3D.addIt')}
                            </button>
                            <button
                                type="button"
                                className="mm3d-strip-add-btn"
                                onClick={() => handleAddDevice(rowKey, 'cooling')}
                            >
                                {t('microModule3D.addCooling')}
                            </button>
                            <button
                                type="button"
                                className="mm3d-strip-add-btn"
                                onClick={() => handleAddDevice(rowKey, 'power')}
                            >
                                {t('microModule3D.addPower')}
                            </button>
                            <button
                                type="button"
                                className="mm3d-strip-add-btn"
                                onClick={() => handleAddDevice(rowKey, 'blank')}
                            >
                                {t('microModule3D.addBlank')}
                            </button>
                        </div>
                    </div>
                </div>
                {rowEmptyErrors.map((err, i) => (
                    <div key={i} className="mm3d-inline-error" role="alert" style={{ marginLeft: 46 }}>
                        <span>{err.message}</span>
                        {err.params && err.params.repairable && (
                            <button
                                type="button"
                                className="mm3d-repair-inline-btn"
                                data-repair-path={err.path}
                                onClick={() => handleRepairCorrupted(err.path)}
                            >
                                {t('microModule3D.repairCorruptedField')}
                            </button>
                        )}
                    </div>
                ))}
            </div>
        );
    };

    const renderDevicePropertyInspector = () => {
        if (!selectedLocation) {
            return (
                <div className="mm3d-panel-section">
                    <div className="mm3d-alert-box is-info">
                        {t('microModule3D.selectDeviceHint')}
                    </div>
                </div>
            );
        }
        const { rowKey, index, device, rowLength } = selectedLocation;
        const itemIssues = getDeviceIssues(rowKey, index);
        const codeErr = itemIssues.find((i) => i.code === 'empty-device-code' || i.code === 'duplicate-device-code');
        const uErr = itemIssues.find((i) => i.code === 'missing-u-capacity' || i.code === 'unexpected-u-capacity');
        const dimErrors = itemIssues.filter((i) => i.code === 'invalid-device-dimension');
        const hostErr = itemIssues.find((i) => i.code === 'invalid-source-host');

        return (
            <div className="mm3d-panel-section" data-testid="mm3d-device-inspector">
                <h3 className="mm3d-panel-heading">
                    <span className={`mm3d-type-dot is-${device.type || 'it'}`} />
                    <span>{DEVICE_TYPES.includes(device.type) ? t(`microModule3D.type_${device.type}`) : t('microModule3D.tabDeviceAttr')}</span>
                </h3>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.deviceCode')}</span>
                    <input
                        type="text"
                        aria-label={t('microModule3D.deviceCode')}
                        className={`mm3d-input${codeErr ? ' is-invalid' : ''}`}
                        value={device.code == null ? '' : String(device.code)}
                        onChange={(e) => handleUpdateSelectedField('code', e.target.value)}
                    />
                    {codeErr && <span className="mm3d-inline-error" role="alert">{codeErr.message}</span>}
                </label>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.deviceName')}</span>
                    <input
                        type="text"
                        aria-label={t('microModule3D.deviceName')}
                        className="mm3d-input"
                        placeholder={t('microModule3D.deviceNamePlaceholder')}
                        value={device.name == null ? '' : String(device.name)}
                        onChange={(e) => handleUpdateSelectedField('name', e.target.value)}
                    />
                </label>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.deviceType')}</span>
                    <select
                        aria-label={t('microModule3D.deviceType')}
                        className="mm3d-select"
                        value={DEVICE_TYPES.includes(device.type) ? device.type : 'it'}
                        onChange={(e) => handleUpdateSelectedField('type', e.target.value)}
                    >
                        {DEVICE_TYPES.map((tp) => (
                            <option key={tp} value={tp}>
                                {t(`microModule3D.type_${tp}`)}
                            </option>
                        ))}
                    </select>
                </label>

                <div className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.belongRow')}</span>
                    <div className="mm3d-segmented">
                        {ROW_KEYS.map((rk) => (
                            <button
                                key={rk}
                                type="button"
                                disabled={draft.rowMode === 'single' && rk === 'B'}
                                className={`mm3d-segmented-item${rowKey === rk ? ' is-active' : ''}`}
                                onClick={() => handleSwitchSelectedRow(rk)}
                            >
                                {rk === 'B' ? t('microModule3D.rowB') : t('microModule3D.rowA')}
                            </button>
                        ))}
                    </div>
                </div>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{`${t('microModule3D.widthMm')} (mm)`}</span>
                    <input
                        type="number"
                        aria-label={t('microModule3D.widthMm')}
                        className={`mm3d-input${dimErrors.some((d) => d.params && d.params.field === 'widthMm') ? ' is-invalid' : ''}`}
                        value={device.widthMm === undefined ? '' : device.widthMm}
                        onChange={(e) => handleUpdateSelectedField('widthMm', parseInputNumber(e.target.value))}
                    />
                </label>

                <div className="mm3d-field-row-2">
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{`${t('microModule3D.depthMm')} (mm)`}</span>
                        <input
                            type="number"
                            aria-label={t('microModule3D.depthMm')}
                            className={`mm3d-input${dimErrors.some((d) => d.params && d.params.field === 'depthMm') ? ' is-invalid' : ''}`}
                            value={device.depthMm === undefined ? '' : device.depthMm}
                            onChange={(e) => handleUpdateSelectedField('depthMm', parseInputNumber(e.target.value))}
                        />
                    </label>
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{`${t('microModule3D.heightMm')} (mm)`}</span>
                        <input
                            type="number"
                            aria-label={t('microModule3D.heightMm')}
                            className={`mm3d-input${dimErrors.some((d) => d.params && d.params.field === 'heightMm') ? ' is-invalid' : ''}`}
                            value={device.heightMm === undefined ? '' : device.heightMm}
                            onChange={(e) => handleUpdateSelectedField('heightMm', parseInputNumber(e.target.value))}
                        />
                    </label>
                </div>

                {dimErrors.map((err, i) => (
                    <div key={i} className="mm3d-inline-error" role="alert">{err.message}</div>
                ))}

                {device.type === 'it' && (
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{`${t('microModule3D.uCapacity')} (U)`}</span>
                        <input
                            type="number"
                            aria-label={t('microModule3D.uCapacity')}
                            className={`mm3d-input${uErr ? ' is-invalid' : ''}`}
                            value={device.uCapacity === undefined ? '' : device.uCapacity}
                            onChange={(e) => handleUpdateSelectedField('uCapacity', parseInputNumber(e.target.value))}
                        />
                        {uErr && <span className="mm3d-inline-error" role="alert">{uErr.message}</span>}
                    </label>
                )}

                {device.type !== 'it' && uErr && (
                    <div className="mm3d-inline-error" role="alert">{uErr.message}</div>
                )}

                {device.type === 'it' && (
                    <RackAssetBindingEditor
                        value={device.assetBinding}
                        onChange={(nextBinding) => handleUpdateSelectedField('assetBinding', nextBinding)}
                    />
                )}

                {(device.type === 'cooling' || device.type === 'power') && (
                    <TelemetryDeviceBindingEditor
                        value={device.telemetryBinding}
                        targetType={device.type}
                        sourceHostError={hostErr || null}
                        onChange={(nextBinding) => handleUpdateSelectedField('telemetryBinding', nextBinding)}
                    />
                )}

                <div className="mm3d-field-row-2" style={{ marginTop: 4 }}>
                    <button
                        type="button"
                        className="mm3d-btn"
                        disabled={index <= 0}
                        onClick={() => handleStepSelected(-1)}
                    >
                        {t('microModule3D.movePrev')}
                    </button>
                    <button
                        type="button"
                        className="mm3d-btn"
                        disabled={index >= rowLength - 1}
                        onClick={() => handleStepSelected(1)}
                    >
                        {t('microModule3D.moveNext')}
                    </button>
                </div>

                <button
                    type="button"
                    className="mm3d-btn is-danger"
                    onClick={handleRemoveSelected}
                >
                    {t('microModule3D.removeDevice')}
                </button>
            </div>
        );
    };

    const renderGlobalSettingsPanel = () => {
        const nameErr = validation.errors.find((e) => e.path === 'name');
        const aisleErr = validation.errors.find((e) => e.path === 'aisleWidthMm');
        const viewErr = validation.errors.find((e) => e.path === 'view');
        const stripHostErr = validation.errors.find((e) => e.path === 'alarmLightStrip.sourceHost');
        const app = draft.appearance || {};
        const vw = draft.view || {};

        return (
            <div className="mm3d-panel-section" data-testid="mm3d-global-settings">
                <h3 className="mm3d-panel-heading">{t('microModule3D.tabGlobal')}</h3>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.moduleName')}</span>
                    <input
                        type="text"
                        aria-label={t('microModule3D.moduleName')}
                        className={`mm3d-input${nameErr ? ' is-invalid' : ''}`}
                        value={draft.name == null ? '' : String(draft.name)}
                        onChange={(e) => pushDraft((next) => ({ ...next, name: e.target.value }))}
                    />
                    {nameErr && <span className="mm3d-inline-error" role="alert">{nameErr.message}</span>}
                </label>

                <div className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.rowMode')}</span>
                    <div className="mm3d-segmented">
                        {['double', 'single'].map((rm) => (
                            <button
                                key={rm}
                                type="button"
                                className={`mm3d-segmented-item${draft.rowMode === rm ? ' is-active' : ''}`}
                                onClick={() => {
                                    pushDraft((next) => clearStoredCorruptedPath({ ...next, rowMode: rm }, 'rowMode'));
                                    if (rm === 'single') {
                                        if (selectedLocation && selectedLocation.rowKey === 'B') {
                                            const firstA = draft.rows && Array.isArray(draft.rows.A) && draft.rows.A[0];
                                            setSelectedUid(firstA ? getDeviceSelectKey(firstA, 'A', 0) : null);
                                        }
                                        if (sceneApiRef.current && typeof sceneApiRef.current.setViewMode === 'function') {
                                            const stats = typeof sceneApiRef.current.getDebugStats === 'function'
                                                ? sceneApiRef.current.getDebugStats()
                                                : null;
                                            if (!stats || stats.viewMode === 'inside') {
                                                sceneApiRef.current.setViewMode('orbit');
                                            }
                                        }
                                    }
                                }}
                            >
                                {t(`microModule3D.rowMode_${rm}`)}
                            </button>
                        ))}
                    </div>
                </div>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.aisleWidthMm')}</span>
                    <input
                        type="number"
                        aria-label={t('microModule3D.aisleWidthMm')}
                        className={`mm3d-input${aisleErr ? ' is-invalid' : ''}`}
                        value={draft.aisleWidthMm === undefined ? '' : draft.aisleWidthMm}
                        onChange={(e) => pushDraft((next) => ({
                            ...next,
                            aisleWidthMm: parseInputNumber(e.target.value),
                        }))}
                    />
                    {aisleErr && <span className="mm3d-inline-error" role="alert">{aisleErr.message}</span>}
                </label>

                <label className="mm3d-check-row">
                    <span>{t('microModule3D.showRoof')}</span>
                    <input
                        type="checkbox"
                        checked={app.roof !== false}
                        onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                            ...next,
                            appearance: { ...next.appearance, roof: e.target.checked },
                        }, 'appearance'))}
                    />
                </label>
                <label className="mm3d-check-row">
                    <span>{t('microModule3D.showTrays')}</span>
                    <input
                        type="checkbox"
                        checked={app.trays !== false}
                        onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                            ...next,
                            appearance: { ...next.appearance, trays: e.target.checked },
                        }, 'appearance'))}
                    />
                </label>
                <label className="mm3d-check-row">
                    <span>{t('microModule3D.showLabels')}</span>
                    <input
                        type="checkbox"
                        checked={app.labels !== false}
                        onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                            ...next,
                            appearance: { ...next.appearance, labels: e.target.checked },
                        }, 'appearance'))}
                    />
                </label>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.backgroundMode')}</span>
                    <select
                        aria-label={t('microModule3D.backgroundMode')}
                        className="mm3d-select"
                        value={app.background || 'light'}
                        onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                            ...next,
                            appearance: { ...next.appearance, background: e.target.value },
                        }, 'appearance'))}
                    >
                        {BACKGROUND_MODES.map((bg) => (
                            <option key={bg} value={bg}>
                                {t(`microModule3D.bg_${bg}`)}
                            </option>
                        ))}
                    </select>
                </label>

                <AlarmLightStripEditor
                    value={draft.alarmLightStrip}
                    sourceHostError={stripHostErr || null}
                    onChange={(nextStrip) => pushDraft((next) => {
                        const updated = { ...next };
                        if (nextStrip) {
                            updated.alarmLightStrip = nextStrip;
                        } else {
                            delete updated.alarmLightStrip;
                        }
                        return updated;
                    })}
                />

                <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', width: '100%' }} />
                <h4 className="mm3d-panel-heading" style={{ fontSize: 13 }}>{t('microModule3D.cameraSection')}</h4>

                <button
                    type="button"
                    className="mm3d-btn"
                    onClick={handleCaptureCurrentCamera}
                >
                    {t('microModule3D.useCurrentView')}
                </button>

                <div className="mm3d-field-row-2">
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.azimuthDeg')}</span>
                        <input
                            type="number"
                            className="mm3d-input"
                            value={vw.azimuthDeg === undefined ? '' : vw.azimuthDeg}
                            onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                                ...next,
                                view: { ...next.view, azimuthDeg: parseInputNumber(e.target.value) },
                            }, 'view'))}
                        />
                    </label>
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.elevationDeg')}</span>
                        <input
                            type="number"
                            className="mm3d-input"
                            value={vw.elevationDeg === undefined ? '' : vw.elevationDeg}
                            onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                                ...next,
                                view: { ...next.view, elevationDeg: parseInputNumber(e.target.value) },
                            }, 'view'))}
                        />
                    </label>
                </div>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.zoomLevel')}</span>
                    <input
                        type="number"
                        step="0.1"
                        className="mm3d-input"
                        value={vw.zoom === undefined ? '' : vw.zoom}
                        onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                            ...next,
                            view: { ...next.view, zoom: parseInputNumber(e.target.value) },
                        }, 'view'))}
                    />
                </label>

                <label className="mm3d-check-row">
                    <span>{t('microModule3D.autoRotateSwitch')}</span>
                    <input
                        type="checkbox"
                        checked={vw.autoRotate !== false}
                        onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                            ...next,
                            view: { ...next.view, autoRotate: e.target.checked },
                        }, 'view'))}
                    />
                </label>

                <div className="mm3d-field-row-2">
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.rotateDirection')}</span>
                        <select
                            className="mm3d-select"
                            value={vw.direction || 'cw'}
                            onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                                ...next,
                                view: { ...next.view, direction: e.target.value },
                            }, 'view'))}
                        >
                            {ROTATE_DIRECTIONS.map((dir) => (
                                <option key={dir} value={dir}>
                                    {t(`microModule3D.dir_${dir}`)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.rotateSpeed')}</span>
                        <input
                            type="number"
                            className="mm3d-input"
                            value={vw.speedDegPerSec === undefined ? '' : vw.speedDegPerSec}
                            onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                                ...next,
                                view: { ...next.view, speedDegPerSec: parseInputNumber(e.target.value) },
                            }, 'view'))}
                        />
                    </label>
                </div>

                <label className="mm3d-field">
                    <span className="mm3d-field-label">{t('microModule3D.resumeDelayMs')}</span>
                    <input
                        type="number"
                        step="500"
                        className="mm3d-input"
                        value={vw.resumeDelayMs === undefined ? '' : vw.resumeDelayMs}
                        onChange={(e) => pushDraft((next) => clearStoredCorruptedPath({
                            ...next,
                            view: { ...next.view, resumeDelayMs: parseInputNumber(e.target.value) },
                        }, 'view'))}
                    />
                </label>

                {viewErr && <div className="mm3d-inline-error" role="alert">{viewErr.message}</div>}
            </div>
        );
    };

    const renderThermalPanel = () => (
        <div className="mm3d-panel-section" data-testid="mm3d-thermal-settings">
            <h3 className="mm3d-panel-heading">{t('microModule3D.tabThermal')}</h3>
            <ThermalOverlayEditor
                value={draft.thermalOverlay}
                onChange={(nextThermal) => pushDraft((next) => {
                    const updated = { ...next };
                    if (nextThermal) {
                        updated.thermalOverlay = nextThermal;
                    } else {
                        delete updated.thermalOverlay;
                    }
                    return updated;
                })}
            />
        </div>
    );

    const renderCommandControlPanel = () => (
        <div className="mm3d-panel-section" data-testid="mm3d-command-control-settings">
            <h3 className="mm3d-panel-heading">{t('microModule3D.tabCommandControl')}</h3>
            <CommandControlEditor
                value={draft.commandControl}
                onChange={(nextCommandControl) => pushDraft((next) => {
                    const updated = { ...next };
                    if (nextCommandControl) {
                        updated.commandControl = nextCommandControl;
                    } else {
                        delete updated.commandControl;
                    }
                    return updated;
                })}
            />
        </div>
    );

    const renderVideoMonitorPanel = () => (
        <div className="mm3d-panel-section" data-testid="mm3d-video-monitor-settings">
            <h3 className="mm3d-panel-heading">{t('microModule3D.tabVideoMonitor')}</h3>
            <VideoMonitorEditor
                value={draft.videoMonitor}
                onChange={(nextVideoMonitor) => pushDraft((next) => {
                    const updated = { ...next };
                    if (nextVideoMonitor) {
                        updated.videoMonitor = nextVideoMonitor;
                    } else {
                        delete updated.videoMonitor;
                    }
                    return updated;
                })}
            />
        </div>
    );

    const renderAssetOverlayPanel = () => {
        const ao = normalizeAssetOverlayConfig(draft.assetOverlay);
        const updateAo = (patch) => pushDraft((next) => {
            const base = normalizeAssetOverlayConfig(next.assetOverlay);
            return {
                ...next,
                assetOverlay: {
                    ...base,
                    ...patch,
                    slots: patch.slots ? { ...base.slots, ...patch.slots } : base.slots,
                    topBindings: patch.topBindings !== undefined ? patch.topBindings : base.topBindings,
                    slotConfigs: patch.slotConfigs ? { ...base.slotConfigs, ...patch.slotConfigs } : base.slotConfigs,
                },
            };
        });
        const applyPreset = (presetKey) => {
            const preset = COCKPIT_PRESETS[presetKey];
            if (!preset) return;
            updateAo({
                enabled: true,
                topKind: preset.topKind,
                showTop: preset.showTop,
                showLeft: preset.showLeft,
                showRight: preset.showRight,
                slots: { ...preset.slots },
            });
        };
        const slotOptionLabel = (val) => {
            if (val === 'none') return t('microModule3D.slot_none');
            return t(`microModule3D.slot_${val.replace(':', '_')}`);
        };
        return (
            <div className="mm3d-panel-section" data-testid="mm3d-asset-overlay-settings">
                <h3 className="mm3d-panel-heading">{t('microModule3D.assetOverlaySection')}</h3>
                <label className="mm3d-check-row">
                    <span>{t('microModule3D.assetOverlayEnable')}</span>
                    <input
                        type="checkbox"
                        checked={ao.enabled}
                        onChange={(e) => updateAo({ enabled: e.target.checked })}
                    />
                </label>
                <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.5 }}>
                    {t('microModule3D.assetOverlayHint')}
                </div>
                {ao.enabled && (
                    <>
                        <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', width: '100%' }} />
                        <div className="mm3d-field">
                            <span className="mm3d-field-label">{t('microModule3D.cockpitPresetsLabel')}</span>
                            <div className="mm3d-segmented">
                                <button type="button" className="mm3d-segmented-item" onClick={() => applyPreset('asset')}>
                                    {t('microModule3D.cockpitPresetAsset')}
                                </button>
                                <button type="button" className="mm3d-segmented-item" onClick={() => applyPreset('dcim')}>
                                    {t('microModule3D.cockpitPresetDcim')}
                                </button>
                                <button type="button" className="mm3d-segmented-item" onClick={() => applyPreset('hybrid')}>
                                    {t('microModule3D.cockpitPresetHybrid')}
                                </button>
                                <button type="button" className="mm3d-segmented-item" onClick={() => applyPreset('topOnly')}>
                                    {t('microModule3D.cockpitPresetTopOnly')}
                                </button>
                            </div>
                        </div>

                        <label className="mm3d-field">
                            <span className="mm3d-field-label">{t('microModule3D.cockpitTopSlot')}</span>
                            <select
                                className="mm3d-select"
                                value={ao.showTop ? ao.topKind : 'none'}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    updateAo({ topKind: val, showTop: val !== 'none' });
                                }}
                            >
                                {COCKPIT_TOP_KINDS.map((tk) => (
                                    <option key={tk} value={tk}>
                                        {t(`microModule3D.topKind_${tk}`)}
                                    </option>
                                ))}
                            </select>
                        </label>

                        {ao.showTop && ['dcimKpi', 'hybridKpi', 'energyKpi'].includes(ao.topKind) && (
                            <details className="mm3d-cockpit-details">
                                <summary>{t('microModule3D.cockpitTopManualBind')}</summary>
                                <CockpitPointBindingEditor
                                    fixedCount={4}
                                    bindings={ao.topBindings}
                                    slotLabels={['KPI 1', 'KPI 2', 'KPI 3', 'KPI 4']}
                                    onChange={(nextBindings) => updateAo({ topBindings: nextBindings })}
                                />
                            </details>
                        )}

                        <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', width: '100%' }} />
                        <h4 className="mm3d-panel-heading" style={{ fontSize: 13 }}>{t('microModule3D.cockpitSlotsHeading')}</h4>
                        <label className="mm3d-check-row">
                            <span>{t('microModule3D.assetOverlayShowLeft')}</span>
                            <input
                                type="checkbox"
                                checked={ao.showLeft}
                                onChange={(e) => updateAo({ showLeft: e.target.checked })}
                            />
                        </label>
                        <label className="mm3d-check-row">
                            <span>{t('microModule3D.assetOverlayShowRight')}</span>
                            <input
                                type="checkbox"
                                checked={ao.showRight}
                                onChange={(e) => updateAo({ showRight: e.target.checked })}
                            />
                        </label>

                        {COCKPIT_SLOT_KEYS.filter((slotKey) => (
                            (slotKey.startsWith('left') && ao.showLeft)
                            || (slotKey.startsWith('right') && ao.showRight)
                        )).map((slotKey) => {
                            const currentVal = ao.slots[slotKey] || 'none';
                            const slotCfg = (ao.slotConfigs && ao.slotConfigs[slotKey]) || { title: '', bindings: [] };
                            return (
                                <div key={slotKey} className="mm3d-slot-config-block">
                                    <label className="mm3d-field">
                                        <span className="mm3d-field-label">{t(`microModule3D.pos_${slotKey}`)}</span>
                                        <select
                                            className="mm3d-select"
                                            value={currentVal}
                                            onChange={(e) => updateAo({ slots: { [slotKey]: e.target.value } })}
                                        >
                                            <option value="none">{t('microModule3D.slot_none')}</option>
                                            <optgroup label={t('microModule3D.slotGroupAsset')}>
                                                {COCKPIT_ASSET_SLOT_KINDS.map((kindVal) => (
                                                    <option key={kindVal} value={kindVal}>
                                                        {slotOptionLabel(kindVal)}
                                                    </option>
                                                ))}
                                            </optgroup>
                                            <optgroup label={t('microModule3D.slotGroupDcim')}>
                                                {COCKPIT_DCIM_SLOT_KINDS.map((kindVal) => (
                                                    <option key={kindVal} value={kindVal}>
                                                        {slotOptionLabel(kindVal)}
                                                    </option>
                                                ))}
                                            </optgroup>
                                        </select>
                                    </label>
                                    {currentVal === 'dcim:customTelemetry' && (
                                        <div className="mm3d-slot-custom-body">
                                            <input
                                                type="text"
                                                className="mm3d-input"
                                                placeholder={t('microModule3D.cockpitCustomTitlePlaceholder')}
                                                value={slotCfg.title || ''}
                                                onChange={(e) => updateAo({
                                                    slotConfigs: {
                                                        [slotKey]: { ...slotCfg, title: e.target.value },
                                                    },
                                                })}
                                            />
                                            <CockpitPointBindingEditor
                                                bindings={slotCfg.bindings || []}
                                                onChange={(nextBindings) => updateAo({
                                                    slotConfigs: {
                                                        [slotKey]: { ...slotCfg, bindings: nextBindings },
                                                    },
                                                })}
                                            />
                                        </div>
                                    )}
                                </div>
                            );
                        })}

                        <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', width: '100%' }} />
                        <label className="mm3d-check-row">
                            <span>{t('microModule3D.assetOverlayDefaultHidden')}</span>
                            <input
                                type="checkbox"
                                checked={ao.defaultHidden}
                                onChange={(e) => updateAo({ defaultHidden: e.target.checked })}
                            />
                        </label>
                    </>
                )}
            </div>
        );
    };

    return (
        <div
            className="mm3d-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={t('microModule3D.editorTitle')}
            data-testid="micromodule3d-editor-modal"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) {
                    requestCancelOrClose();
                }
            }}
        >
            <div className="mm3d-modal-window">
                <header className="mm3d-modal-topbar">
                    <div className="mm3d-modal-title-group">
                        <span className="mm3d-cube-badge">3D</span>
                        <span className="mm3d-modal-title">{t('microModule3D.editorTitle')}</span>
                        <span className="mm3d-modal-module-name">
                            {String((draft && draft.name) || t('microModule3D.defaultModuleName'))}
                        </span>
                    </div>

                    {!parsedInitial.readOnly && (
                        <nav className="mm3d-modal-nav" aria-label={t('microModule3D.editorTitle')}>
                            <button
                                type="button"
                                className={`mm3d-nav-tab${activeTab === 'devices' ? ' is-active' : ''}`}
                                onClick={() => setActiveTab('devices')}
                            >
                                {t('microModule3D.tabDevices')}
                            </button>
                            <button
                                type="button"
                                className={`mm3d-nav-tab${activeTab === 'endDoors' ? ' is-active' : ''}`}
                                onClick={() => setActiveTab('endDoors')}
                            >
                                {t('microModule3D.tabEndDoors')}
                            </button>
                            <button
                                type="button"
                                className={`mm3d-nav-tab${activeTab === 'global' ? ' is-active' : ''}`}
                                onClick={() => setActiveTab('global')}
                            >
                                {t('microModule3D.tabGlobal')}
                            </button>
                            <button
                                type="button"
                                className={`mm3d-nav-tab${activeTab === 'thermal' ? ' is-active' : ''}`}
                                onClick={() => setActiveTab('thermal')}
                            >
                                {t('microModule3D.tabThermal')}
                            </button>
                            <button
                                type="button"
                                className={`mm3d-nav-tab${activeTab === 'assetOverlay' ? ' is-active' : ''}`}
                                onClick={() => setActiveTab('assetOverlay')}
                            >
                                {t('microModule3D.tabAssetOverlay')}
                            </button>
                            <button
                                type="button"
                                className={`mm3d-nav-tab${activeTab === 'commandControl' ? ' is-active' : ''}`}
                                data-testid="mm3d-tab-command-control"
                                onClick={() => setActiveTab('commandControl')}
                            >
                                {t('microModule3D.tabCommandControl')}
                            </button>
                            <button
                                type="button"
                                className={`mm3d-nav-tab${activeTab === 'videoMonitor' ? ' is-active' : ''}`}
                                data-testid="mm3d-tab-video-monitor"
                                onClick={() => setActiveTab('videoMonitor')}
                            >
                                {t('microModule3D.tabVideoMonitor')}
                            </button>
                        </nav>
                    )}

                    <div className="mm3d-modal-actions">
                        {!parsedInitial.readOnly && (
                            <>
                                <button
                                    type="button"
                                    className="mm3d-btn"
                                    disabled={historyStack.past.length === 0}
                                    onClick={handleLocalUndo}
                                >
                                    {t('microModule3D.undo')}
                                </button>
                                <button
                                    type="button"
                                    className="mm3d-btn"
                                    disabled={historyStack.future.length === 0}
                                    onClick={handleLocalRedo}
                                >
                                    {t('microModule3D.redo')}
                                </button>
                            </>
                        )}
                        <button
                            type="button"
                            className="mm3d-btn"
                            onClick={requestCancelOrClose}
                        >
                            {t('microModule3D.cancel')}
                        </button>
                        {!parsedInitial.readOnly && (
                            <button
                                type="button"
                                className="mm3d-btn is-primary"
                                onClick={handleApplyClick}
                            >
                                {t('microModule3D.apply')}
                            </button>
                        )}
                    </div>
                </header>

                {parsedInitial.readOnly ? (
                    <div className="mm3d-modal-body" style={{ padding: 32 }}>
                        <div className="mm3d-readonly-screen">
                            <strong>{String((draft && draft.name) || t('microModule3D.title'))}</strong>
                            <p>
                                {t('microModule3D.readOnlyVersionNotice')
                                    .replace('{version}', String(parsedInitial.unknownVersion))}
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="mm3d-modal-body">
                        <div className="mm3d-modal-left">
                            <div className="mm3d-modal-viewport-wrap">
                                <MicroModule3DViewport
                                    editorMode
                                    showCockpitPreview={activeTab === 'assetOverlay'}
                                    config={draft}
                                    selectedUid={selectedUid}
                                    onSelectDevice={(uid) => {
                                        setSelectedUid(uid);
                                    }}
                                    sceneApiRef={sceneApiRef}
                                />
                            </div>

                            <div className="mm3d-row-editor-panel">
                                <div className="mm3d-row-editor-head">
                                    <span className="mm3d-row-editor-title">{t('microModule3D.tabDevices')}</span>
                                    <span className="mm3d-row-editor-projected">
                                        {draft.rowMode === 'double'
                                            ? t('microModule3D.projectedLength')
                                                .replace('{lenA}', String(projectedLengths.lenA))
                                                .replace('{lenB}', String(projectedLengths.lenB))
                                                .replace('{diff}', String(projectedLengths.diff))
                                            : `${t('microModule3D.rowA')}: ${projectedLengths.lenA} mm · ${t('microModule3D.dragReorderHint')}`}
                                    </span>
                                </div>

                                {renderRowStrip('A')}
                                {draft.rowMode === 'double' && renderRowStrip('B')}
                            </div>
                        </div>

                        <aside className="mm3d-modal-right">
                            {conflictError && (
                                <div className="mm3d-alert-box is-error" role="alert">
                                    <div>{t('microModule3D.concurrentConflict')}</div>
                                    {onReloadLatest && (
                                        <button
                                            type="button"
                                            className="mm3d-btn"
                                            style={{ marginTop: 8, width: '100%' }}
                                            onClick={() => {
                                                setConflictError(false);
                                                onReloadLatest();
                                            }}
                                        >
                                            {t('microModule3D.reloadFromCanvas')}
                                        </button>
                                    )}
                                </div>
                            )}

                            {(applyBlockedPrompt || !validation.valid) && validation.errors.length > 0 && (
                                <div className="mm3d-alert-box is-error" role="alert">
                                    <div>
                                        {t('microModule3D.fixErrorsBeforeApply')
                                            .replace('{count}', String(validation.errors.length))}
                                    </div>
                                    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                                        {validation.errors.slice(0, 6).map((err, i) => (
                                            <li key={i} style={{ marginBottom: 4 }}>
                                                <span>{err.message}</span>
                                                {err.params && err.params.repairable && (
                                                    <button
                                                        type="button"
                                                        className="mm3d-repair-inline-btn"
                                                        data-repair-path={err.path}
                                                        onClick={() => handleRepairCorrupted(err.path)}
                                                    >
                                                        {t('microModule3D.repairCorruptedField')}
                                                    </button>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {validation.warnings.map((warn, i) => (
                                <div key={`w-${i}`} className="mm3d-alert-box is-warning" role="status">
                                    {warn.message}
                                </div>
                            ))}

                            {activeTab === 'devices' && (
                                <>
                                    <div className="mm3d-segmented">
                                        <button
                                            type="button"
                                            className="mm3d-segmented-item"
                                            onClick={() => setActiveTab('global')}
                                        >
                                            {t('microModule3D.tabGlobal')}
                                        </button>
                                        <button
                                            type="button"
                                            className="mm3d-segmented-item is-active"
                                        >
                                            {t('microModule3D.tabDeviceAttr')}
                                        </button>
                                    </div>
                                    {renderDevicePropertyInspector()}
                                </>
                            )}

                            {activeTab === 'endDoors' && (
                                <MicroModule3DEndPanels
                                    draft={draft}
                                    layout={layout}
                                    validation={validation}
                                    onUpdateEnds={(nextEnds, clearedPath) => pushDraft((next) => (
                                        clearStoredCorruptedPath({ ...next, ends: nextEnds }, clearedPath || 'ends')
                                    ))}
                                    onAimEndDoor={handleAimEndDoor}
                                />
                            )}

                            {activeTab === 'global' && renderGlobalSettingsPanel()}
                            {activeTab === 'thermal' && renderThermalPanel()}
                            {activeTab === 'assetOverlay' && renderAssetOverlayPanel()}
                            {activeTab === 'commandControl' && renderCommandControlPanel()}
                            {activeTab === 'videoMonitor' && renderVideoMonitorPanel()}
                        </aside>
                    </div>
                )}
            </div>

            {showDiscardConfirm && (
                <div className="mm3d-confirm-overlay" role="alertdialog" aria-modal="true">
                    <div className="mm3d-confirm-dialog">
                        <h4 className="mm3d-confirm-title">{t('microModule3D.discardConfirmTitle')}</h4>
                        <p className="mm3d-confirm-body">{t('microModule3D.discardConfirmBody')}</p>
                        <div className="mm3d-confirm-btns">
                            <button
                                type="button"
                                className="mm3d-btn"
                                onClick={() => setShowDiscardConfirm(false)}
                            >
                                {t('microModule3D.continueEditing')}
                            </button>
                            <button
                                type="button"
                                className="mm3d-btn is-danger"
                                onClick={() => {
                                    setShowDiscardConfirm(false);
                                    if (onClose) onClose();
                                }}
                            >
                                {t('microModule3D.discardChanges')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
