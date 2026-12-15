import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import httpsend from '../Assets/httpsend';
import { t } from '../i18n';
import {
    CAROUSEL_ACTIVITY_MESSAGE_TYPE,
    CAROUSEL_FULLSCREEN_MESSAGE_TYPE,
    CAROUSEL_KEY_MESSAGE_TYPE,
    CAROUSEL_MAX_SLIDE_LIFETIME_MS,
    DISPLAY_ACTIVE_MESSAGE_TYPE,
    computeCarouselMountedIndices,
    evaluateCarouselAlarms,
    normalizeCarouselConfig,
    resolveCarouselSlides,
    shouldRecycleInactiveSlide,
} from './pageCarousel';
import './PageCarousel.css';

const txt = (key) => t(`pageCarousel.${key}`);

const postFrameActiveState = (iframe, active) => {
    if (!iframe || !iframe.contentWindow) return;
    try {
        iframe.contentWindow.postMessage({
            type: DISPLAY_ACTIVE_MESSAGE_TYPE,
            active: active !== false,
        }, '*');
    } catch (error) {
        // Ignore cross-origin / timing errors on external link frames.
    }
};

const teardownIframeNode = (iframe) => {
    if (!iframe) return;
    postFrameActiveState(iframe, false);
    try {
        // Force immediate release of the child browsing context, GPU canvas & V8 heap.
        if (iframe.src !== 'about:blank') {
            iframe.src = 'about:blank';
        }
    } catch (error) {
        // Ignore cross-origin teardown restrictions.
    }
};

const CarouselSlideFrame = React.memo(function CarouselSlideFrame({
    index,
    title,
    url,
    isActive,
    registerFrame,
}) {
    const frameRef = useRef(null);
    const activeRef = useRef(isActive);
    activeRef.current = isActive;

    useEffect(() => {
        const node = frameRef.current;
        if (!node) return undefined;
        registerFrame(index, node);
        node.dataset.displayActive = activeRef.current ? '1' : '0';
        postFrameActiveState(node, activeRef.current);
        return () => {
            registerFrame(index, null);
            teardownIframeNode(node);
        };
    }, [index, registerFrame]);

    useEffect(() => {
        const node = frameRef.current;
        if (!node) return;
        node.dataset.displayActive = isActive ? '1' : '0';
        postFrameActiveState(node, isActive);
    }, [isActive]);

    return (
        <iframe
            ref={frameRef}
            title={title}
            src={url}
            className="page-carousel-iframe"
            allowFullScreen
            onLoad={() => {
                const node = frameRef.current;
                if (!node) return;
                const activeNow = activeRef.current;
                node.dataset.displayActive = activeNow ? '1' : '0';
                postFrameActiveState(node, activeNow);
            }}
        />
    );
});

export function PageCarouselPlayer({
    config,
    fullscreen = false,
    onClose,
}) {
    const normalized = useMemo(() => normalizeCarouselConfig(config), [config]);
    const normalizedRef = useRef(normalized);
    normalizedRef.current = normalized;

    const containerRef = useRef(null);
    const iframeRefs = useRef(new Map());
    const mountedAtRef = useRef(new Map());
    const progressFillRef = useRef(null);

    const [slides, setSlides] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeIndex, setActiveIndex] = useState(0);
    const [prevIndex, setPrevIndex] = useState(-1);
    const [keepPrev, setKeepPrev] = useState(false);
    const [slideEpochs, setSlideEpochs] = useState({});
    const [manualPaused, setManualPaused] = useState(() => (!fullscreen && !normalized.autoStart));
    const [hoverPaused, setHoverPaused] = useState(false);
    const [hudVisible, setHudVisible] = useState(true);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [isNativeFullscreen, setIsNativeFullscreen] = useState(
        () => Boolean(typeof document !== 'undefined' && document.fullscreenElement)
    );
    const [remainingSec, setRemainingSec] = useState(normalized.intervalSec);
    const [alarmState, setAlarmState] = useState({
        triggered: false,
        count: 0,
        highestLevel: 0,
        topAlarm: null,
        signature: '',
    });
    const [dismissedAlarmSig, setDismissedAlarmSig] = useState('');

    const hudTimerRef = useRef(null);
    const hudHoveredRef = useRef(false);
    const prevCleanupTimerRef = useRef(null);
    const configKey = useMemo(
        () => JSON.stringify({ pages: normalized.pages, intervalSec: normalized.intervalSec }),
        [normalized.pages, normalized.intervalSec]
    );

    const registerFrame = useCallback((index, node) => {
        if (node) {
            iframeRefs.current.set(index, node);
            mountedAtRef.current.set(index, Date.now());
        } else {
            iframeRefs.current.delete(index);
            mountedAtRef.current.delete(index);
        }
    }, []);

    // Load page tree once per page-list change (async, non-blocking).
    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        const loadPages = async () => {
            try {
                const res = await httpsend.getData('GetDmpageListKey', { ComboBox: '1' }, { silentErrors: true });
                if (cancelled) return;
                const tree = res && Array.isArray(res.data) ? res.data : [];
                const resolved = resolveCarouselSlides(normalizedRef.current, tree, httpsend.mainURL());
                setSlides(resolved);
                setActiveIndex(0);
                setPrevIndex(-1);
                setKeepPrev(false);
                setSlideEpochs({});
                mountedAtRef.current.clear();
            } catch (error) {
                if (!cancelled) {
                    setSlides([]);
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void loadPages();
        return () => { cancelled = true; };
    }, [configKey]);

    // Sliding window of mounted slides: active + preloaded next (+ briefly prev during transition).
    const mountedIndices = useMemo(() => computeCarouselMountedIndices({
        slideCount: slides.length,
        activeIndex,
        prevIndex,
        keepPrev,
    }), [slides.length, activeIndex, prevIndex, keepPrev]);

    // Unmount previous slide shortly after transition finishes to keep steady-state iframes <= 2.
    useEffect(() => {
        if (prevCleanupTimerRef.current) {
            clearTimeout(prevCleanupTimerRef.current);
            prevCleanupTimerRef.current = null;
        }
        if (!keepPrev) return undefined;
        const transitionMs = normalized.effect === 'none' ? 0 : normalized.speedMs;
        prevCleanupTimerRef.current = setTimeout(() => {
            prevCleanupTimerRef.current = null;
            setKeepPrev(false);
        }, transitionMs + 180);
        return () => {
            if (prevCleanupTimerRef.current) {
                clearTimeout(prevCleanupTimerRef.current);
                prevCleanupTimerRef.current = null;
            }
        };
    }, [keepPrev, activeIndex, normalized.effect, normalized.speedMs]);

    // Periodically recycle long-lived inactive iframes (critical for 2-slide 24/7 patrols).
    useEffect(() => {
        if (slides.length <= 1) return undefined;
        const recycleAgedInactiveSlides = () => {
            const now = Date.now();
            const toRecycle = [];
            mountedIndices.forEach((index) => {
                const mountedAt = mountedAtRef.current.get(index) || 0;
                if (shouldRecycleInactiveSlide({
                    index,
                    activeIndex,
                    prevIndex,
                    keepPrev,
                    mountedAt,
                    now,
                    maxLifetimeMs: CAROUSEL_MAX_SLIDE_LIFETIME_MS,
                })) {
                    toRecycle.push(index);
                }
            });
            if (toRecycle.length > 0) {
                setSlideEpochs((prev) => {
                    const next = { ...prev };
                    toRecycle.forEach((idx) => {
                        next[idx] = (next[idx] || 0) + 1;
                    });
                    return next;
                });
            }
        };
        recycleAgedInactiveSlides();
        const timer = setInterval(recycleAgedInactiveSlides, 60000);
        return () => clearInterval(timer);
    }, [slides.length, activeIndex, prevIndex, keepPrev, mountedIndices]);

    // Non-overlapping alarm polling when alarmPause is enabled.
    const alarmPauseCfg = normalized.alarmPause;
    useEffect(() => {
        if (!alarmPauseCfg.enabled) {
            setAlarmState({ triggered: false, count: 0, highestLevel: 0, topAlarm: null, signature: '' });
            return undefined;
        }
        let cancelled = false;
        let timer = null;
        const scheduleNext = () => {
            if (cancelled) return;
            timer = setTimeout(() => {
                void pollAlarms();
            }, alarmPauseCfg.pollSec * 1000);
        };
        const pollAlarms = async () => {
            if (cancelled) return;
            if (typeof document !== 'undefined' && document.hidden) {
                scheduleNext();
                return;
            }
            try {
                const res = await httpsend.getData('GetAlarmListKey', { type: '1', ComboBox: 'all' }, { silentErrors: true, timeout: 15000 });
                if (cancelled) return;
                const rows = res && Array.isArray(res.data) ? res.data : [];
                const evaluated = evaluateCarouselAlarms(rows, alarmPauseCfg);
                setAlarmState(evaluated);
                if (!evaluated.triggered && alarmPauseCfg.autoResume) {
                    setDismissedAlarmSig('');
                }
            } catch (error) {
                // Keep last known alarm state on transient error.
            } finally {
                scheduleNext();
            }
        };
        void pollAlarms();
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
        };
    }, [alarmPauseCfg.enabled, alarmPauseCfg.minLevel, alarmPauseCfg.autoResume, alarmPauseCfg.pollSec]);

    const alarmPaused = Boolean(
        alarmPauseCfg.enabled
        && alarmState.triggered
        && alarmState.signature
        && alarmState.signature !== dismissedAlarmSig
    );

    const isPaused = manualPaused || hoverPaused || alarmPaused || slides.length <= 1;

    const goToSlide = useCallback((nextIdx) => {
        if (!slides.length) return;
        const count = slides.length;
        const wrapped = ((nextIdx % count) + count) % count;
        setActiveIndex((current) => {
            if (current !== wrapped) {
                setPrevIndex(current);
                setKeepPrev(true);
            }
            return wrapped;
        });
    }, [slides.length]);

    const goNext = useCallback(() => {
        if (!slides.length) return;
        if (!normalized.loop && activeIndex >= slides.length - 1) {
            setManualPaused(true);
            return;
        }
        goToSlide(activeIndex + 1);
    }, [activeIndex, goToSlide, normalized.loop, slides.length]);

    const goPrev = useCallback(() => {
        if (!slides.length) return;
        goToSlide(activeIndex - 1);
    }, [activeIndex, goToSlide, slides.length]);

    const activeSlide = slides[activeIndex] || null;
    const durationMs = Math.max(3000, ((activeSlide && activeSlide.durationSec) || normalized.intervalSec) * 1000);

    const elapsedMsRef = useRef(0);
    const remainingSecRef = useRef(Math.ceil(durationMs / 1000));
    useEffect(() => {
        elapsedMsRef.current = 0;
        const initialSec = Math.max(0, Math.ceil(durationMs / 1000));
        remainingSecRef.current = initialSec;
        setRemainingSec(initialSec);
        if (progressFillRef.current) {
            progressFillRef.current.style.width = '0%';
        }
    }, [activeIndex, durationMs]);

    // Smooth countdown ticker: updates progress bar via DOM ref directly (zero 5Hz React re-renders).
    useEffect(() => {
        if (isPaused || !slides.length) return undefined;
        let lastTick = Date.now();
        const timer = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) {
                lastTick = Date.now();
                return;
            }
            const now = Date.now();
            const delta = Math.max(0, Math.min(1000, now - lastTick));
            lastTick = now;
            const next = elapsedMsRef.current + delta;
            if (next >= durationMs) {
                elapsedMsRef.current = 0;
                if (progressFillRef.current) {
                    progressFillRef.current.style.width = '0%';
                }
                goNext();
                return;
            }
            elapsedMsRef.current = next;
            if (progressFillRef.current) {
                const pct = Math.min(100, Math.max(0, (next / durationMs) * 100));
                progressFillRef.current.style.width = `${pct.toFixed(1)}%`;
            }
            const nextSec = Math.max(0, Math.ceil((durationMs - next) / 1000));
            if (nextSec !== remainingSecRef.current) {
                remainingSecRef.current = nextSec;
                setRemainingSec(nextSec);
            }
        }, 200);
        return () => clearInterval(timer);
    }, [durationMs, goNext, isPaused, slides.length]);

    // Auto-hide HUD after inactivity in hover mode (stay visible while cursor is over HUD/drawer).
    const scheduleHudHide = useCallback(() => {
        if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
        if (normalized.showControls === 'hover' && !hudHoveredRef.current) {
            hudTimerRef.current = setTimeout(() => {
                if (!hudHoveredRef.current) {
                    setHudVisible(false);
                    setDrawerOpen(false);
                }
            }, 3500);
        }
    }, [normalized.showControls]);

    const revealHud = useCallback(() => {
        if (normalized.showControls === 'hidden') return;
        setHudVisible(true);
        scheduleHudHide();
    }, [normalized.showControls, scheduleHudHide]);

    useEffect(() => {
        if (normalized.showControls === 'always') {
            setHudVisible(true);
            return undefined;
        }
        if (normalized.showControls === 'hidden') {
            setHudVisible(false);
            return undefined;
        }
        revealHud();
        return () => {
            if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
        };
    }, [normalized.showControls, revealHud]);

    const handleControlKey = useCallback((key) => {
        if (key === 'Escape') {
            if (drawerOpen) {
                setDrawerOpen(false);
            } else if (document.fullscreenElement && document.exitFullscreen) {
                document.exitFullscreen().catch(() => {});
            } else if (fullscreen && typeof onClose === 'function') {
                onClose();
            }
        } else if (key === 'ArrowRight') {
            revealHud();
            goNext();
        } else if (key === 'ArrowLeft') {
            revealHud();
            goPrev();
        } else if (key === ' ') {
            revealHud();
            setManualPaused((prev) => !prev);
        }
    }, [drawerOpen, fullscreen, goNext, goPrev, onClose, revealHud]);

    const toggleBrowserFullscreen = useCallback(() => {
        if (!document.fullscreenElement) {
            const target = containerRef.current || document.documentElement;
            if (target && target.requestFullscreen) {
                target.requestFullscreen().catch(() => {});
            }
        } else if (document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
        }
    }, []);

    // Receive mouse/touch activity, hotkeys & fullscreen toggle forwarded from child VIBuilder iframes.
    useEffect(() => {
        const onChildMessage = (event) => {
            if (!event) return;
            if (typeof window !== 'undefined' && event.origin && event.origin !== window.location.origin) {
                return;
            }
            const isOwnChild = Array.from(iframeRefs.current.values()).some(
                (frame) => frame && frame.contentWindow === event.source
            );
            if (!isOwnChild) return;
            const data = event.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === CAROUSEL_ACTIVITY_MESSAGE_TYPE) {
                revealHud();
            } else if (data.type === CAROUSEL_KEY_MESSAGE_TYPE && data.key) {
                handleControlKey(data.key);
            } else if (data.type === CAROUSEL_FULLSCREEN_MESSAGE_TYPE) {
                revealHud();
                toggleBrowserFullscreen();
            }
        };
        window.addEventListener('message', onChildMessage);
        return () => window.removeEventListener('message', onChildMessage);
    }, [handleControlKey, revealHud, toggleBrowserFullscreen]);

    // Keyboard shortcuts when fullscreen overlay or native fullscreen is active.
    useEffect(() => {
        if (!fullscreen && !isNativeFullscreen) return undefined;
        const onKeyDown = (event) => {
            if (event.key === ' ') {
                event.preventDefault();
            }
            handleControlKey(event.key);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [fullscreen, handleControlKey, isNativeFullscreen]);

    useEffect(() => {
        const onFsChange = () => {
            const activeFs = Boolean(document.fullscreenElement);
            setIsNativeFullscreen(activeFs);
            revealHud();
        };
        document.addEventListener('fullscreenchange', onFsChange);
        return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, [revealHud]);

    const transitionStyle = normalized.effect === 'none'
        ? undefined
        : { transition: `opacity ${normalized.speedMs}ms ease, transform ${normalized.speedMs}ms ease` };

    const showHudNow = normalized.showControls === 'always'
        || (normalized.showControls === 'hover' && (hudVisible || drawerOpen || alarmPaused || manualPaused));

    const content = (
        <div
            ref={containerRef}
            className={`page-carousel-viewport appearance-${normalized.appearance}${fullscreen ? ' is-fullscreen' : ''}`}
            onMouseMove={revealHud}
            onMouseEnter={() => {
                revealHud();
                if (normalized.pauseOnHover) setHoverPaused(true);
            }}
            onMouseLeave={() => {
                if (normalized.pauseOnHover) setHoverPaused(false);
            }}
        >
            <div className="page-carousel-stage">
                {loading && (
                    <div className="page-carousel-empty">
                        <div className="page-carousel-empty-title">{txt('loading')}</div>
                    </div>
                )}
                {!loading && slides.length === 0 && (
                    <div className="page-carousel-empty">
                        <div className="page-carousel-empty-title">{txt('emptyTitle')}</div>
                        <div className="page-carousel-empty-sub">{txt('emptyHint')}</div>
                    </div>
                )}
                {!loading && slides.map((slide, index) => {
                    const isActive = index === activeIndex;
                    const isPrev = keepPrev && index === prevIndex && !isActive;
                    const isMounted = mountedIndices.has(index);
                    const epoch = slideEpochs[index] || 0;
                    const slideCls = [
                        'page-carousel-slide',
                        `effect-${normalized.effect}`,
                        isActive ? 'is-active' : '',
                        isPrev ? 'is-prev' : '',
                    ].filter(Boolean).join(' ');
                    return (
                        <div key={`${slide.id}-${index}`} className={slideCls} style={transitionStyle}>
                            {isMounted && (
                                <CarouselSlideFrame
                                    key={`${slide.id}-${index}-ep${epoch}`}
                                    index={index}
                                    title={slide.name}
                                    url={slide.url}
                                    isActive={isActive}
                                    registerFrame={registerFrame}
                                />
                            )}
                        </div>
                    );
                })}
            </div>

            {alarmPaused && (
                <div className={`page-carousel-alarm-banner level-${alarmState.highestLevel}`} role="status">
                    <span className="page-carousel-alarm-pulse" aria-hidden="true" />
                    <span className="page-carousel-alarm-text">
                        {txt('alarmPausedBanner')
                            .replace('{count}', String(alarmState.count))
                            .replace('{level}', txt(`alarmLevel${alarmState.highestLevel}`))
                            .replace('{name}', (alarmState.topAlarm && alarmState.topAlarm.name) || '')}
                    </span>
                    <button
                        type="button"
                        className="page-carousel-alarm-btn"
                        onClick={() => setDismissedAlarmSig(alarmState.signature)}
                    >
                        {txt('resumeIgnoreAlarm')}
                    </button>
                </div>
            )}

            {normalized.showProgress && slides.length > 1 && (
                <div className="page-carousel-progress-track">
                    <div
                        ref={progressFillRef}
                        className={`page-carousel-progress-fill${alarmPaused ? ' is-alarm' : ''}`}
                        style={{ width: '0%' }}
                    />
                </div>
            )}

            {drawerOpen && slides.length > 0 && (
                <div
                    className="page-carousel-drawer"
                    role="menu"
                    onMouseEnter={() => {
                        hudHoveredRef.current = true;
                        if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
                    }}
                    onMouseLeave={() => {
                        hudHoveredRef.current = false;
                        scheduleHudHide();
                    }}
                >
                    {slides.map((slide, index) => (
                        <button
                            key={`drawer-${slide.id}-${index}`}
                            type="button"
                            className={`page-carousel-drawer-item${index === activeIndex ? ' is-active' : ''}`}
                            onClick={() => {
                                goToSlide(index);
                                setDrawerOpen(false);
                            }}
                        >
                            <span>{index + 1}. {slide.name}</span>
                            {slide.isExternal && <span className="page-carousel-drawer-tag">{txt('externalTag')}</span>}
                        </button>
                    ))}
                </div>
            )}

            {normalized.showControls !== 'hidden' && !showHudNow && (
                <div
                    className="page-carousel-hud-sensor"
                    title={txt('showControlsHint')}
                    onMouseEnter={revealHud}
                    onMouseMove={revealHud}
                    onClick={revealHud}
                >
                    <span className="page-carousel-hud-pill" aria-hidden="true" />
                </div>
            )}

            {normalized.showControls !== 'hidden' && (
                <div
                    className={`page-carousel-hud${showHudNow ? '' : ' is-hidden'}`}
                    onMouseEnter={() => {
                        hudHoveredRef.current = true;
                        if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
                    }}
                    onMouseLeave={() => {
                        hudHoveredRef.current = false;
                        scheduleHudHide();
                    }}
                >
                    {slides.length > 1 && (
                        <>
                            <button
                                type="button"
                                className="page-carousel-hud-btn"
                                title={txt('prevPage')}
                                onClick={goPrev}
                            >
                                &#9664;
                            </button>
                            <button
                                type="button"
                                className={`page-carousel-hud-btn${isPaused ? ' is-active' : ''}`}
                                title={isPaused ? txt('resume') : txt('pause')}
                                onClick={() => {
                                    if (alarmPaused) {
                                        setDismissedAlarmSig(alarmState.signature);
                                        setManualPaused(false);
                                    } else {
                                        setManualPaused((prev) => !prev);
                                    }
                                }}
                            >
                                {isPaused ? txt('resume') : txt('pause')}
                            </button>
                            <button
                                type="button"
                                className="page-carousel-hud-btn"
                                title={txt('nextPage')}
                                onClick={goNext}
                            >
                                &#9654;
                            </button>
                        </>
                    )}
                    {normalized.showTitle && activeSlide && (
                        <span className="page-carousel-hud-title" title={activeSlide.name}>
                            <span className="page-carousel-hud-index">
                                {activeIndex + 1}/{slides.length}
                            </span>
                            <span>{activeSlide.name}</span>
                        </span>
                    )}
                    {slides.length > 1 && (
                        <span className="page-carousel-hud-countdown">
                            {alarmPaused ? txt('alarmBadge') : (isPaused ? txt('pausedBadge') : `${remainingSec}s`)}
                        </span>
                    )}
                    {slides.length > 1 && (
                        <button
                            type="button"
                            className={`page-carousel-hud-btn${drawerOpen ? ' is-active' : ''}`}
                            onClick={() => setDrawerOpen((prev) => !prev)}
                        >
                            {txt('directory')}
                        </button>
                    )}
                    <button
                        type="button"
                        className="page-carousel-hud-btn"
                        title={isNativeFullscreen ? txt('exitFullscreen') : txt('fullscreen')}
                        onClick={toggleBrowserFullscreen}
                    >
                        {isNativeFullscreen ? txt('exitFullscreen') : txt('fullscreen')}
                    </button>
                    {fullscreen && typeof onClose === 'function' && (
                        <button
                            type="button"
                            className="page-carousel-hud-btn is-close"
                            title={txt('closePatrol')}
                            onClick={onClose}
                        >
                            {txt('closePatrol')}
                        </button>
                    )}
                </div>
            )}
        </div>
    );

    if (fullscreen) {
        return (
            <div className="page-carousel-fullscreen-overlay" role="dialog" aria-modal="true" aria-label={txt('title')}>
                {content}
            </div>
        );
    }
    return content;
}

export default function PageCarouselControl({
    config,
    width = 160,
    height = 44,
    designMode = false,
    isSwiper = false,
    onOpenCarousel,
}) {
    const normalized = useMemo(() => normalizeCarouselConfig(config), [config]);
    const autoLaunchedRef = useRef(false);

    useEffect(() => {
        if (designMode || isSwiper) return;
        if ((normalized.mode !== 'button' && normalized.mode !== 'icon') || !normalized.autoStart) return;
        if (!normalized.pages.length || autoLaunchedRef.current) return;
        if (typeof onOpenCarousel === 'function') {
            autoLaunchedRef.current = true;
            onOpenCarousel(normalized);
        }
    }, [designMode, isSwiper, normalized, onOpenCarousel]);

    if (normalized.mode === 'icon') {
        const label = normalized.buttonLabel || txt('startPatrol');
        const disabled = !designMode && (isSwiper || normalized.pages.length === 0);
        const tooltip = isSwiper
            ? txt('nestedDisabled')
            : `${label}${normalized.pages.length ? ` (${normalized.pages.length})` : ''}`;
        return (
            <div style={{ width, height }}>
                <button
                    type="button"
                    className={`page-carousel-icon-btn appearance-${normalized.appearance} shape-${normalized.iconShape}`}
                    disabled={disabled}
                    title={tooltip}
                    aria-label={tooltip}
                    onClick={() => {
                        if (designMode || disabled) return;
                        if (typeof onOpenCarousel === 'function') {
                            onOpenCarousel(normalized);
                        }
                    }}
                >
                    <svg className="page-carousel-icon-svg" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                        <path
                            d="M25.5 16A9.5 9.5 0 1 1 22.2 8.8"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                        />
                        <path
                            d="M22.8 5.4V9.4H18.8"
                            stroke="currentColor"
                            strokeWidth="2.1"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                        <polygon points="13.5,11.8 13.5,20.2 20.6,16" fill="currentColor" />
                    </svg>
                    {normalized.showIconBadge && normalized.pages.length > 0 && (
                        <span className="page-carousel-icon-badge">{normalized.pages.length}</span>
                    )}
                    {normalized.alarmPause.enabled && (
                        <span className="page-carousel-icon-alarm-dot" aria-hidden="true" />
                    )}
                </button>
            </div>
        );
    }

    if (normalized.mode === 'button') {
        const label = normalized.buttonLabel || txt('startPatrol');
        const disabled = !designMode && (isSwiper || normalized.pages.length === 0);
        return (
            <div style={{ width, height }}>
                <button
                    type="button"
                    className={`page-carousel-launch-btn appearance-${normalized.appearance}`}
                    disabled={disabled}
                    title={isSwiper ? txt('nestedDisabled') : label}
                    onClick={() => {
                        if (designMode || disabled) return;
                        if (typeof onOpenCarousel === 'function') {
                            onOpenCarousel(normalized);
                        }
                    }}
                >
                    <span aria-hidden="true">&#9654;</span>
                    <span>{label}</span>
                    <span className="page-carousel-launch-count">{normalized.pages.length}</span>
                    {normalized.alarmPause.enabled && (
                        <span
                            className="page-carousel-launch-alarm-dot"
                            title={txt('alarmPauseEnabledHint')}
                        />
                    )}
                </button>
            </div>
        );
    }

    // Embedded viewport mode
    if (designMode || isSwiper) {
        return (
            <div
                className={`page-carousel-viewport appearance-${normalized.appearance}`}
                style={{ width, height }}
            >
                <div className="page-carousel-empty">
                    <div className="page-carousel-empty-title">
                        {isSwiper ? txt('nestedDisabled') : txt('embeddedPreviewTitle')}
                    </div>
                    <div className="page-carousel-empty-sub">
                        {normalized.pages.length > 0
                            ? txt('configuredSummary')
                                .replace('{count}', String(normalized.pages.length))
                                .replace('{sec}', String(normalized.intervalSec))
                            : txt('emptyHint')}
                    </div>
                    {normalized.pages.length > 0 && (
                        <div className="page-carousel-design-chips">
                            {normalized.pages.slice(0, 6).map((page, idx) => (
                                <span key={page.id} className="page-carousel-design-chip">
                                    <span className="idx">{idx + 1}</span>
                                    <span>{page.name}</span>
                                    {page.duration > 0 && <span>({page.duration}s)</span>}
                                </span>
                            ))}
                            {normalized.pages.length > 6 && (
                                <span className="page-carousel-design-chip">+{normalized.pages.length - 6}</span>
                            )}
                        </div>
                    )}
                    <div className="page-carousel-design-meta">
                        <span className="page-carousel-design-badge">{txt(`effect_${normalized.effect}`)}</span>
                        {normalized.alarmPause.enabled && (
                            <span className="page-carousel-design-badge is-alarm">
                                {txt('alarmPauseTag').replace('{level}', txt(`alarmLevel${normalized.alarmPause.minLevel}`))}
                            </span>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div style={{ width, height }}>
            <PageCarouselPlayer config={normalized} fullscreen={false} />
        </div>
    );
}
