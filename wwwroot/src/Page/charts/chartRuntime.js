import * as echarts from 'echarts';
import { selectDataSourceResponse } from '../../Assets/dataSource';

const isFirefox = typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent || '');

export const initChart = (element) => {
    if (!element || (element.isConnected === false)) return null;
    const existChart = echarts.getInstanceByDom(element);
    if (existChart) {
        try {
            if (typeof existChart.isDisposed === 'function' && existChart.isDisposed()) {
                return echarts.init(element, null, { renderer: isFirefox ? 'svg' : 'canvas' });
            }
            const painterType = existChart.getZr() && existChart.getZr().painter && existChart.getZr().painter.getType
                ? existChart.getZr().painter.getType()
                : '';
            const wantType = isFirefox ? 'svg' : 'canvas';
            if (painterType === wantType || !painterType) {
                return existChart;
            }
        } catch (e) {
            // Fall through to recreate instance when painter check fails.
        }
        try { existChart.dispose(); } catch (e) {}
    }
    try {
        return echarts.init(element, null, { renderer: isFirefox ? 'svg' : 'canvas' });
    } catch (e) {
        console.error('echarts init failed', e);
        return null;
    }
};

export const normalizeOptionForStableRender = (option) => {
    if (!option || typeof option !== 'object') return option;
    if (option.animation !== true) {
        option.animation = false;
        option.animationDuration = 0;
        option.animationDurationUpdate = 0;
        option.animationEasing = 'linear';
        option.animationEasingUpdate = 'linear';
        option.stateAnimation = { duration: 0 };
    }
    return option;
};

export const safeSetOption = (chart, option) => {
    if (!chart || !option) return;
    try {
        const stableOption = normalizeOptionForStableRender(option);
        chart.setOption(stableOption, {
            notMerge: true,
            lazyUpdate: true,
            silent: true
        });
    } catch (e) {
        console.error('echarts setOption failed', e);
    }
};

const chartResizeObserverMap = new WeakMap();

export const disposeChartElement = (element) => {
    if (!element) return;
    const entry = chartResizeObserverMap.get(element);
    if (entry && typeof entry.disconnect === 'function') {
        try { entry.disconnect(); } catch (err) { /* ignore */ }
    }
    chartResizeObserverMap.delete(element);
    try {
        const instance = echarts.getInstanceByDom(element);
        if (instance && !instance.isDisposed()) {
            instance.dispose();
        }
    } catch (err) {
        // Ignore dispose errors on detached nodes.
    }
};

export const bindChartAutoResize = (chart, element) => {
    if (!chart || !element || chartResizeObserverMap.has(element)) return;
    const resizeChart = () => {
        try {
            const liveChart = echarts.getInstanceByDom(element);
            if (liveChart && !liveChart.isDisposed()) {
                liveChart.resize();
            } else {
                const entry = chartResizeObserverMap.get(element);
                if (entry && typeof entry.disconnect === 'function') entry.disconnect();
                chartResizeObserverMap.delete(element);
            }
        } catch (e) {
            // Ignore resize races while the chart is being disposed.
        }
    };
    if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(resizeChart);
        observer.observe(element);
        chartResizeObserverMap.set(element, observer);
        return;
    }
    window.addEventListener('resize', resizeChart);
    chartResizeObserverMap.set(element, {
        disconnect: () => window.removeEventListener('resize', resizeChart)
    });
};

export const shouldRenderChart = (chartId, changedChartIds) => {
    return !Array.isArray(changedChartIds) || changedChartIds.includes(chartId);
};

export const selectChartAlarmData = (moduleJson, alarmData) => {
    const dataKey = moduleJson && moduleJson.attrs && Array.isArray(moduleJson.attrs.dataKey)
        ? moduleJson.attrs.dataKey
        : [];
    return selectDataSourceResponse(alarmData, dataKey[0] && dataKey[0].sourceHost);
};

export function getImgIndex(images, element) {
    if (Array.isArray(images) && element) {
        return images.findIndex(v => v && 'Echart' + v.id === element.getAttribute('id'));
    }
    return -1;
}
