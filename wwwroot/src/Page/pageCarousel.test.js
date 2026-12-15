import {
    CAROUSEL_MAX_SLIDE_LIFETIME_MS,
    buildCarouselConfigFromLegacyPlay,
    computeCarouselMountedIndices,
    evaluateCarouselAlarms,
    getRecommendedCarouselSize,
    normalizeCarouselConfig,
    parseDisplayActiveMessage,
    resizeCarouselShape,
    resolveCarouselSlides,
    shouldRecycleInactiveSlide,
} from './pageCarousel';

test('normalizes carousel config with clamped defaults and deduplicated pages', () => {
    const cfg = normalizeCarouselConfig({
        mode: 'button',
        pages: [
            { id: '4', name: 'UPS-A', duration: 15 },
            { id: '2', name: '3D', duration: 0 },
            { id: '4', name: 'Duplicate', duration: 99 },
        ],
        intervalSec: 1,
        effect: 'slide',
        speedMs: 9999,
        alarmPause: { enabled: true, minLevel: 4, autoResume: false, pollSec: 2 },
    });
    expect(cfg.mode).toBe('button');
    expect(cfg.pages).toEqual([
        { id: '4', name: 'UPS-A', duration: 15 },
        { id: '2', name: '3D', duration: 0 },
    ]);
    expect(cfg.intervalSec).toBe(3);
    expect(cfg.speedMs).toBe(2000);
    expect(cfg.alarmPause).toEqual({
        enabled: true,
        minLevel: 4,
        autoResume: false,
        pollSec: 5,
    });
});

test('upgrades legacy play shape props while preserving exact page order and alarm auto-pause', () => {
    const shapeProps = {
        moduleJson: {
            children: [{
                className: 'Image',
                attrs: { name: 'play', ani: 'slide', anitime: 12, anispeed: 500 },
            }],
            attrs: {},
        },
    };
    const clickEvnt = [
        { pagekey: '4', name: 'UPS-A' },
        { pagekey: '2', name: '3D' },
        { pagekey: '3', name: 'Door' },
    ];
    const cfg = buildCarouselConfigFromLegacyPlay(shapeProps, clickEvnt);
    expect(cfg.mode).toBe('button');
    expect(cfg.effect).toBe('slide');
    expect(cfg.intervalSec).toBe(12);
    expect(cfg.speedMs).toBe(500);
    expect(cfg.pages.map((p) => p.id)).toEqual(['4', '2', '3']);
    expect(cfg.alarmPause.enabled).toBe(true);
});

test('resolves slides in exact user order, opens PageType=3 directly, skips PageType=2 folders, and respects per-page duration', () => {
    const tree = [
        { id: '1', PageName: 'Folder', PageType: '2', PageTxt: '', children: [
            { id: '2', PageName: '3D', PageType: '3', PageTxt: 'http://192.168.1.200:5008/?tk=', children: [] },
            { id: '3', PageName: 'Door', PageType: '1', PageTxt: 'DoorAttendance_9Split', children: [] },
        ] },
        { id: '4', PageName: 'UPS-A', PageType: '1', PageTxt: 'Kehua_MR33125-75_UPS_IndustrialV3', children: [] },
    ];
    const slides = resolveCarouselSlides({
        intervalSec: 10,
        pages: [
            { id: '4', name: 'UPS-A', duration: 0 },
            { id: '1', name: 'Folder', duration: 0 },
            { id: '2', name: '3D', duration: 20 },
            { id: '3', name: 'Door', duration: 8 },
        ],
    }, tree, 'http://192.168.1.200:8086/VIBuilder/');

    expect(slides).toEqual([
        {
            id: '4',
            name: 'UPS-A',
            url: 'http://192.168.1.200:8086/VIBuilder/index.html?type=preview&swiper=1&title=Kehua_MR33125-75_UPS_IndustrialV3',
            isExternal: false,
            pageType: '1',
            durationSec: 10,
        },
        {
            id: '2',
            name: '3D',
            url: 'http://192.168.1.200:5008/?tk=',
            isExternal: true,
            pageType: '3',
            durationSec: 20,
        },
        {
            id: '3',
            name: 'Door',
            url: 'http://192.168.1.200:8086/VIBuilder/index.html?type=preview&swiper=1&title=DoorAttendance_9Split',
            isExternal: false,
            pageType: '1',
            durationSec: 8,
        },
    ]);
});

test('evaluates real-time alarms against minLevel threshold and ranks highest severity first', () => {
    const alarms = [
        { id: '10', AlarmLevel: '2', TextMessage: 'Room1,AC-1,Filter Warning,2,12-08 14:00', update_time: '2026-12-08 14:00:00' },
        { id: '11', AlarmLevel: '4', TextMessage: 'Room1,UPS-A,Mains Failure,4,12-08 14:01', update_time: '2026-12-08 14:01:00' },
        { id: '12', AlarmLevel: '3', TextMessage: 'Room1,UPS-B,Overload,3,12-08 14:02', update_time: '2026-12-08 14:02:00' },
    ];

    const majorRes = evaluateCarouselAlarms(alarms, { enabled: true, minLevel: 3 });
    expect(majorRes.triggered).toBe(true);
    expect(majorRes.count).toBe(2);
    expect(majorRes.highestLevel).toBe(4);
    expect(majorRes.topAlarm.name).toBe('UPS-A · Mains Failure');

    const emergencyRes = evaluateCarouselAlarms(alarms, { enabled: true, minLevel: 5 });
    expect(emergencyRes.triggered).toBe(false);
    expect(emergencyRes.count).toBe(0);

    const disabledRes = evaluateCarouselAlarms(alarms, { enabled: false, minLevel: 1 });
    expect(disabledRes.triggered).toBe(false);
});

test('parses display-page-active messages for frame polling hibernation', () => {
    expect(parseDisplayActiveMessage({ type: 'display-page-active', active: false })).toBe(false);
    expect(parseDisplayActiveMessage({ type: 'display-page-active', active: true })).toBe(true);
    expect(parseDisplayActiveMessage('{"type":"display-page-active","active":false}')).toBe(false);
    expect(parseDisplayActiveMessage('display-page-inactive')).toBe(false);
    expect(parseDisplayActiveMessage({ type: 'unrelated-message' })).toBeNull();
});

test('supports compact icon mode, icon shapes, and recommended shape resizing', () => {
    const cfg = normalizeCarouselConfig({
        mode: 'icon',
        iconShape: 'circle',
        showIconBadge: true,
        appearance: 'minimal',
    });
    expect(cfg.mode).toBe('icon');
    expect(cfg.iconShape).toBe('circle');
    expect(cfg.showIconBadge).toBe(true);
    expect(cfg.appearance).toBe('minimal');
    expect(getRecommendedCarouselSize('icon')).toEqual({ width: 44, height: 44 });
    expect(getRecommendedCarouselSize('button')).toEqual({ width: 168, height: 42 });
    expect(getRecommendedCarouselSize('embedded')).toEqual({ width: 960, height: 540 });

    const resized = resizeCarouselShape({
        width: 960,
        height: 540,
        moduleJson: { width: 960, height: 540, children: [{ className: 'pageCarousel', attrs: { width: 960, height: 540 } }] },
    }, 44, 44);
    expect(resized.width).toBe(44);
    expect(resized.height).toBe(44);
    expect(resized.moduleJson.children[0].attrs).toEqual({ width: 44, height: 44 });
});

test('limits mounted carousel iframes to a sliding window of at most 2 steady-state slides', () => {
    const asSorted = (opts) => Array.from(computeCarouselMountedIndices(opts)).sort((a, b) => a - b);

    expect(asSorted({ slideCount: 0, activeIndex: 0 })).toEqual([]);
    expect(asSorted({ slideCount: 1, activeIndex: 0 })).toEqual([0]);
    expect(asSorted({ slideCount: 2, activeIndex: 0 })).toEqual([0, 1]);
    expect(asSorted({ slideCount: 2, activeIndex: 1 })).toEqual([0, 1]);

    // With 10 pages, steady-state only keeps active + next mounted (<= 2 iframes).
    expect(asSorted({ slideCount: 10, activeIndex: 4, prevIndex: 3, keepPrev: false })).toEqual([4, 5]);
    // During transition animation, prevIndex stays mounted briefly and wraps cleanly at boundaries.
    expect(asSorted({ slideCount: 10, activeIndex: 0, prevIndex: 9, keepPrev: true })).toEqual([0, 1, 9]);
    // After transition completes, prevIndex is dropped so its iframe can be released.
    expect(asSorted({ slideCount: 10, activeIndex: 0, prevIndex: 9, keepPrev: false })).toEqual([0, 1]);
});

test('recycles long-lived off-screen carousel slides while never recycling the active or transitioning slide', () => {
    const now = 1000000 + CAROUSEL_MAX_SLIDE_LIFETIME_MS;
    const oldMountedAt = 1000000;
    const freshMountedAt = now - 60000;

    expect(shouldRecycleInactiveSlide({
        index: 1,
        activeIndex: 0,
        prevIndex: -1,
        keepPrev: false,
        mountedAt: oldMountedAt,
        now,
    })).toBe(true);

    expect(shouldRecycleInactiveSlide({
        index: 1,
        activeIndex: 0,
        prevIndex: -1,
        keepPrev: false,
        mountedAt: freshMountedAt,
        now,
    })).toBe(false);

    // Active slide is never recycled mid-view.
    expect(shouldRecycleInactiveSlide({
        index: 0,
        activeIndex: 0,
        prevIndex: -1,
        keepPrev: false,
        mountedAt: oldMountedAt,
        now,
    })).toBe(false);

    // Transitioning previous slide is never recycled mid-fade, but can be recycled once keepPrev is false.
    expect(shouldRecycleInactiveSlide({
        index: 1,
        activeIndex: 0,
        prevIndex: 1,
        keepPrev: true,
        mountedAt: oldMountedAt,
        now,
    })).toBe(false);
    expect(shouldRecycleInactiveSlide({
        index: 1,
        activeIndex: 0,
        prevIndex: 1,
        keepPrev: false,
        mountedAt: oldMountedAt,
        now,
    })).toBe(true);
});
