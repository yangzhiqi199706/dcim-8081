import {
    MM_TO_M,
    createContactShadowTexture,
    createHeaderStripTexture,
    createNameplateTexture,
    createSideScreenTexture,
} from './sceneTexturesAndDispose';

export const populateMicroModuleStructure = (s, deps) => {
    const {
        acquireDynamicTexture,
        acquireSlotDynamicTexture,
        requestLoop,
    } = deps;
    const THREE = s.THREE;
    const currentLayout = s.currentLayout;
    const currentConfig = s.currentConfig;
    const modelRoot = s.modelRoot;
    const roofGroup = s.roofGroup;
    const traysGroup = s.traysGroup;
    const labelsGroup = s.labelsGroup;

    // 1. Raised architectural base plinth + soft contact shadow
    const b = currentLayout.boundsMm;
    const plinthW = (b.maxX - b.minX) * MM_TO_M + 0.22;
    const plinthD = (b.maxZ - b.minZ) * MM_TO_M + 0.22;

    if (!s.contactShadowTexture) {
        s.contactShadowTexture = createContactShadowTexture(THREE);
    }
    if (s.contactShadowTexture) {
        const shadowGeo = new THREE.PlaneGeometry(plinthW + 0.72, plinthD + 0.72);
        const shadowMat = new THREE.MeshBasicMaterial({
            map: s.contactShadowTexture,
            transparent: true,
            depthWrite: false,
        });
        const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
        shadowMesh.rotation.x = -Math.PI / 2;
        shadowMesh.position.set(b.center.x * MM_TO_M, -0.080, b.center.z * MM_TO_M);
        shadowMesh.userData = { kind: 'decor', part: 'contactShadow', excludeFromBounds: true };
        modelRoot.add(shadowMesh);
    }

    const plinthMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.45,
        metalness: 0.25,
    });
    const plinthTrimMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.4,
        metalness: 0.35,
    });
    const plinthGeo = new THREE.BoxGeometry(plinthW, 0.076, plinthD);
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.position.set(b.center.x * MM_TO_M, -0.038, b.center.z * MM_TO_M);
    plinthMesh.userData = { kind: 'occluder', part: 'plinth' };
    modelRoot.add(plinthMesh);
    s.raycastObjects.push(plinthMesh);

    const plinthStepGeo = new THREE.BoxGeometry(plinthW + 0.08, 0.022, plinthD + 0.08);
    const plinthStep = new THREE.Mesh(plinthStepGeo, plinthTrimMat);
    plinthStep.position.set(b.center.x * MM_TO_M, -0.07, b.center.z * MM_TO_M);
    plinthStep.userData = { kind: 'occluder', part: 'plinthStep' };
    modelRoot.add(plinthStep);
    s.raycastObjects.push(plinthStep);

    // 2. Devices in Row A & Row B
    const getDoorTex = (type) => {
        if (type === 'cooling') return s.sharedTextures.coolingDoor;
        if (type === 'power') return s.sharedTextures.powerDoor;
        if (type === 'blank') return s.sharedTextures.blankDoor;
        return s.sharedTextures.itDoor;
    };
    const sideColorByType = {
        it: 0x1e293b,
        cooling: 0x223346,
        power: 0x263547,
        blank: 0x475569,
    };
    const geoPool = new Map();
    const edgeGeoPool = new Map();
    const matPool = new Map();
    const edgeMatPool = new Map();

    const createSurfaceMat = (opts) => (
        s.isSoftwareWebGL
            ? new THREE.MeshLambertMaterial({ color: opts.color, map: opts.map || null })
            : new THREE.MeshStandardMaterial(opts)
    );

    currentLayout.visibleItems.forEach((item) => {
        const w = item.widthMm * MM_TO_M;
        const h = item.heightMm * MM_TO_M;
        const d = item.depthMm * MM_TO_M;
        const cx = item.centerMm.x * MM_TO_M;
        const cy = item.centerMm.y * MM_TO_M;
        const cz = item.centerMm.z * MM_TO_M;

        const geoKey = `${item.widthMm}x${item.heightMm}x${item.depthMm}`;
        let bodyGeo = geoPool.get(geoKey);
        let edgeGeo = edgeGeoPool.get(geoKey);
        if (!bodyGeo) {
            bodyGeo = new THREE.BoxGeometry(Math.max(0.05, w - 0.004), h, d);
            edgeGeo = new THREE.EdgesGeometry(bodyGeo);
            geoPool.set(geoKey, bodyGeo);
            edgeGeoPool.set(geoKey, edgeGeo);
        }

        const matKey = `${item.rowKey}:${item.type}`;
        let materials = matPool.get(matKey);
        if (!materials) {
            const sideMat = createSurfaceMat({
                color: sideColorByType[item.type] || 0x1e293b,
                roughness: 0.55,
                metalness: 0.3,
            });
            const topMat = createSurfaceMat({
                color: item.type === 'blank' ? 0x475569 : 0x283649,
                roughness: 0.5,
                metalness: 0.32,
            });
            const doorMat = createSurfaceMat({
                color: 0xffffff,
                map: getDoorTex(item.type),
                roughness: 0.42,
                metalness: 0.24,
            });
            // BoxGeometry material order: [+X, -X, +Y, -Y, +Z, -Z]
            materials = [sideMat, sideMat, topMat, sideMat, doorMat, doorMat];
            matPool.set(matKey, materials);
        }

        const mesh = new THREE.Mesh(bodyGeo, materials);
        mesh.position.set(cx, cy, cz);
        mesh.userData = {
            kind: 'device',
            uid: item.uid,
            code: item.code,
            rowKey: item.rowKey,
            type: item.type,
        };
        modelRoot.add(mesh);
        s.raycastObjects.push(mesh);
        s.rowVisualBuckets[item.rowKey].push({ mesh, isLine: false });

        let edgeMat = edgeMatPool.get(matKey);
        if (!edgeMat) {
            edgeMat = new THREE.LineBasicMaterial({
                color: item.type === 'cooling' ? 0x38bdf8 : 0x475569,
                transparent: true,
                opacity: item.type === 'cooling' ? 0.42 : 0.35,
            });
            edgeMatPool.set(matKey, edgeMat);
        }
        const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
        edgeLines.position.set(cx, cy, cz);
        modelRoot.add(edgeLines);
        s.rowVisualBuckets[item.rowKey].push({
            mesh: edgeLines,
            material: edgeMat,
            baseOpacity: item.type === 'cooling' ? 0.42 : 0.35,
            isLine: true,
        });

        let frontPlateRef = null;
        let backPlateRef = null;

        // Nameplate labels on outer face, inner aisle face, and top roof (for crisp Top View)
        if (item.code) {
            const labelCacheKey = `label:${item.type}:${item.code}`;
            const labelTex = acquireDynamicTexture(labelCacheKey, () => createNameplateTexture(THREE, item.code, item.type));
            if (labelTex) {
                const labelW = Math.min(w * 0.84, 0.36);
                const labelH = labelW * 0.29;
                const labelMat = new THREE.MeshBasicMaterial({
                    map: labelTex,
                    side: THREE.FrontSide,
                });
                const plateUserData = {
                    kind: 'device',
                    uid: item.uid,
                    code: item.code,
                    rowKey: item.rowKey,
                    type: item.type,
                    isLabel: true,
                    group: 'labels',
                };

                const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(labelW, labelH), labelMat);
                frontPlate.position.set(cx, item.boxMm.maxY * MM_TO_M - 0.09, cz + d / 2 + 0.004);
                frontPlate.userData = plateUserData;
                labelsGroup.add(frontPlate);
                s.raycastObjects.push(frontPlate);
                s.rowVisualBuckets[item.rowKey].push({
                    mesh: frontPlate,
                    isLabel: true,
                    uid: item.uid,
                    hideWhenRackOpen: true,
                });
                frontPlateRef = frontPlate;

                const backPlate = new THREE.Mesh(new THREE.PlaneGeometry(labelW, labelH), labelMat);
                backPlate.rotation.y = Math.PI;
                backPlate.position.set(cx, item.boxMm.maxY * MM_TO_M - 0.09, cz - d / 2 - 0.004);
                backPlate.userData = plateUserData;
                labelsGroup.add(backPlate);
                s.raycastObjects.push(backPlate);
                s.rowVisualBuckets[item.rowKey].push({
                    mesh: backPlate,
                    isLabel: true,
                    uid: item.uid,
                    hideWhenRackOpen: true,
                });
                backPlateRef = backPlate;

                const topLabelW = Math.min(w * 0.88, 0.46);
                const topLabelH = topLabelW * 0.30;
                const topPlate = new THREE.Mesh(new THREE.PlaneGeometry(topLabelW, topLabelH), labelMat);
                topPlate.rotation.x = -Math.PI / 2;
                topPlate.position.set(cx, item.boxMm.maxY * MM_TO_M + 0.006, cz);
                topPlate.userData = plateUserData;
                labelsGroup.add(topPlate);
                s.raycastObjects.push(topPlate);
                s.rowVisualBuckets[item.rowKey].push({ mesh: topPlate, isLabel: true });
            }
        }

        if (item.type === 'it') {
            s.deviceClosedVisualsByUid.set(item.uid, {
                bodyMesh: mesh,
                edgeLines,
                frontPlate: frontPlateRef,
                backPlate: backPlateRef,
            });
        }
    });

    // 3. Rear length-gap & vertical height-gap indicators
    if (currentLayout.gap.hasGap && currentLayout.gap.rangeX) {
        const [gx0, gx1] = currentLayout.gap.rangeX;
        const gapW = (gx1 - gx0) * MM_TO_M;
        const gapSide = currentLayout.gap.shortRow === 'A' ? 1 : -1;
        const gapZ = gapSide * (currentLayout.aisleWidthMm / 2 + 550) * MM_TO_M;
        const gapBox = new THREE.BoxGeometry(gapW, currentLayout.structureHeightMm * MM_TO_M, 1.1);
        const gapEdges = new THREE.EdgesGeometry(gapBox);
        gapBox.dispose();
        const gapLine = new THREE.LineSegments(
            gapEdges,
            new THREE.LineBasicMaterial({ color: 0xf59e0b })
        );
        gapLine.position.set(((gx0 + gx1) / 2) * MM_TO_M, (currentLayout.structureHeightMm / 2) * MM_TO_M, gapZ);
        modelRoot.add(gapLine);
    }

    if (Array.isArray(currentLayout.heightGaps) && currentLayout.heightGaps.length > 0) {
        currentLayout.heightGaps.forEach((hg) => {
            const bx = hg.boxMm;
            const gw = Math.max(0.05, (bx.maxX - bx.minX) * MM_TO_M);
            const gh = Math.max(0.02, (bx.maxY - bx.minY) * MM_TO_M);
            const gd = Math.max(0.05, (bx.maxZ - bx.minZ) * MM_TO_M);
            const hgGeo = new THREE.BoxGeometry(gw, gh, gd);
            const hgEdges = new THREE.EdgesGeometry(hgGeo);
            hgGeo.dispose();
            const hgMat = new THREE.LineBasicMaterial({
                color: 0xf59e0b,
                transparent: true,
                opacity: 0.85,
            });
            const hgLine = new THREE.LineSegments(hgEdges, hgMat);
            hgLine.position.set(
                ((bx.minX + bx.maxX) * 0.5) * MM_TO_M,
                ((bx.minY + bx.maxY) * 0.5) * MM_TO_M,
                ((bx.minZ + bx.maxZ) * 0.5) * MM_TO_M
            );
            modelRoot.add(hgLine);
            s.rowVisualBuckets[hg.rowKey].push({
                mesh: hgLine,
                material: hgMat,
                baseOpacity: 0.85,
                isLine: true,
            });
        });
    }

    // 4. End Doors & 6 Independent Screen Slots
    const registerEndOpaqueMesh = (endKey, mesh, part) => {
        mesh.userData = { kind: 'occluder', endKey, part };
        modelRoot.add(mesh);
        s.raycastObjects.push(mesh);
        s.endVisualBuckets[endKey].push({ mesh, isLine: false });
    };

    const buildEndDoorAssembly = (endKey) => {
        const surf = currentLayout.endSurfaces[endKey];
        const normalX = surf.normalX; // +1 front, -1 rear
        const frameThicknessM = 0.064;
        const doorPlaneX = surf.planeX * MM_TO_M + normalX * (frameThicknessM / 2);

        const panelMat = createSurfaceMat({
            color: 0x223042,
            roughness: 0.46,
            metalness: 0.32,
        });
        const frameMat = createSurfaceMat({
            color: 0x182332,
            roughness: 0.4,
            metalness: 0.4,
        });
        const glassMat = new THREE.MeshPhysicalMaterial({
            color: 0xbae6fd,
            transparent: true,
            opacity: 0.26,
            roughness: 0.12,
            metalness: 0.05,
            depthWrite: false,
        });
        const handleMat = createSurfaceMat({
            color: 0xe2e8f0,
            roughness: 0.25,
            metalness: 0.75,
        });

        ['left', 'right'].forEach((sideKey) => {
            const sSide = surf[sideKey];
            const pw = sSide.widthMm * MM_TO_M;
            const ph = sSide.heightMm * MM_TO_M;
            const panelGeo = new THREE.BoxGeometry(frameThicknessM, ph, pw);
            const panelMesh = new THREE.Mesh(panelGeo, panelMat);
            panelMesh.position.set(doorPlaneX, sSide.centerMm.y * MM_TO_M, sSide.centerMm.z * MM_TO_M);
            registerEndOpaqueMesh(endKey, panelMesh, `sidePanel:${sideKey}`);

            const pEdges = new THREE.EdgesGeometry(panelGeo);
            const pLineMat = new THREE.LineBasicMaterial({ color: 0x3b4f68, transparent: true, opacity: 0.5 });
            const pLine = new THREE.LineSegments(pEdges, pLineMat);
            pLine.position.copy(panelMesh.position);
            modelRoot.add(pLine);
            s.endVisualBuckets[endKey].push({
                mesh: pLine,
                material: pLineMat,
                baseOpacity: 0.5,
                isLine: true,
            });
        });

        // Solid metallic top header lintel beam (preserved even when header screen is 'none')
        const hSurf = surf.header;
        const beamGeo = new THREE.BoxGeometry(
            frameThicknessM + 0.012,
            hSurf.heightMm * MM_TO_M,
            hSurf.widthMm * MM_TO_M
        );
        const beamMesh = new THREE.Mesh(beamGeo, frameMat);
        beamMesh.position.set(doorPlaneX, hSurf.centerMm.y * MM_TO_M, 0);
        registerEndOpaqueMesh(endKey, beamMesh, 'headerBeam');

        // Central double framed glass doors below header lintel
        const doorH = surf.doorClearHeightMm * MM_TO_M;
        const halfAisle = (currentLayout.aisleWidthMm * MM_TO_M) / 2;
        [-1, 1].forEach((leafSign) => {
            const leafW = halfAisle - 0.006;
            const leafCenterZ = leafSign * (halfAisle / 2);

            const paneGeo = new THREE.BoxGeometry(0.016, doorH - 0.08, Math.max(0.1, leafW - 0.08));
            const paneMesh = new THREE.Mesh(paneGeo, glassMat);
            paneMesh.position.set(doorPlaneX, doorH / 2, leafCenterZ);
            modelRoot.add(paneMesh);
            s.endVisualBuckets[endKey].push({
                mesh: paneMesh,
                material: glassMat,
                baseOpacity: 0.26,
                isGlass: true,
            });

            const stileVGeo = new THREE.BoxGeometry(0.036, doorH, 0.042);
            const outerStile = new THREE.Mesh(stileVGeo, frameMat);
            outerStile.position.set(doorPlaneX, doorH / 2, leafSign * (halfAisle - 0.022));
            const innerStile = new THREE.Mesh(stileVGeo, frameMat);
            innerStile.position.set(doorPlaneX, doorH / 2, leafSign * 0.022);
            registerEndOpaqueMesh(endKey, outerStile, 'doorFrame');
            registerEndOpaqueMesh(endKey, innerStile, 'doorFrame');

            const handleGeo = new THREE.BoxGeometry(0.024, 0.34, 0.016);
            const handleMesh = new THREE.Mesh(handleGeo, handleMat);
            handleMesh.position.set(
                doorPlaneX + normalX * 0.028,
                doorH * 0.52,
                leafSign * 0.068
            );
            registerEndOpaqueMesh(endKey, handleMesh, 'doorHandle');
        });

        // Mount custom top-left Logo on left solid panel (Front & Rear independent)
        const endLogo = currentConfig && currentConfig.ends && currentConfig.ends[endKey]
            ? currentConfig.ends[endKey].logo
            : null;
        if (endLogo && endLogo.enabled && (endLogo.mode === 'text' ? Boolean(endLogo.text) : Boolean(endLogo.imageUrl))) {
            const leftSurf = surf.left;
            const logoWMm = Math.min(Math.max(120, Number(endLogo.widthMm) || 860), Math.max(120, leftSurf.widthMm - 60));
            const logoHMm = Math.min(Math.max(60, Number(endLogo.heightMm) || 220), Math.max(60, leftSurf.heightMm * 0.35));
            const logoW = logoWMm * MM_TO_M;
            const logoH = logoHMm * MM_TO_M;
            const logoY = (leftSurf.centerMm.y + leftSurf.heightMm / 2 - logoHMm / 2 - 48) * MM_TO_M;
            const logoZ = leftSurf.centerMm.z * MM_TO_M;
            const logoX = doorPlaneX + normalX * (frameThicknessM / 2 + 0.008);

            const logoKey = `endLogo:${endKey}:${endLogo.mode}:${endLogo.color || ''}:${endLogo.text || ''}:${(endLogo.imageUrl || '').slice(0, 80)}:${(endLogo.imageUrl || '').length}`;
            const { texture: logoTex, releasePrevious: releasePrevLogo } = acquireSlotDynamicTexture(`logo:${endKey}`, logoKey, () => {
                if (typeof document === 'undefined') return null;
                const canvas = document.createElement('canvas');
                canvas.width = 512;
                canvas.height = 160;
                const ctx = canvas.getContext('2d');
                if (!ctx) return null;
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                const tex = new THREE.CanvasTexture(canvas);
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;

                if (endLogo.mode === 'text') {
                    ctx.fillStyle = endLogo.color || '#e2f1ff';
                    ctx.font = '700 62px -apple-system, BlinkMacSystemFont, "Microsoft YaHei", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
                    ctx.shadowBlur = 12;
                    ctx.fillText(String(endLogo.text || '').slice(0, 24), canvas.width / 2, canvas.height / 2, canvas.width - 28);
                    tex.needsUpdate = true;
                } else if (endLogo.imageUrl && typeof window !== 'undefined' && window.Image) {
                    const img = new window.Image();
                    img.crossOrigin = 'anonymous';
                    img.onload = () => {
                        if (s.disposed) return;
                        ctx.clearRect(0, 0, canvas.width, canvas.height);
                        const pad = 10;
                        const availW = canvas.width - pad * 2;
                        const availH = canvas.height - pad * 2;
                        const ratio = Math.min(availW / Math.max(1, img.width), availH / Math.max(1, img.height));
                        const dw = img.width * ratio;
                        const dh = img.height * ratio;
                        ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
                        tex.needsUpdate = true;
                        s.needsRender = true;
                        requestLoop();
                    };
                    img.src = endLogo.imageUrl;
                }
                return tex;
            });

            if (logoTex) {
                const logoGeo = new THREE.PlaneGeometry(logoW, logoH);
                const logoMat = new THREE.MeshBasicMaterial({
                    map: logoTex,
                    transparent: true,
                    alphaTest: 0.02,
                    side: THREE.DoubleSide,
                });
                const logoMesh = new THREE.Mesh(logoGeo, logoMat);
                logoMesh.rotation.y = normalX > 0 ? (Math.PI / 2) : (-Math.PI / 2);
                logoMesh.position.set(logoX, logoY, logoZ);
                modelRoot.add(logoMesh);
                s.endVisualBuckets[endKey].push({
                    mesh: logoMesh,
                    material: logoMat,
                    baseOpacity: 1,
                    isLine: false,
                });
            }
            releasePrevLogo();
        }

        // Mount active screens on left, right, header
        ['left', 'right', 'header'].forEach((slotKey) => {
            const sc = currentLayout.screens[endKey][slotKey];
            if (!sc || !sc.active || sc.widthMm <= 0 || sc.heightMm <= 0) {
                return;
            }
            const sw = sc.widthMm * MM_TO_M;
            const sh = sc.heightMm * MM_TO_M;
            const bezelDepth = 0.024;
            const screenX = doorPlaneX + normalX * (frameThicknessM / 2 + bezelDepth / 2 + 0.003);
            const screenY = sc.worldCenterMm.y * MM_TO_M;
            const screenZ = sc.worldCenterMm.z * MM_TO_M;

            const bezelGeo = new THREE.BoxGeometry(bezelDepth, sh, sw);
            const bezelMat = createSurfaceMat({
                color: 0x070d18,
                roughness: 0.3,
                metalness: 0.5,
            });
            const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
            bezelMesh.position.set(screenX, screenY, screenZ);
            registerEndOpaqueMesh(endKey, bezelMesh, `screenBezel:${slotKey}`);

            const texCacheKey = slotKey === 'header'
                ? `header:${sc.text}`
                : `side:${sc.kind}:${currentConfig.name || ''}`;
            const { texture: tex, releasePrevious: releasePrevScreen } = acquireSlotDynamicTexture(
                `screen:${endKey}.${slotKey}`,
                texCacheKey,
                () => (
                    slotKey === 'header'
                        ? createHeaderStripTexture(THREE, sc.text)
                        : createSideScreenTexture(THREE, sc.kind, currentConfig.name)
                )
            );
            if (tex) {
                const faceGeo = new THREE.PlaneGeometry(Math.max(0.04, sw - 0.024), Math.max(0.04, sh - 0.024));
                const faceMat = new THREE.MeshBasicMaterial({
                    map: tex,
                    side: THREE.DoubleSide,
                });
                const faceMesh = new THREE.Mesh(faceGeo, faceMat);
                faceMesh.rotation.y = normalX > 0 ? (Math.PI / 2) : (-Math.PI / 2);
                faceMesh.position.set(
                    screenX + normalX * (bezelDepth / 2 + 0.002),
                    screenY,
                    screenZ
                );
                registerEndOpaqueMesh(endKey, faceMesh, `screenFace:${slotKey}`);
                s.screenMeshesBySlot.set(`${endKey}.${slotKey}`, {
                    mesh: faceMesh,
                    kind: sc.kind,
                    text: sc.text,
                    isHeader: slotKey === 'header',
                });
            }
            releasePrevScreen();
        });
    };

    if (currentLayout.visibility.frontDoor) {
        buildEndDoorAssembly('front');
    }
    if (currentLayout.visibility.rearDoor) {
        buildEndDoorAssembly('rear');
    }

    // 5. Glass Skylight Roof over contained aisle overlap zone
    if (currentLayout.rowMode === 'double' && currentLayout.overlapLengthMm > 0) {
        const roofLen = currentLayout.overlapLengthMm * MM_TO_M;
        const aisleW = currentLayout.aisleWidthMm * MM_TO_M;
        const roofY = currentLayout.structureHeightMm * MM_TO_M - 0.015;
        const roofCenterX = -roofLen / 2;

        const skylightGeo = new THREE.BoxGeometry(roofLen, 0.018, aisleW);
        const skylightMat = new THREE.MeshPhysicalMaterial({
            color: 0xdbeafe,
            transparent: true,
            opacity: 0.24,
            roughness: 0.1,
            depthWrite: false,
        });
        const skylightMesh = new THREE.Mesh(skylightGeo, skylightMat);
        skylightMesh.position.set(roofCenterX, roofY, 0);
        roofGroup.add(skylightMesh);

        const mullionMat = createSurfaceMat({
            color: 0x1e293b,
            roughness: 0.45,
            metalness: 0.35,
        });
        const stepCount = Math.max(2, Math.round(roofLen / 0.6));
        for (let i = 0; i <= stepCount; i += 1) {
            const mx = -roofLen + (roofLen / stepCount) * i;
            const mGeo = new THREE.BoxGeometry(0.032, 0.03, aisleW + 0.04);
            const mMesh = new THREE.Mesh(mGeo, mullionMat);
            mMesh.position.set(mx, roofY + 0.005, 0);
            mMesh.userData = { kind: 'occluder', part: 'roofMullion', group: 'roof' };
            roofGroup.add(mMesh);
            s.raycastObjects.push(mMesh);
        }
    }

    // 6. Overhead Amber-Yellow Ladder Cable Trays
    const buildRowCableTray = (rowObj) => {
        if (!rowObj || !rowObj.visible || rowObj.lengthMm <= 0 || rowObj.items.length === 0) return;
        const trayLen = rowObj.lengthMm * MM_TO_M;
        const sampleZ = rowObj.items[0].centerMm.z * MM_TO_M;
        const baseTopY = currentLayout.structureHeightMm * MM_TO_M;
        const trayMat = createSurfaceMat({
            color: 0xf59e0b,
            roughness: 0.36,
            metalness: 0.25,
        });
        const bracketMat = createSurfaceMat({
            color: 0x64748b,
            roughness: 0.5,
            metalness: 0.4,
        });

        [-0.22, 0.18].forEach((zOffset, tierIdx) => {
            const trayZ = sampleZ + zOffset;
            const trayY = baseTopY + 0.085 + tierIdx * 0.035;
            const trayWidth = 0.22;

            [-trayWidth / 2, trayWidth / 2].forEach((railDz) => {
                const rail = new THREE.Mesh(
                    new THREE.BoxGeometry(trayLen, 0.028, 0.022),
                    trayMat
                );
                rail.position.set(-trayLen / 2, trayY, trayZ + railDz);
                rail.userData = { kind: 'occluder', part: 'cableTray', group: 'trays' };
                traysGroup.add(rail);
                s.raycastObjects.push(rail);
            });

            const rungs = Math.max(3, Math.floor(trayLen / 0.35));
            for (let r = 0; r <= rungs; r += 1) {
                const rx = -trayLen + (trayLen / rungs) * r;
                const rung = new THREE.Mesh(
                    new THREE.BoxGeometry(0.018, 0.014, trayWidth),
                    trayMat
                );
                rung.position.set(rx, trayY - 0.006, trayZ);
                rung.userData = { kind: 'occluder', part: 'cableTray', group: 'trays' };
                traysGroup.add(rung);
                s.raycastObjects.push(rung);
            }

            const posts = Math.max(2, Math.floor(trayLen / 0.9));
            for (let p = 0; p <= posts; p += 1) {
                const px = -trayLen + 0.12 + ((trayLen - 0.24) / Math.max(1, posts)) * p;
                const postH = trayY - baseTopY;
                const post = new THREE.Mesh(
                    new THREE.BoxGeometry(0.024, postH, 0.024),
                    bracketMat
                );
                post.position.set(px, baseTopY + postH / 2, trayZ);
                post.userData = { kind: 'occluder', part: 'cableTray', group: 'trays' };
                traysGroup.add(post);
                s.raycastObjects.push(post);
            }
        });
    };
    buildRowCableTray(currentLayout.rows.A);
    if (currentLayout.rowMode === 'double') {
        buildRowCableTray(currentLayout.rows.B);
    }

    modelRoot.add(roofGroup);
    modelRoot.add(traysGroup);
    modelRoot.add(labelsGroup);
    modelRoot.add(s.selectionGroup);
    modelRoot.add(s.telemetryOverlayGroup);
    modelRoot.add(s.lightStripGroup);
    modelRoot.add(s.thermalGroup);
    modelRoot.add(s.openRackGroup);
    s.scene.add(modelRoot);
};
