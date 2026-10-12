import React, { useEffect, useMemo, useRef } from 'react';
import * as echarts from 'echarts';
import { getLocale, t } from '../i18n';
import { normalizeDetailView, formatDetailValue } from './dataDetailsView';

export default function DataDetailsHistoryChart({ data, target, view: displayView }) {
    const view = normalizeDetailView(displayView);
    const element = useRef(null);
    const chart = useRef(null);
    const option = useMemo(() => ({
        animation: false,
        backgroundColor: 'transparent',
        color: ['#25d4dc'],
        grid: { left: 58, right: 24, top: 28, bottom: 78, containLabel: true },
        tooltip: { trigger: 'axis', renderMode: 'richText', confine: true, backgroundColor: '#142238', borderColor: '#45637d', textStyle: { color: '#e3efff', fontSize: view.fontSize },
            valueFormatter: value => value == null ? '—' : String(formatDetailValue(Array.isArray(value) ? value[1] : value, view.decimals)) },
        xAxis: { type: 'time', axisLine: { lineStyle: { color: '#36516b' } }, axisLabel: { color: '#9db4ce', fontSize: view.fontSize, hideOverlap: true }, splitLine: { show: false } },
        yAxis: { type: 'value', scale: true, name: data.unit || '', nameTextStyle: { color: '#9db4ce', fontSize: view.fontSize }, axisLabel: { color: '#9db4ce', fontSize: view.fontSize }, splitLine: { lineStyle: { color: '#2b4158', type: 'dashed' } } },
        dataZoom: [
            { type: 'inside', filterMode: 'none' },
            { type: 'slider', height: 22, bottom: 18, borderColor: '#36516b', backgroundColor: '#122035', fillerColor: '#25d4dc20', textStyle: { color: '#9db4ce' }, handleStyle: { color: '#43b7c7' } },
        ],
        series: [{ name: target.name, type: 'line', smooth: false, connectNulls: false, showSymbol: data.samples.length < 80, symbolSize: 5,
            lineStyle: { width: 2 }, areaStyle: { color: '#25d4dc0a' }, data: data.samples.map(sample => [sample.time, sample.value]) }],
    }), [data, target.name, view.decimals, view.fontSize]);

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
