import {
    ALARM_LEVEL_VISUALS,
    normalizeAlarmLightStripConfig,
    parseAlarmLevelNumber,
} from '../telemetry';
import { clampNumber } from '../controls';
import {
    MM_TO_M,
    createHeaderStripTexture,
    createSideScreenTexture,
    disposeObjectTree,
} from './sceneTexturesAndDispose';

export const createSceneTelemetryOverlays = (s, deps) => {
    const {
        acquireSlotDynamicTexture,
        determineOccludingRowKey,
        determineOccludingEndKeys,
        getNowMs,
    } = deps;

    /**
     * Animates 1-5 level per-device 3D alarm outlines, roof caps, glowing industrial beacon towers,
     * and dual concentric horizontal expanding radar wave rings.
     */
    const applyAlarmBeaconPulses = (nowMs = 0) => {
        if (!s.THREE || !s.alarmBeaconEntries.length) return;
        const THREE = s.THREE;
        const nowSec = (Number.isFinite(nowMs) ? nowMs : 0) / 1000;
        const isInside = s.viewMode === 'inside';
        const occludingRow = isInside ? determineOccludingRowKey() : null;
        const whiteCol = new THREE.Color(0xffffff);

        s.alarmBeaconEntries.forEach((entry) => {
            const faded = Boolean(isInside && occludingRow && entry.rowKey === occludingRow);
            const fadeFactor = faded ? 0.20 : 1.0;
            const pulseHz = entry.pulseHz > 0 ? entry.pulseHz : 2.1;
            const rawSin = 0.5 + 0.5 * Math.sin(nowSec * pulseHz * Math.PI * 2);
            const wave = entry.level >= 4 ? Math.pow(rawSin, 0.68) : rawSin;
            const hotCoreCol = entry.baseColor.clone().lerp(whiteCol, 0.34 * wave);

            if (entry.outlineMat) {
                entry.outlineMat.opacity = (0.48 + 0.50 * wave) * fadeFactor;
            }
            if (entry.capMat) {
                entry.capMat.opacity = (0.12 + 0.24 * wave) * fadeFactor;
            }
            if (entry.pedestalMat) {
                entry.pedestalMat.opacity = 0.96 * fadeFactor;
            }
            if (entry.collarMat) {
                entry.collarMat.opacity = 0.96 * fadeFactor;
            }
            if (entry.coreMat) {
                entry.coreMat.color.copy(hotCoreCol);
                entry.coreMat.opacity = (0.50 + 0.50 * wave) * fadeFactor;
            }
            if (entry.haloMat) {
                entry.haloMat.color.copy(entry.baseColor);
                entry.haloMat.opacity = (0.10 + 0.38 * wave) * fadeFactor;
            }
            entry.rings.forEach((ring) => {
                const cycle = (nowSec * pulseHz + ring.phaseOffset) % 1;
                const p = cycle < 0 ? cycle + 1 : cycle;
                const ringScale = 1 + p * 2.15;
                ring.mesh.scale.set(ringScale, ringScale, 1);
                ring.mat.opacity = Math.pow(1 - p, 1.75) * 0.88 * fadeFactor;
            });

            entry.lastWave = Math.round(wave * 1000) / 1000;
            entry.lastRingScales = entry.rings.map((r) => Math.round(r.mesh.scale.x * 1000) / 1000);
            entry.lastRingOpacities = entry.rings.map((r) => Math.round(r.mat.opacity * 1000) / 1000);
        });
    };

    const applyLiveScreenTextures = () => {
        const THREE = s.THREE;
        if (!THREE) return;
        s.screenMeshesBySlot.forEach((info, slotId) => {
            if (!info || !info.mesh || !info.mesh.material) return;
            const [endKey, slotKey] = slotId.split('.');
            const liveScreen = s.currentTelemetry
                && s.currentTelemetry.screens
                && s.currentTelemetry.screens[endKey]
                ? s.currentTelemetry.screens[endKey][slotKey]
                : null;
            const moduleName = (s.currentConfig && s.currentConfig.name) || '';
            const texCacheKey = info.isHeader
                ? (liveScreen
                    ? `header-live:${liveScreen.hasAlarm ? 1 : 0}:${liveScreen.headerText}`
                    : `header:${info.text}`)
                : (liveScreen
                    ? `side-live:${info.kind}:${liveScreen.hasAlarm ? 1 : 0}:${liveScreen.title}:${JSON.stringify(liveScreen.lines || [])}`
                    : `side:${info.kind}:${moduleName}`);
            const { texture: nextTex, releasePrevious } = acquireSlotDynamicTexture(
                `screen:${endKey}.${slotKey}`,
                texCacheKey,
                () => (
                    info.isHeader
                        ? createHeaderStripTexture(THREE, info.text, liveScreen)
                        : createSideScreenTexture(THREE, info.kind, moduleName, liveScreen)
                )
            );
            if (nextTex && info.mesh.material.map !== nextTex) {
                info.mesh.material.map = nextTex;
                info.mesh.material.needsUpdate = true;
            }
            releasePrevious();
        });
    };

    /**
     * Rebuilds lightweight telemetry overlays (1-5 level 5-color 3D alarm wireframes, pulsing beacon towers
     * with radar rings, and VIBuilder v2 rack capacity bars) without rebuilding cabinet geometry.
     */
    const applyTelemetryOverlays = () => {
        if (!s.THREE || !s.modelRoot || !s.currentLayout) return;
        const THREE = s.THREE;
        const currentLayout = s.currentLayout;

        s.alarmOverlayCount = 0;
        s.alarmBeaconEntries = [];
        s.rackIndicatorCount = 0;

        if (s.telemetryOverlayGroup) {
            const telemetryOverlayGroup = s.telemetryOverlayGroup;
            disposeObjectTree(telemetryOverlayGroup, []);
            while (telemetryOverlayGroup.children.length > 0) {
                telemetryOverlayGroup.remove(telemetryOverlayGroup.children[0]);
            }

            const alarmUids = s.currentTelemetry && Array.isArray(s.currentTelemetry.alarmUids)
                ? s.currentTelemetry.alarmUids
                : [];
            const alarmByUidMap = (s.currentTelemetry && s.currentTelemetry.alarmByUid) || {};

            alarmUids.forEach((uid) => {
                const target = uid && currentLayout.allByUid[uid];
                if (!target || !target.visible) return;

                const alarmMeta = alarmByUidMap[uid] || null;
                const parsedLevel = alarmMeta && alarmMeta.maxLevel
                    ? parseAlarmLevelNumber(alarmMeta.maxLevel)
                    : 4;
                const level = clampNumber(parsedLevel || 4, 1, 5);
                const levelVis = ALARM_LEVEL_VISUALS[level] || ALARM_LEVEL_VISUALS[4];
                const colorHex = (alarmMeta && alarmMeta.colorHex) || levelVis.colorHex;
                const pulseHz = Number((alarmMeta && alarmMeta.pulseHz) || levelVis.pulseHz) || 2.1;
                const baseColor = new THREE.Color(colorHex);

                const rawD = target.depthMm * MM_TO_M;
                const w = target.widthMm * MM_TO_M + 0.032;
                const h = target.heightMm * MM_TO_M + 0.032;
                const d = rawD + 0.032;
                const cx = target.centerMm.x * MM_TO_M;
                const cy = target.centerMm.y * MM_TO_M;
                const cz = target.centerMm.z * MM_TO_M;
                const topY = target.boxMm.maxY * MM_TO_M;

                const boxGeo = new THREE.BoxGeometry(w, h, d);
                const edgesGeo = new THREE.EdgesGeometry(boxGeo);
                boxGeo.dispose();
                const outlineMat = new THREE.LineBasicMaterial({
                    color: baseColor.clone(),
                    transparent: true,
                    opacity: 0.96,
                    linewidth: 2,
                });
                const outline = new THREE.LineSegments(edgesGeo, outlineMat);
                outline.position.set(cx, cy, cz);
                outline.userData = {
                    kind: 'decor',
                    part: 'alarmOutline',
                    uid: target.uid,
                    rowKey: target.rowKey,
                    level,
                    colorHex,
                    baseOpacity: 0.96,
                    isBeaconManaged: true,
                    excludeFromBounds: true,
                };

                const capGeo = new THREE.PlaneGeometry(w, d);
                const capMat = new THREE.MeshBasicMaterial({
                    color: baseColor.clone(),
                    transparent: true,
                    opacity: 0.28,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                });
                const capMesh = new THREE.Mesh(capGeo, capMat);
                capMesh.rotation.x = -Math.PI / 2;
                capMesh.position.set(cx, topY + 0.018, cz);
                capMesh.userData = {
                    kind: 'decor',
                    part: 'alarmCap',
                    uid: target.uid,
                    rowKey: target.rowKey,
                    level,
                    colorHex,
                    baseOpacity: 0.28,
                    isBeaconManaged: true,
                    excludeFromBounds: true,
                };

                // 3D Industrial Pulsing Beacon Tower + Dual Expanding Radar Wave Rings
                // Placed on outer cabinet roof shoulder so it stays clear of dual overhead cable trays.
                const outSign = target.rowKey === 'B' ? -1 : 1;
                const towerZ = cz + outSign * Math.min(0.41, Math.max(0.08, rawD * 0.37));
                const beaconTowerGroup = new THREE.Group();
                beaconTowerGroup.position.set(cx, topY + 0.020, towerZ);
                beaconTowerGroup.userData = {
                    kind: 'decor',
                    part: 'alarmBeacon',
                    uid: target.uid,
                    rowKey: target.rowKey,
                    level,
                    colorHex,
                    pulseHz,
                    isBeaconManaged: true,
                    excludeFromBounds: true,
                };

                const tagBeaconPart = (mesh, subPart) => {
                    mesh.userData = {
                        kind: 'decor',
                        part: 'alarmBeacon',
                        subPart,
                        uid: target.uid,
                        rowKey: target.rowKey,
                        level,
                        colorHex,
                        excludeFromBounds: true,
                    };
                    beaconTowerGroup.add(mesh);
                };

                const pedestalMat = new THREE.MeshBasicMaterial({
                    color: 0x1e293b,
                    transparent: true,
                    opacity: 0.96,
                });
                const pedestalMesh = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.066, 0.078, 0.032, 20),
                    pedestalMat
                );
                pedestalMesh.position.y = 0.016;
                tagBeaconPart(pedestalMesh, 'pedestal');

                const collarMat = new THREE.MeshBasicMaterial({
                    color: 0x475569,
                    transparent: true,
                    opacity: 0.96,
                });
                const collarMesh = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.054, 0.058, 0.014, 20),
                    collarMat
                );
                collarMesh.position.y = 0.038;
                tagBeaconPart(collarMesh, 'collar');

                const coreMat = new THREE.MeshBasicMaterial({
                    color: baseColor.clone(),
                    transparent: true,
                    opacity: 0.96,
                });
                const coreColumn = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.044, 0.046, 0.145, 20),
                    coreMat
                );
                coreColumn.position.y = 0.116;
                tagBeaconPart(coreColumn, 'lampCore');

                const coreDome = new THREE.Mesh(
                    new THREE.SphereGeometry(0.044, 16, 12),
                    coreMat
                );
                coreDome.position.y = 0.188;
                tagBeaconPart(coreDome, 'lampDome');

                const haloMat = new THREE.MeshBasicMaterial({
                    color: baseColor.clone(),
                    transparent: true,
                    opacity: 0.34,
                    depthWrite: false,
                });
                const haloShell = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.082, 0.090, 0.195, 20),
                    haloMat
                );
                haloShell.position.y = 0.122;
                tagBeaconPart(haloShell, 'lampHalo');

                const haloDome = new THREE.Mesh(
                    new THREE.SphereGeometry(0.082, 16, 12),
                    haloMat
                );
                haloDome.position.y = 0.218;
                tagBeaconPart(haloDome, 'lampHaloDome');

                const rings = [0, 0.5].map((phaseOffset, idx) => {
                    const ringMat = new THREE.MeshBasicMaterial({
                        color: baseColor.clone(),
                        transparent: true,
                        opacity: 0.75,
                        side: THREE.DoubleSide,
                        depthWrite: false,
                    });
                    const ringMesh = new THREE.Mesh(
                        new THREE.RingGeometry(0.076, 0.112, 32),
                        ringMat
                    );
                    ringMesh.rotation.x = -Math.PI / 2;
                    ringMesh.position.y = 0.008 + idx * 0.002;
                    tagBeaconPart(ringMesh, `radarRing${idx}`);
                    return {
                        mesh: ringMesh,
                        mat: ringMat,
                        phaseOffset,
                    };
                });

                telemetryOverlayGroup.add(outline);
                telemetryOverlayGroup.add(capMesh);
                telemetryOverlayGroup.add(beaconTowerGroup);

                s.alarmBeaconEntries.push({
                    uid: target.uid,
                    rowKey: target.rowKey,
                    level,
                    colorHex,
                    pulseHz,
                    baseColor,
                    outlineMat,
                    capMat,
                    pedestalMat,
                    collarMat,
                    coreMat,
                    haloMat,
                    rings,
                    lastWave: 1,
                    lastRingScales: [1, 1],
                    lastRingOpacities: [0.75, 0.35],
                });
                s.alarmOverlayCount += 1;
            });

            if (s.alarmBeaconEntries.length > 0) {
                applyAlarmBeaconPulses(getNowMs());
            }

            const rackColors = (s.currentTelemetry && s.currentTelemetry.rackColorByUid) || {};
            Object.keys(rackColors).forEach((uid) => {
                const target = currentLayout.allByUid[uid];
                const hexColor = rackColors[uid];
                if (!target || !target.visible || target.type !== 'it' || !hexColor) return;

                const w = target.widthMm * MM_TO_M;
                const d = target.depthMm * MM_TO_M;
                const cx = target.centerMm.x * MM_TO_M;
                const cz = target.centerMm.z * MM_TO_M;
                const topY = target.boxMm.maxY * MM_TO_M;
                const barW = Math.max(0.08, w * 0.84);
                const barColor = new THREE.Color(hexColor);

                // Front (+Z) & Rear (-Z) upper cabinet header VIBuilder v2 capacity LED bars
                [1, -1].forEach((zSign) => {
                    const headerBarGeo = new THREE.BoxGeometry(barW, 0.022, 0.012);
                    const headerBarMat = new THREE.MeshBasicMaterial({
                        color: barColor,
                        transparent: true,
                        opacity: 0.96,
                    });
                    const headerBar = new THREE.Mesh(headerBarGeo, headerBarMat);
                    headerBar.position.set(cx, topY - 0.024, cz + zSign * (d / 2 + 0.005));
                    headerBar.userData = {
                        kind: 'decor',
                        part: 'rackCapacityBar',
                        uid: target.uid,
                        rowKey: target.rowKey,
                        colorHex: hexColor,
                        baseOpacity: 0.96,
                        excludeFromBounds: true,
                    };
                    telemetryOverlayGroup.add(headerBar);
                });

                // Top roof aisle-side capacity indicator strip for Top Layout View
                const aisleSign = target.rowKey === 'B' ? 1 : -1;
                const roofStripGeo = new THREE.PlaneGeometry(barW, 0.065);
                const roofStripMat = new THREE.MeshBasicMaterial({
                    color: barColor,
                    transparent: true,
                    opacity: 0.95,
                    side: THREE.DoubleSide,
                });
                const roofStrip = new THREE.Mesh(roofStripGeo, roofStripMat);
                roofStrip.rotation.x = -Math.PI / 2;
                roofStrip.position.set(cx, topY + 0.008, cz + aisleSign * (d / 2 - 0.055));
                roofStrip.userData = {
                    kind: 'decor',
                    part: 'rackCapacityTopStrip',
                    uid: target.uid,
                    rowKey: target.rowKey,
                    colorHex: hexColor,
                    baseOpacity: 0.95,
                    excludeFromBounds: true,
                };
                telemetryOverlayGroup.add(roofStrip);
                s.rackIndicatorCount += 1;
            });
        }

        // Update active end-door screen textures in place
        applyLiveScreenTextures();
    };

    const resolveEffectiveLightStripVisual = () => {
        const cfgStrip = normalizeAlarmLightStripConfig(s.currentConfig && s.currentConfig.alarmLightStrip);
        if (!cfgStrip || !cfgStrip.enabled) {
            return {
                active: false,
                isAlarm: false,
                level: 0,
                colorHex: '',
                pulseHz: 0,
            };
        }
        const live = !s.editorMode && s.currentTelemetry && s.currentTelemetry.lightStrip && s.currentTelemetry.lightStrip.enabled
            ? s.currentTelemetry.lightStrip
            : null;
        if (live) {
            const isAlarm = Boolean(live.isAlarm);
            const pulseHz = (isAlarm && cfgStrip.pulseAnimation !== false && Number(live.pulseHz) > 0)
                ? Number(live.pulseHz)
                : 0;
            return {
                active: true,
                isAlarm,
                level: isAlarm ? (Number(live.maxLevel) || 1) : 0,
                colorHex: live.colorHex || cfgStrip.normalColor,
                pulseHz,
            };
        }
        return {
            active: true,
            isAlarm: false,
            level: 0,
            colorHex: cfgStrip.normalColor,
            pulseHz: 0,
        };
    };

    const clearLightStripGroup = () => {
        s.lightStripEntries = [];
        s.lightStripGeometrySig = '';
        if (s.lightStripGroup) {
            disposeObjectTree(s.lightStripGroup, []);
            while (s.lightStripGroup.children.length > 0) {
                s.lightStripGroup.remove(s.lightStripGroup.children[0]);
            }
            s.lightStripGroup.visible = false;
        }
    };

    const applyLightStripWave = (wave = 1) => {
        if (!s.THREE || !s.lightStripGroup || !s.lightStripVisualState.active || !s.lightStripEntries.length) return;
        const THREE = s.THREE;
        const clampedWave = clampNumber(wave, 0, 1);
        const baseCol = new THREE.Color(s.lightStripVisualState.colorHex || '#0ea5e9');
        const hotCoreCol = baseCol.clone().lerp(new THREE.Color(0xffffff), s.lightStripVisualState.isAlarm ? 0.16 * clampedWave : 0.08);
        const isPulsing = s.lightStripVisualState.pulseHz > 0;
        const coreOpacity = isPulsing ? (0.36 + 0.64 * clampedWave) : 0.96;
        const haloOpacity = isPulsing ? (0.08 + 0.40 * clampedWave) : 0.30;

        const isInside = s.viewMode === 'inside';
        const occludingRow = isInside ? determineOccludingRowKey() : null;
        const occludingEnds = isInside ? determineOccludingEndKeys() : [];

        s.lightStripEntries.forEach((entry) => {
            const faded = Boolean(
                isInside && (
                    (entry.rowKey && occludingRow === entry.rowKey)
                    || (entry.endKey && occludingEnds.includes(entry.endKey))
                )
            );
            const fadeFactor = faded ? 0.18 : 1.0;
            if (entry.coreMat) {
                entry.coreMat.color.copy(hotCoreCol);
                entry.coreMat.opacity = coreOpacity * fadeFactor;
            }
            if (entry.haloMat) {
                entry.haloMat.color.copy(baseCol);
                entry.haloMat.opacity = haloOpacity * fadeFactor;
            }
        });
    };

    const buildLightStripGeometry = () => {
        if (!s.THREE || !s.lightStripGroup || !s.currentLayout) return;
        const THREE = s.THREE;
        const currentLayout = s.currentLayout;
        const lightStripGroup = s.lightStripGroup;
        clearLightStripGroup();

        const addDualStripBar = (coreSize, haloSize, pos, meta = {}) => {
            const coreMat = new THREE.MeshBasicMaterial({
                color: 0x0ea5e9,
                transparent: true,
                opacity: 0.96,
            });
            const haloMat = new THREE.MeshBasicMaterial({
                color: 0x0ea5e9,
                transparent: true,
                opacity: 0.30,
                depthWrite: false,
            });
            const coreMesh = new THREE.Mesh(
                new THREE.BoxGeometry(coreSize.x, coreSize.y, coreSize.z),
                coreMat
            );
            coreMesh.position.set(pos.x, pos.y, pos.z);
            coreMesh.userData = {
                kind: 'decor',
                part: 'alarmLightStripCore',
                rowKey: meta.rowKey || '',
                endKey: meta.endKey || '',
                excludeFromBounds: true,
            };

            const haloMesh = new THREE.Mesh(
                new THREE.BoxGeometry(haloSize.x, haloSize.y, haloSize.z),
                haloMat
            );
            haloMesh.position.set(pos.x, pos.y, pos.z);
            haloMesh.userData = {
                kind: 'decor',
                part: 'alarmLightStripHalo',
                rowKey: meta.rowKey || '',
                endKey: meta.endKey || '',
                excludeFromBounds: true,
            };

            lightStripGroup.add(coreMesh);
            lightStripGroup.add(haloMesh);
            s.lightStripEntries.push({
                coreMesh,
                haloMesh,
                coreMat,
                haloMat,
                rowKey: meta.rowKey || '',
                endKey: meta.endKey || '',
            });
        };

        const b = currentLayout.boundsMm;

        // 1. Longitudinal Row Top-Eave & Skylight Cornice LED Strips (Row A & Row B)
        const activeRowKeys = currentLayout.rowMode === 'single' ? ['A'] : ['A', 'B'];
        activeRowKeys.forEach((rk) => {
            const rowObj = currentLayout.rows[rk];
            if (!rowObj || !rowObj.visible || !Array.isArray(rowObj.items) || rowObj.items.length === 0) return;

            let minX = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            let minZ = Infinity;
            let maxZ = -Infinity;
            rowObj.items.forEach((it) => {
                if (it.boxMm.minX < minX) minX = it.boxMm.minX;
                if (it.boxMm.maxX > maxX) maxX = it.boxMm.maxX;
                if (it.boxMm.maxY > maxY) maxY = it.boxMm.maxY;
                if (it.boxMm.minZ < minZ) minZ = it.boxMm.minZ;
                if (it.boxMm.maxZ > maxZ) maxZ = it.boxMm.maxZ;
            });

            const rowLenM = Math.max(0.1, (maxX - minX) * MM_TO_M);
            const rowCenterXM = ((minX + maxX) * 0.5) * MM_TO_M;
            const rowTopYM = maxY * MM_TO_M;
            const outSign = rk === 'A' ? 1 : -1;
            const outerZM = (rk === 'A' ? maxZ : minZ) * MM_TO_M;
            const aisleZM = (rk === 'A' ? minZ : maxZ) * MM_TO_M;

            addDualStripBar(
                { x: rowLenM + 0.016, y: 0.026, z: 0.020 },
                { x: rowLenM + 0.036, y: 0.062, z: 0.048 },
                { x: rowCenterXM, y: rowTopYM - 0.012, z: outerZM + outSign * 0.011 },
                { rowKey: rk }
            );
            addDualStripBar(
                { x: rowLenM + 0.016, y: 0.014, z: 0.038 },
                { x: rowLenM + 0.036, y: 0.026, z: 0.082 },
                { x: rowCenterXM, y: rowTopYM + 0.011, z: outerZM - outSign * 0.028 },
                { rowKey: rk }
            );
            addDualStripBar(
                { x: rowLenM, y: 0.018, z: 0.018 },
                { x: rowLenM + 0.018, y: 0.044, z: 0.044 },
                { x: rowCenterXM, y: rowTopYM + 0.008, z: aisleZM - outSign * 0.011 },
                { rowKey: rk }
            );
        });

        // 2. Front & Rear End-Door Crown Lintel, Doorway Arch & Vertical Pillar LED Strips
        ['front', 'rear'].forEach((endKey) => {
            const visible = endKey === 'front'
                ? currentLayout.visibility.frontDoor
                : currentLayout.visibility.rearDoor;
            if (!visible) return;
            const surf = currentLayout.endSurfaces[endKey];
            const normalX = surf.normalX;
            const frameThicknessM = 0.064;
            const doorPlaneX = surf.planeX * MM_TO_M + normalX * (frameThicknessM / 2);
            const faceX = doorPlaneX + normalX * (frameThicknessM / 2 + 0.010);
            const minZM = b.minZ * MM_TO_M;
            const maxZM = b.maxZ * MM_TO_M;
            const spanZM = Math.max(0.2, maxZM - minZM);
            const centerZM = (minZM + maxZM) * 0.5;
            const topHM = (surf.envelopeHeightMm || currentLayout.structureHeightMm) * MM_TO_M;
            const doorClearHM = surf.doorClearHeightMm * MM_TO_M;
            const aisleWM = currentLayout.aisleWidthMm * MM_TO_M;

            addDualStripBar(
                { x: 0.022, y: 0.030, z: spanZM + 0.024 },
                { x: 0.050, y: 0.068, z: spanZM + 0.052 },
                { x: faceX, y: topHM - 0.014, z: centerZM },
                { endKey }
            );
            addDualStripBar(
                { x: 0.018, y: 0.020, z: aisleWM },
                { x: 0.042, y: 0.046, z: aisleWM + 0.024 },
                { x: faceX, y: doorClearHM + 0.010, z: 0 },
                { endKey }
            );
            [minZM + 0.016, maxZM - 0.016].forEach((pillarZ) => {
                addDualStripBar(
                    { x: 0.022, y: Math.max(0.2, topHM - 0.024), z: 0.028 },
                    { x: 0.050, y: Math.max(0.2, topHM), z: 0.062 },
                    { x: faceX, y: topHM * 0.5, z: pillarZ },
                    { endKey }
                );
            });
        });

        // 3. Base Plinth Perimeter Under-Glow LED Trim
        const plinthW = (b.maxX - b.minX) * MM_TO_M + 0.22;
        const plinthD = (b.maxZ - b.minZ) * MM_TO_M + 0.22;
        const plinthCX = b.center.x * MM_TO_M;
        const plinthCZ = b.center.z * MM_TO_M;
        const plinthY = -0.050;

        [-1, 1].forEach((xSign) => {
            addDualStripBar(
                { x: 0.016, y: 0.018, z: plinthD + 0.016 },
                { x: 0.042, y: 0.044, z: plinthD + 0.042 },
                { x: plinthCX + xSign * (plinthW / 2 + 0.008), y: plinthY, z: plinthCZ },
                {}
            );
        });
        [-1, 1].forEach((zSign) => {
            addDualStripBar(
                { x: plinthW + 0.016, y: 0.018, z: 0.016 },
                { x: plinthW + 0.042, y: 0.044, z: 0.042 },
                { x: plinthCX, y: plinthY, z: plinthCZ + zSign * (plinthD / 2 + 0.008) },
                {}
            );
        });

        lightStripGroup.visible = true;
        s.lightStripGeometrySig = s.lastStructureSig || 'built';
    };

    const syncLightStripVisuals = () => {
        if (!s.THREE || !s.modelRoot || !s.lightStripGroup || !s.currentLayout) return;
        const nextVisual = resolveEffectiveLightStripVisual();
        s.lightStripVisualState = nextVisual;

        if (!nextVisual.active) {
            clearLightStripGroup();
            return;
        }

        const expectedSig = s.lastStructureSig || 'built';
        if (s.lightStripGeometrySig !== expectedSig || s.lightStripEntries.length === 0) {
            buildLightStripGeometry();
        } else {
            s.lightStripGroup.visible = true;
        }

        if (nextVisual.pulseHz > 0) {
            const nowSec = getNowMs() / 1000;
            const rawSin = 0.5 + 0.5 * Math.sin(nowSec * nextVisual.pulseHz * Math.PI * 2);
            const shaped = nextVisual.level >= 4 ? Math.pow(rawSin, 0.72) : rawSin;
            applyLightStripWave(shaped);
        } else {
            applyLightStripWave(1.0);
        }
    };

    return {
        applyAlarmBeaconPulses,
        applyTelemetryOverlays,
        applyLiveScreenTextures,
        clearLightStripGroup,
        applyLightStripWave,
        buildLightStripGeometry,
        syncLightStripVisuals,
    };
};
