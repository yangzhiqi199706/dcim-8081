import { buildRopePath } from './leakRope';

// Keep each manually placed connector on the same run. An insertion splits a run;
// deletion joins two runs. Use arc lengths, including the actual rounded corners.
function remapJoints(cfg, before, after, index) {
    if (!Array.isArray(cfg.joints) || !cfg.joints.length) return cfg.joints;
    const oldStations = [], newStations = [];
    buildRopePath(before, cfg.thickness, true, oldStations);
    buildRopePath(after, cfg.thickness, true, newStations);
    const delta = after.length - before.length;
    const anchors = [];
    oldStations.forEach((stations, i) => {
        if (delta < 0 && i === index) return;
        const next = newStations[i < index ? i : i + delta];
        stations.forEach((s, k) => {
            if (next[k] !== undefined) anchors.push([s, next[k]]);
        });
    });
    const [oldLength, newLength] = anchors[anchors.length - 1];
    return cfg.joints.map(fraction => {
        const distance = (cfg.reverse ? 1 - fraction : fraction) * oldLength;
        let j = 1;
        while (j < anchors.length - 1 && anchors[j][0] < distance) j++;
        const [a, b] = anchors[j - 1], [c, d] = anchors[j];
        const ratio = (b + (d - b) * (distance - a) / (c - a)) / newLength;
        return cfg.reverse ? 1 - ratio : ratio;
    });
}

// Work in canvas coordinates so the constraint also follows rotated and stretched ropes.
const identity = [1, 0, 0, 1, 0, 0];

function segmentVector(from, to, matrix = identity) {
    const x = to[0] - from[0], y = to[1] - from[1];
    const [a, b, c, d] = matrix;
    return [a * x + c * y, b * x + d * y];
}

export function segmentLayout(from, to, thickness, { matrix = identity, width, height } = {}) {
    const [dx, dy] = segmentVector(from, to);
    const [x, y] = segmentVector(from, to, matrix);
    const direction = (Math.round(Math.atan2(y, x) * 4 / Math.PI) + 4) % 4;
    const cursor = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'][direction];
    const length = Math.hypot(dx, dy);
    const size = Math.max(20, Number(thickness || 8) + 10);
    const mid = [from[0] + dx / 2, from[1] + dy / 2];
    let insert = mid;
    // Leave the cable itself reachable between closely spaced handles.
    if (length && length < 54) {
        const [a, b, c, d, tx, ty] = matrix;
        const gap = size / 2 + 14;
        for (const side of [1, -1]) {
            const px = mid[0] + side * gap * dy / length;
            const py = mid[1] - side * gap * dx / length;
            const sx = a * px + c * py + tx, sy = b * px + d * py + ty;
            if (width && (sx < 11 || sx > width - 11)) continue;
            if (height && (sy < 11 || sy > height - 11)) continue;
            insert = [px, py];
            break;
        }
    }
    return { mid, insert, cursor, size, length, angle: Math.atan2(dy, dx) };
}

function segmentOffset(from, to, delta, { matrix = identity, width, height } = {}) {
    const [a, b, c, d, tx, ty] = matrix;
    const det = a * d - b * c;
    const [vx, vy] = segmentVector(from, to, matrix);
    const length = Math.hypot(vx, vy);
    if (!length || !det || !delta) return null;
    const nx = Math.abs(vy) < 1e-9 ? 0 : -vy / length;
    const ny = Math.abs(vx) < 1e-9 ? 0 : vx / length;
    const distance = delta[0] * nx + delta[1] * ny;
    const dx = distance * nx, dy = distance * ny;
    // Both endpoints must stop together when either meets a canvas edge.
    let scale = 1;
    for (const [x, y] of [from, to]) {
        const px = a * x + c * y + tx, py = b * x + d * y + ty;
        if (width && dx) scale = Math.min(scale, ((dx > 0 ? width : 0) - px) / dx);
        if (height && dy) scale = Math.min(scale, ((dy > 0 ? height : 0) - py) / dy);
    }
    if (scale <= 0 || Math.abs(distance * scale) < .01) return null;
    return [(d * dx - c * dy) * scale / det, (a * dy - b * dx) * scale / det];
}

export function editRoute(cfg, points, kind, index, position, frame) {
    const next = points.slice();
    if (kind === 'remove') {
        if (index <= 0 || index >= points.length - 1) return null;
        next.splice(index, 1);
    } else if (kind === 'insert') {
        if (index <= 0 || index >= points.length) return null;
        next.splice(index, 0, position);
    } else if (kind === 'move' && points[index]) {
        next[index] = position;
    } else if (kind === 'segment' && points[index - 1] && points[index]) {
        const offset = segmentOffset(points[index - 1], points[index], position, frame);
        if (!offset) return null;
        for (const i of [index - 1, index]) {
            next[i] = [points[i][0] + offset[0], points[i][1] + offset[1]];
        }
    } else return null;
    if (next.some((p, i) => !p || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) ||
        (i > 0 && Math.hypot(p[0] - next[i - 1][0], p[1] - next[i - 1][1]) < .01))) return null;
    return { points: next, joints: remapJoints(cfg, points, next, index) };
}

// Rebase local coordinates without moving unchanged vertices on rotated/scaled groups.
export function applyRouteEdit(shape, edit, matrix) {
    const { points, joints } = edit;
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const left = Math.min(...xs) - 5, top = Math.min(...ys) - 5;
    const width = Math.max(...xs) - left + 5, height = Math.max(...ys) - top + 5;
    const [a, b, c, d] = matrix;
    const { moduleJson } = shape;
    const { attrs, children } = moduleJson;
    const leakRope = {
        ...attrs.leakRope,
        points: points.map(([x, y]) => [(x - left) / width, (y - top) / height]),
    };
    if (joints) leakRope.joints = joints;
    return {
        ...shape, width, height,
        x: Number(shape.x) + a * left + c * top,
        y: Number(shape.y) + b * left + d * top,
        moduleJson: {
            ...moduleJson, width, height,
            attrs: { ...attrs, leakRope },
            children: children.map((child, i) => i ? child : {
                ...child, attrs: { ...child.attrs, width, height },
            }),
        },
    };
}
