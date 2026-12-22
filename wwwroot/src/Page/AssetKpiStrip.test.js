import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';

jest.mock('./cabinetAssetsApi', () => ({
    cabinetSession: () => 'test-token',
}));
jest.mock('./assetCapacityChartsApi', () => ({
    readAssetChartData: jest.fn().mockResolvedValue({ rows: [] }),
}));

import AssetKpiStrip, { aggregateAssetKpiMetrics, resolveUtilizationColor } from './AssetKpiStrip';

describe('AssetKpiStrip', () => {
    test('aggregates asset counts, U-slot utilization, and warranty alerts', () => {
        const result = aggregateAssetKpiMetrics({
            statusData: {
                rows: [
                    { key: 'installed', name: 'Installed', value: 120 },
                    { key: 'spare', name: 'Spare', value: 30 },
                ],
            },
            warrantyData: {
                rows: [
                    { key: 'expired', value: 4 },
                    { key: 'dueMonth', value: 5 },
                    { key: 'dueQuarter', value: 6 },
                    { key: 'later', value: 135 },
                ],
            },
            cabinetData: {
                rows: [
                    { key: 'c1', valid: true, total: 42, occupied: 20, unavailable: 1 },
                    { key: 'c2', valid: true, total: 42, occupied: 30, unavailable: 0 },
                    { key: 'c3', valid: false, total: null, occupied: null, unavailable: null },
                ],
            },
        });

        expect(result.totalAssets).toBe(150);
        expect(result.installedAssets).toBe(120);
        expect(result.installedRate).toBe(80);
        expect(result.totalU).toBe(84);
        expect(result.usedU).toBe(51);
        expect(result.uRate).toBe(60.7);
        expect(result.warrantyAlert).toBe(15);
        expect(result.expiredCount).toBe(4);
        expect(result.dueSoonCount).toBe(11);
    });

    test('uses VIBuilder v2 4-color capacity thresholds', () => {
        expect(resolveUtilizationColor(18)).toBe('#44d560');
        expect(resolveUtilizationColor(40)).toBe('#17b8f4');
        expect(resolveUtilizationColor(65)).toBe('#f3af2c');
        expect(resolveUtilizationColor(88)).toBe('#f42e2e');
    });

    test('renders 4 sample KPI cards in designMode', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        act(() => {
            ReactDOM.render(<AssetKpiStrip designMode width={968} height={116} />, container);
        });
        expect(container.querySelector('[data-testid="asset-kpi-strip"]')).toBeTruthy();
        expect(container.querySelectorAll('.asset-kpi-card').length).toBe(4);
        ReactDOM.unmountComponentAtNode(container);
        container.remove();
    });
});
