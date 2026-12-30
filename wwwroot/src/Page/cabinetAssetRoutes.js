import { cabinetId, cabinetText } from './cabinetAssets';
import { cabinetAssetRequest } from './cabinetAssetsApi';

export const CABLE_STYLE_PRESETS = {
    fiber: { key: 'fiber', color: '#FACC15' },
    network: { key: 'network', color: '#38BDF8' },
    power: { key: 'power', color: '#EF4444' },
    console: { key: 'console', color: '#A855F7' },
    other: { key: 'other', color: '#94A3B8' },
};

const HEX_COLOR_RE = /^#[0-9A-F]{6}$/;

const ensureSuccessData = (response) => {
    if (response === null || (response && [300, 401, 403].includes(Number(response.code)))) {
        throw new Error('cabinetAssets.authRequired');
    }
    if (!response || Number(response.code) !== 100 || response.data == null) {
        throw new Error('cabinetAssets.loadFailed');
    }
    return response.data;
};

export const resolveRouteCableStyle = (routeObj, translateCableType) => {
    const r = routeObj && typeof routeObj === 'object' ? routeObj : {};
    const rawType = cabinetText(r.cableType !== undefined ? r.cableType : r.CableType).toLowerCase();
    const preset = CABLE_STYLE_PRESETS[rawType] || null;
    const rawColor = cabinetText(r.resolvedColor || r.cableColor || r.CableColor).toUpperCase();
    const validHex = HEX_COLOR_RE.test(rawColor) ? rawColor : '';
    const color = validHex || (preset ? preset.color : '#38BDF8');
    const explicitTypeLabel = cabinetText(r.cableTypeLabel);
    const presetLabel = preset && typeof translateCableType === 'function' ? cabinetText(translateCableType(preset.key)) : '';
    const typeLabel = explicitTypeLabel || presetLabel;
    const label = cabinetText(r.cableLabel !== undefined ? r.cableLabel : r.CableLabel);
    const summaryParts = [];
    if (typeLabel) summaryParts.push(typeLabel);
    if (label) summaryParts.push(label);
    return {
        cableType: preset ? preset.key : '',
        typeLabel,
        label,
        color,
        hasCustomColor: Boolean(validHex || preset),
        summaryText: summaryParts.join(' \u00b7 '),
    };
};

export const detectCurrentAssetRole = (row, currentAssetId, currentAssetNumber = '') => {
    if (!row || typeof row !== 'object') return '';
    const targetId = cabinetId(currentAssetId);
    const targetNum = cabinetText(currentAssetNumber);
    const aId = cabinetId(row.aAssetsId !== undefined ? row.aAssetsId : row.AAssetsId);
    const bId = cabinetId(row.bAssetsId !== undefined ? row.bAssetsId : row.BAssetsId);
    const aNum = cabinetText(row.AssetsNumber);
    const bNum = cabinetText(row.bAssetsNumber);

    const matchA = (targetId && aId && targetId === aId) || (!aId && targetNum && aNum === targetNum);
    const matchB = (targetId && bId && targetId === bId) || (!bId && targetNum && bNum === targetNum);
    if (matchA && matchB) return 'AB';
    if (matchA) return 'A';
    if (matchB) return 'B';

    if (Array.isArray(row.LinkNodes) && row.LinkNodes.length > 0) {
        const inMiddle = row.LinkNodes.some((node, idx) => {
            if (!node) return false;
            const nId = cabinetId(node.assetId !== undefined ? node.assetId : node.AssetsId);
            const nNum = cabinetText(node.assetsNumber !== undefined ? node.assetsNumber : node.AssetsNumber);
            const matched = (targetId && nId && targetId === nId) || (!nId && targetNum && nNum === targetNum);
            if (!matched) return false;
            if (idx === 0) return false;
            if (idx === row.LinkNodes.length - 1) return false;
            return true;
        });
        if (inMiddle) return 'mid';
        const first = row.LinkNodes[0];
        const last = row.LinkNodes[row.LinkNodes.length - 1];
        const firstMatch = first && ((targetId && cabinetId(first.assetId) === targetId) || (targetNum && cabinetText(first.assetsNumber) === targetNum));
        const lastMatch = last && ((targetId && cabinetId(last.assetId) === targetId) || (targetNum && cabinetText(last.assetsNumber) === targetNum));
        if (firstMatch && lastMatch) return 'AB';
        if (firstMatch) return 'A';
        if (lastMatch) return 'B';
    }
    if (targetNum && cabinetText(row.MiddleSummary).includes(targetNum)) {
        return 'mid';
    }
    return '';
};

export const decorateAssetRouteRow = (row, options = {}) => {
    const safe = row && typeof row === 'object' ? row : {};
    const routeType = cabinetText(safe.RouteType || 'p2p').toLowerCase() === 'link' ? 'link' : 'p2p';
    const isLink = routeType === 'link';
    const hopCount = Math.max(1, Number(safe.HopCount) || 1);
    const cable = resolveRouteCableStyle(safe, options.translateCableType);
    const linkNodes = Array.isArray(safe.LinkNodes) ? safe.LinkNodes.filter(Boolean) : [];
    const currentRole = detectCurrentAssetRole(safe, options.currentAssetId, options.currentAssetNumber);

    return {
        raw: safe,
        id: cabinetId(safe.id) || String(safe.id || ''),
        routeType,
        isLink,
        hopCount,
        routeName: cabinetText(safe.RouteName),
        middleSummary: cabinetText(safe.MiddleSummary),
        linkNodes,
        cable,
        currentRole,
        endpointA: {
            areaName: cabinetText(safe.AreaName),
            column: cabinetText(safe.column),
            position: cabinetText(safe.position),
            uLocation: cabinetText(safe.ULocation),
            typeName: cabinetText(safe.AssetsTypeName),
            brandModel: cabinetText(safe.BrandModel),
            port: cabinetText(safe.APort),
            assetsNumber: cabinetText(safe.AssetsNumber),
            assetsDescribe: cabinetText(safe.AssetsDescribe),
        },
        endpointB: {
            areaName: cabinetText(safe.bAreaName),
            column: cabinetText(safe.bcolumn),
            position: cabinetText(safe.bposition),
            uLocation: cabinetText(safe.bULocation),
            typeName: cabinetText(safe.bAssetsTypeName),
            brandModel: cabinetText(safe.bBrandModel),
            port: cabinetText(safe.BPort),
            assetsNumber: cabinetText(safe.bAssetsNumber),
            assetsDescribe: cabinetText(safe.bAssetsDescribe),
        },
    };
};

export const loadCabinetAssetRoutes = async (
    assetId,
    allowedIds,
    options = {},
    request = cabinetAssetRequest
) => {
    const cleanId = cabinetId(assetId);
    const allowed = Array.isArray(allowedIds) ? allowedIds.map(String) : [];
    if (!cleanId || !allowed.includes(cleanId)) {
        throw new Error('cabinetAssets.invalidRequest');
    }

    const pageNo = Math.max(1, Number.parseInt(options.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(5, Number.parseInt(options.pageSize, 10) || 20));
    const routeType = options.routeType === 'p2p' || options.routeType === 'link' ? options.routeType : '';
    const search = cabinetText(options.search);

    const payload = {
        pageNo,
        pageSize,
        startDateTime: '',
        endDateTime: '',
        AssetsId: cleanId,
        ...(routeType ? { RouteType: routeType } : {}),
        ...(search ? { search } : {}),
    };

    const data = ensureSuccessData(await request('GetRouteListKey', payload));
    const rawRows = Array.isArray(data)
        ? data
        : (Array.isArray(data.info) ? data.info : []);
    const pageMeta = data && data.page && typeof data.page === 'object' ? data.page : {};
    const total = Number.isFinite(Number(pageMeta.total)) ? Number(pageMeta.total) : rawRows.length;
    const pages = Math.max(
        1,
        Number.isFinite(Number(pageMeta.totalPages))
            ? Number(pageMeta.totalPages)
            : (Number.isFinite(Number(pageMeta.pages)) ? Number(pageMeta.pages) : Math.ceil(total / pageSize))
    );
    const currentPage = Math.min(
        pages,
        Math.max(1, Number.isFinite(Number(pageMeta.currentPage)) ? Number(pageMeta.currentPage) : pageNo)
    );

    const rows = rawRows.map((row) => decorateAssetRouteRow(row, {
        currentAssetId: cleanId,
        currentAssetNumber: options.currentAssetNumber || '',
        translateCableType: options.translateCableType,
    }));

    return {
        rows,
        total,
        page: currentPage,
        pages,
        pageSize,
    };
};

export const loadCabinetRouteVisual = async (routeId, request = cabinetAssetRequest) => {
    const cleanRouteId = cabinetId(routeId);
    if (!cleanRouteId) {
        throw new Error('cabinetAssets.invalidRequest');
    }
    const data = ensureSuccessData(await request('GetRouteVisualKey', { id: cleanRouteId }));
    if (!data || typeof data !== 'object' || !data.route) {
        throw new Error('cabinetAssets.loadFailed');
    }
    return data;
};

export const computeRackDeviceBlockGeometry = (totalU, uStart, uEnd, rowHeightPx = 13) => {
    const safeTotal = Math.max(1, Number.parseInt(totalU, 10) || 42);
    const start = Math.max(1, Math.min(safeTotal, Number.parseInt(uStart, 10) || 1));
    const end = Math.max(start, Math.min(safeTotal, Number.parseInt(uEnd, 10) || start));
    const rowH = Math.max(8, Number(rowHeightPx) || 13);
    const topIndex = safeTotal - end;
    const span = end - start + 1;
    return {
        top: topIndex * rowH + 1,
        height: Math.max(rowH - 2, span * rowH - 2),
        centerY: (topIndex + span / 2) * rowH,
        spanU: span,
    };
};

export const buildDualRackCablePath = (p1, p2, curveOffsetY = 0) => {
    const dx = p2.x - p1.x;
    const bend = Math.max(46, Math.abs(dx) * 0.42);
    const dir = dx >= 0 ? 1 : -1;
    const offset = Number(curveOffsetY) || 0;
    const c1x = p1.x + bend * dir;
    const c1y = p1.y + offset;
    const c2x = p2.x - bend * dir;
    const c2y = p2.y + offset;
    return {
        d: `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
        midX: (p1.x + p2.x) / 2,
        midY: (p1.y + p2.y) / 2 + offset * 0.75,
    };
};

export const buildSingleRackCablePath = (p1, p2, side = 'right', laneDepth = 0) => {
    const dir = side === 'left' ? -1 : 1;
    const dy = Math.abs(p2.y - p1.y);
    const depth = Number(laneDepth) || Math.min(108, Math.max(54, 48 + dy * 0.22));
    if (dy < 4) {
        const loopX = p1.x + depth * dir;
        return {
            d: `M ${p1.x.toFixed(1)} ${(p1.y - 4).toFixed(1)} C ${loopX.toFixed(1)} ${(p1.y - 26).toFixed(1)}, ${loopX.toFixed(1)} ${(p2.y + 26).toFixed(1)}, ${p2.x.toFixed(1)} ${(p2.y + 4).toFixed(1)}`,
            midX: p1.x + depth * 0.78 * dir,
            midY: (p1.y + p2.y) / 2,
        };
    }
    const c1x = p1.x + depth * dir;
    const c2x = p2.x + depth * dir;
    const midX = dir < 0
        ? Math.min(p1.x, p2.x) - depth * 0.76
        : Math.max(p1.x, p2.x) + depth * 0.76;
    return {
        d: `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${c1x.toFixed(1)} ${p1.y.toFixed(1)}, ${c2x.toFixed(1)} ${p2.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
        midX,
        midY: (p1.y + p2.y) / 2,
    };
};
