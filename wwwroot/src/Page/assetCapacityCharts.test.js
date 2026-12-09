import { summarizeCabinetSlots } from './cabinetAssets';
import { makeAssetCapacityOption } from './assetCapacityChartOptions';
import { ASSET_CAPACITY_CHART_KINDS, normalizeAssetChartConfig, selectChartCabinets,
    buildAssetTypeRows, buildAssetStatusRows, limitAssetRows, buildCabinetChartRows, buildColumnChartRows } from './assetCapacityCharts';

const cabinet = (id, serverId = 'server-1', areaId = 'area-1', column = 'A') => ({
    id, name: `${column}-${id}`, column, serverId, areaId, serverName: serverId, areaName: areaId,
});

test('normalizes the four chart variants and keeps saved settings stable', () => {
    expect(ASSET_CAPACITY_CHART_KINDS).toEqual(['assetType', 'assetStatus', 'columnCapacity', 'cabinetRank']);
    expect(normalizeAssetChartConfig('assetType')).toMatchObject({ variant: 'horizontal', topN: 10, assetCategory: 'all' });
    expect(normalizeAssetChartConfig('assetStatus')).toMatchObject({ variant: 'ring', showLegend: true });
    expect(normalizeAssetChartConfig('columnCapacity')).toMatchObject({ variant: 'vertical' });
    const config = normalizeAssetChartConfig('cabinetRank', {
        title: '  Capacity  ', topN: '5', metric: 'longestFree', cabinetIds: [2, '../4', '2', '4'], refreshSeconds: 0,
        thresholds: [10, 50, 95], capacityColors: ['#112233', 'url(example)'], showLabels: false,
    });
    expect(config).toMatchObject({ title: 'Capacity', variant: 'horizontal', topN: 5, metric: 'longestFree',
        cabinetIds: ['2', '4'], refreshSeconds: 0, thresholds: [10, 50, 95], showLabels: false });
    expect(config.capacityColors.slice(0, 2)).toEqual(['#112233', '#17b8f4']);
    expect(normalizeAssetChartConfig('cabinetRank', JSON.parse(JSON.stringify(config)))).toEqual(config);
});

test('cabinet rank colors and tooltips follow the same occupancy bands as the cards', () => {
    const rates = [25, 50, 75, 100, 75.01];
    const config = normalizeAssetChartConfig('cabinetRank', {
        thresholds: [50, 70, 90], capacityColors: ['#22c55e', '#facc15', '#f59e0b', '#ef4444'],
    });
    const option = makeAssetCapacityOption('cabinetRank', config, rates.map((rate, index) => ({ key: String(index), rate })), true);
    expect(option.series[0].data.map(item => item.itemStyle.color)).toEqual(['#44d560', '#17b8f4', '#f3af2c', '#f42e2e', '#f42e2e']);
    expect(option.tooltip.formatter([{ dataIndex: 2 }])).toContain('50%–75%');
    expect(option.tooltip.formatter([{ dataIndex: 4 }])).toContain('75%–100%');
});

test('requires an explicit cabinet list or a server and area before selecting cabinets', () => {
    const catalog = [cabinet('1'), cabinet('2', 'server-1', 'area-1', 'B'), cabinet('3', 'server-2'), cabinet('4', 'server-1', 'area-2')];
    expect(selectChartCabinets(catalog, { serverId: 'server-1' })).toEqual([]);
    expect(selectChartCabinets(catalog, { column: 'A' })).toEqual([]);
    expect(selectChartCabinets(catalog, { serverId: 'server-1', areaId: 'area-1', column: 'A' })).toEqual([catalog[0]]);
    expect(selectChartCabinets(catalog, { cabinetIds: [2, '3'], serverId: 'server-1' })).toEqual([catalog[1]]);
    expect(selectChartCabinets(catalog, { cabinetIds: ['4'] })).toEqual([catalog[3]]);
});

const asset = (id, type, name) => ({ AssetsId: id, AssetsTypeId: type, AssetsTypeName: name });

test('counts asset records once by identity while retaining distinct types with the same name', () => {
    const rows = buildAssetTypeRows([asset('1', '11', 'Server'), asset(1, '11', 'Server'),
        { id: '2', AssetsTypeId: '12', AssetsTypeName: 'Server' }, asset('3', '13', 'Switch'),
        asset(null, '11', 'Server'), asset(null, '11', 'Server')]);
    expect(rows).toEqual([
        { key: '11', name: 'Server', value: 3, detailKeys: ['11'] },
        { key: '12', name: 'Server', value: 1, detailKeys: ['12'] },
        { key: '13', name: 'Switch', value: 1, detailKeys: ['13'] },
    ]);
    expect(limitAssetRows(rows, 1)).toEqual([rows[0], { key: 'other', name: 'other', value: 2, detailKeys: ['12', '13'] }]);
});

test('sums status totals for each business status and rejects malformed counts', () => {
    expect(buildAssetStatusRows([
        { AssetStatus: ' F ', TotalNumber: '12' }, { AssetStatus: 'FR', TotalNumber: 2 },
        { AssetStatus: 'F', TotalNumber: 4 }, { AssetStatus: 'Z', TotalNumber: 3 },
        { AssetStatus: 'I', TotalNumber: '' }, { AssetStatus: 'B', TotalNumber: -2 }, { AssetStatus: 'U', TotalNumber: 1.5 },
    ])).toEqual([
        { key: 'F', name: 'F', value: 16, detailKeys: ['F'] },
        { key: 'Z', name: 'Z', value: 3, detailKeys: ['Z'] },
        { key: 'FR', name: 'FR', value: 2, detailKeys: ['FR'] },
    ]);
});

const snapshot = (id, total, slotAt) => ({ checkedAt: 1000, summary: summarizeCabinetSlots(
    Array.from({ length: total }, (_, i) => ({ CabinetId: id, ULocation: i + 1, UStatus: null, ...slotAt(i + 1) })), total, id),
});

test('counts maintenance positions as occupied and other space as unavailable', () => {
    const installed = snapshot('1', 9, position => {
        if (position <= 3) return { AssetsId: '17', UStatus: '2' };
        if (position === 4) return { UStatus: '1' };
        if (position === 5) return { UStatus: '3' };
        if (position === 8) return { UStatus: '4' };
        return {};
    });
    expect(installed.summary.assets).toHaveLength(1);
    expect(buildCabinetChartRows([cabinet('1')], [installed])).toEqual([expect.objectContaining({
        key: '1', checkedAt: 1000, total: 9, occupied: 3, unavailable: 3, free: 3,
        longestFree: 2, reserved: 1, disabled: 1, rented: 1, valid: true,
    })]);
});

test('keeps failed and conflicting cabinet capacity unknown', () => {
    const conflicting = snapshot('1', 1, () => ({ AssetsId: '17', UStatus: '3' }));
    const duplicated = { summary: summarizeCabinetSlots([{ ULocation: 1, UStatus: null }, { ULocation: 1, UStatus: null }], 2, '2') };
    const rows = buildCabinetChartRows([cabinet('1'), cabinet('2'), cabinet('3')], [conflicting, duplicated, null]);
    expect(rows).toHaveLength(3);
    rows.forEach(row => expect(row).toMatchObject({ valid: false, total: null, free: null, occupied: null, unavailable: null,
        rate: null, longestFree: null, reserved: null, disabled: null, rented: null }));
});

test('weights column occupancy by verified U and separates identical column names across scope', () => {
    const cabinets = [cabinet('1'), cabinet('2'), cabinet('3'), cabinet('4', 'server-2')];
    const occupied = limit => position => position <= limit ? { AssetsId: '17', UStatus: '0' } : {};
    const rows = buildColumnChartRows(buildCabinetChartRows(cabinets, [
        snapshot('1', 42, occupied(21)), snapshot('2', 24, occupied(18)), null, { summary: null },
    ]));
    expect(rows).toHaveLength(2);
    expect(rows[0].key).not.toBe(rows[1].key);
    expect(rows[0].name).not.toBe(rows[1].name);
    expect(rows[0]).toMatchObject({ total: 66, occupied: 39, unavailable: 0, free: 27,
        valid: true, verifiedCount: 2, requestedCount: 3 });
    expect(rows[0].rate).toBeCloseTo(59.0909);
    expect(rows[0].cabinets.map(row => row.key)).toEqual(['1', '2', '3']);
    expect(rows[1]).toMatchObject({ total: null, free: null, occupied: null, unavailable: null, rate: null,
        reserved: null, disabled: null, rented: null, valid: false, verifiedCount: 0, requestedCount: 1 });
});

test('uses the scope identifiers when server and area names are also identical', () => {
    const cabinets = [cabinet('1'), cabinet('2', 'server-2')]
        .map(item => ({ ...item, serverName: 'Server', areaName: 'Room' }));
    const rows = buildColumnChartRows(buildCabinetChartRows(cabinets, []));
    expect(rows.map(row => row.name)).toEqual(['A / Server / Room (server-1 / area-1)', 'A / Server / Room (server-2 / area-1)']);
});
