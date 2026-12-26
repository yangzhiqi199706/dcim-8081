import React, { useState } from 'react';
import { t } from '../../i18n';
import {
    HEADER_SCREEN_KINDS,
    SIDE_SCREEN_KINDS,
    applyEndPreset,
    createScreenSlotForKind,
    deepClone,
    normalizeEndLogoConfig,
    swapEndSideScreens,
} from './model';
import { copyEndConfigToOpposite } from './validate';
import { TelemetryDeviceBindingEditor } from './BindingEditors';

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

    const leftW = Math.max(100, Number(surfaces.left.widthMm) || 1100);
    const centerW = Math.max(100, Number(surfaces.header.widthMm) || 1280);
    const rightW = Math.max(100, Number(surfaces.right.widthMm) || 1100);
    const envelopeH = Math.max(
        600,
        Number(surfaces.envelopeHeightMm)
        || Math.max(Number(surfaces.left.heightMm) || 2100, Number(surfaces.right.heightMm) || 2100)
    );
    const headerHPct = Math.min(60, Math.max(8, ((Number(surfaces.header.heightMm) || 240) / envelopeH) * 100));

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

    const renderSideColumn = (sideKey, label) => {
        const surf = surfaces[sideKey];
        const sideHPct = Math.min(100, Math.max(15, ((Number(surf.heightMm) || envelopeH) / envelopeH) * 100));
        const topGapMm = Math.max(0, Number(surf.topGapMm) || (envelopeH - (Number(surf.heightMm) || envelopeH)));
        return (
            <div
                className="mm3d-end-side-col"
                data-side-col={sideKey}
                data-width-mm={surf.widthMm}
                data-height-mm={surf.heightMm}
            >
                {topGapMm > 0 && (
                    <div
                        className="mm3d-end-height-gap"
                        style={{ height: `${Math.max(8, 100 - sideHPct)}%` }}
                        title={t('microModule3D.heightGapBadge').replace('{gap}', String(topGapMm))}
                    >
                        <span>{t('microModule3D.heightGapBadge').replace('{gap}', String(topGapMm))}</span>
                    </div>
                )}
                <div
                    className="mm3d-end-side-wall"
                    style={{ height: `${sideHPct}%` }}
                    title={`${label} (${surf.widthMm} x ${surf.heightMm} mm)`}
                >
                    {renderScreenRect(sideKey)}
                </div>
            </div>
        );
    };

    return (
        <div
            className="mm3d-end-schematic"
            data-testid={`mm3d-end-schematic-${endKey}`}
            data-col-widths={`${leftW}:${centerW}:${rightW}`}
            data-header-height-pct={headerHPct.toFixed(2)}
            style={{
                gridTemplateColumns: `${leftW}fr ${centerW}fr ${rightW}fr`,
            }}
        >
            {renderSideColumn('left', t('microModule3D.slotLeft'))}
            <div className="mm3d-end-center-bay" data-width-mm={centerW}>
                <div
                    className="mm3d-end-header-beam"
                    data-height-mm={surfaces.header.heightMm}
                    style={{ height: `${headerHPct.toFixed(2)}%` }}
                    title={`${t('microModule3D.slotHeader')} (${surfaces.header.widthMm} x ${surfaces.header.heightMm} mm)`}
                >
                    {renderScreenRect('header')}
                </div>
                <div className="mm3d-end-glass-doors">
                    <div className="mm3d-end-glass-leaf" />
                    <div className="mm3d-end-glass-leaf" />
                </div>
            </div>
            {renderSideColumn('right', t('microModule3D.slotRight'))}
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

    const commitCurrentEnd = (nextEndObj, clearedPath = `ends.${activeEnd}`) => {
        setCopyBanner(null);
        const nextEnds = {
            front: deepClone((draft.ends && draft.ends.front) || { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } }),
            rear: deepClone((draft.ends && draft.ends.rear) || { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } }),
            [activeEnd]: nextEndObj,
        };
        onUpdateEnds(nextEnds, clearedPath);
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
        }, `ends.${activeEnd}.${slotKey}`);
    };

    const handleSlotFieldChange = (slotKey, field, value) => {
        const currentSlot = deepClone(endConfig[slotKey] || { kind: 'none' });
        if (value === undefined) {
            delete currentSlot[field];
        } else {
            currentSlot[field] = value;
        }
        commitCurrentEnd({
            ...deepClone(endConfig),
            [slotKey]: currentSlot,
        }, `ends.${activeEnd}.${slotKey}`);
    };

    const handlePreset = (presetKey) => {
        const nextEndObj = applyEndPreset(endConfig, presetKey, {
            moduleName: draft.name,
            aisleWidthMm: draft.aisleWidthMm,
        });
        commitCurrentEnd(nextEndObj, `ends.${activeEnd}`);
    };

    const handleSwap = () => {
        commitCurrentEnd(swapEndSideScreens(endConfig), `ends.${activeEnd}`);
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
        const oppositeKey = activeEnd === 'front' ? 'rear' : 'front';
        onUpdateEnds(result.nextConfig.ends, `ends.${oppositeKey}`);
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
        const hasSizeError = slotIssues.some((it) => it.code === 'invalid-screen-size' || it.code === 'screen-out-of-bounds');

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
                                    className={`mm3d-input${hasSizeError ? ' is-invalid' : ''}`}
                                    value={slot.widthMm === undefined ? '' : slot.widthMm}
                                    onChange={(e) => handleSlotFieldChange(slotKey, 'widthMm', parseNumericInput(e.target.value))}
                                />
                            </label>
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.screenHeightMm')}</span>
                                <input
                                    type="number"
                                    className={`mm3d-input${hasSizeError ? ' is-invalid' : ''}`}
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
                                    className={`mm3d-input${hasSizeError ? ' is-invalid' : ''}`}
                                    value={slot.offsetXMm === undefined ? 0 : slot.offsetXMm}
                                    onChange={(e) => handleSlotFieldChange(slotKey, 'offsetXMm', parseNumericInput(e.target.value))}
                                />
                            </label>
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.offsetYMm')}</span>
                                <input
                                    type="number"
                                    className={`mm3d-input${hasSizeError ? ' is-invalid' : ''}`}
                                    value={slot.offsetYMm === undefined ? 0 : slot.offsetYMm}
                                    onChange={(e) => handleSlotFieldChange(slotKey, 'offsetYMm', parseNumericInput(e.target.value))}
                                />
                            </label>
                        </div>
                        <TelemetryDeviceBindingEditor
                            isScreen
                            targetType="screen"
                            slotId={`${activeEnd}-${slotKey}`}
                            value={slot.telemetryBinding}
                            onChange={(nextBinding) => handleSlotFieldChange(slotKey, 'telemetryBinding', nextBinding)}
                        />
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

    const renderLogoEditor = () => {
        const endCfg = (draft.ends && draft.ends[activeEnd]) || {};
        const logo = normalizeEndLogoConfig(endCfg.logo);
        const updateLogo = (patch) => {
            const nextEnds = deepClone(draft.ends || {});
            if (!nextEnds[activeEnd]) {
                nextEnds[activeEnd] = { left: { kind: 'none' }, right: { kind: 'none' }, header: { kind: 'none' } };
            }
            nextEnds[activeEnd].logo = { ...logo, ...patch };
            onUpdateEnds(nextEnds, `ends.${activeEnd}`);
        };
        const handleFileUpload = (ev) => {
            const file = ev.target && ev.target.files && ev.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
                if (!rawDataUrl) return;
                const img = new window.Image();
                img.onload = () => {
                    try {
                        const maxW = 512;
                        const maxH = 256;
                        const scale = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
                        const cw = Math.max(1, Math.round(img.width * scale));
                        const ch = Math.max(1, Math.round(img.height * scale));
                        const canvas = document.createElement('canvas');
                        canvas.width = cw;
                        canvas.height = ch;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, cw, ch);
                        updateLogo({ enabled: true, mode: 'image', imageUrl: canvas.toDataURL('image/png') });
                    } catch (err) {
                        updateLogo({ enabled: true, mode: 'image', imageUrl: rawDataUrl });
                    }
                };
                img.onerror = () => {
                    updateLogo({ enabled: true, mode: 'image', imageUrl: rawDataUrl });
                };
                img.src = rawDataUrl;
            };
            reader.readAsDataURL(file);
            ev.target.value = '';
        };

        return (
            <div className="mm3d-slot-card" data-testid={`mm3d-end-logo-${activeEnd}`}>
                <div className="mm3d-slot-card-head">
                    <strong>{t('microModule3D.endLogoSection')}</strong>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                        <span>{t('microModule3D.endLogoEnable')}</span>
                        <input
                            type="checkbox"
                            checked={logo.enabled}
                            onChange={(e) => updateLogo({ enabled: e.target.checked })}
                        />
                    </label>
                </div>
                {logo.enabled && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                        <div className="mm3d-segmented">
                            <button
                                type="button"
                                className={`mm3d-segmented-item${logo.mode === 'image' ? ' is-active' : ''}`}
                                onClick={() => updateLogo({ mode: 'image' })}
                            >
                                {t('microModule3D.endLogoModeImage')}
                            </button>
                            <button
                                type="button"
                                className={`mm3d-segmented-item${logo.mode === 'text' ? ' is-active' : ''}`}
                                onClick={() => updateLogo({ mode: 'text' })}
                            >
                                {t('microModule3D.endLogoModeText')}
                            </button>
                        </div>

                        {logo.mode === 'image' ? (
                            <>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <label className="mm3d-btn" style={{ flex: 1, textAlign: 'center', cursor: 'pointer' }}>
                                        {t('microModule3D.endLogoUploadBtn')}
                                        <input
                                            type="file"
                                            accept="image/*"
                                            style={{ display: 'none' }}
                                            onChange={handleFileUpload}
                                        />
                                    </label>
                                    {logo.imageUrl && (
                                        <button
                                            type="button"
                                            className="mm3d-btn"
                                            onClick={() => updateLogo({ imageUrl: '' })}
                                        >
                                            {t('microModule3D.endLogoClearBtn')}
                                        </button>
                                    )}
                                </div>
                                {logo.imageUrl && (
                                    <div style={{ padding: 6, borderRadius: 6, background: '#0b1636', textAlign: 'center' }}>
                                        <img
                                            src={logo.imageUrl}
                                            alt="Logo"
                                            style={{ maxWidth: '100%', maxHeight: 54, objectFit: 'contain' }}
                                        />
                                    </div>
                                )}
                                <input
                                    type="text"
                                    className="mm3d-input"
                                    placeholder={t('microModule3D.endLogoUrlPlaceholder')}
                                    value={logo.imageUrl.startsWith('data:') ? '' : logo.imageUrl}
                                    onChange={(e) => {
                                        const raw = String(e.target.value || '').trim();
                                        // Offline rule: reject external http(s):// or protocol-relative // image URLs.
                                        if (/^(?:https?:)?\/\//i.test(raw)) return;
                                        updateLogo({ imageUrl: raw });
                                    }}
                                />
                            </>
                        ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <input
                                    type="text"
                                    className="mm3d-input"
                                    style={{ flex: 1 }}
                                    placeholder={t('microModule3D.endLogoTextPlaceholder')}
                                    value={logo.text}
                                    onChange={(e) => updateLogo({ text: e.target.value })}
                                />
                                <input
                                    type="color"
                                    value={logo.color}
                                    title={t('microModule3D.endLogoColor')}
                                    onChange={(e) => updateLogo({ color: e.target.value })}
                                    style={{ width: 34, height: 30, border: '1px solid #cbd5e1', borderRadius: 4, padding: 2, cursor: 'pointer' }}
                                />
                            </div>
                        )}

                        <div className="mm3d-field-row-2">
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.endLogoWidth')}</span>
                                <input
                                    type="number"
                                    className="mm3d-input"
                                    min={120}
                                    max={1200}
                                    value={logo.widthMm}
                                    onChange={(e) => updateLogo({ widthMm: parseNumericInput(e.target.value) })}
                                />
                            </label>
                            <label className="mm3d-field">
                                <span className="mm3d-field-label">{t('microModule3D.endLogoHeight')}</span>
                                <input
                                    type="number"
                                    className="mm3d-input"
                                    min={60}
                                    max={500}
                                    value={logo.heightMm}
                                    onChange={(e) => updateLogo({ heightMm: parseNumericInput(e.target.value) })}
                                />
                            </label>
                        </div>
                    </div>
                )}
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

            {renderLogoEditor()}
            {renderSlotEditor('left')}
            {renderSlotEditor('right')}
            {renderSlotEditor('header')}
        </div>
    );
}
