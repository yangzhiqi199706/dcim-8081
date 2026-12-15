import { t } from '../i18n';
import { capacityLevel, capacityRangeLabel, unknownCapacityColor } from './cabinetAssets';
import { createCsv } from './dataDetailsExport';
import { equipmentCapacityKind } from './assetCapacityAnalysis';

export const chartText = key => t('assetCharts.' + key);
export const isCabinetChart = kind => kind === 'columnCapacity' || kind === 'cabinetRank' || equipmentCapacityKind(kind);
export const chartRowLabel = (kind, row) => {
    if (row.key === 'other') return chartText('other');
    if (row.key === 'unclassified') return chartText('unclassified');
    if (kind === 'assetWarranty') return chartText(row.key);
    if (kind === 'assetStatus') return t('assetCharts.status_' + row.key, row.name);
    return row.name || row.key;
};
export const rankValue = (metric, value) => value == null ? '\u2014' :
    metric === 'rate' ? Number(value.toFixed(1)) + '%' : value + ' U';

export const chartCsv = (kind, rows, scope, checked, data) => {
    const cabinet = isCabinetChart(kind);
    const equipment = equipmentCapacityKind(kind);
    const fields = equipment ? ['total', 'occupied', 'reserved', 'remaining', 'rate'] :
        kind === 'columnCapacity' ? ['total', 'occupied', 'unavailable', 'free', 'reserved', 'disabled', 'rented', 'rate'] :
        kind === 'cabinetRank' ? ['total', 'free', 'longestFree', 'rate'] : ['value'];
    const unit = equipment ? (kind === 'cabinetPower' ? 'kW / %' : 'kg / %') : cabinet ? 'U / %' : chartText('assetsUnit');
    const headers = [kind, ...fields, 'unit', 'dataScope', 'checkedAt', 'coverage'].map(chartText);
    return createCsv(headers, rows.map(row => [
        chartRowLabel(kind, row), ...fields.map(field => field === 'rate' ? rankValue(field, row[field]) : row[field]),
        unit, scope, checked,
        cabinet ? `${row.verifiedCount == null ? data.verifiedCount : row.verifiedCount} / ${row.requestedCount == null ? data.requestedCount : row.requestedCount}` : '',
    ]));
};

const sampleCabinets = [
    { key: 'A-01', name: 'A-01', total: 42, free: 4, longestFree: 2, occupied: 36, unavailable: 2, rate: 90.5, reserved: 2, disabled: 0, rented: 0, valid: true },
    { key: 'A-02', name: 'A-02', total: 42, free: 16, longestFree: 9, occupied: 21, unavailable: 5, rate: 61.9, reserved: 3, disabled: 1, rented: 1, valid: true },
    { key: 'B-01', name: 'B-01', total: 42, free: 23, longestFree: 16, occupied: 17, unavailable: 2, rate: 45.2, reserved: 2, disabled: 0, rented: 0, valid: true },
];

export const sampleChartRows = kind => {
    if (kind === 'cabinetRank') return sampleCabinets;
    if (equipmentCapacityKind(kind)) return sampleCabinets.map((row, index) => {
        const multiplier = kind === 'cabinetPower' ? 1 : 100;
        const occupied = 4 + index, reserved = index;
        return { key: row.key, name: row.name, total: 10 * multiplier, occupied: occupied * multiplier,
            reserved: reserved * multiplier, remaining: (10 - occupied - reserved) * multiplier, rate: (occupied + reserved) * 10, valid: true };
    });
    if (kind === 'assetWarranty') return [['expired', 8], ['dueMonth', 15], ['dueQuarter', 21], ['later', 53], ['unknownDate', 3]]
        .map(([key, value]) => ({ key, value }));
    if (kind === 'assetModel') return ['SR-520', 'SW-48P', 'ST-640', 'SW-24P']
        .map((name, index) => ({ key: name, name, value: 28 - 6 * index }));
    if (kind === 'columnCapacity') return [
        { key: 'A', name: 'A', total: 84, occupied: 57, free: 20, unavailable: 7, rate: 76.2, reserved: 5, disabled: 1, rented: 1, verifiedCount: 2, requestedCount: 2 },
        { ...sampleCabinets[2], key: 'B', name: 'B', verifiedCount: 1, requestedCount: 1 },
    ];
    return (kind === 'assetStatus' ? [['F', 61], ['I', 18], ['W', 9], ['FR', 5]] :
        [['sampleServer', 32], ['sampleSwitch', 22], ['sampleStorage', 14], ['sampleOther', 8]])
        .map(([key, value]) => ({ key, name: key.length < 3 ? key : chartText(key), value }));
};

export const makeAssetCapacityOption = (kind, config, rows, interactive) => {
    const muted = '#aabed3', ink = '#e1eeff';
    const base = {
        animation: false,
        color: config.colors,
        textStyle: { color: ink },
        tooltip: { confine: true, renderMode: 'richText', backgroundColor: '#17283b',
            borderColor: '#4a617b', textStyle: { color: ink } },
    };
    const legend = entries => config.showLegend ? {
        type: 'scroll', data: entries, bottom: 1, textStyle: { color: muted },
        pageTextStyle: { color: muted }, inactiveColor: '#8394a8', selectedMode: false,
    } : undefined;
    const names = rows.map(row => chartRowLabel(kind, row));
    if (kind === 'assetStatus' || kind === 'assetWarranty') {
        const ring = config.variant !== 'pie';
        const total = rows.reduce((sum, row) => sum + row.value, 0);
        const center = ['50%', config.showLegend ? '46%' : '50%'];
        const pieFormatter = item => `${item.name}: ${item.value} (${item.percent}%)`;
        return { ...base, legend: legend(names), tooltip: { ...base.tooltip, trigger: 'item', formatter: pieFormatter },
            graphic: ring ? [{ type: 'text', left: 'center', top: config.showLegend ? '42%' : '46%', silent: true,
                style: { text: `${total}\n${chartText('assetsTotal')}`, textAlign: 'center', lineHeight: 18, fill: ink, fontSize: 13 } }] : undefined,
            series: [{ type: 'pie', radius: ring ? ['42%', '66%'] : '62%', center, stillShowZeroSum: false, cursor: interactive ? 'pointer' : 'default',
                label: { show: config.showLabels, color: ink, formatter: '{b}  {d}%' },
                data: rows.map((row, index) => ({ name: names[index], value: row.value, rowKey: row.key })) }],
        };
    }
    const column = kind === 'columnCapacity', rank = kind === 'cabinetRank', equipment = equipmentCapacityKind(kind);
    const stacked = column || equipment;
    const horizontal = !stacked || config.variant === 'horizontal';
    const fields = equipment ? ['occupied', 'reserved', 'remaining'] : column ? ['occupied', 'unavailable', 'free'] : [rank ? config.metric : 'value'];
    const labels = fields.map(chartText);
    const unit = equipment ? (kind === 'cabinetPower' ? ' kW' : ' kg') : rank && config.metric === 'rate' ? '%' : column || rank ? ' U' : '';
    const valueText = value => value == null ? '\u2014' : Number(value.toFixed(equipment ? 3 : 1)) + unit;
    const categoryAxis = { type: 'category', data: names, inverse: horizontal, axisTick: { show: false },
        axisLabel: { color: muted, interval: 0, hideOverlap: true, width: horizontal ? 115 : 80, overflow: 'truncate' },
        axisLine: { lineStyle: { color: '#3a4f64' } } };
    const valueAxis = { type: 'value', min: equipment && rows.some(row => row.remaining < 0) ? undefined : 0,
        max: unit === '%' ? 100 : undefined, minInterval: equipment ? undefined : 1, splitNumber: 4,
        axisLabel: { color: muted, formatter: '{value}' + unit }, splitLine: { lineStyle: { color: '#2a3c51' } } };
    const tooltip = items => {
        const first = Array.isArray(items) ? items[0] : items;
        const row = first && rows[first.dataIndex];
        if (!row) return '';
        const lines = [chartRowLabel(kind, row), ...fields.map(field => chartText(field) + ': ' + valueText(row[field]))];
        if (column || rank) lines.push(chartText('total') + ': ' + rankValue('free', row.total),
            chartText('rate') + ': ' + rankValue('rate', row.rate));
        if (equipment) lines.push(chartText('total') + ': ' + valueText(row.total), chartText('rate') + ': ' + rankValue('rate', row.rate));
        if (column) lines.push(...['reserved', 'disabled', 'rented'].map(field => chartText(field) + ': ' + rankValue('free', row[field])),
            chartText('coverage') + ': ' + row.verifiedCount + ' / ' + row.requestedCount);
        if (rank) {
            const level = capacityLevel(row.rate, config.thresholds);
            if (level >= 0) lines.push(chartText('level') + ': ' + capacityRangeLabel(config.thresholds, level));
        }
        return lines.join('\n');
    };
    return { ...base, legend: legend(labels), xAxis: horizontal ? valueAxis : categoryAxis, yAxis: horizontal ? categoryAxis : valueAxis,
        grid: { top: 7, bottom: config.showLegend ? 30 : 8, left: 9, right: config.showLabels && horizontal ? 48 : 20, containLabel: true },
        tooltip: { ...base.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: tooltip },
        dataZoom: horizontal && rows.length > 10 ? [{ type: 'inside', yAxisIndex: 0, startValue: 0, endValue: 9,
            zoomOnMouseWheel: false, moveOnMouseWheel: true, moveOnMouseMove: false }] : undefined,
        series: fields.map((field, index) => ({ name: labels[index], type: 'bar', stack: stacked ? 'space' : undefined,
            barMaxWidth: 30, cursor: interactive ? 'pointer' : 'default',
            labelLayout: { hideOverlap: true },
            label: { show: config.showLabels, position: stacked ? 'inside' : 'right', color: ink,
                ...(stacked ? { textBorderColor: '#17283b', textBorderWidth: 2 } : {}),
                formatter: item => {
                    const row = rows[item.dataIndex];
                    return stacked && (!item.value || (row && Math.abs(item.value) < row.total * 0.1)) ? '' : valueText(item.value);
                } },
            data: rows.map(row => ({ value: row[field], rowKey: row.key,
                ...(rank ? { itemStyle: { color: config.capacityColors[capacityLevel(row.rate, config.thresholds)] || unknownCapacityColor } } : {}) })),
        })),
    };
};
