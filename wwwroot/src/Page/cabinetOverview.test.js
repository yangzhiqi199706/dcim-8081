import httpsend from '../Assets/httpsend';
import { invalidateCabinetSnapshot, readCabinetOverview, readCabinetSnapshot } from './cabinetAssetsApi';
import { readAssetChartData } from './assetCapacityChartsApi';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn() }));

const ok = data => ({ code: 100, data });
const ids = Array.from({ length: 30 }, (_, index) => String(101 + index));
const cabinet = id => ({ id, column: 'A', position: id, ServerCode: '1', AreaId: '2' });
const scopes = { cabinetIds: ids, serverId: '1', areaId: '2' };
const overview = id => ({ cabinet: cabinet(id), ratedU: 3, slots: [[1, '99', '0'], [2, '99', '0'], [3, null, null]] });
const requests = route => httpsend.getData.mock.calls.filter(call => call[0] === route);

beforeEach(() => {
    httpsend.getData.mockReset();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
});

test('30 cards and both U capacity charts share a batch, and the selected cabinet alone loads full detail', async () => {
    localStorage.setItem('token', 'overview-shared');
    httpsend.getData.mockImplementation(async (route, payload) => {
        if (route === 'GetCabinetOverviewKey') return ok(payload.CabinetIds.split(',').map(overview));
        if (route === 'GetCabinetListKey') return ok(ids.map(cabinet));
        if (route === 'GetCabinetDetailKey') return ok(cabinet(payload.id));
        if (route === 'GetCabinetUKey') return ok(overview(payload.id).slots.map(([ULocation, AssetsId, UStatus]) =>
            ({ CabinetId: payload.id, ULocation, AssetsId, UStatus, AssetsDescribe: 'Server with two units' })));
        if (route === 'GetAssetVisualizationKey') return ok({ RatedU: 3 });
        throw new Error(route);
    });
    const [cards, rank, columns] = await Promise.all([
        Promise.all(ids.map(id => readCabinetOverview(id))),
        readAssetChartData('cabinetRank', scopes),
        readAssetChartData('columnCapacity', scopes),
    ]);
    expect(requests('GetCabinetOverviewKey')).toHaveLength(1);
    expect(requests('GetCabinetDetailKey')).toHaveLength(0);
    expect(cards[0].summary).toMatchObject({ valid: true, free: 1, used: 2, assets: [{ id: '99' }] });
    expect(rank).toMatchObject({ verifiedCount: 30, requestedCount: 30 });
    expect(columns.rows[0]).toMatchObject({ free: 30, occupied: 60 });
    const detail = await readCabinetSnapshot(ids[0]);
    expect(detail.summary.assets[0]).toMatchObject({ name: 'Server with two units', positions: [1, 2] });
    expect(requests('GetCabinetDetailKey')).toHaveLength(1);
    expect(requests('GetCabinetUKey')).toHaveLength(1);
});

test('incomplete rows stay unverified and an invalidated pending response cannot populate cache', async () => {
    localStorage.setItem('token', 'overview-incomplete');
    let finish;
    httpsend.getData.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const stale = readCabinetOverview('7');
    const rejected = expect(stale).rejects.toThrow('cabinetAssets.operationChanged');
    while (!finish) await Promise.resolve();
    invalidateCabinetSnapshot('7');
    finish(ok([overview('7')]));
    await rejected;
    httpsend.getData.mockResolvedValueOnce(ok([{ ...overview('7'), slots: [[1, null, null]] }]));
    const current = await readCabinetOverview('7');
    expect(current.summary).toMatchObject({ valid: false, rate: null, free: null });
    expect(requests('GetCabinetOverviewKey')).toHaveLength(2);
});

test('falls back only when the old server does not expose the batch route', async () => {
    localStorage.setItem('token', 'overview-legacy');
    httpsend.getData.mockImplementation(async (route, payload) => {
        if (route === 'GetCabinetOverviewKey') throw { status: 404 };
        if (route === 'GetCabinetDetailKey') return ok(cabinet(payload.id));
        if (route === 'GetCabinetUKey') return ok([{ CabinetId: payload.id, ULocation: 1, UStatus: null }]);
        return ok({ RatedU: 1 });
    });
    expect((await readCabinetOverview('7')).summary.free).toBe(1);
    expect((await readCabinetOverview('8')).summary.free).toBe(1);
    expect(requests('GetCabinetOverviewKey')).toHaveLength(1);
    localStorage.setItem('token', 'overview-denied');
    httpsend.getData.mockResolvedValueOnce({ code: 403 });
    await expect(readCabinetOverview('9')).rejects.toThrow('cabinetAssets.authRequired');
    expect(requests('GetCabinetDetailKey')).toHaveLength(2);
});
