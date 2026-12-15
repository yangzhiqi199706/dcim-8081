import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { t } from '../i18n';
import { aggregateDoorStats, DOOR_STATS_CHART_TYPES, normalizeDoorStatsConfig } from './doorAttendance';
import { readDoorStatsRecords } from './doorAttendanceApi';
import { attendanceText, useAttendanceSession } from './DoorAttendanceControl';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import './DoorAttendance.css';

const doorText = key => t('doorAccess.' + key);

const DESIGN_STATS = {
    timeline: [
        { label: '08:00', pass: 8, fail: 0, doorOpen: 9 },
        { label: '09:00', pass: 16, fail: 1, doorOpen: 18 },
        { label: '10:00', pass: 14, fail: 1, doorOpen: 15 },
        { label: '11:00', pass: 11, fail: 0, doorOpen: 12 },
        { label: '14:00', pass: 15, fail: 2, doorOpen: 17 },
        { label: '16:00', pass: 12, fail: 0, doorOpen: 13 },
    ],
    methodBreakdown: [
        { key: 'face', count: 143 },
        { key: 'button', count: 70 },
        { key: 'card', count: 61 },
        { key: 'other', count: 12 },
    ],
    topPeople: [
        { name: 'User A', count: 18, failCount: 0 },
        { name: 'User B', count: 14, failCount: 1 },
        { name: 'User C', count: 11, failCount: 0 },
        { name: 'User D', count: 8, failCount: 0 },
    ],
    summary: { totalAccess: 76, passCount: 72, failCount: 4, alertCount: 4, doorOpenCount: 84, passRate: 94.7 },
};

function buildChartOption(chartType, stats) {
    const textStyle = { color: '#b7cde1', fontSize: 11 };
    const axisLine = { lineStyle: { color: '#2b4764' } };
    const splitLine = { lineStyle: { color: 'rgba(43, 71, 100, 0.45)', type: 'dashed' } };

    if (chartType === 'methods') {
        const data = (stats.methodBreakdown || []).map(item => ({
            name: attendanceText('method_' + item.key),
            value: item.count,
        }));
        return {
            animation: false,
            color: ['#53c8ff', '#45e0a8', '#a98cff', '#ffb85c', '#ff6b72', '#7d9ab8'],
            tooltip: { trigger: 'item', backgroundColor: '#132235', borderColor: '#2c4a68', textStyle: { color: '#e3edf8' } },
            legend: { orient: 'vertical', right: 8, top: 'middle', textStyle },
            series: [{
                type: 'pie',
                radius: ['46%', '74%'],
                center: ['36%', '52%'],
                avoidLabelOverlap: true,
                label: { show: false },
                itemStyle: { borderColor: '#142437', borderWidth: 2 },
                data: data.length ? data : [{ name: attendanceText('empty'), value: 0 }],
            }],
        };
    }

    if (chartType === 'topPeople') {
        const items = (stats.topPeople || []).slice(0, 6).reverse();
        return {
            animation: false,
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#132235', borderColor: '#2c4a68', textStyle: { color: '#e3edf8' } },
            grid: { left: 74, right: 20, top: 14, bottom: 22 },
            xAxis: { type: 'value', axisLabel: textStyle, splitLine },
            yAxis: { type: 'category', data: items.map(i => i.name), axisLabel: textStyle, axisLine },
            series: [
                {
                    name: doorText('todayPassed'),
                    type: 'bar',
                    stack: 'total',
                    barMaxWidth: 16,
                    itemStyle: { color: '#45e0a8', borderRadius: [0, 3, 3, 0] },
                    data: items.map(i => Math.max(0, i.count - (i.failCount || 0))),
                },
                {
                    name: doorText('todayFailed'),
                    type: 'bar',
                    stack: 'total',
                    barMaxWidth: 16,
                    itemStyle: { color: '#ffb85c', borderRadius: [0, 3, 3, 0] },
                    data: items.map(i => i.failCount || 0),
                },
            ],
        };
    }

    // Default: trend
    const tl = stats.timeline || [];
    return {
        animation: false,
        tooltip: { trigger: 'axis', backgroundColor: '#132235', borderColor: '#2c4a68', textStyle: { color: '#e3edf8' } },
        legend: { top: 2, right: 10, itemWidth: 10, itemHeight: 8, textStyle },
        grid: { left: 36, right: 16, top: 30, bottom: 26 },
        xAxis: { type: 'category', data: tl.map(b => b.label), axisLabel: textStyle, axisLine },
        yAxis: { type: 'value', minInterval: 1, axisLabel: textStyle, splitLine },
        series: [
            {
                name: doorText('todayPassed'),
                type: 'bar',
                stack: 'access',
                barMaxWidth: 14,
                itemStyle: { color: '#45e0a8', borderRadius: [2, 2, 0, 0] },
                data: tl.map(b => b.pass),
            },
            {
                name: doorText('todayFailed'),
                type: 'bar',
                stack: 'access',
                barMaxWidth: 14,
                itemStyle: { color: '#ffb85c', borderRadius: [2, 2, 0, 0] },
                data: tl.map(b => b.fail),
            },
            {
                name: doorText('doorOpenCount'),
                type: 'line',
                smooth: true,
                symbolSize: 4,
                lineStyle: { color: '#53c8ff', width: 2 },
                itemStyle: { color: '#53c8ff' },
                data: tl.map(b => b.doorOpen),
            },
        ],
    };
}

function StatsShell({ config, width, height, designMode, stats, activeType, onSelectType, message }) {
    const hostRef = useRef(null);
    const chartRef = useRef(null);

    useEffect(() => {
        const el = hostRef.current;
        if (message) {
            if (chartRef.current && !chartRef.current.isDisposed()) {
                chartRef.current.dispose();
                chartRef.current = null;
            }
            return undefined;
        }
        if (!el) return undefined;
        let instance = echarts.getInstanceByDom(el);
        if (!instance) {
            instance = echarts.init(el, null, { renderer: 'canvas' });
        }
        chartRef.current = instance;
        instance.setOption(buildChartOption(activeType, stats), { notMerge: true, silent: true });
        instance.resize();

        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
            if (chartRef.current && !chartRef.current.isDisposed()) {
                chartRef.current.resize();
            }
        });
        if (observer) observer.observe(el);
        return () => {
            if (observer) observer.disconnect();
        };
    }, [activeType, stats, width, height, message]);

    useEffect(() => () => {
        if (chartRef.current && !chartRef.current.isDisposed()) {
            chartRef.current.dispose();
            chartRef.current = null;
        }
    }, []);

    const summary = stats.summary || { totalAccess: 0, passRate: 100, failCount: 0 };

    return (
        <section
            className={`door-stats-widget appearance-${config.appearance}`}
            aria-label={config.title || doorText('statsTitle')}
            style={{ width, height }}
        >
            <header>
                <strong>{config.title || doorText('statsTitle')}</strong>
                <div className="door-stats-tabs">
                    {DOOR_STATS_CHART_TYPES.map(kind => (
                        <button
                            key={kind}
                            type="button"
                            aria-pressed={activeType === kind}
                            disabled={designMode}
                            onClick={() => onSelectType && onSelectType(kind)}
                        >
                            {doorText('chart_' + kind)}
                        </button>
                    ))}
                </div>
            </header>

            <div className="door-stats-kpis">
                <div className="door-stats-kpi">
                    <span>{doorText('totalAccess')}</span>
                    <strong>{summary.totalAccess}</strong>
                </div>
                <div className="door-stats-kpi ok">
                    <span>{doorText('passRate')}</span>
                    <strong>{summary.passRate}%</strong>
                </div>
                <div className={`door-stats-kpi ${summary.failCount > 0 ? 'warn' : ''}`}>
                    <span>{doorText('failedAndAlerts')}</span>
                    <strong>{summary.failCount}</strong>
                </div>
            </div>

            {message ? (
                <p role="status" style={{ textAlign: 'center', color: 'var(--attendance-muted)', margin: '28px 0' }}>
                    {message}
                </p>
            ) : (
                <div ref={hostRef} className="door-stats-chart-host" />
            )}
        </section>
    );
}

function RuntimeDoorStatsChart({ config, width, height }) {
    const token = useAttendanceSession();
    const [activeType, setActiveType] = useState(config.chartType);
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const deviceIdsKey = config.devices.map(d => d.id).join(',');

    useEffect(() => { setActiveType(config.chartType); }, [config.chartType]);

    useEffect(() => {
        if (!token || !config.devices.length) return undefined;
        let stopped = false;
        let timer;
        let unsubscribeResume = null;
        const controller = new AbortController();
        const clearResume = () => {
            if (unsubscribeResume) {
                unsubscribeResume();
                unsubscribeResume = null;
            }
        };

        const load = async () => {
            try {
                const list = await readDoorStatsRecords({
                    deviceIds: config.devices.map(d => d.id),
                    range: config.range,
                    autoSyncHik: config.autoSyncHik,
                    syncGapSec: config.refresh || 5,
                    token,
                    signal: controller.signal,
                });
                if (!stopped) {
                    setRows(list);
                    setError('');
                    setLoading(false);
                }
            } catch (err) {
                if (!stopped) {
                    setError((err && err.message) || 'failed');
                    setLoading(false);
                }
            } finally {
                if (!stopped && config.refresh) {
                    timer = setTimeout(() => {
                        if (stopped) return;
                        if (!isFrameActive()) {
                            clearResume();
                            unsubscribeResume = subscribeFrameActivity((active) => {
                                if (!stopped && active) {
                                    clearResume();
                                    void load();
                                }
                            });
                            return;
                        }
                        void load();
                    }, config.refresh * 1000);
                }
            }
        };

        void load();
        return () => {
            stopped = true;
            controller.abort();
            clearTimeout(timer);
            clearResume();
        };
    }, [token, deviceIdsKey, config.range, config.refresh]); // eslint-disable-line react-hooks/exhaustive-deps

    const stats = useMemo(() => aggregateDoorStats(rows, config.range), [rows, config.range]);
    const message = !token
        ? attendanceText('auth')
        : !config.devices.length
            ? attendanceText('unbound')
            : (loading ? attendanceText('loading') : (error ? attendanceText(error === 'denied' ? 'denied' : 'failed') : ''));

    return (
        <StatsShell
            config={config}
            width={width}
            height={height}
            stats={stats}
            activeType={activeType}
            onSelectType={setActiveType}
            message={message}
        />
    );
}

export default function DoorStatsChartControl({ config: input, designMode = false, width, height }) {
    const config = normalizeDoorStatsConfig(input);
    if (designMode) {
        return (
            <StatsShell
                config={config}
                width={width}
                height={height}
                designMode
                stats={DESIGN_STATS}
                activeType={config.chartType}
                message=""
            />
        );
    }
    return <RuntimeDoorStatsChart key={JSON.stringify(config)} config={config} width={width} height={height} />;
}
