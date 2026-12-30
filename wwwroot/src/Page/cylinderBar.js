import * as echarts from 'echarts';

const cylinderColors = ['#18a8f5', '#1bc9a2', '#ffac3e', '#997aff', '#f4627e'];

// Keep a single light source across the curved surface, including threshold colors.
const makePaint = (color, soft) => {
    const [r, g, b, a = 1] = echarts.color.parse(color) || [24, 168, 245];
    const tint = amount => {
        const mix = value => Math.round(value * (1 - Math.abs(amount)) + 255 * Math.max(0, amount));
        return `rgba(${mix(r)},${mix(g)},${mix(b)},${a})`;
    };
    const gradient = (x, y, stops) => new echarts.graphic.LinearGradient(0, 0, x, y,
        stops.map(([offset, amount]) => ({ offset, color: tint(amount) })));
    if (soft) return {
        soft: true,
        body: gradient(0, 1, [[0, 0], [1, 0.29]]),
        face: tint(0.29),
        rim: tint(0.29)
    };
    return {
        body: gradient(1, 0, [
            [0, -0.28], [0.09, 0.02], [0.24, 0.52], [0.35, 0.29],
            [0.54, 0], [0.83, -0.43], [0.94, -0.38], [1, -0.1]
        ]),
        face: gradient(0.5, 1, [[0, 0.72], [0.55, 0.42], [1, 0.08]]),
        rim: tint(0.73)
    };
};

// Local coordinates run from the baseline (0, 0) to the value (0, -length).
// Both caps fit inside that interval, even for sub-pixel values.
const cylinder = (radius, length, paint, direction, horizontal, mode, index) => {
    const depth = Math.min(radius * (paint.soft ? 0.48 : 0.36), length / 4);
    const top = paint.soft ? -length : depth - length;
    const arc = `A${radius} ${depth} 0 0 1`;
    const shape = { d: `M${-radius} ${top} ${arc} ${radius} ${top} V${-depth} ${arc} ${-radius} ${-depth} Z` };
    const face = {
        type: 'ellipse',
        shape: { cx: 0, cy: top, rx: radius, ry: depth },
        style: { fill: paint.face, stroke: paint.soft ? null : paint.rim, lineWidth: Math.min(depth * 0.3, 0.85) }
    };
    const group = {
        type: 'group', rotation: horizontal ? -Math.PI / 2 : 0, scaleY: direction,
        children: [
            { type: 'path', shape, style: { fill: paint.body } },
            ...(paint.soft ? [] : [{ type: 'path', shape, style: {
                fill: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: 'rgba(0,12,38,0)' },
                    { offset: 0.65, color: 'rgba(0,12,38,0.09)' },
                    { offset: 1, color: 'rgba(0,12,38,0.36)' }
                ])
            } }]),
            face
        ]
    };
    const delay = (index % 6) * 100;
    if (mode === 'entrance') {
        group.keyframeAnimation = {
            duration: 900, delay, easing: 'cubicOut',
            keyframes: [{ percent: 0, scaleY: 0 }, { percent: 1, scaleY: direction }]
        };
    } else if (mode === 'pulse') {
        face.style.shadowColor = paint.rim;
        face.keyframeAnimation = {
            duration: 1600, delay, loop: true,
            keyframes: [0, 0.5, 1].map(percent => ({ percent, style: { shadowBlur: percent === 0.5 ? 14 : 0 } }))
        };
    } else if (mode === 'flow') {
        const height = length * 0.34;
        group.children.splice(group.children.length - 1, 0, {
            type: 'group', clipPath: { type: 'path', shape },
            children: [{
                type: 'rect', shape: { x: -radius, y: 0, width: radius * 2, height },
                style: { fill: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: 'rgba(255,255,255,0)' },
                    { offset: 0.5, color: 'rgba(255,255,255,0.46)' },
                    { offset: 1, color: 'rgba(255,255,255,0)' }
                ]) },
                keyframeAnimation: {
                    duration: 1800, delay, loop: true,
                    keyframes: [{ percent: 0, y: 0 }, { percent: 1, y: -length - height }]
                }
            }]
        });
    }
    return group;
};

const labelText = (label, value) => (label.formatter || '{c}').replace('{c}', () => String(value));

const valueLabel = (label, value, horizontal, distance) => {
    const negative = value < 0;
    const offset = distance + (negative ? -5 : 5);
    return {
        type: 'text', silent: true, z2: 5,
        x: horizontal ? offset : 0, y: horizontal ? 0 : -offset,
        style: {
            text: labelText(label, value), fill: label.color, fontSize: label.fontSize,
            fontWeight: label.fontWeight, textShadowColor: label.textShadowColor, textShadowBlur: label.textShadowBlur,
            align: horizontal ? (negative ? 'right' : 'left') : 'center',
            verticalAlign: horizontal ? 'middle' : (negative ? 'top' : 'bottom')
        }
    };
};

export const buildCylinderSeries = (option, horizontal, mode, info = {}) => {
    const soft = info.chartBarStyle === 'gradientCylinder';
    const trackValue = Number(info.cylinderTrackValue);
    const series = option.series || [];
    const bars = series.map((item, i) => item.type === 'bar' ? i : -1).filter(i => i >= 0);
    if (!option.color) option.color = cylinderColors;
    // Keep automatic tracks level even when the tallest reading reaches the axis bound.
    const peaks = [0, 0];
    if (soft && info.barbackgroundSwitch === '2' && !(trackValue > 0)) {
        bars.forEach(i => (series[i].data || []).forEach(point => {
            const n = Number(point && typeof point === 'object' ? point.value : point);
            const side = n < 0 ? 1 : 0;
            if (Number.isFinite(n)) peaks[side] = Math.max(peaks[side], Math.abs(n));
        }));
    }
    const paints = new Map();
    return series.map((item, seriesId) => {
        if (item.type !== 'bar') return item;
        const { label, data } = item;
        if (label && label.show && option.grid) {
            const fontSize = Number(label.fontSize) || 12;
            const font = `${label.fontWeight || 'normal'} ${fontSize}px sans-serif`;
            (data || []).forEach(point => {
                const value = point && typeof point === 'object' ? point.value : point;
                if (value == null || !Number.isFinite(Number(value))) return;
                const side = horizontal ? (value < 0 ? 'left' : 'right') : (value < 0 ? 'bottom' : 'top');
                const size = horizontal ? echarts.format.getTextRect(labelText(label, value), font).width : fontSize;
                option.grid[side] = Math.max(option.grid[side] || 0, Math.ceil(size) + 10);
            });
        }
        return {
            ...item, type: 'custom',
            ...(soft && seriesId === bars[0] ? {
                itemStyle: { ...item.itemStyle, color: info.cylinderColor || '#3986ff' }
            } : {}),
            renderItem(params, api) {
                const value = api.value(horizontal ? 0 : 1);
                if (!Number.isFinite(value)) return null;
                // Recompute the available slots on each resize and legend change.
                const { coordSys, context, seriesIndex, dataIndex } = params;
                if (!context.slot) {
                    const active = api.currentSeriesIndices().filter(i => bars.includes(i));
                    context.slot = api.barLayout({
                        count: active.length, barMaxWidth: parseFloat(item.barWidth || item.barMaxWidth) || 42,
                        barGap: '18%', barCategoryGap: active.length > 1 ? '24%' : (soft ? '57%' : '36%')
                    })[active.indexOf(seriesIndex)];
                }
                const { width, offsetCenter } = context.slot;
                const category = api.value(horizontal ? 1 : 0);
                const coord = n => api.coord(horizontal ? [n, category] : [category, n]);
                const start = coord(0);
                const end = coord(value);
                const low = horizontal ? coordSys.x : coordSys.y;
                const high = low + (horizontal ? coordSys.width : coordSys.height);
                const axis = horizontal ? 0 : 1;
                const base = Math.max(low, Math.min(high, start[axis]));
                const tip = Math.max(low, Math.min(high, end[axis]));
                const distance = horizontal ? tip - base : base - tip;
                const center = end[1 - axis] + offsetCenter;
                if (!Number.isFinite(distance) || !Number.isFinite(center) || width <= 0) return null;
                const children = [];
                if (soft && info.barbackgroundSwitch === '2') {
                    const color = info.barbackground || '#559ec7';
                    const direction = value < 0 ? -1 : 1;
                    const limit = (horizontal ? direction > 0 : direction < 0) ? high : low;
                    const available = Math.abs(limit - base);
                    const fixed = trackValue > 0 && Number.isFinite(trackValue);
                    const target = fixed ? trackValue : peaks[value < 0 ? 1 : 0];
                    const pixels = (coord(direction * target)[axis] - base) * direction * (horizontal ? 1 : -1);
                    const length = Math.min(available, Math.max(fixed ? 0 : available * 8 / 9, pixels));
                    if (length > 0) children.push(cylinder(width / 2, length, {
                        soft: true, body: echarts.color.modifyAlpha(color, 0.13), face: echarts.color.modifyAlpha(color, 0.22)
                    }, direction, horizontal, 'off', dataIndex));
                } else if (!soft && item.showBackground && item.backgroundStyle) {
                    const track = horizontal
                        ? { x: low - base, y: -width / 2, width: high - low, height: width }
                        : { x: -width / 2, y: low - base, width, height: high - low };
                    children.push({ type: 'rect', shape: { ...track, r: width / 5 }, style: { fill: item.backgroundStyle.color } });
                }
                if (distance !== 0) {
                    const visual = api.visual('color');
                    const fill = visual && visual.colorStops ? visual.colorStops[0].color : visual;
                    if (!paints.has(fill)) paints.set(fill, makePaint(fill, soft));
                    children.push(cylinder(width / 2, Math.abs(distance), paints.get(fill), Math.sign(distance), horizontal, mode, dataIndex));
                }
                if (label && label.show && end[axis] >= low && end[axis] <= high) {
                    children.push(valueLabel(label, value, horizontal, distance + (soft ? Math.sign(distance) * width * 0.24 : 0)));
                }
                if (!children.length) return null;
                return { type: 'group', x: horizontal ? base : center, y: horizontal ? center : base, children };
            }
        };
    });
};
