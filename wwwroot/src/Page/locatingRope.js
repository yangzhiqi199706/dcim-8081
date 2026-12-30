export const defaultSections = '5,5,5,5';

export function parseSections(text) {
    const parts = String(text || '').split(/[,\uFF0C]/);
    if (parts.length > 100) return null;
    const lengths = parts.map(v => Number(v.trim()));
    if (lengths.some(n => !Number.isFinite(n) || n <= 0 || n > 100000)) return null;
    const ends = [];
    let total = 0;
    for (const n of lengths) {
        if (total + n <= total) return null;
        total += n;
        ends.push(total);
    }
    return { ends, total };
}

export function pointOnRope(path, fraction, reverse = false) {
    const total = path[path.length - 1].length;
    const s = (reverse ? 1 - fraction : fraction) * total;
    let j = 1;
    while (j < path.length - 1 && path[j].length < s) j++;
    const a = path[j - 1], b = path[j];
    const u = (s - a.length) / (b.length - a.length);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u,
        angle: Math.atan2(b.y - a.y, b.x - a.x) + (reverse ? Math.PI : 0) };
}

function validJoints(joints, layout) {
    return Array.isArray(joints) && joints.length === layout.ends.length - 1 &&
        joints.every((v, i) => Number.isFinite(v) && v > (i ? joints[i - 1] : 0) && v < 1);
}

// Fractions are measured from the active start, independent of physical lengths.
export function jointFractions(cfg, layout = parseSections(cfg.sections)) {
    if (!layout) return [];
    if (validJoints(cfg.joints, layout)) return cfg.joints;
    return layout.ends.slice(0, -1).map(end => end / layout.total);
}

export function editSections(cfg, sections) {
    const prior = parseSections(cfg.sections);
    const next = parseSections(sections);
    const joints = prior ? jointFractions(cfg, prior) : cfg.joints;
    return {
        sections, calibrated: false,
        joints: next && (!joints || joints.length !== next.ends.length - 1) ? null : joints,
    };
}

export function reverseRoute(cfg) {
    return {
        reverse: !cfg.reverse,
        sections: cfg.sections.split(/[,\uFF0C]/).reverse().join(','),
        joints: jointFractions(cfg).map(v => 1 - v).reverse(),
    };
}

export function projectJoint(path, point, joints, index, reverse, clearance = 22) {
    const total = path[path.length - 1].length;
    const current = joints[index];
    const before = index ? joints[index - 1] : 0;
    const after = index + 1 < joints.length ? joints[index + 1] : 1;
    // Leave room to move even when several connectors share a short run.
    const gap = Math.min(clearance / total, (after - before) / 4);
    const min = Math.min(current, before + gap);
    const max = Math.max(current, after - gap);
    let best = current, score = Infinity;
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const span = b.length - a.length;
        const low = Math.max(0, ((reverse ? 1 - max : min) * total - a.length) / span);
        const high = Math.min(1, ((reverse ? 1 - min : max) * total - a.length) / span);
        if (low > high) continue;
        const u = Math.min(high, Math.max(low, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (span * span)));
        const dist = Math.hypot(point.x - a.x - dx * u, point.y - a.y - dy * u);
        const ratio = (a.length + span * u) / total;
        const fraction = reverse ? 1 - ratio : ratio;
        if (dist < score - 1e-7 || (Math.abs(dist - score) <= 1e-7 && Math.abs(fraction - current) < Math.abs(best - current))) {
            best = fraction;
            score = dist;
        }
    }
    return best;
}

export function resolveLocation(cfg, raw) {
    const layout = parseSections(cfg.sections);
    if (!layout || !cfg.calibrated || raw == null || !String(raw).trim()) return null;
    // Older pages have no joints. Inconsistent saved calibration must not place an alarm.
    if (cfg.joints != null && !validJoints(cfg.joints, layout)) return null;
    const value = Number(String(raw).trim());
    const meters = value * Number(cfg.meterScale);
    if (!Number.isFinite(meters) || meters < 0 || meters > layout.total + 1e-8 || !(cfg.meterScale > 0)) return null;
    const distance = Math.min(layout.total, meters);
    const section = layout.ends.findIndex(end => distance <= end + 1e-8);
    const stops = [0, ...jointFractions(cfg, layout), 1];
    const base = layout.ends[section - 1] || 0;
    const progress = Math.min(1, Math.max(0, (distance - base) / (layout.ends[section] - base)));
    const fraction = stops[section] + progress * (stops[section + 1] - stops[section]);
    return { distance, section: section + 1, fraction };
}

export function paintLocator(ctx, path, d, locator) {
    const { cfg, location, wet } = locator;
    const layout = parseSections(cfg.sections);
    const total = path[path.length - 1].length;
    if (!total) return;
    const at = fraction => pointOnRope(path, fraction, cfg.reverse);
    const fitting = (fraction, type, size) => {
        const p = at(fraction);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.scale(size, size);
        const shell = ctx.createLinearGradient(0, -1, 0, 1);
        ['#090f1a', '#4b586a', '#212938', '#0a101a'].forEach((c,i) => shell.addColorStop(i/3, c));
        const box = (x,w,h,fill) => {
            ctx.fillStyle = fill;
            ctx.fillRect(x, -h/2, w, h);
        };
        if (type === 'joint') {
            box(-1.88, 3.76, 1.22, shell);
            box(-1.3, 2.6, 1.58, shell);
            box(-.91, 1.82, 1.95, shell);
            for (let i = -3; i <= 3; i++) box(i * .26 - .055, .11, 1.82, '#0a111cc9');
            box(-.07, .14, 1.94, '#acbac6');
        } else if (type === 'start') {
            box(0, 2.4, 1.5, shell);
            box(.1, 1.48, 1.9, shell);
            box(1.6, .3, 1.55, '#39dace');
            ctx.fillStyle = '#c8fffb';
            ctx.beginPath();
            ctx.moveTo(.51, -.42); ctx.lineTo(1.19, 0); ctx.lineTo(.51, .42); ctx.fill();
        } else {
            box(-1.9, 1.9, 1.48, shell);
            box(-1.18, 1.18, 1.9, shell);
            box(-.32, .16, 1.75, '#8594a6');
        }
        ctx.restore();
    };
    if (layout) {
        const joints = jointFractions(cfg, layout);
        joints.forEach((end, i) => {
            const spacing = Math.min(end - (joints[i - 1] || 0), (joints[i + 1] || 1) - end);
            fitting(end, 'joint', Math.min(d, spacing * total / 5));
        });
    }
    fitting(0, 'start', Math.min(d, total / 5));
    fitting(1, 'end', Math.min(d, total / 5));
    if (!wet || !location) return;
    const p = at(location.fraction);
    const label = '#' + location.section + '  ·  ' + Number(location.distance.toFixed(3)) + ' m';
    ctx.save();
    ctx.translate(p.x, p.y);
    const radius = Math.max(8, d * .92);
    ctx.lineWidth = 2;
    for (const [r, fill] of [[radius * 1.6, '#ff354633'], [radius, '#ec243c'], [radius * .33, '#ffffff']]) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, 2 * Math.PI);
        ctx.fillStyle = fill;
        ctx.fill();
        if (r === radius) { ctx.strokeStyle = '#fff'; ctx.stroke(); }
    }
    ctx.font = 'bold 13px Arial';
    const width = ctx.measureText(label).width + 20;
    const transform = ctx.getTransform();
    const y = transform.f < (radius + 36) * Math.hypot(transform.c, transform.d) ? radius + 20 : -radius - 20;
    const scale = Math.hypot(transform.a, transform.b) || 1;
    const x = Math.max(width/2 - transform.e / scale, Math.min(0, (ctx.canvas.width - transform.e) / scale - width/2));
    ctx.fillStyle = '#b5102a';
    ctx.fillRect(x - width/2, y - 12, width, 24);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y);
    ctx.restore();
}