import {
    V5_INDUSTRIAL_WIDGET_CLASSES,
    aggregateAlarmSummary,
    collectIndustrialWidgetBindings,
    isIndustrialWidgetClass,
    normalizeAlarmSummaryBarConfig,
    normalizeEnvSensorStripConfig,
    normalizeLeakDetectorBarConfig,
    normalizeNavBarConfig,
    normalizePueGaugeCardConfig,
    normalizeTrendKpiCardConfig,
    resolveIndustrialWidgetPreview,
} from './industrialWidgets';
import {
    applyBatchDeviceBinding,
    collectTemplateBindTargets,
    replaceShapesDeviceIds,
} from './dataEnhancements';
import BasicComponents from './Data/BasicComponents.json';
import PreviewDeal from './PreviewDeal';

describe('Industrial Widgets V5 (AI-Native)', () => {
    test('all 6 V5 classes are registered in industrialWidgets and BasicComponents.json', () => {
        expect(V5_INDUSTRIAL_WIDGET_CLASSES).toEqual([
            'navBar',
            'alarmSummaryBar',
            'pueGaugeCard',
            'envSensorStrip',
            'leakDetectorBar',
            'trendKpiCard',
        ]);
        V5_INDUSTRIAL_WIDGET_CLASSES.forEach((cls) => {
            expect(isIndustrialWidgetClass(cls)).toBe(true);
            const found = BasicComponents.find((item) => (
                item && item.moduleJson && Array.isArray(item.moduleJson.children)
                && item.moduleJson.children[0] && item.moduleJson.children[0].className === cls
            ));
            expect(found).toBeTruthy();
        });
    });

    test('normalizers return safe defaults on empty/invalid inputs', () => {
        expect(normalizeNavBarConfig(null).items.length).toBeGreaterThanOrEqual(5);
        expect(normalizeAlarmSummaryBarConfig(undefined).showStatusPill).toBe(true);
        expect(normalizePueGaugeCardConfig({}).pueValue).toBeCloseTo(1.28, 2);
        expect(normalizeEnvSensorStripConfig({}).zones.length).toBe(4);
        expect(normalizeLeakDetectorBarConfig({}).totalLength).toBe(50);
        expect(normalizeTrendKpiCardConfig({}).series.length).toBeGreaterThanOrEqual(6);
    });

    test('alarmSummaryBar aggregates live alarm levels and respects filters', () => {
        const alarmRows = [
            { DevId: '10', DeviceName: 'UPS-A', AlarmLevel: 5, TypeName: 'Mains Fail' },
            { DevId: '10', DeviceName: 'UPS-A', AlarmLevel: 4, TypeName: 'Battery Low' },
            { DevId: '20', DeviceName: 'AC-01', AlarmLevel: 3, TypeName: 'High Temp' },
            { DevId: '20', DeviceName: 'AC-01', AlarmLevel: 2, TypeName: 'Filter Dirty' },
        ];
        expect(aggregateAlarmSummary(alarmRows)).toEqual({ severe: 2, major: 1, minor: 1, total: 4 });
        expect(aggregateAlarmSummary(alarmRows, { deviceFilter: 'AC-01' })).toEqual({ severe: 0, major: 1, minor: 1, total: 2 });

        const shape = {
            id: 'alarm-bar-1',
            moduleJson: {
                attrs: { alarmSummaryBar: { deviceFilter: 'UPS-A' } },
                children: [{ className: 'alarmSummaryBar', attrs: { width: 520, height: 44 } }],
            },
        };
        const resolved = resolveIndustrialWidgetPreview(shape, () => null, () => null, { data: alarmRows });
        expect(resolved.moduleJson.attrs.alarmSummaryBar.liveResolved).toBe(true);
        expect(resolved.moduleJson.attrs.alarmSummaryBar.liveSevere).toBe(2);
        expect(resolved.moduleJson.attrs.alarmSummaryBar.liveTotal).toBe(2);

        const scopedShape = {
            id: 'alarm-bar-scoped',
            moduleJson: {
                attrs: {
                    alarmListFilter: { enabled: true, deviceIds: ['1'] },
                    alarmSummaryBar: { title: 'Device Alarms' },
                },
                children: [{ className: 'alarmSummaryBar', attrs: { width: 520, height: 44 } }],
            },
        };
        const resolvedScopedEmpty = resolveIndustrialWidgetPreview(scopedShape, () => null, () => null, {
            data: [
                { DevId: '10', DeviceName: 'UPS-A', AlarmLevel: 3 },
                { DevId: '11', DeviceName: 'AC-11', AlarmLevel: 1 },
            ],
        });
        expect(resolvedScopedEmpty.moduleJson.attrs.alarmSummaryBar.liveTotal).toBe(0);

        const resolvedScopedHit = resolveIndustrialWidgetPreview(scopedShape, () => null, () => null, {
            data: [
                { DevId: '1', DeviceName: 'AC-01', AlarmLevel: 3 },
                { DevId: '11', DeviceName: 'AC-11', AlarmLevel: 5 },
            ],
        });
        expect(resolvedScopedHit.moduleJson.attrs.alarmSummaryBar.liveMajor).toBe(1);
        expect(resolvedScopedHit.moduleJson.attrs.alarmSummaryBar.liveSevere).toBe(0);
        expect(resolvedScopedHit.moduleJson.attrs.alarmSummaryBar.liveTotal).toBe(1);

        const bound = applyBatchDeviceBinding([
            {
                id: 'alarm-bar-batch',
                moduleJson: {
                    attrs: { alarmSummaryBar: { title: 'Device Alarms' } },
                    children: [{ className: 'alarmSummaryBar', attrs: { width: 520, height: 44 } }],
                },
            },
        ], { id: '7', name: 'AC-07' }, [], { bindAlarmScope: true });
        expect(bound.shapes[0].moduleJson.attrs.alarmListFilter).toMatchObject({
            enabled: true,
            deviceIds: ['7'],
        });
    });

    test('batch device binding, binding collection, device ID replace, and preview resolution work for V5 widgets', () => {
        const device = { id: '301', name: 'DCIM-Core-01' };
        const points = [
            { name: 'AlarmCount', cmdtype: 'A1' },
            { name: 'RoomPUE', cmdtype: 'A1' },
            { name: 'ITPowerKW', cmdtype: 'A1' },
            { name: 'CoolingPowerKW', cmdtype: 'A1' },
            { name: 'PowerLossKW', cmdtype: 'A1' },
            { name: 'ColdFrontTemp', cmdtype: 'A1' },
            { name: 'ColdFrontHum', cmdtype: 'A1' },
            { name: 'LeakAlarm', cmdtype: 'C1' },
            { name: 'LeakMeters', cmdtype: 'A1' },
            { name: 'SmokeAlarm', cmdtype: 'C1' },
            { name: 'MainPowerKW', cmdtype: 'A1' },
            { name: 'PeakPowerKW', cmdtype: 'A1' },
        ];

        const shapes = [
            {
                id: 'nav1',
                moduleJson: {
                    attrs: {
                        navBar: {
                            items: [{ id: 'n1', label: 'Alarms', badgeTemplatePoint: 'AlarmCount' }],
                        },
                    },
                    children: [{ className: 'navBar', attrs: { width: 900, height: 64 } }],
                },
            },
            {
                id: 'pue1',
                moduleJson: {
                    attrs: {
                        pueGaugeCard: {
                            pueTemplatePoint: 'RoomPUE',
                            itPowerTemplatePoint: 'ITPowerKW',
                            coolingPowerTemplatePoint: 'CoolingPowerKW',
                            powerLossTemplatePoint: 'PowerLossKW',
                        },
                    },
                    children: [{ className: 'pueGaugeCard', attrs: { width: 360, height: 230 } }],
                },
            },
            {
                id: 'env1',
                moduleJson: {
                    attrs: {
                        envSensorStrip: {
                            coldTempHigh: 26,
                            zones: [{ id: 'z1', name: 'Cold 1', aisle: 'cold', tempTemplatePoint: 'ColdFrontTemp', humTemplatePoint: 'ColdFrontHum' }],
                        },
                    },
                    children: [{ className: 'envSensorStrip', attrs: { width: 560, height: 124 } }],
                },
            },
            {
                id: 'leak1',
                moduleJson: {
                    attrs: {
                        leakDetectorBar: {
                            totalLength: 50,
                            statusTemplatePoint: 'LeakAlarm',
                            distanceTemplatePoint: 'LeakMeters',
                            auxItems: [{ id: 's1', label: 'Smoke', templatePoint: 'SmokeAlarm', operator: 'eq', triggerValue: '1' }],
                        },
                    },
                    children: [{ className: 'leakDetectorBar', attrs: { width: 540, height: 112 } }],
                },
            },
            {
                id: 'trend1',
                moduleJson: {
                    attrs: {
                        bindTemplatePoint: 'MainPowerKW',
                        dataKey: [],
                        trendKpiCard: {
                            unit: 'kW',
                            decimals: 1,
                            secondaryLabel: 'Peak',
                            secondaryUnit: 'kW',
                            secondaryTemplatePoint: 'PeakPowerKW',
                        },
                    },
                    children: [{ className: 'trendKpiCard', attrs: { width: 270, height: 120 } }],
                },
            },
        ];

        const targets = collectTemplateBindTargets(shapes);
        expect(targets.length).toBeGreaterThanOrEqual(5);

        const bound = applyBatchDeviceBinding(shapes, device, points);
        expect(bound.unmatchedCount).toBe(0);
        expect(bound.matchedCount).toBe(12);

        const totalBindings = bound.shapes.reduce((acc, s) => acc + collectIndustrialWidgetBindings(s).length, 0);
        expect(totalBindings).toBe(11);

        const liveValues = {
            AlarmCount: '3',
            RoomPUE: '1.24',
            ITPowerKW: '210.5',
            CoolingPowerKW: '35.0',
            PowerLossKW: '15.5',
            ColdFrontTemp: '28.5',
            ColdFrontHum: '45.0',
            LeakAlarm: '1',
            LeakMeters: '14.2',
            SmokeAlarm: '0',
            MainPowerKW: '52.8',
            PeakPowerKW: '59.4',
        };
        const reader = (b) => (b && b.name ? liveValues[b.name] : null);

        const resNav = resolveIndustrialWidgetPreview(bound.shapes[0], reader, reader);
        expect(resNav.moduleJson.attrs.navBar.items[0].badgeDisplay).toBe('3');

        const resPue = resolveIndustrialWidgetPreview(bound.shapes[1], reader, reader);
        expect(resPue.moduleJson.attrs.pueGaugeCard.pueValue).toBeCloseTo(1.24, 2);
        expect(resPue.moduleJson.attrs.pueGaugeCard.itPower).toBeCloseTo(210.5, 1);

        const resEnvNoAlarm = resolveIndustrialWidgetPreview(bound.shapes[2], reader, reader, { data: [] });
        expect(resEnvNoAlarm.moduleJson.attrs.envSensorStrip.zones[0].alarm).toBe(false);

        const resEnvLiveAlarm = resolveIndustrialWidgetPreview(bound.shapes[2], reader, reader, {
            data: [{ DevId: '301', AlarmName: 'ColdFrontTemp', TypeName: '', TextMessage: '[Srv]Zone,DCIM-Core-01,ColdFrontTemp,Major,12-25' }],
        });
        expect(resEnvLiveAlarm.moduleJson.attrs.envSensorStrip.zones[0].alarm).toBe(true);

        const resLeakNoAlarm = resolveIndustrialWidgetPreview(bound.shapes[3], reader, reader, { data: [] });
        expect(resLeakNoAlarm.moduleJson.attrs.leakDetectorBar.leakDetected).toBe(false);
        expect(resLeakNoAlarm.moduleJson.attrs.leakDetectorBar.leakDistance).toBeCloseTo(14.2, 1);
        expect(resLeakNoAlarm.moduleJson.attrs.leakDetectorBar.auxItems[0].activeAlarm).toBe(false);

        const resLeakLiveAlarm = resolveIndustrialWidgetPreview(bound.shapes[3], reader, reader, {
            data: [
                { DevId: '301', AlarmName: 'LeakAlarm', TypeName: '', TextMessage: '[Srv]Zone,DCIM-Core-01,LeakAlarm,Critical,12-25' },
                { DevId: '301', AlarmName: 'SmokeAlarm', TypeName: '', TextMessage: '[Srv]Zone,DCIM-Core-01,SmokeAlarm,Critical,12-25' },
            ],
        });
        expect(resLeakLiveAlarm.moduleJson.attrs.leakDetectorBar.leakDetected).toBe(true);
        expect(resLeakLiveAlarm.moduleJson.attrs.leakDetectorBar.auxItems[0].activeAlarm).toBe(true);

        const resTrend = resolveIndustrialWidgetPreview(bound.shapes[4], reader, reader);
        expect(resTrend.moduleJson.attrs.trendKpiCard.displayValue).toBe('52.8 kW');
        expect(resTrend.moduleJson.attrs.trendKpiCard.secondaryDisplayValue).toBe('59.4 kW');

        const multiTrend = {
            id: 'trend_multi',
            moduleJson: {
                attrs: {
                    dataKey: [
                        { key: '11', name: 'TempA' },
                        { key: '12', name: 'TempB' },
                    ],
                    trendKpiCard: {
                        unit: 'C',
                        decimals: 1,
                        aggregateMode: 'avg',
                        secondaryUnit: '%',
                        secondaryDecimals: 1,
                        secondaryAggregateMode: 'avg',
                        secondaryDataKeys: [
                            { key: '11', name: 'HumA' },
                            { key: '12', name: 'HumB' },
                        ],
                    },
                },
                children: [{ className: 'trendKpiCard', attrs: { width: 360, height: 110 } }],
            },
        };
        const multiVals = { TempA: '22.0', TempB: '24.0', HumA: '44.0', HumB: '48.0' };
        const resMulti = resolveIndustrialWidgetPreview(multiTrend, (b) => multiVals[b.name], (b) => multiVals[b.name]);
        expect(resMulti.moduleJson.attrs.trendKpiCard.displayValue).toBe('23.0 C');
        expect(resMulti.moduleJson.attrs.trendKpiCard.secondaryDisplayValue).toBe('46.0%');
        expect(collectIndustrialWidgetBindings(multiTrend)).toHaveLength(2);
        expect(resTrend.moduleJson.attrs.trendKpiCard.latestNumericValue).toBeCloseTo(52.8, 1);

        if (typeof replaceShapesDeviceIds === 'function') {
            const replaced = replaceShapesDeviceIds(bound.shapes, { '301': { id: '402', name: 'DCIM-Core-02' } });
            expect(replaced.updatedCount).toBeGreaterThanOrEqual(11);
        }
    });

    test('trendKpiCard resolves real historical series and never bleeds template series when live-bound', () => {
        const nowMs = new Date(2026, 11, 26, 14, 45, 0).getTime();
        const singleShape = {
            id: 'trend_ac_15',
            moduleJson: {
                attrs: {
                    dataKey: [{ key: '15', name: 'ReturnTemp', cmdtype: 'A5' }],
                    trendKpiCard: {
                        title: 'Battery AC Return Temp',
                        unit: 'C',
                        decimals: 1,
                        aggregateMode: 'avg',
                        historyRange: 'hour',
                        series: [22.9, 23.1, 23.5, 23.4],
                    },
                },
                children: [{ className: 'trendKpiCard', attrs: { width: 360, height: 110 } }],
            },
        };
        const multiShape = {
            id: 'trend_room_avg',
            moduleJson: {
                attrs: {
                    dataKey: [
                        { key: '1', name: 'Temp', cmdtype: 'A1' },
                        { key: '2', name: 'Temp', cmdtype: 'A1' },
                    ],
                    trendKpiCard: {
                        title: 'Room Avg Temp',
                        unit: 'C',
                        decimals: 2,
                        aggregateMode: 'avg',
                        historyRange: 'hour',
                        series: [22.0, 22.8],
                    },
                },
                children: [{ className: 'trendKpiCard', attrs: { width: 360, height: 110 } }],
            },
        };
        const emptyHistShape = {
            id: 'trend_no_hist',
            moduleJson: {
                attrs: {
                    dataKey: [{ key: '20', name: 'Temp', cmdtype: 'A1' }],
                    trendKpiCard: {
                        unit: 'C',
                        decimals: 1,
                        series: [22.9, 23.2, 23.5],
                    },
                },
                children: [{ className: 'trendKpiCard', attrs: { width: 360, height: 110 } }],
            },
        };

        const protocol = { code: 100, data: [] };
        const realtime = {
            code: 100,
            data: [
                { DevID: '15', CommandType: 'A5', LastReceiveData: "{'ReturnTemp': '18.0(C)'}" },
                { DevID: '1', CommandType: 'A1', LastReceiveData: "{'Temp': '15.0(C)'}" },
                { DevID: '2', CommandType: 'A1', LastReceiveData: "{'Temp': '14.0(C)'}" },
                { DevID: '20', CommandType: 'A1', LastReceiveData: "{'Temp': '18.0(C)'}" },
            ],
        };
        const history = {
            code: 100,
            data: [
                // Live server returns rows in descending order using CommType + single-quoted Data with units
                { id: 5, DevID: '15', CommType: 'A5', create_time: '2026-12-26 14:29:12', Data: "{'ReturnTemp': '18(C)'}" },
                { id: 4, DevID: '15', CommType: 'A5', create_time: '2026-12-26 13:27:46', Data: "{'ReturnTemp': '18(C)'}" },
                { id: 3, DevID: '15', CommType: 'A5', create_time: '2026-12-26 12:27:44', Data: "{'ReturnTemp': '17(C)'}" },
                { id: 2, DevID: '15', CommType: 'A5', create_time: '2026-12-26 10:23:21', Data: "{'ReturnTemp': '17.5(C)'}" },
                { id: 1, DevID: '15', CommType: 'A5', create_time: '2026-12-26 08:57:14', Data: "{'ReturnTemp': '18(C)'}" },
                // Multi-sensor aligned hourly buckets
                { id: 14, DevID: '1', CommType: 'A1', create_time: '2026-12-26 14:40:00', Data: "{'Temp': '14.80(C)'}" },
                { id: 13, DevID: '2', CommType: 'A1', create_time: '2026-12-26 14:39:00', Data: "{'Temp': '14.60(C)'}" },
                { id: 12, DevID: '1', CommType: 'A1', create_time: '2026-12-26 13:40:00', Data: "{'Temp': '14.40(C)'}" },
                { id: 11, DevID: '2', CommType: 'A1', create_time: '2026-12-26 13:39:00', Data: "{'Temp': '14.20(C)'}" },
                { id: 10, DevID: '1', CommType: 'A1', create_time: '2026-12-26 12:40:00', Data: "{'Temp': '14.00(C)'}" },
                { id: 9, DevID: '2', CommType: 'A1', create_time: '2026-12-26 12:39:00', Data: "{'Temp': '13.80(C)'}" },
                { id: 8, DevID: '1', CommType: 'A1', create_time: '2026-12-26 11:40:00', Data: "{'Temp': '13.60(C)'}" },
                { id: 7, DevID: '2', CommType: 'A1', create_time: '2026-12-26 11:39:00', Data: "{'Temp': '13.40(C)'}" },
                // Partial boundary bucket (only Dev 1 present) should be skipped when full multi-sensor buckets exist
                { id: 6, DevID: '1', CommType: 'A1', create_time: '2026-12-26 10:40:00', Data: "{'Temp': '20.00(C)'}" },
            ],
        };

        const out = PreviewDeal.PreviewDeal(
            [singleShape, multiShape, emptyHistShape],
            protocol,
            realtime,
            history,
            { code: 100, data: [] },
            { code: 100, data: [] },
            { code: 100, data: [] },
            { code: 100, data: [] },
            undefined,
            { now: nowMs }
        );

        const singleCfg = out[0].moduleJson.attrs.trendKpiCard;
        expect(singleCfg.liveBound).toBe(true);
        expect(singleCfg.historyLoaded).toBe(true);
        expect(singleCfg.displayValue).toBe('18.0 C');
        // Gap hours (09:xx, 11:xx) must NOT produce 0 values; chronological order preserved
        expect(singleCfg.liveSeries).toEqual([18, 17.5, 17, 18, 18]);

        const multiCfg = out[1].moduleJson.attrs.trendKpiCard;
        expect(multiCfg.liveBound).toBe(true);
        expect(multiCfg.historyLoaded).toBe(true);
        expect(multiCfg.displayValue).toBe('14.50 C');
        expect(multiCfg.liveSeries.length).toBe(5);
        expect(multiCfg.liveSeries[0]).toBeCloseTo(13.5, 2);
        expect(multiCfg.liveSeries[1]).toBeCloseTo(13.9, 2);
        expect(multiCfg.liveSeries[2]).toBeCloseTo(14.3, 2);
        expect(multiCfg.liveSeries[3]).toBeCloseTo(14.7, 2);
        expect(multiCfg.liveSeries[4]).toBeCloseTo(14.5, 2);

        const emptyCfg = out[2].moduleJson.attrs.trendKpiCard;
        expect(emptyCfg.liveBound).toBe(true);
        expect(emptyCfg.historyLoaded).toBe(false);
        expect(emptyCfg.displayValue).toBe('18.0 C');
        // Must contain ONLY the live sample, never template mock 22.9..23.5
        expect(emptyCfg.liveSeries).toEqual([18]);
    });

    test('pueGaugeCard shows -- when bound points return null and raises pueActiveAlarm strictly from DCIM alarms', () => {
        const shape = {
            id: 'pue-offline',
            moduleJson: {
                attrs: {
                    pueGaugeCard: {
                        pueDataKey: { key: '50', name: 'PUE' },
                        itPowerDataKey: { key: '50', name: 'ITPower' },
                        coolingPowerDataKey: { key: '50', name: 'CoolPower' },
                        powerLossDataKey: { key: '50', name: 'LossPower' },
                        yesterdayPueDataKey: { key: '50', name: 'YesterdayPUE' },
                    },
                },
                children: [{ className: 'pueGaugeCard', attrs: { width: 360, height: 230 } }],
            },
        };
        const resolved = resolveIndustrialWidgetPreview(shape, () => null, () => null, { data: [] });
        const cfg = resolved.moduleJson.attrs.pueGaugeCard;
        expect(cfg.pueValue).toBeNull();
        expect(cfg.pueDisplayValue).toBe('--');
        expect(cfg.itPower).toBeNull();
        expect(cfg.coolingPower).toBeNull();
        expect(cfg.powerLoss).toBeNull();
        expect(cfg.yesterdayPue).toBeNull();
        expect(cfg.pueActiveAlarm).toBe(false);

        const shapeAlarm = JSON.parse(JSON.stringify(shape));
        const resolvedAlarm = resolveIndustrialWidgetPreview(shapeAlarm, () => '1.85', () => '1.85', {
            data: [{ DevId: '50', AlarmName: 'PUE' }],
        });
        expect(resolvedAlarm.moduleJson.attrs.pueGaugeCard.pueActiveAlarm).toBe(true);
    });
});
