import { computeMicroModuleLayout } from './layout';
import {
    ELEVATION_MAX_DEG,
    ELEVATION_MIN_DEG,
    ZOOM_MAX,
    ZOOM_MIN,
    clampNumber,
    normalizeAzimuthDeg,
    shouldAutoRotateRun,
} from './controls';
import {
    DEG_TO_RAD,
    MM_TO_M,
    acquireSharedTextures,
    computeStructureGeometrySig,
    disposeObjectTree,
    releaseSharedTextures,
} from './scene/sceneTexturesAndDispose';
import {
    computeOccludingEndKeys,
    computeOccludingRowKey,
} from './scene/sceneCutawayMath';
import { createSceneTelemetryOverlays } from './scene/sceneTelemetryOverlays';
import { createSceneThermalVisuals } from './scene/sceneThermalVisuals';
import {
    createSceneOpenRackController,
    easeOutCubic,
    getNowMs,
} from './scene/sceneOpenRackBuilder';
import { populateMicroModuleStructure } from './scene/sceneStructureBuilder';

const MAX_DYNAMIC_TEXTURES = 256;

export const createMicroModuleScene = (container, callbacks = {}) => {
    const {
        onSelect,
        onSelectAsset,
        onAnchorChange,
        onStateChange,
        onError,
        rendererFactory,
        enableRackInspection = false,
        editorMode = false,
    } = callbacks;

    const s = {
        disposed: false,
        THREE: null,
        renderer: null,
        scene: null,
        perspCamera: null,
        orthoCamera: null,
        activeCamera: null,
        modelRoot: null,
        floorMesh: null,
        contactShadowTexture: null,
        sharedTextures: null,
        dynamicTextureCache: new Map(),
        slotTextureKeys: new Map(),
        structureBuildCount: 0,
        textureCreateCount: 0,
        lastStructureSig: '',
        lastAppearanceSig: '',

        // Structured sub-groups for instant visibility / inside-view cutaway updates
        roofGroup: null,
        traysGroup: null,
        labelsGroup: null,
        selectionGroup: null,
        telemetryOverlayGroup: null,
        lightStripGroup: null,
        thermalGroup: null,
        openRackGroup: null,
        screenMeshesBySlot: new Map(),
        deviceClosedVisualsByUid: new Map(),
        rowVisualBuckets: { A: [], B: [] },
        endVisualBuckets: { front: [], rear: [] },
        raycastObjects: [],
        openRackRaycastObjects: [],

        // 3D Alarm-Linked Architectural LED Light Strip State
        lightStripEntries: [],
        lightStripGeometrySig: '',
        lightStripVisualState: {
            active: false,
            isAlarm: false,
            level: 0,
            colorHex: '',
            pulseHz: 0,
        },

        // 3D Closed Cold-Aisle Thermal Heatmap & 3D Airflow Streamline Animation State
        thermalOverlayOverride: null,
        thermalAirflowParticles: [],
        thermalHeatmapTexture: null,
        thermalLastSig: '',
        thermalVisualState: {
            active: false,
            showHeatmap: false,
            showAirflow: false,
            minTempC: 18,
            maxTempC: 32,
            avgTempC: 22.5,
            peakTempC: 22.5,
            sourceMode: 'estimated',
        },

        // 3D Open-Cabinet Door Animation, Installed Server Pull-Out & Inspection Camera Tween
        openRackUid: null,
        openRackDoorPivots: null,
        openRackAssetEntries: [],
        selectedAssetId: null,
        doorOpenProgress: 0,
        doorAnim: null,
        pullAnim: null,
        assetPullProgressById: new Map(),
        focusOffsetM: { x: 0, y: 0, z: 0 },
        cockpitLayoutMode: 'none',
        savedPreRackCamera: null,
        camTween: null,

        currentConfig: null,
        currentLayout: null,
        currentTelemetry: null,
        lastTelemetrySig: '',
        lastOverlaySig: '',
        lastLightStripSig: '',
        lastThermalSig: '',
        lastScreensSig: '',
        lastOpenRackAssetsSig: '',
        alarmOverlayCount: 0,
        alarmBeaconEntries: [],
        rackIndicatorCount: 0,
        viewportW: Math.max(1, (container && container.clientWidth) || 640),
        viewportH: Math.max(1, (container && container.clientHeight) || 380),

        // Camera & session state (strictly per-instance)
        viewMode: 'orbit',
        savedPreInsideState: null,
        azimuthDeg: 40,
        elevationDeg: 20,
        zoom: 1,
        initialViewConfig: {
            azimuthDeg: 40,
            elevationDeg: 20,
            zoom: 1,
            autoRotate: true,
            direction: 'cw',
            speedDegPerSec: 6,
            resumeDelayMs: 5000,
        },
        userAutoRotateEnabled: true,
        frameActive: true,
        isPointerInteracting: false,
        selectedUid: null,
        pendingSelectedUid: undefined,
        idleReady: true,
        resumeTimerId: null,

        rafId: null,
        lastFrameTimeMs: 0,
        needsRender: true,
        lastAnchorKey: '',
        isSoftwareWebGL: false,
        enableRackInspection,
        editorMode,
    };

    const isTextureUsedInScene = (tex) => {
        if (!tex || !s.modelRoot || typeof s.modelRoot.traverse !== 'function') return false;
        let used = false;
        s.modelRoot.traverse((child) => {
            if (used || !child || !child.material) return;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            if (mats.some((m) => m && m.map === tex)) {
                used = true;
            }
        });
        return used;
    };

    const releaseDynamicTextureKeyIfUnreferenced = (oldKey) => {
        if (!oldKey || !s.dynamicTextureCache.has(oldKey)) return;
        for (const activeKey of s.slotTextureKeys.values()) {
            if (activeKey === oldKey) return;
        }
        const oldTex = s.dynamicTextureCache.get(oldKey);
        if (isTextureUsedInScene(oldTex)) return;
        s.dynamicTextureCache.delete(oldKey);
        if (oldTex && typeof oldTex.dispose === 'function') {
            oldTex.dispose();
        }
    };

    const trimDynamicTextureCache = () => {
        if (s.dynamicTextureCache.size <= MAX_DYNAMIC_TEXTURES) return;
        const protectedKeys = new Set(s.slotTextureKeys.values());
        for (const key of Array.from(s.dynamicTextureCache.keys())) {
            if (s.dynamicTextureCache.size <= MAX_DYNAMIC_TEXTURES) break;
            if (protectedKeys.has(key) || key.startsWith('label:')) continue;
            const tex = s.dynamicTextureCache.get(key);
            if (isTextureUsedInScene(tex)) continue;
            s.dynamicTextureCache.delete(key);
            if (tex && typeof tex.dispose === 'function') {
                tex.dispose();
            }
        }
    };

    const acquireDynamicTexture = (cacheKey, builder) => {
        if (s.dynamicTextureCache.has(cacheKey)) {
            return s.dynamicTextureCache.get(cacheKey);
        }
        const created = builder();
        if (created) {
            s.dynamicTextureCache.set(cacheKey, created);
            s.textureCreateCount += 1;
            trimDynamicTextureCache();
        }
        return created;
    };

    const acquireSlotDynamicTexture = (slotOwnerKey, cacheKey, builder) => {
        const prevKey = s.slotTextureKeys.get(slotOwnerKey);
        const nextTex = acquireDynamicTexture(cacheKey, builder);
        if (nextTex) {
            s.slotTextureKeys.set(slotOwnerKey, cacheKey);
        }
        return {
            texture: nextTex,
            releasePrevious: () => {
                if (prevKey && prevKey !== cacheKey) {
                    releaseDynamicTextureKeyIfUnreferenced(prevKey);
                }
            },
        };
    };

    const clearResumeTimer = () => {
        if (s.resumeTimerId !== null) {
            clearTimeout(s.resumeTimerId);
            s.resumeTimerId = null;
        }
    };

    const computeAutoRotatingNow = () => shouldAutoRotateRun({
        userAutoRotateEnabled: s.userAutoRotateEnabled,
        frameActive: s.frameActive,
        viewportValid: s.viewportW > 16 && s.viewportH > 16,
        viewMode: s.viewMode,
        isPointerInteracting: s.isPointerInteracting,
        hasOpenDetailCard: Boolean(s.selectedUid),
        idleReady: s.idleReady,
    });

    const emitState = () => {
        if (s.disposed || typeof onStateChange !== 'function') return;
        onStateChange({
            viewMode: s.viewMode,
            autoRotateEnabled: s.userAutoRotateEnabled,
            isRotating: computeAutoRotatingNow(),
            azimuthDeg: Math.round(s.azimuthDeg * 10) / 10,
            elevationDeg: Math.round(s.elevationDeg * 10) / 10,
            zoom: Math.round(s.zoom * 100) / 100,
            ready: Boolean(s.renderer),
        });
    };

    const scheduleIdleResume = () => {
        clearResumeTimer();
        if (!s.userAutoRotateEnabled || s.viewMode !== 'orbit' || s.selectedUid || s.isPointerInteracting || !s.frameActive) {
            s.idleReady = false;
            return;
        }
        const delay = Math.max(0, Number(s.initialViewConfig.resumeDelayMs) || 0);
        if (delay === 0) {
            s.idleReady = true;
            requestLoop();
            return;
        }
        s.idleReady = false;
        s.resumeTimerId = setTimeout(() => {
            s.resumeTimerId = null;
            if (s.disposed) return;
            s.idleReady = true;
            emitState();
            requestLoop();
        }, delay);
    };

    const determineOccludingRowKey = () => computeOccludingRowKey({
        viewMode: s.viewMode,
        currentLayout: s.currentLayout,
        activeCamera: s.activeCamera,
        selectedUid: s.selectedUid,
    });

    const determineOccludingEndKeys = () => computeOccludingEndKeys({
        viewMode: s.viewMode,
        currentLayout: s.currentLayout,
        activeCamera: s.activeCamera,
        selectedUid: s.selectedUid,
    });

    const applyBackgroundMode = () => {
        const bgMode = s.currentConfig && s.currentConfig.appearance && s.currentConfig.appearance.background;
        const useTransparentCanvas = bgMode === 'transparent' || bgMode === 'darkBlue';
        if (s.floorMesh) {
            s.floorMesh.visible = !useTransparentCanvas;
        }
        if (s.renderer && typeof s.renderer.setClearColor === 'function') {
            if (useTransparentCanvas) {
                s.renderer.setClearColor(0x000000, 0);
            } else {
                s.renderer.setClearColor(0xeef3f9, 1);
            }
        }
    };

    const telemetryOverlays = createSceneTelemetryOverlays(s, {
        acquireSlotDynamicTexture,
        determineOccludingRowKey,
        determineOccludingEndKeys,
        getNowMs,
    });

    const thermalVisuals = createSceneThermalVisuals(s, {
        getNowMs,
    });

    const openRack = createSceneOpenRackController(s, {
        acquireDynamicTexture,
    });

    const applyInsideCutawayAndSelection = () => {
        if (!s.THREE || !s.modelRoot || !s.currentLayout) return;
        const THREE = s.THREE;
        const currentLayout = s.currentLayout;

        if (currentLayout.rowMode === 'single' && s.viewMode === 'inside') {
            s.viewMode = 'orbit';
            s.savedPreInsideState = null;
        }

        const isInside = s.viewMode === 'inside';
        if (s.roofGroup) {
            s.roofGroup.visible = currentLayout.visibility.roof && !isInside && s.viewMode !== 'top';
        }
        if (s.traysGroup) {
            s.traysGroup.visible = currentLayout.visibility.trays && !isInside && s.viewMode !== 'top';
        }
        if (s.labelsGroup) {
            s.labelsGroup.visible = currentLayout.visibility.labels;
        }

        const occludingRow = determineOccludingRowKey();
        ['A', 'B'].forEach((rk) => {
            const translucent = isInside && occludingRow === rk;
            s.rowVisualBuckets[rk].forEach((entry) => {
                if (entry.isLine) {
                    entry.material.transparent = true;
                    entry.material.opacity = translucent ? 0.14 : entry.baseOpacity;
                } else if (entry.isLabel) {
                    const hiddenByOpenRack = Boolean(
                        s.openRackUid && entry.hideWhenRackOpen && entry.uid === s.openRackUid
                    );
                    entry.mesh.visible = currentLayout.visibility.labels && !translucent && !hiddenByOpenRack;
                } else {
                    const mats = Array.isArray(entry.mesh.material) ? entry.mesh.material : [entry.mesh.material];
                    mats.forEach((mat) => {
                        if (!mat) return;
                        mat.transparent = translucent;
                        mat.opacity = translucent ? 0.20 : 1.0;
                        mat.depthWrite = !translucent;
                        mat.needsUpdate = true;
                    });
                }
            });
        });

        if (s.telemetryOverlayGroup) {
            s.telemetryOverlayGroup.children.forEach((child) => {
                if (!child || !child.material || !child.userData || child.userData.isBeaconManaged) return;
                const faded = Boolean(isInside && occludingRow && child.userData.rowKey === occludingRow);
                const baseOp = Number.isFinite(child.userData.baseOpacity) ? child.userData.baseOpacity : 1.0;
                child.material.transparent = true;
                child.material.opacity = faded ? Math.min(0.14, baseOp * 0.25) : baseOp;
                child.material.needsUpdate = true;
            });
        }
        if (s.alarmBeaconEntries.length > 0) {
            telemetryOverlays.applyAlarmBeaconPulses(getNowMs());
        }

        const occludingEnds = determineOccludingEndKeys();
        ['front', 'rear'].forEach((ek) => {
            const translucent = isInside && occludingEnds.includes(ek);
            s.endVisualBuckets[ek].forEach((entry) => {
                if (entry.isLine) {
                    entry.material.transparent = true;
                    entry.material.opacity = translucent ? 0.12 : entry.baseOpacity;
                } else if (entry.isGlass) {
                    entry.material.opacity = translucent ? 0.06 : entry.baseOpacity;
                } else {
                    const mats = Array.isArray(entry.mesh.material) ? entry.mesh.material : [entry.mesh.material];
                    mats.forEach((mat) => {
                        if (!mat) return;
                        mat.transparent = translucent;
                        mat.opacity = translucent ? 0.15 : 1.0;
                        mat.depthWrite = !translucent;
                        mat.needsUpdate = true;
                    });
                }
            });
        });

        if (s.lightStripVisualState.active && s.lightStripEntries.length > 0 && s.lightStripVisualState.pulseHz <= 0) {
            telemetryOverlays.applyLightStripWave(1.0);
        }

        // Rebuild cyan highlight box around selectedUid
        if (s.selectionGroup) {
            disposeObjectTree(s.selectionGroup, []);
            while (s.selectionGroup.children.length > 0) {
                s.selectionGroup.remove(s.selectionGroup.children[0]);
            }
            const target = s.selectedUid && currentLayout.allByUid[s.selectedUid];
            if (target && target.visible) {
                const w = target.widthMm * MM_TO_M + 0.022;
                const h = target.heightMm * MM_TO_M + 0.022;
                const d = target.depthMm * MM_TO_M + 0.022;
                const boxGeo = new THREE.BoxGeometry(w, h, d);
                const edgesGeo = new THREE.EdgesGeometry(boxGeo);
                boxGeo.dispose();
                const outlineMat = new THREE.LineBasicMaterial({
                    color: 0x06b6d4,
                    linewidth: 2,
                });
                const outline = new THREE.LineSegments(edgesGeo, outlineMat);
                outline.position.set(
                    target.centerMm.x * MM_TO_M,
                    target.centerMm.y * MM_TO_M,
                    target.centerMm.z * MM_TO_M
                );

                // Top glow cap for crisp visibility from both 3D and Top views
                const capGeo = new THREE.PlaneGeometry(w, d);
                const capMat = new THREE.MeshBasicMaterial({
                    color: 0x22d3ee,
                    transparent: true,
                    opacity: 0.24,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                });
                const capMesh = new THREE.Mesh(capGeo, capMat);
                capMesh.rotation.x = -Math.PI / 2;
                capMesh.position.set(
                    target.centerMm.x * MM_TO_M,
                    target.boxMm.maxY * MM_TO_M + 0.016,
                    target.centerMm.z * MM_TO_M
                );

                s.selectionGroup.add(outline);
                s.selectionGroup.add(capMesh);
            }
        }
    };

    const updateCameras = () => {
        if (!s.THREE || !s.perspCamera || !s.orthoCamera || !s.currentLayout) return;
        const perspCamera = s.perspCamera;
        const orthoCamera = s.orthoCamera;
        const aspect = Math.max(0.05, s.viewportW / Math.max(1, s.viewportH));
        const bounds = s.currentLayout.boundsMm;
        const cx = bounds.center.x * MM_TO_M;
        const cy = bounds.center.y * MM_TO_M;
        const cz = bounds.center.z * MM_TO_M;
        const radiusM = Math.max(1.5, (bounds.visualRadius || bounds.radius) * MM_TO_M);
        const safeZoom = clampNumber(s.zoom, ZOOM_MIN, ZOOM_MAX);

        if (s.viewMode === 'top') {
            const spanX = Math.max(2.4, bounds.size.x * MM_TO_M * 1.24) / safeZoom;
            const spanZ = Math.max(2.0, bounds.size.z * MM_TO_M * 1.38) / safeZoom;
            let halfW = spanX / 2;
            let halfH = spanZ / 2;
            if (halfW / halfH > aspect) {
                halfH = halfW / aspect;
            } else {
                halfW = halfH * aspect;
            }
            orthoCamera.left = -halfW;
            orthoCamera.right = halfW;
            orthoCamera.top = halfH;
            orthoCamera.bottom = -halfH;
            orthoCamera.near = 0.1;
            orthoCamera.far = 40;
            orthoCamera.position.set(cx, (bounds.maxY * MM_TO_M) + 10, cz);
            orthoCamera.up.set(0, 0, -1);
            orthoCamera.lookAt(cx, 0, cz);
            orthoCamera.updateProjectionMatrix();
            orthoCamera.updateMatrixWorld(true);
            s.activeCamera = orthoCamera;
        } else {
            const fovRad = perspCamera.fov * DEG_TO_RAD;
            const halfV = Math.tan(fovRad / 2);
            const halfH = Math.max(0.02, halfV * aspect);
            const minHalfTan = Math.min(halfV, halfH);
            const sinHalfAngle = minHalfTan / Math.sqrt(1 + minHalfTan * minHalfTan);
            const fitDist = (radiusM / sinHalfAngle) * 1.08;
            const dist = fitDist / safeZoom;

            const azRad = s.azimuthDeg * DEG_TO_RAD;
            const elRad = clampNumber(s.elevationDeg, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG) * DEG_TO_RAD;

            const offX = s.viewMode === 'orbit' ? s.focusOffsetM.x : 0;
            const offY = s.viewMode === 'orbit' ? s.focusOffsetM.y : 0;
            const offZ = s.viewMode === 'orbit' ? s.focusOffsetM.z : 0;
            const targetX = cx + offX;
            const targetY = cy + offY;
            const targetZ = cz + offZ;

            const camX = targetX + dist * Math.cos(elRad) * Math.sin(azRad);
            const camY = targetY + dist * Math.sin(elRad);
            const camZ = targetZ + dist * Math.cos(elRad) * Math.cos(azRad);

            perspCamera.aspect = aspect;
            perspCamera.near = 0.08;
            perspCamera.far = Math.max(60, dist * 5);
            perspCamera.position.set(camX, camY, camZ);
            perspCamera.up.set(0, 1, 0);
            perspCamera.lookAt(targetX, cy * 0.94 + offY, targetZ);
            perspCamera.updateProjectionMatrix();
            perspCamera.updateMatrixWorld(true);
            s.activeCamera = perspCamera;
        }
    };

    const publishSelectedAnchor = () => {
        if (!onAnchorChange) return;
        if (!s.selectedUid || !s.currentLayout || !s.currentLayout.allByUid[s.selectedUid] || !s.activeCamera) {
            if (s.lastAnchorKey !== 'none') {
                s.lastAnchorKey = 'none';
                onAnchorChange(null);
            }
            return;
        }
        const target = s.currentLayout.allByUid[s.selectedUid];
        if (!target.visible) {
            if (s.lastAnchorKey !== 'none') {
                s.lastAnchorKey = 'none';
                onAnchorChange(null);
            }
            return;
        }
        s.activeCamera.updateMatrixWorld(true);
        const matchedAssetEntry = (
            s.selectedAssetId !== null
            && s.openRackUid === s.selectedUid
            && s.openRackAssetEntries.find((e) => e.assetId === String(s.selectedAssetId))
        ) || null;
        const anchorWorld = matchedAssetEntry && s.viewMode !== 'top'
            ? new s.THREE.Vector3(
                target.centerMm.x * MM_TO_M,
                matchedAssetEntry.group.position.y,
                matchedAssetEntry.group.position.z
            )
            : new s.THREE.Vector3(
                target.centerMm.x * MM_TO_M,
                s.viewMode === 'top' ? (target.boxMm.maxY * MM_TO_M + 0.02) : (target.boxMm.maxY * MM_TO_M * 0.92),
                target.centerMm.z * MM_TO_M
            );
        anchorWorld.project(s.activeCamera);
        const sx = (anchorWorld.x * 0.5 + 0.5) * s.viewportW;
        const sy = (-anchorWorld.y * 0.5 + 0.5) * s.viewportH;
        const inNdc = anchorWorld.x >= -1 && anchorWorld.x <= 1
            && anchorWorld.y >= -1 && anchorWorld.y <= 1
            && anchorWorld.z >= -1 && anchorWorld.z <= 1;
        const inPixels = sx >= 0 && sx <= s.viewportW && sy >= 0 && sy <= s.viewportH;
        const visible = inNdc && inPixels;
        const key = `${s.selectedUid}:${s.selectedAssetId || ''}:${visible}:${Math.round(sx)}:${Math.round(sy)}`;
        if (key !== s.lastAnchorKey) {
            s.lastAnchorKey = key;
            onAnchorChange({
                uid: s.selectedUid,
                assetId: s.selectedAssetId,
                visible,
                x: sx,
                y: sy,
            });
        }
    };

    const buildSceneFromConfig = () => {
        if (!s.THREE || !s.scene || !s.currentConfig) return;
        const THREE = s.THREE;
        s.lastOverlaySig = '';
        s.lastLightStripSig = '';
        s.lastThermalSig = '';
        s.lastScreensSig = '';
        s.lastOpenRackAssetsSig = '';
        s.structureBuildCount += 1;
        s.currentLayout = computeMicroModuleLayout(s.currentConfig);

        if (s.currentLayout.rowMode === 'single' && s.viewMode === 'inside') {
            s.viewMode = 'orbit';
            s.savedPreInsideState = null;
        }

        if (s.modelRoot) {
            s.scene.remove(s.modelRoot);
            disposeObjectTree(s.modelRoot, null);
            s.modelRoot = null;
        }
        s.rowVisualBuckets.A = [];
        s.rowVisualBuckets.B = [];
        s.endVisualBuckets.front = [];
        s.endVisualBuckets.rear = [];
        s.screenMeshesBySlot.clear();
        s.deviceClosedVisualsByUid.clear();
        s.raycastObjects = [];
        s.openRackRaycastObjects = [];
        s.openRackDoorPivots = null;
        s.openRackAssetEntries = [];
        s.alarmBeaconEntries = [];
        s.lightStripEntries = [];
        s.lightStripGeometrySig = '';
        s.thermalAirflowParticles = [];
        s.thermalLastSig = '';
        if (s.thermalHeatmapTexture) {
            if (typeof s.thermalHeatmapTexture.dispose === 'function') {
                s.thermalHeatmapTexture.dispose();
            }
            s.thermalHeatmapTexture = null;
        }

        s.modelRoot = new THREE.Group();
        s.roofGroup = new THREE.Group();
        s.traysGroup = new THREE.Group();
        s.labelsGroup = new THREE.Group();
        s.selectionGroup = new THREE.Group();
        s.telemetryOverlayGroup = new THREE.Group();
        s.lightStripGroup = new THREE.Group();
        s.thermalGroup = new THREE.Group();
        s.openRackGroup = new THREE.Group();

        applyBackgroundMode();

        populateMicroModuleStructure(s, {
            acquireDynamicTexture,
            acquireSlotDynamicTexture,
            requestLoop,
        });

        // Resolve any pre-selected device queued before async Three.js initialization (P2-06).
        if (s.pendingSelectedUid !== undefined) {
            s.selectedUid = s.pendingSelectedUid;
            s.pendingSelectedUid = undefined;
        }
        if (s.selectedUid && (!s.currentLayout.allByUid[s.selectedUid] || !s.currentLayout.allByUid[s.selectedUid].visible)) {
            s.selectedUid = null;
            if (onSelect) onSelect(null);
        }
        if (s.selectedUid) {
            clearResumeTimer();
            s.idleReady = false;
        }

        s.openRackUid = null;
        openRack.syncOpenRackSelection({ animate: false, adjustCamera: false });
        updateCameras();
        telemetryOverlays.applyTelemetryOverlays();
        telemetryOverlays.syncLightStripVisuals();
        thermalVisuals.syncThermalVisuals();
        applyInsideCutawayAndSelection();
        s.scene.updateMatrixWorld(true);
        publishSelectedAnchor();
        s.needsRender = true;
        requestLoop();
    };

    const renderFrame = (timestampMs) => {
        s.rafId = null;
        if (s.disposed || !s.renderer || !s.scene || !s.activeCamera) return;
        if (!s.frameActive) return;

        const now = getNowMs();
        let hasActiveTweens = false;

        if (s.doorAnim) {
            const raw = clampNumber((now - s.doorAnim.startMs) / Math.max(1, s.doorAnim.durationMs), 0, 1);
            s.doorOpenProgress = s.doorAnim.from + (s.doorAnim.to - s.doorAnim.from) * raw;
            openRack.applyDoorProgressToOpenRack();
            s.needsRender = true;
            if (raw >= 1) {
                const targetVal = s.doorAnim.to;
                s.doorAnim = null;
                if (targetVal <= 0.001) {
                    openRack.clearOpenRackVisuals();
                    applyInsideCutawayAndSelection();
                }
            } else {
                hasActiveTweens = true;
            }
        }

        if (s.pullAnim) {
            const raw = clampNumber((now - s.pullAnim.startMs) / Math.max(1, s.pullAnim.durationMs), 0, 1);
            s.pullAnim.entries.forEach((pe) => {
                const cur = pe.from + (pe.to - pe.from) * raw;
                if (cur <= 0.001 && pe.to === 0) {
                    s.assetPullProgressById.delete(pe.assetId);
                } else {
                    s.assetPullProgressById.set(pe.assetId, cur);
                }
            });
            openRack.applyAssetPullToOpenRack();
            s.needsRender = true;
            if (raw >= 1) {
                s.pullAnim = null;
            } else {
                hasActiveTweens = true;
            }
        }

        if (s.camTween) {
            const raw = clampNumber((now - s.camTween.startMs) / Math.max(1, s.camTween.durationMs), 0, 1);
            const eased = easeOutCubic(raw);
            s.azimuthDeg = normalizeAzimuthDeg(s.camTween.fromAz + s.camTween.deltaAz * eased);
            s.elevationDeg = clampNumber(
                s.camTween.fromEl + (s.camTween.toEl - s.camTween.fromEl) * eased,
                ELEVATION_MIN_DEG,
                ELEVATION_MAX_DEG
            );
            s.zoom = clampNumber(
                s.camTween.fromZoom + (s.camTween.toZoom - s.camTween.fromZoom) * eased,
                ZOOM_MIN,
                ZOOM_MAX
            );
            s.focusOffsetM = {
                x: s.camTween.fromOffset.x + (s.camTween.toOffset.x - s.camTween.fromOffset.x) * eased,
                y: s.camTween.fromOffset.y + (s.camTween.toOffset.y - s.camTween.fromOffset.y) * eased,
                z: s.camTween.fromOffset.z + (s.camTween.toOffset.z - s.camTween.fromOffset.z) * eased,
            };
            updateCameras();
            openRack.applyAssetPullToOpenRack();
            s.needsRender = true;
            if (raw >= 1) {
                s.camTween = null;
                emitState();
            } else {
                hasActiveTweens = true;
            }
        }

        if (!s.editorMode && s.alarmBeaconEntries.length > 0) {
            telemetryOverlays.applyAlarmBeaconPulses(now);
            s.needsRender = true;
            hasActiveTweens = true;
        }

        if (s.thermalVisualState.active && s.thermalAirflowParticles.length > 0) {
            thermalVisuals.applyThermalAirflowStep(now);
            s.needsRender = true;
            hasActiveTweens = true;
        }

        const pulsingLightStrip = Boolean(
            s.lightStripVisualState.active
            && s.lightStripVisualState.pulseHz > 0
            && s.lightStripEntries.length > 0
        );
        if (pulsingLightStrip) {
            const nowSec = now / 1000;
            const rawSin = 0.5 + 0.5 * Math.sin(nowSec * s.lightStripVisualState.pulseHz * Math.PI * 2);
            const shaped = s.lightStripVisualState.level >= 4 ? Math.pow(rawSin, 0.72) : rawSin;
            telemetryOverlays.applyLightStripWave(shaped);
            s.needsRender = true;
            hasActiveTweens = true;
        }

        const rotating = !s.camTween && computeAutoRotatingNow();
        if (rotating) {
            if (s.lastFrameTimeMs > 0) {
                const dtSec = Math.min(0.1, Math.max(0, (timestampMs - s.lastFrameTimeMs) / 1000));
                const speed = clampNumber(Number(s.initialViewConfig.speedDegPerSec) || 6, 1, 30);
                const sign = s.initialViewConfig.direction === 'ccw' ? 1 : -1;
                s.azimuthDeg = normalizeAzimuthDeg(s.azimuthDeg + sign * speed * dtSec);
                updateCameras();
                s.needsRender = true;
            }
            s.lastFrameTimeMs = timestampMs;
        } else {
            s.lastFrameTimeMs = 0;
        }

        if (s.needsRender) {
            s.needsRender = false;
            s.scene.updateMatrixWorld(true);
            s.renderer.render(s.scene, s.activeCamera);
            publishSelectedAnchor();
        }

        if (rotating || hasActiveTweens || s.needsRender) {
            requestLoop();
        }
    };

    function requestLoop() {
        if (s.disposed || !s.renderer || !s.frameActive || s.rafId !== null) return;
        s.rafId = window.requestAnimationFrame(renderFrame);
    }

    const stopLoop = () => {
        if (s.rafId !== null) {
            window.cancelAnimationFrame(s.rafId);
            s.rafId = null;
        }
        s.lastFrameTimeMs = 0;
    };

    const handleContextLost = (event) => {
        if (event && typeof event.preventDefault === 'function') {
            event.preventDefault();
        }
        stopLoop();
        if (!s.disposed && typeof onError === 'function') {
            onError('webgl-context-lost');
        }
    };

    const initialize = async () => {
        if (typeof window !== 'undefined' && window.__DISABLE_MICROMODULE_WEBGL__ === true) {
            if (!s.disposed && typeof onError === 'function') {
                onError('webgl-unavailable');
            }
            return;
        }
        let loadedThree = null;
        try {
            const mod = await import('three');
            loadedThree = mod.default || mod;
        } catch (err) {
            if (!s.disposed && typeof onError === 'function') {
                onError('three-load-failed');
            }
            return;
        }
        if (s.disposed) return;

        const THREE = loadedThree;
        s.THREE = THREE;
        try {
            if (typeof rendererFactory === 'function') {
                s.renderer = rendererFactory(THREE, { viewportW: s.viewportW, viewportH: s.viewportH });
            } else {
                if (typeof document !== 'undefined') {
                    const probe = document.createElement('canvas');
                    const pgl = probe.getContext('webgl2') || probe.getContext('webgl');
                    if (pgl) {
                        const ext = pgl.getExtension('WEBGL_debug_renderer_info');
                        const rName = ext ? String(pgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
                        s.isSoftwareWebGL = /SwiftShader|llvmpipe|Software/i.test(rName);
                        const lose = pgl.getExtension('WEBGL_lose_context');
                        if (lose) lose.loseContext();
                    }
                }
                s.renderer = new THREE.WebGLRenderer({
                    antialias: !s.isSoftwareWebGL,
                    alpha: true,
                    powerPreference: 'high-performance',
                });
            }
        } catch (err) {
            s.renderer = null;
            if (!s.disposed && typeof onError === 'function') {
                onError('webgl-unavailable');
            }
            return;
        }

        const dpr = s.isSoftwareWebGL
            ? 1
            : (typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1);
        if (typeof s.renderer.setPixelRatio === 'function') {
            s.renderer.setPixelRatio(dpr);
        }
        if (typeof s.renderer.setSize === 'function') {
            s.renderer.setSize(s.viewportW, s.viewportH, false);
        }
        if (s.renderer.domElement) {
            s.renderer.domElement.style.width = '100%';
            s.renderer.domElement.style.height = '100%';
            s.renderer.domElement.style.display = 'block';
            s.renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

            if (container) {
                while (container.firstChild) {
                    container.removeChild(container.firstChild);
                }
                container.appendChild(s.renderer.domElement);
            }
        }

        s.sharedTextures = acquireSharedTextures(THREE);
        s.scene = new THREE.Scene();

        // Balanced three-point studio lighting
        const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.96);
        hemiLight.position.set(0, 12, 0);
        s.scene.add(hemiLight);

        const keyLight = new THREE.DirectionalLight(0xffffff, 0.82);
        keyLight.position.set(6, 11, 8);
        s.scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
        fillLight.position.set(-8, 7, -6);
        s.scene.add(fillLight);

        const floorGeo = new THREE.PlaneGeometry(36, 36);
        const floorMat = new THREE.MeshBasicMaterial({
            map: s.sharedTextures.floorGrid,
        });
        s.floorMesh = new THREE.Mesh(floorGeo, floorMat);
        s.floorMesh.rotation.x = -Math.PI / 2;
        s.floorMesh.position.set(-2.2, -0.082, 0);
        s.scene.add(s.floorMesh);

        s.perspCamera = new THREE.PerspectiveCamera(36, Math.max(0.05, s.viewportW / Math.max(1, s.viewportH)), 0.1, 100);
        s.orthoCamera = new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 50);
        s.activeCamera = s.perspCamera;

        if (s.currentConfig) {
            s.lastStructureSig = computeStructureGeometrySig(s.currentConfig);
            s.lastAppearanceSig = JSON.stringify(s.currentConfig.appearance || {});
            buildSceneFromConfig();
        }
        emitState();
    };

    const initializationPromise = initialize();

    const isHierarchyVisible = (obj) => {
        let cur = obj;
        while (cur) {
            if (cur.visible === false) return false;
            cur = cur.parent;
        }
        return true;
    };

    return {
        whenReady() {
            return initializationPromise;
        },

        setConfig(nextConfig, { preserveCamera = false } = {}) {
            if (s.disposed || !nextConfig) return;
            const isFirstConfig = !s.currentConfig;
            s.currentConfig = nextConfig;
            s.currentLayout = computeMicroModuleLayout(nextConfig);

            const v = nextConfig.view && typeof nextConfig.view === 'object' ? nextConfig.view : {};
            const nextInitial = {
                azimuthDeg: Number.isFinite(Number(v.azimuthDeg)) ? normalizeAzimuthDeg(Number(v.azimuthDeg)) : 40,
                elevationDeg: Number.isFinite(Number(v.elevationDeg)) ? clampNumber(Number(v.elevationDeg), ELEVATION_MIN_DEG, ELEVATION_MAX_DEG) : 20,
                zoom: Number.isFinite(Number(v.zoom)) ? clampNumber(Number(v.zoom), ZOOM_MIN, ZOOM_MAX) : 1,
                autoRotate: v.autoRotate !== false,
                direction: v.direction === 'ccw' ? 'ccw' : 'cw',
                speedDegPerSec: Number.isFinite(Number(v.speedDegPerSec)) ? clampNumber(Number(v.speedDegPerSec), 1, 30) : 6,
                resumeDelayMs: Number.isInteger(Number(v.resumeDelayMs)) ? clampNumber(Number(v.resumeDelayMs), 0, 60000) : 5000,
            };
            const anglesChanged = s.initialViewConfig.azimuthDeg !== nextInitial.azimuthDeg
                || s.initialViewConfig.elevationDeg !== nextInitial.elevationDeg
                || s.initialViewConfig.zoom !== nextInitial.zoom;
            const delayChanged = s.initialViewConfig.resumeDelayMs !== nextInitial.resumeDelayMs;
            s.initialViewConfig = nextInitial;

            if (isFirstConfig || (!preserveCamera && anglesChanged)) {
                s.azimuthDeg = s.initialViewConfig.azimuthDeg;
                s.elevationDeg = s.initialViewConfig.elevationDeg;
                s.zoom = s.initialViewConfig.zoom;
                if (isFirstConfig) {
                    s.userAutoRotateEnabled = s.initialViewConfig.autoRotate;
                    s.idleReady = true;
                }
            } else if (delayChanged && s.resumeTimerId !== null) {
                scheduleIdleResume();
            }

            const nextStructureSig = computeStructureGeometrySig(nextConfig);
            const nextAppearanceSig = JSON.stringify(nextConfig.appearance || {});

            if (s.THREE && s.scene) {
                if (!s.modelRoot || nextStructureSig !== s.lastStructureSig) {
                    s.lastStructureSig = nextStructureSig;
                    s.lastAppearanceSig = nextAppearanceSig;
                    buildSceneFromConfig();
                } else if (nextAppearanceSig !== s.lastAppearanceSig) {
                    s.lastAppearanceSig = nextAppearanceSig;
                    applyBackgroundMode();
                    telemetryOverlays.syncLightStripVisuals();
                    thermalVisuals.syncThermalVisuals();
                    updateCameras();
                    applyInsideCutawayAndSelection();
                    s.scene.updateMatrixWorld(true);
                    publishSelectedAnchor();
                    s.needsRender = true;
                    requestLoop();
                } else {
                    telemetryOverlays.syncLightStripVisuals();
                    thermalVisuals.syncThermalVisuals();
                    updateCameras();
                    s.scene.updateMatrixWorld(true);
                    publishSelectedAnchor();
                    s.needsRender = true;
                    requestLoop();
                }
                emitState();
            }
        },

        setThermalOverlay(override) {
            if (s.disposed) return;
            s.thermalOverlayOverride = override && typeof override === 'object'
                ? {
                    enabled: typeof override.enabled === 'boolean' ? override.enabled : undefined,
                    showHeatmap: typeof override.showHeatmap === 'boolean' ? override.showHeatmap : undefined,
                    showAirflow: typeof override.showAirflow === 'boolean' ? override.showAirflow : undefined,
                }
                : null;
            if (s.THREE && s.scene && s.modelRoot) {
                thermalVisuals.syncThermalVisuals();
                s.scene.updateMatrixWorld(true);
                s.needsRender = true;
                requestLoop();
            }
        },

        setTelemetry(nextSnapshot) {
            if (s.disposed) return;
            const safeSnap = nextSnapshot && typeof nextSnapshot === 'object' ? nextSnapshot : null;
            const rackAssetsSig = safeSnap && safeSnap.byUid
                ? Object.keys(safeSnap.byUid)
                    .filter((k) => safeSnap.byUid[k] && safeSnap.byUid[k].kind === 'asset')
                    .sort()
                    .map((k) => [
                        k,
                        safeSnap.byUid[k].totalU || 0,
                        (safeSnap.byUid[k].assets || []).map((a) => `${a.id}:${a.uRange}:${a.name}:${a.model || ''}`),
                    ])
                : [];
            const nextOverlaySig = safeSnap
                ? JSON.stringify({
                    alarmUids: safeSnap.alarmUids || [],
                    alarmByUid: safeSnap.alarmByUid || null,
                    rackColorByUid: safeSnap.rackColorByUid || {},
                })
                : '';
            const nextLightStripSig = safeSnap ? JSON.stringify(safeSnap.lightStrip || null) : '';
            const nextThermalSig = safeSnap ? JSON.stringify(safeSnap.thermal || null) : '';
            const nextScreensSig = safeSnap ? JSON.stringify(safeSnap.screens || null) : '';
            const nextOpenRackAssetsSig = JSON.stringify(rackAssetsSig);
            const nextSig = safeSnap
                ? `${nextOverlaySig}|${nextLightStripSig}|${nextThermalSig}|${nextScreensSig}|${nextOpenRackAssetsSig}`
                : '';
            if (nextSig === s.lastTelemetrySig) return;
            const overlayChanged = nextOverlaySig !== s.lastOverlaySig;
            const lightStripChanged = nextLightStripSig !== s.lastLightStripSig;
            const thermalChanged = nextThermalSig !== s.lastThermalSig;
            const screensChanged = nextScreensSig !== s.lastScreensSig;
            const openRackAssetsChanged = nextOpenRackAssetsSig !== s.lastOpenRackAssetsSig;
            s.lastTelemetrySig = nextSig;
            s.lastOverlaySig = nextOverlaySig;
            s.lastLightStripSig = nextLightStripSig;
            s.lastThermalSig = nextThermalSig;
            s.lastScreensSig = nextScreensSig;
            s.lastOpenRackAssetsSig = nextOpenRackAssetsSig;
            s.currentTelemetry = safeSnap;
            if (s.THREE && s.scene && s.modelRoot) {
                if (overlayChanged) {
                    telemetryOverlays.applyTelemetryOverlays();
                } else if (screensChanged) {
                    telemetryOverlays.applyLiveScreenTextures();
                }
                if (lightStripChanged) {
                    telemetryOverlays.syncLightStripVisuals();
                }
                if (thermalChanged) {
                    thermalVisuals.syncThermalVisuals();
                }
                if (s.openRackUid && openRackAssetsChanged) {
                    openRack.rebuildOpenRackGeometry(s.openRackUid);
                }
                if (overlayChanged || openRackAssetsChanged) {
                    applyInsideCutawayAndSelection();
                }
                s.scene.updateMatrixWorld(true);
                if (overlayChanged || openRackAssetsChanged) {
                    publishSelectedAnchor();
                }
                s.needsRender = true;
                requestLoop();
            }
        },

        resize(width, height) {
            if (s.disposed) return;
            const nextW = Math.max(1, Math.round(Number(width) || 1));
            const nextH = Math.max(1, Math.round(Number(height) || 1));
            if (nextW === s.viewportW && nextH === s.viewportH) return;
            s.viewportW = nextW;
            s.viewportH = nextH;
            if (s.renderer) {
                if (typeof s.renderer.setSize === 'function') {
                    s.renderer.setSize(s.viewportW, s.viewportH, false);
                }
                updateCameras();
                if (s.scene) s.scene.updateMatrixWorld(true);
                publishSelectedAnchor();
                s.needsRender = true;
                requestLoop();
            }
            emitState();
        },

        setActive(active) {
            if (s.disposed) return;
            const nextActive = Boolean(active);
            if (s.frameActive === nextActive) return;
            s.frameActive = nextActive;
            if (!s.frameActive) {
                stopLoop();
                clearResumeTimer();
            } else {
                s.lastFrameTimeMs = 0;
                if (s.userAutoRotateEnabled && s.viewMode === 'orbit' && !s.selectedUid && !s.isPointerInteracting) {
                    s.idleReady = true;
                }
                s.needsRender = true;
                requestLoop();
            }
            emitState();
        },

        onInteractionStart() {
            if (s.disposed) return;
            s.isPointerInteracting = true;
            s.camTween = null;
            s.idleReady = false;
            clearResumeTimer();
            emitState();
        },

        onInteractionEnd() {
            if (s.disposed) return;
            s.isPointerInteracting = false;
            scheduleIdleResume();
            emitState();
            requestLoop();
        },

        applyOrbitDelta(dx, dy) {
            if (s.disposed || s.viewMode === 'top') return;
            s.camTween = null;
            s.azimuthDeg = normalizeAzimuthDeg(s.azimuthDeg - dx * 0.42);
            s.elevationDeg = clampNumber(s.elevationDeg + dy * 0.32, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG);
            updateCameras();
            openRack.applyAssetPullToOpenRack();
            if (s.viewMode === 'inside') {
                applyInsideCutawayAndSelection();
            }
            if (s.scene) s.scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            s.needsRender = true;
            requestLoop();
            emitState();
        },

        applyZoomFactor(factor) {
            if (s.disposed || !Number.isFinite(factor) || factor <= 0) return;
            s.camTween = null;
            s.zoom = clampNumber(s.zoom * factor, ZOOM_MIN, ZOOM_MAX);
            updateCameras();
            openRack.applyAssetPullToOpenRack();
            if (s.viewMode === 'inside') {
                applyInsideCutawayAndSelection();
            }
            if (s.scene) s.scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            s.needsRender = true;
            requestLoop();
            emitState();
        },

        setAutoRotatePreference(enabled) {
            if (s.disposed) return;
            s.userAutoRotateEnabled = Boolean(enabled);
            clearResumeTimer();
            s.idleReady = s.userAutoRotateEnabled;
            emitState();
            if (s.userAutoRotateEnabled) {
                s.needsRender = true;
                requestLoop();
            }
        },

        setCockpitPanelsVisible(modeOrVisible) {
            if (s.disposed) return;
            if (modeOrVisible === 'sidePanels' || modeOrVisible === 'topOnly' || modeOrVisible === 'none') {
                s.cockpitLayoutMode = modeOrVisible;
            } else {
                s.cockpitLayoutMode = modeOrVisible ? 'sidePanels' : 'none';
            }
        },

        setSelectedUid(uid) {
            if (s.disposed) return;
            const rawDesired = uid ? String(uid) : null;

            if (!s.currentLayout || !s.THREE || !s.scene) {
                s.pendingSelectedUid = rawDesired;
                if (s.currentLayout) {
                    s.selectedUid = rawDesired && s.currentLayout.allByUid[rawDesired] && s.currentLayout.allByUid[rawDesired].visible
                        ? rawDesired
                        : null;
                } else {
                    s.selectedUid = rawDesired;
                }
                if (s.selectedUid) {
                    clearResumeTimer();
                    s.idleReady = false;
                }
                return;
            }

            s.pendingSelectedUid = undefined;
            const normalized = rawDesired && s.currentLayout.allByUid[rawDesired] && s.currentLayout.allByUid[rawDesired].visible
                ? rawDesired
                : null;
            if (s.selectedUid === normalized) {
                publishSelectedAnchor();
                return;
            }
            s.selectedUid = normalized;
            clearResumeTimer();
            if (s.selectedUid) {
                s.idleReady = false;
            } else {
                scheduleIdleResume();
            }
            openRack.syncOpenRackSelection({ animate: true, adjustCamera: true });
            updateCameras();
            applyInsideCutawayAndSelection();
            s.scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            s.needsRender = true;
            requestLoop();
            emitState();
        },

        setSelectedAssetId(assetId) {
            if (s.disposed) return;
            const nextId = assetId !== undefined && assetId !== null && String(assetId).trim() !== ''
                ? String(assetId).trim()
                : null;
            if (s.selectedAssetId === nextId) return;

            const entries = [];
            const affectedIds = new Set(Array.from(s.assetPullProgressById.keys()));
            if (s.selectedAssetId) affectedIds.add(s.selectedAssetId);
            if (nextId) affectedIds.add(nextId);

            affectedIds.forEach((idStr) => {
                const fromVal = s.assetPullProgressById.get(idStr) || 0;
                const toVal = idStr === nextId ? 1 : 0;
                if (Math.abs(fromVal - toVal) > 0.001) {
                    entries.push({ assetId: idStr, from: fromVal, to: toVal });
                }
            });

            s.selectedAssetId = nextId;
            if (s.THREE && s.scene && s.modelRoot && s.openRackUid) {
                openRack.rebuildOpenRackGeometry(s.openRackUid);
                if (entries.length > 0) {
                    s.pullAnim = {
                        startMs: getNowMs(),
                        durationMs: 260,
                        entries,
                    };
                } else {
                    s.pullAnim = null;
                }
                s.scene.updateMatrixWorld(true);
                publishSelectedAnchor();
                s.needsRender = true;
                requestLoop();
            }
        },

        setViewMode(nextMode) {
            if (s.disposed) return;
            let targetMode = ['orbit', 'top', 'inside'].includes(nextMode) ? nextMode : 'orbit';
            if (targetMode === 'inside' && s.currentLayout && s.currentLayout.rowMode === 'single') {
                targetMode = 'orbit';
            }
            if (targetMode === s.viewMode) return;

            s.camTween = null;
            if (targetMode !== 'orbit') {
                s.savedPreRackCamera = null;
                s.focusOffsetM = { x: 0, y: 0, z: 0 };
            }

            if (targetMode === 'inside' && s.viewMode !== 'inside') {
                s.savedPreInsideState = {
                    viewMode: s.viewMode,
                    azimuthDeg: s.azimuthDeg,
                    elevationDeg: s.elevationDeg,
                    zoom: s.zoom,
                };
                const selItem = s.selectedUid && s.currentLayout && s.currentLayout.allByUid[s.selectedUid];
                if (selItem && selItem.rowKey === 'A' && s.currentLayout.rowMode === 'double') {
                    s.azimuthDeg = 142;
                    s.elevationDeg = 26;
                } else {
                    s.azimuthDeg = 38;
                    s.elevationDeg = 26;
                }
                s.zoom = Math.max(s.zoom, 1.04);
            } else if (targetMode !== 'inside') {
                s.savedPreInsideState = null;
            }

            s.viewMode = targetMode;
            clearResumeTimer();
            if (s.viewMode === 'orbit') {
                scheduleIdleResume();
            } else {
                s.idleReady = false;
            }
            updateCameras();
            openRack.applyAssetPullToOpenRack();
            applyInsideCutawayAndSelection();
            if (s.scene) s.scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            s.needsRender = true;
            requestLoop();
            emitState();
        },

        exitInsideView() {
            if (s.disposed || s.viewMode !== 'inside') return;
            s.camTween = null;
            if (s.savedPreInsideState) {
                s.viewMode = s.savedPreInsideState.viewMode === 'top' ? 'top' : 'orbit';
                s.azimuthDeg = s.savedPreInsideState.azimuthDeg;
                s.elevationDeg = s.savedPreInsideState.elevationDeg;
                s.zoom = s.savedPreInsideState.zoom;
                s.savedPreInsideState = null;
            } else {
                s.viewMode = 'orbit';
            }
            if (s.viewMode === 'orbit') {
                scheduleIdleResume();
            }
            updateCameras();
            openRack.applyAssetPullToOpenRack();
            applyInsideCutawayAndSelection();
            if (s.scene) s.scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            s.needsRender = true;
            requestLoop();
            emitState();
        },

        focusDevice(uid, { enterInside = false } = {}) {
            if (s.disposed || !s.currentLayout) return;
            const item = uid && s.currentLayout.allByUid[uid];
            if (!item || !item.visible) return;
            s.selectedUid = item.uid;
            s.pendingSelectedUid = undefined;
            clearResumeTimer();
            s.idleReady = false;
            s.camTween = null;

            if (enterInside && s.currentLayout.rowMode === 'double') {
                s.savedPreRackCamera = null;
                s.focusOffsetM = { x: 0, y: 0, z: 0 };
                if (s.viewMode !== 'inside') {
                    s.savedPreInsideState = {
                        viewMode: s.viewMode,
                        azimuthDeg: s.azimuthDeg,
                        elevationDeg: s.elevationDeg,
                        zoom: s.zoom,
                    };
                }
                s.viewMode = 'inside';
                s.azimuthDeg = item.rowKey === 'A' ? 142 : 38;
                s.elevationDeg = 26;
                s.zoom = 1.06;
            }
            openRack.syncOpenRackSelection({ animate: true, adjustCamera: !enterInside });
            updateCameras();
            openRack.applyAssetPullToOpenRack();
            applyInsideCutawayAndSelection();
            if (s.scene) s.scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            s.needsRender = true;
            requestLoop();
            emitState();
            if (typeof onSelect === 'function') {
                onSelect(s.selectedUid);
            }
        },

        pickAtNormalized(u, v) {
            if (s.disposed || !s.THREE || !s.activeCamera || !s.scene || !s.raycastObjects.length) return null;
            const THREE = s.THREE;
            s.scene.updateMatrixWorld(true);
            s.activeCamera.updateMatrixWorld(true);

            const ndcX = u * 2 - 1;
            const ndcY = -(v * 2 - 1);
            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), s.activeCamera);

            const occludingRow = determineOccludingRowKey();
            const occludingEnds = determineOccludingEndKeys();
            const allTargets = s.openRackRaycastObjects.length > 0
                ? s.raycastObjects.concat(s.openRackRaycastObjects)
                : s.raycastObjects;
            const candidates = allTargets.filter((m) => {
                if (!isHierarchyVisible(m)) return false;
                const ud = m.userData;
                if (!ud) return true;
                if (occludingRow && ud.rowKey === occludingRow) return false;
                if (occludingEnds.length > 0 && ud.endKey && occludingEnds.includes(ud.endKey)) return false;
                return true;
            });

            const hits = raycaster.intersectObjects(candidates, false);
            const firstObj = hits.length > 0 ? hits[0].object : null;
            const firstUd = (firstObj && firstObj.userData) || null;

            if (firstUd && firstUd.kind === 'device' && firstUd.subKind === 'rackAsset') {
                const hitUid = firstUd.uid;
                const hitAssetId = String(firstUd.assetId);
                if (s.selectedUid !== hitUid) {
                    this.setSelectedUid(hitUid);
                    if (typeof onSelect === 'function') {
                        onSelect(hitUid);
                    }
                }
                this.setSelectedAssetId(hitAssetId);
                if (typeof onSelectAsset === 'function') {
                    onSelectAsset({ uid: hitUid, assetId: hitAssetId });
                }
                return hitUid;
            }

            const hitUid = firstUd && firstUd.kind === 'device'
                ? firstUd.uid
                : null;
            const hadSelectedAsset = s.selectedAssetId !== null;
            if (s.selectedUid === hitUid && hadSelectedAsset) {
                this.setSelectedAssetId(null);
                if (typeof onSelectAsset === 'function') {
                    onSelectAsset({ uid: hitUid, assetId: null });
                }
                return hitUid;
            }

            this.setSelectedUid(hitUid);
            if (hadSelectedAsset && typeof onSelectAsset === 'function') {
                onSelectAsset({ uid: hitUid, assetId: null });
            }
            if (typeof onSelect === 'function') {
                onSelect(hitUid);
            }
            return hitUid;
        },

        flushAnimations() {
            if (s.disposed) return;
            if (s.doorAnim) {
                s.doorOpenProgress = s.doorAnim.to;
                const finishedTo = s.doorAnim.to;
                s.doorAnim = null;
                if (finishedTo <= 0.001) {
                    openRack.clearOpenRackVisuals();
                } else {
                    openRack.applyDoorProgressToOpenRack();
                }
            }
            if (s.pullAnim) {
                s.pullAnim.entries.forEach((pe) => {
                    if (pe.to <= 0.001) {
                        s.assetPullProgressById.delete(pe.assetId);
                    } else {
                        s.assetPullProgressById.set(pe.assetId, pe.to);
                    }
                });
                s.pullAnim = null;
                openRack.applyAssetPullToOpenRack();
            }
            if (s.camTween) {
                s.azimuthDeg = normalizeAzimuthDeg(s.camTween.fromAz + s.camTween.deltaAz);
                s.elevationDeg = clampNumber(s.camTween.toEl, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG);
                s.zoom = clampNumber(s.camTween.toZoom, ZOOM_MIN, ZOOM_MAX);
                s.focusOffsetM = { ...s.camTween.toOffset };
                s.camTween = null;
                updateCameras();
                openRack.applyAssetPullToOpenRack();
            }
            if (s.THREE && s.scene && s.activeCamera) {
                applyInsideCutawayAndSelection();
                s.scene.updateMatrixWorld(true);
                if (s.renderer) {
                    s.renderer.render(s.scene, s.activeCamera);
                }
                publishSelectedAnchor();
                emitState();
            }
        },

        stepPulseAtMs(timestampMs = 0) {
            if (s.disposed || !s.THREE || !s.scene) return;
            const ts = Number.isFinite(timestampMs) ? timestampMs : 0;
            if (s.alarmBeaconEntries.length > 0) {
                telemetryOverlays.applyAlarmBeaconPulses(ts);
            }
            if (s.thermalVisualState.active && s.thermalAirflowParticles.length > 0) {
                thermalVisuals.applyThermalAirflowStep(ts);
            }
            if (
                s.lightStripVisualState.active
                && s.lightStripVisualState.pulseHz > 0
                && s.lightStripEntries.length > 0
            ) {
                const nowSec = ts / 1000;
                const rawSin = 0.5 + 0.5 * Math.sin(nowSec * s.lightStripVisualState.pulseHz * Math.PI * 2);
                const shaped = s.lightStripVisualState.level >= 4 ? Math.pow(rawSin, 0.72) : rawSin;
                telemetryOverlays.applyLightStripWave(shaped);
            }
            s.scene.updateMatrixWorld(true);
            if (s.renderer && s.activeCamera) {
                s.renderer.render(s.scene, s.activeCamera);
            }
        },

        getCameraAngles() {
            return {
                azimuthDeg: Math.round(s.azimuthDeg),
                elevationDeg: Math.round(s.elevationDeg),
                zoom: Math.round(s.zoom * 100) / 100,
            };
        },

        projectWorldPoint(xM, yM, zM) {
            if (s.disposed || !s.THREE || !s.activeCamera || !s.scene) return null;
            s.scene.updateMatrixWorld(true);
            s.activeCamera.updateMatrixWorld(true);
            const projected = new s.THREE.Vector3(
                Number(xM) || 0,
                Number(yM) || 0,
                Number(zM) || 0
            ).project(s.activeCamera);
            const u = projected.x * 0.5 + 0.5;
            const v = -projected.y * 0.5 + 0.5;
            return {
                u,
                v,
                x: u * s.viewportW,
                y: v * s.viewportH,
                ndcZ: projected.z,
            };
        },

        getDebugStats() {
            const readRowOpacity = (rk) => {
                const body = s.rowVisualBuckets[rk].find((e) => !e.isLine && !e.isLabel);
                if (!body || !body.mesh) return null;
                const mat = Array.isArray(body.mesh.material) ? body.mesh.material[0] : body.mesh.material;
                return mat ? mat.opacity : null;
            };
            let projectedBounds = null;
            if (s.THREE && s.modelRoot && s.activeCamera) {
                s.scene.updateMatrixWorld(true);
                s.activeCamera.updateMatrixWorld(true);
                const box = new s.THREE.Box3();
                s.modelRoot.traverse((node) => {
                    if (!node || !node.isMesh || !isHierarchyVisible(node)) return;
                    if (node.userData && node.userData.excludeFromBounds) return;
                    box.expandByObject(node);
                });
                if (!box.isEmpty()) {
                    let minX = Infinity;
                    let maxX = -Infinity;
                    let minY = Infinity;
                    let maxY = -Infinity;
                    const xs = [box.min.x, box.max.x];
                    const ys = [box.min.y, box.max.y];
                    const zs = [box.min.z, box.max.z];
                    xs.forEach((px) => {
                        ys.forEach((py) => {
                            zs.forEach((pz) => {
                                const v = new s.THREE.Vector3(px, py, pz).project(s.activeCamera);
                                const sx = (v.x * 0.5 + 0.5) * s.viewportW;
                                const sy = (-v.y * 0.5 + 0.5) * s.viewportH;
                                if (sx < minX) minX = sx;
                                if (sx > maxX) maxX = sx;
                                if (sy < minY) minY = sy;
                                if (sy > maxY) maxY = sy;
                            });
                        });
                    });
                    projectedBounds = { minX, maxX, minY, maxY };
                }
            }
            const nameplateTexts = {};
            s.dynamicTextureCache.forEach((tex, key) => {
                if (key.startsWith('label:')) {
                    nameplateTexts[key] = tex && tex.__mm3dText;
                }
            });
            const screenTexts = {};
            s.screenMeshesBySlot.forEach((info, slotId) => {
                const mapTex = info && info.mesh && info.mesh.material && info.mesh.material.map;
                screenTexts[slotId] = mapTex ? mapTex.__mm3dText : null;
            });
            const selAssetEntry = s.selectedAssetId
                ? s.openRackAssetEntries.find((e) => e.assetId === String(s.selectedAssetId))
                : null;
            const pulledAssetOffsetZ = selAssetEntry
                ? Math.round((selAssetEntry.group.position.z - selAssetEntry.baseZ) * 1000) / 1000
                : 0;
            const alarmBeaconByUid = {};
            s.alarmBeaconEntries.forEach((entry) => {
                alarmBeaconByUid[entry.uid] = {
                    level: entry.level,
                    colorHex: entry.colorHex,
                    pulseHz: entry.pulseHz,
                    wave: entry.lastWave,
                    ringScales: entry.lastRingScales,
                    ringOpacities: entry.lastRingOpacities,
                };
            });
            return {
                ready: Boolean(s.renderer && s.scene),
                viewMode: s.viewMode,
                selectedUid: s.selectedUid,
                selectedAssetId: s.selectedAssetId,
                openRackUid: s.openRackUid,
                doorOpenProgress: Math.round(s.doorOpenProgress * 1000) / 1000,
                openRackAssetCount: s.openRackAssetEntries.length,
                pulledAssetOffsetZ,
                viewportW: s.viewportW,
                viewportH: s.viewportH,
                structureBuildCount: s.structureBuildCount,
                textureCreateCount: s.textureCreateCount,
                cachedTextureCount: s.dynamicTextureCache.size,
                selectionChildCount: s.selectionGroup ? s.selectionGroup.children.length : 0,
                telemetryChildCount: s.telemetryOverlayGroup ? s.telemetryOverlayGroup.children.length : 0,
                alarmOverlayCount: s.alarmOverlayCount,
                alarmBeaconCount: s.alarmBeaconEntries.length,
                alarmBeaconByUid,
                rackIndicatorCount: s.rackIndicatorCount,
                lightStripActive: s.lightStripVisualState.active,
                lightStripIsAlarm: s.lightStripVisualState.isAlarm,
                lightStripAlarmLevel: s.lightStripVisualState.level,
                lightStripColorHex: s.lightStripVisualState.colorHex,
                lightStripPulseHz: s.lightStripVisualState.pulseHz,
                lightStripMeshCount: s.lightStripGroup ? s.lightStripGroup.children.length : 0,
                thermalActive: s.thermalVisualState.active,
                thermalShowHeatmap: s.thermalVisualState.showHeatmap,
                thermalShowAirflow: s.thermalVisualState.showAirflow,
                thermalMeshCount: s.thermalGroup ? s.thermalGroup.children.length : 0,
                thermalParticleCount: s.thermalAirflowParticles.length,
                thermalFirstParticleT: s.thermalAirflowParticles.length > 0 ? s.thermalAirflowParticles[0].lastT : 0,
                traysVisible: s.traysGroup ? s.traysGroup.visible : false,
                roofVisible: s.roofGroup ? s.roofGroup.visible : false,
                occludingRow: determineOccludingRowKey(),
                occludingEnds: determineOccludingEndKeys(),
                rowOpacity: {
                    A: readRowOpacity('A'),
                    B: readRowOpacity('B'),
                },
                projectedBounds,
                nameplateTexts,
                screenTexts,
            };
        },

        reset() {
            if (s.disposed) return;
            s.savedPreInsideState = null;
            s.savedPreRackCamera = null;
            s.camTween = null;
            s.focusOffsetM = { x: 0, y: 0, z: 0 };
            s.selectedAssetId = null;
            s.assetPullProgressById.clear();
            s.pullAnim = null;
            openRack.clearOpenRackVisuals();
            s.viewMode = 'orbit';
            s.selectedUid = null;
            s.pendingSelectedUid = undefined;
            s.azimuthDeg = s.initialViewConfig.azimuthDeg;
            s.elevationDeg = s.initialViewConfig.elevationDeg;
            s.zoom = s.initialViewConfig.zoom;
            clearResumeTimer();
            s.idleReady = s.userAutoRotateEnabled;
            updateCameras();
            applyInsideCutawayAndSelection();
            if (s.scene) s.scene.updateMatrixWorld(true);
            publishSelectedAnchor();
            if (typeof onSelectAsset === 'function') {
                onSelectAsset({ uid: null, assetId: null });
            }
            if (typeof onSelect === 'function') {
                onSelect(null);
            }
            s.needsRender = true;
            requestLoop();
            emitState();
        },

        dispose() {
            if (s.disposed) return;
            s.disposed = true;
            stopLoop();
            clearResumeTimer();
            s.camTween = null;
            s.doorAnim = null;
            s.pullAnim = null;
            s.assetPullProgressById.clear();
            s.deviceClosedVisualsByUid.clear();
            s.openRackRaycastObjects = [];
            s.openRackAssetEntries = [];
            s.openRackDoorPivots = null;
            s.alarmBeaconEntries = [];
            s.lightStripEntries = [];
            s.lightStripGeometrySig = '';
            thermalVisuals.clearThermalGroup();
            if (s.renderer && s.renderer.domElement) {
                s.renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
                if (s.renderer.domElement.parentNode) {
                    s.renderer.domElement.parentNode.removeChild(s.renderer.domElement);
                }
            }
            if (s.modelRoot && s.scene) {
                s.scene.remove(s.modelRoot);
                disposeObjectTree(s.modelRoot, null);
                s.modelRoot = null;
            }
            if (s.floorMesh && s.scene) {
                s.scene.remove(s.floorMesh);
                disposeObjectTree(s.floorMesh, []);
                s.floorMesh = null;
            }
            if (s.contactShadowTexture && typeof s.contactShadowTexture.dispose === 'function') {
                s.contactShadowTexture.dispose();
                s.contactShadowTexture = null;
            }
            s.dynamicTextureCache.forEach((tex) => {
                if (tex && typeof tex.dispose === 'function') {
                    tex.dispose();
                }
            });
            s.dynamicTextureCache.clear();
            s.slotTextureKeys.clear();
            s.screenMeshesBySlot.clear();
            if (s.renderer) {
                if (typeof s.renderer.forceContextLoss === 'function') {
                    try {
                        s.renderer.forceContextLoss();
                    } catch (ctxErr) {
                        // Ignore context loss errors during teardown
                    }
                }
                if (typeof s.renderer.dispose === 'function') {
                    s.renderer.dispose();
                }
                s.renderer = null;
            }
            if (s.sharedTextures) {
                releaseSharedTextures();
                s.sharedTextures = null;
            }
            s.scene = null;
            s.perspCamera = null;
            s.orthoCamera = null;
            s.activeCamera = null;
            s.raycastObjects = [];
        },
    };
};
