import { buildGlassWaterBall } from '../glassWaterBall';
import {
    chartStylePresets,
    clampNumber,
    getAnimationMode,
    getNumericValue,
    getPositiveNumber,
    hexToRgba,
    isDefaultDarkLabelColor
} from './chartStylePresets';

const getFirstWaterBallValue = (chartInfo = {}) => {
    if (chartInfo.value !== undefined) return getNumericValue(chartInfo.value, 0);
    const data = chartInfo.data;
    if (Array.isArray(data) && data.length > 0) {
        const first = data[0];
        if (first && typeof first === 'object') {
            if (first.value !== undefined) return getNumericValue(first.value, 0);
            if (Array.isArray(first.data) && first.data.length > 0) return getNumericValue(first.data[0], 0);
        }
        return getNumericValue(first, 0);
    }
    return getNumericValue(data, 0);
};

export const getWaterBallRatio = (chartInfo = {}) => {
    const fixedValue = getPositiveNumber(chartInfo.waterBallFixedValue, 100);
    return clampNumber(getFirstWaterBallValue(chartInfo) / fixedValue, 0, 1);
};

const buildWaterBallClipShape = (shapeKey, cx, cy, radius, name = 'water-ball-clip') => {
    const left = cx - radius;
    const top = cy - radius;
    const size = radius * 2;
    const base = { name, silent: true };
    if (shapeKey === 'rect') {
        return { ...base, type: 'rect', shape: { x: left, y: top, width: size, height: size } };
    }
    if (shapeKey === 'roundedRect') {
        return { ...base, type: 'rect', shape: { x: left, y: top, width: size, height: size, r: radius * 0.18 } };
    }
    if (shapeKey === 'triangle') {
        return { ...base, type: 'polygon', shape: { points: [[cx, top], [left, top + size], [left + size, top + size]] } };
    }
    if (shapeKey === 'diamond') {
        return { ...base, type: 'polygon', shape: { points: [[cx, top], [left + size, cy], [cx, top + size], [left, cy]] } };
    }
    if (shapeKey === 'drop') {
        return { ...base, type: 'polygon', shape: { points: [[cx, top], [left + size * 0.86, top + size * 0.42], [cx, top + size], [left + size * 0.14, top + size * 0.42]] } };
    }
    if (shapeKey === 'arrow') {
        return { ...base, type: 'polygon', shape: { points: [[cx, top], [left + size, cy], [left + size * 0.64, cy], [left + size * 0.64, top + size], [left + size * 0.36, top + size], [left + size * 0.36, cy], [left, cy]] } };
    }
    return { ...base, type: 'circle', shape: { cx, cy, r: radius } };
};

const buildWaterBallWavePoints = (cx, cy, radius, ratio, phase = 0, horizontalPadding = 0) => {
    const points = [];
    const left = cx - radius - horizontalPadding;
    const right = cx + radius + horizontalPadding;
    const bottom = cy + radius;
    const topY = bottom - radius * 2 * ratio;
    const amplitude = Math.max(3, radius * 0.075);
    const steps = 32;
    for (let index = 0; index <= steps; index += 1) {
        const percent = index / steps;
        const x = left + (radius * 2 + horizontalPadding * 2) * percent;
        const y = topY + Math.sin(percent * Math.PI * 2 + phase) * amplitude;
        points.push([x, y]);
    }
    points.push([right, bottom + radius * 0.12], [left, bottom + radius * 0.12]);
    return points;
};

const getWaterBallStyleTokens = (chartInfo = {}) => {
    const styleKey = chartInfo.chartStyle || chartInfo.chartThemeStyle || 'original';
    const preset = styleKey && styleKey !== 'original' ? chartStylePresets[styleKey] : null;
    const waveColor = preset ? preset.colors[0] : (chartInfo.waterBallWaveColor || '#4992FF');
    const waveColor2 = preset ? (preset.colors[2] || preset.colors[1] || preset.label) : (chartInfo.waterBallWaveColor2 || '#7CFFB2');
    const shadowColor = preset ? preset.shadow : waveColor;
    const labelColor = preset && isDefaultDarkLabelColor(chartInfo.dataColor)
        ? preset.label
        : (chartInfo.dataColor || '#ffffff');
    const backgroundFill = preset ? {
        type: 'linear',
        x: 0,
        y: 0,
        x2: 1,
        y2: 1,
        colorStops: [
            { offset: 0, color: hexToRgba(preset.colors[1] || preset.colors[0], 0.46) },
            { offset: 0.55, color: 'rgba(4, 20, 38, 0.92)' },
            { offset: 1, color: hexToRgba(preset.colors[0], 0.28) }
        ]
    } : (chartInfo.waterBallBackgroundColor || 'rgba(68, 181, 226, 0.3)');

    return {
        preset,
        waveColor,
        backgroundFill,
        labelColor,
        borderColor: preset ? hexToRgba(preset.axis, 0.72) : (chartInfo.waterBallBorderColor || 'rgba(255, 255, 255, 0.14)'),
        highlightColor: chartInfo.waterBallWaveHighlightColor || waveColor2,
        shadowColor,
        accentColor: preset ? (preset.colors[1] || preset.colors[0]) : waveColor
    };
};

const getWaterBallMotionGraphicLayer = (mode, tokens, cx, cy, radius) => {
    if (mode === 'entrance') {
        return [{
            name: 'water-ball-motion-entrance',
            type: 'ring',
            silent: true,
            z: 6,
            origin: [cx, cy],
            shape: { cx, cy, r: radius + 7, r0: radius + 3 },
            style: {
                fill: 'transparent',
                stroke: tokens.borderColor,
                lineWidth: 2,
                opacity: 0.68,
                shadowBlur: 20,
                shadowColor: tokens.shadowColor
            },
            keyframeAnimation: {
                duration: 1200,
                loop: false,
                keyframes: [
                    { percent: 0, scaleX: 0.82, scaleY: 0.82, style: { opacity: 0 } },
                    { percent: 0.55, scaleX: 1.08, scaleY: 1.08, style: { opacity: 0.78 } },
                    { percent: 1, scaleX: 1, scaleY: 1, style: { opacity: 0.42 } }
                ]
            }
        }];
    }
    if (mode === 'pulse') {
        return [{
            name: 'water-ball-motion-pulse',
            type: 'ring',
            silent: true,
            z: 6,
            origin: [cx, cy],
            shape: { cx, cy, r: radius + 8, r0: Math.max(0, radius - 2) },
            style: {
                fill: 'transparent',
                stroke: tokens.borderColor,
                lineWidth: 2,
                opacity: 0.28,
                shadowBlur: 16,
                shadowColor: tokens.shadowColor
            },
            keyframeAnimation: {
                duration: 1500,
                loop: true,
                keyframes: [
                    { percent: 0, scaleX: 0.98, scaleY: 0.98, style: { opacity: 0.18, shadowBlur: 10 } },
                    { percent: 0.5, scaleX: 1.08, scaleY: 1.08, style: { opacity: 0.62, shadowBlur: 28 } },
                    { percent: 1, scaleX: 0.98, scaleY: 0.98, style: { opacity: 0.18, shadowBlur: 10 } }
                ]
            }
        }];
    }
    if (mode === 'flow') {
        return [{
            name: 'water-ball-motion-flow',
            type: 'group',
            silent: true,
            z: 7,
            origin: [cx, cy],
            children: [
                {
                    name: 'water-ball-motion-flow-arc',
                    type: 'arc',
                    shape: {
                        cx,
                        cy,
                        r: radius + 7,
                        startAngle: -Math.PI * 0.22,
                        endAngle: Math.PI * 0.42,
                        clockwise: true
                    },
                    style: {
                        stroke: tokens.labelColor,
                        fill: null,
                        opacity: 0.78,
                        lineWidth: 4,
                        lineCap: 'round',
                        shadowBlur: 24,
                        shadowColor: tokens.shadowColor
                    }
                },
                {
                    name: 'water-ball-motion-flow-tail',
                    type: 'arc',
                    shape: {
                        cx,
                        cy,
                        r: radius + 4,
                        startAngle: -Math.PI * 0.38,
                        endAngle: -Math.PI * 0.06,
                        clockwise: true
                    },
                    style: {
                        stroke: tokens.accentColor,
                        fill: null,
                        opacity: 0.28,
                        lineWidth: 2,
                        lineCap: 'round',
                        shadowBlur: 12,
                        shadowColor: tokens.shadowColor
                    }
                }
            ],
            keyframeAnimation: {
                duration: 1800,
                loop: true,
                keyframes: [
                    { percent: 0, rotation: 0 },
                    { percent: 1, rotation: Math.PI * 2 }
                ]
            }
        }];
    }
    return [];
};

export const buildWaterBallOption = (chartInfo = {}) => {
    const width = getPositiveNumber(chartInfo.width, 200);
    const height = getPositiveNumber(chartInfo.height, 160);
    const ratio = getWaterBallRatio(chartInfo);
    const cx = Math.round(width / 2);
    const cy = Math.round(height / 2);
    const radius = Math.round(Math.min(width, height) * 0.42);
    const shapeKey = chartInfo.waterBallShape || 'circle';
    const tokens = getWaterBallStyleTokens(chartInfo);
    if (chartInfo.depthStyle === '3d') {
        const text = chartInfo.valueUnit ? `${getFirstWaterBallValue(chartInfo)}${chartInfo.valueUnit}` : `${Math.round(ratio * 100)}%`;
        return buildGlassWaterBall(chartInfo, tokens, ratio, text, getAnimationMode(chartInfo), buildWaterBallClipShape);
    }
    const clipShape = buildWaterBallClipShape(shapeKey, cx, cy, radius);
    const backgroundShape = {
        ...buildWaterBallClipShape(shapeKey, cx, cy, radius, 'water-ball-background'),
        style: {
            fill: tokens.backgroundFill,
            shadowBlur: 18,
            shadowColor: tokens.shadowColor,
            opacity: 0.95
        },
        z: 1
    };
    const waveClip = buildWaterBallClipShape(shapeKey, cx, cy, radius, 'water-ball-clip');
    const wavePadding = radius * 0.35;
    const waveShift = radius * 0.16;
    const labelText = `${Math.round(ratio * 100)}%`;
    const motionGraphics = getWaterBallMotionGraphicLayer(getAnimationMode(chartInfo), tokens, cx, cy, radius);

    return {
        animation: true,
        backgroundColor: 'transparent',
        series: [{
            name: 'water-ball-value',
            type: 'custom',
            coordinateSystem: 'none',
            silent: true,
            data: [ratio],
            // An empty group would keep the previous glass layers on a style switch.
            renderItem: () => null
        }],
        graphic: [
            {
                ...backgroundShape
            },
            {
                ...clipShape,
                style: {
                    fill: 'transparent',
                    stroke: tokens.borderColor,
                    lineWidth: 1.5,
                    shadowBlur: 8,
                    shadowColor: tokens.shadowColor
                },
                z: 4
            },
            {
                name: 'water-ball-wave-group',
                type: 'group',
                silent: true,
                clipPath: waveClip,
                z: 2,
                children: [
                    {
                        name: 'water-ball-wave',
                        type: 'polygon',
                        z: 2,
                        shape: {
                            points: buildWaterBallWavePoints(cx, cy, radius, ratio, 0, wavePadding)
                        },
                        style: {
                            fill: tokens.waveColor,
                            opacity: tokens.preset ? 0.94 : 0.92,
                            shadowBlur: 12,
                            shadowColor: tokens.shadowColor
                        },
                        keyframeAnimation: {
                            duration: 1800,
                            loop: true,
                            keyframes: [
                                { percent: 0, x: -waveShift },
                                { percent: 0.5, x: waveShift },
                                { percent: 1, x: -waveShift }
                            ]
                        }
                    },
                    {
                        name: 'water-ball-wave-highlight',
                        type: 'polygon',
                        z: 3,
                        shape: {
                            points: buildWaterBallWavePoints(cx, cy, radius, ratio, Math.PI * 0.7, wavePadding)
                        },
                        style: {
                            fill: tokens.highlightColor,
                            opacity: 0.48
                        },
                        keyframeAnimation: {
                            duration: 2300,
                            loop: true,
                            keyframes: [
                                { percent: 0, x: waveShift },
                                { percent: 0.5, x: -waveShift },
                                { percent: 1, x: waveShift }
                            ]
                        }
                    }
                ]
            },
            ...(chartInfo.subtitleText ? [{
                name: 'water-ball-subtitle',
                type: 'text',
                z: 5,
                style: {
                    text: String(chartInfo.subtitleText),
                    x: cx,
                    y: cy + Math.max(16, getPositiveNumber(chartInfo.dataFontSize, 24) * 0.9),
                    fill: tokens.labelColor,
                    opacity: 0.78,
                    fontSize: Math.max(11, Math.round(getPositiveNumber(chartInfo.dataFontSize, 24) * 0.48)),
                    fontFamily: chartInfo.dataFontFamily || chartInfo.fontFamily || 'Arial',
                    textAlign: 'center',
                    textVerticalAlign: 'middle'
                }
            }] : []),
            {
                name: 'water-ball-label',
                type: 'text',
                z: 5,
                style: {
                    text: chartInfo.valueUnit ? `${getFirstWaterBallValue(chartInfo)}${chartInfo.valueUnit}` : labelText,
                    x: cx,
                    y: chartInfo.subtitleText ? cy - 6 : cy,
                    fill: tokens.labelColor,
                    fontSize: getPositiveNumber(chartInfo.dataFontSize, 24),
                    fontFamily: chartInfo.dataFontFamily || chartInfo.fontFamily || 'Arial',
                    fontWeight: chartInfo.fontStyle ? (/bold/i.test(chartInfo.fontStyle) ? 700 : 400) : 600,
                    fontStyle: /italic/i.test(chartInfo.fontStyle) ? 'italic' : 'normal',
                    textAlign: 'center',
                    textVerticalAlign: 'middle',
                    textShadowBlur: 10,
                    textShadowColor: chartInfo.waterBallTextShadowColor || tokens.shadowColor
                }
            },
            ...motionGraphics
        ]
    };
};
