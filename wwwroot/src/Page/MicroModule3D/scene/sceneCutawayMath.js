import { MM_TO_M } from './sceneTexturesAndDispose';

export const segmentIntersectsAabbM = (p0, p1, boxM) => {
    let tMin = 0;
    let tMax = 1;
    const axes = ['x', 'y', 'z'];
    for (let i = 0; i < 3; i += 1) {
        const ax = axes[i];
        const d = p1[ax] - p0[ax];
        if (Math.abs(d) < 1e-8) {
            if (p0[ax] < boxM.min[ax] || p0[ax] > boxM.max[ax]) {
                return false;
            }
        } else {
            const inv = 1 / d;
            let t1 = (boxM.min[ax] - p0[ax]) * inv;
            let t2 = (boxM.max[ax] - p0[ax]) * inv;
            if (t1 > t2) {
                const tmp = t1;
                t1 = t2;
                t2 = tmp;
            }
            if (t1 > tMin) tMin = t1;
            if (t2 < tMax) tMax = t2;
            if (tMin > tMax) return false;
        }
    }
    return tMax > 0.001 && tMin < 0.999;
};

export const buildSamplePointsForBoxMm = (boxMm) => {
    const minX = boxMm.minX * MM_TO_M;
    const maxX = boxMm.maxX * MM_TO_M;
    const minY = boxMm.minY * MM_TO_M;
    const maxY = boxMm.maxY * MM_TO_M;
    const minZ = boxMm.minZ * MM_TO_M;
    const maxZ = boxMm.maxZ * MM_TO_M;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const ix0 = minX + (maxX - minX) * 0.12;
    const ix1 = maxX - (maxX - minX) * 0.12;
    const iy0 = minY + (maxY - minY) * 0.12;
    const iy1 = maxY - (maxY - minY) * 0.12;
    const iz0 = minZ + (maxZ - minZ) * 0.12;
    const iz1 = maxZ - (maxZ - minZ) * 0.12;
    return [
        { x: cx, y: cy, z: cz },
        { x: cx, y: cy, z: minZ },
        { x: cx, y: cy, z: maxZ },
        { x: minX, y: cy, z: cz },
        { x: maxX, y: cy, z: cz },
        { x: cx, y: iy0, z: minZ },
        { x: cx, y: iy0, z: maxZ },
        { x: ix0, y: iy0, z: iz0 },
        { x: ix1, y: iy0, z: iz0 },
        { x: ix0, y: iy1, z: iz0 },
        { x: ix1, y: iy1, z: iz0 },
        { x: ix0, y: iy0, z: iz1 },
        { x: ix1, y: iy0, z: iz1 },
        { x: ix0, y: iy1, z: iz1 },
        { x: ix1, y: iy1, z: iz1 },
    ];
};

export const computeRowAabbM = (rowObj) => {
    if (!rowObj || !Array.isArray(rowObj.items) || rowObj.items.length === 0) {
        return null;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    rowObj.items.forEach((it) => {
        if (it.boxMm.minX < minX) minX = it.boxMm.minX;
        if (it.boxMm.maxX > maxX) maxX = it.boxMm.maxX;
        if (it.boxMm.minY < minY) minY = it.boxMm.minY;
        if (it.boxMm.maxY > maxY) maxY = it.boxMm.maxY;
        if (it.boxMm.minZ < minZ) minZ = it.boxMm.minZ;
        if (it.boxMm.maxZ > maxZ) maxZ = it.boxMm.maxZ;
    });
    return {
        min: { x: minX * MM_TO_M, y: minY * MM_TO_M, z: minZ * MM_TO_M },
        max: { x: maxX * MM_TO_M, y: maxY * MM_TO_M, z: maxZ * MM_TO_M },
    };
};

export const computeOccludingRowKey = ({ viewMode, currentLayout, activeCamera, selectedUid }) => {
    if (viewMode !== 'inside' || !currentLayout || currentLayout.rowMode !== 'double') {
        return null;
    }
    const camPos = activeCamera
        ? activeCamera.position
        : { x: 2, y: 2.5, z: 3 };

    if (selectedUid && currentLayout.allByUid[selectedUid] && currentLayout.allByUid[selectedUid].visible) {
        const target = currentLayout.allByUid[selectedUid];
        const otherRowKey = target.rowKey === 'A' ? 'B' : 'A';
        const otherRowBoxM = computeRowAabbM(currentLayout.rows[otherRowKey]);
        if (!otherRowBoxM) return null;
        const samples = buildSamplePointsForBoxMm(target.boxMm);
        const occluded = samples.some((pt) => segmentIntersectsAabbM(camPos, pt, otherRowBoxM));
        return occluded ? otherRowKey : null;
    }

    const centerZ = currentLayout.boundsMm.center.z * MM_TO_M;
    return camPos.z >= centerZ ? 'A' : 'B';
};

export const computeOccludingEndKeys = ({ viewMode, currentLayout, activeCamera, selectedUid }) => {
    if (viewMode !== 'inside' || !currentLayout || currentLayout.rowMode !== 'double') {
        return [];
    }
    const camPos = activeCamera
        ? activeCamera.position
        : { x: 2, y: 2.5, z: 3 };
    const result = [];
    const b = currentLayout.boundsMm;
    const target = selectedUid && currentLayout.allByUid[selectedUid] && currentLayout.allByUid[selectedUid].visible
        ? currentLayout.allByUid[selectedUid]
        : null;
    const targetSamples = target ? buildSamplePointsForBoxMm(target.boxMm) : null;

    ['front', 'rear'].forEach((endKey) => {
        const isVisible = endKey === 'front'
            ? currentLayout.visibility.frontDoor
            : currentLayout.visibility.rearDoor;
        if (!isVisible) return;
        const surf = currentLayout.endSurfaces[endKey];
        const planeXM = surf.planeX * MM_TO_M;
        const endBoxM = {
            min: {
                x: planeXM - 0.14,
                y: 0,
                z: b.minZ * MM_TO_M - 0.04,
            },
            max: {
                x: planeXM + 0.14,
                y: (surf.envelopeHeightMm || currentLayout.structureHeightMm) * MM_TO_M + 0.04,
                z: b.maxZ * MM_TO_M + 0.04,
            },
        };
        const cameraOutsideEnd = endKey === 'front'
            ? camPos.x > planeXM - 0.08
            : camPos.x < planeXM + 0.08;
        if (targetSamples) {
            const blocksTarget = targetSamples.some((pt) => segmentIntersectsAabbM(camPos, pt, endBoxM));
            if (blocksTarget || cameraOutsideEnd) {
                result.push(endKey);
            }
        } else if (cameraOutsideEnd) {
            result.push(endKey);
        }
    });
    return result;
};
