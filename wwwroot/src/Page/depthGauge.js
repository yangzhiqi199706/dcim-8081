import * as echarts from 'echarts';

// Dial angles are clockwise in screen space. Leave the bottom clear for the readout.
const start = Math.PI * 145 / 180;
const span = Math.PI * 250 / 180;
const angle = fraction => start + span * fraction;
const stops = colors => colors.map((color, i) => ({ offset: i / (colors.length - 1), color }));
const linear = (x, y, ...colors) => new echarts.graphic.LinearGradient(0, 0, x, y, stops(colors));
const radial = (x, y, ...colors) => new echarts.graphic.RadialGradient(x, y, 0.59, stops(colors));
const circle = (r, fill, style) => ({ type: 'circle', shape: { cx: 0, cy: 0, r }, style: { fill, ...style } });
const arc = (r, width, stroke, from, to) => ({
    type: 'arc', shape: { cx: 0, cy: 0, r, startAngle: angle(from), endAngle: angle(to) },
    style: { fill: null, stroke, lineWidth: width }
});
const number = (value, fallback) => value != null && String(value).trim() && Number.isFinite(Number(value))
    ? Number(value) : fallback;
const textColor = (color, fallback) => !color || /^(#000(000)?|black|rgb\(0,\s*0,\s*0\))$/i.test(color) ? fallback : color;

const dial = r => [
    circle(r, '#040d18', { shadowColor: 'rgba(0,0,0,0.55)', shadowBlur: r * 0.06, shadowOffsetY: r * 0.035 }),
    circle(r * 0.99, linear(0.26, 1, '#ffffff', '#637687', '#d4e5f2', '#35465b', '#a9c0d4')),
    circle(r * 0.976, linear(1, 0.37, '#758da5', '#e8f4ff', '#738da4', '#32475d', '#718699', '#daeaf6', '#334961')),
    ...[0.966, 0.951, 0.936].map(k => circle(r * k, null, {
        lineWidth: r * 0.005, stroke: 'rgba(0,20,40,0.27)'
    })),
    circle(r * 0.922, linear(0.32, 1, '#102037', '#374a5b', '#99afbe', '#ecf8ff')),
    circle(r * 0.902, '#020a12'),
    circle(r * 0.879, radial(0.45, 0.39, '#183550', '#122942', '#091928', '#020a12'))
];

const drawScale = (r, info, min, max, preset) => {
    const elements = [];
    let previous = 0;
    for (let i = 1; i <= 4; i++) {
        const next = Math.min(1, number(info['axisLine' + i], 0));
        if (next <= previous) continue;
        const color = info['axisLineColor' + i] || '#517592';
        const line = arc(0.833 * r, 0.041 * r, color, previous, next);
        line.style.shadowColor = color;
        line.style.shadowBlur = r * 0.04;
        elements.push(line);
        previous = next;
    }
    if (previous < 1) elements.push(arc(0.833 * r, 0.041 * r, '#517592', previous, 1));
    const tickColor = preset ? preset.axis : textColor(info.markColor, '#bad6eb');
    const labelColor = preset ? preset.label : textColor(info.markFontColor, '#ddecf9');
    const stepCount = r < 75 ? 5 : 10;
    const labels = Array.from({ length: stepCount + 1 }, (_, index) =>
        String(Number((min + (max - min) * index / stepCount).toPrecision(9))));
    const size = r * (r < 75 ? 0.135 : 0.105);
    const labelWidth = Math.max(...labels.map(text => echarts.format.getTextRect(text, `500 ${size}px sans-serif`).width));
    const tickSize = labelWidth > 0.186 * r ? size * 0.186 * r / labelWidth : size;
    const coords = (a, length) => [Math.cos(a) * length * r, Math.sin(a) * length * r];
    const ticks = ['', ''];
    for (let i = 0; i <= stepCount * 5; i++) {
        const major = i % 5 === 0;
        const fraction = i / (stepCount * 5);
        const a = angle(fraction);
        ticks[major ? 1 : 0] += `M${coords(a, 0.791)}L${coords(a, major ? 0.73 : 0.757)}`;
        if (!major || min === max) continue;
        const text = labels[i / 5];
        const [x, y] = coords(a, 0.621);
        elements.push({
            type: 'text', x, y,
            style: {
                text, align: 'center', verticalAlign: 'middle', fill: labelColor,
                fontSize: tickSize, fontWeight: 500
            }
        });
    }
    ticks.forEach((d, i) => elements.push({
        type: 'path', shape: { d },
        style: { stroke: tickColor, opacity: i ? 1 : 0.73, lineWidth: (i ? 0.016 : 0.009) * r, fill: null }
    }));
    return elements;
};

const entrance = (first, last) => ({
    duration: 950, easing: 'cubicOut', keyframes: [{ percent: 0, ...first }, { percent: 1, ...last }]
});

const indicator = (r, fraction, accent, showProgress, mode) => {
    const elements = [];
    if (showProgress) {
        const track = arc(r * 0.482, r * 0.037, '#243d53', 0, 1);
        track.style.lineCap = 'round';
        elements.push(track);
        if (fraction > 0) {
            const light = arc(r * 0.482, r * 0.037, accent, 0, fraction);
            Object.assign(light.style, { shadowColor: accent, shadowBlur: 0.08 * r, lineCap: 'round' });
            if (mode === 'entrance') light.keyframeAnimation = entrance(
                { shape: { endAngle: start } }, { shape: { endAngle: angle(fraction) } }
            );
            elements.push(light);
        }
    }
    if (fraction !== null) {
        const shape = { points: [[-0.15 * r, -0.038 * r], [0, -0.045 * r], [0.516 * r, 0], [0, 0.045 * r], [-0.15 * r, 0.038 * r]] };
        const hand = {
            name: 'needle', type: 'group', rotation: -angle(fraction),
            // A second polygon casts the shadow without rotating a filter in SVG.
            children: [{ type: 'polygon', y: 0.025 * r, shape, style: { fill: 'rgba(0,6,19,0.5)' } }, {
                type: 'polygon', shape,
                style: {
                    fill: linear(0, 1, '#ffffff', '#d3f8ff', accent, '#1a3753'),
                    stroke: '#dbf5ff', lineWidth: 0.005 * r
                }
            }]
        };
        if (mode === 'entrance') hand.keyframeAnimation = entrance({ rotation: -start }, { rotation: hand.rotation });
        elements.push(hand);
    }
    const hub = circle(0.048 * r, radial(0.3, 0.23, '#fcfeff', accent, '#134260'), {
        shadowBlur: r * 0.07, shadowColor: accent
    });
    if (mode === 'pulse') hub.keyframeAnimation = {
        duration: 1800, loop: true,
        keyframes: [0, 0.5, 1].map(percent => ({ percent, style: { shadowBlur: r * (percent === 0.5 ? 0.2 : 0.025) } }))
    };
    elements.push(circle(0.106 * r, '#040f19'), circle(0.097 * r, linear(0.5, 1, '#fff', '#96b4cb', '#364e67', '#afc9dd')),
        circle(0.07 * r, '#102337'), hub);
    return elements;
};

const readout = (text, y, width, size, color, bold) => {
    const style = { text, fill: color, align: 'center', verticalAlign: 'middle', fontWeight: bold ? 700 : 500 };
    const measured = echarts.format.getTextRect(text, `${style.fontWeight} ${size}px sans-serif`).width;
    style.fontSize = measured > width ? size * width / measured : size;
    return { type: 'text', y, style };
};

export const buildDepthGauge = (option, chartInfo, preset, animationMode) => {
    const source = option.series[0];
    const point = source.data[0];
    const raw = point.value;
    const value = number(raw, null);
    const min = number(chartInfo.min, 0);
    const max = number(chartInfo.max, 100);
    const fraction = value === null || max === min ? null : Math.max(0, Math.min(1, (value - min) / (max - min)));
    const title = point.name || '';
    const accent = preset ? preset.colors[0] : (chartInfo.progressColor || '#36d9ff');
    const progress = (chartInfo.progressSelect || chartInfo.progressSwitch) === '2';
    const detail = value === null ? '--' : String(raw) + (chartInfo.valueUnit || '');
    return {
        ...option, animation: animationMode !== 'off', animationDurationUpdate: 0,
        series: [{
            type: 'custom', coordinateSystem: 'none', silent: true, data: source.data,
            renderItem: (params, api) => {
                const w = api.getWidth();
                const h = api.getHeight();
                const r = Math.min(w, h) * 0.47;
                if (!(r > 0)) return null;
                const children = [
                    ...dial(r), ...drawScale(r, chartInfo, min, max, preset),
                    ...indicator(r, fraction, accent, progress, animationMode),
                    readout(detail, r * (title ? 0.465 : 0.508), r * 0.78,
                        Math.min(Number(chartInfo.dataFontSize) || 24, r * 0.242),
                        preset ? preset.label : textColor(chartInfo.dataColor, '#f3fbff'), true)
                ];
                if (title) children.push(readout(title, r * 0.687, r * 0.92,
                    Math.min(Number(chartInfo.titleFontSize) || 14, r * 0.136),
                    preset ? preset.label : textColor(chartInfo.titleColor, '#c1d7e7'), false));
                const lens = {
                    type: 'ellipse', x: -0.13 * r, y: -0.41 * r, rotation: 0.28,
                    shape: { cx: 0, cy: 0, rx: r * 0.638, ry: r * 0.364 },
                    style: { fill: linear(0, 1, 'rgba(195,231,255,0.13)', 'rgba(195,231,255,0.018)') }
                };
                if (animationMode === 'flow') lens.keyframeAnimation = {
                    duration: 3500, loop: true,
                    keyframes: [{ percent: 0, x: -0.15 * r, style: { opacity: 0 } },
                        { percent: 0.45, x: 0, style: { opacity: 1 } }, { percent: 1, x: 0.2 * r, style: { opacity: 0 } }]
                };
                children.push(lens);
                // Tick counts vary with size. Replacing the dial prevents labels'
                // transforms from being inherited by the needle on a resize.
                return { type: 'group', $mergeChildren: false, x: w / 2, y: h / 2, children };
            }
        }]
    };
};
