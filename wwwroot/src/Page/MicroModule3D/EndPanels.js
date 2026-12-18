import React, { useState } from 'react';
import { t } from '../../i18n';
import {
    HEADER_SCREEN_KINDS,
    SIDE_SCREEN_KINDS,
    applyEndPreset,
    createScreenSlotForKind,
    deepClone,
    swapEndSideScreens,
} from './model';
import { copyEndConfigToOpposite } from './validate';

const parseNumericInput = (rawValue) => {
    if (rawValue === '') return '';
    const num = Number(rawValue);
    return Number.isNaN(num) ? rawValue : num;
};

/**
 * Proportional 2D front-elevation schematic of the active end door
 * showing left wall, central header beam + twin glass doors, right wall,
 * and live screen placements (blue = valid, red = out-of-bounds).
 */
function EndDoorElevationPreview({ endKey, layout }) {
    const surfaces = layout.endSurfaces[endKey];
    const screens = layout.screens[endKey];

    const renderScreenRect = (slotKey) => {
        const sc = screens[slotKey];
        const surf = surfaces[slotKey];
        if (!sc || !sc.active || surf.widthMm <= 0 || surf.heightMm <= 0) return null;
        const wPct = (sc.widthMm / surf.widthMm) * 100;
        const hPct = (sc.heightMm / surf.heightMm) * 100;
        const leftPct = 50 + (sc.offsetXMm / surf.widthMm) * 100 - wPct / 2;
        const topPct = 50 - (sc.offsetYMm / surf.heightMm) * 100 - hPct / 2;

        return (
            <div
                className={`mm3d-end-screen-preview${sc.fitsPanel ? '' : ' is-overflow'}`}
                style={{
                    width: `${Math.max(6, Math.min(120, wPct))}%`,
                    height: `${Math.max(8, Math.min(120, hPct))}%`,
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                }}
            />
        );
    };

    return (
        <div className="mm3d-end-schematic" data-testid={`mm3d-end-schematic-${endKey}`}>
            <div className="mm3d-end-side-wall" title={t('microModule3D.slotLeft')}>
                {renderScreenRect('left')}
            </div>
            <div className="mm3d-end-center-bay">
                <div className="mm3d-end-header-beam" title={t('microModule3D.slotHeader')}>
                    {renderScreenRect('header')}
                </div>
                <div className="mm3d-end-glass-doors">
                    <div className="mm3d-end-glass-leaf" />
                    <div className="mm3d-end-glass-leaf" />
                </div>
            </div>
            <div className="mm3d-end-side-wall" title={t('microModule3D.slotRight')}>
                {renderScreenRect('right')}
            </div>
        </div>
    );
}

/**
 * Six-slot end-door configuration panel (Front: left/right/header, Rear: left/right/header).
 * Supports independent dimensions & offsets, 4 presets, left/right swap, and unmirrored copy.
 */
export default function MicroModule3DEndPanels({
    draft,
    layout,
    validation,
    onUpdateEnds,
    onAimEndDoor,
}) {
    const [activeEnd, setActiveEnd] = useState('front');
    const [copyBanner, setCopyBanner] = useState(null);

    const endConfig = (draft.ends && draft.ends[activeEnd]) || {
        left: { kind: 'none' },
        right: { kind: 'none' },
        header: { kind: 'none' },
    };
    const surfaces = layout.endSurfaces[activeEnd];

    const switchActiveEnd = (nextEnd) => {
        setActiveEnd(nextEnd);
        setCopyBanner(null);
        if (typeof onAimEndDoor === 'function') {
            onAimEndDoor(nextEnd);
        }
    };

    const commitCurrentEnd = (nextEndObj) => {
        setCopyBanner(null);
        const nextEnds = {
            front: deepClone((draft.ends && draft.ends.front) || { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } }),
            rear: deepClone((draft.ends && draft.ends.rear) || { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } }),
            [activeEnd]: nextEndObj,
        };
        onUpdateEnds(nextEnds);
    };

    const handleSlotKindChange = (slotKey, nextKind) => {
        const nextSlot = createScreenSlotForKind(slotKey, nextKind, {
            moduleName: draft.name,
            aisleWidthMm: draft.aisleWidthMm,
            previousSlot: endConfig[slotKey],
        });
        commitCurrentEnd({
            ...deepClone(endConfig),
            [slotKey]: nextSlot,
        });
    };

    const handleSlotFieldChange = (slotKey, field, value) => {
        const currentSlot = deepClone(endConfig[slotKey] || { kind: 'none' });
        currentSlot[field] = value;
        commitCurrentEnd({
            ...deepClone(endConfig),
            [slotKey]: currentSlot,
        });
    };

    const handlePreset = (presetKey) => {
        const nextEndObj = applyEndPreset(endConfig, presetKey, {
            moduleName: draft.name,
            aisleWidthMm: draft.aisleWidthMm,
        });
        commitCurrentEnd(nextEndObj);
    };

    const handleSwap = () => {
        commitCurrentEnd(swapEndSideScreens(endConfig));
    };

    const handleCopyToOpposite = () => {
        const result = copyEndConfigToOpposite(draft, activeEnd);
        if (!result.ok) {
            setCopyBanner({
                type: 'error',
                text: result.conflicts.map((c) => c.message).join(' '),
            });
            return;
        }
        onUpdateEnds(result.nextConfig.ends);
        setCopyBanner({
            type: 'info',
            text: t('microModule3D.copySuccess'),
        });
    };

    const getSlotIssues = (slotKey) => {
        const basePath = `ends.${activeEnd}.${slotKey}`;
        return (validation && Array.isArray(validation.issues) ? validation.issues : [])
            .filter((issue) => issue.path === basePath || issue.path.startsWith(`${basePath}.`));
    };

    const renderSlotEditor = (slotKey) => {
        const isHeader = slotKey === 'header';
        const slot = endConfig[slotKey] || { kind: 'none' };
        const surf = surfaces[slotKey];
        const kinds = isHeader ? HEADER_SCREEN_KINDS : SIDE_SCREEN_KINDS;
        const slotTitle = slotKey === 'left'
            ? t('microModule3D.slotLeft')
            : (slotKey === 'right' ? t('microModule3D.slotRight') : t('microModule3D.slotHeader'));
        const slotIssues = getSlotIssues(slotKey);
        const hasError = slotIssues.some((it) => it.severity === 'error');

        return (
            <div key={slotKey} className="mm3d-slot-card" data-slot={`${activeEnd}.${slotKey}`}>
                <div className="mm3d-slot-card-head">
                    <span className="mm3d-slot-card-title">{slotTitle}</span>
                    <span className="mm3d-slot-card-avail">
                        {t('microModule3D.panelAvailable')
                            .replace('{w}', String(surf.widthMm))
                            .replace('{h}', String(surf.heightMm))}
                    </span>
                </div>

                <label className="mm3d-field">
                    <select
                        aria-label={`${slotTitle}`}
                        className={`mm3d-select${hasError ? ' is-invalid' : ''}`}
                        value={slot.kind || 'none'}
                        onChange={(e) => handleSlotKindChange(slotKey, e.target.value)}
                    >
                        {kinds.map((k) => (
                            <option key={k} value={k}>
                                {t(`microModule3D.screen_${k}`)}
                            </option>
                        ))}
                    </select>
                </label>

                {slot.kind && slot.kind !== 'none' && (
                    <>
                        {isHeader && (
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.headerText')}</span>
                                <input
                                    type="text"
                                    className={`mm3d-input${slotIssues.some((i) => i.code === 'empty-header-text') ? ' is-invalid' : ''}`}
                                    value={slot.text == null ? '' : String(slot.text)}
                                    onChange={(e) => handleSlotFieldChange(slotKey, 'text', e.target.value)}
                                />
                            </label>
                        )}
                        <div className="mm3d-field-row-2">
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.screenWidthMm')}</span>
                                <input
                                    type="number"
                                    className={`mm3d-input${hasError ? ' is-invalid' : ''}`}
                                    value={slot.widthMm === undefined ? '' : slot.widthMm}
                                    onChange={(e) => handleSlotFieldChange(slotKey, 'widthMm', parseNumericInput(e.target.value))}
                                />
                            </label>
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.screenHeightMm')}</span>
                                <input
                                    type="number"
                                    className={`mm3d-input${hasError ? ' is-invalid' : ''}`}
                                    value={slot.heightMm === undefined ? '' : slot.heightMm}
                                    onChange={(e) => handleSlotFieldChange(slotKey, 'heightMm', parseNumericInput(e.target.value))}
                                />
                            </label>
                        </div>
                        <div className="mm3d-field-row-2">
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.offsetXMm')}</span>
                                <input
                                    type="number"
                                    className={`mm3d-input${hasError ? ' is-invalid' : ''}`}
                                    value={slot.offsetXMm === undefined ? 0 : slot.offsetXMm}
                                    onChange={(e) => handleSlotFieldChange(slotKey, 'offsetXMm', parseNumericInput(e.target.value))}
                                />
                            </label>
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.offsetYMm')}</span>
                                <input
                                    type="number"
                                    className={`mm3d-input${hasError ? ' is-invalid' : ''}`}
                                    value={slot.offsetYMm === undefined ? 0 : slot.offsetYMm}
                                    onChange={(e) => handleSlotFieldChange(slotKey, 'offsetYMm', parseNumericInput(e.target.value))}
                                />
                            </label>
                        </div>
                    </>
                )}

                {slotIssues.map((issue, idx) => (
                    <div key={`${issue.code}-${idx}`} className="mm3d-inline-error" role="alert">
                        {issue.message}
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div className="mm3d-panel-section" data-testid="mm3d-end-panels">
            <div className="mm3d-segmented" role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeEnd === 'front'}
                    className={`mm3d-segmented-item${activeEnd === 'front' ? ' is-active' : ''}`}
                    onClick={() => switchActiveEnd('front')}
                >
                    {t('microModule3D.frontDoorTitle')}
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeEnd === 'rear'}
                    className={`mm3d-segmented-item${activeEnd === 'rear' ? ' is-active' : ''}`}
                    onClick={() => switchActiveEnd('rear')}
                >
                    {t('microModule3D.rearDoorTitle')}
                </button>
            </div>

            <div className="mm3d-field-label">{t('microModule3D.endObserverHint')}</div>

            {layout.rowMode === 'single' && (
                <div className="mm3d-alert-box is-warning">
                    {t('microModule3D.singleRowNoDoorsHint')}
                </div>
            )}

            {layout.rowMode === 'double' && activeEnd === 'rear' && layout.gap.hasGap && (
                <div className="mm3d-alert-box is-warning">
                    {t('microModule3D.rearDoorGapHint')
                        .replace('{row}', layout.gap.shortRow)
                        .replace('{gap}', String(layout.gap.gapMm))}
                </div>
            )}

            <EndDoorElevationPreview endKey={activeEnd} layout={layout} />

            <div className="mm3d-field">
                <span className="mm3d-field-label">{t('microModule3D.presetsLabel')}</span>
                <div className="mm3d-preset-grid">
                    {['leftLargeRightSmall', 'leftSmallRightLarge', 'headerOnly', 'allNone'].map((presetKey) => (
                        <button
                            key={presetKey}
                            type="button"
                            className="mm3d-btn"
                            onClick={() => handlePreset(presetKey)}
                        >
                            {t(`microModule3D.preset_${presetKey}`)}
                        </button>
                    ))}
                </div>
            </div>

            <div className="mm3d-field-row-2">
                <button
                    type="button"
                    className="mm3d-btn"
                    onClick={handleSwap}
                >
                    {t('microModule3D.swapLeftRight')}
                </button>
                <button
                    type="button"
                    className="mm3d-btn"
                    onClick={handleCopyToOpposite}
                >
                    {activeEnd === 'front'
                        ? t('microModule3D.copyToRear')
                        : t('microModule3D.copyToFront')}
                </button>
            </div>

            {copyBanner && (
                <div
                    className={`mm3d-alert-box ${copyBanner.type === 'error' ? 'is-error' : 'is-info'}`}
                    role="alert"
                >
                    {copyBanner.text}
                </div>
            )}

            {renderSlotEditor('left')}
            {renderSlotEditor('right')}
            {renderSlotEditor('header')}
        </div>
    );
}
