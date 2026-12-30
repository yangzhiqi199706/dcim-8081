import { createAlarmCatalogLoader } from './alarmListCatalog';
jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));

test('keeps site identity only when it is unambiguous across the device catalog', async () => {
    const load = createAlarmCatalogLoader(async (host,route)=>({code:100,data:route === 'GetAreaListKey' ? [] : [
        {id:11,ServerCode:'north',SiteId:2},{id:12,ServerCode:'south'},{id:12,ServerCode:'north'}
    ]}));
    const result = await load('');
    expect(result.devices[0]).toMatchObject({id:'11',serverCode:'north',siteId:'2'});
    expect(result.devices[1].ambiguousSite).toBe(true);
});

test('normalizes flat/nested catalogs, shares concurrent requests and caches by normalized host', async () => {
    let now = 100;
    const request = jest.fn((host, route) => Promise.resolve({ code: 100, data: route === 'GetAreaListKey'
        ? [{ id: 1, AreaParentId: 0, AreaName: 'Building', children: [{ id: 2, AreaName: 'Room' }] }]
        : [{ id: 11, DeviceName: 'UPS', AreaId: 2, password: 'secret', SnmpAuthPassword: 'secret' }] }));
    const load = createAlarmCatalogLoader(request, () => now);
    const [first, second] = await Promise.all([load('192.168.0.22'), load('192.168.0.22:8086')]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(first).toEqual(second);
    expect(first.areas).toEqual([{ id: '1', parentId: '0', name: 'Building' }, { id: '2', parentId: '1', name: 'Room' }]);
    expect(first.devices).toEqual([{ id: '11', name: 'UPS', areaId: '2' }]);
    expect(JSON.stringify(first)).not.toContain('secret');
    await load('192.168.0.22'); expect(request).toHaveBeenCalledTimes(2);
    await load('192.168.0.23'); expect(request).toHaveBeenCalledTimes(4);
    now += 30001; await load('192.168.0.22'); expect(request).toHaveBeenCalledTimes(6);
});

test('rejects unusable catalogs and retries partial failures without caching them', async () => {
    const request = jest.fn((host, route) => route === 'GetAreaListKey'
        ? Promise.reject(new Error('offline')) : Promise.resolve({ code: 100, data: [] }));
    const load = createAlarmCatalogLoader(request);
    expect(await load('')).toMatchObject({ partial: true, devicesLoaded: true, areasLoaded: false });
    await load(''); expect(request).toHaveBeenCalledTimes(4);
    request.mockResolvedValue({ code: 400, data: [] });
    await expect(load('')).rejects.toThrow();
    request.mockResolvedValue({ code: 100, data: [] });
    expect(await load('')).toMatchObject({ partial: false, devices: [], areas: [] });
});
