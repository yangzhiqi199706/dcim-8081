import { buildCylinderSeries } from '../cylinderBar';
import { buildDepthPie } from '../depthPie';
import { buildDepthGauge } from '../depthGauge';
import {
    chartStylePresets,
    cloneOption,
    defaultMotionPreset,
    getAnimationMode,
    getGaugeGraphicLayer,
    getPositiveNumber,
    getSingleAxisOption,
    pieBottomLegendCenter,
    styleBarSeries,
    styleDataLabel,
    styleGaugeSeries,
    styleLineSeries,
    stylePieSeries,
    styleSortedBarSeries,
    withCommonStyle
} from './chartStylePresets';
import {
    buildBarLabelCarrierSeries,
    buildBarMotionSeries,
    buildBarShapeSeries,
    getHiddenBarBackgroundStyle,
    hasVisibleBarLabel,
    hideBarDataBackground,
    transparentBarStyle
} from './chartBarShapes';

const getLineDataValue = (dataItem) => {
    const rawValue = dataItem && typeof dataItem === 'object' && !Array.isArray(dataItem)
        ? dataItem.value
        : dataItem;
    if (Array.isArray(rawValue)) {
        return rawValue.length > 1 ? rawValue[1] : rawValue[0];
    }
    return rawValue;
};

const getLineMotionPoints = (series, option) => {
    const xAxis = getSingleAxisOption(option.xAxis);
    const xdata = Array.isArray(xAxis.data) ? xAxis.data : [];
    const data = Array.isArray(series.data) ? series.data : [];
    return data
        .map((item, pointIndex) => {
            const yValue = getLineDataValue(item);
            if (yValue === null || yValue === undefined || yValue === '' || Number.isNaN(Number(yValue))) return null;
            return [xdata[pointIndex] === undefined ? pointIndex : xdata[pointIndex], Number(yValue)];
        })
        .filter(Boolean);
};

const buildLineFlowSeries = (series, option, preset, index) => {
    const points = getLineMotionPoints(series, option);
    if (points.length < 2) return null;
    return {
        name: `${series.name || 'line'}-flow`,
        type: 'lines',
        coordinateSystem: 'cartesian2d',
        polyline: true,
        z: 10,
        data: [{ coords: points }],
        lineStyle: {
            color: 'transparent',
            width: 0,
            opacity: 0
        },
        effect: {
            show: true,
            period: 3,
            trailLength: 0.45,
            symbol: 'circle',
            symbolSize: 6,
            color: preset.colors[index % preset.colors.length]
        },
        tooltip: { show: false }
    };
};

const buildLineMotionSeries = (series, option, preset, index, mode) => {
    if (mode !== 'entrance' && mode !== 'pulse') return null;
    const points = getLineMotionPoints(series, option);
    if (points.length < 2) return null;
    const glowColor = preset.colors[index % preset.colors.length];
    const tailColor = preset.colors[(index + 1) % preset.colors.length] || glowColor;
    return {
        name: mode === 'entrance' ? 'line-entrance-motion' : 'line-pulse-motion',
        type: 'custom',
        coordinateSystem: 'cartesian2d',
        data: [0],
        silent: true,
        z: 92,
        tooltip: { show: false },
        renderItem: (params, api) => {
            const screenPoints = points.map(point => api.coord(point));
            if (screenPoints.length < 2) return null;
            const coordSys = params.coordSys || {};
            const pathStyle = {
                stroke: glowColor,
                lineWidth: mode === 'entrance' ? 4 : 5,
                fill: null,
                opacity: mode === 'entrance' ? 0.86 : 0.54,
                shadowBlur: mode === 'entrance' ? 22 : 28,
                shadowColor: glowColor,
                lineJoin: 'round',
                lineCap: 'round'
            };
            const children = [
                {
                    name: mode === 'entrance' ? 'line-entrance-stroke' : 'line-pulse-glow',
                    type: 'polyline',
                    shape: {
                        points: screenPoints,
                        smooth: 0.25
                    },
                    style: pathStyle,
                    keyframeAnimation: mode === 'pulse' ? {
                        duration: 1500,
                        delay: (index % 5) * 120,
                        loop: true,
                        keyframes: [
                            { percent: 0, style: { opacity: 0.28, lineWidth: 3, shadowBlur: 10 } },
                            { percent: 0.5, style: { opacity: 0.92, lineWidth: 6, shadowBlur: 34 } },
                            { percent: 1, style: { opacity: 0.28, lineWidth: 3, shadowBlur: 10 } }
                        ]
                    } : undefined
                }
            ];

            if (mode === 'entrance') {
                const lastPoint = screenPoints[screenPoints.length - 1];
                children.push({
                    name: 'line-entrance-head',
                    type: 'circle',
                    shape: { cx: lastPoint[0], cy: lastPoint[1], r: 5 },
                    style: {
                        fill: '#ffffff',
                        opacity: 0.82,
                        shadowBlur: 18,
                        shadowColor: glowColor
                    },
                    keyframeAnimation: {
                        duration: 1200,
                        loop: false,
                        keyframes: [
                            { percent: 0, style: { opacity: 0, shadowBlur: 0 } },
                            { percent: 0.72, style: { opacity: 0.92, shadowBlur: 22 } },
                            { percent: 1, style: { opacity: 0.54, shadowBlur: 12 } }
                        ]
                    }
                });
            } else {
                children.push({
                    name: 'line-pulse-core',
                    type: 'polyline',
                    shape: {
                        points: screenPoints,
                        smooth: 0.25
                    },
                    style: {
                        stroke: tailColor,
                        lineWidth: 2,
                        fill: null,
                        opacity: 0.46,
                        lineJoin: 'round',
                        lineCap: 'round'
                    }
                });
            }

            const group = {
                type: 'group',
                children
            };
            if (mode === 'entrance') {
                group.clipPath = {
                    type: 'rect',
                    shape: {
                        x: coordSys.x || 0,
                        y: coordSys.y || 0,
                        width: coordSys.width || 0,
                        height: coordSys.height || 0
                    },
                    origin: [coordSys.x || 0, coordSys.y || 0],
                    scaleX: 0,
                    keyframeAnimation: {
                        duration: 1200,
                        loop: false,
                        keyframes: [
                            { percent: 0, scaleX: 0 },
                            { percent: 0.2, scaleX: 0.08 },
                            { percent: 1, scaleX: 1 }
                        ]
                    }
                };
            }
            return group;
        }
    };
};

const getMotionGraphicLayer = (mode, preset, cat) => {
    if (mode === 'pulse') {
        const isRoundChart = cat === 'gauge' || cat === 'pie' || cat === 'huan' || cat === 'alarmpie';
        if (isRoundChart) {
            return [{
                name: 'chart-motion-pulse',
                type: 'ring',
                left: 'center',
                top: 'middle',
                silent: true,
                z: -3,
                shape: { r: 104, r0: 99 },
                style: {
                    stroke: preset.axis,
                    fill: 'transparent',
                    opacity: 0.12,
                    lineWidth: 2,
                    shadowBlur: 18,
                    shadowColor: preset.shadow
                },
                keyframeAnimation: {
                    duration: 1800,
                    loop: true,
                    keyframes: [
                        { percent: 0, scaleX: 0.92, scaleY: 0.92, style: { opacity: 0.08 } },
                        { percent: 0.5, scaleX: 1.08, scaleY: 1.08, style: { opacity: 0.34 } },
                        { percent: 1, scaleX: 0.92, scaleY: 0.92, style: { opacity: 0.08 } }
                    ]
                }
            }];
        }
        return [{
            name: 'chart-motion-pulse',
            type: 'rect',
            left: 6,
            top: 6,
            right: 6,
            bottom: 6,
            silent: true,
            z: 80,
            style: {
                fill: 'rgba(120, 230, 255, 0.035)',
                stroke: preset.axis,
                lineWidth: 2,
                opacity: 0.26,
                shadowBlur: 18,
                shadowColor: preset.shadow
            },
            keyframeAnimation: {
                duration: 1800,
                loop: true,
                keyframes: [
                    { percent: 0, scaleX: 0.985, scaleY: 0.985, style: { opacity: 0.10, shadowBlur: 8 } },
                    { percent: 0.5, scaleX: 1.015, scaleY: 1.015, style: { opacity: 0.42, shadowBlur: 34 } },
                    { percent: 1, scaleX: 0.985, scaleY: 0.985, style: { opacity: 0.10, shadowBlur: 8 } }
                ]
            }
        }];
    }
    if (mode === 'flow') {
        return [{
            name: 'chart-motion-flow',
            type: 'rect',
            left: -140,
            top: 0,
            width: 90,
            bottom: 0,
            silent: true,
            z: 30,
            style: {
                fill: {
                    type: 'linear',
                    x: 0,
                    y: 0,
                    x2: 1,
                    y2: 0,
                    colorStops: [
                        { offset: 0, color: 'rgba(255, 255, 255, 0)' },
                        { offset: 0.5, color: 'rgba(120, 230, 255, 0.18)' },
                        { offset: 1, color: 'rgba(255, 255, 255, 0)' }
                    ]
                },
                opacity: 0.7
            },
            keyframeAnimation: {
                duration: 2600,
                loop: true,
                keyframes: [
                    { percent: 0, x: -140, style: { opacity: 0 } },
                    { percent: 0.12, x: -60, style: { opacity: 0.7 } },
                    { percent: 0.86, x: 520, style: { opacity: 0.7 } },
                    { percent: 1, x: 620, style: { opacity: 0 } }
                ]
            }
        }];
    }
    return [];
};

const isPieLikeChart = (cat) => cat === 'pie' || cat === 'huan' || cat === 'alarmpie';

const getPercentNumber = (value, fallback) => {
    const match = String(value || '').match(/^(-?\d+(?:\.\d+)?)%$/);
    return match ? Number(match[1]) : fallback;
};

const getPieMotionOuterRadius = (chartInfo = {}) => {
    if (chartInfo.roseSwitch === '2') return chartInfo.iconSwitch === '2' ? 82 : 100;
    const radiusPercent = chartInfo.iconSwitch === '2' ? 58 : 70;
    const chartWidth = getPositiveNumber(chartInfo.width, 380);
    const chartHeight = getPositiveNumber(chartInfo.height, 250);
    return Math.round((radiusPercent / 100) * (Math.min(chartWidth, chartHeight) / 2));
};

const getPieMotionCenterPoint = (chartInfo = {}) => {
    const center = chartInfo.iconSwitch === '2' ? pieBottomLegendCenter : ['50%', '50%'];
    const chartWidth = getPositiveNumber(chartInfo.width, 380);
    const chartHeight = getPositiveNumber(chartInfo.height, 250);
    return [
        Math.round((getPercentNumber(center[0], 50) / 100) * chartWidth),
        Math.round((getPercentNumber(center[1], 50) / 100) * chartHeight)
    ];
};

const getPieMotionGraphicLayer = (mode, preset, chartInfo = {}) => {
    const [motionCx, motionCy] = getPieMotionCenterPoint(chartInfo);
    const motionOuterRadius = getPieMotionOuterRadius(chartInfo);
    if (mode === 'entrance') {
        return [{
            name: 'pie-motion-entrance',
            type: 'ring',
            origin: [motionCx, motionCy],
            silent: true,
            z: 86,
            shape: { cx: motionCx, cy: motionCy, r: motionOuterRadius + 4, r0: motionOuterRadius },
            style: {
                stroke: preset.axis,
                fill: 'transparent',
                opacity: 0.2,
                lineWidth: 2,
                shadowBlur: 22,
                shadowColor: preset.shadow
            },
            keyframeAnimation: {
                duration: 1200,
                loop: false,
                keyframes: [
                    { percent: 0, scaleX: 0.4, scaleY: 0.4, style: { opacity: 0, shadowBlur: 2 } },
                    { percent: 0.55, scaleX: 1.12, scaleY: 1.12, style: { opacity: 0.54, shadowBlur: 30 } },
                    { percent: 1, scaleX: 1, scaleY: 1, style: { opacity: 0.16, shadowBlur: 14 } }
                ]
            }
        }];
    }
    if (mode === 'pulse') {
        return [{
            name: 'pie-motion-pulse',
            type: 'ring',
            origin: [motionCx, motionCy],
            silent: true,
            z: 86,
            shape: { cx: motionCx, cy: motionCy, r: motionOuterRadius + 7, r0: Math.max(0, motionOuterRadius - 7) },
            style: {
                stroke: preset.axis,
                fill: 'transparent',
                opacity: 0.16,
                lineWidth: 2,
                shadowBlur: 20,
                shadowColor: preset.shadow
            },
            keyframeAnimation: {
                duration: 1700,
                loop: true,
                keyframes: [
                    { percent: 0, scaleX: 0.94, scaleY: 0.94, style: { opacity: 0.08, shadowBlur: 8 } },
                    { percent: 0.5, scaleX: 1.1, scaleY: 1.1, style: { opacity: 0.42, shadowBlur: 36 } },
                    { percent: 1, scaleX: 0.94, scaleY: 0.94, style: { opacity: 0.08, shadowBlur: 8 } }
                ]
            }
        }];
    }
    if (mode === 'flow') {
        return [{
            name: 'pie-motion-flow',
            type: 'group',
            origin: [motionCx, motionCy],
            silent: true,
            z: 88,
            children: [
                {
                    name: 'pie-motion-flow-bounds',
                    type: 'circle',
                    shape: {
                        cx: motionCx,
                        cy: motionCy,
                        r: motionOuterRadius
                    },
                    style: {
                        fill: 'transparent',
                        stroke: 'transparent',
                        opacity: 0
                    }
                },
                {
                    name: 'pie-motion-flow-arc',
                    type: 'arc',
                    shape: {
                        cx: motionCx,
                        cy: motionCy,
                        r: motionOuterRadius,
                        startAngle: -Math.PI * 0.18,
                        endAngle: Math.PI * 0.34,
                        clockwise: true
                    },
                    style: {
                        stroke: preset.label,
                        fill: null,
                        opacity: 0.78,
                        lineWidth: 5,
                        lineCap: 'round',
                        shadowBlur: 22,
                        shadowColor: preset.shadow
                    }
                },
                {
                    name: 'pie-motion-flow-tail',
                    type: 'arc',
                    shape: {
                        cx: motionCx,
                        cy: motionCy,
                        r: motionOuterRadius,
                        startAngle: -Math.PI * 0.28,
                        endAngle: -Math.PI * 0.02,
                        clockwise: true
                    },
                    style: {
                        stroke: preset.axis,
                        fill: null,
                        opacity: 0.22,
                        lineWidth: 2,
                        lineCap: 'round',
                        shadowBlur: 12,
                        shadowColor: preset.shadow
                    }
                }
            ],
            keyframeAnimation: {
                duration: 1800,
                loop: true,
                keyframes: [
                    { percent: 0, rotation: 0, style: { opacity: 0 } },
                    { percent: 0.16, rotation: Math.PI * 0.45, style: { opacity: 0.78 } },
                    { percent: 0.84, rotation: Math.PI * 1.75, style: { opacity: 0.78 } },
                    { percent: 1, rotation: Math.PI * 2, style: { opacity: 0 } }
                ]
            }
        }];
    }
    return [];
};

export const withAnimationStyle = (option, chartInfo, preset) => {
    const mode = getAnimationMode(chartInfo);
    const barStyleKey = chartInfo.chartBarStyle || 'original';
    if (mode === 'off') {
        option.animation = false;
        option.animationDuration = 0;
        option.animationDurationUpdate = 0;
        option.stateAnimation = { duration: 0 };
        return;
    }

    option.animation = true;
    option.animationDuration = mode === 'entrance' ? 1200 : 900;
    option.animationDurationUpdate = mode === 'entrance' ? 900 : 1300;
    option.animationEasing = 'cubicOut';
    option.animationEasingUpdate = 'cubicInOut';
    option.stateAnimation = { duration: 450, easing: 'cubicOut' };

    const flowSeries = [];
    const lineMotionSeries = [];
    const barMotionSeries = [];
    option.series = (option.series || []).map((series, index) => {
        if (series.type === 'line' && mode === 'flow') {
            const lineFlowSeries = buildLineFlowSeries(series, option, preset, index);
            if (lineFlowSeries) flowSeries.push(lineFlowSeries);
            return series;
        }
        if (series.type === 'line' && (mode === 'entrance' || mode === 'pulse')) {
            const lineMotion = buildLineMotionSeries(series, option, preset, index, mode);
            if (lineMotion) lineMotionSeries.push(lineMotion);
            return {
                ...series,
                animation: true,
                animationDuration: mode === 'entrance' ? 1200 : 900,
                animationEasing: mode === 'entrance' ? 'cubicOut' : 'cubicInOut',
                lineStyle: {
                    ...(series.lineStyle || {}),
                    shadowBlur: Math.max(((series.lineStyle || {}).shadowBlur || 0), mode === 'pulse' ? 20 : 12),
                    shadowColor: (series.lineStyle || {}).shadowColor || preset.colors[index % preset.colors.length]
                }
            };
        }
        if (series.type === 'bar' && (mode === 'pulse' || mode === 'entrance' || mode === 'flow')) {
            const barMotion = buildBarMotionSeries(series, option, preset, index, mode, barStyleKey);
            if (barMotion) barMotionSeries.push(barMotion);
            const baseItemStyle = series.itemStyle || {};
            const isHiddenBarCarrier = baseItemStyle.opacity === 0 && baseItemStyle.color === 'rgba(0, 0, 0, 0)';
            return {
                ...series,
                animation: true,
                animationDelay: (dataIndex) => mode === 'entrance' ? dataIndex * 80 : 0,
                animationDuration: mode === 'entrance' ? 1000 : 900,
                animationEasing: mode === 'entrance' ? 'elasticOut' : 'cubicOut',
                itemStyle: {
                    ...baseItemStyle,
                    shadowBlur: isHiddenBarCarrier ? 0 : Math.max((baseItemStyle.shadowBlur || 0), mode === 'flow' ? 18 : 24),
                    shadowColor: isHiddenBarCarrier ? 'rgba(0, 0, 0, 0)' : (baseItemStyle.shadowColor || preset.colors[index % preset.colors.length])
                }
            };
        }
        if (series.type === 'gauge' && mode === 'pulse') {
            return {
                ...series,
                detail: {
                    ...(series.detail || {}),
                    valueAnimation: true
                },
                progress: {
                    ...(series.progress || {}),
                    itemStyle: {
                        ...((series.progress || {}).itemStyle || {}),
                        shadowBlur: Math.max((((series.progress || {}).itemStyle || {}).shadowBlur || 0), 26),
                        shadowColor: preset.shadow
                    }
                }
            };
        }
        if (series.type === 'pie' && (mode === 'pulse' || mode === 'entrance' || mode === 'flow')) {
            return {
                ...series,
                animation: true,
                animationType: mode === 'flow' ? 'expansion' : 'scale',
                animationDuration: mode === 'entrance' ? 1200 : 1000,
                animationEasing: mode === 'flow' ? 'cubicOut' : 'elasticOut'
            };
        }
        return series;
    });
    if (flowSeries.length > 0) {
        option.series = option.series.concat(flowSeries);
    }
    if (lineMotionSeries.length > 0) {
        option.series = option.series.concat(lineMotionSeries);
    }
    if (barMotionSeries.length > 0) {
        option.series = option.series.concat(barMotionSeries);
    }
    const motionGraphics = isPieLikeChart(chartInfo.cat)
        ? getPieMotionGraphicLayer(mode, preset, chartInfo)
        : getMotionGraphicLayer(mode, preset, chartInfo.cat);
    if (motionGraphics.length > 0) {
        option.graphic = [
            ...(option.graphic || []),
            ...motionGraphics
        ];
    }
};

export const applyChartVisualStyle = (option, chartInfo = {}) => {
    const styleKey = chartInfo.chartStyle || chartInfo.chartThemeStyle || 'original';
    const animationMode = getAnimationMode(chartInfo);
    const hasVisualStyle = !!(styleKey && styleKey !== 'original' && chartStylePresets[styleKey]);
    if (chartInfo.depthStyle === '3d') {
        const theme = hasVisualStyle ? chartStylePresets[styleKey] : null;
        if (chartInfo.cat === 'pie') return buildDepthPie(option, chartInfo, theme, animationMode);
        if (chartInfo.cat === 'gauge') return buildDepthGauge(option, chartInfo, theme, animationMode);
    }
    const barStyleKey = chartInfo.chartBarStyle || 'original';
    const barSeriesCount = Array.isArray(option && option.series)
        ? option.series.filter((s) => s && s.type === 'bar').length
        : 0;
    const cylinderStyle = ['cylinder', 'gradientCylinder'].includes(barStyleKey);
    const hasBarShapeStyle = chartInfo.cat === 'bar' && barStyleKey !== 'original' && (barSeriesCount <= 1 || cylinderStyle);
    const isCylinder = hasBarShapeStyle && cylinderStyle;
    if (!hasVisualStyle && animationMode === 'off' && !hasBarShapeStyle) return option;

    const styled = cloneOption(option);
    const preset = hasVisualStyle ? chartStylePresets[styleKey] : defaultMotionPreset;
    const cat = chartInfo.cat;
    if (hasVisualStyle) {
        withCommonStyle(styled, preset, isCylinder);

        styled.series = (styled.series || []).map((series, index) => {
            if (cat === 'gauge' || series.type === 'gauge') return styleGaugeSeries(series, preset);
            if (cat === 'bar' || series.type === 'bar') {
                if (isCylinder) {
                    return {
                        ...series,
                        ...(series.label ? { label: styleDataLabel(series.label, preset) } : {}),
                        itemStyle: { ...series.itemStyle, color: preset.colors[index % preset.colors.length] }
                    };
                }
                return chartInfo.sortEnable === '2'
                    ? styleSortedBarSeries(series, preset, index)
                    : styleBarSeries(series, preset, index);
            }
            if (cat === 'line' || series.type === 'line') return styleLineSeries(series, preset, index);
            if (cat === 'pie' || cat === 'huan' || cat === 'alarmpie' || series.type === 'pie') return stylePieSeries(series, preset);
            return series;
        });

        if (cat === 'gauge') {
            styled.graphic = [
                ...getGaugeGraphicLayer(preset),
                ...(styled.graphic || [])
            ];
        }
    }
    if (isCylinder) {
        const horizontal = getSingleAxisOption(styled.yAxis).type === 'category';
        if (barStyleKey === 'gradientCylinder') {
            const axis = getSingleAxisOption(horizontal ? styled.xAxis : styled.yAxis);
            const track = Number(chartInfo.cylinderTrackValue);
            if (chartInfo.barbackgroundSwitch === '2' && track > 0 && Number.isFinite(track) && axis.max == null) {
                axis.max = extent => Math.max(track * 1.125, extent.max);
            }
            if (styled.legend) styled.legend.icon = 'circle';
        }
        styled.series = buildCylinderSeries(styled, horizontal, animationMode, chartInfo);
    } else if (hasBarShapeStyle) {
        const barShapeSeries = [];
        styled.series = (styled.series || []).map((series, index) => {
            if (series.type !== 'bar') return series;
            const shapeSeries = buildBarShapeSeries(series, styled, preset, index, barStyleKey);
            if (shapeSeries) barShapeSeries.push(shapeSeries);
            return {
                ...series,
                showBackground: false,
                backgroundStyle: getHiddenBarBackgroundStyle(series.backgroundStyle || {}),
                data: hideBarDataBackground(series.data || []),
                itemStyle: {
                    ...(series.itemStyle || {}),
                    ...transparentBarStyle,
                    opacity: 0,
                },
                emphasis: {
                    ...(series.emphasis || {}),
                    itemStyle: {
                        ...((series.emphasis || {}).itemStyle || {}),
                        ...transparentBarStyle,
                        opacity: 0,
                    }
                }
            };
        });
        if (barShapeSeries.length > 0) {
            styled.series = styled.series.concat(barShapeSeries);
        }
    }
    withAnimationStyle(styled, chartInfo, preset);

    if (cat === 'bar' && (hasBarShapeStyle || animationMode !== 'off')) {
        const maxSeriesZ = Math.max(0, ...(styled.series || []).map(series => Number(series.z || 0)));
        const labelCarrierSeries = (styled.series || [])
            .filter(series => series.type === 'bar' && hasVisibleBarLabel(series))
            .map((series, index) => buildBarLabelCarrierSeries(series, index, maxSeriesZ + 20 + index));
        if (labelCarrierSeries.length > 0) {
            styled.series = styled.series.concat(labelCarrierSeries);
        }
    }

    return styled;
};
