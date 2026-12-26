import {
    applyBarThresholdColors,
    applyBatchDeviceBinding,
    collectTemplateBindTargets,
    computeAggregateValue,
    formatDataTextParts,
    formatDataTextValue,
    hasCustomUnitStyle,
    matchWhereRule,
    replaceDeviceAcrossShapes,
    resolveChartPointLabel,
} from './dataEnhancements';
import { normalizeAlarmListTools } from './alarmListQuery';
import {
    buildTechBackgroundSvgDataUri,
    normalizeDataMatrixConfig,
    normalizeFlowLineConfig,
    normalizeKpiCardConfig,
    normalizeRectStyle,
    parseCanvasTechBackground,
    resolveFlowLineRuntimeState,
    resolveIndustrialWidgetPreview,
    resolveProgressBarMetrics,
    serializeCanvasTechBackground,
} from './industrialWidgets';

test('matchWhereRule supports legacy equality, numeric range, comparisons, and default fallback', () => {
    const rules = [
        { conditionNum: '3', conditionText: 'Mains Inverter', statusSelectColor: '#34E5B8', bgColor: '#0A2E28', blink: false },
        { operator: 'gte', conditionNum: '80', conditionText: 'High Load', statusSelectColor: '#F7B955', blink: true },
        { operator: 'range', conditionNum: '10', conditionMax: '20', conditionText: 'Band', statusSelectColor: '#47DCFF' },
        { operator: 'default', conditionText: 'Other', statusSelectColor: '#8EAAD8' },
    ];
    expect(matchWhereRule(3, rules)).toMatchObject({ text: 'Mains Inverter', color: '#34E5B8', bgColor: '#0A2E28', blink: false });
    expect(matchWhereRule('85.2', rules)).toMatchObject({ text: 'High Load', color: '#F7B955', blink: true });
    expect(matchWhereRule(15, rules)).toMatchObject({ text: 'Band', color: '#47DCFF' });
    expect(matchWhereRule(999, rules)).toMatchObject({ text: 'High Load' });
    expect(matchWhereRule(1, rules)).toMatchObject({ text: 'Other', color: '#8EAAD8' });
});

test('formatDataTextValue applies prefix, unit, decimals, empty fallback, and threshold colors', () => {
    const cfg = {
        prefix: 'L1: ',
        suffix: 'kW',
        decimals: 1,
        emptyText: '--',
        thresholds: [
            { operator: 'gte', value: '90', color: '#FF5C72' },
            { operator: 'gte', value: '75', color: '#F7B955' },
        ],
    };
    expect(formatDataTextValue(42.36, cfg)).toEqual({ text: 'L1: 42.4 kW', color: '', isMissing: false });
    expect(formatDataTextValue(78.2, cfg)).toEqual({ text: 'L1: 78.2 kW', color: '#F7B955', isMissing: false });
    expect(formatDataTextValue(95, cfg)).toEqual({ text: 'L1: 95.0 kW', color: '#FF5C72', isMissing: false });
    expect(formatDataTextValue(null, cfg)).toEqual({ text: '--', color: '', isMissing: true });
});

test('computeAggregateValue handles sum, max, avg, min, and countEq', () => {
    expect(computeAggregateValue(['12.5', '15.5', '12.0'], 'sum')).toBeCloseTo(40);
    expect(computeAggregateValue([42, 68, 55], 'max')).toBe(68);
    expect(computeAggregateValue([42, 68, 55], 'min')).toBe(42);
    expect(computeAggregateValue([10, 20, 30], 'avg')).toBe(20);
    expect(computeAggregateValue([0, 1, 1, 0], 'countEq', '1')).toBe(2);
    expect(computeAggregateValue(['Closed', 'Open', 'Closed'], 'countEq', '1', ['1', '0', '1'])).toBe(2);
    expect(computeAggregateValue(['Closed', 'Open', 'Closed'], 'countEq', 'Closed', ['1', '0', '1'])).toBe(2);
});

test('resolveChartPointLabel and applyBarThresholdColors customize chart display', () => {
    expect(resolveChartPointLabel({ name: 'UL1', alias: 'L1' }, 0, 'UPS-UL1')).toBe('L1');
    expect(resolveChartPointLabel({ name: 'VL2' }, 1, 'UPS-VL2', ['L1', 'L2'])).toBe('L2');
    const colored = applyBarThresholdColors([40, 82, 96], [
        { operator: 'gte', value: '90', color: '#FF5C72' },
        { operator: 'gte', value: '80', color: '#F7B955' },
    ]);
    expect(colored[0]).toBe(40);
    expect(colored[1]).toEqual({ value: 82, itemStyle: { color: '#F7B955' } });
    expect(colored[2]).toEqual({ value: 96, itemStyle: { color: '#FF5C72' } });
});

test('batch device binding matches template points across standard, chart, matrix, and signalGrid widgets', () => {
    const shapes = [
        {
            id: 't1',
            moduleJson: {
                moduleName: 'DataText',
                attrs: { mr33PointName: 'Output UL1 Voltage', dataKey: [] },
                children: [{ className: 'Text', attrs: { name: 'description' } }],
            },
        },
        {
            id: 'c1',
            moduleJson: {
                moduleName: 'BarChart',
                attrs: { mr33MultiBindings: ['Load L1', 'Load L2'], dataKey: [] },
                children: [{ className: 'Echart', attrs: { cat: 'bar' } }],
            },
        },
        {
            id: 'm1',
            moduleJson: {
                moduleName: 'Matrix',
                attrs: {
                    dataMatrix: {
                        columns: [{ id: 'c1', label: 'L1' }],
                        rows: [{ id: 'r1', label: 'Out', cells: [{ id: 'r1_c1', templatePoint: 'Output UL1 Voltage' }] }],
                    },
                },
                children: [{ className: 'dataMatrix', attrs: {} }],
            },
        },
        {
            id: 's1',
            moduleJson: {
                moduleName: 'Signals',
                attrs: {
                    signalGrid: {
                        items: [{ id: 'sig1', label: 'EPO', templatePoint: 'Missing Point' }],
                    },
                },
                children: [{ className: 'signalGrid', attrs: {} }],
            },
        },
    ];
    expect(collectTemplateBindTargets(shapes)).toHaveLength(4);
    const device = { id: '99', DeviceName: 'UPS-1', LinkMode: '1', src: '10.0.0.1:502' };
    const points = [
        { name: 'Output UL1 Voltage', cmdtype: 'A2' },
        { name: 'Load L1', cmdtype: 'A2' },
        { name: 'Load L2', cmdtype: 'A2' },
    ];
    const result = applyBatchDeviceBinding(shapes, device, points);
    expect(result.matchedCount).toBe(4);
    expect(result.unmatchedCount).toBe(1);
    expect(result.unmatchedNames).toEqual(['Missing Point']);
    expect(result.shapes[0].moduleJson.attrs.dataKey[0]).toMatchObject({ key: '99', name: 'Output UL1 Voltage' });
    expect(result.shapes[1].moduleJson.attrs.dataKey).toHaveLength(2);
    expect(result.shapes[2].moduleJson.attrs.dataMatrix.rows[0].cells[0].dataKey).toMatchObject({ key: '99' });

    const replaced = replaceDeviceAcrossShapes(result.shapes, [{ oldId: '99', newId: '100', newName: 'UPS-2' }]);
    expect(replaced.updatedCount).toBe(4);
    expect(replaced.shapes[0].moduleJson.attrs.dataKey[0].key).toBe('100');
    expect(replaced.shapes[1].moduleJson.attrs.dataKey[0].devkey).toBe('100');
    expect(replaced.shapes[2].moduleJson.attrs.dataMatrix.rows[0].cells[0].dataKey.key).toBe('100');
});

test('industrial widgets resolve tech background, flowLine, progressBar, and preview values', () => {
    const serialized = serializeCanvasTechBackground({ gridSize: 64, mode: 'linear' });
    const parsed = parseCanvasTechBackground(serialized);
    expect(parsed.gridSize).toBe(64);
    expect(buildTechBackgroundSvgDataUri(parsed, 1920, 1080)).toContain('data:image/svg+xml');

    const flowCfg = normalizeFlowLineConfig({});
    expect(resolveFlowLineRuntimeState(flowCfg, [3])).toMatchObject({ active: true, color: '#34E5B8' });
    expect(resolveFlowLineRuntimeState(flowCfg, [4])).toMatchObject({ active: true, color: '#F7B955' });
    expect(resolveFlowLineRuntimeState(flowCfg, [2])).toMatchObject({ active: false });

    expect(resolveProgressBarMetrics({ value: 82, warnThreshold: 75, dangerThreshold: 90 })).toMatchObject({
        percent: 82,
        barColor: '#F7B955',
    });

    const kpiShape = {
        id: 'k1',
        moduleJson: {
            attrs: {
                dataKey: [{ key: '1', name: 'P1' }, { key: '1', name: 'P2' }],
                kpiCard: { aggregateMode: 'sum', unit: 'kW', decimals: 1, secondaryDataKey: { key: '1', name: 'SOC' }, secondaryUnit: '%' },
            },
            children: [{ className: 'kpiCard', attrs: {} }],
        },
    };
    const resolved = resolveIndustrialWidgetPreview(kpiShape, (b) => ({ P1: 12.2, P2: 13.3, SOC: 96 }[b.name]));
    expect(resolved.moduleJson.attrs.kpiCard.displayValue).toBe('25.5 kW');
    expect(resolved.moduleJson.attrs.kpiCard.secondaryDisplayValue).toBe('96.0%');
});

test('supports independent unit styling, alarmList compact tools, radial rect, and chart secondary binding', () => {
    expect(hasCustomUnitStyle({ suffix: 'V', unitFontSize: 13 })).toBe(true);
    expect(hasCustomUnitStyle({ suffix: 'V' })).toBe(false);
    expect(formatDataTextParts(220.46, { suffix: 'V', decimals: 1, unitFontSize: 12, unitColor: '#8FBEFF' })).toMatchObject({
        valueText: '220.5',
        suffix: ' V',
        unitFontSize: 12,
        unitColor: '#8FBEFF',
    });

    expect(normalizeAlarmListTools({ compactCard: true, showCountBadge: '2', emptyNormalText: 'All clear' })).toMatchObject({
        compactCard: true,
        showCountBadge: true,
        emptyNormalText: 'All clear',
    });

    expect(normalizeRectStyle({ gradientEnabled: true, gradientType: 'radial', glowColor: '#47DCFF' })).toMatchObject({
        gradientEnabled: true,
        gradientType: 'radial',
        glowColor: '#47DCFF',
    });

    const chartShape = {
        id: 'wb1',
        moduleJson: {
            moduleName: 'WaterBall',
            attrs: { dataKey: [], bindTemplatePoint: 'Battery SOC' },
            children: [{ className: 'Echart', attrs: { cat: 'waterBall', secondaryTemplatePoint: 'Runtime' } }],
        },
    };
    const dev = { id: '5', DeviceName: 'UPS-5', LinkMode: '1' };
    const pts = [{ name: 'Battery SOC', cmdtype: 'A1' }, { name: 'Runtime', cmdtype: 'A1' }];
    const bound = applyBatchDeviceBinding([chartShape], dev, pts);
    expect(bound.matchedCount).toBe(2);
    expect(bound.shapes[0].moduleJson.children[0].attrs.secondaryDataKey).toMatchObject({ key: '5', name: 'Runtime' });
});

test('normalizeDataMatrixConfig and normalizeKpiCardConfig preserve runtime preview values', () => {
    const matrixShape = {
        id: 'm_rt',
        moduleJson: {
            attrs: {
                dataMatrix: {
                    columns: [{ id: 'c1', label: 'L1' }],
                    rows: [{
                        id: 'r1',
                        label: 'Voltage',
                        cells: [{
                            id: 'r1_c1',
                            value: '228.6',
                            unit: 'V',
                            decimals: 1,
                            dataKey: { key: '1', name: 'InV' },
                        }],
                    }],
                },
            },
            children: [{ className: 'dataMatrix', attrs: {} }],
        },
    };
    const resolvedMatrix = resolveIndustrialWidgetPreview(matrixShape, () => 0);
    const normalizedMatrix = normalizeDataMatrixConfig(resolvedMatrix.moduleJson.attrs.dataMatrix);
    expect(normalizedMatrix.rows[0].cells[0].displayValue).toBe('0.0 V');

    const kpiShape = {
        id: 'k_rt',
        moduleJson: {
            attrs: {
                dataKey: [{ key: '1', name: 'Mode' }],
                where: [{ operator: 'eq', conditionNum: '4', conditionText: 'Bypass', statusSelectColor: '#F7B955' }],
                kpiCard: {
                    value: 'Mains',
                    secondaryDataKey: { key: '1', name: 'SysMode' },
                    secondaryWhere: [{ operator: 'eq', conditionNum: '4', conditionText: 'Bypass Run' }],
                    secondaryDecimals: 0,
                },
            },
            children: [{ className: 'kpiCard', attrs: {} }],
        },
    };
    const resolvedKpi = resolveIndustrialWidgetPreview(kpiShape, (b) => ({ Mode: 4, SysMode: 4 }[b.name]));
    const normalizedKpi = normalizeKpiCardConfig(resolvedKpi.moduleJson.attrs.kpiCard);
    expect(normalizedKpi.displayValue).toBe('Bypass');
    expect(normalizedKpi.valueColor).toBe('#F7B955');
    expect(normalizedKpi.secondaryDisplayValue).toBe('Bypass Run');
});

test('matchWhereRule and kpiCard match raw enum code or protocol-translated text before default fallback', () => {
    const modeRules = [
        { operator: 'eq', conditionNum: '3', conditionText: 'Mains Inverter', statusSelectColor: '#34E5B8' },
        { operator: 'eq', conditionNum: '4', conditionText: 'Bypass', statusSelectColor: '#F7B955' },
        { operator: 'default', conditionNum: '', conditionText: 'Other Mode', statusSelectColor: '#8EAAD8' },
    ];
    expect(matchWhereRule('3', modeRules, 'Mains Inverter')).toMatchObject({ text: 'Mains Inverter', color: '#34E5B8' });
    expect(matchWhereRule('Mains Inverter', modeRules)).toMatchObject({ text: 'Mains Inverter', color: '#34E5B8' });
    expect(matchWhereRule('9', modeRules, 'Unknown')).toMatchObject({ text: 'Other Mode', color: '#8EAAD8' });

    const kpiShape = {
        id: 'kpi_mode',
        moduleJson: {
            attrs: {
                dataKey: [{ key: '22', name: 'OutputMode' }],
                where: modeRules,
                kpiCard: {
                    title: 'OutputMode',
                    secondaryDataKey: { key: '22', name: 'SysMode' },
                    secondaryWhere: [
                        { operator: 'eq', conditionNum: '5', conditionText: 'Inverter Run', statusSelectColor: '#34E5B8' },
                        { operator: 'default', conditionNum: '', conditionText: 'Init', statusSelectColor: '#8EAAD8' },
                    ],
                },
            },
            children: [{ className: 'kpiCard', attrs: {} }],
        },
    };
    const resolved = resolveIndustrialWidgetPreview(
        kpiShape,
        (b) => ({ OutputMode: 'Mains Inverter', SysMode: 'Inverter Run' }[b.name]),
        (b) => ({ OutputMode: '3', SysMode: '5' }[b.name])
    );
    expect(resolved.moduleJson.attrs.kpiCard.displayValue).toBe('Mains Inverter');
    expect(resolved.moduleJson.attrs.kpiCard.valueColor).toBe('#34E5B8');
    expect(resolved.moduleJson.attrs.kpiCard.secondaryDisplayValue).toBe('Inverter Run');
});
