import React, { useEffect, useMemo, useRef } from 'react';
import * as echarts from 'echarts';
import { getLocale, t } from '../i18n';
import { normalizeDetailView, formatDetailValue } from './dataDetailsView';
import { popupPalette } from './popupAppearance';

export default function DataDetailsHistoryChart({ data, target, view: displayView, backgroundColor }) {
    const view = normalizeDetailView(displayView);
    const element = useRef(null);
    const chart = useRef(null);
    const option = useMemo(() => {
        const palette = popupPalette(backgroundColor);
        const axis = palette ? palette.muted : '#9db4ce';
        const border = palette ? palette.border : '#36516b';
        const accent = palette ? palette.accent : '#25d4dc';
        return {
        animation: false,
        backgroundColor: 'transparent',
        color: [accent],
        grid: { left: 58, right: 24, top: 28, bottom: 78, containLabel: true },
        tooltip: { trigger: 'axis', renderMode: 'richText', confine: true, backgroundColor: palette ? palette.surface : '#142238', borderColor: palette ? border : '#45637d', textStyle: { color: palette ? palette.text : '#e3efff', fontSize: view.fontSize },
            valueFormatter: value => value == null ? '—' : String(formatDetailValue(Array.isArray(value) ? value[1] : value, view.decimals)) },
        xAxis: { type: 'time', axisLine: { lineStyle: { color: border } }, axisLabel: { color: axis, fontSize: view.fontSize, hideOverlap: true }, splitLine: { show: false } },
        yAxis: { type: 'value', scale: true, name: data.unit || '', nameTextStyle: { color: axis, fontSize: view.fontSize }, axisLabel: { color: axis, fontSize: view.fontSize }, splitLine: { lineStyle: { color: palette ? border : '#2b4158', type: 'dashed' } } },
        dataZoom: [
            { type: 'inside', filterMode: 'none' },
            { type: 'slider', height: 22, bottom: 18, borderColor: border, backgroundColor: palette ? palette.surface : '#122035', fillerColor: accent + '20', textStyle: { color: axis }, handleStyle: { color: palette ? accent : '#43b7c7' } },
        ],
        series: [{ name: target.name, type: 'line', smooth: false, connectNulls: false, showSymbol: data.samples.length < 80, symbolSize: 5,
            lineStyle: { width: 2 }, areaStyle: { color: accent + '0a' }, data: data.samples.map(sample => [sample.time, sample.value]) }],
        };
    }, [data, target.name, view.decimals, view.fontSize, backgroundColor]);

    useEffect(() => {
        const instance = echarts.init(element.current, null, { renderer: /firefox/i.test(navigator.userAgent || '') ? 'svg' : 'canvas', locale: getLocale().startsWith('zh') ? 'ZH' : 'EN' });
        chart.current = instance;
        const resize = () => instance.resize();
        window.addEventListener('resize', resize);
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
        if (observer) observer.observe(element.current);
        return () => {
            if (observer) observer.disconnect();
            window.removeEventListener('resize', resize);
            chart.current = null;
            instance.dispose();
        };
    }, []);

    useEffect(() => { if (chart.current) chart.current.setOption(option, { notMerge: true, silent: true }); }, [option]);
    return <div ref={element} className="data-details-history-chart" role="img" aria-label={t('dataDetails.history.chartLabel').replace('{name}', target.name)} />;
}
