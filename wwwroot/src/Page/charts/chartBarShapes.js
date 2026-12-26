import * as echarts from 'echarts';
import { getSingleAxisOption } from './chartStylePresets';

const getBarDataValue = (dataItem) => {
    const rawValue = dataItem && typeof dataItem === 'object' && !Array.isArray(dataItem)
        ? dataItem.value
        : dataItem;
    if (Array.isArray(rawValue)) {
        const numericValue = rawValue.find(value => value !== null && value !== undefined && value !== '' && !Number.isNaN(Number(value)));
        const n = Number(numericValue);
        return Number.isFinite(n) ? n : 0;
    }
    const num = Number(rawValue);
    return Number.isFinite(num) ? num : 0;
};

const getBarShapeContext = (series, option, index, preset) => {
    const data = Array.isArray(series.data) ? series.data : [];
    const xAxis = getSingleAxisOption(option.xAxis);
    const yAxis = getSingleAxisOption(option.yAxis);
    const isHorizontal = yAxis.type === 'category';
    const categoryData = isHorizontal
        ? (Array.isArray(yAxis.data) ? yAxis.data : [])
        : (Array.isArray(xAxis.data) ? xAxis.data : []);
    const barWidth = Number.parseFloat(series.barWidth || series.barMaxWidth || 26);
    return {
        data,
        isHorizontal,
        categoryData,
        maxBarWidth: Number.isFinite(barWidth) ? barWidth : 26,
        glowColor: preset.colors[index % preset.colors.length],
        tailColor: preset.colors[(index + 1) % preset.colors.length] || preset.colors[index % preset.colors.length]
    };
};

const getBarSeriesData = (data, categoryData, isHorizontal) => data.map((item, dataIndex) => {
    const category = categoryData[dataIndex] === undefined ? dataIndex : categoryData[dataIndex];
    if (item === null) return null;
    const value = getBarDataValue(item);
    return isHorizontal ? [value, category, dataIndex] : [category, value, dataIndex];
}).filter(item => item !== null);

const getBarShapeFromApi = (api, params, isHorizontal, maxBarWidth) => {
    if (!api || !params || !params.coordSys) return null;
    const rawVal = Number(api.value(isHorizontal ? 0 : 1));
    const value = Number.isFinite(rawVal) ? rawVal : 0;
    const categoryValue = api.value(isHorizontal ? 1 : 0);
    if (categoryValue === undefined || categoryValue === null) return null;
    const startPoint = isHorizontal ? api.coord([0, categoryValue]) : api.coord([categoryValue, 0]);
    const endPoint = isHorizontal ? api.coord([value, categoryValue]) : api.coord([categoryValue, value]);
    const sizeVec = isHorizontal ? api.size([0, 1]) : api.size([1, 0]);
    if (
        !Array.isArray(startPoint) || !Array.isArray(endPoint) || !Array.isArray(sizeVec)
        || !Number.isFinite(startPoint[0]) || !Number.isFinite(startPoint[1])
        || !Number.isFinite(endPoint[0]) || !Number.isFinite(endPoint[1])
    ) {
        return null;
    }
    const bandSize = Number(isHorizontal ? sizeVec[1] : sizeVec[0]);
    if (!Number.isFinite(bandSize) || bandSize === 0) return null;
    const bodySize = Math.max(4, Math.min(Math.abs(bandSize) * 0.58, maxBarWidth));
    const shape = isHorizontal ? {
        x: Math.min(startPoint[0], endPoint[0]),
        y: endPoint[1] - bodySize / 2,
        width: Math.abs(endPoint[0] - startPoint[0]),
        height: bodySize
    } : {
        x: endPoint[0] - bodySize / 2,
        y: Math.min(startPoint[1], endPoint[1]),
        width: bodySize,
        height: Math.abs(startPoint[1] - endPoint[1])
    };
    return echarts.graphic.clipRectByRect(shape, {
        x: params.coordSys.x,
        y: params.coordSys.y,
        width: params.coordSys.width,
        height: params.coordSys.height
    });
};

const buildBarMotionKeyframes = (mode, dataIndex) => {
    const delay = (dataIndex % 6) * 120;
    if (mode === 'entrance') {
        return {
            duration: 1200,
            delay,
            loop: false,
            keyframes: [
                { percent: 0, scaleX: 0.72, scaleY: 0.04, style: { opacity: 0.08, shadowBlur: 4 } },
                { percent: 0.55, scaleX: 1.03, scaleY: 1.03, style: { opacity: 0.82, shadowBlur: 28 } },
                { percent: 1, scaleX: 1, scaleY: 1, style: { opacity: 0.42, shadowBlur: 14 } }
            ]
        };
    }
    if (mode === 'flow') {
        return {
            duration: 1700,
            delay,
            loop: true,
            keyframes: [
                { percent: 0, style: { opacity: 0.16, shadowBlur: 6 } },
                { percent: 0.44, style: { opacity: 0.72, shadowBlur: 24 } },
                { percent: 1, style: { opacity: 0.16, shadowBlur: 6 } }
            ]
        };
    }
    return {
        duration: 1450,
        delay,
        loop: true,
        keyframes: [
            { percent: 0, style: { opacity: 0.18, shadowBlur: 8 } },
            { percent: 0.5, style: { opacity: 0.78, shadowBlur: 30 } },
            { percent: 1, style: { opacity: 0.18, shadowBlur: 8 } }
        ]
    };
};

const buildBarFlowHighlight = (shape, isHorizontal, glowColor, dataIndex) => {
    const highlightSize = Math.max(12, (isHorizontal ? shape.width : shape.height) * 0.28);
    const startOffset = 0;
    const endOffset = isHorizontal ? shape.width + highlightSize : -(shape.height + highlightSize);
    const sweepShape = isHorizontal ? {
        x: shape.x - highlightSize,
        y: shape.y,
        width: highlightSize,
        height: shape.height
    } : {
        x: shape.x,
        y: shape.y + shape.height,
        width: shape.width,
        height: highlightSize
    };

    return {
        name: 'bar-flow-highlight',
        type: 'rect',
        shape: sweepShape,
        clipPath: { type: 'rect', shape },
        style: {
            fill: new echarts.graphic.LinearGradient(
                isHorizontal ? 0 : 0,
                isHorizontal ? 0 : 1,
                isHorizontal ? 1 : 0,
                isHorizontal ? 0 : 0,
                [
                    { offset: 0, color: 'rgba(255, 255, 255, 0)' },
                    { offset: 0.5, color: 'rgba(255, 255, 255, 0.72)' },
                    { offset: 1, color: 'rgba(255, 255, 255, 0)' }
                ]
            ),
            opacity: 0.78,
            shadowBlur: 18,
            shadowColor: glowColor
        },
        keyframeAnimation: {
            duration: 1500,
            delay: (dataIndex % 6) * 110,
            loop: true,
            keyframes: isHorizontal ? [
                { percent: 0, x: startOffset, style: { opacity: 0 } },
                { percent: 0.18, x: shape.width * 0.15, style: { opacity: 0.76 } },
                { percent: 0.82, x: shape.width * 0.72, style: { opacity: 0.76 } },
                { percent: 1, x: endOffset, style: { opacity: 0 } }
            ] : [
                { percent: 0, y: startOffset, style: { opacity: 0 } },
                { percent: 0.18, y: -(shape.height * 0.15), style: { opacity: 0.76 } },
                { percent: 0.82, y: -(shape.height * 0.72), style: { opacity: 0.76 } },
                { percent: 1, y: endOffset, style: { opacity: 0 } }
            ]
        }
    };
};

const polygonShape = (points) => ({ points });

export const transparentBarStyle = {
    color: 'rgba(0, 0, 0, 0)',
    borderColor: 'rgba(0, 0, 0, 0)',
    shadowBlur: 0,
    shadowColor: 'rgba(0, 0, 0, 0)'
};

export const getHiddenBarBackgroundStyle = (style = {}) => ({
    ...style,
    ...transparentBarStyle,
    opacity: 0
});

export const hideBarDataBackground = (data = []) => data.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return {
        ...item,
        showBackground: false,
        backgroundStyle: getHiddenBarBackgroundStyle(item.backgroundStyle || {})
    };
});

export const hasVisibleBarLabel = (series = {}) => !!(series.label && series.label.show);

const getTransparentLabelBarItemStyle = (style = {}) => {
    const nextStyle = {
        ...style,
        ...transparentBarStyle
    };
    delete nextStyle.opacity;
    return nextStyle;
};

export const buildBarLabelCarrierSeries = (series, index, z) => ({
    ...series,
    name: index === 0 ? 'bar-data-labels' : `bar-data-labels-${index + 1}`,
    type: 'bar',
    silent: true,
    tooltip: { show: false },
    legendHoverLink: false,
    barGap: '-100%',
    z,
    showBackground: false,
    backgroundStyle: getHiddenBarBackgroundStyle(series.backgroundStyle || {}),
    itemStyle: getTransparentLabelBarItemStyle(series.itemStyle || {}),
    emphasis: {
        ...(series.emphasis || {}),
        disabled: true,
        itemStyle: getTransparentLabelBarItemStyle(((series.emphasis || {}).itemStyle || {}))
    },
    label: {
        ...(series.label || {}),
        show: true
    }
});

const buildBarShapeChildren = (shape, isHorizontal, styleKey, glowColor, tailColor) => {
    const fill = new echarts.graphic.LinearGradient(
        0,
        isHorizontal ? 0 : 1,
        isHorizontal ? 1 : 0,
        0,
        [
            { offset: 0, color: 'rgba(255, 255, 255, 0.22)' },
            { offset: 0.32, color: glowColor },
            { offset: 1, color: tailColor }
        ]
    );
    const tightPolygonShadow = ['diamond', 'hexagon', 'prism', 'trapezoid', 'pyramid', 'stereoGroup'].includes(styleKey);
    const baseStyle = {
        fill,
        opacity: 0.9,
        shadowBlur: tightPolygonShadow ? 0 : 18,
        shadowColor: glowColor
    };
    const edgeStyle = {
        fill: 'rgba(255, 255, 255, 0.22)',
        opacity: 0.75
    };
    const capSize = Math.max(4, Math.min(isHorizontal ? shape.height * 0.5 : shape.width * 0.5, 10));
    const x1 = shape.x;
    const y1 = shape.y;
    const x2 = shape.x + shape.width;
    const y2 = shape.y + shape.height;
    const mx = shape.x + shape.width / 2;
    const my = shape.y + shape.height / 2;

    if (styleKey === 'rounded') {
        return [{
            type: 'rect',
            shape: { ...shape, r: Math.min(shape.width, shape.height) * 0.42 },
            style: baseStyle
        }];
    }
    if (styleKey === 'cylinder') {
        return [
            { type: 'rect', shape, style: baseStyle },
            {
                type: 'ellipse',
                shape: isHorizontal
                    ? { cx: x1, cy: my, rx: capSize * 0.48, ry: shape.height / 2 }
                    : { cx: mx, cy: y1, rx: shape.width / 2, ry: capSize * 0.48 },
                style: { ...edgeStyle, fill: 'rgba(148, 238, 255, 0.55)' }
            },
            {
                type: 'ellipse',
                shape: isHorizontal
                    ? { cx: x2, cy: my, rx: capSize * 0.62, ry: shape.height / 2 }
                    : { cx: mx, cy: y2, rx: shape.width / 2, ry: capSize * 0.62 },
                style: { ...edgeStyle, opacity: 0.32 }
            }
        ];
    }
    if (styleKey === 'diamond') {
        const h = Math.min(isHorizontal ? shape.width * 0.22 : shape.height * 0.22, isHorizontal ? shape.height : shape.width);
        const main = isHorizontal
            ? [[x1 + h, y1], [x2, y1], [x2 - h, y2], [x1, y2]]
            : [[x1, y1 + h], [mx, y1], [x2, y1 + h], [x2, y2], [x1, y2]];
        const cap = isHorizontal
            ? [[x1, my], [x1 + h, y1], [x1 + h, y2]]
            : [[mx, y1], [x2, y1 + h], [x1, y1 + h]];
        return [
            { type: 'polygon', shape: polygonShape(main), style: baseStyle },
            { type: 'polygon', shape: polygonShape(cap), style: edgeStyle }
        ];
    }
    if (styleKey === 'hexagon' || styleKey === 'prism') {
        const d = Math.min(isHorizontal ? shape.height * 0.42 : shape.width * 0.42, 14);
        const points = isHorizontal
            ? [[x1 + d, y1], [x2 - d, y1], [x2, my], [x2 - d, y2], [x1 + d, y2], [x1, my]]
            : [[mx, y1], [x2, y1 + d], [x2, y2 - d], [mx, y2], [x1, y2 - d], [x1, y1 + d]];
        const side = styleKey === 'prism'
            ? (isHorizontal ? [[x2 - d, y1], [x2, my], [x2 - d, y2], [mx, y2], [mx, y1]] : [[mx, y1], [x2, y1 + d], [x2, y2 - d], [mx, y2], [mx, my]])
            : null;
        return [
            { type: 'polygon', shape: polygonShape(points), style: baseStyle },
            ...(side ? [{ type: 'polygon', shape: polygonShape(side), style: edgeStyle }] : [])
        ];
    }
    if (styleKey === 'trapezoid' || styleKey === 'pyramid') {
        const narrow = styleKey === 'pyramid' ? 0.34 : 0.68;
        const offset = isHorizontal ? shape.height * (1 - narrow) / 2 : shape.width * (1 - narrow) / 2;
        const points = isHorizontal
            ? [[x1, y1 + offset], [x2, y1], [x2, y2], [x1, y2 - offset]]
            : [[x1 + offset, y1], [x2 - offset, y1], [x2, y2], [x1, y2]];
        return [{ type: 'polygon', shape: polygonShape(points), style: baseStyle }];
    }
    if (styleKey === 'stereoGroup') {
        const depthX = Math.max(5, Math.min(shape.width * 0.34, 14));
        const depthY = Math.max(5, Math.min(shape.height * 0.12, 14));
        const front = [[x1, y1 + depthY], [x2 - depthX, y1 + depthY], [x2 - depthX, y2], [x1, y2]];
        const side = [[x2 - depthX, y1 + depthY], [x2, y1], [x2, y2 - depthY], [x2 - depthX, y2]];
        const top = [[x1, y1 + depthY], [x1 + depthX, y1], [x2, y1], [x2 - depthX, y1 + depthY]];
        return [
            {
                name: 'stereo-front',
                type: 'polygon',
                shape: polygonShape(front),
                style: {
                    ...baseStyle,
                    shadowBlur: 10,
                    shadowColor: glowColor
                }
            },
            {
                name: 'stereo-side',
                type: 'polygon',
                shape: polygonShape(side),
                style: {
                    fill: tailColor,
                    opacity: 0.72
                }
            },
            {
                name: 'stereo-top',
                type: 'polygon',
                shape: polygonShape(top),
                style: {
                    fill: glowColor,
                    opacity: 0.56
                }
            }
        ];
    }
    if (styleKey === 'battery') {
        const wallX = Math.max(2, shape.width * 0.14);
        const wallY = Math.max(3, shape.height * 0.08);
        const inner = {
            x: shape.x + wallX,
            y: shape.y + wallY,
            width: Math.max(2, shape.width - wallX * 2),
            height: Math.max(2, shape.height - wallY * 2)
        };
        const segmentCount = 4;
        const shellRadius = Math.max(3, Math.min(shape.width, shape.height) * 0.16);
        const shellStroke = 'rgba(214, 247, 255, 0.92)';
        const shellFill = new echarts.graphic.LinearGradient(
            0, 0, isHorizontal ? 1 : 0, isHorizontal ? 0 : 1,
            [
                { offset: 0, color: 'rgba(7, 23, 54, 0.88)' },
                { offset: 0.55, color: 'rgba(5, 18, 45, 0.68)' },
                { offset: 1, color: 'rgba(7, 25, 56, 0.92)' }
            ]
        );
        const segmentFill = new echarts.graphic.LinearGradient(
            0, isHorizontal ? 0 : 1, isHorizontal ? 1 : 0, isHorizontal ? 0 : 0,
            [
                { offset: 0, color: 'rgba(210, 255, 185, 0.95)' },
                { offset: 0.42, color: glowColor },
                { offset: 1, color: tailColor }
            ]
        );
        const segments = Array.from({ length: segmentCount }).map((_, segmentIndex) => {
            if (isHorizontal) {
                const gap = Math.max(2, Math.min(inner.width * 0.045, 6));
                const width = Math.max(1, (inner.width - gap * (segmentCount - 1)) / segmentCount);
                return {
                    name: 'battery-segment',
                    type: 'rect',
                    shape: {
                        x: inner.x + segmentIndex * (width + gap),
                        y: inner.y,
                        width,
                        height: inner.height,
                        r: Math.min(5, inner.height * 0.22)
                    },
                    style: {
                        fill: segmentFill,
                        opacity: 0.86,
                        shadowBlur: 10,
                        shadowColor: glowColor
                    }
                };
            }
            const gap = Math.max(2, Math.min(inner.height * 0.055, 6));
            const height = Math.max(1, (inner.height - gap * (segmentCount - 1)) / segmentCount);
            return {
                name: 'battery-segment',
                type: 'rect',
                shape: {
                    x: inner.x,
                    y: inner.y + (segmentCount - 1 - segmentIndex) * (height + gap),
                    width: inner.width,
                    height,
                    r: Math.min(5, inner.width * 0.22)
                },
                style: {
                    fill: segmentFill,
                    opacity: 0.86,
                    shadowBlur: 10,
                    shadowColor: glowColor
                }
            };
        });
        const head = isHorizontal
            ? {
                x: x2 - 1,
                y: y1 + shape.height * 0.32,
                width: Math.max(4, Math.min(shape.height * 0.24, 10)),
                height: shape.height * 0.36,
                r: 2
            }
            : {
                x: x1 + shape.width * 0.3,
                y: y1 - Math.max(4, Math.min(shape.width * 0.24, 10)) + 1,
                width: shape.width * 0.4,
                height: Math.max(4, Math.min(shape.width * 0.24, 10)),
                r: 2
            };
        const gloss = isHorizontal
            ? { x: shape.x + shape.width * 0.08, y: shape.y + shape.height * 0.16, width: Math.max(2, shape.width * 0.18), height: Math.max(1, shape.height * 0.06), r: 2 }
            : { x: shape.x + shape.width * 0.16, y: shape.y + shape.height * 0.08, width: Math.max(1, shape.width * 0.08), height: Math.max(2, shape.height * 0.18), r: 2 };
        return [
            {
                name: 'battery-terminal',
                type: 'rect',
                shape: head,
                style: {
                    fill: 'rgba(186, 238, 255, 0.36)',
                    stroke: shellStroke,
                    lineWidth: 1.4,
                    shadowBlur: 10,
                    shadowColor: glowColor
                }
            },
            {
                name: 'battery-shell',
                type: 'rect',
                shape: { ...shape, r: shellRadius },
                style: {
                    fill: shellFill,
                    stroke: shellStroke,
                    lineWidth: 1.8,
                    shadowBlur: 18,
                    shadowColor: glowColor
                }
            },
            {
                name: 'battery-chamber',
                type: 'rect',
                shape: { ...inner, r: Math.max(3, Math.min(inner.width, inner.height) * 0.12) },
                style: {
                    fill: 'rgba(2, 12, 34, 0.62)',
                    stroke: 'rgba(88, 210, 255, 0.22)',
                    lineWidth: 1
                }
            },
            ...segments,
            {
                name: 'battery-gloss',
                type: 'rect',
                shape: gloss,
                style: {
                    fill: 'rgba(255, 255, 255, 0.42)',
                    opacity: 0.5,
                    shadowBlur: 8,
                    shadowColor: '#ffffff'
                }
            }
        ];
    }
    return [{ type: 'rect', shape, style: baseStyle }];
};

export const buildBarMotionSeries = (series, option, preset, index, mode, styleKey = 'original') => {
    const data = Array.isArray(series.data) ? series.data : [];
    if (data.length === 0) return null;

    const { isHorizontal, categoryData, maxBarWidth, glowColor, tailColor } = getBarShapeContext(series, option, index, preset);

    return {
        name: `${series.name || 'bar'}-${mode}-body`,
        type: 'custom',
        coordinateSystem: 'cartesian2d',
        data: getBarSeriesData(data, categoryData, isHorizontal),
        silent: true,
        z: 90,
        tooltip: { show: false },
        renderItem: (params, api) => {
            const clippedShape = getBarShapeFromApi(api, params, isHorizontal, maxBarWidth);
            if (!clippedShape || clippedShape.width <= 0 || clippedShape.height <= 0) return null;

            const dataIndex = Number(api.value(2) || 0);
            const barMotionKeyframes = buildBarMotionKeyframes(mode, dataIndex);
            if (styleKey && styleKey !== 'original') {
                const shapeChildren = buildBarShapeChildren(clippedShape, isHorizontal, styleKey, glowColor, tailColor).map(child => ({
                    ...child,
                    keyframeAnimation: barMotionKeyframes
                }));
                const children = mode === 'flow'
                    ? [...shapeChildren, buildBarFlowHighlight(clippedShape, isHorizontal, glowColor, dataIndex)]
                    : shapeChildren;
                const shapeGroup = {
                    type: 'group',
                    children
                };
                if (['rounded', 'cylinder'].includes(styleKey)) {
                    shapeGroup.clipPath = { type: 'rect', shape: clippedShape };
                }
                return shapeGroup;
            }
            const fill = new echarts.graphic.LinearGradient(
                0,
                isHorizontal ? 0 : 1,
                isHorizontal ? 1 : 0,
                0,
                [
                    { offset: 0, color: 'rgba(255, 255, 255, 0.12)' },
                    { offset: 0.48, color: glowColor },
                    { offset: 1, color: tailColor }
                ]
            );
            const baseRect = {
                type: 'rect',
                shape: clippedShape,
                style: {
                    fill,
                    opacity: mode === 'entrance' ? 0.22 : 0.32,
                    shadowBlur: mode === 'flow' ? 8 : 12,
                    shadowColor: glowColor
                },
                keyframeAnimation: barMotionKeyframes
            };
            const innerGlow = {
                type: 'rect',
                shape: {
                    ...clippedShape,
                    x: clippedShape.x + (isHorizontal ? 0 : clippedShape.width * 0.18),
                    y: clippedShape.y + (isHorizontal ? clippedShape.height * 0.18 : 0),
                    width: isHorizontal ? clippedShape.width : clippedShape.width * 0.64,
                    height: isHorizontal ? clippedShape.height * 0.64 : clippedShape.height
                },
                style: {
                    fill: 'rgba(255, 255, 255, 0.34)',
                    opacity: 0.14,
                    shadowBlur: 10,
                    shadowColor: '#ffffff'
                },
                keyframeAnimation: mode === 'entrance' ? {
                    duration: 1000,
                    delay: (dataIndex % 6) * 120,
                    loop: false,
                    keyframes: [
                        { percent: 0, style: { opacity: 0 } },
                        { percent: 0.66, style: { opacity: 0.38 } },
                        { percent: 1, style: { opacity: 0.14 } }
                    ]
                } : {
                    duration: mode === 'flow' ? 1700 : 1450,
                    delay: (dataIndex % 6) * 120,
                    loop: true,
                    keyframes: [
                        { percent: 0, style: { opacity: 0.06 } },
                        { percent: 0.5, style: { opacity: mode === 'flow' ? 0.26 : 0.34 } },
                        { percent: 1, style: { opacity: 0.06 } }
                    ]
                }
            };
            const children = mode === 'flow'
                ? [baseRect, innerGlow, buildBarFlowHighlight(clippedShape, isHorizontal, glowColor, dataIndex)]
                : [baseRect, innerGlow];

            return {
                type: 'group',
                clipPath: { type: 'rect', shape: clippedShape },
                children
            };
        }
    };
};

export const buildBarShapeSeries = (series, option, preset, index, styleKey) => {
    const { data, isHorizontal, categoryData, maxBarWidth, glowColor, tailColor } = getBarShapeContext(series, option, index, preset);
    if (data.length === 0 || !styleKey || styleKey === 'original') return null;
    return {
        name: `${series.name || 'bar'}-${styleKey}-shape`,
        type: 'custom',
        coordinateSystem: 'cartesian2d',
        data: getBarSeriesData(data, categoryData, isHorizontal),
        silent: true,
        z: 70,
        tooltip: { show: false },
        renderItem: (params, api) => {
            const clippedShape = getBarShapeFromApi(api, params, isHorizontal, maxBarWidth);
            if (!clippedShape || clippedShape.width <= 0 || clippedShape.height <= 0) return null;
            const group = {
                type: 'group',
                children: buildBarShapeChildren(clippedShape, isHorizontal, styleKey, glowColor, tailColor)
            };
            if (['rounded', 'cylinder'].includes(styleKey)) {
                group.clipPath = { type: 'rect', shape: clippedShape };
            }
            return group;
        }
    };
};
