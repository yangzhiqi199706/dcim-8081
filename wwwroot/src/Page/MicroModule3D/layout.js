import {
    DEFAULT_AISLE_WIDTH_MM,
    DEFAULT_CABINET_DEPTH_MM,
    DEFAULT_CABINET_HEIGHT_MM,
    HEADER_BEAM_HEIGHT_MM,
} from './model';

const toPositiveDimension = (value, fallback) => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : fallback;
};

const buildRowPlacements = (items, rowKey, rowMode, aisleWidthMm) => {
    const list = Array.isArray(items) ? items : [];
    const safeWidths = list.map((item) => toPositiveDimension(item && item.widthMm, 600));
    const totalLengthMm = safeWidths.reduce((acc, w) => acc + w, 0);
    const visible = rowMode === 'single' ? rowKey === 'A' : true;
    const side = rowKey === 'A' ? 1 : -1;

    let widthsBefore = 0;
    const placements = list.map((item, index) => {
        const widthMm = safeWidths[index];
        const depthMm = toPositiveDimension(item && item.depthMm, DEFAULT_CABINET_DEPTH_MM);
        const heightMm = toPositiveDimension(item && item.heightMm, DEFAULT_CABINET_HEIGHT_MM);
        const x = -totalLengthMm + widthsBefore + widthMm / 2;
        const y = heightMm / 2;
        const z = rowMode === 'single' && rowKey === 'A'
            ? 0
            : side * (aisleWidthMm / 2 + depthMm / 2);

        const record = {
            uid: item && item.uid ? String(item.uid) : `${rowKey}-${index}`,
            code: item && item.code != null ? String(item.code).trim() : '',
            name: item && typeof item.name === 'string' ? item.name.trim() : '',
            type: item && item.type ? item.type : 'it',
            uCapacity: item && item.type === 'it' ? Number(item.uCapacity) : null,
            assetBinding: item && item.type === 'it' && item.assetBinding ? item.assetBinding : null,
            telemetryBinding: item && (item.type === 'cooling' || item.type === 'power') && item.telemetryBinding
                ? item.telemetryBinding
                : null,
            rowKey,
            index,
            visible,
            widthMm,
            depthMm,
            heightMm,
            widthsBeforeMm: widthsBefore,
            centerMm: { x, y, z },
            boxMm: {
                minX: x - widthMm / 2,
                maxX: x + widthMm / 2,
                minY: 0,
                maxY: heightMm,
                minZ: z - depthMm / 2,
                maxZ: z + depthMm / 2,
            },
        };
        widthsBefore += widthMm;
        return record;
    });

    const innerFaceZMm = (rowMode === 'single' && rowKey === 'A')
        ? (placements.length > 0
            ? placements.reduce((minVal, p) => Math.min(minVal, p.boxMm.minZ), Infinity)
            : -(DEFAULT_CABINET_DEPTH_MM / 2))
        : side * (aisleWidthMm / 2);

    return {
        rowKey,
        visible,
        lengthMm: totalLengthMm,
        innerFaceZMm,
        items: placements,
    };
};

const computeRowNeighbors = (placements) => {
    const map = {};
    const actualDevices = placements.filter((item) => item.type !== 'blank');
    placements.forEach((item) => {
        map[item.uid] = { rear: null, front: null, rearUid: null, frontUid: null };
    });
    actualDevices.forEach((item, seqIndex) => {
        const prev = seqIndex > 0 ? actualDevices[seqIndex - 1] : null;
        const next = seqIndex < actualDevices.length - 1 ? actualDevices[seqIndex + 1] : null;
        map[item.uid] = {
            rear: prev ? prev.code : null,
            front: next ? next.code : null,
            rearUid: prev ? prev.uid : null,
            frontUid: next ? next.uid : null,
        };
    });
    return map;
};

const buildScreenPlacement = (slotRaw, surface, endKey, slotKey) => {
    const kind = slotRaw && typeof slotRaw.kind === 'string' ? slotRaw.kind : 'none';
    if (kind === 'none') {
        return {
            endKey,
            slotKey,
            kind: 'none',
            active: false,
            panelWidthMm: surface.widthMm,
            panelHeightMm: surface.heightMm,
        };
    }
    const widthMm = Number(slotRaw.widthMm);
    const heightMm = Number(slotRaw.heightMm);
    const offsetXMm = Number(slotRaw.offsetXMm || 0);
    const offsetYMm = Number(slotRaw.offsetYMm || 0);
    const safeW = Number.isFinite(widthMm) && widthMm > 0 ? widthMm : 0;
    const safeH = Number.isFinite(heightMm) && heightMm > 0 ? heightMm : 0;
    const safeDx = Number.isFinite(offsetXMm) ? offsetXMm : 0;
    const safeDy = Number.isFinite(offsetYMm) ? offsetYMm : 0;

    // Standing outside front door (facing -X): observer right (+localX) is -Z.
    // Standing outside rear door (facing +X): observer right (+localX) is +Z.
    const zDir = endKey === 'front' ? -1 : 1;
    const worldCenterMm = {
        x: surface.centerMm.x,
        y: surface.centerMm.y + safeDy,
        z: surface.centerMm.z + zDir * safeDx,
    };

    const reqWidthMm = 2 * Math.abs(safeDx) + safeW;
    const reqHeightMm = 2 * Math.abs(safeDy) + safeH;
    const fitsPanel = safeW > 0
        && safeH > 0
        && reqWidthMm <= surface.widthMm
        && reqHeightMm <= surface.heightMm;

    return {
        endKey,
        slotKey,
        kind,
        active: true,
        widthMm: safeW,
        heightMm: safeH,
        offsetXMm: safeDx,
        offsetYMm: safeDy,
        text: slotKey === 'header' ? String(slotRaw.text == null ? '' : slotRaw.text) : '',
        telemetryBinding: slotRaw.telemetryBinding || null,
        panelWidthMm: surface.widthMm,
        panelHeightMm: surface.heightMm,
        reqWidthMm,
        reqHeightMm,
        fitsPanel,
        worldCenterMm,
        normalX: surface.normalX,
    };
};

/**
 * Pure millimeter coordinate & geometry solver shared by 3D scene, top view,
 * 2D WebGL fallback, editor projected row bar, validation, and unit tests.
 */
export const computeMicroModuleLayout = (rawConfig) => {
    const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
    const rowMode = cfg.rowMode === 'single' ? 'single' : 'double';
    const aisleWidthMm = toPositiveDimension(cfg.aisleWidthMm, DEFAULT_AISLE_WIDTH_MM);
    const rowsObj = cfg.rows && typeof cfg.rows === 'object' ? cfg.rows : {};

    const rowA = buildRowPlacements(rowsObj.A, 'A', rowMode, aisleWidthMm);
    const rowB = buildRowPlacements(rowsObj.B, 'B', rowMode, aisleWidthMm);

    const visibleItems = rowMode === 'single'
        ? rowA.items.slice()
        : rowA.items.concat(rowB.items);

    const allByUid = {};
    rowA.items.concat(rowB.items).forEach((item) => {
        allByUid[item.uid] = item;
    });

    const neighborsByUid = {
        ...computeRowNeighbors(rowA.items),
        ...computeRowNeighbors(rowB.items),
    };

    const lengthAMm = rowA.lengthMm;
    const lengthBMm = rowB.lengthMm;
    const maxLengthMm = rowMode === 'single' ? lengthAMm : Math.max(lengthAMm, lengthBMm);
    const overlapLengthMm = rowMode === 'single' ? 0 : Math.min(lengthAMm, lengthBMm);
    const gapMm = rowMode === 'double' ? Math.abs(lengthAMm - lengthBMm) : 0;
    const hasGap = rowMode === 'double' && gapMm > 0;
    const shortRow = hasGap ? (lengthAMm < lengthBMm ? 'A' : 'B') : null;
    const gapRangeX = hasGap ? [-Math.max(lengthAMm, lengthBMm), -Math.min(lengthAMm, lengthBMm)] : null;

    const maxDeviceHeightMm = visibleItems.length > 0
        ? Math.max(...visibleItems.map((item) => item.heightMm))
        : DEFAULT_CABINET_HEIGHT_MM;
    const structureHeightMm = Math.max(HEADER_BEAM_HEIGHT_MM + 600, maxDeviceHeightMm);

    const frontAItem = rowA.items.length > 0 ? rowA.items[rowA.items.length - 1] : null;
    const frontBItem = rowB.items.length > 0 ? rowB.items[rowB.items.length - 1] : null;
    const rearAItem = rowA.items.length > 0 ? rowA.items[0] : null;
    const rearBItem = rowB.items.length > 0 ? rowB.items[0] : null;

    const frontADepth = frontAItem ? frontAItem.depthMm : DEFAULT_CABINET_DEPTH_MM;
    const frontAHeight = frontAItem ? frontAItem.heightMm : DEFAULT_CABINET_HEIGHT_MM;
    const frontBDepth = frontBItem ? frontBItem.depthMm : DEFAULT_CABINET_DEPTH_MM;
    const frontBHeight = frontBItem ? frontBItem.heightMm : DEFAULT_CABINET_HEIGHT_MM;

    const rearADepth = rearAItem ? rearAItem.depthMm : DEFAULT_CABINET_DEPTH_MM;
    const rearAHeight = rearAItem ? rearAItem.heightMm : DEFAULT_CABINET_HEIGHT_MM;
    const rearBDepth = rearBItem ? rearBItem.depthMm : DEFAULT_CABINET_DEPTH_MM;
    const rearBHeight = rearBItem ? rearBItem.heightMm : DEFAULT_CABINET_HEIGHT_MM;

    const frontEnvelopeHeightMm = Math.max(HEADER_BEAM_HEIGHT_MM + 600, frontAHeight, frontBHeight);
    const rearEnvelopeHeightMm = Math.max(HEADER_BEAM_HEIGHT_MM + 600, rearAHeight, rearBHeight);

    const rearPlaneX = -maxLengthMm;

    const endSurfaces = {
        front: {
            planeX: 0,
            normalX: 1,
            envelopeHeightMm: frontEnvelopeHeightMm,
            doorClearHeightMm: frontEnvelopeHeightMm - HEADER_BEAM_HEIGHT_MM,
            heightGapMm: Math.abs(frontAHeight - frontBHeight),
            left: {
                rowSide: 'A',
                deviceUid: frontAItem ? frontAItem.uid : null,
                deviceCode: frontAItem ? frontAItem.code : '',
                widthMm: frontADepth,
                heightMm: frontAHeight,
                topGapMm: Math.max(0, frontEnvelopeHeightMm - frontAHeight),
                centerMm: {
                    x: 0,
                    y: frontAHeight / 2,
                    z: aisleWidthMm / 2 + frontADepth / 2,
                },
                normalX: 1,
            },
            right: {
                rowSide: 'B',
                deviceUid: frontBItem ? frontBItem.uid : null,
                deviceCode: frontBItem ? frontBItem.code : '',
                widthMm: frontBDepth,
                heightMm: frontBHeight,
                topGapMm: Math.max(0, frontEnvelopeHeightMm - frontBHeight),
                centerMm: {
                    x: 0,
                    y: frontBHeight / 2,
                    z: -(aisleWidthMm / 2 + frontBDepth / 2),
                },
                normalX: 1,
            },
            header: {
                rowSide: 'aisle',
                widthMm: aisleWidthMm,
                heightMm: HEADER_BEAM_HEIGHT_MM,
                centerMm: {
                    x: 0,
                    y: frontEnvelopeHeightMm - HEADER_BEAM_HEIGHT_MM / 2,
                    z: 0,
                },
                normalX: 1,
            },
        },
        rear: {
            planeX: rearPlaneX,
            normalX: -1,
            envelopeHeightMm: rearEnvelopeHeightMm,
            doorClearHeightMm: rearEnvelopeHeightMm - HEADER_BEAM_HEIGHT_MM,
            heightGapMm: Math.abs(rearAHeight - rearBHeight),
            left: {
                rowSide: 'B',
                deviceUid: rearBItem ? rearBItem.uid : null,
                deviceCode: rearBItem ? rearBItem.code : '',
                widthMm: rearBDepth,
                heightMm: rearBHeight,
                topGapMm: Math.max(0, rearEnvelopeHeightMm - rearBHeight),
                centerMm: {
                    x: rearPlaneX,
                    y: rearBHeight / 2,
                    z: -(aisleWidthMm / 2 + rearBDepth / 2),
                },
                normalX: -1,
            },
            right: {
                rowSide: 'A',
                deviceUid: rearAItem ? rearAItem.uid : null,
                deviceCode: rearAItem ? rearAItem.code : '',
                widthMm: rearADepth,
                heightMm: rearAHeight,
                topGapMm: Math.max(0, rearEnvelopeHeightMm - rearAHeight),
                centerMm: {
                    x: rearPlaneX,
                    y: rearAHeight / 2,
                    z: aisleWidthMm / 2 + rearADepth / 2,
                },
                normalX: -1,
            },
            header: {
                rowSide: 'aisle',
                widthMm: aisleWidthMm,
                heightMm: HEADER_BEAM_HEIGHT_MM,
                centerMm: {
                    x: rearPlaneX,
                    y: rearEnvelopeHeightMm - HEADER_BEAM_HEIGHT_MM / 2,
                    z: 0,
                },
                normalX: -1,
            },
        },
    };

    // Detect vertical containment gaps caused by shorter cabinets in dual-row contained mode.
    const heightGaps = [];
    if (rowMode === 'double' && visibleItems.length > 0) {
        visibleItems.forEach((item) => {
            if (item.heightMm < maxDeviceHeightMm) {
                const rowItems = item.rowKey === 'A' ? rowA.items : rowB.items;
                const isFrontEnd = item.index === rowItems.length - 1;
                const isRearEnd = item.index === 0 && (!hasGap || shortRow !== item.rowKey);
                heightGaps.push({
                    uid: item.uid,
                    code: item.code,
                    rowKey: item.rowKey,
                    index: item.index,
                    actualHeightMm: item.heightMm,
                    targetHeightMm: maxDeviceHeightMm,
                    gapMm: maxDeviceHeightMm - item.heightMm,
                    isFrontEnd,
                    isRearEnd,
                    frontSlotKey: isFrontEnd ? (item.rowKey === 'A' ? 'left' : 'right') : null,
                    rearSlotKey: isRearEnd ? (item.rowKey === 'B' ? 'left' : 'right') : null,
                    boxMm: {
                        minX: item.boxMm.minX,
                        maxX: item.boxMm.maxX,
                        minY: item.heightMm,
                        maxY: maxDeviceHeightMm,
                        minZ: item.boxMm.minZ,
                        maxZ: item.boxMm.maxZ,
                    },
                });
            }
        });
    }

    const endsRaw = cfg.ends && typeof cfg.ends === 'object' ? cfg.ends : {};
    const frontRaw = endsRaw.front && typeof endsRaw.front === 'object' ? endsRaw.front : {};
    const rearRaw = endsRaw.rear && typeof endsRaw.rear === 'object' ? endsRaw.rear : {};

    const screens = {
        front: {
            left: buildScreenPlacement(frontRaw.left, endSurfaces.front.left, 'front', 'left'),
            right: buildScreenPlacement(frontRaw.right, endSurfaces.front.right, 'front', 'right'),
            header: buildScreenPlacement(frontRaw.header, endSurfaces.front.header, 'front', 'header'),
        },
        rear: {
            left: buildScreenPlacement(rearRaw.left, endSurfaces.rear.left, 'rear', 'left'),
            right: buildScreenPlacement(rearRaw.right, endSurfaces.rear.right, 'rear', 'right'),
            header: buildScreenPlacement(rearRaw.header, endSurfaces.rear.header, 'rear', 'header'),
        },
    };

    const appearance = cfg.appearance && typeof cfg.appearance === 'object' ? cfg.appearance : {};
    const frontDoorVisible = rowMode === 'double' && lengthAMm > 0 && lengthBMm > 0;
    const rearDoorVisible = rowMode === 'double' && lengthAMm > 0 && lengthBMm > 0 && !hasGap;
    const roofVisible = rowMode === 'double' && appearance.roof !== false && overlapLengthMm > 0;
    const traysVisible = appearance.trays !== false && visibleItems.length > 0;
    const labelsVisible = appearance.labels !== false;

    const stats = { it: 0, cooling: 0, power: 0, blank: 0, totalDevices: 0, activeScreens: 0 };
    visibleItems.forEach((item) => {
        if (item.type === 'it') stats.it += 1;
        else if (item.type === 'cooling') stats.cooling += 1;
        else if (item.type === 'power') stats.power += 1;
        else if (item.type === 'blank') stats.blank += 1;
    });
    stats.totalDevices = stats.it + stats.cooling + stats.power;

    ['front', 'rear'].forEach((ek) => {
        ['left', 'right', 'header'].forEach((sk) => {
            if (screens[ek][sk].active) {
                stats.activeScreens += 1;
            }
        });
    });

    // Compute visible bounding box in millimeters (used for orbit pivot & camera framing).
    let minX = -4500;
    let maxX = 0;
    let minY = 0;
    let maxY = structureHeightMm;
    let minZ = -1740;
    let maxZ = 1740;

    if (visibleItems.length > 0) {
        minX = Math.min(...visibleItems.map((it) => it.boxMm.minX));
        maxX = Math.max(...visibleItems.map((it) => it.boxMm.maxX));
        minY = 0;
        maxY = Math.max(
            ...visibleItems.map((it) => it.boxMm.maxY),
            traysVisible ? structureHeightMm + 180 : structureHeightMm
        );
        minZ = Math.min(...visibleItems.map((it) => it.boxMm.minZ));
        maxZ = Math.max(...visibleItems.map((it) => it.boxMm.maxZ));
    }

    const sizeMm = {
        x: Math.max(600, maxX - minX),
        y: Math.max(600, maxY - minY),
        z: Math.max(600, maxZ - minZ),
    };
    const centerMm = {
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        z: (minZ + maxZ) / 2,
    };
    const radiusMm = Math.hypot(sizeMm.x, sizeMm.y, sizeMm.z) / 2;
    // Include architectural plinth step (+300 mm total in X/Z, +82 mm below Y=0) & end-door bezel depth
    // so narrow aspect ratios (e.g. 360x800) frame the complete base and top without horizontal clipping.
    const visualEnvelopeRadiusMm = Math.hypot(sizeMm.x + 320, sizeMm.y + 160, sizeMm.z + 320) / 2;

    return {
        rowMode,
        aisleWidthMm,
        structureHeightMm,
        maxHeightMm: structureHeightMm,
        rows: {
            A: rowA,
            B: rowB,
        },
        visibleItems,
        allByUid,
        neighborsByUid,
        lengthAMm,
        lengthBMm,
        maxLengthMm,
        overlapLengthMm,
        gap: {
            hasGap,
            gapMm,
            shortRow,
            end: hasGap ? 'rear' : null,
            rangeX: gapRangeX,
        },
        heightGaps,
        visibility: {
            frontDoor: frontDoorVisible,
            rearDoor: rearDoorVisible,
            roof: roofVisible,
            trays: traysVisible,
            labels: labelsVisible,
        },
        endSurfaces,
        screens,
        stats,
        boundsMm: {
            minX,
            maxX,
            minY,
            maxY,
            minZ,
            maxZ,
            size: sizeMm,
            center: centerMm,
            radius: radiusMm,
            visualRadius: visualEnvelopeRadiusMm,
        },
    };
};
