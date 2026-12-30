import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import BatchBindDialog from './BatchBindDialog';
import {
    applyMultiDeviceBatchBinding,
    autoMatchDeviceAssignments,
    autoMatchSlotAssignments,
    collectBindGroupsAndSlots,
} from './multiDeviceBatchBind';
import {
    normalizeCellArrayConfig,
    normalizeComboBarLineConfig,
    normalizeDataMatrixConfig,
    normalizeDualArcGaugeConfig,
    normalizeEnvRadarCardConfig,
    normalizeEnvSensorStripConfig,
    normalizeLeakDetectorBarConfig,
    normalizePueGaugeCardConfig,
    normalizeSignalGridConfig,
    normalizeSpatialZoneMapConfig,
} from './industrialWidgets';
import { loadPickerDevicePoints, loadPickerDevices } from './PointBindPicker';

jest.mock('./PointBindPicker', () => ({
    loadPickerDevices: jest.fn(),
    loadPickerDevicePoints: jest.fn(),
}));

jest.mock('@mui/icons-material/Close', () => () => null);

jest.mock('antd', () => ({
    ConfigProvider: ({ children }) => <>{children}</>,
    theme: { darkAlgorithm: {} },
    message: {
        success: jest.fn(),
        info: jest.fn(),
        warning: jest.fn(),
        error: jest.fn(),
    },
    Button: ({ children, disabled, onClick }) => (
        <button type="button" disabled={disabled} onClick={onClick}>
            {children}
        </button>
    ),
    Checkbox: ({ checked, onChange, children }) => (
        <label>
            <input
                type="checkbox"
                checked={Boolean(checked)}
                onChange={(e) => onChange({ target: { checked: e.target.checked } })}
            />
            {children}
        </label>
    ),
    Select: ({ mode, value, options = [], placeholder, onChange }) => {
        if (mode === 'multiple') {
            const arrVal = Array.isArray(value) ? value : [];
            return (
                <select
                    multiple
                    data-placeholder={placeholder || ''}
                    value={arrVal}
                    onChange={(e) => {
                        const vals = Array.from(e.target.selectedOptions).map((opt) => opt.value);
                        onChange(vals);
                    }}
                >
                    {options.map((opt) => (
                        <option key={String(opt.value)} value={String(opt.value)}>
                            {opt.label}
                        </option>
                    ))}
                </select>
            );
        }
        return (
            <select
                data-placeholder={placeholder || ''}
                value={value === undefined || value === null ? '' : String(value)}
                onChange={(e) => onChange(e.target.value || '')}
            >
                <option value="">{placeholder || ''}</option>
                {options.map((opt) => (
                    <option key={String(opt.value)} value={String(opt.value)}>
                        {opt.label}
                    </option>
                ))}
            </select>
        );
    },
}));

const SAMPLE_DEVICES = [
    { id: '101', DeviceName: '1#\u6e29\u6e7f\u5ea6', LinkMode: '1', ServerIP: '10.0.0.1', SlaveID: '1' },
    { id: '102', DeviceName: '2#\u6e29\u6e7f\u5ea6', LinkMode: '1', ServerIP: '10.0.0.1', SlaveID: '2' },
    { id: '201', DeviceName: '\u7535\u6c60\u95f4\u6e29\u6e7f\u5ea6', LinkMode: '1', ServerIP: '10.0.0.1', SlaveID: '3' },
    { id: '301', DeviceName: '1#\u7cbe\u5bc6\u7a7a\u8c03', LinkMode: '1', ServerIP: '10.0.0.2', SlaveID: '1' },
    { id: '302', DeviceName: '\u65b0\u98ce\u673a\u7ec4', LinkMode: '1', ServerIP: '10.0.0.2', SlaveID: '2' },
    { id: '401', DeviceName: '\u5b9a\u4f4d\u6f0f\u6c34\u63a7\u5236\u5668', LinkMode: '1', ServerIP: '10.0.0.3', SlaveID: '1' },
    { id: '402', DeviceName: '\u6d88\u9632\u70df\u611f\u63a2\u6d4b', LinkMode: '1', ServerIP: '10.0.0.3', SlaveID: '2' },
    { id: '403', DeviceName: '\u673a\u623f\u95e8\u7981\u4e3b\u673a', LinkMode: '1', ServerIP: '10.0.0.3', SlaveID: '3' },
    { id: '501', DeviceName: '1#UPS', LinkMode: '1', ServerIP: '10.0.0.4', SlaveID: '1' },
    { id: '502', DeviceName: '2#UPS', LinkMode: '1', ServerIP: '10.0.0.4', SlaveID: '2' },
    { id: '601', DeviceName: 'PUE\u80fd\u8017\u8ba1\u7b97', LinkMode: '1', ServerIP: '10.0.0.5', SlaveID: '1' },
    { id: '602', DeviceName: 'IT\u5217\u5934\u67dc\u7535\u8868', LinkMode: '1', ServerIP: '10.0.0.5', SlaveID: '2' },
];

const SAMPLE_POINTS_BY_DEV = {
    '101': [{ name: '\u6e29\u5ea6', cmdtype: '3' }, { name: '\u6e7f\u5ea6', cmdtype: '3' }],
    '102': [{ name: '\u6e29\u5ea6', cmdtype: '3' }, { name: '\u6e7f\u5ea6', cmdtype: '3' }],
    '201': [{ name: '\u6e29\u5ea6', cmdtype: '3' }, { name: '\u6e7f\u5ea6', cmdtype: '3' }],
    '301': [
        { name: '\u9001\u98ce\u6e29\u5ea6', cmdtype: '3' },
        { name: '\u56de\u98ce\u6e29\u5ea6', cmdtype: '3' },
        { name: '\u5236\u51b7\u529f\u7387', cmdtype: '3' },
    ],
    '302': [{ name: '\u9001\u98ce\u6e29\u5ea6', cmdtype: '3' }],
    '401': [{ name: '\u6f0f\u6c34\u72b6\u6001', cmdtype: '1' }, { name: '\u6f0f\u6c34\u4f4d\u7f6e', cmdtype: '3' }],
    '402': [{ name: '\u70df\u96fe\u544a\u8b66', cmdtype: '1' }],
    '403': [{ name: '\u95e8\u78c1\u72b6\u6001', cmdtype: '1' }],
    '501': [{ name: '\u8f93\u51fa\u7535\u538b', cmdtype: '3' }, { name: '\u8d1f\u8f7d\u7387', cmdtype: '3' }],
    '502': [{ name: '\u8f93\u51fa\u7535\u538b', cmdtype: '3' }, { name: '\u8d1f\u8f7d\u7387', cmdtype: '3' }],
    '601': [{ name: '\u5b9e\u65f6PUE', cmdtype: '3' }],
    '602': [{ name: 'IT\u603b\u529f\u7387', cmdtype: '3' }],
};

describe('Layer 1: Composite Multi-Device Sub-Grouping & Incremental Preserve Mode', () => {
    test('binds distinct devices to sub-groups inside comboBarLine, leakDetectorBar, pueGaugeCard, and dataMatrix', () => {
        const shapes = [
            {
                id: 'combo_1',
                moduleJson: {
                    children: [{ className: 'comboBarLine' }],
                    attrs: {
                        comboBarLine: {
                            title: 'Env Panorama',
                            items: [
                                { id: 'm1', zone: '\u4e3b\u673a\u623f', label: '1#', barTemplatePoint: '\u6e29\u5ea6', lineTemplatePoint: '\u6e7f\u5ea6' },
                                { id: 'm2', zone: '\u4e3b\u673a\u623f', label: '2#', barTemplatePoint: '\u6e29\u5ea6', lineTemplatePoint: '\u6e7f\u5ea6' },
                                { id: 'b1', zone: '\u7535\u6c60\u95f4', label: 'B1', barTemplatePoint: '\u6e29\u5ea6', lineTemplatePoint: '\u6e7f\u5ea6' },
                            ],
                        },
                    },
                },
            },
            {
                id: 'leak_1',
                moduleJson: {
                    children: [{ className: 'leakDetectorBar' }],
                    attrs: {
                        leakDetectorBar: {
                            title: 'Leak Rope',
                            statusTemplatePoint: '\u6f0f\u6c34\u72b6\u6001',
                            distanceTemplatePoint: '\u6f0f\u6c34\u4f4d\u7f6e',
                            auxItems: [
                                { id: 'smoke', label: 'Smoke', templatePoint: '\u70df\u96fe\u544a\u8b66' },
                                { id: 'door', label: 'Door', templatePoint: '\u95e8\u78c1\u72b6\u6001' },
                            ],
                        },
                    },
                },
            },
            {
                id: 'pue_1',
                moduleJson: {
                    children: [{ className: 'pueGaugeCard' }],
                    attrs: {
                        pueGaugeCard: {
                            pueTemplatePoint: '\u5b9e\u65f6PUE',
                            itPowerTemplatePoint: 'IT\u603b\u529f\u7387',
                            coolingPowerTemplatePoint: '\u5236\u51b7\u529f\u7387',
                        },
                    },
                },
            },
            {
                id: 'matrix_1',
                moduleJson: {
                    children: [{ className: 'dataMatrix' }],
                    attrs: {
                        dataMatrix: {
                            columns: [{ id: 'c1', label: 'V' }, { id: 'c2', label: 'Load' }],
                            rows: [
                                {
                                    id: 'r1',
                                    label: 'UPS Row',
                                    cells: [
                                        { id: 'r1_c1', templatePoint: '\u8f93\u51fa\u7535\u538b' },
                                        { id: 'r1_c2', templatePoint: '\u8d1f\u8f7d\u7387' },
                                    ],
                                },
                            ],
                        },
                    },
                },
            },
            {
                id: 'alarm_bar_1',
                moduleJson: {
                    children: [{ className: 'alarmSummaryBar' }],
                    attrs: {},
                },
            },
        ];

        const res = applyMultiDeviceBatchBinding(shapes, {
            groupDeviceMap: {
                'combo_1::comboItem::m1': '101',
                'combo_1::comboItem::m2': '102',
                'combo_1::comboItem::b1': '201',
                'leak_1::leakMain': '401',
                'leak_1::leakAux::smoke': '402',
                'leak_1::leakAux::door': '403',
                'pue_1::pue::pue': '601',
                'pue_1::pue::itPower': '602',
                'pue_1::pue::coolingPower': '301',
                'matrix_1::matrixRow::r1': '501',
            },
            slotDeviceMap: {
                'matrix_1::matrix::0::1': '502',
            },
            devices: SAMPLE_DEVICES,
            pointsByDeviceId: SAMPLE_POINTS_BY_DEV,
            bindAlarmScope: true,
        });

        expect(res.matchedCount).toBe(15);
        expect(res.unmatchedCount).toBe(0);

        const comboItems = res.shapes[0].moduleJson.attrs.comboBarLine.items;
        expect(comboItems[0].barDataKey.key).toBe('101');
        expect(comboItems[1].barDataKey.key).toBe('102');
        expect(comboItems[2].lineDataKey.key).toBe('201');

        const leak = res.shapes[1].moduleJson.attrs.leakDetectorBar;
        expect(leak.statusDataKey.key).toBe('401');
        expect(leak.distanceDataKey.key).toBe('401');
        expect(leak.auxItems[0].dataKey.key).toBe('402');
        expect(leak.auxItems[1].dataKey.key).toBe('403');

        const pue = res.shapes[2].moduleJson.attrs.pueGaugeCard;
        expect(pue.pueDataKey.key).toBe('601');
        expect(pue.itPowerDataKey.key).toBe('602');
        expect(pue.coolingPowerDataKey.key).toBe('301');

        const matrixRow = res.shapes[3].moduleJson.attrs.dataMatrix.rows[0];
        expect(matrixRow.cells[0].dataKey.key).toBe('501');
        expect(matrixRow.cells[1].dataKey.key).toBe('502');

        const alarmFilter = res.shapes[4].moduleJson.attrs.alarmListFilter;
        expect(alarmFilter.enabled).toBe(true);
        expect(alarmFilter.deviceIds).toEqual(
            expect.arrayContaining(['101', '102', '201', '401', '402', '403', '601', '602', '301', '501', '502'])
        );
    });

    test('preserveBound keeps already-bound sub-zones intact when defaultDeviceId binds remaining unbound zones', () => {
        const shapes = [
            {
                id: 'env_1',
                moduleJson: {
                    children: [{ className: 'envSensorStrip' }],
                    attrs: {
                        envSensorStrip: {
                            zones: [
                                {
                                    id: 'z1',
                                    name: 'Zone 1',
                                    tempTemplatePoint: '\u6e29\u5ea6',
                                    tempDataKey: { key: '101', name: '\u6e29\u5ea6', type: '1', src: '10.0.0.1@1', cmdtype: '3' },
                                    humTemplatePoint: '\u6e7f\u5ea6',
                                    humDataKey: { key: '101', name: '\u6e7f\u5ea6', type: '1', src: '10.0.0.1@1', cmdtype: '3' },
                                },
                                {
                                    id: 'z2',
                                    name: 'Zone 2',
                                    tempTemplatePoint: '\u6e29\u5ea6',
                                    tempDataKey: null,
                                    humTemplatePoint: '\u6e7f\u5ea6',
                                    humDataKey: null,
                                },
                            ],
                        },
                    },
                },
            },
            {
                id: 'alarm_list_1',
                moduleJson: {
                    children: [{ className: 'alarmList' }],
                    attrs: {
                        alarmListFilter: { enabled: true, deviceIds: ['101'] },
                    },
                },
            },
        ];

        const res = applyMultiDeviceBatchBinding(shapes, {
            defaultDeviceId: '102',
            devices: SAMPLE_DEVICES,
            pointsByDeviceId: SAMPLE_POINTS_BY_DEV,
            preserveBound: true,
            bindAlarmScope: true,
        });

        expect(res.preservedCount).toBe(2);
        expect(res.matchedCount).toBe(2);
        const zones = res.shapes[0].moduleJson.attrs.envSensorStrip.zones;
        expect(zones[0].tempDataKey.key).toBe('101');
        expect(zones[0].humDataKey.key).toBe('101');
        expect(zones[1].tempDataKey.key).toBe('102');
        expect(zones[1].humDataKey.key).toBe('102');
        expect(res.shapes[1].moduleJson.attrs.alarmListFilter.deviceIds).toEqual(['101', '102']);
    });
});

describe('Layer 2: Smart Auto-Matcher & Normalizer templateDevice Preservation', () => {
    test('autoMatchDeviceAssignments matches natural sub-item names/zones/numbers and explicit templateDevice hints', () => {
        const shapes = [
            {
                id: 'radar_1',
                moduleJson: {
                    children: [{ className: 'envRadarCard' }],
                    attrs: {
                        envRadarCard: {
                            axes: [
                                { id: 'a1', label: '1#\u6e29\u6e7f\u5ea6', templatePoint: '\u6e29\u5ea6' },
                                { id: 'a2', label: '\u7535\u6c60\u95f4\u6e29\u5ea6', templatePoint: '\u6e29\u5ea6' },
                                { id: 'a3', label: '1#\u7cbe\u5bc6\u7a7a\u8c03\u9001\u98ce', templatePoint: '\u9001\u98ce\u6e29\u5ea6' },
                                { id: 'a4', label: '\u6d88\u9632\u70df\u611f', templatePoint: '\u70df\u96fe\u544a\u8b66' },
                                { id: 'a5', label: 'Custom Axis', templateDevice: '2#UPS', templatePoint: '\u8d1f\u8f7d\u7387' },
                            ],
                        },
                    },
                },
            },
            {
                id: 'sig_1',
                moduleJson: {
                    children: [{ className: 'signalGrid' }],
                    attrs: {
                        signalGrid: {
                            items: [
                                {
                                    id: 's1',
                                    label: 'Door Status',
                                    templateDevice: '403',
                                    templatePoint: '\u95e8\u78c1\u72b6\u6001',
                                    subTemplatePoint: '\u6f0f\u6c34\u4f4d\u7f6e',
                                    subTemplateDevice: '#401',
                                },
                            ],
                        },
                    },
                },
            },
        ];

        const { groups } = collectBindGroupsAndSlots(shapes);
        const groupAssignments = autoMatchDeviceAssignments(groups, SAMPLE_DEVICES);
        const slotAssignments = autoMatchSlotAssignments(groups, SAMPLE_DEVICES);

        expect(groupAssignments['radar_1::radarAxis::a1']).toBe('101');
        expect(groupAssignments['radar_1::radarAxis::a2']).toBe('201');
        expect(groupAssignments['radar_1::radarAxis::a3']).toBe('301');
        expect(groupAssignments['radar_1::radarAxis::a4']).toBe('402');
        expect(groupAssignments['radar_1::radarAxis::a5']).toBe('502');
        expect(groupAssignments['sig_1::signal::s1']).toBe('403');
        expect(slotAssignments['sig_1::signal::0::sub']).toBe('401');
    });

    test('V4/V5/V6 normalizers preserve optional templateDevice hints without polluting default configs', () => {
        expect(normalizeEnvSensorStripConfig({}).templateDevice).toBeUndefined();
        const envCfg = normalizeEnvSensorStripConfig({
            templateDevice: '101',
            zones: [{ id: 'z1', name: 'Z1', templateDevice: '1#\u6e29\u6e7f\u5ea6', tempTemplatePoint: '\u6e29\u5ea6' }],
        });
        expect(envCfg.templateDevice).toBe('101');
        expect(envCfg.zones[0].templateDevice).toBe('1#\u6e29\u6e7f\u5ea6');

        const leakCfg = normalizeLeakDetectorBarConfig({
            templateDevice: '401',
            auxItems: [{ id: 'a1', label: 'Smoke', templateDevice: '402', templatePoint: '\u70df\u96fe\u544a\u8b66' }],
        });
        expect(leakCfg.templateDevice).toBe('401');
        expect(leakCfg.auxItems[0].templateDevice).toBe('402');

        const pueCfg = normalizePueGaugeCardConfig({
            pueTemplateDevice: '601',
            itPowerTemplateDevice: '602',
            coolingPowerTemplateDevice: '301',
        });
        expect(pueCfg.pueTemplateDevice).toBe('601');
        expect(pueCfg.itPowerTemplateDevice).toBe('602');
        expect(pueCfg.coolingPowerTemplateDevice).toBe('301');

        const dualCfg = normalizeDualArcGaugeConfig({
            left: { templatePoint: '\u6e29\u5ea6', templateDevice: '101' },
            footerTemplateDevice: '302',
        });
        expect(dualCfg.left.templateDevice).toBe('101');
        expect(dualCfg.footerTemplateDevice).toBe('302');

        const comboCfg = normalizeComboBarLineConfig({
            items: [{ id: 'c1', label: 'M1', templateDevice: '101', barTemplateDevice: '101', lineTemplateDevice: '102' }],
        });
        expect(comboCfg.items[0].templateDevice).toBe('101');
        expect(comboCfg.items[0].lineTemplateDevice).toBe('102');

        const radarCfg = normalizeEnvRadarCardConfig({
            axes: [
                { id: '1', label: 'A', templateDevice: '101' },
                { id: '2', label: 'B', templateDevice: '201' },
                { id: '3', label: 'C', templateDevice: '301' },
            ],
        });
        expect(radarCfg.axes[1].templateDevice).toBe('201');

        const mapCfg = normalizeSpatialZoneMapConfig({
            pins: [{
                id: 'p1',
                templateDevice: '301',
                metrics: [{ id: 'm1', templatePoints: ['\u6e29\u5ea6', '\u6e7f\u5ea6'], templateDevice: '101' }],
            }],
        });
        expect(mapCfg.pins[0].templateDevice).toBe('301');
        expect(mapCfg.pins[0].metrics[0].templateDevice).toBe('101');
        expect(mapCfg.pins[0].metrics[0].templatePoints).toEqual(['\u6e29\u5ea6', '\u6e7f\u5ea6']);

        const matrixCfg = normalizeDataMatrixConfig({
            groupBy: 'column',
            columns: [{ id: 'pa', label: 'A', templateDevice: '501' }, { id: 'pb', label: 'B', templateDevice: '502' }],
            rows: [{ id: 'r1', label: 'R1', templateDevice: '501', cells: [{ id: 'c1', templateDevice: '502' }, { id: 'c2' }] }],
        });
        expect(matrixCfg.groupBy).toBe('column');
        expect(matrixCfg.columns[0].templateDevice).toBe('501');
        expect(matrixCfg.columns[1].templateDevice).toBe('502');
        expect(matrixCfg.rows[0].templateDevice).toBe('501');
        expect(matrixCfg.rows[0].cells[0].templateDevice).toBe('502');

        const sigCfg = normalizeSignalGridConfig({
            items: [{ id: 's1', templateDevice: '402', subTemplateDevice: '403' }],
        });
        expect(sigCfg.items[0].templateDevice).toBe('402');
        expect(sigCfg.items[0].subTemplateDevice).toBe('403');

        const cellCfg = normalizeCellArrayConfig({
            items: [{ id: 'cell1', templateDevice: '501' }],
        });
        expect(cellCfg.items[0].templateDevice).toBe('501');
    });
});

describe('Layer 3: 1-to-N Multi-Device Aggregation & Multi-Series Chart Expansion', () => {
    test('expands 1 template point across N selected devices on dualArcGauge, kpiCard, spatialZoneMap, and Echart bar', () => {
        const shapes = [
            {
                id: 'dual_1',
                moduleJson: {
                    children: [{ className: 'dualArcGauge' }],
                    attrs: {
                        dualArcGauge: {
                            left: { label: 'Avg Temp', templatePoint: '\u6e29\u5ea6', aggregateMode: 'avg' },
                            right: { label: 'Avg Hum', templatePoint: '\u6e7f\u5ea6', aggregateMode: 'avg' },
                            footerTemplatePoint: '\u9001\u98ce\u6e29\u5ea6',
                        },
                    },
                },
            },
            {
                id: 'kpi_1',
                moduleJson: {
                    children: [{ className: 'kpiCard' }],
                    attrs: {
                        bindTemplatePoint: '\u8d1f\u8f7d\u7387',
                        kpiCard: { title: 'Peak UPS Load', aggregateMode: 'single' },
                    },
                },
            },
            {
                id: 'map_1',
                moduleJson: {
                    children: [{ className: 'spatialZoneMap' }],
                    attrs: {
                        spatialZoneMap: {
                            pins: [{
                                id: 'p_main',
                                zone: 'Main Room',
                                title: 'Main Room Avg',
                                metrics: [{ id: 'm1', templatePoint: '\u6e29\u5ea6', aggregateMode: 'avg' }],
                            }],
                        },
                    },
                },
            },
            {
                id: 'chart_bar_1',
                moduleJson: {
                    children: [{ className: 'Echart', attrs: { cat: 'bar' } }],
                    attrs: {
                        bindTemplatePoint: '\u8d1f\u8f7d\u7387',
                    },
                },
            },
        ];

        const res = applyMultiDeviceBatchBinding(shapes, {
            groupDeviceMap: {
                'dual_1::dualArc::left': ['101', '102', '201'],
                'dual_1::dualArc::right': ['101', '102'],
                'dual_1::dualArc::footer': '302',
                'kpi_1::primary': ['501', '502'],
                'map_1::zonePin::p_main': ['101', '102'],
                'chart_bar_1::primary': ['501', '502'],
            },
            groupAggregateMap: {
                'kpi_1::primary': 'max',
            },
            devices: SAMPLE_DEVICES,
            pointsByDeviceId: SAMPLE_POINTS_BY_DEV,
        });

        expect(res.unmatchedCount).toBe(0);
        expect(res.matchedCount).toBe(12);

        const dual = res.shapes[0].moduleJson.attrs.dualArcGauge;
        expect(dual.left.dataKeys.map((k) => k.key)).toEqual(['101', '102', '201']);
        expect(dual.right.dataKeys.map((k) => k.key)).toEqual(['101', '102']);
        expect(dual.footerDataKey.key).toBe('302');

        const kpiAttrs = res.shapes[1].moduleJson.attrs;
        expect(kpiAttrs.dataKey.map((k) => k.key)).toEqual(['501', '502']);
        expect(kpiAttrs.kpiCard.aggregateMode).toBe('max');

        const pinMetric = res.shapes[2].moduleJson.attrs.spatialZoneMap.pins[0].metrics[0];
        expect(pinMetric.dataKeys.map((k) => k.key)).toEqual(['101', '102']);

        const barKeys = res.shapes[3].moduleJson.attrs.dataKey;
        expect(barKeys).toHaveLength(2);
        expect(barKeys[0]).toMatchObject({ devkey: '501', alias: '1#UPS', name: '\u8d1f\u8f7d\u7387' });
        expect(barKeys[1]).toMatchObject({ devkey: '502', alias: '2#UPS', name: '\u8d1f\u8f7d\u7387' });
    });
});

describe('BatchBindDialog Interactive Multi-Device UI', () => {
    let container;
    let root;

    beforeEach(() => {
        global.IS_REACT_ACT_ENVIRONMENT = true;
        jest.clearAllMocks();
        loadPickerDevices.mockResolvedValue(SAMPLE_DEVICES);
        loadPickerDevicePoints.mockImplementation((dev) => (
            Promise.resolve(SAMPLE_POINTS_BY_DEV[String(dev.id)] || [])
        ));
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    test('auto-loads points for explicit AI templateDevice groups and applies multi-device bindings without requiring a single global device', async () => {
        const shapes = [
            {
                id: 'env_ai_1',
                moduleJson: {
                    children: [{ className: 'envSensorStrip' }],
                    attrs: {
                        envSensorStrip: {
                            title: 'AI Multi-Zone Strip',
                            zones: [
                                { id: 'z1', name: 'M1', templateDevice: '1#\u6e29\u6e7f\u5ea6', tempTemplatePoint: '\u6e29\u5ea6', humTemplatePoint: '\u6e7f\u5ea6' },
                                { id: 'z2', name: 'Battery', templateDevice: '\u7535\u6c60\u95f4\u6e29\u6e7f\u5ea6', tempTemplatePoint: '\u6e29\u5ea6', humTemplatePoint: '\u6e7f\u5ea6' },
                            ],
                        },
                    },
                },
            },
            {
                id: 'dual_ui_1',
                moduleJson: {
                    children: [{ className: 'dualArcGauge' }],
                    attrs: {
                        dualArcGauge: {
                            left: { label: 'Avg Temp', templatePoint: '\u6e29\u5ea6' },
                            right: { label: 'Avg Hum', templatePoint: '' },
                            showFooter: false,
                        },
                    },
                },
            },
        ];

        const onApply = jest.fn();
        const onClose = jest.fn();

        await act(async () => {
            root.render(
                <BatchBindDialog
                    open
                    shapes={shapes}
                    scopeIds={null}
                    sourceHost=""
                    onClose={onClose}
                    onApply={onApply}
                />
            );
        });
        // Flush chained effects (explicit AI hint auto-match -> multi-device point load)
        await act(async () => {
            await Promise.resolve();
        });
        await act(async () => {
            await Promise.resolve();
        });

        // Toggle 1:N multi-device aggregation on dualArcGauge left dial and select 101 + 102
        const aggToggle = container.querySelector('.iw-batch-agg-toggle');
        expect(aggToggle).not.toBeNull();
        await act(async () => {
            Simulate.click(aggToggle);
        });

        const multiSelect = container.querySelector('select[multiple]');
        expect(multiSelect).not.toBeNull();
        await act(async () => {
            Simulate.change(multiSelect, {
                target: {
                    selectedOptions: [{ value: '101' }, { value: '102' }],
                },
            });
        });
        await act(async () => {
            await Promise.resolve();
        });

        const footerButtons = container.querySelectorAll('.iw-batch-modal-footer button');
        const applyBtn = footerButtons[footerButtons.length - 1];
        expect(applyBtn.disabled).toBe(false);

        await act(async () => {
            Simulate.click(applyBtn);
        });

        expect(onApply).toHaveBeenCalledTimes(1);
        const updatedShapes = onApply.mock.calls[0][0];
        const zones = updatedShapes[0].moduleJson.attrs.envSensorStrip.zones;
        expect(zones[0].tempDataKey.key).toBe('101');
        expect(zones[1].tempDataKey.key).toBe('201');
        expect(updatedShapes[1].moduleJson.attrs.dualArcGauge.left.dataKeys.map((k) => k.key)).toEqual(['101', '102']);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('clicking Auto-Match Devices button matches natural sub-item names without explicit templateDevice hints', async () => {
        const shapes = [
            {
                id: 'leak_ui_1',
                moduleJson: {
                    children: [{ className: 'leakDetectorBar' }],
                    attrs: {
                        leakDetectorBar: {
                            title: '\u6f0f\u6c34\u7ef3',
                            statusTemplatePoint: '\u6f0f\u6c34\u72b6\u6001',
                            auxItems: [
                                { id: 'smoke', label: '\u70df\u611f', templatePoint: '\u70df\u96fe\u544a\u8b66' },
                                { id: 'door', label: '\u95e8\u7981', templatePoint: '\u95e8\u78c1\u72b6\u6001' },
                            ],
                        },
                    },
                },
            },
        ];

        const onApply = jest.fn();
        await act(async () => {
            root.render(
                <BatchBindDialog
                    open
                    shapes={shapes}
                    scopeIds={null}
                    sourceHost=""
                    onClose={jest.fn()}
                    onApply={onApply}
                />
            );
        });
        await act(async () => {
            await Promise.resolve();
        });

        const toolbarButtons = container.querySelectorAll('.iw-batch-toolbar button');
        expect(toolbarButtons.length).toBeGreaterThan(0);
        await act(async () => {
            Simulate.click(toolbarButtons[0]);
        });
        await act(async () => {
            await Promise.resolve();
        });
        await act(async () => {
            await Promise.resolve();
        });

        const footerButtons = container.querySelectorAll('.iw-batch-modal-footer button');
        const applyBtn = footerButtons[footerButtons.length - 1];
        expect(applyBtn.disabled).toBe(false);

        await act(async () => {
            Simulate.click(applyBtn);
        });

        expect(onApply).toHaveBeenCalledTimes(1);
        const boundLeak = onApply.mock.calls[0][0][0].moduleJson.attrs.leakDetectorBar;
        expect(boundLeak.statusDataKey.key).toBe('401');
        expect(boundLeak.auxItems[0].dataKey.key).toBe('402');
        expect(boundLeak.auxItems[1].dataKey.key).toBe('403');
    });
});

describe('Column-as-Device Comparison DataMatrix Grouping (A/B Dual-Path PDU & TabPanel)', () => {
    const PDU_DEVICES = [
        { id: '29', DeviceName: 'PDU8000-1', LinkMode: '3', src: '1' },
        { id: '30', DeviceName: 'PDU8000-2', LinkMode: '3', src: '1' },
    ];
    const PDU_POINTS = [
        { name: '\u603b\u8f93\u5165\u6709\u529f\u529f\u7387', cmdtype: '3' },
        { name: '\u603b\u8f93\u5165\u89c6\u5728\u529f\u7387', cmdtype: '3' },
        { name: 'L1\u8f93\u5165\u7535\u6d41', cmdtype: '3' },
        { name: 'L2\u8f93\u5165\u7535\u6d41', cmdtype: '3' },
    ];
    const PDU_POINTS_BY_DEV = {
        '29': PDU_POINTS,
        '30': PDU_POINTS,
    };

    test('groups side-by-side dual-PDU comparison dataMatrix by column into 2 subgroups, auto-matches PDU-1/PDU-2, and supports partial column re-bind', () => {
        const makeDualPduShape = (preboundDevId = null) => ({
            id: 'mat_ab_pdu',
            moduleJson: {
                children: [{ className: 'dataMatrix' }],
                attrs: {
                    dataMatrix: {
                        title: 'PDU8000-1 vs PDU8000-2 \u53cc\u8def\u5bf9\u6bd4',
                        columns: [
                            { id: 'pa', label: 'PDU-1 (A\u8def)' },
                            { id: 'pb', label: 'PDU-2 (B\u8def)' },
                        ],
                        rows: [
                            {
                                id: 'p_kw',
                                label: '\u603b\u6709\u529f\u529f\u7387',
                                cells: [
                                    { id: 'pa_kw', templatePoint: '\u603b\u8f93\u5165\u6709\u529f\u529f\u7387', dataKey: preboundDevId ? { key: preboundDevId, name: '\u603b\u8f93\u5165\u6709\u529f\u529f\u7387' } : null },
                                    { id: 'pb_kw', templatePoint: '\u603b\u8f93\u5165\u6709\u529f\u529f\u7387', dataKey: preboundDevId ? { key: preboundDevId, name: '\u603b\u8f93\u5165\u6709\u529f\u529f\u7387' } : null },
                                ],
                            },
                            {
                                id: 'p_kva',
                                label: '\u603b\u89c6\u5728\u529f\u7387',
                                cells: [
                                    { id: 'pa_kva', templatePoint: '\u603b\u8f93\u5165\u89c6\u5728\u529f\u7387', dataKey: preboundDevId ? { key: preboundDevId, name: '\u603b\u8f93\u5165\u89c6\u5728\u529f\u7387' } : null },
                                    { id: 'pb_kva', templatePoint: '\u603b\u8f93\u5165\u89c6\u5728\u529f\u7387', dataKey: preboundDevId ? { key: preboundDevId, name: '\u603b\u8f93\u5165\u89c6\u5728\u529f\u7387' } : null },
                                ],
                            },
                            {
                                id: 'p_l1',
                                label: 'L1 \u8f93\u5165\u7535\u6d41',
                                cells: [
                                    { id: 'pa_i1', templatePoint: 'L1\u8f93\u5165\u7535\u6d41', dataKey: preboundDevId ? { key: preboundDevId, name: 'L1\u8f93\u5165\u7535\u6d41' } : null },
                                    { id: 'pb_i1', templatePoint: 'L1\u8f93\u5165\u7535\u6d41', dataKey: preboundDevId ? { key: preboundDevId, name: 'L1\u8f93\u5165\u7535\u6d41' } : null },
                                ],
                            },
                            {
                                id: 'p_l2',
                                label: 'L2 \u8f93\u5165\u7535\u6d41',
                                cells: [
                                    { id: 'pa_i2', templatePoint: 'L2\u8f93\u5165\u7535\u6d41', dataKey: preboundDevId ? { key: preboundDevId, name: 'L2\u8f93\u5165\u7535\u6d41' } : null },
                                    { id: 'pb_i2', templatePoint: 'L2\u8f93\u5165\u7535\u6d41', dataKey: preboundDevId ? { key: preboundDevId, name: 'L2\u8f93\u5165\u7535\u6d41' } : null },
                                ],
                            },
                        ],
                    },
                },
            },
        });

        const { groups, slots } = collectBindGroupsAndSlots([makeDualPduShape()]);
        expect(groups).toHaveLength(2);
        expect(slots).toHaveLength(8);
        expect(groups[0].groupId).toBe('mat_ab_pdu::matrixCol::pa');
        expect(groups[0].groupTitle).toBe('PDU-1 (A\u8def)');
        expect(groups[0].slots.map((s) => s.slotLabel)).toEqual([
            '\u603b\u6709\u529f\u529f\u7387',
            '\u603b\u89c6\u5728\u529f\u7387',
            'L1 \u8f93\u5165\u7535\u6d41',
            'L2 \u8f93\u5165\u7535\u6d41',
        ]);
        expect(groups[1].groupId).toBe('mat_ab_pdu::matrixCol::pb');
        expect(groups[1].groupTitle).toBe('PDU-2 (B\u8def)');

        // Auto-matcher assigns PDU8000-1 (#29) to column pa and PDU8000-2 (#30) to column pb
        const autoMap = autoMatchDeviceAssignments(groups, PDU_DEVICES);
        expect(autoMap).toEqual({
            'mat_ab_pdu::matrixCol::pa': '29',
            'mat_ab_pdu::matrixCol::pb': '30',
        });

        // Partial re-bind: both columns were previously bound to #29, user only updates column pb to #30
        const alarmShape = { id: 'al_1', moduleJson: { children: [{ className: 'alarmSummaryBar' }], attrs: {} } };
        const rebindRes = applyMultiDeviceBatchBinding([makeDualPduShape('29'), alarmShape], {
            groupDeviceMap: {
                'mat_ab_pdu::matrixCol::pb': '30',
            },
            devices: PDU_DEVICES,
            pointsByDeviceId: PDU_POINTS_BY_DEV,
            bindAlarmScope: true,
        });
        expect(rebindRes.matchedCount).toBe(4);
        expect(rebindRes.unmatchedCount).toBe(0);
        const boundRows = rebindRes.shapes[0].moduleJson.attrs.dataMatrix.rows;
        boundRows.forEach((row) => {
            expect(row.cells[0].dataKey.key).toBe('29');
            expect(row.cells[1].dataKey.key).toBe('30');
        });
        expect(rebindRes.shapes[1].moduleJson.attrs.alarmListFilter.deviceIds).toEqual(
            expect.arrayContaining(['29', '30'])
        );
    });

    test('keeps 3-phase single-device matrix row-grouped while supporting column-grouped comparison tabs inside tabPanel', () => {
        const shapes = [
            {
                id: 'ups_3ph',
                moduleJson: {
                    children: [{ className: 'dataMatrix' }],
                    attrs: {
                        dataMatrix: {
                            title: 'UPS 3-Phase Output',
                            columns: [{ id: 'a', label: 'Phase A' }, { id: 'b', label: 'Phase B' }, { id: 'c', label: 'Phase C' }],
                            rows: [
                                { id: 'r_v', label: 'Voltage', cells: [{ templatePoint: 'Ua' }, { templatePoint: 'Ub' }, { templatePoint: 'Uc' }] },
                                { id: 'r_i', label: 'Current', cells: [{ templatePoint: 'Ia' }, { templatePoint: 'Ib' }, { templatePoint: 'Ic' }] },
                                { id: 'r_p', label: 'Power', cells: [{ templatePoint: 'Pa' }, { templatePoint: 'Pb' }, { templatePoint: 'Pc' }] },
                                { id: 'r_f', label: 'Freq', cells: [{ templatePoint: 'Freq' }, { templatePoint: 'Freq' }, { templatePoint: 'Freq' }] },
                            ],
                        },
                    },
                },
            },
            {
                id: 'tab_cmp',
                moduleJson: {
                    children: [{ className: 'tabPanel' }],
                    attrs: {
                        tabPanel: {
                            tabs: [
                                {
                                    id: 't1',
                                    label: 'Dual PDU',
                                    mode: 'matrix',
                                    matrixConfig: {
                                        columns: [{ id: 'c1', label: 'PDU-1' }, { id: 'c2', label: 'PDU-2' }],
                                        rows: [
                                            { id: 'rk', label: 'kW', cells: [{ templatePoint: '\u603b\u8f93\u5165\u6709\u529f\u529f\u7387' }, { templatePoint: '\u603b\u8f93\u5165\u6709\u529f\u529f\u7387' }] },
                                            { id: 'rs', label: 'kVA', cells: [{ templatePoint: '\u603b\u8f93\u5165\u89c6\u5728\u529f\u7387' }, { templatePoint: '\u603b\u8f93\u5165\u89c6\u5728\u529f\u7387' }] },
                                        ],
                                    },
                                },
                            ],
                        },
                    },
                },
            },
        ];

        const { groups } = collectBindGroupsAndSlots(shapes);
        const upsGroups = groups.filter((g) => g.shapeId === 'ups_3ph');
        expect(upsGroups.map((g) => g.groupId)).toEqual([
            'ups_3ph::matrixRow::r_v',
            'ups_3ph::matrixRow::r_i',
            'ups_3ph::matrixRow::r_p',
            'ups_3ph::matrixRow::r_f',
        ]);

        const tabGroups = groups.filter((g) => g.shapeId === 'tab_cmp');
        expect(tabGroups.map((g) => g.groupId)).toEqual([
            'tab_cmp::tabMatrixCol::0::c1',
            'tab_cmp::tabMatrixCol::0::c2',
        ]);
    });
});
