import * as echarts from 'echarts';
import {
    disposeChartElement,
    getImgIndex,
    selectChartAlarmData,
    shouldRenderChart
} from './charts/chartRuntime';
import {
    buildWaterBallOption,
    getWaterBallRatio
} from './charts/waterBallChart';
import { applyChartVisualStyle } from './charts/chartAnimations';
import {
    buildBarAxisOption,
    buildPieLegendOption,
    buildPieSeriesOption,
    getBarDataLabelPosition,
    lineDisplayOptions,
    renderChartByCategory
} from './charts/chartCategoryOptions';

export {
    applyChartVisualStyle,
    buildBarAxisOption,
    buildPieLegendOption,
    buildPieSeriesOption,
    buildWaterBallOption,
    disposeChartElement,
    getBarDataLabelPosition,
    lineDisplayOptions,
    getWaterBallRatio,
    selectChartAlarmData,
    shouldRenderChart
};

let pendingDefaultChartTimer = null;

function echart(images, selectedId, alarmData, options = {}) {
    const changedChartIds = options.changedChartIds;
    const delay = typeof options.delay === 'number' ? options.delay : 1000;
    const root = options.container && typeof options.container.querySelectorAll === 'function'
        ? options.container
        : document;
    if (!Array.isArray(changedChartIds) && pendingDefaultChartTimer !== null) {
        clearTimeout(pendingDefaultChartTimer);
        pendingDefaultChartTimer = null;
    }
    const timerId = setTimeout(() => {
        if (timerId === pendingDefaultChartTimer) pendingDefaultChartTimer = null;
        if (!root || typeof root.querySelectorAll !== 'function') return;
        const chartlist = root.querySelectorAll('.chart');
        if (!chartlist || chartlist.length === 0) return;
        for (let i = 0; i < chartlist.length; i++) {
            try {
                const element = chartlist[i];
                if (!element || element.isConnected === false) continue;
                const findimg = getImgIndex(images, element);
                if (findimg > -1 && images[findimg] && images[findimg].id) {
                    if (!shouldRenderChart(images[findimg].id, changedChartIds)) continue;
                    const moduleJson = images[findimg].moduleJson;
                    const firstChild = moduleJson && Array.isArray(moduleJson.children) ? moduleJson.children[0] : null;
                    if (!firstChild || !firstChild.attrs) continue;
                    const chartInfo = firstChild.attrs;
                    if (chartInfo.connection) {
                        const instance = echarts.getInstanceByDom(element);
                        if (instance) instance.clear();
                        continue;
                    }
                    renderChartByCategory(element, chartInfo, moduleJson, alarmData);
                }
            } catch (chartErr) {
                console.error('render chart failed', chartErr);
            }
        }
    }, delay);
    if (!Array.isArray(changedChartIds)) {
        pendingDefaultChartTimer = timerId;
    }
    return () => {
        clearTimeout(timerId);
        if (timerId === pendingDefaultChartTimer) pendingDefaultChartTimer = null;
    };
}

export default echart;
