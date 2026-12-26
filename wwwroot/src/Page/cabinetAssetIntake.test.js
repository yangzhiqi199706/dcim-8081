import {
    generateIntakeAssetNumber, loadIntakeCatalog, loadIntakeModel, loadIntakeModels, loadIntakeStock,
    parseModelUHeight, prepareIntakeInbound, prepareIntakeOutbound, submitIntakeInbound, submitIntakeOutbound,
    todayIsoDate, validateIntakeInbound, verifyIntakeInbound, verifyIntakeOutbound,
} from './cabinetAssetIntake';
import { cabinetSession } from './cabinetAssetsApi';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn() }));
jest.mock('./cabinetAssetsApi', () => ({ cabinetSession: jest.fn(), cabinetAssetRequest: jest.fn() }));

const fields = {
    AssetsTypeId: '7', ModelId: '9', StoreLocationId: '11', SupplierId: '12', DeptId: '13', EmpId: '14',
    AssetsNumber: 'AS-007', AssetsDescribe: 'Server one', SerialNumber: 'SN-007', BuyTime: '2024-02-29', AssetsQa: '0',
};
const cabinet = { id: 35, ServerCode: 3, AreaId: 4, CabinetName: 'Cabinet 35' };
const asset = { ...fields, id: 16, AssetStatus: 'I', BrandModel: 'Model 9', status: 1 };
const pending = { id: 26, AssetsId: 16, PutoutWay: 'W', PutoutStatus: 'false', ServerCode: 3, AreaId: 4 };
const ok = data => ({ code: 100, data });
const rows = (info, pages = 1) => ({ info, page: { p_n: pages } });
const model = { id: 9, AssetsTypeId: 7, CompanyName: 'Vendor', BrandName: 'Brand', BrandModel: 'Model 9', status: 1 };
let sequence = 0;

const createReads = overrides => {
    const defaults = {
        GetAssetsTypeListKey: [{ id: 7, AssetsTypeName: 'Server' }],
        GetBrandModelListKey: [model, { ...model, id: 10, AssetsTypeId: 8 }, { ...model, id: 11, status: 0 }],
        GetBrandModelDetailKey: model,
        GetBrandModelAttrKey: rows([{ AttrName: 'U\u9ad8', AttributeVal: '2' }]),
        GetAssetsTypeAttrKey: rows([]),
        GetStoreLocationListKey: [{ id: 11, StoreLocationName: 'Storage' }],
        GetSupplierListKey: [{ id: 12, SupplierName: 'Supplier' }],
        GetDeptListKey: [{ id: 13 }],
        GetEmpListKey: [{ id: 14 }],
        GetAssetsStoreListKey: rows([]),
        GetAssetsStoreDetailKey: asset,
        GetCabinetDetailKey: cabinet,
        GetGroundingAssetsListKey: rows([]),
        GetAssetsPutoutListKey: rows([pending]),
    };
    const replies = { ...defaults, ...overrides };
    return jest.fn(async (route, body) => {
        if (!(route in replies)) throw new Error('Unexpected route ' + route);
        return ok(typeof replies[route] === 'function' ? replies[route](body) : replies[route]);
    });
};

beforeEach(() => cabinetSession.mockReturnValue('session-' + (++sequence)));

test('maps model and catalog labels and keeps only the selected active asset type', async () => {
    const read = createReads();
    expect(await loadIntakeCatalog(read)).toEqual({
        types: [{ id: '7', name: 'Server' }],
        suppliers: [{ id: '12', name: 'Supplier' }],
        stores: [{ id: '11', name: 'Storage' }],
    });
    expect(await loadIntakeModels('7', read)).toEqual([expect.objectContaining({ id: '9', name: 'Vendor / Brand / Model 9' })]);
    expect(read).toHaveBeenCalledWith('GetBrandModelListKey', { ComboBox: 'all', AssetsTypeId: '7' });
});

test('resolves an authoritative model height with asset type fallback only when there are no model attributes', async () => {
    const read = createReads({
        GetBrandModelAttrKey: rows([]), GetAssetsTypeAttrKey: rows([{ AttrName: 'U\u9ad8', AttributeVal: '02' }]),
    });
    await expect(loadIntakeModel('9', '7', read)).resolves.toMatchObject({ height: 2 });
    await expect(loadIntakeModel('9', '8', read)).rejects.toThrow('cabinetAssets.operationChanged');
    await expect(loadIntakeModel('9', '7', createReads({
        GetBrandModelAttrKey: rows([{ AttrName: 'U\u9ad8', AttributeVal: '1' }, { AttrName: 'U\u9ad8', AttributeVal: '2' }]),
    }))).resolves.toMatchObject({ height: null });
});

test('strictly validates inbound input and sends one allowlisted asset with an authoritative inventory readback', async () => {
    expect(() => validateIntakeInbound({ ...fields, BuyTime: '2023-02-29' })).toThrow('cabinetAssets.operationRequired');
    expect(() => validateIntakeInbound({ ...fields, AssetsNumber: 'a'.repeat(51) })).toThrow('cabinetAssets.operationRequired');
    const read = createReads();
    const write = jest.fn().mockResolvedValue(ok({ id: 16 }));
    const context = await prepareIntakeInbound({ ...fields, number: 10, AssetStatus: 'F' }, read);
    expect(write).not.toHaveBeenCalled();
    const result = await submitIntakeInbound(context, { read, write });
    expect(result).toMatchObject({ id: '16', number: 'AS-007', AssetStatus: 'I' });
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('CreateAssetsStoreKey', { ...fields, number: 1 });
    expect(read).toHaveBeenCalledWith('GetAssetsStoreDetailKey', { id: '16' });
});

test('recognizes duplicates on later pages across stock and racked statuses before any write', async () => {
    const read = createReads({ GetAssetsStoreListKey: ({ pageNo }) =>
        rows(pageNo === 2 ? [{ ...asset, AssetStatus: 'F', AssetsNumber: 'as-007' }] : [], 2) });
    const write = jest.fn();
    const context = await prepareIntakeInbound(fields, createReads());
    await expect(submitIntakeInbound(context, { read, write })).rejects.toThrow('cabinetAssets.intakeDuplicate');
    expect(write).not.toHaveBeenCalled();
});

test('uncertain inbound cannot be submitted again and can be checked against exact inventory identity', async () => {
    const read = createReads();
    const write = jest.fn().mockRejectedValue(new Error('timeout'));
    const context = await prepareIntakeInbound(fields, read);
    await expect(submitIntakeInbound(context, { read, write })).rejects.toThrow('cabinetAssets.operationUncertain');
    await expect(submitIntakeInbound(context, { read, write })).rejects.toThrow('cabinetAssets.operationUncertain');
    expect(write).toHaveBeenCalledTimes(1);
    const recovered = createReads({ GetAssetsStoreListKey: rows([asset]) });
    await expect(verifyIntakeInbound(context, recovered)).resolves.toMatchObject({ id: '16', AssetStatus: 'I' });
    await expect(verifyIntakeInbound({ ...context, body: { ...fields, SerialNumber: 'different' } }, recovered)).resolves.toBeNull();
});

test('stock ignores non-inventory or disabled records and outbound returns the verified pending row on its exact page', async () => {
    let assetStatus = 'I';
    const read = createReads({
        GetAssetsStoreListKey: rows([asset, { ...asset, id: 17, AssetStatus: 'F' }, { ...asset, id: 18, status: 0 }]),
        GetAssetsStoreDetailKey: () => ({ ...asset, AssetStatus: assetStatus }),
        GetAssetsPutoutListKey: ({ pageNo }) => rows(pageNo === 1 ? [{ ...pending, AreaId: 5 }] : [pending], 2),
    });
    const write = jest.fn(async () => { assetStatus = 'W'; return ok(true); });
    await expect(loadIntakeStock('AS-007', 1, read)).resolves.toMatchObject({ rows: [expect.objectContaining({ id: '16' })] });
    const context = await prepareIntakeOutbound('35', '16', fields, read);
    expect(write).not.toHaveBeenCalled();
    await expect(submitIntakeOutbound(context, { read, write })).resolves.toMatchObject({
        preferredAssetId: '16', preferredPutoutId: '26', preferredSearch: 'AS-007', preferredPage: 2,
    });
    expect(write).toHaveBeenCalledWith('AssetsStorePutoutKey', {
        id: '16', PutoutWay: 'W', PutoutStatus: 'false', ServerCode: '3', AreaId: '4', DeptId: '13', EmpId: '14',
    });
    expect(read).toHaveBeenCalledWith('GetAssetsPutoutListKey', {
        PutoutWay: 'W', PutoutStatus: 'false', ServerCode: '3', AreaId: '4', search: 'AS-007', pageNo: 2, pageSize: 20,
    });
});

test('outbound blocks changes in reviewed scope and inventory state before submission', async () => {
    const read = createReads();
    const context = await prepareIntakeOutbound('35', '16', fields, read);
    const write = jest.fn();
    const movedCabinet = createReads({ GetCabinetDetailKey: { ...cabinet, AreaId: 5 } });
    const movedAsset = createReads({ GetAssetsStoreDetailKey: { ...asset, AssetStatus: 'W' } });
    await expect(submitIntakeOutbound(context, { read: movedCabinet, write }))
        .rejects.toThrow('cabinetAssets.operationChanged');
    await expect(submitIntakeOutbound(context, { read: movedAsset, write }))
        .rejects.toThrow('cabinetAssets.operationChanged');
    expect(write).not.toHaveBeenCalled();
});

test('outbound without an exact unique pending record remains uncertain after submission', async () => {
    let assetStatus = 'I';
    const read = createReads({
        GetAssetsStoreDetailKey: () => ({ ...asset, AssetStatus: assetStatus }),
        GetAssetsPutoutListKey: rows([pending, { ...pending, id: 27 }]),
    });
    const context = await prepareIntakeOutbound('35', '16', fields, read);
    const write = jest.fn(async () => { assetStatus = 'W'; return ok(true); });
    await expect(submitIntakeOutbound(context, { read, write }))
        .rejects.toThrow('cabinetAssets.operationUncertain');
    await expect(verifyIntakeOutbound('35', '16', read)).resolves.toBeNull();
});

test('binds both reviews to the reviewing session and rejects stale confirmations before reading or writing', async () => {
    const reviewedSession = cabinetSession();
    const inbound = await prepareIntakeInbound(fields, createReads());
    const outbound = await prepareIntakeOutbound('35', '16', fields, createReads());
    expect(JSON.stringify({ inbound, outbound })).not.toContain(reviewedSession);
    cabinetSession.mockReturnValue('another-account');
    const read = jest.fn();
    const write = jest.fn();
    await expect(submitIntakeInbound(inbound, { read, write })).rejects.toThrow('cabinetAssets.authRequired');
    await expect(submitIntakeOutbound(outbound, { read, write })).rejects.toThrow('cabinetAssets.authRequired');
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
});

test('rejects a review if the session changes while its read checks are running', async () => {
    const read = createReads({
        GetDeptListKey: () => {
            cabinetSession.mockReturnValue('changed-during-review');
            return [{ id: 13 }];
        },
    });
    await expect(prepareIntakeInbound(fields, read)).rejects.toThrow('cabinetAssets.authRequired');
});

test('parses model U height flexibly with unit suffixes while rejecting conflicting values', () => {
    expect(parseModelUHeight([{ AttrName: 'U\u9ad8', AttributeVal: '2U' }])).toBe(2);
    expect(parseModelUHeight([{ AttrName: 'U\u9ad8', AttributeVal: '04 u' }])).toBe(4);
    expect(parseModelUHeight([
        { AttrName: 'U\u9ad8', AttributeVal: '2' },
        { AttrName: 'U\u9ad8', AttributeVal: '2U' },
    ])).toBe(2);
    expect(parseModelUHeight([{ AttrName: '\u8bbe\u5907\u9ad8\u5ea6', AttributeVal: '3U' }])).toBe(3);
    expect(parseModelUHeight([
        { AttrName: 'U\u9ad8', AttributeVal: '1U' },
        { AttrName: 'U\u9ad8', AttributeVal: '2U' },
    ])).toBeNull();
});

test('supports real dcim-asset UId field and does not deadlock when backend omits non-existent SerialNumber column', async () => {
    const assetWithoutSerialCol = {
        id: 22,
        AssetsTypeId: '7',
        ModelId: '9',
        StoreLocationId: '11',
        SupplierId: '12',
        EmpId: '14',
        AssetsNumber: 'AS-022',
        UId: 'UBAR-022',
        AssetStatus: 'I',
        status: 1,
    };
    const read = createReads({ GetAssetsStoreDetailKey: assetWithoutSerialCol });
    const write = jest.fn().mockResolvedValue(ok({ id: 22 }));
    const input = { ...fields, AssetsNumber: 'AS-022', UId: 'UBAR-022', SerialNumber: 'LEGACY-SN' };
    const context = await prepareIntakeInbound(input, read);
    await expect(submitIntakeInbound(context, { read, write })).resolves.toMatchObject({
        id: '22',
        number: 'AS-022',
        UId: 'UBAR-022',
    });
    expect(todayIsoDate(new Date(2026, 11, 11))).toBe('2026-12-11');
    expect(generateIntakeAssetNumber(new Date(2026, 11, 11, 14, 5, 9), 0.5)).toBe('AST-20261211-140509-550');
});

test('paginates multi-page asset type trees and resolves descendant brand models when a parent category folder is selected', async () => {
    const pagedTypes = ({ pageNo = 1 } = {}) => (
        pageNo === 1
            ? rows([
                { id: 1, AssetsTypeName: 'Infrastructure', AssetsTypeParentId: 0, status: 1 },
                { id: 4, AssetsTypeName: 'Cabinets', AssetsTypeParentId: 1, status: 1 },
            ], 2)
            : rows([
                { id: 36, AssetsTypeName: 'ServerRack', AssetsTypeParentId: 4, status: 1 },
            ], 2)
    );
    const childModel = {
        id: 51,
        AssetsTypeId: 36,
        AssetsTypeName: 'ServerRack',
        CompanyName: 'HuaWei',
        BrandName: 'Fusion',
        BrandModel: 'YST-42U',
        status: 1,
    };
    const read = createReads({
        GetAssetsTypeListKey: pagedTypes,
        GetBrandModelListKey: (body) => (
            body && body.AssetsTypeId
                ? (String(body.AssetsTypeId) === '36' ? rows([childModel]) : rows([]))
                : rows([childModel])
        ),
        GetBrandModelDetailKey: childModel,
    });

    const catalog = await loadIntakeCatalog(read);
    expect(catalog.types).toEqual([
        { id: '1', name: 'Infrastructure' },
        { id: '4', name: 'Infrastructure / Cabinets' },
        { id: '36', name: 'Infrastructure / Cabinets / ServerRack' },
    ]);

    // Selecting top-level parent category "Infrastructure" (id=1) finds descendant model under id=36!
    const parentModels = await loadIntakeModels('1', read);
    expect(parentModels).toEqual([
        expect.objectContaining({
            id: '51',
            name: '[ServerRack] HuaWei / Fusion / YST-42U',
        }),
    ]);

    // Selecting leaf type id=36 directly also works cleanly.
    const leafModels = await loadIntakeModels('36', read);
    expect(leafModels).toEqual([
        expect.objectContaining({
            id: '51',
            name: 'HuaWei / Fusion / YST-42U',
        }),
    ]);

    // Model detail verification accepts ancestor category id=1 while still rejecting unrelated category id=99.
    await expect(loadIntakeModel('51', '1', read)).resolves.toMatchObject({ id: 51, height: 2 });
    await expect(loadIntakeModel('51', '99', read)).rejects.toThrow('cabinetAssets.operationChanged');
});

test('authoritative empty inbound check unlocks retry and duplicate scan fails above maxPages', async () => {
    const read = createReads();
    const failingWrite = jest.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(ok({ id: 16 }));
    const context = await prepareIntakeInbound(fields, read);
    await expect(submitIntakeInbound(context, { read, write: failingWrite })).rejects.toThrow('cabinetAssets.operationUncertain');
    // Still locked before verification
    await expect(submitIntakeInbound(context, { read, write: failingWrite })).rejects.toThrow('cabinetAssets.operationUncertain');
    // Authoritative 0-row check proves nothing persisted -> unlocks clean retry
    await expect(verifyIntakeInbound(context, read)).resolves.toBeNull();
    const retried = await submitIntakeInbound(context, { read, write: failingWrite });
    expect(retried).toMatchObject({ id: '16', AssetStatus: 'I' });
    expect(failingWrite).toHaveBeenCalledTimes(2);

    // Pagination overflow fails instead of silently truncating duplicate check
    const overflowingRead = createReads({ GetAssetsStoreListKey: () => rows([], 51) });
    await expect(prepareIntakeInbound(fields, overflowingRead)).rejects.toThrow('cabinetAssets.loadFailed');
});
