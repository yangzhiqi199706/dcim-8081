import httpsend from '../Assets/httpsend';
import { invalidateCabinetSnapshot, readCabinetSnapshot } from './cabinetAssetsApi';
import { readAssetChartData, readAssetChartDetails } from './assetCapacityChartsApi';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn() }));

const ok = data => ({ code: 100, data });
const asset = (id, type, name = 'Switch', status = 'F') => ({
    id, AssetsTypeId: type, AssetsTypeName: name, AssetStatus: status, AssetsNumber: `N-${id}`,
});
const page = (info, total = info.length, size = 15, number = 1) => ({ info, page: { total, p_n: Math.ceil(total / size), p: number } });
const setSession = token => localStorage.setItem('token', token);

beforeEach(() => {
    localStorage.clear();
    httpsend.getData.mockReset();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
});

test('uses the full type report for all assets and deduplicates by its asset id', async () => {
    setSession('chart-types');
    httpsend.getData.mockResolvedValue(ok([asset('1', '11'), asset(1, '11'), asset('2', '12')]));
    const result = await readAssetChartData('assetType', { assetCategory: 'all' }, true);
    expect(result.rows.map(row => [row.key, row.value])).toEqual([['11', 1], ['12', 1]]);
    expect(httpsend.getData).toHaveBeenCalledWith('GetAssetsSurplusStatisticKey', { token: 'chart-types' }, expect.any(Object));
});

test('retrieves and paginates every constituent type from the selected report', async () => {
    setSession('chart-other');
    const report = Array.from({ length: 16 }, (_, index) => asset(String(index + 1), index < 8 ? '11' : '12'));
    httpsend.getData.mockResolvedValue(ok([...report, report[0], asset('28', '99')]));
    const first = await readAssetChartDetails('assetType', { assetCategory: 'install' }, ['11', '12'], 1);
    const second = await readAssetChartDetails('assetType', { assetCategory: 'install' }, ['11', '12'], 2);
    expect(first).toMatchObject({ page: 1, pages: 2, total: 16 });
    expect(second).toMatchObject({ page: 2, pages: 2, total: 16 });
    const ids = [...first.rows, ...second.rows].map(row => row.id);
    expect(new Set(ids)).toEqual(new Set(report.map(row => row.id)));
    expect(httpsend.getData).toHaveBeenCalledTimes(1);
    expect(httpsend.getData).toHaveBeenCalledWith('GetAssetsSurplusStatisticKey', { token: 'chart-other', type: 'install' }, expect.any(Object));
});

test('keeps unclassified assets in the total and allows them in the combined drilldown', async () => {
    setSession('chart-unclassified');
    httpsend.getData.mockResolvedValue(ok([asset('1', '11'), asset('2', '', '')]));
    const { rows } = await readAssetChartData('assetType', {});
    expect(rows.reduce((sum, row) => sum + row.value, 0)).toBe(2);
    const details = await readAssetChartDetails('assetType', {}, rows.flatMap(row => row.detailKeys));
    expect(details.rows.map(row => row.id)).toEqual(['1', '2']);
});

test('reads global statuses only after the authenticated asset list confirms access', async () => {
    setSession('chart-status');
    httpsend.getData.mockImplementation(async route => route === 'GetAssetsStoreListKey'
        ? ok(page([asset('1', '11')], 2, 1))
        : ok([{ AssetStatus: 'F', TotalNumber: '2' }]));
    expect((await readAssetChartData('assetStatus', { assetCategory: 'it' }, true)).rows).toMatchObject([{ key: 'F', value: 2 }]);
    expect(httpsend.getData.mock.calls.map(([route, payload]) => [route, payload])).toEqual([
        ['GetAssetsStoreListKey', { pageNo: 1, pageSize: 1, token: 'chart-status' }],
        ['GetAssetStatusCountKey', { token: 'chart-status' }],
    ]);
});

test('blocks status data when the authenticated asset list denies access', async () => {
    setSession('chart-status-denied');
    httpsend.getData.mockResolvedValue({ code: 403 });
    await expect(readAssetChartData('assetStatus', {}, true)).rejects.toThrow('cabinetAssets.authRequired');
    expect(httpsend.getData).toHaveBeenCalledTimes(1);
});

test('uses server pagination for status detail and fails on mismatched filters', async () => {
    setSession('chart-status-page');
    httpsend.getData.mockResolvedValueOnce(ok(page([asset('17', '11')], 16, 15, 2)))
        .mockResolvedValueOnce(ok(page([asset('27', '11', 'Switch', 'I')])));
    const result = await readAssetChartDetails('assetStatus', {}, ['F'], 2);
    expect(result).toMatchObject({ page: 2, pages: 2, total: 16, rows: [{ id: '17', status: 'F', number: 'N-17' }] });
    expect(httpsend.getData).toHaveBeenCalledWith('GetAssetsStoreListKey',
        { AssetStatus: 'F', pageNo: 2, pageSize: 15, token: 'chart-status-page' }, expect.any(Object));
    await expect(readAssetChartDetails('assetStatus', {}, ['F'], 1)).rejects.toThrow('cabinetAssets.loadFailed');
});

test('deduplicates simultaneous type reads and isolates sessions', async () => {
    setSession('chart-cache-first');
    httpsend.getData.mockResolvedValue(ok([asset('1', '11')]));
    await Promise.all([readAssetChartData('assetType', {}), readAssetChartData('assetType', {}, true)]);
    expect(httpsend.getData).toHaveBeenCalledTimes(1);
    setSession('chart-cache-second');
    httpsend.getData.mockResolvedValue(ok([asset('2', '12')]));
    expect((await readAssetChartData('assetType', {})).rows).toMatchObject([{ key: '12', value: 1 }]);
    expect(httpsend.getData).toHaveBeenCalledTimes(2);
});

const cabinetFixture = route => {
    switch (route) {
        case 'GetCabinetOverviewKey': throw { status: 404 };
        case 'GetCabinetListKey': return ok([{ id: '91', column: 'A', ServerCode: '1', AreaId: '4' }, { id: '92', column: 'A', ServerCode: '1', AreaId: '4' }]);
        case 'GetCabinetDetailKey': return ok({ id: '91' });
        case 'GetCabinetUKey': return ok([{ CabinetId: '91', ULocation: 1, UStatus: null }]);
        case 'GetAssetVisualizationKey': return ok({ RatedU: 1 });
        default: throw new Error(route);
    }
};

test('shares cabinet reads between rankings, columns and individual controls, then refreshes on changes', async () => {
    setSession('chart-capacity');
    httpsend.getData.mockImplementation(async (route, payload) => {
        if (payload.id === '92') throw new Error('offline');
        return cabinetFixture(route);
    });
    const config = { serverId: '1', areaId: '4', column: 'A' };
    const [rank, column] = await Promise.all([
        readAssetChartData('cabinetRank', config), readAssetChartData('columnCapacity', config), readCabinetSnapshot('91'),
    ]);
    expect(rank).toMatchObject({ verifiedCount: 1, requestedCount: 2 });
    expect(rank.rows).toMatchObject([{ key: '91', free: 1 }, { key: '92', free: null }]);
    expect(column.rows).toMatchObject([{ verifiedCount: 1, requestedCount: 2 }]);
    expect(httpsend.getData.mock.calls.filter(([route]) => route === 'GetCabinetListKey')).toHaveLength(1);
    expect(httpsend.getData.mock.calls.filter(([route, payload]) => route === 'GetCabinetDetailKey' && payload.id === '91')).toHaveLength(1);
    invalidateCabinetSnapshot('91');
    await readAssetChartData('cabinetRank', config);
    expect(httpsend.getData.mock.calls.filter(([route, payload]) => route === 'GetCabinetDetailKey' && payload.id === '91')).toHaveLength(2);
});

test('distinguishes a denied cabinet snapshot from transport failures', async () => {
    setSession('chart-capacity-denied');
    httpsend.getData.mockImplementation(async route => route === 'GetCabinetListKey' ? cabinetFixture(route) : { code: 403 });
    await expect(readAssetChartData('cabinetRank', { cabinetIds: ['91'] })).rejects.toThrow('cabinetAssets.authRequired');
});

test('reports capped and absent cabinet reads as unverified while retaining full scope coverage', async () => {
    setSession('chart-capacity-cap');
    const ids = Array.from({ length: 51 }, (_, index) => String(index + 1));
    httpsend.getData.mockImplementation(async (route, payload) => {
        if (route === 'GetCabinetOverviewKey') throw { status: 404 };
        if (route === 'GetCabinetListKey') return ok(ids.map(id => ({ id, column: 'A' })));
        if (route === 'GetCabinetDetailKey') return ok({ id: payload.id });
        if (route === 'GetCabinetUKey') return ok([{ CabinetId: payload.id, ULocation: 1, UStatus: null }]);
        return ok({ RatedU: 1 });
    });
    const result = await readAssetChartData('cabinetRank', { cabinetIds: [...ids, '999'] });
    expect(result).toMatchObject({ verifiedCount: 50, requestedCount: 52 });
    expect(result.rows).toHaveLength(52);
    expect(result.unverifiedCabinets).toMatchObject([{ key: '51', valid: false }, { key: '999', valid: false }]);
});
