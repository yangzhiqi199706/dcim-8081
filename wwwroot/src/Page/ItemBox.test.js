jest.mock('../Assets/httpsend', () => ({
    getData: jest.fn(),
    postData: jest.fn(),
    getDataLocal: jest.fn()
}));
jest.mock('antd', () => ({
    Button: 'button',
    Cascader: () => null,
    Tree: () => null,
    Upload: ({ children }) => children,
}));
jest.mock('@ant-design/icons', () => new Proxy({}, { get: () => () => null }));

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';

import ItemBox, {
    getImageAssetName,
    isBasicPaletteComponent,
    isChartPaletteComponent,
    isDoorPaletteComponent,
    isIndustrialPaletteComponent,
    isMonitoringPaletteComponent,
} from './ItemBox';
import BasicComponents from './Data/BasicComponents';
import ScreenTemplate from './Data/ScreenTemplate';
import { ASSET_COMPONENTS_NAV_ID, getCategoryPaletteItems } from './paletteCategories';
import { localizeDeep, t } from '../i18n';
import httpsend from '../Assets/httpsend';
import { createPaletteItem, PALETTE_FAVORITES_STORAGE_KEY } from './paletteLibrary';

test('groups asset controls in their own menu and supports existing favorites, search and drag', async () => {
    const localizedBasic = localizeDeep(BasicComponents);
    const localizedTemplates = localizeDeep(ScreenTemplate);
    const assets = getCategoryPaletteItems(ASSET_COMPONENTS_NAV_ID, localizedBasic, localizedTemplates);
    const cabinet = assets.find(item => item.moduleJson.children[0].className === 'cabinetAssets');
    const chart = assets.find(item => item.moduleJson.children[0].className === 'assetCapacityChart');
    const previousFavorites = [createPaletteItem(cabinet, 'basic'), createPaletteItem(chart, 'chart')];
    localStorage.setItem(PALETTE_FAVORITES_STORAGE_KEY, JSON.stringify(previousFavorites));
    let finishPageList;
    httpsend.getData.mockImplementationOnce(() => new Promise(resolve => { finishPageList = resolve; }));
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onChangeDragUrl = jest.fn();
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const selectTab = key => {
        const entry = [...container.querySelectorAll('.left > ul li')].find(li => li.textContent.trim() === t(key));
        expect(entry).toBeDefined();
        act(() => Simulate.click(entry.querySelector('button') || entry));
    };
    const rows = () => [...container.querySelectorAll('.paletteComponentRow')];
    const names = () => rows().map(row => row.title);
    try {
        act(() => root.render(<ItemBox isChanged="0" onChangeDragUrl={onChangeDragUrl} />));
        selectTab('itemBox.assetComponents');
        await act(async () => finishPageList({ data: [{ id: '123', PageType: '1', PageName: 'Page arriving late' }] }));
        expect(names()).toEqual(assets.map(item => item.moduleName));
        expect(rows().filter(row => row.querySelector('[aria-pressed="true"]')).map(row => row.title))
            .toEqual(previousFavorites.map(item => item.moduleName));

        const search = container.querySelector('[data-palette-search]');
        act(() => { search.value = chart.moduleName; Simulate.change(search); });
        expect(names()).toEqual([chart.moduleName]);
        act(() => Simulate.dragStart(rows()[0], { dataTransfer: { setData: jest.fn() } }));
        expect(onChangeDragUrl).toHaveBeenCalledWith(expect.any(String), chart.moduleJson);
        act(() => Simulate.click(rows()[0].querySelector('button')));

        const legacyPlay = localizedBasic.find(item => item.moduleJson.children[0].attrs.name === 'play');
        for (const tab of [
            'itemBox.basicComponents',
            'itemBox.industrialComponents',
            'itemBox.monitoringComponents',
            'itemBox.chartComponents',
            'itemBox.doorComponents',
        ]) {
            selectTab(tab);
            expect(names().length).toBeGreaterThan(0);
            expect(names().filter(name => assets.some(item => item.moduleName === name))).toEqual([]);
            if (legacyPlay) {
                expect(names()).not.toContain(legacyPlay.moduleName);
            }
        }
        selectTab('itemBox.doorComponents');
        expect(names().length).toBe(4);
        selectTab('itemBox.favorites');
        expect(names()).toEqual([cabinet.moduleName]);
    } finally {
        act(() => root.unmount());
        container.remove();
        localStorage.removeItem(PALETTE_FAVORITES_STORAGE_KEY);
        delete global.IS_REACT_ACT_ENVIRONMENT;
    }
});

test('finds components across categories without changing the active tab, favorites or drag payload', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onChangeDragUrl = jest.fn();
    const rows = () => [...container.querySelectorAll('.paletteComponentRow')];
    const selectTab = key => act(() => Simulate.click([...container.querySelectorAll('.left > ul button')]
        .find(button => button.textContent.trim() === t('itemBox.' + key))));
    const search = () => container.querySelector('[data-palette-search]');
    const enter = value => act(() => { search().value = value; Simulate.change(search()); });
    const source = () => [...container.querySelectorAll('.paletteSearchGroup span:first-child')].map(s => s.textContent);
    const signals = localizeDeep(BasicComponents).find(item => item.moduleJson.children[0].className === 'signalGrid');
    const signalFavorite = createPaletteItem(signals, 'basic');
    const oldFavorites = localStorage.getItem(PALETTE_FAVORITES_STORAGE_KEY);
    localStorage.removeItem(PALETTE_FAVORITES_STORAGE_KEY);
    httpsend.getData.mockResolvedValueOnce({ data: [] });
    global.IS_REACT_ACT_ENVIRONMENT = true;
    try {
        await act(async () => { root.render(<ItemBox isChanged="0" onChangeDragUrl={onChangeDragUrl} />); });
        selectTab('industrialComponents');
        const initial = rows().map(row => row.title);
        expect(search().placeholder).toBe(t('paletteSearch.placeholder'));
        enter(' di ');
        expect(source()).toEqual([t('itemBox.industrialComponents'), t('itemBox.basicComponents')]);
        expect(rows().length).toBe(3);
        act(() => Simulate.keyDown(search(), { key: 'Escape' }));
        expect(search().value).toBe('');
        expect(rows().map(row => row.title)).toEqual(initial);
        expect(source()).toEqual([]);

        selectTab('basicComponents');
        enter(t('paletteSearch.digital').split(' ')[0]);
        expect(source()).toEqual([t('itemBox.basicComponents'), t('itemBox.industrialComponents')]);
        enter('DI signal');
        expect(rows().map(row => row.title)).toEqual([signals.moduleName]);
        act(() => Simulate.dragStart(rows()[0], { dataTransfer: { setData: jest.fn() } }));
        expect(onChangeDragUrl).toHaveBeenCalledWith(expect.any(String), signals.moduleJson);
        act(() => Simulate.click(rows()[0].querySelector('button')));
        expect(JSON.parse(localStorage.getItem(PALETTE_FAVORITES_STORAGE_KEY))).toEqual([signalFavorite]);
        enter('AI');
        expect(rows().length).toBe(2);
        enter('base64');
        expect(rows().length).toBe(0);
        expect(container.querySelector('.paletteEmptyState').textContent).toBe(t('itemBox.noSearchResults'));
        act(() => Simulate.click(container.querySelector('.paletteClearSearch')));
        expect(search().value).toBe('');
        expect(document.activeElement).toBe(search());
        expect(rows().map(row => row.title)).not.toContain(signals.moduleName);
        selectTab('favorites');
        expect(rows().map(row => row.title)).toEqual([signals.moduleName]);
        enter('dataMatrix');
        expect(rows().length).toBe(0);
        expect(container.querySelector('.paletteClearSearch')).toBeNull();
    } finally {
        act(() => root.unmount());
        container.remove();
        if (oldFavorites == null) localStorage.removeItem(PALETTE_FAVORITES_STORAGE_KEY);
        else localStorage.setItem(PALETTE_FAVORITES_STORAGE_KEY, oldFavorites);
        delete global.IS_REACT_ACT_ENVIRONMENT;
    }
});

describe('ItemBox palette classification', () => {
    test('places water ball in chart palette alongside other Echart components', () => {
        const waterBall = {
            moduleJson: {
                children: [{
                    className: 'Echart',
                    attrs: { cat: 'waterBall' }
                }]
            }
        };

        expect(isBasicPaletteComponent(waterBall)).toBe(false);
        expect(isChartPaletteComponent(waterBall)).toBe(true);
    });

    test('routes door, industrial, and monitoring widgets into dedicated categories', () => {
        const doorWidget = { moduleJson: { children: [{ className: 'doorAttendance', attrs: {} }] } };
        const industrialWidget = { moduleJson: { children: [{ className: 'kpiCard', attrs: {} }] } };
        const monitoringWidget = { moduleJson: { children: [{ className: 'alarmList', attrs: {} }] } };
        const alarmPie = { moduleJson: { children: [{ className: 'Echart', attrs: { cat: 'alarmpie' } }] } };
        const legacyPlay = { moduleJson: { children: [{ className: 'Image', attrs: { name: 'play' } }] } };

        expect(isDoorPaletteComponent(doorWidget)).toBe(true);
        expect(isIndustrialPaletteComponent(industrialWidget)).toBe(true);
        expect(isMonitoringPaletteComponent(monitoringWidget)).toBe(true);
        expect(isMonitoringPaletteComponent(alarmPie)).toBe(true);
        expect(isChartPaletteComponent(alarmPie)).toBe(false);
        expect(isBasicPaletteComponent(legacyPlay)).toBe(false);
    });

    test('keeps normal Echart components in chart palette', () => {
        const barChart = {
            moduleJson: {
                children: [{
                    className: 'Echart',
                    attrs: { cat: 'bar' }
                }]
            }
        };

        expect(isBasicPaletteComponent(barChart)).toBe(false);
        expect(isChartPaletteComponent(barChart)).toBe(true);
    });

    test('derives an image asset name from a gallery URL', () => {
        expect(getImageAssetName('Images/uploads/room%20overview.png?version=3')).toBe('room overview');
        expect(getImageAssetName('Images/dcim/air-conditioner.svg')).toBe('air-conditioner');
        expect(getImageAssetName('')).toBe('');
    });

    test('renders default and personal galleries as single-column named asset rows', () => {
        const source = fs.readFileSync(path.join(__dirname, 'ItemBox.js'), 'utf8');
        const style = fs.readFileSync(path.join(__dirname, '..', 'Assets', 'style.css'), 'utf8');

        expect(source).toContain('className="paletteComponentList galleryListOnly"');
        expect(source).toContain('className="paletteComponentList defaultGalleryList"');
        expect(source).toContain('onPreview={previewPaletteImage}');
        expect(style).toContain('.left .paletteComponentList{display:flex;flex-direction:column;');
        expect(style).toContain('.left .paletteImageRow .paletteComponentName{');
    });

    test('integrates palette search and favorites into the material library', () => {
        const source = fs.readFileSync(path.join(__dirname, 'ItemBox.js'), 'utf8');
        const navSource = fs.readFileSync(path.join(__dirname, 'ItemNav.js'), 'utf8');

        expect(source).toContain("from './paletteLibrary'");
        expect(source).toContain('createPaletteItem,');
        expect(source).toContain('filterPaletteItems,');
        expect(source).toContain('data-palette-search');
        expect(source).toContain('data-palette-favorite');
        expect(source).toContain('selectedNav === 7');
        expect(navSource).toContain("t('itemBox.favorites')");
    });

    test('keeps my-page tree hover and selected states readable in the graphite theme', () => {
        const source = fs.readFileSync(path.join(__dirname, 'ItemBox.js'), 'utf8');
        const style = fs.readFileSync(path.join(__dirname, '..', 'Assets', 'designer.css'), 'utf8');

        expect(source).toContain('className="pageTree"');
        expect(style).toContain('.designerShell .left .pageTree .ant-tree-node-content-wrapper:hover');
        expect(style).toContain('.designerShell .left .pageTree .ant-tree-treenode-selected .ant-tree-node-content-wrapper');
        expect(style).toContain('.designerShell .left .pageTree .ant-tree-switcher');
    });

    test('integrates server-persisted master controls into the material library', () => {
        const source = fs.readFileSync(path.join(__dirname, 'ItemBox.js'), 'utf8');
        const navSource = fs.readFileSync(path.join(__dirname, 'ItemNav.js'), 'utf8');

        expect(source).toContain("getImgData('master-control')");
        expect(source).toContain("action: 'delmastercontrol'");
        expect(source).toContain('selectedNav === 7');
        expect(source).toContain('selectedNav === 8');
        expect(navSource).toContain("t('itemBox.masterControls')");
    });
});
