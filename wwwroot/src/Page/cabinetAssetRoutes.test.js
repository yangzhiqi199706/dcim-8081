import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import CabinetAssetRouteDialog from './CabinetAssetRouteDialog';
import {
    buildDualRackCablePath,
    buildSingleRackCablePath,
    computeRackDeviceBlockGeometry,
    detectCurrentAssetRole,
    loadCabinetAssetRoutes,
    loadCabinetRouteVisual,
    resolveRouteCableStyle,
} from './cabinetAssetRoutes';
import { cabinetAssetRequest } from './cabinetAssetsApi';
import { t } from '../i18n';

jest.mock('./cabinetAssetsApi', () => ({
    cabinetAssetRequest: jest.fn(),
}));

jest.mock('antd', () => ({
    Modal: ({ open, title, children, onCancel }) => (open ? (
        <section role="dialog" data-modal-title={title}>
            <h2>{title}</h2>
            <button type="button" onClick={onCancel}>CloseModal</button>
            {children}
        </section>
    ) : null),
}));

describe('cabinetAssetRoutes data helpers', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('resolves preset and custom cable colors and detects A, B, and intermediate patch-panel roles', () => {
        const translate = (k) => ({ fiber: 'Fiber', network: 'Ethernet' }[k] || k);
        const fiber = resolveRouteCableStyle({ CableType: 'fiber', CableLabel: 'OM3-01' }, translate);
        expect(fiber.color).toBe('#FACC15');
        expect(fiber.summaryText).toBe('Fiber \u00b7 OM3-01');

        const custom = resolveRouteCableStyle({ CableType: 'network', CableColor: '#22c55e', CableLabel: '111' }, translate);
        expect(custom.color).toBe('#22C55E');
        expect(custom.summaryText).toBe('Ethernet \u00b7 111');

        expect(detectCurrentAssetRole({ aAssetsId: '36', bAssetsId: '48' }, '36', 'N-36')).toBe('A');
        expect(detectCurrentAssetRole({ aAssetsId: '12', bAssetsId: '36' }, '36', 'N-36')).toBe('B');
        expect(detectCurrentAssetRole({
            RouteType: 'link',
            LinkNodes: [
                { assetId: '10', assetsNumber: 'SW-01' },
                { assetId: '36', assetsNumber: 'ODF-36' },
                { assetId: '99', assetsNumber: 'SRV-99' },
            ],
        }, '36', 'ODF-36')).toBe('mid');
    });

    test('enforces cabinet allowedIds scope and queries GetRouteListKey with filters', async () => {
        await expect(loadCabinetAssetRoutes('99', ['12', '36'])).rejects.toThrow('cabinetAssets.invalidRequest');

        const mockReq = jest.fn(async () => ({
            code: 100,
            data: {
                info: [{
                    id: '501',
                    RouteType: 'p2p',
                    CableType: 'fiber',
                    AreaName: '2F Room',
                    column: 'B',
                    position: '9',
                    ULocation: '17',
                    AssetsTypeName: 'Switch',
                    BrandModel: 'S6720',
                    APort: 'G0/0/1',
                    aAssetsId: '36',
                    AssetsNumber: '15510-36',
                    AssetsDescribe: '24-port patch panel',
                    bAreaName: '2F Room',
                    bcolumn: 'B',
                    bposition: '9',
                    bULocation: '13',
                    bAssetsTypeName: 'Switch',
                    bBrandModel: 'S5720',
                    BPort: '10G/0/0/4',
                    bAssetsId: '40',
                    bAssetsNumber: '15510-15',
                    bAssetsDescribe: '48-port switch',
                }],
                page: { currentPage: 1, totalPages: 1, total: 1 },
            },
        }));

        const res = await loadCabinetAssetRoutes('36', ['12', '36'], {
            page: 1,
            routeType: 'p2p',
            search: 'G0/0/1',
            currentAssetNumber: '15510-36',
            translateCableType: (k) => k,
        }, mockReq);

        expect(mockReq).toHaveBeenCalledWith('GetRouteListKey', expect.objectContaining({
            AssetsId: '36',
            pageNo: 1,
            RouteType: 'p2p',
            search: 'G0/0/1',
        }));
        expect(res.total).toBe(1);
        expect(res.rows[0].currentRole).toBe('A');
        expect(res.rows[0].endpointA.port).toBe('G0/0/1');
        expect(res.rows[0].endpointB.port).toBe('10G/0/0/4');
    });

    test('computes rack elevation geometry and Bezier cable paths', async () => {
        const geo = computeRackDeviceBlockGeometry(42, 17, 18, 12);
        expect(geo.spanU).toBe(2);
        expect(geo.top).toBe((42 - 18) * 12 + 1);
        expect(buildDualRackCablePath({ x: 100, y: 80 }, { x: 320, y: 140 }).d).toContain('C ');
        expect(buildSingleRackCablePath({ x: 200, y: 80 }, { x: 200, y: 180 }, 'right').d).toContain('C ');

        const visualReq = jest.fn(async () => ({
            code: 100,
            data: { route: { id: '501', routeType: 'p2p' }, endpointA: {}, endpointB: {} },
        }));
        const visual = await loadCabinetRouteVisual('501', visualReq);
        expect(visualReq).toHaveBeenCalledWith('GetRouteVisualKey', { id: '501' });
        expect(visual.route.id).toBe('501');
    });
});

describe('CabinetAssetRouteDialog UI', () => {
    let host;
    let root;

    beforeEach(() => {
        global.IS_REACT_ACT_ENVIRONMENT = true;
        jest.clearAllMocks();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    test('directly opens left-rack topology workbench for first route and switches topology via right-side route list', async () => {
        cabinetAssetRequest.mockImplementation(async (route, payload) => {
            if (route === 'GetRouteListKey') {
                return {
                    code: 100,
                    data: {
                        info: [
                            {
                                id: '701',
                                RouteType: 'link',
                                HopCount: 2,
                                RouteName: 'Core Trunk',
                                MiddleSummary: 'ODF-24 (#36)',
                                CableType: 'fiber',
                                CableLabel: 'LC-01',
                                AreaName: '2F Room',
                                column: 'A',
                                position: '1',
                                ULocation: '20',
                                AssetsTypeName: 'Server',
                                BrandModel: '2280H',
                                APort: 'ETH0',
                                aAssetsId: '10',
                                AssetsNumber: 'SRV-01',
                                AssetsDescribe: 'App Server',
                                bAreaName: '2F Room',
                                bcolumn: 'B',
                                bposition: '9',
                                bULocation: '13',
                                bAssetsTypeName: 'Switch',
                                bBrandModel: 'S5720',
                                BPort: 'G0/0/8',
                                bAssetsId: '40',
                                bAssetsNumber: 'SW-09',
                                bAssetsDescribe: 'Access Switch',
                                LinkNodes: [
                                    { assetId: '10', assetsNumber: 'SRV-01' },
                                    { assetId: '36', assetsNumber: '155101990502000064102-36' },
                                    { assetId: '40', assetsNumber: 'SW-09' },
                                ],
                            },
                            {
                                id: '702',
                                RouteType: 'p2p',
                                CableType: 'network',
                                CableLabel: 'CAT6-02',
                                AreaName: '2F Room',
                                column: 'B',
                                position: '9',
                                ULocation: '24',
                                AssetsTypeName: 'Patch Panel',
                                BrandModel: 'ODF-24',
                                APort: 'P02',
                                aAssetsId: '36',
                                AssetsNumber: '155101990502000064102-36',
                                AssetsDescribe: '24-Port Patch Panel',
                                bAreaName: '2F Room',
                                bcolumn: 'B',
                                bposition: '9',
                                bULocation: '17',
                                bAssetsTypeName: 'Switch',
                                bBrandModel: 'S6720',
                                BPort: 'G0/0/2',
                                bAssetsId: '41',
                                bAssetsNumber: 'SW-10',
                                bAssetsDescribe: 'Core Switch',
                            },
                        ],
                        page: { currentPage: 1, totalPages: 1, total: 2 },
                    },
                };
            }
            if (route === 'GetRouteVisualKey') {
                return {
                    code: 100,
                    data: {
                        route: { id: payload.id, routeType: 'p2p', cableType: 'fiber', cableLabel: 'LC-01' },
                        relation: { layout: payload.id === '702' ? 'single' : 'dual', label: 'Cross-Rack', summary: 'A1 -> B9' },
                        endpointA: { assetId: '10', cabinetId: '1', racked: true, areaName: '2F Room', column: 'A', position: '1', uLocationLabel: '20U', port: 'ETH0', assetsNumber: 'SRV-01' },
                        endpointB: { assetId: '40', cabinetId: '9', racked: true, areaName: '2F Room', column: 'B', position: '9', uLocationLabel: '13U', port: 'G0/0/8', assetsNumber: 'SW-09' },
                        cabinets: [
                            { cabinetId: '1', areaName: '2F Room', column: 'A', position: '1', totalU: 24, usedU: 4, devices: [{ assetId: '10', role: 'A', uStart: 20, uEnd: 20, uLocationLabel: '20U', assetsNumber: 'SRV-01' }] },
                            { cabinetId: '9', areaName: '2F Room', column: 'B', position: '9', totalU: 24, usedU: 6, devices: [{ assetId: '40', role: 'B', uStart: 13, uEnd: 13, uLocationLabel: '13U', assetsNumber: 'SW-09' }] },
                        ],
                        relatedRoutes: [],
                        relatedTotal: 0,
                    },
                };
            }
            return { code: 100, data: {} };
        });

        await act(async () => {
            root.render(
                <CabinetAssetRouteDialog
                    asset={{ id: '36', name: '24-Port Patch Panel', number: '155101990502000064102-36', positions: [24] }}
                    allowedIds={['36']}
                    onClose={() => {}}
                />
            );
        });

        // Automatically opened first route #701 in the left cabinet topology workbench without extra click
        expect(cabinetAssetRequest).toHaveBeenCalledWith('GetRouteVisualKey', { id: '701' });
        expect(host.textContent).toContain(`${t('cabinetAssets.route_topologyTitle')} #701`);
        expect(host.querySelector('.ca-rv-left-pane')).not.toBeNull();
        expect(host.querySelector('.ca-rv-right-pane')).not.toBeNull();
        expect(host.querySelectorAll('.ca-rv-rack-col')).toHaveLength(2);
        expect(host.textContent).toContain(t('cabinetAssets.route_selfViaTag'));

        // Click second route #702 in the top-right route switcher -> jumps topology to #702
        await act(async () => {
            Simulate.click(host.querySelector('[data-route-row="702"]'));
        });
        expect(cabinetAssetRequest).toHaveBeenCalledWith('GetRouteVisualKey', { id: '702' });
        expect(host.textContent).toContain(`${t('cabinetAssets.route_topologyTitle')} #702`);

        // Filter by route type in top-right query card
        const typeSelect = host.querySelector(`select[aria-label="${t('cabinetAssets.route_typeFilter')}"]`);
        await act(async () => {
            Simulate.change(typeSelect, { target: { value: 'link' } });
        });
        expect(cabinetAssetRequest).toHaveBeenCalledWith('GetRouteListKey', expect.objectContaining({
            AssetsId: '36',
            RouteType: 'link',
        }));
    });
});
