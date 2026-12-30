import { defaultSections, paintLocator } from './locatingRope';
import { t } from '../i18n';

export function snapRopePoint(points, point, shift) {
    const last = points[points.length - 1];
    if (!shift || !last) return point;
    return Math.abs(point.x - last.x) >= Math.abs(point.y - last.y)
        ? { x: point.x, y: last.y } : { x: last.x, y: point.y };
}

export function createRope(points, id, locating = false) {
    if (points.length < 2) return null;
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const x = Math.min(...xs) - 5, y = Math.min(...ys) - 5;
    const width = Math.max(...xs) - x + 5, height = Math.max(...ys) - y + 5;
    if (width === 10 && height === 10) return null;
    return {
        id, x, y, width, height, draggable: true,
        moduleJson: {
            width, height,
            children: [{ className: 'leakRope', attrs: { name: 'leakRope', width, height } }],
            attrs: {
                dataKey: [],
                moduleAttr: locating ? [] : [{
                    attrGroupName: t('rope.binding'),
                    attrGroupContent: [{ attrName: t('rope.point'), attrCode: 'dataKey',
                        attrType: 'hardwareInputNew', attrWhere: 'this' }],
                }],
                leakRope: {
                    ...(locating ? { sections: defaultSections, calibrated: false, meterScale: 1, reverse: false, alarmMode: false } : {}),
                    points: points.map(p => [(p.x - x) / width, (p.y - y) / height]),
                    thickness: 8, spiral: true, normal: '0', wet: '1', broken: '2',
                },
            },
        },
    };
}

export function ropeState(cfg, values) {
    const codes = values.map(v => v == null ? '' : String(v).trim());
    const matches = (code, key) => code && code === String(cfg[key]).trim();
    if (codes.some(v => matches(v, 'wet'))) return 'wet';
    if (codes.some(v => matches(v, 'broken'))) return 'broken';
    return codes.length && codes.every(v => matches(v, 'normal')) ? 'normal' : 'unknown';
}

export function buildRopePath(points, d, rounded = true, stations = null) {
    // Round the cable locally without changing the saved routing vertices.
    const path = [];
    let length = 0;
    const add = (x, y) => {
        const prev = path[path.length - 1];
        if (prev) {
            const span = Math.hypot(x - prev.x, y - prev.y);
            if (span < .001) return;
            length += span;
        }
        path.push({ x, y, length });
    };
    points.forEach(([x, y], i) => {
        const a = points[i - 1], b = points[i + 1];
        if (!rounded || !a || !b) {
            add(x, y);
            if (stations) stations.push([length]);
            return;
        }
        const before = Math.hypot(a[0] - x, a[1] - y);
        const after = Math.hypot(b[0] - x, b[1] - y);
        const r = Math.min(d * 1.5, before * .45, after * .45);
        if (!r) {
            add(x, y);
            if (stations) stations.push([length]);
            return;
        }
        if (stations) stations.push([]);
        for (let k = 0; k <= 10; k++) {
            const t = k / 10, u = r * (1 - t) ** 2 / before, v = r * t * t / after;
            add(x + (a[0] - x) * u + (b[0] - x) * v, y + (a[1] - y) * u + (b[1] - y) * v);
            // Map the start, midpoint and end of each bend on the rendered path.
            if (stations && k % 5 === 0) stations[i].push(length);
        }
    });
    return path;
}

export function paintRope(ctx, points, thickness, spiral, state, locator) {
    if (points.length < 2) return;
    const color = ({ wet: '#ff3849', broken: '#ff9238', unknown: '#94a3b8' })[state] || '#ffda20';
    const d = Math.max(2, Math.min(32, Number(thickness) || 8));
    const dashed = state === 'broken' || state === 'unknown';
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    const stroke = (width, ink) => {
        ctx.lineWidth = width;
        ctx.strokeStyle = ink;
        ctx.stroke();
    };
    const path = buildRopePath(points, d, locator || (spiral && !dashed));
    const length = path[path.length - 1].length;
    if (!length) { ctx.restore(); return; }

    if (!spiral || dashed) {
        ctx.beginPath();
        path.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        if (dashed) ctx.setLineDash([d * 2, d * 2]);
        stroke(d + 1.5, '#121722');
        stroke(d, color);
        if (locator) paintLocator(ctx, path, d, locator);
        ctx.restore();
        return;
    }

    const wet = state === 'wet';
    // Shade one continuous jacket. The sensing wire disappears behind it at each edge.
    const turns = Math.max(1, Math.round(length / Math.max(7, d * 1.83)));
    const pitch = length / turns;
    const steps = 16;
    const samples = [];
    let j = 1;
    for (let i = 0; i <= turns * steps; i++) {
        const s = pitch * i / steps;
        while (j < path.length - 1 && path[j].length < s) j++;
        const p = path[j - 1], q = path[j], span = q.length - p.length;
        const tx = (q.x - p.x) / span, ty = (q.y - p.y) / span;
        const radius = d * (.479 - .021 * Math.cos(2 * Math.PI * i / steps));
        samples.push({
            x: p.x + tx * (s - p.length), y: p.y + ty * (s - p.length),
            nx: -ty * radius, ny: tx * radius,
        });
    }
    const band = (start, end, ink, route = samples) => {
        ctx.beginPath();
        route.forEach(({ x, y, nx, ny }, i) => {
            if (i) ctx.lineTo(x + nx * start, y + ny * start);
            else ctx.moveTo(x + nx * start, y + ny * start);
        });
        for (let i = route.length - 1; i >= 0; i--) {
            const p = route[i];
            ctx.lineTo(p.x + p.nx * end, p.y + p.ny * end);
        }
        ctx.fillStyle = ink;
        ctx.fill();
    };
    ctx.beginPath();
    path.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.lineCap = 'butt';
    stroke(d * .93, wet ? '#9b2431' : '#ab7810');
    band(-1, 1, wet ? '#d62e37' : '#dba910');
    band(-.92, .76, wet ? '#f23742' : '#f6ca19');
    band(-.78, .52, wet ? '#ff4950' : '#ffdf2e');
    band(-.62, .15, wet ? '#ff625c' : '#ffe750');
    band(-.48, -.17, wet ? '#ff796a' : '#fff181');

    // A tapered seam follows the local normal, including on the return run.
    const seam = (width, offset, ink) => {
        ctx.beginPath();
        for (let turn = 0; turn < turns; turn++) {
            for (const side of [-1, 1]) {
                for (let k = 0; k <= steps; k++) {
                    const n = side === -1 ? k : steps - k;
                    const p = samples[turn * steps + n];
                    const t = n / steps;
                    const depth = Math.sin(Math.PI * t);
                    const v = .98 - 1.96 * t + .085 * Math.sin(2 * Math.PI * t) + depth * (offset + side * width);
                    const x = p.x + p.nx * v, y = p.y + p.ny * v;
                    if (side === -1 && k === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
            }
        }
        ctx.fillStyle = ink;
        ctx.fill();
    };
    seam(.37, .04, 'rgba(110,65,0,.23)');
    seam(.19, 0, '#29241b');

    // Short heat-shrink sleeves sit inside the route endpoints.
    if (!locator && length > 5 * d && d >= 5) {
        const count = Math.max(3, Math.round(steps * d / pitch));
        const sleeve = (route, tail) => {
            band(-1.26, 1.26, '#10151b', route);
            band(-1.08, .86, '#303840', route);
            band(-.82, -.45, '#505962', route);
            band(-1.2, 1.2, '#151a20', tail ? route.slice(-3, -1) : route.slice(1, 3));
        };
        sleeve(samples.slice(0, count + 1));
        sleeve(samples.slice(-count - 1), true);
    }
    if (locator) paintLocator(ctx, path, d, locator);
    ctx.restore();
}