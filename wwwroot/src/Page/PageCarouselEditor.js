import React, { useEffect, useMemo, useState } from 'react';
import httpsend from '../Assets/httpsend';
import { t } from '../i18n';
import {
    CAROUSEL_ALARM_LEVELS,
    CAROUSEL_APPEARANCES,
    CAROUSEL_CONTROLS_MODES,
    CAROUSEL_EFFECTS,
    CAROUSEL_ICON_SHAPES,
    CAROUSEL_MODES,
    flattenPageTree,
    getRecommendedCarouselSize,
    normalizeCarouselConfig,
} from './pageCarousel';
import './PageCarousel.css';

const txt = (key) => t(`pageCarousel.${key}`);

function DraftNumberInput({ value, emptyDisplay = '', onCommit, ...rest }) {
    const formatted = value === null || value === undefined || value === '' ? emptyDisplay : String(value);
    const [draft, setDraft] = useState(formatted);
    useEffect(() => {
        setDraft(formatted);
    }, [formatted]);
    const commit = () => {
        onCommit(draft);
    };
    return (
        <input
            type="number"
            {...rest}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
                if (event.key === 'Enter') {
                    commit();
                    event.currentTarget.blur();
                }
            }}
        />
    );
}

export default function PageCarouselEditor({ value, onChange, onResize }) {
    const config = useMemo(() => normalizeCarouselConfig(value), [value]);
    const [availablePages, setAvailablePages] = useState([]);
    const [selectedAddId, setSelectedAddId] = useState('');

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const res = await httpsend.getData('GetDmpageListKey', { ComboBox: '1' }, { silentErrors: true });
                if (cancelled) return;
                const flat = flattenPageTree(res && Array.isArray(res.data) ? res.data : [])
                    .filter((item) => !item.isEmptyFolder);
                setAvailablePages(flat);
            } catch (error) {
                if (!cancelled) setAvailablePages([]);
            }
        };
        void load();
        return () => { cancelled = true; };
    }, []);

    const update = (patch) => {
        onChange(normalizeCarouselConfig({ ...config, ...patch }));
    };

    const updateAlarmPause = (patch) => {
        update({ alarmPause: { ...config.alarmPause, ...patch } });
    };

    const addSelectedPage = () => {
        if (!selectedAddId) return;
        const found = availablePages.find((item) => item.id === selectedAddId);
        if (!found) return;
        if (config.pages.some((item) => item.id === found.id)) return;
        update({
            pages: [...config.pages, { id: found.id, name: found.pageName, duration: 0 }],
        });
        setSelectedAddId('');
    };

    const movePage = (index, delta) => {
        const target = index + delta;
        if (target < 0 || target >= config.pages.length) return;
        const next = config.pages.slice();
        const [moved] = next.splice(index, 1);
        next.splice(target, 0, moved);
        update({ pages: next });
    };

    const removePage = (index) => {
        const next = config.pages.filter((_, i) => i !== index);
        update({ pages: next });
    };

    const updatePageDuration = (index, rawValue) => {
        const parsed = Number(rawValue);
        const duration = Number.isFinite(parsed) && parsed > 0 ? Math.min(3600, Math.max(3, Math.round(parsed))) : 0;
        const next = config.pages.map((item, i) => (i === index ? { ...item, duration } : item));
        update({ pages: next });
    };

    const pageTypeLookup = useMemo(() => {
        const map = new Map();
        availablePages.forEach((p) => map.set(p.id, p));
        return map;
    }, [availablePages]);

    const addablePages = useMemo(
        () => availablePages.filter((p) => !config.pages.some((existing) => existing.id === p.id)),
        [availablePages, config.pages]
    );

    return (
        <div className="page-carousel-editor">
            <div className="page-carousel-editor-section">
                <div className="page-carousel-editor-section-title">
                    <span>{txt('sectionPlaylist')}</span>
                    <span>{config.pages.length}</span>
                </div>
                <div className="page-carousel-editor-add">
                    <select
                        value={selectedAddId}
                        onChange={(event) => setSelectedAddId(event.target.value)}
                    >
                        <option value="">{txt('selectPagePlaceholder')}</option>
                        {addablePages.map((page) => (
                            <option key={page.id} value={page.id}>
                                {page.pageName}{page.isExternal ? ` [${txt('externalTag')}]` : ''}
                            </option>
                        ))}
                    </select>
                    <button type="button" onClick={addSelectedPage} disabled={!selectedAddId}>
                        {txt('addPage')}
                    </button>
                </div>
                {config.pages.length === 0 ? (
                    <div className="page-carousel-editor-hint">{txt('emptyPlaylistHint')}</div>
                ) : (
                    <div className="page-carousel-playlist">
                        {config.pages.map((item, index) => {
                            const meta = pageTypeLookup.get(item.id);
                            return (
                                <div key={item.id} className="page-carousel-playlist-item">
                                    <span className="page-carousel-playlist-idx">{index + 1}</span>
                                    <span className="page-carousel-playlist-name" title={item.name}>
                                        {item.name}{meta && meta.isExternal ? ` [${txt('externalTag')}]` : ''}
                                    </span>
                                    <DraftNumberInput
                                        min={0}
                                        max={3600}
                                        className="page-carousel-playlist-dur"
                                        title={txt('perPageDurationHint')}
                                        placeholder={`${config.intervalSec}s`}
                                        value={item.duration > 0 ? item.duration : ''}
                                        onCommit={(rawValue) => updatePageDuration(index, rawValue)}
                                    />
                                    <div className="page-carousel-playlist-actions">
                                        <button
                                            type="button"
                                            title={txt('moveUp')}
                                            disabled={index === 0}
                                            onClick={() => movePage(index, -1)}
                                        >
                                            &#9650;
                                        </button>
                                        <button
                                            type="button"
                                            title={txt('moveDown')}
                                            disabled={index === config.pages.length - 1}
                                            onClick={() => movePage(index, 1)}
                                        >
                                            &#9660;
                                        </button>
                                        <button
                                            type="button"
                                            className="is-del"
                                            title={txt('removePage')}
                                            onClick={() => removePage(index)}
                                        >
                                            &times;
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
                <div className="page-carousel-editor-hint">{txt('perPageDurationTip')}</div>
            </div>

            <div className="page-carousel-editor-section">
                <div className="page-carousel-editor-section-title">{txt('sectionDisplay')}</div>
                <div className="page-carousel-editor-row">
                    <label>{txt('displayMode')}</label>
                    <select
                        value={config.mode}
                        onChange={(event) => {
                            const nextMode = event.target.value;
                            update({
                                mode: nextMode,
                                autoStart: nextMode === 'embedded',
                            });
                        }}
                    >
                        {CAROUSEL_MODES.map((m) => (
                            <option key={m} value={m}>{txt(`mode_${m}`)}</option>
                        ))}
                    </select>
                </div>
                {typeof onResize === 'function' && (() => {
                    const rec = getRecommendedCarouselSize(config.mode);
                    return (
                        <button
                            type="button"
                            className="page-carousel-editor-fit-btn"
                            onClick={() => onResize(rec.width, rec.height)}
                        >
                            {txt('applyRecommendedSize')
                                .replace('{w}', String(rec.width))
                                .replace('{h}', String(rec.height))}
                        </button>
                    );
                })()}
                {(config.mode === 'button' || config.mode === 'icon') && (
                    <div className="page-carousel-editor-row">
                        <label>{config.mode === 'icon' ? txt('iconTooltip') : txt('buttonLabel')}</label>
                        <input
                            type="text"
                            value={config.buttonLabel}
                            placeholder={txt('startPatrol')}
                            onChange={(event) => update({ buttonLabel: event.target.value })}
                        />
                    </div>
                )}
                {config.mode === 'icon' && (
                    <>
                        <div className="page-carousel-editor-row">
                            <label>{txt('iconShape')}</label>
                            <select
                                value={config.iconShape}
                                onChange={(event) => update({ iconShape: event.target.value })}
                            >
                                {CAROUSEL_ICON_SHAPES.map((sh) => (
                                    <option key={sh} value={sh}>{txt(`iconShape_${sh}`)}</option>
                                ))}
                            </select>
                        </div>
                        <label className="page-carousel-editor-check">
                            <input
                                type="checkbox"
                                checked={config.showIconBadge}
                                onChange={(event) => update({ showIconBadge: event.target.checked })}
                            />
                            <span>{txt('showIconBadge')}</span>
                        </label>
                    </>
                )}
                <div className="page-carousel-editor-row">
                    <label>{txt('appearance')}</label>
                    <select
                        value={config.appearance}
                        onChange={(event) => update({ appearance: event.target.value })}
                    >
                        {CAROUSEL_APPEARANCES.map((app) => (
                            <option key={app} value={app}>{txt(`appearance_${app}`)}</option>
                        ))}
                    </select>
                </div>
                <div className="page-carousel-editor-row">
                    <label>{txt('intervalSec')}</label>
                    <DraftNumberInput
                        min={3}
                        max={3600}
                        value={config.intervalSec}
                        onCommit={(rawValue) => update({ intervalSec: rawValue })}
                    />
                </div>
                <div className="page-carousel-editor-row">
                    <label>{txt('effect')}</label>
                    <select
                        value={config.effect}
                        onChange={(event) => update({ effect: event.target.value })}
                    >
                        {CAROUSEL_EFFECTS.map((ef) => (
                            <option key={ef} value={ef}>{txt(`effect_${ef}`)}</option>
                        ))}
                    </select>
                </div>
                <div className="page-carousel-editor-row">
                    <label>{txt('speedMs')}</label>
                    <DraftNumberInput
                        min={0}
                        max={2000}
                        step={50}
                        value={config.speedMs}
                        onCommit={(rawValue) => update({ speedMs: rawValue })}
                    />
                </div>
                <div className="page-carousel-editor-row">
                    <label>{txt('controlsMode')}</label>
                    <select
                        value={config.showControls}
                        onChange={(event) => update({ showControls: event.target.value })}
                    >
                        {CAROUSEL_CONTROLS_MODES.map((cm) => (
                            <option key={cm} value={cm}>{txt(`controls_${cm}`)}</option>
                        ))}
                    </select>
                </div>
                <label className="page-carousel-editor-check">
                    <input
                        type="checkbox"
                        checked={config.autoStart}
                        onChange={(event) => update({ autoStart: event.target.checked })}
                    />
                    <span>{(config.mode === 'button' || config.mode === 'icon') ? txt('autoStartFullscreen') : txt('autoStartEmbedded')}</span>
                </label>
                <label className="page-carousel-editor-check">
                    <input
                        type="checkbox"
                        checked={config.loop}
                        onChange={(event) => update({ loop: event.target.checked })}
                    />
                    <span>{txt('loopPlayback')}</span>
                </label>
                <label className="page-carousel-editor-check">
                    <input
                        type="checkbox"
                        checked={config.showProgress}
                        onChange={(event) => update({ showProgress: event.target.checked })}
                    />
                    <span>{txt('showProgress')}</span>
                </label>
                <label className="page-carousel-editor-check">
                    <input
                        type="checkbox"
                        checked={config.showTitle}
                        onChange={(event) => update({ showTitle: event.target.checked })}
                    />
                    <span>{txt('showTitle')}</span>
                </label>
                <label className="page-carousel-editor-check">
                    <input
                        type="checkbox"
                        checked={config.pauseOnHover}
                        onChange={(event) => update({ pauseOnHover: event.target.checked })}
                    />
                    <span>{txt('pauseOnHover')}</span>
                </label>
            </div>

            <div className="page-carousel-editor-section">
                <div className="page-carousel-editor-section-title">{txt('sectionAlarmPause')}</div>
                <label className="page-carousel-editor-check">
                    <input
                        type="checkbox"
                        checked={config.alarmPause.enabled}
                        onChange={(event) => updateAlarmPause({ enabled: event.target.checked })}
                    />
                    <span>{txt('enableAlarmPause')}</span>
                </label>
                {config.alarmPause.enabled && (
                    <>
                        <div className="page-carousel-editor-row">
                            <label>{txt('alarmMinLevel')}</label>
                            <select
                                value={config.alarmPause.minLevel}
                                onChange={(event) => updateAlarmPause({ minLevel: Number(event.target.value) })}
                            >
                                {CAROUSEL_ALARM_LEVELS.map((lvl) => (
                                    <option key={lvl} value={lvl}>{txt(`alarmThreshold_${lvl}`)}</option>
                                ))}
                            </select>
                        </div>
                        <div className="page-carousel-editor-row">
                            <label>{txt('alarmPollSec')}</label>
                            <select
                                value={config.alarmPause.pollSec}
                                onChange={(event) => updateAlarmPause({ pollSec: Number(event.target.value) })}
                            >
                                {[5, 8, 10, 15, 30, 60].map((sec) => (
                                    <option key={sec} value={sec}>{sec}s</option>
                                ))}
                            </select>
                        </div>
                        <label className="page-carousel-editor-check">
                            <input
                                type="checkbox"
                                checked={config.alarmPause.autoResume}
                                onChange={(event) => updateAlarmPause({ autoResume: event.target.checked })}
                            />
                            <span>{txt('alarmAutoResume')}</span>
                        </label>
                        <div className="page-carousel-editor-hint">{txt('alarmPauseDesc')}</div>
                    </>
                )}
            </div>
        </div>
    );
}
