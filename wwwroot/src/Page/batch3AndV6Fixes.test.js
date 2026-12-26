import { resolveDefaultDataSourcePort } from '../Assets/dataSource';
import { t, setLocale } from '../i18n';
import PreviewDeal from './PreviewDeal';
import { applyBatchDeviceBinding } from './dataEnhancements';
import { resolveIndustrialWidgetPreview } from './industrialWidgets';
import { createPreparedPreviewModel, selectPreviewSources } from './previewIncrementalRender';
import { buildCatalog } from '../../scripts/export-ai-catalog';

describe('Batch 3 and V6/thermal integration fixes', () => {
    test('derives default data source port dynamically from mainApiBase with 8086 fallback', () => {
        expect(resolveDefaultDataSourcePort('http://192.168.1.100:9090')).toBe('9090');
        expect(resolveDefaultDataSourcePort('https://dcim.local:18443/api')).toBe('18443');
        expect(resolveDefaultDataSourcePort('http://dcim.local')).toBe('8086');
        expect(resolveDefaultDataSourcePort('')).toBe('8086');
    });

    test('defines microModule3D.close and common.listSeparator in both zh-CN and en-US', () => {
        setLocale('zh-CN');
        expect(t('microModule3D.close')).not.toBe('microModule3D.close');
        expect(t('common.listSeparator')).toBe('\u3001');

        setLocale('en-US');
        expect(t('microModule3D.close')).toBe('Close');
        expect(t('common.listSeparator')).toBe(', ');
        setLocale('zh-CN');
    });

    test('PreviewDeal caches command parsing without mutating allDevcom in place and routes cross-host composite widget bindings', () => {
        const rawRow = {
            DevID: '101',
            CommandType: 'A1',
            ProtocolCode: 'P1',
            LastReceiveData: '{"SupplyTemp":"19.4(C)"}',
        };
        const localCommands = { data: [rawRow] };
        const remoteCommands = {
            data: [{
                DevID: '202',
                CommandType: 'A1',
                ProtocolCode: 'P2',
                LastReceiveData: '{"ReturnHumidity":"48.2(%)"}',
            }],
        };
        const emptyResp = { data: [] };
        let historyGetterCalls = 0;
        const trackedHistory = {};
        Object.defineProperty(trackedHistory, 'data', {
            get() {
                historyGetterCalls += 1;
                return [];
            },
        });

        const remoteReader = PreviewDeal.PreviewDeal(
            [],
            emptyResp,
            remoteCommands,
            trackedHistory,
            emptyResp,
            emptyResp,
            emptyResp,
            emptyResp,
            [],
            { readerOnly: true, sourceHost: '192.168.0.60:8086' }
        );
        // readerOnly fast-path must not touch histroydata
        expect(historyGetterCalls).toBe(0);
        // allDevcom row must not be mutated in place
        expect(rawRow.collectData).toBeUndefined();
        expect(rawRow.rawCollectData).toBeUndefined();

        const comboShape = {
            id: 'combo_1',
            moduleJson: {
                attrs: {
                    dataKey: [],
                    comboBarLine: {
                        barDecimals: 1,
                        barUnit: 'C',
                        lineDecimals: 1,
                        lineUnit: '%',
                        items: [{
                            id: 'ch_1',
                            label: 'Zone 1',
                            zone: 'Main',
                            barDataKey: { key: '101', name: 'SupplyTemp', cmdtype: 'A1', sourceHost: '' },
                            lineDataKey: { key: '202', name: 'ReturnHumidity', cmdtype: 'A1', sourceHost: '192.168.0.60' },
                        }],
                    },
                },
                children: [{ className: 'comboBarLine', attrs: { width: 500, height: 260 } }],
            },
        };

        const rendered = PreviewDeal.PreviewDeal(
            [comboShape],
            emptyResp,
            localCommands,
            trackedHistory,
            emptyResp,
            emptyResp,
            emptyResp,
            emptyResp,
            [],
            {
                sourceHost: '',
                readerFor: (host) => (host === '192.168.0.60:8086' ? remoteReader : null),
            }
        );

        const item = rendered[0].moduleJson.attrs.comboBarLine.items[0];
        expect(item.barValue).toBeCloseTo(19.4);
        expect(item.lineValue).toBeCloseTo(48.2);
    });

    test('applyBatchDeviceBinding clears stale multi-point dataKeys when single templatePoint binds dualArcGauge and spatialZoneMap', () => {
        const shapes = [
            {
                id: 'dag_1',
                moduleJson: {
                    attrs: {
                        dualArcGauge: {
                            left: {
                                label: 'Temp',
                                templatePoint: 'TempA',
                                dataKey: { key: '1', name: 'OldTemp' },
                                dataKeys: [{ key: '1', name: 'StaleMultiTemp1' }, { key: '1', name: 'StaleMultiTemp2' }],
                            },
                            right: {
                                label: 'Hum',
                                templatePoint: 'HumA',
                                dataKey: null,
                                dataKeys: [],
                            },
                        },
                    },
                    children: [{ className: 'dualArcGauge', attrs: {} }],
                },
            },
            {
                id: 'szm_1',
                moduleJson: {
                    attrs: {
                        spatialZoneMap: {
                            pins: [{
                                id: 'p1',
                                zone: 'Room1',
                                title: 'AC',
                                metrics: [{
                                    id: 'm1',
                                    templatePoint: 'TempA',
                                    unit: 'C',
                                    decimals: 1,
                                    dataKey: { key: '1', name: 'OldPinTemp' },
                                    dataKeys: [{ key: '1', name: 'StalePinMulti' }],
                                }],
                            }],
                        },
                    },
                    children: [{ className: 'spatialZoneMap', attrs: {} }],
                },
            },
        ];

        const res = applyBatchDeviceBinding(
            shapes,
            { id: '88', DeviceName: 'TH-Sensor-88', LinkMode: '1' },
            [
                { name: 'TempA', cmdtype: 'A1' },
                { name: 'HumA', cmdtype: 'A1' },
            ]
        );

        expect(res.matchedCount).toBe(3);
        const dag = res.shapes[0];
        expect(dag.moduleJson.attrs.dualArcGauge.left.dataKey.key).toBe('88');
        expect(dag.moduleJson.attrs.dualArcGauge.left.dataKeys).toEqual([]);

        const szm = res.shapes[1];
        expect(szm.moduleJson.attrs.spatialZoneMap.pins[0].metrics[0].dataKey.key).toBe('88');
        expect(szm.moduleJson.attrs.spatialZoneMap.pins[0].metrics[0].dataKeys).toEqual([]);

        const resolvedDag = resolveIndustrialWidgetPreview(
            dag,
            (b) => (b && b.key === '88' && b.name === 'TempA' ? '23.5' : '99.9'),
            () => null,
            { data: [] }
        );
        expect(resolvedDag.moduleJson.attrs.dualArcGauge.left.value).toBeCloseTo(23.5);
    });

    test('envRadarCard captures bound live telemetry display value while dropping score strictly on DCIM live alarms', () => {
        const radarShape = {
            id: 'radar_1',
            moduleJson: {
                attrs: {
                    envRadarCard: {
                        axes: [
                            { id: 'ax1', label: 'Temp', score: 90, idealMin: 20, idealMax: 24, alarmScore: 40, dataKey: { key: '10', name: 'Temp' } },
                            { id: 'ax2', label: 'HighTempNoDcimAlarm', score: 95, idealMin: 18, idealMax: 24, alarmScore: 35, dataKey: { key: '10', name: 'HotSpot' } },
                            { id: 'ax3', label: 'HumidityWithDcimAlarm', score: 92, idealMin: 40, idealMax: 60, alarmScore: 45, dataKey: { key: '10', name: 'Humidity' } },
                        ],
                    },
                },
                children: [{ className: 'envRadarCard', attrs: {} }],
            },
        };

        const values = { Temp: '22.0', HotSpot: '29.0', Humidity: '50.0' };
        const dcimAlarms = {
            data: [{ DevId: '10', TypeName: 'TH', TextMessage: 'x,y,THHumidity,high' }],
        };
        const resolved = resolveIndustrialWidgetPreview(
            radarShape,
            (b) => values[b.name],
            () => null,
            dcimAlarms
        );
        const axes = resolved.moduleJson.attrs.envRadarCard.axes;
        expect(axes[0].liveValue).toBeCloseTo(22.0);
        expect(axes[0].liveDisplayValue).toBe('22.0');
        expect(axes[0].score).toBe(90);
        expect(axes[0].activeAlarm).toBe(false);
        // Rule #15: even at 29.0 without DCIM live alarm, score and activeAlarm must not locally penalize/alarm
        expect(axes[1].liveValue).toBeCloseTo(29.0);
        expect(axes[1].score).toBe(95);
        expect(axes[1].activeAlarm).toBe(false);
        // Active DCIM live alarm -> activeAlarm true and score drops to alarmScore (45)
        expect(axes[2].activeAlarm).toBe(true);
        expect(axes[2].score).toBe(45);
    });

    test('previewIncrementalRender includes param dependency for industrial widgets with nested parkey bindings', () => {
        const pueShape = {
            id: 'pue_1',
            moduleJson: {
                attrs: {
                    dataKey: [],
                    moduleAttr: [{ attrGroupName: 'Data', attrGroupContent: [{ attrCode: 'dataKey' }] }],
                    pueGaugeCard: {
                        pueDataKey: { parkey: '301' },
                        itPowerDataKey: { key: '12', name: 'ITPower' },
                    },
                },
                children: [{ className: 'pueGaugeCard', attrs: {} }],
            },
        };
        const model = createPreparedPreviewModel([pueShape]);
        expect(selectPreviewSources(model, ['param']).map((s) => s.id)).toEqual(['pue_1']);
        expect(selectPreviewSources(model, ['realtime']).map((s) => s.id)).toEqual(['pue_1']);
    });

    test('export-ai-catalog classifies all 4 V6 widgets as batch-bindable industrial widgets', () => {
        const catalog = buildCatalog();
        expect(catalog.componentCount).toBe(63);
        expect(catalog.v6Components).toEqual(['dualArcGauge', 'comboBarLine', 'envRadarCard', 'spatialZoneMap']);
        ['dualArcGauge', 'comboBarLine', 'envRadarCard', 'spatialZoneMap'].forEach((cls) => {
            const entry = catalog.components.find((c) => c.className === cls);
            expect(entry).toBeDefined();
            expect(entry.paletteCategory).toBe('industrial');
            expect(entry.supportsBatchBind).toBe(true);
            expect(entry.templatePointPaths.length).toBeGreaterThan(0);
        });
    });
});
