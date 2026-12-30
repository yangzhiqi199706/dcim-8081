import * as echarts from 'echarts';
import { t } from '../i18n';

const palette = ['#2196fc', '#16c9b1', '#ffb043', '#916bff', '#ff6377', '#53d9ff', '#98ce54'];
const turn = Math.PI * 2;
const tilt = 0.6;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const percent = fraction => (fraction < 0.001 ? '<0.1%' : Math.round(fraction * 1000) / 10 + '%');
const bevel = new echarts.graphic.LinearGradient(0.1, 0, 0.8, 1, [
    { offset: 0, color: 'rgba(255,255,255,0.56)' },
    { offset: 0.45, color: 'rgba(255,255,255,0.09)' },
    { offset: 0.8, color: 'rgba(255,255,255,0.3)' },
    { offset: 1, color: 'rgba(19,49,90,0.08)' }
]);

function paint(color) {
    const [r, g, b, alpha] = echarts.color.parse(color) || [33, 150, 252, 1];
    const shade = amount => {
        const channel = n => Math.round(n * (1 - Math.abs(amount)) + 255 * Math.max(amount, 0));
        return `rgba(${channel(r)},${channel(g)},${channel(b)},${alpha})`;
    };
    return {
        top: new echarts.graphic.LinearGradient(0.1, 0, 0.75, 1,
            [[0, 0.4], [0.35, 0.12], [0.75, 0], [1, -0.12]].map(([offset, level]) => ({ offset, color: shade(level) }))),
        rim: shade(0.62),
        cut: shade(-0.48),
        // Horizontal light coordinates are shared by adjacent curved walls.
        wall: (left, right, inner) => new echarts.graphic.LinearGradient(0, 0, 1, 0,
            Array.from({ length: 13 }, (_, index) => {
                const offset = index / 12;
                const x = left + (right - left) * offset;
                const level = inner ? -0.63 + x * 0.15
                    : -0.28 - x * 0.09 - x * x * 0.35 + 0.32 * Math.exp(-36 * (x + 0.42) ** 2);
                return { offset, color: shade(level) };
            }))
    };
}

// Project round sectors by scaling the drawing group only. The extrusion
// depth, labels and title/legend margins stay in screen pixels after resize.
function layout(rows, active, info, width, height) {
    const top = info.titleSwitch === '2' ? (Number(info.titleFontSize) || 18) + 12 : 8;
    const bottom = info.iconSwitch === '2' ? 38 : 14;
    const room = Math.max(1, height - top - bottom);
    const depth = Math.min(clamp(Number(info.pieDepth) || 22, 4, 60), room * 0.4);
    const radius = Math.max(1, Math.min(width / 2 - 9, (room - depth) / (2 * tilt)));
    const rose = info.roseSwitch === '2';
    const hole = info.centerBlankSwitch === '2' ? (Number(info.centerBlankDiameter) || 80) / 2 : (rose ? 20 : 0);
    const inner = clamp(hole, 0, radius * 0.84);
    const indices = active.filter(i => rows[i].value > 0);
    const total = indices.reduce((sum, i) => sum + rows[i].value, 0);
    const max = indices.reduce((high, i) => Math.max(high, rows[i].value), 0);
    const slices = [];
    let angle = -Math.PI / 2;
    indices.forEach(i => {
        const fraction = rows[i].value / total;
        const r = rose ? inner + (radius - inner) * rows[i].value / max : radius;
        const end = angle + turn * fraction;
        slices[i] = { angle, end, r, fraction };
        angle = end;
    });
    indices.forEach((i, index) => {
        slices[i].prev = slices[indices[(index + indices.length - 1) % indices.length]].r;
        slices[i].next = slices[indices[(index + 1) % indices.length]].r;
    });
    return { cx: width / 2, cy: top + (room - depth) / 2, inner, dz: depth / tilt, slices };
}

function renderSlice(slice, geometry, colors, label, mode) {
    const { angle, end, r, fraction, prev, next } = slice;
    const { cx, cy, inner, dz } = geometry;
    const sector = { cx: 0, cy: 0, r, r0: inner, startAngle: angle, endAngle: end };
    const parts = [{
        type: 'sector', name: 'base', shape: sector, y: dz, z2: 0, silent: true,
        style: { fill: colors.cut, shadowColor: 'rgba(0, 8, 26, 0.48)', shadowBlur: 10, shadowOffsetY: 5 }
    }];
    // A wall is visible on the front half of the outer rim and the back
    // half of the central opening. Split at the two ellipse tangents.
    const wall = (radius, a, b, inside) => {
        if (!radius || b - a < 1e-6) return;
        const x = radius * Math.cos(a), y = radius * Math.sin(a);
        const u = radius * Math.cos(b), v = radius * Math.sin(b);
        const arc = `A${radius} ${radius} 0 0`;
        parts.push({
            type: 'path', name: inside ? 'inner-wall' : 'outer-wall', z2: inside ? 3 : 9,
            shape: { d: `M${x} ${y} ${arc} 1 ${u} ${v} v${dz} ${arc} 0 ${x} ${y + dz} Z` },
            style: { fill: colors.wall(Math.min(x, u) / radius, Math.max(x, u) / radius, inside) }
        });
    };
    wall(r, Math.max(angle, 0), Math.min(end, Math.PI), false);
    wall(inner, angle, Math.min(end, 0), true);
    wall(inner, Math.max(angle, Math.PI), end, true);
    // Only exposed portions of radial faces are visible on a rose chart.
    const cut = (at, neighbor) => {
        if (r <= neighbor) return;
        const point = (distance, offset) => [Math.cos(at) * distance, Math.sin(at) * distance + offset];
        parts.push({
            type: 'polygon', name: 'radial-wall', z2: 6,
            shape: { points: [point(neighbor, 0), point(r, 0), point(r, dz), point(neighbor, dz)] },
            style: { fill: colors.cut }
        });
    };
    if (Math.cos(angle) < 0) cut(angle, prev);
    if (Math.cos(end) > 0) cut(end, next);
    const surface = {
        type: 'sector', name: 'surface', shape: sector, z2: 12,
        style: { fill: colors.top, lineWidth: Math.min(1.2, r * fraction), stroke: colors.rim, lineJoin: 'round' },
        emphasis: { style: { stroke: '#ffffff', lineWidth: 2, shadowBlur: 10, shadowColor: colors.rim } }
    };
    parts.push(surface, {
        type: 'sector', name: 'bevel', silent: true, z2: 14,
        shape: { ...sector, r0: Math.max(inner, r - Math.min(3, r * 0.025)) },
        style: { fill: bevel }
    });
    if (mode === 'pulse') {
        surface.style.shadowColor = colors.rim;
        surface.keyframeAnimation = {
            loop: true, duration: 1900,
            keyframes: [0, 0.5, 1].map(p => ({ percent: p, style: { shadowBlur: p === 0.5 ? 10 : 0 } }))
        };
    } else if (mode === 'flow') {
        parts.push({
            type: 'group', clipPath: { type: 'sector', shape: sector }, silent: true,
            children: [{
                type: 'arc', z2: 15, shape: { cx: 0, cy: 0, r: Math.max(0, r - 2), startAngle: 0, endAngle: 0.6 },
                style: { stroke: '#fff', lineWidth: 3, shadowColor: colors.rim, shadowBlur: 7, fill: 'none' },
                keyframeAnimation: { duration: 3200, loop: true, keyframes: [{ percent: 0, rotation: 0 }, { percent: 1, rotation: -turn }] }
            }]
        });
    }
    const group = {
        type: 'group', x: cx, y: cy,
        children: [{ type: 'group', scaleY: tilt, children: parts }]
    };
    if (mode === 'entrance') {
        group.keyframeAnimation = {
            duration: 760, easing: 'cubicOut',
            keyframes: [{ percent: 0, scaleX: 0.08, scaleY: 0.08 }, { percent: 1, scaleX: 1, scaleY: 1 }]
        };
    }
    const middle = (angle + end) / 2;
    const distance = fraction === 1 && !inner ? 0 : inner + (r - inner) * (inner ? 0.5 : 0.63);
    const size = Number(label.fontSize) || 12;
    const text = label.valueUnit ? String(label.value) + label.valueUnit : percent(fraction);
    if (label.show && r - inner > size && fraction * turn * r * tilt > text.length * size * 0.7) {
        group.children.push({
            type: 'text', name: 'percent', x: Math.cos(middle) * distance, y: Math.sin(middle) * distance * tilt,
            z2: 18, silent: true,
            style: {
                text, fontWeight: 700, fontSize: size, fill: label.color || '#fff',
                align: 'center', verticalAlign: 'middle', textShadowColor: 'rgba(0,20,45,0.8)', textShadowBlur: 4
            }
        });
    }
    return group;
}

// Each slice is one legend entry. ECharts filters the active series when
// the user toggles a legend item, so hidden values leave the denominator.
export function buildDepthPie(option, chartInfo, preset, animationMode = 'off') {
    const source = option.series[0] || {};
    const colors = preset ? preset.colors : palette;
    const label = { ...source.label, ...(preset && { color: preset.label }) };
    const rows = (Array.isArray(source.data) ? source.data : []).map((item, index) => {
        const raw = item && typeof item === 'object' ? item.value : item;
        const n = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
        const custom = item && item.itemStyle && item.itemStyle.color;
        const color = typeof custom === 'string' ? custom : colors[index % colors.length];
        const name = item && item.name != null ? String(item.name) : String(index + 1);
        return { name, color, value: Number.isFinite(n) && n > 0 ? n : 0, colors: paint(color) };
    });
    let previous;
    let geometry;
    const series = rows.map((row, i) => ({
        name: row.name, type: 'custom', coordinateSystem: 'none',
        data: [row.value], itemStyle: { color: row.color },
        renderItem(params, api) {
            const active = api.currentSeriesIndices();
            const width = api.getWidth(), height = api.getHeight();
            const key = [width, height, ...active].join(',');
            if (key !== previous) {
                geometry = layout(rows, active, chartInfo, width, height);
                previous = key;
            }
            const slice = geometry.slices[i];
            return slice ? renderSlice(slice, geometry, row.colors, { ...label, value: row.value, valueUnit: chartInfo.valueUnit }, animationMode) : null;
        }
    }));
    const foreground = preset ? preset.label : '#d7e7f4';
    return {
        ...option, series, animation: animationMode !== 'off', animationDurationUpdate: 0,
        title: {
            ...option.title,
            textStyle: { ...(option.title && option.title.textStyle), color: preset ? foreground : (chartInfo.titleColor || foreground) }
        },
        legend: {
            ...option.legend, type: 'scroll', itemWidth: 14, itemHeight: 10, itemGap: 14,
            textStyle: { color: preset ? foreground : (chartInfo.iconColor || foreground) },
            pageTextStyle: { color: foreground }, pageIconColor: foreground
        },
        tooltip: {
            ...option.tooltip, confine: true,
            formatter(params) {
                const row = rows[params.seriesIndex];
                const slice = geometry && geometry.slices[params.seriesIndex];
                if (!row || !slice) return '';
                const value = row.value + (chartInfo.valueUnit || '');
                return (params.marker || '') + echarts.format.encodeHTML(`${row.name}  ${value}  (${percent(slice.fraction)})`);
            }
        },
        graphic: rows.some(row => row.value > 0) ? [] : [{
            type: 'text', silent: true, left: 'center', top: 'middle',
            style: { text: t('chart.noData'), fill: foreground, fontSize: 14 }
        }]
    };
}
