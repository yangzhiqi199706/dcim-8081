import {
    V6_INDUSTRIAL_WIDGET_CLASSES,
    cloneSpatialZonePin,
    collectV6IndustrialWidgetBindings,
    duplicateSpatialZonePinInConfig,
    moveSpatialZonePin,
    normalizeComboBarLineConfig,
    normalizeDualArcGaugeConfig,
    normalizeEnvRadarCardConfig,
    normalizeSpatialZoneMapConfig,
    resolveV6IndustrialWidgetPreview,
} from './industrialWidgetsV6';
import {
    INDUSTRIAL_WIDGET_CLASSES,
    INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES,
} from './industrialWidgets';
import { applyBatchDeviceBinding, collectTemplateBindTargets } from './dataEnhancements';
import { applyChartVisualStyle } from './SetChart';

describe('industrialWidgetsV6', () => {
    test('registers all 4 V6 classes in INDUSTRIAL_WIDGET_CLASSES and interactive sets', () => {
        V6_INDUSTRIAL_WIDGET_CLASSES.forEach((cls) => {
            expect(INDUSTRIAL_WIDGET_CLASSES).toContain(cls);
        });
        expect(INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES.has('comboBarLine')).toBe(true);
        expect(INTERACTIVE_INDUSTRIAL_WIDGET_CLASSES.has('spatialZoneMap')).toBe(true);
    });

    test('dualArcGauge aggregates values and only raises activeAlarm on DCIM live alarm', () => {
        const dkT1 = { key: '101', name: 'Temp1' };
        const dkT2 = { key: '102', name: 'Temp2' };
        const dkH1 = { key: '101', name: 'Hum1' };
        const shape = {
            id: 'dag_1',
            moduleJson: {
                children: [{ className: 'dualArcGauge', attrs: {} }],
                attrs: {
                    dualArcGauge: {
                        left: { label: 'Temp', dataKeys: [dkT1, dkT2], aggregateMode: 'avg', decimals: 1 },
                        right: { label: 'Hum', dataKey: dkH1, decimals: 1 },
                    },
                },
            },
        };
        const values = { '101::Temp1': '32.0', '102::Temp2': '34.0', '101::Hum1': '88.0' };
        const readVal = (b) => values[`${b.key}::${b.name}`];

        // Even high numeric values must NOT fake alarms without DCIM GetAlarmListKey entries
        const s1 = JSON.parse(JSON.stringify(shape));
        resolveV6IndustrialWidgetPreview('dualArcGauge', s1, s1.moduleJson.attrs, [], readVal, readVal, { data: [] });
        expect(s1.moduleJson.attrs.dualArcGauge.left.value).toBeCloseTo(33.0, 1);
        expect(s1.moduleJson.attrs.dualArcGauge.left.activeAlarm).toBe(false);
        expect(s1.moduleJson.attrs.dualArcGauge.right.activeAlarm).toBe(false);

        // Matching DCIM live alarm activates ONLY the affected dial
        const s2 = JSON.parse(JSON.stringify(shape));
        resolveV6IndustrialWidgetPreview('dualArcGauge', s2, s2.moduleJson.attrs, [], readVal, readVal, {
            data: [{ DevId: '101', AlarmName: 'Temp1' }],
        });
        expect(s2.moduleJson.attrs.dualArcGauge.left.activeAlarm).toBe(true);
        expect(s2.moduleJson.attrs.dualArcGauge.right.activeAlarm).toBe(false);
    });

    test('comboBarLine resolves dual-axis values and DCIM-only alarms', () => {
        const shape = {
            id: 'cbl_1',
            moduleJson: {
                children: [{ className: 'comboBarLine', attrs: {} }],
                attrs: {
                    comboBarLine: {
                        items: [
                            { id: 'i1', zone: 'Main', label: 'M1#', barDataKey: { key: '1', name: 'Temp' }, lineDataKey: { key: '1', name: 'Hum' } },
                            { id: 'i2', zone: 'Battery', label: 'B1#', barDataKey: { key: '2', name: 'Temp' }, lineDataKey: { key: '2', name: 'Hum' } },
                        ],
                    },
                },
            },
        };
        const vals = { '1::Temp': '29.5', '1::Hum': '42.0', '2::Temp': '23.4', '2::Hum': '44.0' };
        const readVal = (b) => vals[`${b.key}::${b.name}`];

        const s1 = JSON.parse(JSON.stringify(shape));
        resolveV6IndustrialWidgetPreview('comboBarLine', s1, s1.moduleJson.attrs, [], readVal, readVal, { data: [] });
        expect(s1.moduleJson.attrs.comboBarLine.items[0].activeAlarm).toBe(false);

        const s2 = JSON.parse(JSON.stringify(shape));
        resolveV6IndustrialWidgetPreview('comboBarLine', s2, s2.moduleJson.attrs, [], readVal, readVal, {
            data: [{ DevId: '1', AlarmName: 'Temp' }],
        });
        expect(s2.moduleJson.attrs.comboBarLine.items[0].activeAlarm).toBe(true);
        expect(s2.moduleJson.attrs.comboBarLine.items[0].barValue).toBeCloseTo(29.5, 1);
        expect(s2.moduleJson.attrs.comboBarLine.items[1].activeAlarm).toBe(false);
    });

    test('envRadarCard drops axis score only on DCIM live alarm', () => {
        const s = {
            id: 'rad_1',
            moduleJson: {
                children: [{ className: 'envRadarCard', attrs: {} }],
                attrs: {
                    envRadarCard: {
                        axes: [
                            { id: 'a1', label: 'Main Temp', score: 95, alarmScore: 42, dataKey: { key: '5', name: 'Temp' } },
                            { id: 'a2', label: 'Safety', score: 98, alarmScore: 35, dataKey: { key: '6', name: 'Leak' } },
                            { id: 'a3', label: 'Humidity', score: 92, alarmScore: 50, dataKey: null },
                        ],
                    },
                },
            },
        };
        resolveV6IndustrialWidgetPreview('envRadarCard', s, s.moduleJson.attrs, [], () => '0', () => '0', {
            data: [{ DevId: '6', AlarmName: 'Leak' }],
        });
        expect(s.moduleJson.attrs.envRadarCard.axes[0].activeAlarm).toBe(false);
        expect(s.moduleJson.attrs.envRadarCard.axes[0].score).toBe(95);
        expect(s.moduleJson.attrs.envRadarCard.axes[1].activeAlarm).toBe(true);
        expect(s.moduleJson.attrs.envRadarCard.axes[1].score).toBe(35);
    });

    test('spatialZoneMap formats pin valueTemplate and tracks DCIM live alarms', () => {
        const s = {
            id: 'sp_1',
            moduleJson: {
                children: [{ className: 'spatialZoneMap', attrs: {} }],
                attrs: {
                    spatialZoneMap: {
                        pins: [
                            {
                                id: 'p1',
                                zone: 'Main',
                                title: 'Main Env',
                                valueTemplate: 'T {0} / H {1}',
                                metrics: [
                                    { id: 'm1', dataKey: { key: '9', name: 'Temp' }, unit: 'C', decimals: 1 },
                                    { id: 'm2', dataKey: { key: '9', name: 'Hum' }, unit: '%', decimals: 1 },
                                ],
                            },
                        ],
                    },
                },
            },
        };
        const readVal = (b) => (b.name === 'Temp' ? '22.7' : '45.8');
        resolveV6IndustrialWidgetPreview('spatialZoneMap', s, s.moduleJson.attrs, [], readVal, readVal, { data: [] });
        expect(s.moduleJson.attrs.spatialZoneMap.pins[0].displayValue).toBe('T 22.7 C / H 45.8%');
        expect(s.moduleJson.attrs.spatialZoneMap.pins[0].activeAlarm).toBe(false);
        expect(collectV6IndustrialWidgetBindings(s.moduleJson.children[0], s.moduleJson.attrs)).toHaveLength(2);
    });

    test('spatialZoneMap supports multi-point aggregation per metric and auto-appends extra bound metrics', () => {
        const s = {
            id: 'sp_agg',
            moduleJson: {
                children: [{ className: 'spatialZoneMap', attrs: {} }],
                attrs: {
                    spatialZoneMap: {
                        pins: [
                            {
                                id: 'p_main',
                                zone: 'Main',
                                title: 'Main 8xK2J',
                                valueTemplate: 'Avg {0}',
                                metrics: [
                                    {
                                        id: 'm_temp',
                                        dataKeys: [
                                            { key: '11', name: 'Temp' },
                                            { key: '12', name: 'Temp' },
                                        ],
                                        aggregateMode: 'avg',
                                        unit: 'C',
                                        decimals: 1,
                                    },
                                    {
                                        id: 'm_hum',
                                        dataKey: { key: '11', name: 'Hum' },
                                        unit: '%',
                                        decimals: 1,
                                    },
                                ],
                            },
                        ],
                    },
                },
            },
        };
        const vals = { '11::Temp': '22.0', '12::Temp': '24.0', '11::Hum': '46.2' };
        const readVal = (b) => vals[`${b.key}::${b.name}`];
        resolveV6IndustrialWidgetPreview('spatialZoneMap', s, s.moduleJson.attrs, [], readVal, readVal, {
            data: [{ DevId: '12', AlarmName: 'Temp' }],
        });
        expect(s.moduleJson.attrs.spatialZoneMap.pins[0].displayValue).toBe('Avg 23.0 C \u00b7 46.2%');
        expect(s.moduleJson.attrs.spatialZoneMap.pins[0].activeAlarm).toBe(true);
        expect(collectV6IndustrialWidgetBindings(s.moduleJson.children[0], s.moduleJson.attrs)).toHaveLength(3);
    });

    test('moveSpatialZonePin and duplicateSpatialZonePinInConfig clamp coordinates and deep-clone metrics', () => {
        const base = normalizeSpatialZoneMapConfig({
            pins: [
                {
                    id: 'p_orig',
                    zone: 'Main',
                    zoneColor: '#47DCFF',
                    title: 'Rack A',
                    xPercent: 50,
                    yPercent: 40,
                    valueTemplate: '{0} / {1}',
                    metrics: [
                        { id: 'm1', templatePoint: 'Temp', dataKey: { key: '10', name: 'Temp' }, unit: 'C', decimals: 1 },
                    ],
                },
            ],
        });

        const moved = moveSpatialZonePin(base, 'p_orig', 99.8, 1.2);
        expect(moved.pins[0].xPercent).toBe(96);
        expect(moved.pins[0].yPercent).toBe(6);

        const movedMid = moveSpatialZonePin(base, 'p_orig', 33.3, 61.7);
        expect(movedMid.pins[0].xPercent).toBe(33.5);
        expect(movedMid.pins[0].yPercent).toBe(61.5);

        const dup = duplicateSpatialZonePinInConfig(base, 0);
        expect(dup.pins).toHaveLength(2);
        expect(dup.pins[1].id).not.toBe('p_orig');
        expect(dup.pins[1].title).toBe('Rack A (2)');
        expect(dup.pins[1].xPercent).toBe(54);
        expect(dup.pins[1].yPercent).toBe(44);
        expect(dup.pins[1].metrics[0].id).not.toBe('m1');
        expect(dup.pins[1].metrics[0].dataKey).toEqual({ key: '10', name: 'Temp' });
        expect(dup.pins[1].metrics[0].dataKey).not.toBe(base.pins[0].metrics[0].dataKey);

        const altDrop = cloneSpatialZonePin(base.pins[0], dup.pins, { xPercent: 72.4, yPercent: 28.6 });
        expect(altDrop.title).toBe('Rack A (3)');
        expect(altDrop.xPercent).toBe(72.5);
        expect(altDrop.yPercent).toBe(28.5);
    });

    test('batch device binding matches templatePoints across V6 widgets', () => {
        const shapes = [
            {
                id: 'cbl_batch',
                moduleJson: {
                    children: [{ className: 'comboBarLine', attrs: {} }],
                    attrs: {
                        comboBarLine: normalizeComboBarLineConfig({
                            items: [{ id: 'c1', zone: 'Main', label: 'M1#', barTemplatePoint: 'Temp', lineTemplatePoint: 'Hum' }],
                        }),
                    },
                },
            },
            {
                id: 'dag_batch',
                moduleJson: {
                    children: [{ className: 'dualArcGauge', attrs: {} }],
                    attrs: {
                        dualArcGauge: normalizeDualArcGaugeConfig({
                            left: { templatePoint: 'Temp' },
                            right: { templatePoint: 'Hum' },
                        }),
                    },
                },
            },
            {
                id: 'rad_batch',
                moduleJson: {
                    children: [{ className: 'envRadarCard', attrs: {} }],
                    attrs: {
                        envRadarCard: normalizeEnvRadarCardConfig({
                            axes: [
                                { id: 'a1', label: 'T', templatePoint: 'Temp' },
                                { id: 'a2', label: 'H', templatePoint: 'Hum' },
                                { id: 'a3', label: 'S', templatePoint: '' },
                            ],
                        }),
                    },
                },
            },
            {
                id: 'sp_batch',
                moduleJson: {
                    children: [{ className: 'spatialZoneMap', attrs: {} }],
                    attrs: {
                        spatialZoneMap: normalizeSpatialZoneMapConfig({
                            pins: [{ id: 'p1', zone: 'Main', title: 'P1', metrics: [{ id: 'm1', templatePoint: 'Temp' }] }],
                        }),
                    },
                },
            },
        ];

        const targets = collectTemplateBindTargets(shapes);
        expect(targets.length).toBeGreaterThanOrEqual(4);

        const res = applyBatchDeviceBinding(
            shapes,
            { id: '77', DeviceName: 'K2J-1', LinkMode: '1' },
            [{ name: 'Temp', cmdtype: 'A1' }, { name: 'Hum', cmdtype: 'A1' }],
        );
        expect(res.matchedCount).toBe(7);
        expect(res.unmatchedCount).toBe(0);
    });

    test('SetChart preserves multi-series grouped bar without shape overlay collapse', () => {
        const option = {
            xAxis: { type: 'category', data: ['HEX', 'Pump'] },
            yAxis: { type: 'value' },
            series: [
                { name: 'Supply', type: 'bar', data: [18.6, 19.1] },
                { name: 'Return', type: 'bar', data: [23.2, 23.5] },
            ],
        };
        const styled = applyChartVisualStyle(option, { cat: 'bar', chartStyle: 'aurora', chartBarStyle: 'gradient' });
        const barSeries = styled.series.filter((s) => s.type === 'bar');
        expect(barSeries).toHaveLength(2);
        expect(barSeries[0].itemStyle.opacity).not.toBe(0);
        expect(barSeries[1].itemStyle.opacity).not.toBe(0);
    });

    test('dualArcGauge and comboBarLine show -- when bound points have no live reading', () => {
        const gauge = {
            id: 'dag_offline',
            moduleJson: {
                children: [{ className: 'dualArcGauge', attrs: {} }],
                attrs: {
                    dualArcGauge: {
                        left: { label: 'Temp', dataKey: { key: '1', name: 'Temp' }, min: 10, max: 40, decimals: 1 },
                        right: { label: 'Hum', dataKey: { key: '1', name: 'Hum' }, min: 0, max: 100, decimals: 1 },
                    },
                },
            },
        };
        resolveV6IndustrialWidgetPreview('dualArcGauge', gauge, gauge.moduleJson.attrs, [], () => null, () => null, { data: [] });
        expect(gauge.moduleJson.attrs.dualArcGauge.left.displayValue).toBe('--');
        expect(gauge.moduleJson.attrs.dualArcGauge.right.displayValue).toBe('--');

        const combo = {
            id: 'cbl_offline',
            moduleJson: {
                children: [{ className: 'comboBarLine', attrs: {} }],
                attrs: {
                    comboBarLine: {
                        items: [
                            { id: 'i1', zone: 'Main', label: 'M1', barDataKey: { key: '2', name: 'T' }, lineDataKey: { key: '2', name: 'H' } },
                        ],
                    },
                },
            },
        };
        resolveV6IndustrialWidgetPreview('comboBarLine', combo, combo.moduleJson.attrs, [], () => null, () => null, { data: [] });
        expect(combo.moduleJson.attrs.comboBarLine.items[0].barDisplayValue).toBe('--');
        expect(combo.moduleJson.attrs.comboBarLine.items[0].lineDisplayValue).toBe('--');
    });
});
