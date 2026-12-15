import { arePreviewElementPropsEqual } from './previewElementMemo';
import {
    DEFAULT_MODAL_HEIGHT,
    DEFAULT_MODAL_WIDTH,
    PAGE_SWITCH_MODE_MODAL,
    PAGE_SWITCH_MODE_NEW_TAB,
    PAGE_SWITCH_MODE_REPLACE,
    buildPreviewPageUrl,
    buildPreviewSearchForTitle,
    buildWeblinkEventEntry,
    isBackPageEvent,
    isEmbeddedModalSearch,
    isExternalPageTarget,
    normalizeModalDimension,
    normalizePageSwitchMode,
    normalizeWeblinkEvent,
    readPreviewTitleFromSearch,
    resolveExternalPageUrl,
    resolveWeblinkTarget,
} from './pageNavigation';

test('defaults legacy weblink entries without openMode to replace mode', () => {
    expect(normalizePageSwitchMode(undefined)).toBe(PAGE_SWITCH_MODE_REPLACE);
    expect(normalizePageSwitchMode('invalid')).toBe(PAGE_SWITCH_MODE_REPLACE);
    expect(normalizeWeblinkEvent({ weblink: '42' })).toEqual({
        weblink: '42',
        openMode: PAGE_SWITCH_MODE_REPLACE,
        modalWidth: DEFAULT_MODAL_WIDTH,
        modalHeight: DEFAULT_MODAL_HEIGHT,
    });
});

test('builds serializable weblink entries and clamps modal dimensions', () => {
    expect(buildWeblinkEventEntry({
        weblink: '101',
        openMode: PAGE_SWITCH_MODE_REPLACE,
        modalWidth: 900,
        modalHeight: 600,
    })).toEqual({
        weblink: '101',
        openMode: PAGE_SWITCH_MODE_REPLACE,
    });

    expect(buildWeblinkEventEntry({
        weblink: '102',
        openMode: PAGE_SWITCH_MODE_MODAL,
        modalWidth: 200,
        modalHeight: 9999,
    })).toEqual({
        weblink: '102',
        openMode: PAGE_SWITCH_MODE_MODAL,
        modalWidth: 480,
        modalHeight: 2160,
    });

    expect(buildWeblinkEventEntry({
        weblink: '103',
        openMode: PAGE_SWITCH_MODE_NEW_TAB,
    })).toEqual({
        weblink: '103',
        openMode: PAGE_SWITCH_MODE_NEW_TAB,
    });
});

test('handles modal dimension fallbacks and backPage detection', () => {
    expect(normalizeModalDimension('abc', 1280, 480, 3840)).toBe(1280);
    expect(normalizeModalDimension(0, 760, 320, 2160)).toBe(760);
    expect(isBackPageEvent({ backPage: true })).toBe(true);
    expect(isBackPageEvent({ weblink: '1' })).toBe(false);
    expect(isBackPageEvent(null)).toBe(false);
});

test('builds preview URLs and updates search queries cleanly', () => {
    expect(buildPreviewPageUrl('http://192.168.0.22:8086/VIBuilder/', 'ups_page.txt')).toBe(
        'http://192.168.0.22:8086/VIBuilder/index.html?type=preview&title=ups_page.txt'
    );
    expect(buildPreviewPageUrl('http://192.168.0.22:8086/VIBuilder', 'a b.txt', { embeddedModal: true })).toBe(
        'http://192.168.0.22:8086/VIBuilder/index.html?type=preview&title=a+b.txt&embeddedModal=1'
    );
    expect(buildPreviewSearchForTitle('?type=preview&title=old.txt&embeddedModal=1', 'new.txt')).toBe(
        '?type=preview&title=new.txt&embeddedModal=1'
    );
    expect(readPreviewTitleFromSearch('?type=preview&title=ups_page.txt')).toBe('ups_page.txt');
    expect(isEmbeddedModalSearch('?type=preview&title=ups_page.txt&embeddedModal=1')).toBe(true);
    expect(isEmbeddedModalSearch('?type=preview&title=ups_page.txt')).toBe(false);
});

test('resolves external URL targets for link-type pages without wrapping in preview URL', () => {
    expect(isExternalPageTarget('http://192.168.1.200:5008/?tk=', '3')).toBe(true);
    expect(isExternalPageTarget('http://192.168.1.200:5008/?tk=')).toBe(true);
    expect(isExternalPageTarget('https://example.com/3d')).toBe(true);
    expect(isExternalPageTarget('/custom/view.html')).toBe(true);
    expect(isExternalPageTarget('192.168.1.200:5008/?tk=', '3')).toBe(true);
    expect(isExternalPageTarget('Kehua_MR33125-75_UPS_IndustrialV3', '1')).toBe(false);
    expect(isExternalPageTarget('1795150800000-blue-1100')).toBe(false);

    expect(resolveExternalPageUrl('http://192.168.1.200:5008/?tk=')).toBe('http://192.168.1.200:5008/?tk=');
    expect(resolveExternalPageUrl('192.168.1.200:5008/?tk=')).toBe('http://192.168.1.200:5008/?tk=');
    expect(resolveExternalPageUrl('javascript:alert(1)')).toBe('');

    expect(resolveWeblinkTarget('http://192.168.1.200:8086/VIBuilder/', {
        PageTxt: 'http://192.168.1.200:5008/?tk=',
        PageName: '3D',
        PageType: '3',
    }, { embeddedModal: true })).toEqual({
        isExternal: true,
        url: 'http://192.168.1.200:5008/?tk=',
        pageTxt: 'http://192.168.1.200:5008/?tk=',
        pageName: '3D',
        pageType: '3',
    });

    expect(resolveWeblinkTarget('http://192.168.1.200:8086/VIBuilder/', {
        PageTxt: 'Kehua_MR33125-75_UPS_IndustrialV3',
        PageName: 'UPS-A',
        PageType: '1',
    }, { embeddedModal: true })).toEqual({
        isExternal: false,
        url: 'http://192.168.1.200:8086/VIBuilder/index.html?type=preview&title=Kehua_MR33125-75_UPS_IndustrialV3&embeddedModal=1',
        pageTxt: 'Kehua_MR33125-75_UPS_IndustrialV3',
        pageName: 'UPS-A',
        pageType: '1',
    });
});

test('arePreviewElementPropsEqual tracks navigation callback changes', () => {
    const onSwitchPage = () => {};
    const onOpenPageModal = () => {};
    const onNavigateBack = () => {};
    const shapeProps = { id: 'btn1' };
    const base = {
        shapeProps,
        id: 'btn1',
        wheight: 1080,
        wwidth: 1920,
        wscale: 1,
        isSwiper: false,
        useSlaveId: false,
        onSwitchPage,
        onOpenPageModal,
        onNavigateBack,
    };
    expect(arePreviewElementPropsEqual(base, { ...base })).toBe(true);
    expect(arePreviewElementPropsEqual(base, { ...base, onSwitchPage: () => {} })).toBe(false);
    expect(arePreviewElementPropsEqual(base, { ...base, onOpenPageModal: () => {} })).toBe(false);
    expect(arePreviewElementPropsEqual(base, { ...base, onNavigateBack: () => {} })).toBe(false);
});
