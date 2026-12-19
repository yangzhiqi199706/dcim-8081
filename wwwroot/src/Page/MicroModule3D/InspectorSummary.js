import React, { useMemo } from 'react';
import { t } from '../../i18n';
import { parseMicroModule3DSource } from './model';
import { computeMicroModuleLayout } from './layout';
import { countMicroModuleBindings } from './telemetry';
import './styles.css';

/**
 * Lightweight right-sidebar summary widget mounted inside ElementAttr.js.
 * Emits open-editor requests to DesignerApp without duplicating draft state.
 */
export default function MicroModule3DInspectorSummary({
    config,
    canOpenEditor = true,
    onOpenEditor,
}) {
    const parsed = useMemo(() => parseMicroModule3DSource(config), [config]);
    const layout = useMemo(() => computeMicroModuleLayout(parsed.draft), [parsed.draft]);
    const bindingCounts = useMemo(() => countMicroModuleBindings(parsed.draft), [parsed.draft]);

    if (parsed.readOnly) {
        return (
            <section className="mm3d-inspector-box" data-testid="mm3d-inspector-readonly">
                <div className="mm3d-alert-box is-warning">
                    {t('microModule3D.readOnlyVersionNotice').replace('{version}', String(parsed.unknownVersion))}
                </div>
            </section>
        );
    }

    const statsText = t('microModule3D.summaryStats')
        .replace('{it}', String(layout.stats.it))
        .replace('{cooling}', String(layout.stats.cooling))
        .replace('{power}', String(layout.stats.power));
    const totalTelemetryBindings = bindingCounts.telemetry + bindingCounts.screens;
    const hasBindings = bindingCounts.assets > 0 || totalTelemetryBindings > 0;

    return (
        <section className="mm3d-inspector-box" data-testid="mm3d-inspector-summary">
            <div className="mm3d-inspector-meta">
                <strong>{parsed.draft.name || t('microModule3D.defaultModuleName')}</strong>
                <span>
                    {layout.rowMode === 'single'
                        ? t('microModule3D.summaryRowModeSingle')
                        : t('microModule3D.summaryRowModeDouble')}
                    {` \u00b7 ${t('microModule3D.summaryScreens').replace('{count}', String(layout.stats.activeScreens))}`}
                </span>
                <span>{statsText}</span>
                {hasBindings && (
                    <span className="mm3d-inspector-bindings">
                        {t('microModule3D.summaryBindingsBadge')
                            .replace('{assets}', String(bindingCounts.assets))
                            .replace('{telemetry}', String(totalTelemetryBindings))}
                    </span>
                )}
                {bindingCounts.lightStrip && (
                    <span className="mm3d-inspector-bindings is-lightstrip" data-testid="mm3d-inspector-lightstrip">
                        {t('microModule3D.lightStripSummaryBadge')
                            .replace('{area}', bindingCounts.lightStripAreaText)}
                    </span>
                )}
                <span>
                    {layout.gap.hasGap
                        ? t('microModule3D.summaryLengthMismatch')
                            .replace('{lenA}', String(layout.lengthAMm))
                            .replace('{lenB}', String(layout.lengthBMm))
                            .replace('{row}', layout.gap.shortRow)
                            .replace('{gap}', String(layout.gap.gapMm))
                        : t('microModule3D.summaryLength').replace('{length}', String(layout.maxLengthMm))}
                </span>
            </div>
            <button
                type="button"
                className="mm3d-inspector-open-btn"
                disabled={!canOpenEditor}
                onClick={() => {
                    if (canOpenEditor && typeof onOpenEditor === 'function') {
                        onOpenEditor();
                    }
                }}
            >
                {t('microModule3D.editButton')}
            </button>
            {!canOpenEditor && (
                <div className="mm3d-field-label" style={{ marginTop: 6, color: '#94a3b8' }}>
                    {t('microModule3D.lockedEditHint')}
                </div>
            )}
        </section>
    );
}
