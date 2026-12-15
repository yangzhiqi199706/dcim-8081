export const PAGE_SWITCH_MODE_REPLACE = 'replace';
export const PAGE_SWITCH_MODE_MODAL = 'modal';
export const PAGE_SWITCH_MODE_NEW_TAB = 'newTab';

export const DEFAULT_MODAL_WIDTH = 1280;
export const DEFAULT_MODAL_HEIGHT = 760;
export const MIN_MODAL_WIDTH = 480;
export const MAX_MODAL_WIDTH = 3840;
export const MIN_MODAL_HEIGHT = 320;
export const MAX_MODAL_HEIGHT = 2160;

export const PAGE_MODAL_CLOSE_MESSAGE = 'vibuilder-close-page-modal';
export const PAGE_MODAL_NAVIGATE_MESSAGE = 'vibuilder-modal-navigate';

const VALID_MODES = new Set([
    PAGE_SWITCH_MODE_REPLACE,
    PAGE_SWITCH_MODE_MODAL,
    PAGE_SWITCH_MODE_NEW_TAB,
]);

export const normalizePageSwitchMode = (mode) => (
    VALID_MODES.has(mode) ? mode : PAGE_SWITCH_MODE_REPLACE
);

export const normalizeModalDimension = (value, fallback, min, max) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return fallback;
    }
    return Math.min(max, Math.max(min, Math.round(parsed)));
};

export const normalizeWeblinkEvent = (entry) => {
    const source = entry && typeof entry === 'object' ? entry : {};
    const openMode = normalizePageSwitchMode(source.openMode);
    return {
        weblink: source.weblink == null ? '' : source.weblink,
        openMode,
        modalWidth: normalizeModalDimension(source.modalWidth, DEFAULT_MODAL_WIDTH, MIN_MODAL_WIDTH, MAX_MODAL_WIDTH),
        modalHeight: normalizeModalDimension(source.modalHeight, DEFAULT_MODAL_HEIGHT, MIN_MODAL_HEIGHT, MAX_MODAL_HEIGHT),
    };
};

export const buildWeblinkEventEntry = ({ weblink, openMode, modalWidth, modalHeight }) => {
    const normalizedMode = normalizePageSwitchMode(openMode);
    const entry = {
        weblink,
        openMode: normalizedMode,
    };
    if (normalizedMode === PAGE_SWITCH_MODE_MODAL) {
        entry.modalWidth = normalizeModalDimension(modalWidth, DEFAULT_MODAL_WIDTH, MIN_MODAL_WIDTH, MAX_MODAL_WIDTH);
        entry.modalHeight = normalizeModalDimension(modalHeight, DEFAULT_MODAL_HEIGHT, MIN_MODAL_HEIGHT, MAX_MODAL_HEIGHT);
    }
    return entry;
};

export const isBackPageEvent = (entry) => Boolean(entry && typeof entry === 'object' && entry.backPage);

export const readPreviewTitleFromSearch = (search) => {
    const params = new URLSearchParams(search || '');
    return params.get('title') || '';
};

export const isEmbeddedModalSearch = (search) => {
    const params = new URLSearchParams(search || '');
    return params.get('embeddedModal') === '1';
};

export const isExternalPageTarget = (pageTxt, pageType) => {
    const raw = String(pageTxt || '').trim();
    if (!raw) return false;
    if (String(pageType || '').trim() === '3') return true;
    return /^(https?:\/\/|\/\/|\/)/i.test(raw);
};

export const resolveExternalPageUrl = (pageTxt) => {
    const raw = String(pageTxt || '').trim();
    if (!raw) return '';
    if (/^(javascript|vbscript|data):/i.test(raw)) return '';
    if (/^(https?:\/\/|\/\/|\/)/i.test(raw)) return raw;
    if (/^[a-zA-Z0-9.-]+(?::\d+)?(\/|$)/.test(raw)) {
        return `http://${raw}`;
    }
    return raw;
};

export const buildPreviewPageUrl = (mainBaseUrl, pageTitle, options = {}) => {
    const base = String(mainBaseUrl || '');
    const separator = base.endsWith('/') || !base ? '' : '/';
    const params = new URLSearchParams();
    params.set('type', 'preview');
    if (options.swiper) {
        params.set('swiper', '1');
    }
    params.set('title', String(pageTitle || ''));
    if (options.embeddedModal) {
        params.set('embeddedModal', '1');
    }
    return `${base}${separator}index.html?${params.toString()}`;
};

export const resolveWeblinkTarget = (mainBaseUrl, pageDetail, options = {}) => {
    const detail = pageDetail && typeof pageDetail === 'object' ? pageDetail : { PageTxt: pageDetail };
    const pageTxt = String(detail.PageTxt || '').trim();
    const pageName = String(detail.PageName || pageTxt);
    const pageType = detail.PageType == null ? '' : String(detail.PageType).trim();
    const isExternal = isExternalPageTarget(pageTxt, pageType);
    const url = isExternal
        ? resolveExternalPageUrl(pageTxt)
        : (pageTxt ? buildPreviewPageUrl(mainBaseUrl, pageTxt, options) : '');
    return {
        isExternal,
        url,
        pageTxt,
        pageName,
        pageType,
    };
};

export const buildPreviewSearchForTitle = (currentSearch, nextTitle) => {
    const params = new URLSearchParams(currentSearch || '');
    if (!params.get('type')) {
        params.set('type', 'preview');
    }
    params.set('title', String(nextTitle || ''));
    return `?${params.toString()}`;
};
