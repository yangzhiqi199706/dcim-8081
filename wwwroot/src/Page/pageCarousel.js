import {
    buildPreviewPageUrl,
    isExternalPageTarget,
    resolveExternalPageUrl,
} from './pageNavigation';

export const CAROUSEL_MODES = ['embedded', 'button', 'icon'];
export const CAROUSEL_ICON_SHAPES = ['rounded', 'circle'];
export const CAROUSEL_EFFECTS = ['fade', 'slide', 'none'];
export const CAROUSEL_CONTROLS_MODES = ['hover', 'always', 'hidden'];
export const CAROUSEL_APPEARANCES = ['dark', 'glass', 'minimal'];
export const CAROUSEL_ALARM_LEVELS = [1, 2, 3, 4, 5];

export const DISPLAY_ACTIVE_MESSAGE_TYPE = 'display-page-active';
export const CAROUSEL_ACTIVITY_MESSAGE_TYPE = 'vibuilder-carousel-activity';
export const CAROUSEL_KEY_MESSAGE_TYPE = 'vibuilder-carousel-key';
export const CAROUSEL_FULLSCREEN_MESSAGE_TYPE = 'vibuilder-carousel-fullscreen';
export const CAROUSEL_MAX_SLIDE_LIFETIME_MS = 30 * 60 * 1000;

export const computeCarouselMountedIndices = ({
    slideCount = 0,
    activeIndex = 0,
    prevIndex = -1,
    keepPrev = false,
}) => {
    const count = Math.max(0, Number(slideCount) || 0);
    const mounted = new Set();
    if (count === 0) return mounted;
    const safeActive = ((Number(activeIndex) || 0) % count + count) % count;
    mounted.add(safeActive);
    if (count > 1) {
        mounted.add((safeActive + 1) % count);
    }
    if (keepPrev && Number.isInteger(prevIndex) && prevIndex >= 0 && prevIndex < count) {
        mounted.add(prevIndex);
    }
    return mounted;
};

export const shouldRecycleInactiveSlide = ({
    index,
    activeIndex,
    prevIndex = -1,
    keepPrev = false,
    mountedAt = 0,
    now = Date.now(),
    maxLifetimeMs = CAROUSEL_MAX_SLIDE_LIFETIME_MS,
}) => {
    if (index === activeIndex) return false;
    if (keepPrev && index === prevIndex) return false;
    if (!Number.isFinite(mountedAt) || mountedAt <= 0) return false;
    return (now - mountedAt) >= maxLifetimeMs;
};

const KNOWN_DISPLAY_ACTIVE_TYPES = new Set([
    'display-page-active',
    'displayPageActive',
    'vi-builder-display-active',
    'vi-builder-frame-active',
    'iframe-active',
    'xadmin-tab-active',
]);

const clampInt = (value, fallback, min, max) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
};

export const normalizeCarouselPageItem = (entry) => {
    if (!entry || typeof entry !== 'object') return null;
    const rawId = entry.id !== undefined ? entry.id : entry.pagekey;
    const id = rawId === undefined || rawId === null ? '' : String(rawId).trim();
    if (!id) return null;
    const name = String(entry.name || entry.PageName || id).trim().slice(0, 120);
    const rawDuration = Number(entry.duration);
    const duration = Number.isFinite(rawDuration) && rawDuration > 0
        ? clampInt(rawDuration, 0, 3, 3600)
        : 0;
    return { id, name, duration };
};

export const normalizeAlarmPauseConfig = (value) => {
    const input = value && typeof value === 'object' ? value : {};
    return {
        enabled: input.enabled !== false,
        minLevel: clampInt(input.minLevel, 3, 1, 5),
        autoResume: input.autoResume !== false,
        pollSec: clampInt(input.pollSec, 8, 5, 60),
    };
};

export const normalizeCarouselConfig = (value) => {
    const input = value && typeof value === 'object' ? value : {};
    const mode = CAROUSEL_MODES.includes(input.mode) ? input.mode : 'embedded';
    const seen = new Set();
    const pages = [];
    (Array.isArray(input.pages) ? input.pages : []).forEach((item) => {
        const normalized = normalizeCarouselPageItem(item);
        if (!normalized || seen.has(normalized.id)) return;
        seen.add(normalized.id);
        pages.push(normalized);
    });
    const rawEffect = String(input.effect || 'fade').toLowerCase();
    const effect = CAROUSEL_EFFECTS.includes(rawEffect) ? rawEffect : 'fade';
    const showControls = CAROUSEL_CONTROLS_MODES.includes(input.showControls) ? input.showControls : 'hover';
    const appearance = CAROUSEL_APPEARANCES.includes(input.appearance) ? input.appearance : 'dark';
    const iconShape = CAROUSEL_ICON_SHAPES.includes(input.iconShape) ? input.iconShape : 'rounded';
    return {
        mode,
        pages,
        intervalSec: clampInt(input.intervalSec, 10, 3, 3600),
        effect,
        speedMs: clampInt(input.speedMs, 400, 0, 2000),
        autoStart: input.autoStart !== undefined ? Boolean(input.autoStart) : mode === 'embedded',
        loop: input.loop !== false,
        showControls,
        showProgress: input.showProgress !== false,
        showTitle: input.showTitle !== false,
        pauseOnHover: Boolean(input.pauseOnHover),
        appearance,
        iconShape,
        showIconBadge: Boolean(input.showIconBadge),
        buttonLabel: typeof input.buttonLabel === 'string' ? input.buttonLabel.slice(0, 60) : '',
        alarmPause: normalizeAlarmPauseConfig(input.alarmPause),
    };
};

export const getRecommendedCarouselSize = (mode) => {
    if (mode === 'icon') return { width: 44, height: 44 };
    if (mode === 'button') return { width: 168, height: 42 };
    return { width: 960, height: 540 };
};

export const resizeCarouselShape = (shape, width, height) => {
    if (!shape || !shape.moduleJson) return shape;
    const nextW = Math.max(24, Math.round(Number(width) || 44));
    const nextH = Math.max(24, Math.round(Number(height) || 44));
    const children = Array.isArray(shape.moduleJson.children)
        ? shape.moduleJson.children.map((child, idx) => (
            idx === 0
                ? { ...child, attrs: { ...(child.attrs || {}), width: nextW, height: nextH } }
                : child
        ))
        : [];
    return {
        ...shape,
        width: nextW,
        height: nextH,
        moduleJson: {
            ...shape.moduleJson,
            width: nextW,
            height: nextH,
            children,
        },
    };
};

export const buildCarouselConfigFromLegacyPlay = (shapeProps, clickEvnt) => {
    const firstChild = shapeProps && shapeProps.moduleJson && Array.isArray(shapeProps.moduleJson.children)
        ? shapeProps.moduleJson.children[0]
        : null;
    const firstAttrs = (firstChild && firstChild.attrs) || {};
    const moduleAttrs = (shapeProps && shapeProps.moduleJson && shapeProps.moduleJson.attrs) || {};
    const rawEvents = Array.isArray(clickEvnt) && clickEvnt.length
        ? clickEvnt
        : (Array.isArray(moduleAttrs.dataKey) ? moduleAttrs.dataKey : []);
    const pages = rawEvents
        .filter((item) => item && item.pagekey !== undefined && item.pagekey !== null && String(item.pagekey).trim() !== '')
        .map((item) => ({
            id: String(item.pagekey).trim(),
            name: String(item.name || item.pagekey).trim(),
            duration: 0,
        }));
    const legacyEffect = String(firstAttrs.ani || 'fade').toLowerCase();
    const mappedEffect = legacyEffect === 'slide' ? 'slide' : 'fade';
    return normalizeCarouselConfig({
        mode: 'button',
        pages,
        intervalSec: clampInt(firstAttrs.anitime, 8, 3, 3600),
        effect: mappedEffect,
        speedMs: clampInt(firstAttrs.anispeed, 400, 0, 2000),
        autoStart: false,
        loop: true,
        showControls: 'hover',
        showProgress: true,
        showTitle: true,
        pauseOnHover: false,
        appearance: 'dark',
        alarmPause: {
            enabled: true,
            minLevel: 3,
            autoResume: true,
            pollSec: 8,
        },
    });
};

export const flattenPageTree = (treeRows) => {
    const flat = [];
    const visit = (nodes, depth = 0) => {
        if (!Array.isArray(nodes)) return;
        nodes.forEach((node) => {
            if (!node || typeof node !== 'object') return;
            const id = node.id !== undefined && node.id !== null ? String(node.id).trim() : '';
            const pageType = node.PageType !== undefined && node.PageType !== null ? String(node.PageType).trim() : '1';
            const pageTxt = node.PageTxt !== undefined && node.PageTxt !== null ? String(node.PageTxt).trim() : '';
            const pageName = String(node.PageName || pageTxt || id).trim();
            if (id) {
                flat.push({
                    id,
                    pageType,
                    pageTxt,
                    pageName,
                    depth,
                    isExternal: isExternalPageTarget(pageTxt, pageType),
                    isEmptyFolder: pageType === '2' || !pageTxt,
                });
            }
            if (Array.isArray(node.children) && node.children.length > 0) {
                visit(node.children, depth + 1);
            }
        });
    };
    visit(treeRows, 0);
    return flat;
};

export const resolveCarouselSlides = (config, treeRows, mainBaseUrl) => {
    const normalized = normalizeCarouselConfig(config);
    const flatPages = flattenPageTree(treeRows);
    const pageById = new Map(flatPages.map((page) => [page.id, page]));
    const slides = [];

    normalized.pages.forEach((item) => {
        const record = pageById.get(item.id);
        if (!record) {
            if (isExternalPageTarget(item.id)) {
                const directUrl = resolveExternalPageUrl(item.id);
                if (directUrl) {
                    slides.push({
                        id: item.id,
                        name: item.name || item.id,
                        url: directUrl,
                        isExternal: true,
                        pageType: '3',
                        durationSec: item.duration > 0 ? item.duration : normalized.intervalSec,
                    });
                }
            }
            return;
        }
        if (record.isEmptyFolder) return;
        const isExternal = record.isExternal;
        const url = isExternal
            ? resolveExternalPageUrl(record.pageTxt)
            : buildPreviewPageUrl(mainBaseUrl, record.pageTxt, { swiper: true });
        if (!url) return;
        slides.push({
            id: record.id,
            name: record.pageName || item.name || record.id,
            url,
            isExternal,
            pageType: record.pageType,
            durationSec: item.duration > 0 ? item.duration : normalized.intervalSec,
        });
    });

    return slides;
};

export const normalizeAlarmLevelNumber = (rawLevel) => {
    const parsed = Number(rawLevel);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    if (parsed >= 5) return 5;
    return Math.round(parsed);
};

export const extractAlarmDisplayName = (alarm) => {
    if (!alarm || typeof alarm !== 'object') return '';
    if (alarm.TextMessage && typeof alarm.TextMessage === 'string') {
        const parts = alarm.TextMessage.split(',');
        if (parts[2] && parts[2].trim()) {
            const devPrefix = parts[1] && parts[1].trim() ? `${parts[1].trim()} · ` : '';
            return `${devPrefix}${parts[2].trim()}`;
        }
    }
    return String(alarm.AlarmName || alarm.TypeName || alarm.DeviceName || '').trim();
};

export const evaluateCarouselAlarms = (alarmRows, alarmPauseConfig) => {
    const cfg = normalizeAlarmPauseConfig(alarmPauseConfig);
    if (!cfg.enabled || !Array.isArray(alarmRows) || alarmRows.length === 0) {
        return { triggered: false, count: 0, highestLevel: 0, topAlarm: null, signature: '' };
    }
    const matched = [];
    alarmRows.forEach((row) => {
        if (!row || typeof row !== 'object') return;
        const rawLevel = row.AlarmLevel !== undefined
            ? row.AlarmLevel
            : (row.alarmLevel !== undefined ? row.alarmLevel : row.level);
        const level = normalizeAlarmLevelNumber(rawLevel);
        if (level >= cfg.minLevel) {
            matched.push({
                id: String(row.id || row.AlarmId || `${row.DevId || ''}-${row.TypeName || ''}-${row.update_time || ''}`),
                level,
                name: extractAlarmDisplayName(row),
                time: String(row.update_time || row.create_time || ''),
                devId: String(row.DevId || row.DevID || ''),
            });
        }
    });
    if (!matched.length) {
        return { triggered: false, count: 0, highestLevel: 0, topAlarm: null, signature: '' };
    }
    matched.sort((a, b) => {
        if (b.level !== a.level) return b.level - a.level;
        return b.time.localeCompare(a.time);
    });
    const topAlarm = matched[0];
    const signature = matched.map((item) => item.id).sort().join('|');
    return {
        triggered: true,
        count: matched.length,
        highestLevel: topAlarm.level,
        topAlarm,
        signature,
    };
};

export const parseDisplayActiveMessage = (messageData) => {
    if (messageData === null || messageData === undefined) return null;
    if (typeof messageData === 'string') {
        const text = messageData.trim();
        if (!text) return null;
        if (text[0] === '{') {
            try {
                return parseDisplayActiveMessage(JSON.parse(text));
            } catch (error) {
                return null;
            }
        }
        const lower = text.toLowerCase();
        if (lower === 'display-page-active' || lower === 'display-active' || lower === 'active') return true;
        if (lower === 'display-page-inactive' || lower === 'display-inactive' || lower === 'inactive') return false;
        return null;
    }
    if (typeof messageData !== 'object') return null;
    const messageType = messageData.type || messageData.action || messageData.event;
    const hasKnownType = Boolean(messageType && KNOWN_DISPLAY_ACTIVE_TYPES.has(messageType));
    const hasActiveProp = Object.prototype.hasOwnProperty.call(messageData, 'displayPageActive')
        || Object.prototype.hasOwnProperty.call(messageData, 'active')
        || Object.prototype.hasOwnProperty.call(messageData, 'visible')
        || Object.prototype.hasOwnProperty.call(messageData, 'hidden');
    if (!hasKnownType && !hasActiveProp) return null;
    if (Object.prototype.hasOwnProperty.call(messageData, 'displayPageActive')) {
        return messageData.displayPageActive !== false;
    }
    if (Object.prototype.hasOwnProperty.call(messageData, 'active')) {
        return messageData.active !== false;
    }
    if (Object.prototype.hasOwnProperty.call(messageData, 'visible')) {
        return messageData.visible !== false;
    }
    if (Object.prototype.hasOwnProperty.call(messageData, 'hidden')) {
        return messageData.hidden !== true;
    }
    return null;
};
