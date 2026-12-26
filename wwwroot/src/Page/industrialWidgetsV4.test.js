import {
    applyBatchDeviceBinding,
    buildGroupedBarSeriesData,
    replaceDeviceAcrossShapes,
} from './dataEnhancements';
import {
    normalizeCellArrayConfig,
    normalizeDeviceCardConfig,
    normalizeHeaderBarConfig,
    normalizeSignalGridConfig,
    normalizeTabPanelConfig,
    normalizeTopoNodeConfig,
    resolveIndustrialWidgetPreview,
} from './industrialWidgets';

test('buildGroupedBarSeriesData builds multi-series grouped bars when seriesName is provided', () => {
    const grouped = buildGroupedBarSeriesData([
        { category: 'L1', value: 12, seriesName: 'Active' },
        { category: 'L2', value: 14, seriesName: 'Active' },
        { category: 'L1', value: 15, seriesName: 'Apparent' },
        { category: 'L2', value: 16, seriesName: 'Apparent' },
    ], 'Default');
    expect(grouped.isGrouped).toBe(true);
    expect(grouped.categories).toEqual(['L1', 'L2']);
    expect(grouped.series).toHaveLength(2);
    expect(grouped.series[0]).toMatchObject({ name: 'Active', data: [12, 14] });
    expect(grouped.series[1]).toMatchObject({ name: 'Apparent', data: [15, 16] });

    const single = buildGroupedBarSeriesData([
        { category: 'L1', value: 42 },
        { category: 'L2', value: 45 },
    ], 'Load');
    expect(single.isGrouped).toBe(false);
    expect(single.series).toEqual([{ name: 'Load', type: 'bar', data: [42, 45] }]);
});

test('headerBar commandBridge skin and signalGrid running semantic mode normalize cleanly', () => {
    expect(normalizeHeaderBarConfig({ emblem: 'ups', siteName: 'Site A', deviceModel: 'MR33125' })).toMatchObject({
        skin: 'commandBridge',
        emblem: 'ups',
        siteName: 'Site A',
        deviceModel: 'MR33125',
    });

    expect(normalizeSignalGridConfig({ semanticMode: 'running', showSummary: true, sortTriggeredFirst: true })).toMatchObject({
        semanticMode: 'running',
        alarmColor: '#34E5B8',
        blinkOnAlarm: false,
        showSummary: true,
        sortTriggeredFirst: true,
    });
});

test('V4 widgets support batch binding, device replacement, and live preview resolution', () => {
    const cellShape = {
        id: 'ca1',
        moduleJson: {
            moduleName: 'CellArray',
            attrs: {
                cellArray: normalizeCellArrayConfig({
                    items: [{ id: 'c1', code: '01#', primaryTemplatePoint: 'Cell1 V', primaryUnit: 'V', primaryDecimals: 2, statusTemplatePoint: 'Cell1 Alm' }],
                }),
            },
            children: [{ className: 'cellArray', attrs: {} }],
        },
    };
    const devCardShape = {
        id: 'dc1',
        moduleJson: {
            moduleName: 'DeviceCard',
            attrs: {
                deviceCard: normalizeDeviceCardConfig({
                    statusTemplatePoint: 'Mode',
                    statusWhere: [{ conditionNum: '3', conditionText: 'Mains', statusSelectColor: '#34E5B8' }],
                    metrics: [{ id: 'm1', label: 'Load', templatePoint: 'Load', unit: '%', decimals: 1 }],
                }),
            },
            children: [{ className: 'deviceCard', attrs: {} }],
        },
    };
    const topoShape = {
        id: 'tn1',
        moduleJson: {
            moduleName: 'TopoNode',
            attrs: {
                topoNode: normalizeTopoNodeConfig({
                    statusTemplatePoint: 'Mode',
                    statusWhere: [{ conditionNum: '3', conditionText: 'RUN', statusSelectColor: '#34E5B8' }],
                    metrics: [{ id: 't1', label: 'V', templatePoint: 'OutV', unit: 'V', decimals: 1 }],
                }),
            },
            children: [{ className: 'topoNode', attrs: {} }],
        },
    };
    const tabShape = {
        id: 'tp1',
        moduleJson: {
            moduleName: 'TabPanel',
            attrs: {
                tabPanel: normalizeTabPanelConfig({
                    tabs: [{
                        id: 't1',
                        label: 'A',
                        mode: 'matrix',
                        matrixConfig: {
                            columns: [{ id: 'c1', label: 'V' }],
                            rows: [{ id: 'r1', label: 'F1', cells: [{ id: 'x1', templatePoint: 'OutV', unit: 'V', decimals: 1 }] }],
                        },
                    }],
                }),
            },
            children: [{ className: 'tabPanel', attrs: {} }],
        },
    };

    const dev = { id: '77', DeviceName: 'UPS-77', LinkMode: '1' };
    const pts = [
        { name: 'Cell1 V', cmdtype: 'A1' },
        { name: 'Cell1 Alm', cmdtype: 'C8' },
        { name: 'Mode', cmdtype: 'A2' },
        { name: 'Load', cmdtype: 'A2' },
        { name: 'OutV', cmdtype: 'A2' },
    ];
    const bound = applyBatchDeviceBinding([cellShape, devCardShape, topoShape, tabShape], dev, pts);
    expect(bound.matchedCount).toBe(7);
    expect(bound.unmatchedCount).toBe(0);

    const reader = (b) => ({ 'Cell1 V': 13.24, 'Cell1 Alm': 1, Mode: 3, Load: 55.4, OutV: 220.2 }[b.name]);
    const resCellNoAlarm = resolveIndustrialWidgetPreview(bound.shapes[0], reader, reader, { data: [] });
    expect(resCellNoAlarm.moduleJson.attrs.cellArray.items[0]).toMatchObject({ primaryDisplayValue: '13.24 V', activeAlarm: false });

    const resCellLiveAlarm = resolveIndustrialWidgetPreview(bound.shapes[0], reader, reader, {
        data: [{ DevId: '77', AlarmName: 'Cell1 Alm', TypeName: '', TextMessage: '[Srv]Zone,UPS-77,Cell1 Alm,Major,12-25' }],
    });
    expect(resCellLiveAlarm.moduleJson.attrs.cellArray.items[0]).toMatchObject({ primaryDisplayValue: '13.24 V', activeAlarm: true });

    const resDev = resolveIndustrialWidgetPreview(bound.shapes[1], reader);
    expect(resDev.moduleJson.attrs.deviceCard.statusText).toBe('Mains');
    expect(resDev.moduleJson.attrs.deviceCard.metrics[0].displayValue).toBe('55.4%');

    const resTopo = resolveIndustrialWidgetPreview(bound.shapes[2], reader);
    expect(resTopo.moduleJson.attrs.topoNode.statusText).toBe('RUN');
    expect(resTopo.moduleJson.attrs.topoNode.metrics[0].displayValue).toBe('220.2 V');

    const resTab = resolveIndustrialWidgetPreview(bound.shapes[3], reader);
    expect(resTab.moduleJson.attrs.tabPanel.tabs[0].matrixConfig.rows[0].cells[0].displayValue).toBe('220.2 V');

    const replaced = replaceDeviceAcrossShapes(bound.shapes, [{ oldId: '77', newId: '88', newName: 'UPS-88' }]);
    expect(replaced.updatedCount).toBe(7);
    expect(replaced.shapes[1].moduleJson.attrs.deviceCard.statusDataKey.key).toBe('88');

    const groupedBarShape = {
        id: 'gb1',
        moduleJson: {
            moduleName: 'GroupedBar',
            attrs: {
                dataKey: [],
                bindTemplatePoints: [
                    { name: 'Load', alias: 'L1', seriesName: 'Active' },
                    { name: 'OutV', alias: 'L1', seriesName: 'Voltage' },
                ],
            },
            children: [{ className: 'Echart', attrs: { cat: 'bar' } }],
        },
    };
    const groupedBound = applyBatchDeviceBinding([groupedBarShape], dev, pts);
    expect(groupedBound.shapes[0].moduleJson.attrs.dataKey[0]).toMatchObject({ alias: 'L1', seriesName: 'Active' });
    expect(groupedBound.shapes[0].moduleJson.attrs.dataKey[1]).toMatchObject({ alias: 'L1', seriesName: 'Voltage' });
});
