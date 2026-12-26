import httpsend from '../Assets/httpsend';
import { cabinetId, cabinetText } from './cabinetAssets';
import { cabinetSession, cabinetAssetRequest } from './cabinetAssetsApi';
import { loadOperationPeople, operationRows, readAllOperationRows } from './cabinetAssetOperations';

const fail = key => { throw new Error('cabinetAssets.' + key); };
const addedReaders = new Set([
    'GetAssetsTypeListKey', 'GetSupplierListKey', 'GetBrandModelDetailKey', 'GetBrandModelAttrKey', 'GetAssetsTypeAttrKey',
]);
const combo = { ComboBox: 'all' };
const pageSize = 20;
const maxPages = 50;
export const INTAKE_NUMBER_MAX_LENGTH = 50;
export const INTAKE_UID_MAX_LENGTH = 100;
const isActive = row => row && (row.status == null || String(row.status) === '1');

const pad2 = num => String(num).padStart(2, '0');

export const todayIsoDate = (now = new Date()) => {
    const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

export const generateIntakeAssetNumber = (now = new Date(), randomValue = Math.random()) => {
    const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
    const suffix = String(Math.floor(Math.max(0, Math.min(0.9999, Number(randomValue) || 0)) * 900) + 100);
    return `AST-${stamp}-${suffix}`;
};

const HEIGHT_NAME_EXACT = 'U\u9ad8';
const HEIGHT_NAME_FALLBACK_RE = /^(?:u\u9ad8|\u9ad8\u5ea6(?:\s*[(\uff08]u[)\uff09])?|\u8bbe\u5907\u9ad8\u5ea6|u\s*height|u\u6570)$/i;

export const parseModelUHeight = (attrs) => {
    if (!Array.isArray(attrs) || !attrs.length) return null;
    const exactRows = attrs.filter(attr => attr && cabinetText(attr.AttrName) === HEIGHT_NAME_EXACT);
    const candidateRows = exactRows.length
        ? exactRows
        : attrs.filter(attr => attr && HEIGHT_NAME_FALLBACK_RE.test(cabinetText(attr.AttrName)));
    if (!candidateRows.length) return null;
    const resolved = new Set();
    for (let i = 0; i < candidateRows.length; i += 1) {
        const rawVal = cabinetText(candidateRows[i].AttributeVal);
        const match = /^0*(\d+)(?:\s*u)?$/i.exec(rawVal);
        if (!match) return null;
        const num = Number(match[1]);
        if (!Number.isInteger(num) || num < 1 || num > 1000) return null;
        resolved.add(num);
    }
    return resolved.size === 1 ? Array.from(resolved)[0] : null;
};

const responseData = response => {
    if (response === null || [300, 401, 403].includes(Number(response && response.code))) return fail('authRequired');
    if (!response || Number(response.code) !== 100 || response.data === false) return fail('operationFailed');
    return response.data;
};

const intakeRead = async (route, body) => {
    if (!addedReaders.has(route)) return cabinetAssetRequest(route, body);
    const session = cabinetSession();
    if (!session) return fail('authRequired');
    const result = await httpsend.getData(route, { ...body, token: session }, { timeout: 20000, silentErrors: true });
    if (cabinetSession() !== session) return fail('authRequired');
    responseData(result);
    return result;
};

const directoryOptions = (rows, name) => rows.filter(row => isActive(row) && cabinetId(row.id))
    .map(row => ({ id: cabinetId(row.id), name: cabinetText(name(row)) }));

const buildAssetTypeOptions = (rows) => {
    const activeRows = (Array.isArray(rows) ? rows : []).filter(row => isActive(row) && cabinetId(row.id));
    const byId = new Map(activeRows.map(row => [cabinetId(row.id), row]));
    let hasHierarchy = false;
    const options = activeRows.map(row => {
        const id = cabinetId(row.id);
        const parts = [cabinetText(row.AssetsTypeName || row.TypeName) || id];
        const visited = new Set([id]);
        let parentId = cabinetId(row.AssetsTypeParentId);
        while (parentId && byId.has(parentId) && !visited.has(parentId)) {
            hasHierarchy = true;
            visited.add(parentId);
            const parentRow = byId.get(parentId);
            const parentName = cabinetText(parentRow.AssetsTypeName || parentRow.TypeName) || parentId;
            parts.unshift(parentName);
            parentId = cabinetId(parentRow.AssetsTypeParentId);
        }
        return { id, name: parts.join(' / ') };
    });
    if (hasHierarchy) {
        options.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    }
    return options;
};

const collectDescendantTypeIds = (rows, rootTypeId) => {
    const root = cabinetId(rootTypeId);
    const matched = new Set(root ? [root] : []);
    if (!root) return matched;
    const activeRows = (Array.isArray(rows) ? rows : []).filter(row => isActive(row) && cabinetId(row.id));
    let added = true;
    while (added) {
        added = false;
        for (let i = 0; i < activeRows.length; i += 1) {
            const row = activeRows[i];
            const id = cabinetId(row.id);
            const parentId = cabinetId(row.AssetsTypeParentId);
            if (parentId && matched.has(parentId) && !matched.has(id)) {
                matched.add(id);
                added = true;
            }
        }
    }
    return matched;
};

export const loadIntakeCatalog = async (read = intakeRead) => {
    const [typeRows, supplierRows, storeRows] = await Promise.all([
        readAllOperationRows(read, 'GetAssetsTypeListKey', combo),
        readAllOperationRows(read, 'GetSupplierListKey', combo),
        readAllOperationRows(read, 'GetStoreLocationListKey', combo),
    ]);
    return {
        types: buildAssetTypeOptions(typeRows),
        suppliers: directoryOptions(supplierRows, row => row.SupplierName),
        stores: directoryOptions(storeRows, row => row.StoreLocationName),
    };
};

export const loadIntakePeople = (department, read = intakeRead) => loadOperationPeople(department, read);

const formatModelOption = (row, includeSubtype = false) => {
    const base = [row.CompanyName, row.BrandName, row.BrandModel].map(cabinetText).filter(Boolean).join(' / ');
    const subtype = includeSubtype ? cabinetText(row.AssetsTypeName) : '';
    const name = subtype && base ? `[${subtype}] ${base}` : (base || subtype || cabinetId(row.id));
    return { ...row, id: cabinetId(row.id), name };
};

export const loadIntakeModels = async (typeId, read = intakeRead) => {
    const type = cabinetId(typeId);
    if (!type) return [];
    const directRows = await readAllOperationRows(read, 'GetBrandModelListKey', { ...combo, AssetsTypeId: type });
    const directMatches = directRows
        .filter(row => isActive(row) && cabinetId(row.id) && cabinetId(row.AssetsTypeId) === type)
        .map(row => formatModelOption(row, false));
    if (directMatches.length > 0) {
        return directMatches;
    }
    // Selected type may be a parent category folder (e.g. "Infrastructure" or "Servers");
    // resolve descendant leaf asset types and load models belonging to any descendant subtype.
    const typeRows = await readAllOperationRows(read, 'GetAssetsTypeListKey', combo);
    const allowedTypes = collectDescendantTypeIds(typeRows, type);
    if (allowedTypes.size <= 1) {
        return [];
    }
    const allModels = await readAllOperationRows(read, 'GetBrandModelListKey', combo);
    return allModels
        .filter(row => isActive(row) && cabinetId(row.id) && allowedTypes.has(cabinetId(row.AssetsTypeId)))
        .map(row => formatModelOption(row, cabinetId(row.AssetsTypeId) !== type));
};

const pager = (response, pageNo) => {
    const rows = operationRows(response);
    const meta = response.data && response.data.page;
    const pages = meta ? Number(meta.p_n) : 1;
    if (!Number.isSafeInteger(pages) || pages < 0) return fail('loadFailed');
    return { rows, page: pageNo, pages: Math.max(1, pages) };
};

const allPages = async (read, route, payload) => {
    const getPage = async pageNo => pager(await read(route, { ...payload, pageNo, pageSize }), pageNo);
    const first = await getPage(1);
    if (first.pages > maxPages) return fail('loadFailed');
    const rows = [...first.rows];
    for (let page = 2; page <= first.pages; page += 1) rows.push(...(await getPage(page)).rows);
    return rows;
};

export const loadIntakeModel = async (modelId, typeId, read = intakeRead) => {
    const id = cabinetId(modelId);
    if (!id) return fail('operationRequired');
    const raw = responseData(await read('GetBrandModelDetailKey', { id }));
    const resolvedType = cabinetId(raw && raw.AssetsTypeId);
    if (!isActive(raw) || cabinetId(raw.id) !== id || !resolvedType) return fail('operationChanged');
    const requestedType = cabinetId(typeId);
    if (requestedType && requestedType !== resolvedType) {
        const typeRows = await readAllOperationRows(read, 'GetAssetsTypeListKey', combo);
        const allowedTypes = collectDescendantTypeIds(typeRows, requestedType);
        if (!allowedTypes.has(resolvedType)) return fail('operationChanged');
    }
    let attrs = (await allPages(read, 'GetBrandModelAttrKey', { ModelId: id })).filter(isActive);
    if (!attrs.length) attrs = (await allPages(read, 'GetAssetsTypeAttrKey', { AssetsTypeId: resolvedType })).filter(isActive);
    const height = parseModelUHeight(attrs);
    return { ...raw, attrs, height };
};

export const loadIntakeScope = async (cabinet, read = intakeRead) => {
    const id = cabinetId(cabinet);
    if (!id) return fail('invalidRequest');
    const raw = responseData(await read('GetCabinetDetailKey', { id }));
    const server = cabinetText(raw && raw.ServerCode);
    const area = cabinetText(raw && raw.AreaId);
    if (!isActive(raw) || cabinetId(raw.id) !== id || !server || !area) return fail('rackScopeMissing');
    return { cabinetId: id, cabinetName: cabinetText(raw.CabinetName), ServerCode: server, AreaId: area,
        ServerName: cabinetText(raw.ServerName), AreaName: cabinetText(raw.AreaName) };
};

export const loadIntakeStock = async (search = '', page = 1, read = intakeRead) => {
    const pageNo = Number.isInteger(page) && page > 0 ? page : 1;
    const result = pager(await read('GetAssetsStoreListKey', { AssetStatus: 'I', search: cabinetText(search), pageNo, pageSize }), pageNo);
    return { ...result, rows: result.rows.filter(row => isActive(row) && cabinetId(row.id) && cabinetId(row.ModelId) && row.AssetStatus === 'I')
        .map(normalizeAsset) };
};

const normalizeAsset = row => ({ ...row, id: cabinetId(row.id), name: cabinetText(row.AssetsDescribe),
    number: cabinetText(row.AssetsNumber), model: cabinetText(row.BrandModel) });

const textField = (value, maxLength, mandatory = true) => {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if ((mandatory && !normalized) || normalized.length > maxLength
        || Array.from(normalized).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return fail('operationRequired');
    return normalized;
};

const validDate = value => {
    const normalized = textField(value, 10);
    const time = Date.parse(normalized + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== normalized) return fail('operationRequired');
    return normalized;
};

export const validateIntakeInbound = fields => {
    const ids = ['AssetsTypeId', 'ModelId', 'StoreLocationId', 'SupplierId', 'DeptId', 'EmpId'];
    const payload = Object.fromEntries(ids.map(name => [name, cabinetId(fields && fields[name])]));
    if (Object.values(payload).some(value => !value)) return fail('operationRequired');
    const warranty = textField(String(fields && fields.AssetsQa !== undefined && fields.AssetsQa !== null ? fields.AssetsQa : ''), 4);
    if (!/^\d{1,4}$/.test(warranty)) return fail('operationRequired');
    const price = textField(fields && fields.AssetsPrice !== undefined ? String(fields.AssetsPrice) : '', 15, false);
    if (price && !/^\d{1,12}(?:\.\d{1,2})?$/.test(price)) return fail('operationRequired');
    const uid = textField(fields && fields.UId, INTAKE_UID_MAX_LENGTH, false);
    const serial = textField(fields && fields.SerialNumber, 120, false);
    const description = textField(fields && fields.AssetsDescribe, 200, false);
    return {
        ...payload,
        AssetsNumber: textField(fields && fields.AssetsNumber, INTAKE_NUMBER_MAX_LENGTH),
        BuyTime: validDate(fields && fields.BuyTime),
        AssetsQa: warranty,
        number: 1,
        ...(description ? { AssetsDescribe: description } : {}),
        ...(uid ? { UId: uid } : {}),
        ...(serial ? { SerialNumber: serial } : {}),
        ...(price ? { AssetsPrice: price } : {}),
    };
};

const requireChoice = (rows, id) => {
    if (!rows.some(row => isActive(row) && cabinetId(row.id) === id)) return fail('operationChanged');
};

const exactNumberRows = async (number, read) => {
    const getPage = async pageNo => pager(await read('GetAssetsStoreListKey', { search: number, pageNo, pageSize }), pageNo);
    const first = await getPage(1);
    if (first.pages > maxPages) return fail('loadFailed');
    const rows = [...first.rows];
    for (let page = 2; page <= first.pages; page += 1) rows.push(...(await getPage(page)).rows);
    const normalize = value => cabinetText(value).normalize('NFKC').toLowerCase();
    const target = normalize(number);
    return rows.filter(row => row && normalize(row.AssetsNumber) === target);
};

const readAsset = async (id, read) => {
    const raw = responseData(await read('GetAssetsStoreDetailKey', { id }));
    if (!isActive(raw) || cabinetId(raw.id) !== id) return fail('operationChanged');
    return normalizeAsset(raw);
};

const matchesOptionalPersistedField = (asset, fields, fieldName) => {
    const expected = fields && fields[fieldName];
    if (!expected) return true;
    if (!asset || asset[fieldName] === undefined || asset[fieldName] === null) return true;
    return cabinetText(asset[fieldName]) === expected;
};

const verifyInboundAsset = (asset, fields) => asset.AssetStatus === 'I'
    && cabinetText(asset.AssetsNumber) === fields.AssetsNumber
    && cabinetId(asset.ModelId) === fields.ModelId
    && cabinetId(asset.StoreLocationId) === fields.StoreLocationId
    && cabinetId(asset.EmpId) === fields.EmpId
    && matchesOptionalPersistedField(asset, fields, 'UId')
    && matchesOptionalPersistedField(asset, fields, 'SerialNumber');

const busy = new Set();
const uncertain = new Set();
const reviewedSessions = new WeakMap();

const prepareReview = async task => {
    const session = cabinetSession();
    if (!session) return fail('authRequired');
    const context = await task();
    if (cabinetSession() !== session) return fail('authRequired');
    reviewedSessions.set(context, session);
    return context;
};

const submitMutation = async (context, keyParts, task) => {
    const session = cabinetSession();
    if (!session || reviewedSessions.get(context) !== session) return fail('authRequired');
    const key = JSON.stringify([session, ...keyParts]);
    if (busy.has(key)) return fail('operationBusy');
    if (uncertain.has(key)) return fail('operationUncertain');
    busy.add(key);
    const markUncertain = () => {
        uncertain.add(key);
        return fail('operationUncertain');
    };
    try { return await task(session, markUncertain); } finally { busy.delete(key); }
};

const writeOnce = async (route, body, session, markUncertain, write) => {
    if (cabinetSession() !== session) return fail('authRequired');
    const transport = write || ((path, payload) => httpsend.getData(path, { ...payload, token: session }, { timeout: 20000, silentErrors: true }));
    let response;
    try { response = await transport(route, body); } catch (error) {
        if ([401, 403].includes(error && error.status)) return fail('authRequired');
        return markUncertain();
    }
    if (cabinetSession() !== session) return markUncertain();
    if (response !== null && (!response || !Number.isFinite(Number(response.code)) || Number(response.code) >= 500)) return markUncertain();
    responseData(response);
    return response.data;
};

const checkIntakeInbound = async (body, read) => {
    const [model, stores, suppliers, departments, people, duplicates] = await Promise.all([
        loadIntakeModel(body.ModelId, body.AssetsTypeId, read),
        readAllOperationRows(read, 'GetStoreLocationListKey', combo),
        readAllOperationRows(read, 'GetSupplierListKey', combo),
        readAllOperationRows(read, 'GetDeptListKey', combo),
        loadIntakePeople(body.DeptId, read),
        exactNumberRows(body.AssetsNumber, read),
    ]);
    if (!model.height) return fail('intakeMissingHeight');
    requireChoice(stores, body.StoreLocationId);
    requireChoice(suppliers, body.SupplierId);
    requireChoice(departments, body.DeptId);
    requireChoice(people, body.EmpId);
    if (duplicates.length) return fail('intakeDuplicate');
    return model.height;
};

export const prepareIntakeInbound = (fields, read = intakeRead) => prepareReview(async () => {
    const body = validateIntakeInbound(fields);
    return { body, height: await checkIntakeInbound(body, read) };
});

export const submitIntakeInbound = async (context, { read = intakeRead, write } = {}) => {
    if (!context || !context.body || !Number.isInteger(context.height)) return fail('invalidRequest');
    const body = validateIntakeInbound(context.body);
    return submitMutation(context, ['inbound', body.AssetsNumber.normalize('NFKC').toLowerCase()], async (session, markUncertain) => {
        if (await checkIntakeInbound(body, read) !== context.height) return fail('operationChanged');
        const data = await writeOnce('CreateAssetsStoreKey', body, session, markUncertain, write);
        try {
            const id = cabinetId(data && data.id);
            if (id) {
                const asset = await readAsset(id, read);
                if (cabinetSession() === session && verifyInboundAsset(asset, body)) return asset;
            }
        } catch (error) { return markUncertain(); }
        return markUncertain();
    });
};

export const verifyIntakeInbound = async (context, read = intakeRead) => {
    const body = validateIntakeInbound(context && context.body);
    const rows = await exactNumberRows(body.AssetsNumber, read);
    if (rows.length === 0) {
        const key = JSON.stringify([cabinetSession(), 'inbound', body.AssetsNumber.normalize('NFKC').toLowerCase()]);
        uncertain.delete(key);
        return null;
    }
    if (rows.length !== 1) return null;
    const id = cabinetId(rows[0].id);
    if (!id) return null;
    const asset = await readAsset(id, read);
    return verifyInboundAsset(asset, body) ? asset : null;
};

const findPending = async (asset, scope, read) => {
    const assetId = cabinetId(asset.id);
    const search = cabinetText(asset.AssetsNumber) || cabinetText(asset.AssetsDescribe);
    const matches = [];
    let pages = 1;
    for (let pageNo = 1; pageNo <= pages; pageNo += 1) {
        const result = pager(await read('GetAssetsPutoutListKey', {
            PutoutWay: 'W', PutoutStatus: 'false', ServerCode: scope.ServerCode, AreaId: scope.AreaId, search, pageNo, pageSize,
        }), pageNo);
        if (result.pages > maxPages) return fail('loadFailed');
        pages = result.pages;
        for (const row of result.rows) {
            const putoutId = cabinetId(row && row.id);
            if (putoutId && isActive(row) && cabinetId(row.AssetsId) === assetId && row.PutoutWay === 'W' && String(row.PutoutStatus) === 'false'
                && cabinetText(row.ServerCode) === scope.ServerCode && cabinetText(row.AreaId) === scope.AreaId) {
                matches.push({ ...asset, preferredAssetId: assetId, preferredPutoutId: putoutId,
                    preferredSearch: search, preferredPage: pageNo });
            }
        }
    }
    return matches.length === 1 ? matches[0] : null;
};

export const verifyIntakeOutbound = async (cabinet, assetId, read = intakeRead) => {
    const id = cabinetId(assetId);
    if (!id) return fail('invalidRequest');
    const [scope, asset] = await Promise.all([loadIntakeScope(cabinet, read), readAsset(id, read)]);
    if (asset.AssetStatus === 'W') return findPending(asset, scope, read);
    if (asset.AssetStatus === 'I') {
        const pending = await findPending(asset, scope, read);
        if (!pending) {
            uncertain.delete(JSON.stringify([cabinetSession(), 'outbound', id]));
        }
    }
    return null;
};

const checkIntakeOutbound = async (cabinet, assetId, fields, read) => {
    const id = cabinetId(assetId);
    const dept = cabinetId(fields && fields.DeptId);
    const emp = cabinetId(fields && fields.EmpId);
    if (!id || !dept || !emp) return fail('operationRequired');
    const [scope, asset, departments, people, grounded] = await Promise.all([
        loadIntakeScope(cabinet, read),
        readAsset(id, read),
        readAllOperationRows(read, 'GetDeptListKey', combo),
        loadIntakePeople(dept, read),
        read('GetGroundingAssetsListKey', { AssetsId: id, pageNo: 1, pageSize: 2 }),
    ]);
    if (asset.AssetStatus !== 'I' || operationRows(grounded).length) return fail('operationChanged');
    if (!asset.number || asset.number.length > INTAKE_NUMBER_MAX_LENGTH) return fail('operationRequired');
    requireChoice(departments, dept);
    requireChoice(people, emp);
    const model = await loadIntakeModel(asset.ModelId, asset.AssetsTypeId, read);
    if (!model.height) return fail('intakeMissingHeight');
    return { scope, asset, fields: { DeptId: dept, EmpId: emp }, height: model.height };
};

export const prepareIntakeOutbound = (cabinet, assetId, fields, read = intakeRead) =>
    prepareReview(() => checkIntakeOutbound(cabinet, assetId, fields, read));

export const submitIntakeOutbound = async (context, { read = intakeRead, write } = {}) => {
    if (!context || !context.scope || !context.asset || !context.fields || !Number.isInteger(context.height)) return fail('invalidRequest');
    const id = cabinetId(context.asset.id);
    const target = cabinetId(context.scope.cabinetId);
    if (!target || !id) return fail('invalidRequest');
    return submitMutation(context, ['outbound', id], async (session, markUncertain) => {
        const { scope, asset, fields, height } = await checkIntakeOutbound(target, id, context.fields, read);
        if (scope.ServerCode !== context.scope.ServerCode || scope.AreaId !== context.scope.AreaId || height !== context.height
            || asset.number !== context.asset.number || asset.name !== context.asset.name
            || cabinetId(asset.ModelId) !== cabinetId(context.asset.ModelId)) return fail('operationChanged');
        await writeOnce('AssetsStorePutoutKey', {
            id, PutoutWay: 'W', PutoutStatus: 'false', ServerCode: scope.ServerCode, AreaId: scope.AreaId, ...fields,
        }, session, markUncertain, write);
        try {
            const verified = await readAsset(id, read);
            const handoff = verified.AssetStatus === 'W' ? await findPending(verified, scope, read) : null;
            if (handoff && cabinetSession() === session) return handoff;
        } catch (error) { return markUncertain(); }
        return markUncertain();
    });
};
