import { t } from '../../i18n';
import { applyBarThresholdColors } from '../dataEnhancements';
import { getPositiveNumber, pieBottomLegendCenter } from './chartStylePresets';
import { bindChartAutoResize, initChart, safeSetOption, selectChartAlarmData } from './chartRuntime';
import { applyChartVisualStyle } from './chartAnimations';
import { buildWaterBallOption } from './waterBallChart';

const buildAxisLine = (show, color) => ({
    show: show === '2',
    lineStyle: { color }
});

const buildAxisTick = (color) => ({
    lineStyle: { color }
});

const buildAxisLabel = (color, show) => ({
    ...(show === undefined ? {} : { show }),
    textStyle: { color }
});

export const buildValueAxis = (chartInfo, axisName) => {
    const parseBound = (raw) => {
        if (raw === undefined || raw === null || String(raw).trim() === '') return undefined;
        const n = Number(raw);
        return Number.isFinite(n) ? n : undefined;
    };
    const minVal = parseBound(chartInfo.valueAxisMin);
    const maxVal = parseBound(chartInfo.valueAxisMax);
    return {
        axisLine: buildAxisLine(chartInfo[`${axisName}show`], chartInfo[`${axisName}axisLine`]),
        axisTick: buildAxisTick(chartInfo.markColor),
        axisLabel: buildAxisLabel(chartInfo[`${axisName}Color`], axisName === 'x' ? chartInfo.xTextShow === '2' : undefined),
        splitLine: {
            show: chartInfo.splitSwitch === '2',
            lineStyle: {
                color: chartInfo.splitColor
            }
        },
        ...(chartInfo.valueAxisScale ? { scale: true } : {}),
        ...(minVal !== undefined ? { min: minVal } : {}),
        ...(maxVal !== undefined ? { max: maxVal } : {}),
        type: 'value'
    };
};

export const buildChartMarkLineOption = (chartInfo) => {
    const list = Array.isArray(chartInfo && chartInfo.markLines) ? chartInfo.markLines : [];
    const axisKey = chartInfo && chartInfo.cat !== 'line' && chartInfo.barDirection === 'horizontal' ? 'xAxis' : 'yAxis';
    const items = list.map((ml) => {
        const val = Number(ml && ml.value);
        if (!Number.isFinite(val)) return null;
        return {
            [axisKey]: val,
            name: (ml && ml.label) || String(val),
            lineStyle: { color: (ml && ml.color) || '#FF5C72', type: 'dashed', width: 1.5 },
            label: { show: true, formatter: (ml && ml.label) ? `${ml.label}: ${val}` : String(val), color: (ml && ml.color) || '#FF5C72', fontSize: 11 },
        };
    }).filter(Boolean);
    if (!items.length) return null;
    return {
        silent: true, symbol: ['none', 'none'], data: items,
        ...(['cylinder', 'gradientCylinder'].includes(chartInfo.chartBarStyle) ? { label: { position: 'insideEndTop' } } : {})
    };
};

const unitLabel = info => info.valueUnit ? { formatter: '{c}' + info.valueUnit } : {};

export const lineDisplayOptions = info => ({
    yAxis: buildValueAxis(info, 'y'),
    markLine: buildChartMarkLineOption(info),
    label: {
        show: true,
        position: 'top',
        color: info.dataColor,
        fontSize: info.dataFontSize,
        ...unitLabel(info)
    }
});

export const buildCategoryAxis = (chartInfo, axisName, categories) => ({
    axisLine: buildAxisLine(chartInfo[`${axisName}show`], chartInfo[`${axisName}axisLine`]),
    axisTick: buildAxisTick(chartInfo.markColor),
    axisLabel: buildAxisLabel(chartInfo[`${axisName}Color`], axisName === 'x' ? chartInfo.xTextShow === '2' : true),
    type: 'category',
    data: categories
});

export const buildBarAxisOption = (chartInfo, categories) => {
    if (Array.isArray(chartInfo.categoryNotices) && chartInfo.categoryNotices.length && Array.isArray(categories)) {
        const colors = new Map(chartInfo.categoryNotices.map(item => [item.value, item.color]));
        categories = categories.map(value => colors.has(value) ? { value, textStyle: { color: colors.get(value) } } : value);
    }
    if (chartInfo.barDirection === 'horizontal') {
        return {
            xAxis: buildValueAxis(chartInfo, 'x'),
            yAxis: buildCategoryAxis(chartInfo, 'y', categories)
        };
    }
    return {
        xAxis: buildCategoryAxis(chartInfo, 'x', categories),
        yAxis: buildValueAxis(chartInfo, 'y')
    };
};

export const getBarDataLabelPosition = (chartInfo = {}) => (
    chartInfo.barDirection === 'horizontal' ? 'right' : 'top'
);

const getPieCenterBlankInnerRadius = (chartInfo = {}) => {
    if (chartInfo.centerBlankSwitch !== '2') return null;
    return getPositiveNumber(chartInfo.centerBlankDiameter, 80) / 2;
};

export const buildPieSeriesOption = (chartInfo = {}) => {
    const innerRadius = getPieCenterBlankInnerRadius(chartInfo);
    const isRose = chartInfo.roseSwitch === '2';
    const hasBottomLegend = chartInfo.iconSwitch === '2';
    const pieOuterRadius = hasBottomLegend ? '58%' : '70%';
    const series = {
        type: 'pie',
        radius: innerRadius === null ? pieOuterRadius : [innerRadius, pieOuterRadius],
        ...(hasBottomLegend ? { center: pieBottomLegendCenter } : {}),
        data: chartInfo.data,
        label: {
            show: chartInfo.dataSwitch === '2',
            position: 'inside',
            ...unitLabel(chartInfo),
            color: chartInfo.dataColor,
            fontSize: chartInfo.dataFontSize
        },
    };

    if (isRose) {
        series.radius = [innerRadius === null ? 20 : innerRadius, hasBottomLegend ? 82 : 100];
        series.roseType = 'radius';
        series.itemStyle = {
            borderRadius: 5
        };
    }

    return series;
};

export const buildPieLegendOption = (chartInfo = {}) => ({
    show: chartInfo.iconSwitch === '2',
    left: 'center',
    bottom: 0,
    orient: 'horizontal',
    textStyle: {
        color: chartInfo.iconColor
    },
    align: chartInfo.algin
});

export const getAlarmData = async (element, chartInfo, alarmDataList) => {
    const alarmpieChart = initChart(element);
    bindChartAutoResize(alarmpieChart, element);
    let alarmdata = [
        { name: t('auto.k0138'), value: 0 },
        { name: t('auto.k0139'), value: 0 },
        { name: t('auto.k0140'), value: 0 },
        { name: t('auto.k0141'), value: 0 },
        { name: t('auto.k0142'), value: 0 }
    ];
    if (alarmDataList && Array.isArray(alarmDataList.data)) {
        const levelCount = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
        alarmDataList.data.forEach((item) => {
            const rawLevel = (
                item && item.AlarmLevel !== undefined ? item.AlarmLevel
                    : (item && item.alarmLevel !== undefined ? item.alarmLevel : (item ? item.level : undefined))
            );
            const level = rawLevel === undefined || rawLevel === null ? '' : String(rawLevel).trim();
            if (Object.prototype.hasOwnProperty.call(levelCount, level)) {
                levelCount[level] += 1;
            }
        });
        alarmdata = [
            { name: t('auto.k0138'), value: levelCount['1'] },
            { name: t('auto.k0139'), value: levelCount['2'] },
            { name: t('auto.k0140'), value: levelCount['3'] },
            { name: t('auto.k0141'), value: levelCount['4'] },
            { name: t('auto.k0142'), value: levelCount['5'] }
        ];
    }
    const seriesAlarmData = alarmdata;
    const data = [
        {
            type: 'pie',
            radius: '70%',
            data: seriesAlarmData,
            label: {
                position: 'inside',
                color: chartInfo.dataColor
            },
        }
    ];
    if (chartInfo.roseSwitch === '2') {
        data.forEach(ele => {
            ele.radius = [20, 100];
            ele.roseType = 'radius';
            ele.itemStyle = {
                borderRadius: 5
            };
        });
    }
    const alarmpieoption = {
        color: ['#35DFFC', '#3783FF', '#FFCC37', '#FF9000', '#F96055'],
        tooltip: {
            trigger: 'item'
        },
        title: {
            show: chartInfo.titleSwitch === '2' ? true : false,
            text: chartInfo.titleSwitch === '2' ? chartInfo.title : '',
            textStyle: {
                color: chartInfo.titleColor,
                fontSize: chartInfo.titleFontSize
            }
        },
        legend: {
            show: chartInfo.iconSwitch === '2' ? true : false,
            right: 10,
            textStyle: {
                color: chartInfo.iconColor
            },
            orient: chartInfo.orient,
            align: chartInfo.align || chartInfo.algin
        },
        series: data
    };
    safeSetOption(alarmpieChart, applyChartVisualStyle(alarmpieoption, chartInfo));
};

export const renderChartByCategory = (element, chartInfo, moduleJson, alarmData) => {
    if (chartInfo.cat === 'gauge') {
        const gaugeChart = initChart(element);
        bindChartAutoResize(gaugeChart, element);
        const gaugeoption = {
            grid: {
                left: 0,
                top: 0,
                bottom: 0,
                right: 0
            },
            series: [
                {
                    type: 'gauge',
                    max: chartInfo.max,
                    min: chartInfo.min,
                    progress: {
                        show: chartInfo.progressSwitch === '2' ? true : false
                    },
                    pointer: {
                        itemStyle: {
                            color: chartInfo.progressSwitch === '2' ? chartInfo.progressColor : 'auto',
                        }
                    },
                    axisTick: {
                        distance: 0,
                        length: 3,
                        lineStyle: {
                            color: chartInfo.markColor,
                            width: 1
                        }
                    },
                    axisLabel: {
                        color: chartInfo.markFontColor,
                    },
                    itemStyle: {
                        color: chartInfo.progressSwitch === '2' ? chartInfo.progressColor : 'auto',
                    },
                    axisLine: {
                        lineStyle: {
                            color: [
                                [chartInfo.axisLine1, chartInfo.axisLineColor1],
                                [chartInfo.axisLine2, chartInfo.axisLineColor2],
                                [chartInfo.axisLine3, chartInfo.axisLineColor3],
                                [chartInfo.axisLine4, chartInfo.axisLineColor4],
                            ]
                        }
                    },
                    splitLine: {
                        distance: 0,
                        length: 5,
                        lineStyle: {
                            color: chartInfo.markColor,
                            width: 1
                        }
                    },
                    title: {
                        offsetCenter: [0, '100%'],
                        fontSize: chartInfo.titleFontSize,
                        color: chartInfo.titleColor,
                    },
                    detail: {
                        valueAnimation: true,
                        formatter: chartInfo.valueUnit ? `{value}${chartInfo.valueUnit}` : '{value}',
                        color: chartInfo.dataColor,
                        fontSize: chartInfo.dataFontSize,
                        offsetCenter: [0, '70%']
                    },
                    data: [
                        {
                            value: chartInfo.data,
                            name: chartInfo.subtitleText || (chartInfo.titleSwitch === '2' ? chartInfo.title : '')
                        }
                    ]
                }
            ]
        };
        safeSetOption(gaugeChart, applyChartVisualStyle(gaugeoption, chartInfo));
    } else if (chartInfo.cat === 'line') {
        const lineChart = initChart(element);
        bindChartAutoResize(lineChart, element);
        let top = 20;
        const data = Array.isArray(chartInfo.data)
            ? chartInfo.data.map((seriesItem) => (seriesItem && typeof seriesItem === 'object' ? { ...seriesItem } : seriesItem))
            : [];
        const legenddata = [];
        if (data.length > 0) {
            data.forEach(item => {
                if (item) legenddata.push(item.name);
            });
        }
        if (chartInfo.titleSwitch === '2') top = 50;
        if (chartInfo.iconSwitch === '2') top = 50;
        const display = lineDisplayOptions(chartInfo);
        if (display.markLine && data[0] && typeof data[0] === 'object') data[0].markLine = display.markLine;
        if (chartInfo.dataSwitch === '2') {
            data.forEach(item => {
                if (item && typeof item === 'object') item.label = { ...display.label };
            });
        }
        if (chartInfo.areaSwitch === '2') {
            data.forEach(item => {
                if (!item || typeof item !== 'object') return;
                item.areaStyle = {};
            });
        }
        const lineoption = {
            grid: {
                top,
                left: 10,
                right: 20,
                bottom: 10,
                containLabel: true,
            },
            tooltip: {
                trigger: 'axis'
            },
            title: {
                show: chartInfo.titleSwitch === '2' ? true : false,
                text: chartInfo.titleSwitch === '2' ? chartInfo.title : '',
                textStyle: {
                    color: chartInfo.titleColor,
                    fontSize: chartInfo.titleFontSize
                }
            },
            legend: {
                show: chartInfo.iconSwitch === '2' ? true : false,
                data: legenddata,
                right: 10,
                textStyle: {
                    color: chartInfo.iconColor
                }
            },
            xAxis: {
                axisLine: {
                    lineStyle: {
                        color: chartInfo.xaxisLine
                    }
                },
                axisTick: {
                    lineStyle: {
                        color: chartInfo.markColor
                    }
                },
                axisLabel: {
                    show: chartInfo.xTextShow === '2' ? true : false,
                    textStyle: {
                        color: chartInfo.xColor,
                    }
                },
                show: chartInfo.xshow === '2' ? true : false,
                type: 'category',
                boundaryGap: true,
                data: chartInfo.xdata
            },
            yAxis: display.yAxis,
            series: data
        };

        safeSetOption(lineChart, applyChartVisualStyle(lineoption, chartInfo));
    } else if (chartInfo.cat === 'bar') {
        const barChart = initChart(element);
        if (!barChart) return;
        bindChartAutoResize(barChart, element);
        let top = 20;
        const sourceData = Array.isArray(chartInfo.data)
            ? chartInfo.data.filter((series) => series && typeof series === 'object')
            : [];
        let data = sourceData.map((series) => ({
            ...series,
            data: Array.isArray(series.data) ? [...series.data] : []
        }));
        let xdata = Array.isArray(chartInfo.xdata) ? [...chartInfo.xdata] : [];
        const shouldSortBar = chartInfo.sortEnable === '2' && data.length > 0 && xdata.length > 0;
        if (shouldSortBar) {
            const sortSeriesIndex = chartInfo.sortTarget === 'first' ? 0 : parseInt(chartInfo.sortTarget, 10) || 0;
            const safeSortSeriesIndex = sortSeriesIndex >= 0 && sortSeriesIndex < data.length ? sortSeriesIndex : 0;
            const baseSeries = data[safeSortSeriesIndex];
            const rows = xdata.map((name, index) => ({
                name,
                index,
                missing: Array.isArray(baseSeries.data) && baseSeries.data[index] === null,
                sortValue: Number(baseSeries && Array.isArray(baseSeries.data) ? baseSeries.data[index] : 0) || 0
            }));
            rows.sort((a, b) => {
                if (a.missing !== b.missing) return a.missing ? 1 : -1;
                if (b.sortValue === a.sortValue) {
                    return a.index - b.index;
                }
                return chartInfo.sortOrder === 'asc' ? a.sortValue - b.sortValue : b.sortValue - a.sortValue;
            });
            // Keep top N bars when sortTopN > 0; otherwise preserve all sorted rows.
            const topNRaw = parseInt(chartInfo.sortTopN, 10);
            const topN = Number.isFinite(topNRaw) && topNRaw > 0 ? topNRaw : 0;
            const limitedRows = topN > 0 ? rows.slice(0, topN) : rows;
            xdata = limitedRows.map((row) => row.name);
            data = data.map((series) => ({
                ...series,
                data: limitedRows.map((row) => {
                    const currentValue = Array.isArray(series.data) ? series.data[row.index] : 0;
                    return currentValue === undefined ? 0 : currentValue;
                })
            }));
        }
        const legenddata = [];
        if (data) {
            data.forEach(item => {
                legenddata.push(item.name);
            });
        }
        if (chartInfo.titleSwitch === '2') top = 50;
        if (chartInfo.iconSwitch === '2') top = 50;
        if (Array.isArray(chartInfo.barThresholds) && chartInfo.barThresholds.length > 0 && data) {
            data.forEach(ele => {
                ele.data = applyBarThresholdColors(ele.data, chartInfo.barThresholds);
            });
        }
        const barMarkLine = buildChartMarkLineOption(chartInfo);
        if (barMarkLine && data && data[0]) {
            data[0].markLine = barMarkLine;
        }
        if (chartInfo.dataSwitch === '2' && data) {
            data.forEach(ele => {
                ele.label = {
                    show: true,
                    position: getBarDataLabelPosition(chartInfo),
                    color: chartInfo.dataColor,
                    fontSize: chartInfo.dataFontSize,
                        ...unitLabel(chartInfo)
                };
            });
        }
        if (chartInfo.barbackgroundSwitch === '2' && data) {
            data.forEach(ele => {
                ele.showBackground = true;
                ele.backgroundStyle = {
                    color: chartInfo.barbackground
                };
            });
        }

        const barAxisOption = buildBarAxisOption(chartInfo, xdata);
        const baroption = {
            grid: {
                top,
                left: 10,
                right: 20,
                bottom: 10,
                containLabel: true,
            },
            tooltip: {
                trigger: 'axis'
            },
            title: {
                show: chartInfo.titleSwitch === '2' ? true : false,
                text: chartInfo.titleSwitch === '2' ? chartInfo.title : '',
                textStyle: {
                    color: chartInfo.titleColor,
                    fontSize: chartInfo.titleFontSize
                }
            },
            legend: {
                show: chartInfo.iconSwitch === '2' ? true : false,
                data: legenddata,
                right: 10,
                textStyle: {
                    color: chartInfo.iconColor
                }
            },
            xAxis: barAxisOption.xAxis,
            yAxis: barAxisOption.yAxis,
            series: data
        };

        let styledBarOption = baroption;
        try {
            styledBarOption = applyChartVisualStyle(baroption, chartInfo);
        } catch (styleErr) {
            console.error('bar applyChartVisualStyle failed', styleErr);
        }
        safeSetOption(barChart, styledBarOption);
    } else if (chartInfo.cat === 'pie') {
        const pieChart = initChart(element);
        bindChartAutoResize(pieChart, element);
        const data = [buildPieSeriesOption(chartInfo)];
        const pieoption = {
            tooltip: {
                trigger: 'item'
            },
            title: {
                show: chartInfo.titleSwitch === '2' ? true : false,
                text: chartInfo.titleSwitch === '2' ? chartInfo.title : '',
                textStyle: {
                    color: chartInfo.titleColor,
                    fontSize: chartInfo.titleFontSize
                }
            },
            legend: buildPieLegendOption(chartInfo),
            series: data
        };

        safeSetOption(pieChart, applyChartVisualStyle(pieoption, chartInfo));
    } else if (chartInfo.cat === 'waterBall') {
        const waterBallChart = initChart(element);
        bindChartAutoResize(waterBallChart, element);
        safeSetOption(waterBallChart, buildWaterBallOption(chartInfo));
    } else if (chartInfo.cat === 'alarmpie') {
        Promise.resolve(getAlarmData(element, chartInfo, selectChartAlarmData(moduleJson, alarmData))).catch(() => {});
    } else if (chartInfo.cat === 'huan') {
        const huanChart = initChart(element);
        bindChartAutoResize(huanChart, element);
        const huanoption = {
            tooltip: {
                trigger: 'item'
            },
            title: {
                show: chartInfo.titleSwitch === '2' ? true : false,
                text: chartInfo.titleSwitch === '2' ? chartInfo.title : '',
                textStyle: {
                    color: chartInfo.titleColor,
                    fontSize: chartInfo.titleFontSize
                }
            },
            legend: {
                show: chartInfo.iconSwitch === '2' ? true : false,
                right: 10,
                textStyle: {
                    color: chartInfo.iconColor
                },
                orient: chartInfo.orient,
                align: chartInfo.align || chartInfo.algin
            },
            series: [
                {
                    type: 'pie',
                    radius: ['40%', '70%'],
                    avoidLabelOverlap: false,
                    label: {
                        show: false,
                        position: 'center'
                    },
                    emphasis: {
                        label: {
                            show: chartInfo.dataSwitch === '2' ? true : false,
                            fontSize: chartInfo.dataFontSize || chartInfo.datafontSize,
                            ...unitLabel(chartInfo),
                            fontWeight: 'bold',
                            color: chartInfo.dataColor
                        }
                    },
                    labelLine: {
                        show: false
                    },
                    data: chartInfo.data
                }
            ]
        };

        safeSetOption(huanChart, applyChartVisualStyle(huanoption, chartInfo));
    } else if (chartInfo.cat === 'pue') {
        const pueChart = initChart(element);
        bindChartAutoResize(pueChart, element);
        const pueoption = {
            grid: {
                left: 0,
                top: 0,
                bottom: 0,
                right: 0
            },
            series: [
                {
                    type: 'gauge',
                    max: 10,
                    axisLine: {
                        lineStyle: {
                            width: 10,
                            color: [
                                [
                                    0.5,
                                    {
                                        type: 'linear',
                                        x: 0,
                                        y: 0,
                                        x2: 0,
                                        y2: 1,
                                        colorStops: [
                                            {
                                                offset: 0,
                                                color: '#B19589'
                                            },
                                            {
                                                offset: 1,
                                                color: '#3550F7'
                                            }
                                        ],
                                        global: false
                                    }
                                ],
                                [
                                    1,
                                    {
                                        type: 'linear',
                                        x: 0,
                                        y: 0,
                                        x2: 0,
                                        y2: 1,
                                        colorStops: [
                                            {
                                                offset: 0,
                                                color: '#B19589'
                                            },
                                            {
                                                offset: 1,
                                                color: '#F9BE4A'
                                            }
                                        ],
                                        global: false
                                    }
                                ]
                            ]
                        }
                    },
                    pointer: {
                        itemStyle: {
                            color: 'auto'
                        }
                    },
                    axisTick: {
                        distance: -16,
                        length: 5,
                        lineStyle: {
                            color: '#fff',
                            width: 1
                        }
                    },
                    splitLine: {
                        distance: -28,
                        length: 30,
                        lineStyle: {
                            color: '#fff',
                            width: 0
                        }
                    },
                    axisLabel: {
                        color: '#fff',
                        distance: 12,
                        fontSize: 10
                    },
                    detail: {
                        valueAnimation: true,
                        formatter: '{value}',
                        color: '#F8C472',
                        fontSize: 20,
                        offsetCenter: [0, '70%']
                    },
                    data: [
                        {
                            value: chartInfo.data
                        }
                    ]
                }
            ]
        };
        safeSetOption(pueChart, pueoption);
    }
};
