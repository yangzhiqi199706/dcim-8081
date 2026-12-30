import * as echarts from 'echarts';

const stops = entries => entries.map(([offset, color]) => ({ offset, color }));
const vertical = entries => new echarts.graphic.LinearGradient(0, 0, 0, 1, stops(entries));
const radial = (x, y, r, entries) => new echarts.graphic.RadialGradient(x, y, r, stops(entries));
const path = (d, fill) => ({ type: 'path', shape: { d }, style: { fill } });

// A fixed local radius keeps both the water line and reflections aligned on resize.
const surface = (ratio, phase, amplitude) => {
    const mean = 100 - 200 * ratio;
    return Array.from({ length: 65 }, (_, i) => {
        const x = i * 5 - 160;
        return [x, mean + amplitude * Math.sin(x * Math.PI / 112 + phase)];
    });
};

function water(ratio, tokens, mode) {
    if (ratio <= 0) return [];
    const { waveColor, highlightColor } = tokens;
    const liquid = vertical([[0, highlightColor], [0.32, waveColor], [1, waveColor]]);
    if (ratio >= 1) {
        return [{ type: 'rect', name: 'water-full', shape: { x: -100, y: -100, width: 200, height: 200 }, style: { fill: liquid } }];
    }
    const amplitude = Math.min(7.5, 72 * Math.min(ratio, 1 - ratio));
    const wave = (name, phase, fill, back) => {
        const points = surface(ratio, phase, amplitude);
        const shift = back ? 31 : -42;
        const layer = {
            name, type: 'group',
            children: [
                {
                    type: 'polygon', shape: { points: [...points, [160, 103], [-160, 103]] },
                    style: { fill, opacity: back ? 0.62 : 0.98 }
                },
                {
                    type: 'polyline', shape: { points },
                    style: { fill: null, stroke: back ? highlightColor : '#e7ffff', opacity: back ? 0.7 : 0.82, lineWidth: 1.3 }
                }
            ]
        };
        if (mode === 'flow') {
            layer.keyframeAnimation = {
                duration: back ? 4700 : 3600, loop: true,
                keyframes: [{ percent: 0, x: shift }, { percent: 0.5, x: -shift, easing: 'sinusoidalInOut' },
                    { percent: 1, x: shift, easing: 'sinusoidalInOut' }]
            };
        }
        return layer;
    };
    return [wave('water-back', 2.9, highlightColor, true), wave('water-front', 0.1, liquid, false)];
}

const glassSheen = () => [
    path('M-85 -23 C-61 -105 34 -110 77 -49 C34 -69 -20 -37 -64 -19 Q-90 -6 -85 -23Z',
        vertical([[0, 'rgba(244,254,255,0.55)'], [0.4, 'rgba(213,244,255,0.15)'], [1, 'rgba(230,253,255,0.02)']])),
    path('M-78 -34 C-70 -56 -48 -74 -31 -78 Q-24 -79 -28 -74 C-48 -65 -65 -47 -74 -31 Q-81 -23 -78 -34Z',
        vertical([[0, 'rgba(255,255,255,0.55)'], [0.5, '#ffffff'], [1, 'rgba(255,255,255,0.22)']])),
    path('M74 -42 C99 -10 86 45 54 67 Q86 21 74 -42Z',
        vertical([[0, 'rgba(231,254,255,0.04)'], [0.5, 'rgba(229,254,255,0.46)'], [1, 'rgba(237,255,255,0.06)']])),
    path('M-58 63 Q0 106 62 57 Q12 119 -58 63Z',
        vertical([[0, 'rgba(231,254,255,0.01)'], [1, 'rgba(229,254,255,0.52)']]))
];

export function buildGlassWaterBall(info, tokens, ratio, text, mode, shapeFor) {
    const key = info.waterBallShape || 'circle';
    const shell = (radius, name, style) => ({ ...shapeFor(key, 0, 0, radius, name), style });
    const rim = new echarts.graphic.LinearGradient(0.2, 0, 0.78, 1, stops([
        [0, '#ffffff'], [0.14, '#c6efff'], [0.38, tokens.borderColor],
        [0.72, 'rgba(204,247,255,0.75)'], [0.9, tokens.waveColor], [1, '#e4fbff']
    ]));
    const refraction = radial(0.5, 0.49, 0.51, [
        [0, 'rgba(0,16,42,0.04)'], [0.62, 'rgba(0,21,57,0.10)'], [0.86, 'rgba(0,14,40,0.40)'],
        [0.94, 'rgba(0,16,45,0.56)'], [1, 'rgba(192,244,255,0.34)']
    ]);
    return {
        animation: mode !== 'off', backgroundColor: 'transparent',
        series: [{
            name: 'water-ball-value', type: 'custom', coordinateSystem: 'none', silent: true, data: [ratio],
            renderItem(_, api) {
                const scale = Math.min(api.getWidth(), api.getHeight()) / 228;
                if (!(scale > 0)) return null;
                const outline = shell(102, 'glass-rim', {
                    fill: null, stroke: rim, lineWidth: 3.2, shadowColor: tokens.shadowColor, shadowBlur: 7
                });
                if (mode === 'pulse') {
                    outline.keyframeAnimation = {
                        duration: 2200, loop: true,
                        keyframes: [0, 0.5, 1].map(percent => ({
                            percent, style: { opacity: percent === 0.5 ? 1 : 0.72, shadowBlur: percent === 0.5 ? 16 : 4 }
                        }))
                    };
                }
                const liquid = { type: 'group', name: 'liquid', children: water(ratio, tokens, mode) };
                if (mode === 'entrance' && ratio > 0) {
                    liquid.keyframeAnimation = {
                        duration: 1100, keyframes: [{ percent: 0, y: 205 * ratio + 8 }, { percent: 1, y: 0, easing: 'cubicOut' }]
                    };
                }
                const bowl = {
                    type: 'group', scaleX: scale, scaleY: scale,
                    children: [
                        shell(103, 'glass-base', { fill: '#091928', shadowBlur: 10, shadowOffsetY: 3, shadowColor: 'rgba(0,4,14,0.58)' }),
                        shell(100, 'water-ball-background', { fill: tokens.backgroundFill }),
                        {
                            type: 'group', clipPath: shapeFor(key, 0, 0, 100),
                            children: [
                                liquid,
                                shell(100, 'glass-shading', { fill: refraction }),
                                ...glassSheen()
                            ]
                        },
                        shell(97, 'glass-inner-rim', { fill: null, stroke: 'rgba(220,250,255,0.38)', lineWidth: 1.2 }),
                        outline
                    ]
                };
                const fontSize = Math.min(Math.max(1, Number(info.dataFontSize) || 24), 55 * scale);
                const family = info.dataFontFamily || info.fontFamily || 'Arial';
                const label = (value, size, y, weight, fontStyle = 'normal') => {
                    const content = String(value);
                    const width = echarts.format.getTextRect(content, `${fontStyle} ${weight} ${size}px ${family}`).width;
                    const available = scale * (key === 'triangle' ? 83 : key === 'arrow' && y > 0 ? 55 : 158);
                    return {
                        type: 'text', y,
                        style: {
                            text: content, fontSize: width > available ? size * available / width : size,
                            fontWeight: weight, fontStyle, fill: tokens.labelColor, fontFamily: family,
                            align: 'center', verticalAlign: 'middle',
                            textShadowColor: info.waterBallTextShadowColor || 'rgba(1,16,43,0.85)', textShadowBlur: 5, textShadowOffsetY: 1
                        }
                    };
                };
                const main = label(text, fontSize, info.subtitleText ? -fontSize * 0.24 : 0,
                    info.fontStyle ? (/bold/i.test(info.fontStyle) ? 700 : 400) : 600,
                    /italic/i.test(info.fontStyle) ? 'italic' : 'normal');
                const children = [bowl, main];
                if (info.subtitleText) children.push(label(info.subtitleText, fontSize * 0.48, fontSize * 0.65, 500));
                return { type: 'group', $mergeChildren: false, x: api.getWidth() / 2, y: api.getHeight() / 2, children };
            }
        }]
    };
}
