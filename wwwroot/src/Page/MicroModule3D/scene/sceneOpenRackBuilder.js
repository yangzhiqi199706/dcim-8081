import { clampNumber } from '../controls';
import {
    DEG_TO_RAD,
    MM_TO_M,
    createNameplateTexture,
    createRackAssetFaceplateTexture,
    createURailScaleTexture,
    disposeObjectTree,
} from './sceneTexturesAndDispose';

export const DOOR_MAX_OPEN_RAD = 1.88;
export const ASSET_PULL_OUT_M = 0.125;

export const getNowMs = () => (
    typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now()
);

export const easeOutCubic = (tVal) => {
    const clamped = clampNumber(tVal, 0, 1);
    return 1 - Math.pow(1 - clamped, 3);
};

export const shortestAngleDeltaDeg = (fromDeg, toDeg) => (
    ((((toDeg - fromDeg) % 360) + 540) % 360) - 180
);

export const createSceneOpenRackController = (s, deps) => {
    const { acquireDynamicTexture } = deps;

    const setClosedRackVisualsVisible = (uid, visible) => {
        if (!uid) return;
        const closed = s.deviceClosedVisualsByUid.get(uid);
        if (!closed) return;
        if (closed.bodyMesh) closed.bodyMesh.visible = visible;
        if (closed.edgeLines) closed.edgeLines.visible = visible;
        const showLabels = visible && Boolean(s.currentLayout && s.currentLayout.visibility.labels);
        if (closed.frontPlate) closed.frontPlate.visible = showLabels;
        if (closed.backPlate) closed.backPlate.visible = showLabels;
    };

    const clearOpenRackVisuals = () => {
        if (s.openRackUid) {
            setClosedRackVisualsVisible(s.openRackUid, true);
        }
        s.openRackUid = null;
        s.openRackDoorPivots = null;
        s.openRackAssetEntries = [];
        s.openRackRaycastObjects = [];
        s.doorOpenProgress = 0;
        s.doorAnim = null;
        if (s.openRackGroup) {
            disposeObjectTree(s.openRackGroup, []);
            while (s.openRackGroup.children.length > 0) {
                s.openRackGroup.remove(s.openRackGroup.children[0]);
            }
        }
    };

    const applyDoorProgressToOpenRack = () => {
        if (!s.openRackDoorPivots) return;
        const angle = easeOutCubic(s.doorOpenProgress) * DOOR_MAX_OPEN_RAD;
        if (s.openRackDoorPivots.front) {
            s.openRackDoorPivots.front.rotation.y = -angle;
        }
        if (s.openRackDoorPivots.rear) {
            s.openRackDoorPivots.rear.rotation.y = -angle;
        }
    };

    const applyAssetPullToOpenRack = () => {
        if (!s.openRackAssetEntries.length || !s.openRackUid || !s.currentLayout) return;
        const item = s.currentLayout.allByUid[s.openRackUid];
        if (!item) return;
        const rackCenterZ = item.centerMm.z * MM_TO_M;
        const camZSign = s.activeCamera && s.activeCamera.position.z < rackCenterZ ? -1 : 1;
        s.openRackAssetEntries.forEach((entry) => {
            const rawP = s.assetPullProgressById.get(entry.assetId) || 0;
            const pullDist = easeOutCubic(rawP) * ASSET_PULL_OUT_M;
            entry.group.position.z = entry.baseZ + camZSign * pullDist;
        });
    };

    const rebuildOpenRackGeometry = (uid) => {
        if (!s.THREE || !s.openRackGroup || !s.currentLayout) return;
        const THREE = s.THREE;
        const openRackGroup = s.openRackGroup;
        const currentLayout = s.currentLayout;

        disposeObjectTree(openRackGroup, []);
        while (openRackGroup.children.length > 0) {
            openRackGroup.remove(openRackGroup.children[0]);
        }
        s.openRackRaycastObjects = [];
        s.openRackDoorPivots = null;
        s.openRackAssetEntries = [];

        const item = uid && currentLayout.allByUid[uid];
        if (!item || !item.visible || item.type !== 'it') return;

        setClosedRackVisualsVisible(uid, false);

        const w = item.widthMm * MM_TO_M;
        const h = item.heightMm * MM_TO_M;
        const d = item.depthMm * MM_TO_M;
        const cx = item.centerMm.x * MM_TO_M;
        const cy = item.centerMm.y * MM_TO_M;
        const cz = item.centerMm.z * MM_TO_M;
        const minY = item.boxMm.minY * MM_TO_M;
        const maxY = item.boxMm.maxY * MM_TO_M;

        const wallT = Math.min(0.024, w * 0.06);
        const topT = 0.036;
        const botT = 0.044;
        const innerW = Math.max(0.08, w - wallT * 2);
        const innerH = Math.max(0.2, h - topT - botT);

        const makeMat = (opts) => (
            s.isSoftwareWebGL
                ? new THREE.MeshLambertMaterial({
                    color: opts.color,
                    map: opts.map || null,
                    transparent: Boolean(opts.transparent),
                    opacity: opts.opacity !== undefined ? opts.opacity : 1,
                })
                : new THREE.MeshStandardMaterial(opts)
        );

        const shellMat = makeMat({
            color: 0x1a2536,
            roughness: 0.52,
            metalness: 0.34,
        });
        const cavityMat = makeMat({
            color: 0x0b121e,
            roughness: 0.72,
            metalness: 0.22,
        });
        const railMat = makeMat({
            color: 0x334155,
            roughness: 0.42,
            metalness: 0.55,
        });

        const shellUserData = {
            kind: 'device',
            uid: item.uid,
            code: item.code,
            rowKey: item.rowKey,
            type: 'it',
            part: 'openRackShell',
        };

        const addShellPart = (geo, px, py, pz, mat = shellMat) => {
            const m = new THREE.Mesh(geo, mat);
            m.position.set(px, py, pz);
            m.userData = shellUserData;
            openRackGroup.add(m);
            s.openRackRaycastObjects.push(m);
            return m;
        };

        // Stationary outer walls keep identical AABB to closed rack body so projectedBounds never shifts
        addShellPart(new THREE.BoxGeometry(wallT, h, d), cx - w / 2 + wallT / 2, cy, cz);
        addShellPart(new THREE.BoxGeometry(wallT, h, d), cx + w / 2 - wallT / 2, cy, cz);
        addShellPart(new THREE.BoxGeometry(w, topT, d), cx, maxY - topT / 2, cz);
        addShellPart(new THREE.BoxGeometry(w, botT, d), cx, minY + botT / 2, cz);
        // Dark interior mounting backplane at center Z blocks empty-slot clicks from piercing through rack
        addShellPart(new THREE.BoxGeometry(innerW, innerH, 0.022), cx, cy, cz, cavityMat);

        // Outer frame wireframe
        const frameEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(Math.max(0.05, w - 0.004), h, d));
        const frameLine = new THREE.LineSegments(
            frameEdges,
            new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
        );
        frameLine.position.set(cx, cy, cz);
        frameLine.userData = { kind: 'decor', excludeFromBounds: true };
        openRackGroup.add(frameLine);

        const liveEntry = s.currentTelemetry && s.currentTelemetry.byUid
            ? s.currentTelemetry.byUid[uid] || null
            : null;
        const totalU = Math.max(
            4,
            Number((liveEntry && liveEntry.totalU) || item.uCapacity || 42)
        );
        const uBayBottomY = minY + botT + 0.032;
        const uBayTopY = maxY - topT - 0.058;
        const uBayH = Math.max(0.35, uBayTopY - uBayBottomY);
        const uBayCenterY = (uBayBottomY + uBayTopY) * 0.5;

        // 4 vertical 19-inch EIA mounting U-rails + U-number scale strips
        const railXOff = Math.max(0.03, w / 2 - wallT - 0.016);
        const railZOff = Math.max(0.04, d / 2 - 0.046);
        const railGeo = new THREE.BoxGeometry(0.022, uBayH, 0.022);
        [-1, 1].forEach((xSign) => {
            [-1, 1].forEach((zSign) => {
                const railMesh = new THREE.Mesh(railGeo, railMat);
                railMesh.position.set(cx + xSign * railXOff, uBayCenterY, cz + zSign * railZOff);
                railMesh.userData = { kind: 'decor', excludeFromBounds: true };
                openRackGroup.add(railMesh);
            });
        });

        const uScaleTex = acquireDynamicTexture(`u-rail:${totalU}`, () => createURailScaleTexture(THREE, totalU));
        if (uScaleTex) {
            const scaleMat = new THREE.MeshBasicMaterial({ map: uScaleTex, side: THREE.FrontSide });
            const scaleFront = new THREE.Mesh(new THREE.PlaneGeometry(0.032, uBayH), scaleMat);
            scaleFront.position.set(cx - railXOff + 0.004, uBayCenterY, cz + railZOff + 0.013);
            scaleFront.userData = { kind: 'decor', excludeFromBounds: true };
            openRackGroup.add(scaleFront);

            const scaleRear = new THREE.Mesh(new THREE.PlaneGeometry(0.032, uBayH), scaleMat);
            scaleRear.rotation.y = Math.PI;
            scaleRear.position.set(cx + railXOff - 0.004, uBayCenterY, cz - railZOff - 0.013);
            scaleRear.userData = { kind: 'decor', excludeFromBounds: true };
            openRackGroup.add(scaleRear);
        }

        // Interior ambient LED strips tinted with VIBuilder v2 capacity color
        const ledColorHex = (liveEntry && liveEntry.rateColor) || '#38bdf8';
        const ledMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(ledColorHex),
            transparent: true,
            opacity: 0.9,
        });
        const ledGeo = new THREE.BoxGeometry(0.008, uBayH, 0.010);
        [-1, 1].forEach((xSign) => {
            [-1, 1].forEach((zSign) => {
                const ledStrip = new THREE.Mesh(ledGeo, ledMat);
                ledStrip.position.set(
                    cx + xSign * (w / 2 - wallT - 0.005),
                    uBayCenterY,
                    cz + zSign * (d / 2 - 0.022)
                );
                ledStrip.userData = { kind: 'decor', excludeFromBounds: true };
                openRackGroup.add(ledStrip);
            });
        });

        // 3D Installed Rack-Mounted Equipment Chassis at exact 1U..totalU positions
        const installedAssets = liveEntry && liveEntry.kind === 'asset' && Array.isArray(liveEntry.assets)
            ? liveEntry.assets
            : [];
        if (installedAssets.length > 0) {
            const unitH = uBayH / totalU;
            const chassisW = Math.max(0.08, innerW - 0.044);
            const chassisD = Math.max(0.14, d - 0.088);
            const chassisSideMat = makeMat({
                color: 0x243247,
                roughness: 0.44,
                metalness: 0.45,
            });
            const chassisTopMat = makeMat({
                color: 0x334155,
                roughness: 0.38,
                metalness: 0.5,
            });

            installedAssets.forEach((asset) => {
                if (!asset || !asset.id) return;
                const assetIdStr = String(asset.id);
                const isAssetSel = s.selectedAssetId !== null && String(s.selectedAssetId) === assetIdStr;
                const uStart = clampNumber(Number(asset.uStart) || 1, 1, totalU);
                const uEnd = clampNumber(Number(asset.uEnd) || uStart, uStart, totalU);
                const uSpan = Math.max(1, uEnd - uStart + 1);
                const chassisH = Math.max(0.024, uSpan * unitH - 0.005);
                const chassisY = uBayBottomY + (uStart - 1 + uSpan * 0.5) * unitH;

                const faceCacheKey = `rack-asset:${assetIdStr}:${asset.uRange}:${asset.name}:${asset.model || ''}:${isAssetSel ? 1 : 0}`;
                const faceTex = acquireDynamicTexture(
                    faceCacheKey,
                    () => createRackAssetFaceplateTexture(THREE, asset, isAssetSel)
                );
                const faceMat = makeMat({
                    color: 0xffffff,
                    map: faceTex,
                    roughness: 0.35,
                    metalness: 0.25,
                });

                const assetGroup = new THREE.Group();
                assetGroup.position.set(cx, chassisY, cz);

                const chassisGeo = new THREE.BoxGeometry(chassisW, chassisH, chassisD);
                const chassisMesh = new THREE.Mesh(
                    chassisGeo,
                    [chassisSideMat, chassisSideMat, chassisTopMat, chassisSideMat, faceMat, faceMat]
                );
                chassisMesh.userData = {
                    kind: 'device',
                    subKind: 'rackAsset',
                    uid: item.uid,
                    assetId: assetIdStr,
                    assetName: asset.name,
                    uRange: asset.uRange,
                    rowKey: item.rowKey,
                    type: 'it',
                    excludeFromBounds: true,
                };
                assetGroup.add(chassisMesh);
                s.openRackRaycastObjects.push(chassisMesh);

                const outlineGeo = new THREE.EdgesGeometry(
                    new THREE.BoxGeometry(chassisW + 0.008, chassisH + 0.006, chassisD + 0.008)
                );
                const outlineMat = new THREE.LineBasicMaterial({
                    color: isAssetSel ? 0xf59e0b : 0x38bdf8,
                    transparent: true,
                    opacity: isAssetSel ? 0.98 : 0.36,
                });
                const outlineSegs = new THREE.LineSegments(outlineGeo, outlineMat);
                outlineSegs.userData = { kind: 'decor', excludeFromBounds: true };
                assetGroup.add(outlineSegs);

                openRackGroup.add(assetGroup);
                s.openRackAssetEntries.push({
                    assetId: assetIdStr,
                    group: assetGroup,
                    baseZ: cz,
                    isSelected: isAssetSel,
                });
            });
        }

        // Hinged Perforated Front (+Z) & Rear (-Z) Doors with Cabinet Nameplate
        const doorW = Math.max(0.06, w - 0.014);
        const doorH = Math.max(0.15, h - 0.016);
        const doorThick = 0.018;
        const swingDoorSideMat = makeMat({
            color: 0x1e293b,
            roughness: 0.45,
            metalness: 0.35,
        });
        const swingDoorFaceMat = makeMat({
            color: 0xffffff,
            map: (s.sharedTextures && s.sharedTextures.itSwingDoor) || (s.sharedTextures && s.sharedTextures.itDoor),
            transparent: true,
            opacity: 0.95,
            roughness: 0.4,
            metalness: 0.25,
        });
        const doorMaterials = [
            swingDoorSideMat,
            swingDoorSideMat,
            swingDoorSideMat,
            swingDoorSideMat,
            swingDoorFaceMat,
            swingDoorFaceMat,
        ];
        const doorUserData = {
            kind: 'device',
            uid: item.uid,
            code: item.code,
            rowKey: item.rowKey,
            type: 'it',
            part: 'swingDoor',
            excludeFromBounds: true,
        };

        const labelTex = item.code
            ? acquireDynamicTexture(`label:${item.type}:${item.code}`, () => createNameplateTexture(THREE, item.code, item.type))
            : null;
        const labelW = Math.min(w * 0.84, 0.36);
        const labelH = labelW * 0.29;

        const frontPivot = new THREE.Group();
        frontPivot.position.set(cx - w / 2 + 0.008, cy, cz + d / 2 + 0.008);
        const frontDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, doorThick), doorMaterials);
        frontDoorLeaf.position.set(doorW / 2, 0, 0);
        frontDoorLeaf.userData = doorUserData;
        frontPivot.add(frontDoorLeaf);
        s.openRackRaycastObjects.push(frontDoorLeaf);

        if (labelTex && currentLayout.visibility.labels) {
            const fpLabel = new THREE.Mesh(
                new THREE.PlaneGeometry(labelW, labelH),
                new THREE.MeshBasicMaterial({ map: labelTex, side: THREE.DoubleSide })
            );
            fpLabel.position.set(doorW / 2, h / 2 - 0.09, doorThick / 2 + 0.004);
            fpLabel.userData = doorUserData;
            frontPivot.add(fpLabel);
            s.openRackRaycastObjects.push(fpLabel);
        }
        openRackGroup.add(frontPivot);

        const rearPivot = new THREE.Group();
        rearPivot.position.set(cx + w / 2 - 0.008, cy, cz - d / 2 - 0.008);
        const rearDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, doorThick), doorMaterials);
        rearDoorLeaf.rotation.y = Math.PI;
        rearDoorLeaf.position.set(-doorW / 2, 0, 0);
        rearDoorLeaf.userData = doorUserData;
        rearPivot.add(rearDoorLeaf);
        s.openRackRaycastObjects.push(rearDoorLeaf);

        if (labelTex && currentLayout.visibility.labels) {
            const rpLabel = new THREE.Mesh(
                new THREE.PlaneGeometry(labelW, labelH),
                new THREE.MeshBasicMaterial({ map: labelTex, side: THREE.DoubleSide })
            );
            rpLabel.rotation.y = Math.PI;
            rpLabel.position.set(-doorW / 2, h / 2 - 0.09, -doorThick / 2 - 0.004);
            rpLabel.userData = doorUserData;
            rearPivot.add(rpLabel);
            s.openRackRaycastObjects.push(rpLabel);
        }
        openRackGroup.add(rearPivot);

        s.openRackDoorPivots = {
            front: frontPivot,
            rear: rearPivot,
        };

        applyDoorProgressToOpenRack();
        applyAssetPullToOpenRack();
    };

    const startInspectionCameraTween = (targetRackItem) => {
        if (!s.enableRackInspection || s.viewMode !== 'orbit' || !s.currentLayout) return;
        const now = getNowMs();
        if (targetRackItem) {
            if (!s.savedPreRackCamera) {
                s.savedPreRackCamera = {
                    azimuthDeg: s.azimuthDeg,
                    elevationDeg: s.elevationDeg,
                    zoom: s.zoom,
                };
            }
            const isRowB = s.currentLayout.rowMode === 'double' && targetRackItem.rowKey === 'B';
            const targetAz = isRowB ? 200 : 20;
            const isSide = s.cockpitLayoutMode === 'sidePanels';
            const isTopOnly = s.cockpitLayoutMode === 'topOnly';
            const targetEl = isSide ? 18 : (isTopOnly ? 17 : 15);
            const targetZoom = isSide ? 1.16 : (isTopOnly ? 1.45 : 2.42);
            const azRad = targetAz * DEG_TO_RAD;
            const rightShiftM = isSide ? 0 : (isTopOnly ? (s.viewportW >= 560 ? 0.22 : 0) : (s.viewportW >= 560 ? 0.46 : 0));
            const offsetScale = isSide ? 0.25 : (isTopOnly ? 0.45 : 1);
            const bounds = s.currentLayout.boundsMm;
            const targetOffset = {
                x: (targetRackItem.centerMm.x - bounds.center.x) * MM_TO_M * offsetScale + Math.cos(azRad) * rightShiftM,
                y: (targetRackItem.centerMm.y - bounds.center.y) * MM_TO_M * offsetScale,
                z: (targetRackItem.centerMm.z - bounds.center.z) * MM_TO_M * offsetScale - Math.sin(azRad) * rightShiftM,
            };
            s.camTween = {
                fromAz: s.azimuthDeg,
                deltaAz: shortestAngleDeltaDeg(s.azimuthDeg, targetAz),
                fromEl: s.elevationDeg,
                toEl: targetEl,
                fromZoom: s.zoom,
                toZoom: targetZoom,
                fromOffset: { ...s.focusOffsetM },
                toOffset: targetOffset,
                startMs: now,
                durationMs: 460,
            };
        } else if (s.savedPreRackCamera) {
            const restore = s.savedPreRackCamera;
            s.savedPreRackCamera = null;
            s.camTween = {
                fromAz: s.azimuthDeg,
                deltaAz: shortestAngleDeltaDeg(s.azimuthDeg, restore.azimuthDeg),
                fromEl: s.elevationDeg,
                toEl: restore.elevationDeg,
                fromZoom: s.zoom,
                toZoom: restore.zoom,
                fromOffset: { ...s.focusOffsetM },
                toOffset: { x: 0, y: 0, z: 0 },
                startMs: now,
                durationMs: 400,
            };
        }
    };

    const syncOpenRackSelection = ({ animate = true, adjustCamera = true } = {}) => {
        if (!s.THREE || !s.openRackGroup || !s.currentLayout) return;
        const targetItem = s.selectedUid && s.currentLayout.allByUid[s.selectedUid] && s.currentLayout.allByUid[s.selectedUid].visible
            ? s.currentLayout.allByUid[s.selectedUid]
            : null;
        const desiredRackUid = targetItem && targetItem.type === 'it' ? targetItem.uid : null;
        const now = getNowMs();

        if (desiredRackUid) {
            if (s.openRackUid !== desiredRackUid) {
                if (s.openRackUid) {
                    setClosedRackVisualsVisible(s.openRackUid, true);
                }
                s.openRackUid = desiredRackUid;
                s.selectedAssetId = null;
                s.assetPullProgressById.clear();
                s.pullAnim = null;
                s.doorOpenProgress = animate ? 0 : 1;
                rebuildOpenRackGeometry(s.openRackUid);
                s.doorAnim = animate
                    ? { from: 0, to: 1, startMs: now, durationMs: 440 }
                    : null;
            } else if (s.doorAnim && s.doorAnim.to === 0) {
                s.doorAnim = {
                    from: s.doorOpenProgress,
                    to: 1,
                    startMs: now,
                    durationMs: 360,
                };
            }
            if (adjustCamera) {
                startInspectionCameraTween(targetItem);
            }
        } else {
            s.selectedAssetId = null;
            s.assetPullProgressById.clear();
            s.pullAnim = null;
            if (s.openRackUid) {
                if (animate && s.doorOpenProgress > 0.02) {
                    s.doorAnim = {
                        from: s.doorOpenProgress,
                        to: 0,
                        startMs: now,
                        durationMs: 340,
                    };
                } else {
                    clearOpenRackVisuals();
                }
            }
            if (adjustCamera) {
                startInspectionCameraTween(null);
            }
        }
    };

    return {
        setClosedRackVisualsVisible,
        clearOpenRackVisuals,
        applyDoorProgressToOpenRack,
        applyAssetPullToOpenRack,
        rebuildOpenRackGeometry,
        startInspectionCameraTween,
        syncOpenRackSelection,
    };
};
