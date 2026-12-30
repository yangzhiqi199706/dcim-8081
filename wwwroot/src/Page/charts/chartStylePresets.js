import { t } from '../../i18n';

export const pieBottomLegendCenter = ['50%', '42%'];

export const getPositiveNumber = (value, fallback) => {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : fallback;
};

export const clampNumber = (value, min, max) => Math.max(min, Math.min(max, value));

export const getNumericValue = (value, fallback = 0) => {
    if (value === null || value === undefined) return fallback;
    if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
    const match = String(value).match(/-?\d+(?:\.\d+)?/);
    if (!match) return fallback;
    const numberValue = Number(match[0]);
    return Number.isFinite(numberValue) ? numberValue : fallback;
};

export const getSingleAxisOption = (axis) => (
    Array.isArray(axis) ? (axis[0] || {}) : (axis || {})
);

export const getAnimationMode = (chartInfo = {}) => (
    chartInfo.chartAnimation || chartInfo.chartMotion || 'off'
);

export const chartStylePresets = {
    neon: {
        colors: ['#20f7ff', '#7c5cff', '#ff4fd8', '#35ff9f', '#ffd166'],
        axis: '#65d8ff',
        label: '#d8f7ff',
        split: 'rgba(78, 211, 255, 0.18)',
        shadow: '#20f7ff'
    },
    aurora: {
        colors: ['#36f2b7', '#28a7ff', '#7dff6a', '#ffd34d', '#ff6b8a'],
        axis: '#49f6c7',
        label: '#dffdf4',
        split: 'rgba(55, 242, 183, 0.16)',
        shadow: '#36f2b7'
    },
    amber: {
        colors: ['#ffd166', '#ff9f1c', '#ff5d5d', '#fff275', '#2ec4b6'],
        axis: '#ffd166',
        label: '#fff7dc',
        split: 'rgba(255, 209, 102, 0.18)',
        shadow: '#ffb703'
    }
};

export const defaultMotionPreset = {
    colors: ['#20f7ff', '#7c5cff', '#36f2b7', '#ffd166'],
    axis: '#65d8ff',
    label: '#d8f7ff',
    split: 'rgba(78, 211, 255, 0.18)',
    shadow: '#20f7ff'
};

export const cloneOption = (option) => JSON.parse(JSON.stringify(option || {}));

export const gradientColor = (topColor, bottomColor) => ({
    type: 'linear',
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
        { offset: 0, color: topColor },
        { offset: 1, color: bottomColor }
    ],
    global: false
});

export const hexToRgba = (hexColor, alpha) => {
    const normalized = String(hexColor || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return hexColor;
    const red = parseInt(normalized.slice(0, 2), 16);
    const green = parseInt(normalized.slice(2, 4), 16);
    const blue = parseInt(normalized.slice(4, 6), 16);
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
};

export const getPieBorderColor = (preset, alpha) => hexToRgba(preset.axis || preset.colors[0], alpha);

export const withAxisStyle = (option, preset) => {
    if (option.xAxis) {
        option.xAxis.axisLine = {
            ...(option.xAxis.axisLine || {}),
            lineStyle: { ...((option.xAxis.axisLine || {}).lineStyle || {}), color: preset.axis, width: 1 }
        };
        option.xAxis.axisTick = {
            ...(option.xAxis.axisTick || {}),
            lineStyle: { ...((option.xAxis.axisTick || {}).lineStyle || {}), color: preset.axis }
        };
        option.xAxis.axisLabel = {
            ...(option.xAxis.axisLabel || {}),
            textStyle: { ...((option.xAxis.axisLabel || {}).textStyle || {}), color: preset.label, fontWeight: 500 }
        };
    }
    if (option.yAxis) {
        option.yAxis.axisLine = {
            ...(option.yAxis.axisLine || {}),
            lineStyle: { ...((option.yAxis.axisLine || {}).lineStyle || {}), color: preset.axis, width: 1 }
        };
        option.yAxis.axisTick = {
            ...(option.yAxis.axisTick || {}),
            lineStyle: { ...((option.yAxis.axisTick || {}).lineStyle || {}), color: preset.axis }
        };
        option.yAxis.axisLabel = {
            ...(option.yAxis.axisLabel || {}),
            textStyle: { ...((option.yAxis.axisLabel || {}).textStyle || {}), color: preset.label, fontWeight: 500 }
        };
        option.yAxis.splitLine = {
            ...(option.yAxis.splitLine || {}),
            show: true,
            lineStyle: { ...((option.yAxis.splitLine || {}).lineStyle || {}), color: preset.split, type: 'dashed' }
        };
    }
};

export const getGraphicBaseLayer = (preset) => ([
    {
        type: 'rect',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        silent: true,
        z: -20,
        style: {
            fill: {
                type: 'linear',
                x: 0,
                y: 0,
                x2: 1,
                y2: 1,
                colorStops: [
                    { offset: 0, color: 'rgba(5, 20, 45, 0.42)' },
                    { offset: 0.55, color: 'rgba(4, 16, 34, 0.12)' },
                    { offset: 1, color: 'rgba(2, 10, 24, 0.35)' }
                ]
            }
        }
    },
    {
        type: 'group',
        right: 10,
        top: 10,
        silent: true,
        z: -10,
        children: [
            {
                type: 'line',
                shape: { x1: 0, y1: 0, x2: 42, y2: 0 },
                style: { stroke: preset.axis, lineWidth: 2, opacity: 0.8, shadowBlur: 8, shadowColor: preset.shadow }
            },
            {
                type: 'line',
                shape: { x1: 42, y1: 0, x2: 42, y2: 18 },
                style: { stroke: preset.axis, lineWidth: 2, opacity: 0.5 }
            }
        ]
    }
]);

export const getGaugeGraphicLayer = (preset) => ([
    {
        type: 'ring',
        left: 'center',
        top: 'middle',
        silent: true,
        z: -8,
        shape: {
            r: 92,
            r0: 89
        },
        style: {
            stroke: preset.axis,
            fill: 'transparent',
            opacity: 0.28,
            lineWidth: 2,
            shadowBlur: 18,
            shadowColor: preset.shadow
        }
    },
    {
        type: 'ring',
        left: 'center',
        top: 'middle',
        silent: true,
        z: -9,
        shape: {
            r: 68,
            r0: 66
        },
        style: {
            stroke: preset.colors[1],
            fill: 'transparent',
            opacity: 0.16,
            lineWidth: 1
        }
    }
]);

export const hasUsefulValue = (value, includeZero) => {
    if (Array.isArray(value)) return value.some(item => hasUsefulValue(item, includeZero));
    if (value && typeof value === 'object') return hasUsefulValue(value.value, includeZero);
    if (value === null || value === undefined || value === '') return false;
    const numericValue = Number(value);
    return Number.isFinite(numericValue) && (includeZero || numericValue !== 0);
};

export const optionHasUsefulData = (option, includeZero) => {
    const series = Array.isArray(option.series) ? option.series : [];
    return series.some(item => Array.isArray(item.data) && item.data.some(value => hasUsefulValue(value, includeZero)));
};

export const withNoDataHint = (option, preset, includeZero) => {
    if (optionHasUsefulData(option, includeZero)) return;
    option.graphic = [
        ...(option.graphic || []),
        {
            type: 'text',
            left: 'center',
            top: 'middle',
            silent: true,
            z: 20,
            style: {
                text: t('chart.noData'),
                fill: preset.label,
                fontSize: 16,
                fontWeight: 600,
                opacity: 0.72,
                textShadowColor: preset.shadow,
                textShadowBlur: 10
            }
        }
    ];
};

export const isDefaultDarkLabelColor = (color) => {
    if (!color) return true;
    const normalized = String(color).replace(/\s/g, '').toLowerCase();
    return normalized === '#000000' || normalized === '#000' || normalized === 'black' || normalized === 'rgb(0,0,0)' || normalized === 'rgba(0,0,0,1)';
};

export const styleDataLabel = (label = {}, preset) => {
    if (!label.show) return label;
    return {
        ...label,
        color: isDefaultDarkLabelColor(label.color) ? preset.label : label.color,
        fontWeight: label.fontWeight || 700,
        textShadowColor: label.textShadowColor || preset.shadow,
        textShadowBlur: label.textShadowBlur || 10
    };
};

export const styleLegendText = (textStyle = {}, preset) => ({
    ...textStyle,
    color: isDefaultDarkLabelColor(textStyle.color) ? preset.label : textStyle.color,
    fontWeight: textStyle.fontWeight || 600,
    textShadowColor: textStyle.textShadowColor || preset.shadow,
    textShadowBlur: textStyle.textShadowBlur || 8
});

export const withCommonStyle = (option, preset, includeZero) => {
    option.backgroundColor = 'transparent';
    option.color = preset.colors;
    option.tooltip = {
        ...(option.tooltip || {}),
        backgroundColor: 'rgba(4, 18, 35, 0.92)',
        borderColor: preset.axis,
        borderWidth: 1,
        textStyle: { color: '#ffffff' },
        extraCssText: `box-shadow: 0 0 16px ${preset.shadow}; border-radius: 6px;`
    };
    if (option.tooltip.trigger === 'axis') {
        option.tooltip.axisPointer = {
            ...(option.tooltip.axisPointer || {}),
            type: 'shadow',
            shadowStyle: {
                color: 'rgba(96, 218, 255, 0.10)'
            },
            lineStyle: {
                color: preset.axis,
                width: 1,
                type: 'dashed'
            },
            label: {
                backgroundColor: 'rgba(4, 18, 35, 0.94)',
                color: '#ffffff',
                borderColor: preset.axis,
                borderWidth: 1
            }
        };
    }
    option.graphic = [
        ...getGraphicBaseLayer(preset),
        ...(option.graphic || [])
    ];
    if (option.title && option.title.textStyle) {
        option.title.textStyle = {
            ...option.title.textStyle,
            color: option.title.textStyle.color || preset.label,
            textShadowColor: preset.shadow,
            textShadowBlur: 8
        };
    }
    if (option.legend && option.legend.textStyle) {
        option.legend.textStyle = styleLegendText(option.legend.textStyle, preset);
    }
    withAxisStyle(option, preset);
    withNoDataHint(option, preset, includeZero);
};

export const styleBarSeries = (series, preset, index) => ({
    ...series,
    barMaxWidth: series.barMaxWidth || 34,
    barMinHeight: series.barMinHeight || 3,
    ...(series.label ? { label: styleDataLabel(series.label, preset) } : {}),
    itemStyle: {
        ...(series.itemStyle || {}),
        color: gradientColor(preset.colors[index % preset.colors.length], 'rgba(5, 20, 42, 0.45)'),
        borderRadius: [8, 8, 2, 2],
        shadowBlur: 14,
        shadowColor: preset.colors[index % preset.colors.length],
        shadowOffsetY: 0
    },
    emphasis: {
        ...(series.emphasis || {}),
        itemStyle: {
            ...((series.emphasis || {}).itemStyle || {}),
            shadowBlur: 24,
            shadowColor: preset.colors[index % preset.colors.length]
        }
    }
});

export const styleSortedBarSeries = (series, preset, index) => ({
    ...styleBarSeries(series, preset, index),
    backgroundStyle: {
        ...(series.backgroundStyle || {}),
        color: 'rgba(255, 255, 255, 0.06)',
        borderRadius: [8, 8, 2, 2]
    },
    showBackground: true
});

export const styleLineSeries = (series, preset, index) => {
    const hasDataLabel = !!(series.label && series.label.show);
    return {
        ...series,
        smooth: true,
        showSymbol: hasDataLabel ? true : false,
        symbol: 'circle',
        symbolSize: hasDataLabel ? Math.max(Number(series.symbolSize || 0), 7) : 7,
        ...(series.label ? { label: styleDataLabel(series.label, preset) } : {}),
        lineStyle: {
            ...(series.lineStyle || {}),
            width: 3,
            color: preset.colors[index % preset.colors.length],
            shadowBlur: 14,
            shadowColor: preset.colors[index % preset.colors.length],
            shadowOffsetY: 0
        },
        areaStyle: {
            ...(series.areaStyle || {}),
            opacity: 0.22,
            color: gradientColor(preset.colors[index % preset.colors.length], 'rgba(5, 20, 42, 0)')
        },
        emphasis: {
            ...(series.emphasis || {}),
            focus: 'series'
        }
    };
};

export const stylePieSeries = (series, preset) => ({
    ...series,
    avoidLabelOverlap: true,
    itemStyle: {
        ...(series.itemStyle || {}),
        borderColor: getPieBorderColor(preset, 0.46),
        borderWidth: 1.6,
        shadowBlur: 18,
        shadowColor: preset.shadow
    },
    label: {
        ...(series.label || {}),
        color: preset.label,
        fontWeight: 600
    },
    labelLine: {
        ...(series.labelLine || {}),
        lineStyle: {
            ...((series.labelLine || {}).lineStyle || {}),
            color: preset.axis
        }
    },
    emphasis: {
        ...(series.emphasis || {}),
        scale: true,
        scaleSize: 8,
        itemStyle: {
            ...((series.emphasis || {}).itemStyle || {}),
            borderColor: getPieBorderColor(preset, 0.68),
            borderWidth: 2,
            shadowBlur: 28,
            shadowColor: preset.shadow
        }
    }
});

export const styleGaugeSeries = (series, preset) => ({
    ...series,
    radius: series.radius || '82%',
    progress: {
        ...(series.progress || {}),
        show: true,
        width: 12,
        itemStyle: {
            color: gradientColor(preset.colors[0], preset.colors[1]),
            shadowBlur: 18,
            shadowColor: preset.shadow
        }
    },
    pointer: {
        ...(series.pointer || {}),
        length: '62%',
        width: 5,
        itemStyle: {
            ...((series.pointer || {}).itemStyle || {}),
            color: preset.colors[0],
            shadowBlur: 16,
            shadowColor: preset.shadow
        }
    },
    axisLine: {
        ...(series.axisLine || {}),
        lineStyle: {
            ...((series.axisLine || {}).lineStyle || {}),
            width: 14,
            color: [
                [0.35, 'rgba(32, 247, 255, 0.28)'],
                [0.75, 'rgba(54, 242, 183, 0.42)'],
                [1, 'rgba(255, 209, 102, 0.55)']
            ],
            shadowBlur: 12,
            shadowColor: preset.shadow
        }
    },
    splitLine: {
        ...(series.splitLine || {}),
        distance: -18,
        length: 12,
        lineStyle: {
            ...((series.splitLine || {}).lineStyle || {}),
            color: preset.axis,
            width: 2,
            shadowBlur: 8,
            shadowColor: preset.shadow
        }
    },
    axisTick: {
        ...(series.axisTick || {}),
        distance: -14,
        length: 6,
        lineStyle: {
            ...((series.axisTick || {}).lineStyle || {}),
            color: preset.axis,
            width: 1
        }
    },
    axisLabel: {
        ...(series.axisLabel || {}),
        color: preset.label,
        distance: 18
    },
    detail: {
        ...(series.detail || {}),
        color: preset.label,
        fontWeight: 700,
        textShadowColor: preset.shadow,
        textShadowBlur: 16
    },
    title: {
        ...(series.title || {}),
        color: preset.label,
        textShadowColor: preset.shadow,
        textShadowBlur: 8
    }
});
