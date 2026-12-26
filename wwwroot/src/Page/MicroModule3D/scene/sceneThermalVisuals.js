import {
    buildThermalFieldFromSnapshot,
    interpolateThermalColorRgb,
    normalizeThermalOverlayConfig,
} from '../telemetry';
import { clampNumber } from '../controls';
import { MM_TO_M, disposeObjectTree } from './sceneTexturesAndDispose';

const sampleQuadraticPoint = (p0, p1, p2, tVal) => {
    const inv = 1 - tVal;
    return {
        x: inv * inv * p0.x + 2 * inv * tVal * p1.x + tVal * tVal * p2.x,
        y: inv * inv * p0.y + 2 * inv * tVal * p1.y + tVal * tVal * p2.y,
        z: inv * inv * p0.z + 2 * inv * tVal * p1.z + tVal * tVal * p2.z,
    };
};

const sampleQuadraticTangent = (p0, p1, p2, tVal) => {
    const inv = 1 - tVal;
    return {
        x: 2 * inv * (p1.x - p0.x) + 2 * tVal * (p2.x - p1.x),
        y: 2 * inv * (p1.y - p0.y) + 2 * tVal * (p2.y - p1.y),
        z: 2 * inv * (p1.z - p0.z) + 2 * tVal * (p2.z - p1.z),
    };
};

export const createSceneThermalVisuals = (s, deps) => {
    const { getNowMs } = deps;

    const resolveEffectiveThermalState = () => {
        const cfgTherm = normalizeThermalOverlayConfig(s.currentConfig && s.currentConfig.thermalOverlay);
        const effEnabled = s.thermalOverlayOverride && typeof s.thermalOverlayOverride.enabled === 'boolean'
            ? s.thermalOverlayOverride.enabled
            : cfgTherm.enabled;
        const showHeatmap = s.thermalOverlayOverride && typeof s.thermalOverlayOverride.showHeatmap === 'boolean'
            ? s.thermalOverlayOverride.showHeatmap
            : cfgTherm.showHeatmap;
        const showAirflow = s.thermalOverlayOverride && typeof s.thermalOverlayOverride.showAirflow === 'boolean'
            ? s.thermalOverlayOverride.showAirflow
            : cfgTherm.showAirflow;
        const field = (s.currentTelemetry && s.currentTelemetry.thermal)
            || buildThermalFieldFromSnapshot(
                s.currentConfig,
                (s.currentTelemetry && s.currentTelemetry.byUid) || {},
                (s.currentTelemetry && s.currentTelemetry.thermalSensorReadings) || {}
            );
        return {
            active: Boolean(effEnabled && (showHeatmap || showAirflow)),
            showHeatmap: Boolean(effEnabled && showHeatmap),
            showAirflow: Boolean(effEnabled && showAirflow),
            minTempC: cfgTherm.minTempC,
            maxTempC: cfgTherm.maxTempC,
            avgTempC: field.avgTempC,
            peakTempC: field.peakTempC,
            peakCode: field.peakCode || '',
            sourceMode: field.sourceMode || 'estimated',
            points: Array.isArray(field.points) ? field.points : [],
        };
    };

    const clearThermalGroup = () => {
        s.thermalAirflowParticles = [];
        s.thermalLastSig = '';
        if (s.thermalHeatmapTexture) {
            if (typeof s.thermalHeatmapTexture.dispose === 'function') {
                s.thermalHeatmapTexture.dispose();
            }
            s.thermalHeatmapTexture = null;
        }
        if (s.thermalGroup) {
            disposeObjectTree(s.thermalGroup, []);
            while (s.thermalGroup.children.length > 0) {
                s.thermalGroup.remove(s.thermalGroup.children[0]);
            }
            s.thermalGroup.visible = false;
        }
    };

    const createThermalHeatmapTexture = (points, minTempC, maxTempC) => {
        if (!s.THREE) return null;
        const THREE = s.THREE;
        const width = 160;
        const height = 80;
        const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
        if (!canvas) return null;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        const safePoints = Array.isArray(points) && points.length > 0
            ? points
            : [{ xNorm: 0.5, zNorm: 0.5, tempC: (minTempC + maxTempC) * 0.45 }];

        const imgData = typeof ctx.createImageData === 'function'
            ? ctx.createImageData(width, height)
            : null;

        if (imgData && imgData.data) {
            const data = imgData.data;
            for (let py = 0; py < height; py += 1) {
                const zn = (py + 0.5) / height;
                for (let px = 0; px < width; px += 1) {
                    const xn = (px + 0.5) / width;
                    let num = 0;
                    let den = 0;
                    for (let i = 0; i < safePoints.length; i += 1) {
                        const pt = safePoints[i];
                        const dx = (xn - pt.xNorm) * 1.35;
                        const dz = (zn - pt.zNorm) * 0.95;
                        const distSq = dx * dx + dz * dz + 0.0085;
                        const w = 1 / Math.pow(distSq, 1.25);
                        num += w * pt.tempC;
                        den += w;
                    }
                    const tempVal = den > 0 ? num / den : (minTempC + maxTempC) * 0.5;
                    const rgb = interpolateThermalColorRgb(tempVal, minTempC, maxTempC);
                    // Soft feathered edges near aisle doors while keeping interior rich
                    const edgeX = Math.min(1, Math.min(xn, 1 - xn) / 0.06);
                    const edgeZ = Math.min(1, Math.min(zn, 1 - zn) / 0.08);
                    const alpha = Math.round(212 * (0.45 + 0.55 * Math.min(edgeX, edgeZ)));
                    const idx = (py * width + px) * 4;
                    data[idx] = rgb.r;
                    data[idx + 1] = rgb.g;
                    data[idx + 2] = rgb.b;
                    data[idx + 3] = alpha;
                }
            }
            ctx.putImageData(imgData, 0, 0);
        } else {
            // Headless mock 2D canvas fallback in unit tests
            const grad = ctx.createLinearGradient(0, 0, width, 0);
            grad.addColorStop(0, '#0284c7');
            grad.addColorStop(0.5, '#22c55e');
            grad.addColorStop(1, '#ef4444');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, width, height);
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
    };

    const applyThermalAirflowStep = (nowMs = 0) => {
        if (!s.THREE || !s.thermalVisualState.active || !s.thermalAirflowParticles.length) return;
        const THREE = s.THREE;
        const nowSec = (Number.isFinite(nowMs) ? nowMs : 0) / 1000;
        const upAxis = new THREE.Vector3(0, 1, 0);
        const dirVec = new THREE.Vector3();

        s.thermalAirflowParticles.forEach((entry) => {
            const raw = (nowSec * entry.speed + entry.phase) % 1;
            const tVal = raw < 0 ? raw + 1 : raw;
            const pos = sampleQuadraticPoint(entry.p0, entry.p1, entry.p2, tVal);
            const tan = sampleQuadraticTangent(entry.p0, entry.p1, entry.p2, tVal);
            entry.mesh.position.set(pos.x, pos.y, pos.z);
            dirVec.set(tan.x, tan.y, tan.z);
            if (dirVec.lengthSq() > 1e-6) {
                dirVec.normalize();
                entry.mesh.quaternion.setFromUnitVectors(upAxis, dirVec);
            }
            const envelope = Math.sin(tVal * Math.PI);
            if (entry.mat) {
                entry.mat.opacity = (0.28 + 0.68 * envelope) * entry.baseOpacity;
            }
            entry.lastT = Math.round(tVal * 1000) / 1000;
        });
    };

    const syncThermalVisuals = () => {
        if (!s.THREE || !s.modelRoot || !s.thermalGroup || !s.currentLayout) return;
        const THREE = s.THREE;
        const currentLayout = s.currentLayout;
        const thermalGroup = s.thermalGroup;
        const nextState = resolveEffectiveThermalState();
        s.thermalVisualState = nextState;

        if (!nextState.active) {
            clearThermalGroup();
            return;
        }

        const nextSig = JSON.stringify({
            struct: s.lastStructureSig || 'built',
            showHeatmap: nextState.showHeatmap,
            showAirflow: nextState.showAirflow,
            minTempC: nextState.minTempC,
            maxTempC: nextState.maxTempC,
            points: nextState.points.map((p) => [p.xNorm, p.zNorm, p.tempC]),
        });
        if (nextSig === s.thermalLastSig && thermalGroup.children.length > 0) {
            thermalGroup.visible = true;
            return;
        }

        clearThermalGroup();
        s.thermalLastSig = nextSig;

        const isDouble = currentLayout.rowMode === 'double';
        const minX = currentLayout.boundsMm.minX * MM_TO_M;
        const maxX = currentLayout.boundsMm.maxX * MM_TO_M;
        const spanX = Math.max(0.6, maxX - minX);
        const centerX = (minX + maxX) * 0.5;
        const aisleW = isDouble
            ? Math.max(0.55, (currentLayout.aisleWidthMm || 1280) * MM_TO_M)
            : 1.05;
        const aisleCenterZ = isDouble
            ? 0
            : (currentLayout.rows.A.innerFaceZMm * MM_TO_M - aisleW * 0.5);
        const maxH = Math.max(1.8, (currentLayout.structureHeightMm || currentLayout.maxHeightMm || 2100) * MM_TO_M);

        const tagThermalObj = (obj, partName) => {
            obj.userData = {
                kind: 'decor',
                part: partName,
                excludeFromBounds: true,
            };
            thermalGroup.add(obj);
        };

        // 1. Layered 3D IDW Temperature Thermal Heatmap Clouds inside Cold Aisle
        if (nextState.showHeatmap) {
            s.thermalHeatmapTexture = createThermalHeatmapTexture(
                nextState.points,
                nextState.minTempC,
                nextState.maxTempC
            );
            if (s.thermalHeatmapTexture) {
                const floorMat = new THREE.MeshBasicMaterial({
                    map: s.thermalHeatmapTexture,
                    transparent: true,
                    opacity: 0.78,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                });
                const floorCloud = new THREE.Mesh(
                    new THREE.PlaneGeometry(spanX - 0.08, aisleW - 0.06),
                    floorMat
                );
                floorCloud.rotation.x = -Math.PI / 2;
                floorCloud.position.set(centerX, 0.026, aisleCenterZ);
                tagThermalObj(floorCloud, 'thermalFloorHeatmap');

                const midMat = new THREE.MeshBasicMaterial({
                    map: s.thermalHeatmapTexture,
                    transparent: true,
                    opacity: 0.34,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                });
                const midCloud = new THREE.Mesh(
                    new THREE.PlaneGeometry(spanX - 0.14, aisleW - 0.12),
                    midMat
                );
                midCloud.rotation.x = -Math.PI / 2;
                midCloud.position.set(centerX, maxH * 0.52, aisleCenterZ);
                tagThermalObj(midCloud, 'thermalMidHeatmap');
            }

            const hx = (spanX - 0.08) * 0.5;
            const hz = (aisleW - 0.06) * 0.5;
            const rimGeo = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(centerX - hx, 0.032, aisleCenterZ - hz),
                new THREE.Vector3(centerX + hx, 0.032, aisleCenterZ - hz),
                new THREE.Vector3(centerX + hx, 0.032, aisleCenterZ + hz),
                new THREE.Vector3(centerX - hx, 0.032, aisleCenterZ + hz),
                new THREE.Vector3(centerX - hx, 0.032, aisleCenterZ - hz),
            ]);
            const rimLine = new THREE.Line(
                rimGeo,
                new THREE.LineBasicMaterial({
                    color: 0x38bdf8,
                    transparent: true,
                    opacity: 0.65,
                })
            );
            tagThermalObj(rimLine, 'thermalAisleRim');
        }

        // 2. 3D Closed Cold-Aisle Airflow Streamlines (Cold Supply Cyan + Hot Exhaust Warm Rising Plumes)
        if (nextState.showAirflow) {
            const addFlowStream = (p0, p1, p2, colorHex, speed, particleCount, baseOpacity = 0.92) => {
                const curvePts = [];
                for (let sIdx = 0; sIdx <= 14; sIdx += 1) {
                    const pt = sampleQuadraticPoint(p0, p1, p2, sIdx / 14);
                    curvePts.push(new THREE.Vector3(pt.x, pt.y, pt.z));
                }
                const lineGeo = new THREE.BufferGeometry().setFromPoints(curvePts);
                const lineMat = new THREE.LineBasicMaterial({
                    color: new THREE.Color(colorHex),
                    transparent: true,
                    opacity: 0.34,
                });
                const guideLine = new THREE.Line(lineGeo, lineMat);
                tagThermalObj(guideLine, 'thermalAirflowGuide');

                for (let k = 0; k < particleCount; k += 1) {
                    const coneGeo = new THREE.ConeGeometry(0.036, 0.145, 10);
                    const coneMat = new THREE.MeshBasicMaterial({
                        color: new THREE.Color(colorHex),
                        transparent: true,
                        opacity: baseOpacity,
                        depthWrite: false,
                    });
                    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
                    tagThermalObj(coneMesh, 'thermalAirflowParticle');
                    s.thermalAirflowParticles.push({
                        mesh: coneMesh,
                        mat: coneMat,
                        p0,
                        p1,
                        p2,
                        speed,
                        phase: k / Math.max(1, particleCount),
                        baseOpacity,
                        lastT: 0,
                    });
                }
            };

            const activeRows = isDouble ? ['A', 'B'] : ['A'];
            const coolingUnits = [];
            const itRacks = [];
            activeRows.forEach((rk) => {
                (currentLayout.rows[rk].items || []).forEach((it) => {
                    if (!it.visible) return;
                    if (it.type === 'cooling') coolingUnits.push(it);
                    else if (it.type === 'it') itRacks.push(it);
                });
            });

            const sources = coolingUnits.length > 0
                ? coolingUnits
                : [{
                    rowKey: 'A',
                    centerMm: { x: (minX + maxX) * 500, z: currentLayout.rows.A.innerFaceZMm },
                }];
            sources.forEach((ac) => {
                const sx = ac.centerMm.x * MM_TO_M;
                const innerZ = ac.rowKey === 'B'
                    ? currentLayout.rows.B.innerFaceZMm * MM_TO_M + 0.06
                    : currentLayout.rows.A.innerFaceZMm * MM_TO_M - 0.06;
                const intoAisleSign = ac.rowKey === 'B' ? 1 : -1;
                const targetZ = isDouble
                    ? (ac.rowKey === 'B'
                        ? currentLayout.rows.A.innerFaceZMm * MM_TO_M - 0.08
                        : currentLayout.rows.B.innerFaceZMm * MM_TO_M + 0.08)
                    : (aisleCenterZ - aisleW * 0.25);

                [-1, 1].forEach((xDir) => {
                    [0.58, 1.28].forEach((tierY, tIdx) => {
                        const endX = clampNumber(sx + xDir * Math.min(1.65, spanX * 0.36), minX + 0.16, maxX - 0.16);
                        const midX = (sx + endX) * 0.5;
                        const midZ = aisleCenterZ + intoAisleSign * aisleW * 0.06;
                        const p0 = { x: sx, y: tierY, z: innerZ };
                        const p1 = { x: midX, y: tierY + 0.10, z: midZ };
                        const p2 = { x: endX, y: tierY + (tIdx === 0 ? 0.16 : 0.06), z: targetZ };
                        addFlowStream(p0, p1, p2, tIdx === 0 ? '#0ea5e9' : '#38bdf8', 0.44 + tIdx * 0.08, 3, 0.94);
                    });
                });
            });

            const tempByUid = new Map(nextState.points.map((pt) => [pt.uid, pt.tempC]));
            const stride = itRacks.length > 8 ? 2 : 1;
            itRacks.forEach((rack, idx) => {
                if (idx % stride !== 0) return;
                const rx = rack.centerMm.x * MM_TO_M;
                const outSign = rack.rowKey === 'B' ? -1 : 1;
                const rearZ = (rack.centerMm.z + outSign * (rack.depthMm * 0.5)) * MM_TO_M + outSign * 0.06;
                const localTemp = tempByUid.get(rack.uid) || nextState.avgTempC;
                const isHot = localTemp >= nextState.minTempC + (nextState.maxTempC - nextState.minTempC) * 0.62;
                const plumeColor = isHot ? '#ef4444' : '#f97316';
                const p0 = { x: rx, y: 0.72, z: rearZ };
                const p1 = { x: rx, y: maxH * 0.76, z: rearZ + outSign * 0.24 };
                const p2 = { x: rx, y: maxH + 0.34, z: rearZ + outSign * 0.12 };
                addFlowStream(p0, p1, p2, plumeColor, isHot ? 0.62 : 0.42, 2, 0.88);
            });

            applyThermalAirflowStep(getNowMs());
        }

        thermalGroup.visible = true;
    };

    return {
        clearThermalGroup,
        applyThermalAirflowStep,
        syncThermalVisuals,
    };
};
