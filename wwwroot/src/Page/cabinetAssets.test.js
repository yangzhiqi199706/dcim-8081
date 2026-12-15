import { normalizeCabinetConfig, normalizeCabinetCatalog, summarizeCabinetSlots, capacityColor, resizeCabinetAssetsShape, buildCabinetUBlocks } from './cabinetAssets';

test('rack view merges only contiguous positions of the same asset while retaining every U label', () => {
    const slots = [slot(1, '12', '0'), slot(2, '12', '0'), slot(3), slot(4, '12', '0'), slot(5, '13', '0')];
    const blocks = buildCabinetUBlocks(summarizeCabinetSlots(slots, 5, '7').slots);
    expect(blocks.map(block => [block.assetId, block.positions])).toEqual([['13',[5]],['12',[4]],['',[3]],['12',[2,1]]]);
    expect(blocks[3]).toMatchObject({ name:'Server', number:'N-12', span:2, status:'installed' });
    expect(blocks.flatMap(block => block.positions)).toEqual([5,4,3,2,1]);
    expect(buildCabinetUBlocks([slot(4,'12','0'),slot(2,'12','0')].map(row=>({position:Number(row.ULocation),assetId:'12',status:'installed'})))).toHaveLength(2);
});

const slot = (u, asset = null, status = null) => ({ CabinetId: '7', ULocation: String(u), AssetsId: asset, UStatus: status,
    AssetsDescribe: 'Server', AssetsNumber: 'N-' + asset, BrandModel: 'Model' });

test('capacity uses unique U slots and groups multi-U assets once, including unavailable reservations', () => {
    const value = summarizeCabinetSlots([slot(1, '12', '0'), slot(2, '12', '0'), slot(3, null, '1'), slot(4)], 4, '7');
    expect(value).toMatchObject({ valid: true, total: 4, free: 1, used: 3, reserved: 1, longestFree: 1, rate: 75 });
    expect(value.assets).toHaveLength(1);
    expect(value.assets[0]).toMatchObject({ id: '12', positions: [1, 2] });
});

test('uses raw occupancy and includes each threshold in the preceding band', () => {
    const colors = ['#44d560', '#17b8f4', '#f3af2c', '#f42e2e', '#64748b'];
    const cases = [[0, 0], [24.99, 0], [25, 0], [25.01, 1], [49.99, 1], [50, 1], [50.01, 2],
        [74.99, 2], [75, 2], [75.01, 3], [100, 3], [null, 4], [NaN, 4], [-1, 4], [101, 4]];
    expect(cases.map(([rate]) => capacityColor(rate))).toEqual(cases.map(([, level]) => colors[level]));
});

test('upgrades the saved legacy default scale and preserves explicit custom settings', () => {
    const legacy = { thresholds: [50, 70, 90], colors: ['#22c55e', '#facc15', '#f59e0b', '#ef4444'] };
    const settings = normalizeCabinetConfig(legacy);
    expect(settings).toEqual(normalizeCabinetConfig());
    const customColors = ['#22c55e', '#34abfe', '#f59e0b', '#ef4444'];
    expect(normalizeCabinetConfig({ ...legacy, colors: customColors })).toMatchObject({ thresholds: legacy.thresholds, colors: customColors });
    expect(normalizeCabinetConfig({ ...legacy, thresholds: [10, 20, 30] })).toMatchObject({ thresholds: [10, 20, 30], colors: legacy.colors });
    expect(normalizeCabinetConfig({ ...settings, ...legacy })).toMatchObject(legacy);
});

test('does not fabricate green capacity for missing, duplicate, conflicting or foreign U records', () => {
    const inputs = [[slot(1), slot(1)], [slot(1)], [slot(1), slot(2, '12', null)],
        [slot(1), { ...slot(2), CabinetId: '8' }], [slot(1), { ...slot(2), ULocation: '2,3' }]];
    inputs.forEach(rows => {
        const value = summarizeCabinetSlots(rows, 2, '7');
        expect(value.valid).toBe(false); expect(value.rate).toBeNull(); expect(value.free).toBeNull();
    });
    expect(summarizeCabinetSlots([], 0, '7')).toMatchObject({ valid: false, rate: null, total: null });
    expect(summarizeCabinetSlots([], 100000, '7').slots).toHaveLength(0);
});

test('configuration is independent, validates thresholds/colors and survives JSON saves', () => {
    const first = normalizeCabinetConfig({ cabinetId: 7, thresholds: [90, 70, 50], colors: ['url(x)'], refreshSeconds: 1 });
    expect(first).toMatchObject({ cabinetId: '7', thresholds: [25, 50, 75], refreshSeconds: 60 });
    expect(first.colors).toHaveLength(4);
    expect(normalizeCabinetConfig({ appearance: 'dark', compact: true })).toMatchObject({ appearance: 'dark', compact: true });
    expect(normalizeCabinetConfig({ appearance: 'invalid' }).appearance).toBe('fill');
    first.colors[0] = '#000000'; expect(normalizeCabinetConfig().colors[0]).toBe('#44d560');
    expect(normalizeCabinetConfig(JSON.parse(JSON.stringify(first)))).toEqual(first);
    expect(normalizeCabinetConfig({ cabinetId: '../7' }).cabinetId).toBe('');
});

test('catalog accepts the real data.info envelope and retains row/area/server identity', () => {
    const value = normalizeCabinetCatalog({ info: [{ id: '7', column: 'A', position: '1', AreaId: '2', ServerCode: '3' }] });
    expect(value).toEqual([expect.objectContaining({ id: '7', name: 'A-1', column: 'A', areaId: '2', serverId: '3' })]);
    expect(normalizeCabinetCatalog(false)).toEqual([]);
});

test('normalizes cabinet resize into real dimensions so 25-column labels are not scaled to unreadable sizes', () => {
    const shape={id:'x',scaleX:70/220,scaleY:96/132,moduleJson:{width:220,height:132,attrs:{cabinetAssets:{cabinetId:'7'}},
        children:[{className:'cabinetAssets',attrs:{width:220,height:132}}]}};
    const result=resizeCabinetAssetsShape(shape);
    expect(result).toMatchObject({scaleX:1,scaleY:1,moduleJson:{width:70,height:96}});
    expect(result.moduleJson.children[0].attrs).toMatchObject({width:70,height:96});
    expect(result.moduleJson.attrs.cabinetAssets.cabinetId).toBe('7');expect(shape.scaleX).toBe(70/220);
});
