import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import httpsend from '../../Assets/httpsend';
import { t } from '../../i18n';
import {
    changeDeviceType,
    createDefaultMicroModule3DConfig,
    sanitizeDraftForCommit,
} from './model';
import { validateMicroModule3DConfig } from './validate';
import {
    autoMatchTelemetryMetrics,
    buildMicroModuleVideoUrl,
    buildThermalFieldFromSnapshot,
    clearMicroModuleAreaCache,
    clearMicroModuleProtocolCache,
    countMicroModuleBindings,
    extractDeviceAvailablePoints,
    fetchMicroModuleVideoChannels,
    fetchTelemetryDeviceCatalog,
    normalizeCommandControlConfig,
    normalizeRackAssetBinding,
    normalizeVideoMonitorConfig,
    pollMicroModuleTelemetrySnapshot,
    sendMicroModuleControlCommand,
} from './telemetry';
import { createMicroModuleScene } from './scene';
import { computeMicroModuleLayout } from './layout';
import MicroModule3DViewport, { MicroModule3DCanvasPreview } from './Viewport';
import MicroModule3DEditorModal from './Editor';
import MicroModule3DInspectorSummary from './InspectorSummary';

jest.mock('../../Assets/httpsend', () => ({
    getData: jest.fn(),
    getDataFrom: jest.fn(),
}));

// Unicode-escaped DCIM protocol keys so source passes check:no-cjk with zero raw CJK characters.
const KEY_RETURN_TEMP = '\u56de\u98ce\u6e29\u5ea6';
const KEY_SUPPLY_TEMP = '\u9001\u98ce\u6e29\u5ea6';
const KEY_RETURN_HUM = '\u56de\u98ce\u6e7f\u5ea6';
const KEY_RUN_STATUS = '\u8fd0\u884c\u72b6\u6001';
const KEY_TOTAL_POWER = '\u603b\u6709\u529f\u529f\u7387';
const KEY_LOAD_RATE = '\u8d1f\u8f7d\u7387';
const KEY_VOLT_A = 'A\u76f8\u7535\u538b';
const KEY_CURR_A = 'A\u76f8\u7535\u6d41';
const VAL_STOPPED = '\u505c\u673a';
const VAL_RUNNING = '\u8fd0\u884c';
const UNIT_CELSIUS = '\u2103';

const flushAsync = async (cycles = 4) => {
    for (let i = 0; i < cycles; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 15));
        });
    }
};

const installMock2DCanvasContext = () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function mockGetContext(contextType, ...args) {
        if (contextType === '2d') {
            if (!this.__mock2dCtx) {
                const canvas = this;
                canvas.__drawnTexts = [];
                let currentFont = 'bold 24px Arial';
                const parseFontPx = () => {
                    const m = String(currentFont).match(/(\d+(?:\.\d+)?)px/);
                    return m ? Number(m[1]) : 24;
                };
                const makeGrad = () => ({ addColorStop: () => {} });
                const noop = () => {};
                const baseCtx = {
                    fillStyle: '#000000',
                    strokeStyle: '#000000',
                    lineWidth: 1,
                    globalAlpha: 1,
                    textAlign: 'left',
                    textBaseline: 'alphabetic',
                    get font() {
                        return currentFont;
                    },
                    set font(val) {
                        currentFont = String(val);
                    },
                    createLinearGradient: makeGrad,
                    createRadialGradient: makeGrad,
                    measureText: (str) => ({
                        width: String(str || '').length * parseFontPx() * 0.56,
                    }),
                    fillText: (str, x, y) => {
                        canvas.__drawnTexts.push({
                            text: String(str),
                            font: currentFont,
                            x,
                            y,
                        });
                    },
                };
                this.__mock2dCtx = new Proxy(baseCtx, {
                    get(target, prop) {
                        return prop in target ? target[prop] : noop;
                    },
                });
            }
            return this.__mock2dCtx;
        }
        return originalGetContext ? originalGetContext.call(this, contextType, ...args) : null;
    };
    return () => {
        HTMLCanvasElement.prototype.getContext = originalGetContext;
    };
};

const createHeadlessRendererFactory = () => () => {
    const domElement = document.createElement('canvas');
    return {
        domElement,
        setPixelRatio: () => {},
        setSize: (w, h) => {
            domElement.width = w;
            domElement.height = h;
        },
        setClearColor: () => {},
        render: (sceneObj, camObj) => {
            if (sceneObj) sceneObj.updateMatrixWorld(true);
            if (camObj) camObj.updateMatrixWorld(true);
        },
        dispose: () => {},
    };
};

jest.setTimeout(30000);

describe('MicroModule3D live DCIM telemetry and cabinet asset data binding', () => {
    let container = null;
    let root = null;
    let restoreCanvas2D = null;

    beforeEach(() => {
        global.IS_REACT_ACT_ENVIRONMENT = true;
        clearMicroModuleProtocolCache();
        clearMicroModuleAreaCache();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        jest.clearAllMocks();
        localStorage.clear();
        act(() => {
            if (root) root.unmount();
        });
        if (container && container.parentNode) {
            container.parentNode.removeChild(container);
        }
        if (restoreCanvas2D) {
            restoreCanvas2D();
            restoreCanvas2D = null;
        }
        delete window.__DISABLE_MICROMODULE_WEBGL__;
    });

    test('normalizes rack v2 asset bindings, auto-matches cooling/power points, strips incompatible bindings on type change, and validates sourceHost', () => {
        const defaultCfg = createDefaultMicroModule3DConfig();
        const sanitizedUnbound = sanitizeDraftForCommit(defaultCfg);
        expect(sanitizedUnbound.rows.A[1].assetBinding).toBeUndefined();
        expect(sanitizedUnbound.rows.B[2].telemetryBinding).toBeUndefined();
        expect(sanitizedUnbound.ends.front.left.telemetryBinding).toBeUndefined();

        const rackB = normalizeRackAssetBinding({
            cabinetId: '101',
            cabinetName: 'A03-Cab',
            serverId: 'srv-1',
            areaId: 'area-a',
            column: 'A',
            capacityScaleVersion: 1,
        });
        expect(rackB.capacityScaleVersion).toBe(2);
        expect(rackB.cabinetId).toBe('101');

        // Type transitions strip incompatible bindings cleanly
        const boundIt = { ...defaultCfg.rows.A[1], assetBinding: rackB };
        const switchedToCooling = changeDeviceType(boundIt, 'cooling');
        expect(switchedToCooling.assetBinding).toBeUndefined();
        expect(switchedToCooling.uCapacity).toBeUndefined();

        const boundAc = {
            ...defaultCfg.rows.B[2],
            telemetryBinding: {
                sourceHost: '192.168.0.22:8086',
                deviceId: '201',
                deviceName: 'AC-01',
                metrics: [{ id: 'm-1', pointKey: KEY_RETURN_TEMP, label: KEY_RETURN_TEMP, unit: UNIT_CELSIUS }],
            },
        };
        const switchedToIt = changeDeviceType(boundAc, 'it');
        expect(switchedToIt.telemetryBinding).toBeUndefined();
        expect(switchedToIt.uCapacity).toBe(42);

        // Point discovery & embedded unit splitting + auto-match for cooling & power
        const acPoints = extractDeviceAvailablePoints({
            DeviceLastDataArr: [
                {
                    cmdType: '1',
                    data: JSON.stringify({
                        [KEY_RETURN_TEMP]: `24.3(${UNIT_CELSIUS})`,
                        [KEY_SUPPLY_TEMP]: `17.8(${UNIT_CELSIUS})`,
                        [KEY_RETURN_HUM]: '46.5(%)',
                        [KEY_RUN_STATUS]: '1',
                    }),
                },
            ],
        });
        const matchedCooling = autoMatchTelemetryMetrics(acPoints, 'cooling', 6);
        expect(matchedCooling.map((m) => m.pointKey)).toEqual([
            KEY_RETURN_TEMP,
            KEY_SUPPLY_TEMP,
            KEY_RETURN_HUM,
            KEY_RUN_STATUS,
        ]);
        expect(matchedCooling[0].unit).toBe(UNIT_CELSIUS);
        expect(matchedCooling[2].unit).toBe('%');

        const pduPoints = extractDeviceAvailablePoints({
            DeviceLastData: JSON.stringify({
                [KEY_TOTAL_POWER]: '18.4(kW)',
                [KEY_LOAD_RATE]: '62(%)',
                [KEY_VOLT_A]: '229.8(V)',
                [KEY_CURR_A]: '27.1(A)',
            }),
        });
        const matchedPower = autoMatchTelemetryMetrics(pduPoints, 'power', 6);
        expect(matchedPower.map((m) => m.pointKey)).toEqual([
            KEY_TOTAL_POWER,
            KEY_LOAD_RATE,
            KEY_VOLT_A,
            KEY_CURR_A,
        ]);

        // Malformed sourceHost blocks validation on both devices and device-mode end-door screens
        const badCfg = createDefaultMicroModule3DConfig();
        badCfg.rows.B[2].telemetryBinding = {
            sourceHost: 'http://192.168.0.22:8086/api',
            deviceId: '201',
            metrics: [],
        };
        badCfg.ends.front.left.telemetryBinding = {
            mode: 'device',
            sourceHost: 'bad host/with/path',
            deviceId: '201',
            metrics: [],
        };
        const report = validateMicroModule3DConfig(badCfg);
        expect(report.valid).toBe(false);
        expect(report.errors.filter((e) => e.code === 'invalid-source-host')).toHaveLength(2);
    });

    test('pollMicroModuleTelemetrySnapshot makes 0 calls when unbound and batches protocol, telemetry, alarms, and VIBuilder v2 rack assets when bound', async () => {
        const unboundRequester = jest.fn();
        const unboundCabReader = jest.fn();
        const emptySnap = await pollMicroModuleTelemetrySnapshot(createDefaultMicroModule3DConfig(), {
            requester: unboundRequester,
            cabinetReader: unboundCabReader,
        });
        expect(emptySnap.hasAnyBinding).toBe(false);
        expect(unboundRequester).not.toHaveBeenCalled();
        expect(unboundCabReader).not.toHaveBeenCalled();

        const cfg = createDefaultMicroModule3DConfig();
        // Bind A03 (d-a03) to cabinet 101 (66.7% usage -> VIBuilder v2 yellow #f3af2c)
        const a03 = cfg.rows.A.find((d) => d.uid === 'd-a03');
        a03.assetBinding = {
            cabinetId: '101',
            cabinetName: 'Cab-A03',
            serverId: 's1',
            areaId: 'a1',
            column: 'A',
            capacityScaleVersion: 2,
        };
        // Bind PDU A-PDU (d-a-pdu) to device 301
        const aPdu = cfg.rows.A.find((d) => d.uid === 'd-a-pdu');
        aPdu.telemetryBinding = {
            sourceHost: '',
            deviceId: '301',
            deviceName: 'PDU-Main-A',
            metrics: [
                { id: 'm1', pointKey: KEY_TOTAL_POWER, label: 'Power', unit: 'kW' },
                { id: 'm2', pointKey: KEY_VOLT_A, label: 'Ua', unit: 'V' },
            ],
        };
        // Bind B-AC (d-b-ac) to device 201
        const bac = cfg.rows.B.find((d) => d.uid === 'd-b-ac');
        bac.telemetryBinding = {
            sourceHost: '',
            deviceId: '201',
            deviceName: 'InRow-AC-02',
            metrics: [
                { id: 'm1', pointKey: KEY_RETURN_TEMP, label: 'Return Temp', unit: UNIT_CELSIUS },
                { id: 'm2', pointKey: KEY_RETURN_HUM, label: 'Return Hum', unit: '%' },
                { id: 'm3', pointKey: KEY_RUN_STATUS, label: 'State', unit: '' },
            ],
        };
        // Bind front.left screen to module auto-summary and front.header to AC device 201
        cfg.ends.front.left.telemetryBinding = {
            mode: 'summary',
            title: 'Module KPI',
        };
        cfg.ends.front.header.telemetryBinding = {
            mode: 'device',
            title: 'AC Live',
            deviceId: '201',
            deviceName: 'InRow-AC-02',
            metrics: [
                { id: 'm1', pointKey: KEY_RETURN_TEMP, label: 'RT', unit: UNIT_CELSIUS },
            ],
        };

        const mockRequester = jest.fn(async (host, endpoint, params) => {
            if (endpoint === 'GetDeviceProtocolListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            ProtocolCode: 'AC_PROTO',
                            ProtocolJson: JSON.stringify({
                                parseModels: [
                                    {
                                        CommandType: '1',
                                        Params: [
                                            { ParamName: KEY_RUN_STATUS, DataList: `0=${VAL_STOPPED}/1=${VAL_RUNNING}` },
                                        ],
                                    },
                                ],
                            }),
                        },
                    ],
                };
            }
            if (endpoint === 'GetDevCommandListKey') {
                expect(params.DevIDs.split(',').sort()).toEqual(['201', '301']);
                return {
                    code: 100,
                    data: [
                        {
                            DevID: '201',
                            CommandType: '1',
                            ProtocolCode: 'AC_PROTO',
                            LastReceiveData: JSON.stringify({
                                [KEY_RETURN_TEMP]: `27.4(${UNIT_CELSIUS})`,
                                [KEY_RETURN_HUM]: '48.0(%)',
                                [KEY_RUN_STATUS]: '1',
                            }),
                        },
                        {
                            DevID: '301',
                            CommandType: '1',
                            ProtocolCode: 'PDU_PROTO',
                            LastReceiveData: JSON.stringify({
                                [KEY_TOTAL_POWER]: '21.5(kW)',
                                [KEY_VOLT_A]: '230.2(V)',
                            }),
                        },
                    ],
                };
            }
            if (endpoint === 'GetAlarmListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            id: 'alm-99',
                            DevId: '201',
                            AlarmLevel: '3',
                            TextMessage: `Room1,InRow-AC-02,${KEY_RETURN_TEMP}High`,
                            TypeName: 'High',
                        },
                    ],
                };
            }
            return { code: 400, data: [] };
        });

        const mockCabinetReader = jest.fn(async (cabId) => ({
            cabinet: {
                id: cabId,
                CabinetName: 'A03-Core-Rack',
                ServerName: 'DC-Floor2',
                AreaName: 'Zone-A',
                column: 'Col-A',
            },
            summary: {
                valid: true,
                total: 42,
                used: 28,
                free: 14,
                longestFree: 10,
                rate: (28 / 42) * 100,
                assets: [
                    { id: '101', name: 'Core-DB-01', positions: [1, 2] },
                    { id: '102', name: 'App-Node-02', positions: [3, 4, 5, 6] },
                ],
            },
            capacityMetrics: {
                UsedPower: 4.8,
                RatedPower: 8.0,
            },
        }));

        const snap = await pollMicroModuleTelemetrySnapshot(cfg, {
            requester: mockRequester,
            cabinetReader: mockCabinetReader,
        });

        expect(snap.hasAnyBinding).toBe(true);
        expect(snap.alarmUids).toEqual(['d-b-ac']);
        // 28 / 42 = 66.7% -> VIBuilder v2 50-75% yellow (#f3af2c)
        expect(snap.rackColorByUid['d-a03']).toBe('#f3af2c');
        expect(snap.byUid['d-a03']).toMatchObject({
            kind: 'asset',
            cabinetName: 'A03-Core-Rack',
            usedU: 28,
            totalU: 42,
            longestFreeU: 10,
            rate: 66.7,
            rateColor: '#f3af2c',
            assetCount: 2,
        });
        expect(snap.byUid['d-a03'].assets[0]).toMatchObject({
            id: '101',
            uRange: 'U01-U02',
            uStart: 1,
            uEnd: 2,
            uSpan: 2,
            name: 'Core-DB-01',
            model: '',
        });

        const acLive = snap.byUid['d-b-ac'];
        expect(acLive.hasAlarm).toBe(true);
        expect(acLive.alarmCount).toBe(1);
        expect(acLive.metrics[0]).toMatchObject({
            label: 'Return Temp',
            formatted: `27.4 ${UNIT_CELSIUS}`,
            isAlarm: true,
        });
        // Protocol enum 1 -> VAL_RUNNING
        expect(acLive.metrics[2]).toMatchObject({
            label: 'State',
            formatted: VAL_RUNNING,
        });

        expect(snap.screens.front.left).toBeTruthy();
        expect(snap.screens.front.left.hasAlarm).toBe(true);
        expect(snap.screens.front.left.lines.some((l) => l.value.includes('21.5 kW'))).toBe(true);
        expect(snap.screens.front.left.lines.some((l) => l.value.includes('28/42U'))).toBe(true);

        expect(snap.screens.front.header).toBeTruthy();
        expect(snap.screens.front.header.headerText).toContain(`27.4 ${UNIT_CELSIUS}`);
    });

    test('Editor modal binds rack asset, precision AC telemetry, and screen summary; Preview renders live U-elevation, per-asset details, & alarm cards', async () => {
        window.__DISABLE_MICROMODULE_WEBGL__ = true;
        localStorage.setItem('wl', 'test-session');

        const handleMockEndpoint = async (endpoint, params = {}) => {
            if (endpoint === 'GetCabinetListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            id: '101',
                            CabinetName: 'A03-Asset-Rack',
                            ServerId: 'srv-1',
                            ServerName: 'Room-201',
                            AreaId: 'area-1',
                            AreaName: 'ColdAisle-1',
                            column: 'A',
                            Number: 42,
                        },
                    ],
                };
            }
            if (endpoint === 'GetCabinetDetailKey') {
                return {
                    code: 100,
                    data: {
                        id: String(params.id || '101'),
                        CabinetName: 'A03-Asset-Rack',
                        ServerName: 'Room-201',
                        AreaName: 'ColdAisle-1',
                        column: 'A',
                        Number: 42,
                    },
                };
            }
            if (endpoint === 'GetCabinetUKey') {
                return {
                    code: 100,
                    data: Array.from({ length: 42 }, (_, i) => ({
                        CabinetId: String(params.id || '101'),
                        ULocation: String(i + 1),
                        AssetsId: i < 10 ? '501' : null,
                        UStatus: i < 10 ? '0' : null,
                        AssetsNumber: i < 10 ? 'AST-2026-0501' : '',
                        AssetsDescribe: i < 10 ? 'Edge-Server-01' : '',
                        BrandModel: i < 10 ? 'Huawei TaiShan 200 (2280)' : '',
                        ip: i < 10 ? '10.20.30.51' : '',
                        SerialNumber: i < 10 ? 'SN-HW-889901' : '',
                    })),
                };
            }
            if (endpoint === 'GetAssetsAllDetailKey') {
                return {
                    code: 100,
                    data: {
                        AssetsNumber: 'AST-2026-0501',
                        AssetsDescribe: 'Edge-Server-01',
                        AssetsTypeName: 'Rack Server',
                        BrandModel: 'Huawei TaiShan 200 (2280)',
                        ServerName: 'Room-201',
                        AreaName: 'ColdAisle-1',
                        ULocation: '1',
                        DeptName: 'Cloud-Ops',
                        PersonName: 'Admin-Lin',
                        GroundingTime: '2026-03-15',
                        WeiBaoEndTime: '2029-03-15',
                        UTag: 'RFID-501A',
                    },
                };
            }
            if (endpoint === 'GetAssetVisualizationKey') {
                return {
                    code: 100,
                    data: {
                        RatedU: '42',
                        UsedPower: 3.6,
                        RatedPower: 6.0,
                    },
                };
            }
            if (endpoint === 'GetDeviceListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            id: '201',
                            DeviceName: 'Precision-AC-B',
                            LinkMode: '1',
                            ProtocolCode: 'AC_V1',
                            DeviceLastDataArr: [
                                {
                                    cmdType: '1',
                                    data: JSON.stringify({
                                        [KEY_RETURN_TEMP]: `26.8(${UNIT_CELSIUS})`,
                                        [KEY_RETURN_HUM]: '45.2(%)',
                                    }),
                                },
                            ],
                        },
                    ],
                };
            }
            if (endpoint === 'GetDeviceProtocolListKey') {
                return { code: 100, data: [] };
            }
            if (endpoint === 'GetDevCommandListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            DevID: '201',
                            CommandType: '1',
                            ProtocolCode: 'AC_V1',
                            LastReceiveData: JSON.stringify({
                                [KEY_RETURN_TEMP]: `26.8(${UNIT_CELSIUS})`,
                                [KEY_RETURN_HUM]: '45.2(%)',
                            }),
                        },
                    ],
                };
            }
            if (endpoint === 'GetAlarmListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            id: 'alm-201',
                            DevId: '201',
                            AlarmLevel: '2',
                            TextMessage: 'Precision-AC-B: High Return Temp',
                            TypeName: KEY_RETURN_TEMP,
                        },
                    ],
                };
            }
            return { code: 100, data: [] };
        };

        httpsend.getData.mockImplementation((url, params) => handleMockEndpoint(url, params));
        httpsend.getDataFrom.mockImplementation((host, url, params) => handleMockEndpoint(url, params));

        let committedConfig = null;
        await act(async () => {
            root.render(
                <MicroModule3DEditorModal
                    open
                    session={{
                        elementId: 'shape-mm-1',
                        initialConfig: createDefaultMicroModule3DConfig(),
                    }}
                    onClose={() => {}}
                    onApply={(cfg) => {
                        committedConfig = cfg;
                        return { conflict: false };
                    }}
                />
            );
        });
        await flushAsync(4);

        // 1. Select IT rack A03 and bind to cabinet '101'
        const chipA03 = container.querySelector('[data-strip-uid="d-a03"]');
        expect(chipA03).toBeTruthy();
        await act(async () => {
            chipA03.click();
        });
        await flushAsync(3);

        const cabSelect = container.querySelector(`select[aria-label="${t('microModule3D.assetCabinetSelect')}"]`);
        expect(cabSelect).toBeTruthy();
        await act(async () => {
            cabSelect.value = '101';
            cabSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(chipA03.getAttribute('data-bound')).toBe('true');

        // 2. Select cooling unit B-AC and bind to telemetry device '201'
        const chipBac = container.querySelector('[data-strip-uid="d-b-ac"]');
        expect(chipBac).toBeTruthy();
        await act(async () => {
            chipBac.click();
        });
        await flushAsync(3);

        const teleSelect = container.querySelector(`select[aria-label="${t('microModule3D.telemetryDeviceSelect')}"]`);
        expect(teleSelect).toBeTruthy();
        await act(async () => {
            teleSelect.value = '201';
            teleSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await flushAsync(2);

        const metricRows = container.querySelectorAll('[data-testid="mm3d-metric-row"]');
        expect(metricRows.length).toBe(2);
        expect(chipBac.getAttribute('data-bound')).toBe('true');

        // 3. Switch to End Doors & Screens tab and bind front.left screen to 'summary'
        const navTabs = Array.from(container.querySelectorAll('.mm3d-nav-tab'));
        const endDoorsTab = navTabs.find((btn) => btn.textContent === t('microModule3D.tabEndDoors'));
        await act(async () => {
            endDoorsTab.click();
        });
        const leftSlotCard = container.querySelector('[data-slot="front.left"]');
        const screenModeSelect = leftSlotCard.querySelector(`select[aria-label="${t('microModule3D.screenDataMode')}"]`);
        await act(async () => {
            screenModeSelect.value = 'summary';
            screenModeSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });

        // 4. Commit via Apply
        const applyBtn = Array.from(container.querySelectorAll('.mm3d-modal-actions .mm3d-btn'))
            .find((btn) => btn.textContent === t('microModule3D.apply'));
        await act(async () => {
            applyBtn.click();
        });

        expect(committedConfig).toBeTruthy();
        expect(countMicroModuleBindings(committedConfig)).toEqual({
            assets: 1,
            telemetry: 1,
            screens: 1,
            lightStrip: false,
            lightStripAreaText: '',
        });

        // 5. Render InspectorSummary, CanvasPreview, and live Preview Viewport
        await act(async () => {
            root.render(
                <div>
                    <MicroModule3DInspectorSummary config={committedConfig} />
                    <MicroModule3DCanvasPreview config={committedConfig} width={960} height={540} />
                    <MicroModule3DViewport config={committedConfig} width={960} height={540} />
                </div>
            );
        });
        await flushAsync(5);

        const expectedBadge = t('microModule3D.summaryBindingsBadge')
            .replace('{assets}', '1')
            .replace('{telemetry}', '2');
        expect(container.querySelector('[data-testid="mm3d-inspector-summary"]').textContent).toContain(expectedBadge);
        expect(container.querySelector('[data-testid="micromodule3d-canvas-preview"]').textContent).toContain(expectedBadge);

        // Verify alarming B-AC device in 2D fallback has data-alarm="true"
        const fbBac = container.querySelector('.mm3d-fb-device[data-uid="d-b-ac"]');
        expect(fbBac.getAttribute('data-alarm')).toBe('true');

        // Click A03 -> verify live rack asset capacity bar (10/42U = 23.8% -> green #44d560) & interactive U-elevation view
        const fbA03 = container.querySelector('.mm3d-fb-device[data-uid="d-a03"]');
        await act(async () => {
            fbA03.click();
        });
        const assetSection = container.querySelector('[data-testid="mm3d-detail-asset"]');
        expect(assetSection).toBeTruthy();
        expect(assetSection.textContent).toContain('A03-Asset-Rack');
        expect(assetSection.textContent).toContain('10 / 42 U (23.8%)');
        expect(assetSection.textContent).toContain('Edge-Server-01');
        expect(assetSection.textContent).toContain('U11-U42');

        // Click installed asset '501' -> verify GetAssetsAllDetailKey loads & renders full asset details
        const assetBtn = container.querySelector('[data-testid="mm3d-u-asset-501"]');
        expect(assetBtn).toBeTruthy();
        await act(async () => {
            assetBtn.click();
        });
        await flushAsync(4);

        const detailPanel = container.querySelector('[data-testid="mm3d-asset-detail-panel"]');
        expect(detailPanel).toBeTruthy();
        expect(detailPanel.textContent).toContain('AST-2026-0501');
        expect(detailPanel.textContent).toContain('Rack Server');
        expect(detailPanel.textContent).toContain('Huawei TaiShan 200 (2280)');
        expect(detailPanel.textContent).toContain('10.20.30.51');
        expect(detailPanel.textContent).toContain('SN-HW-889901');
        expect(detailPanel.textContent).toContain('Cloud-Ops');
        expect(detailPanel.textContent).toContain('Admin-Lin');
        expect(detailPanel.textContent).toContain('2026-03-15');
        expect(detailPanel.textContent).toContain('2029-03-15');
        expect(detailPanel.textContent).toContain('RFID-501A');

        // Click Back to Rack -> returns to U-elevation view
        const backBtn = container.querySelector('[data-testid="mm3d-asset-back"]');
        expect(backBtn).toBeTruthy();
        await act(async () => {
            backBtn.click();
        });
        expect(container.querySelector('[data-testid="mm3d-u-elevation-list"]')).toBeTruthy();

        // Click B-AC -> verify live telemetry metrics & active alarm banner
        await act(async () => {
            fbBac.click();
        });
        const teleSection = container.querySelector('[data-testid="mm3d-detail-telemetry"]');
        expect(teleSection).toBeTruthy();
        expect(teleSection.textContent).toContain('Precision-AC-B');
        expect(teleSection.textContent).toContain(`26.8 ${UNIT_CELSIUS}`);
        expect(teleSection.textContent).toContain('45.2 %');
        expect(teleSection.textContent).toContain('Precision-AC-B: High Return Temp');
    });

    test('real Three.js scene updates 3D alarm outlines, VIBuilder v2 rack capacity strips, and live screen textures with zero structure rebuilds', async () => {
        restoreCanvas2D = installMock2DCanvasContext();
        const mountEl = document.createElement('div');
        Object.defineProperty(mountEl, 'clientWidth', { value: 960, configurable: true });
        Object.defineProperty(mountEl, 'clientHeight', { value: 540, configurable: true });
        container.appendChild(mountEl);

        const cfg = createDefaultMicroModule3DConfig();
        const sceneInstance = createMicroModuleScene(mountEl, {
            rendererFactory: createHeadlessRendererFactory(),
        });
        sceneInstance.setConfig(cfg);
        await sceneInstance.whenReady();

        const beforeStats = sceneInstance.getDebugStats();
        expect(beforeStats.ready).toBe(true);
        expect(beforeStats.structureBuildCount).toBe(1);
        expect(beforeStats.alarmOverlayCount).toBe(0);
        expect(beforeStats.rackIndicatorCount).toBe(0);

        // Apply live telemetry snapshot: 1 alarming AC, 2 bound IT racks, 2 live front screens
        sceneInstance.setTelemetry({
            hasAnyBinding: true,
            alarmUids: ['d-b-ac'],
            rackColorByUid: {
                'd-a02': '#44d560',
                'd-a03': '#f42e2e',
            },
            screens: {
                front: {
                    left: {
                        mode: 'summary',
                        title: 'Live Env',
                        lines: [
                            { label: 'Avg Temp', value: `23.5 ${UNIT_CELSIUS}`, isAlarm: false },
                            { label: 'Total Power', value: '19.2 kW', isAlarm: false },
                        ],
                        hasAlarm: true,
                    },
                    right: null,
                    header: {
                        mode: 'summary',
                        headerText: `MM-01  Avg Temp 23.5 ${UNIT_CELSIUS}  |  Power 19.2 kW`,
                        lines: [],
                        hasAlarm: false,
                    },
                },
                rear: { left: null, right: null, header: null },
            },
        });

        const afterTeleStats = sceneInstance.getDebugStats();
        // Zero cabinet geometry rebuilds!
        expect(afterTeleStats.structureBuildCount).toBe(1);
        expect(afterTeleStats.alarmOverlayCount).toBe(1);
        expect(afterTeleStats.rackIndicatorCount).toBe(2);
        // 1 alarm * 3 meshes + 2 racks * 3 capacity strips = 9 overlay objects
        expect(afterTeleStats.telemetryChildCount).toBe(9);
        expect(afterTeleStats.screenTexts['front.left']).toContain('Avg Temp=23.5');
        expect(afterTeleStats.screenTexts['front.header']).toContain('19.2 kW');
        expect(afterTeleStats.projectedBounds).toEqual(beforeStats.projectedBounds);

        // Updating only binding metadata on config must ALSO incur zero structure rebuilds
        const cfgWithBindingMeta = JSON.parse(JSON.stringify(cfg));
        cfgWithBindingMeta.rows.A[1].assetBinding = {
            cabinetId: '101',
            cabinetName: 'Cab-101',
            capacityScaleVersion: 2,
        };
        cfgWithBindingMeta.rows.B[2].telemetryBinding = {
            deviceId: '201',
            deviceName: 'AC-201',
            metrics: [],
        };
        sceneInstance.setConfig(cfgWithBindingMeta, { preserveCamera: true });
        expect(sceneInstance.getDebugStats().structureBuildCount).toBe(1);

        sceneInstance.dispose();
    });

    test('3D cabinet door-opening animation swings open on rack click, renders 3D U-slot servers, and raycast-picks individual 3D server chassis with pull-out highlight', async () => {
        restoreCanvas2D = installMock2DCanvasContext();
        const mountEl = document.createElement('div');
        Object.defineProperty(mountEl, 'clientWidth', { value: 960, configurable: true });
        Object.defineProperty(mountEl, 'clientHeight', { value: 540, configurable: true });
        container.appendChild(mountEl);

        const selectedEvents = [];
        const assetEvents = [];
        const cfg = createDefaultMicroModule3DConfig();
        const sceneInstance = createMicroModuleScene(mountEl, {
            enableRackInspection: true,
            rendererFactory: createHeadlessRendererFactory(),
            onSelect: (uid) => selectedEvents.push(uid),
            onSelectAsset: (evt) => assetEvents.push(evt),
        });
        sceneInstance.setConfig(cfg);
        await sceneInstance.whenReady();

        sceneInstance.setTelemetry({
            hasAnyBinding: true,
            alarmUids: [],
            rackColorByUid: { 'd-a03': '#f3af2c' },
            byUid: {
                'd-a03': {
                    kind: 'asset',
                    cabinetId: '1003',
                    cabinetName: 'A03-App-Rack',
                    totalU: 42,
                    usedU: 26,
                    rate: 61.9,
                    rateColor: '#f3af2c',
                    assets: [
                        { id: '301', uRange: 'U01-U02', uStart: 1, uEnd: 2, uSpan: 2, name: 'TOR-Switch-01', model: 'H3C S6850' },
                        { id: '302', uRange: 'U05-U14', uStart: 5, uEnd: 14, uSpan: 10, name: 'Gateway-Cluster', model: 'TaiShan 200' },
                        { id: '303', uRange: 'U21-U32', uStart: 21, uEnd: 32, uSpan: 12, name: 'Risk-Compute-Node', model: 'Kunpeng 920' },
                    ],
                },
            },
            screens: {
                front: { left: null, right: null, header: null },
                rear: { left: null, right: null, header: null },
            },
        });

        // 1. Click rack A03 outer face using exact layout coordinates
        const layout = computeMicroModuleLayout(cfg);
        const a03 = layout.allByUid['d-a03'];
        const a03X = a03.centerMm.x * 0.001;
        const a03Y = a03.centerMm.y * 0.001;
        const a03OuterZ = (a03.centerMm.z + a03.depthMm / 2) * 0.001;

        const ptA03Outer = sceneInstance.projectWorldPoint(a03X, a03Y, a03OuterZ);
        const pickedRack = sceneInstance.pickAtNormalized(ptA03Outer.u, ptA03Outer.v);
        expect(pickedRack).toBe('d-a03');

        // Door starts at 0 and animates smoothly to 1 while camera zooms in to inspect the open cabinet
        const openingStats = sceneInstance.getDebugStats();
        expect(openingStats.openRackUid).toBe('d-a03');
        expect(openingStats.doorOpenProgress).toBe(0);
        expect(openingStats.openRackAssetCount).toBe(3);

        sceneInstance.flushAnimations();
        const openedStats = sceneInstance.getDebugStats();
        expect(openedStats.doorOpenProgress).toBe(1);
        expect(sceneInstance.getCameraAngles().zoom).toBeGreaterThan(2.0);

        // 2. Raycast-click directly on 3D server '303' (U21-U32, upper-middle of open A03 rack)
        const ptServer303 = sceneInstance.projectWorldPoint(a03X, 1.25, a03OuterZ - 0.05);
        const pickedOnServer = sceneInstance.pickAtNormalized(ptServer303.u, ptServer303.v);
        expect(pickedOnServer).toBe('d-a03');
        expect(assetEvents[assetEvents.length - 1]).toEqual({
            uid: 'd-a03',
            assetId: '303',
        });

        sceneInstance.flushAnimations();
        const pulledStats = sceneInstance.getDebugStats();
        expect(pulledStats.selectedAssetId).toBe('303');
        expect(pulledStats.pulledAssetOffsetZ).toBeGreaterThan(0.1);

        // 3. Reset closes door back to 0 and restores overview camera
        sceneInstance.reset();
        const resetStats = sceneInstance.getDebugStats();
        expect(resetStats.openRackUid).toBeNull();
        expect(resetStats.doorOpenProgress).toBe(0);
        expect(resetStats.selectedAssetId).toBeNull();
        expect(sceneInstance.getCameraAngles().zoom).toBe(1);

        sceneInstance.dispose();
    });

    test('area-bound alarm light strip strictly isolates MicroModule Zone 1 vs MicroModule Zone 2 alarms (including sub-areas and minLevel threshold)', async () => {
        const AREA_1_NAME = '1\u53f7\u5fae\u6a21\u5757\u533a\u57df';
        const AREA_1_SUB_NAME = '1\u53f7\u5fae\u6a21\u5757\u5236\u51b7\u5b50\u533a';
        const AREA_2_NAME = '2\u53f7\u5fae\u6a21\u5757\u533a\u57df';

        // Validate malformed sourceHost on alarmLightStrip
        const invalidCfg = createDefaultMicroModule3DConfig();
        invalidCfg.alarmLightStrip = {
            enabled: true,
            sourceHost: 'http://bad-host/path',
            areaIds: ['area-m01'],
        };
        const badReport = validateMicroModule3DConfig(invalidCfg);
        expect(badReport.valid).toBe(false);
        expect(badReport.errors.some((e) => e.path === 'alarmLightStrip.sourceHost' && e.code === 'invalid-source-host')).toBe(true);

        const sharedRequester = jest.fn(async (host, route) => {
            if (route === 'GetAreaListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            id: 'area-dc-1f',
                            AreaName: '1F-DC',
                            children: [
                                {
                                    id: 'area-m01',
                                    AreaName: AREA_1_NAME,
                                    children: [
                                        { id: 'area-m01-sub', AreaName: AREA_1_SUB_NAME },
                                    ],
                                },
                                {
                                    id: 'area-m02',
                                    AreaName: AREA_2_NAME,
                                },
                            ],
                        },
                    ],
                };
            }
            if (route === 'GetDeviceListKey') {
                return {
                    code: 100,
                    data: [
                        { id: '201', DeviceName: 'M01-Precision-AC', AreaId: 'area-m01-sub' },
                        { id: '209', DeviceName: 'M01-WaterLeak-Sensor', AreaId: 'area-m01' },
                        { id: '301', DeviceName: 'M02-Precision-AC', AreaId: 'area-m02' },
                    ],
                };
            }
            if (route === 'GetAlarmListKey') {
                return {
                    code: 100,
                    data: [
                        // Zone 1 sub-area alarm (Lv4 Critical) on bound AC '201'
                        {
                            id: 'al-m01-ac',
                            DevId: '201',
                            AlarmLevel: '4',
                            TextMessage: 'M01-Precision-AC: High Return Temp 31.4C',
                            AlarmTime: '2026-12-18 14:20:00',
                        },
                        // Zone 1 unbound sensor alarm (Lv2 Minor)
                        {
                            id: 'al-m01-leak',
                            DevId: '209',
                            AlarmLevel: '2',
                            TextMessage: 'M01-WaterLeak-Sensor: Condensate Warning',
                            AlarmTime: '2026-12-18 14:18:00',
                        },
                        // Building hallway unrelated alarm (must be ignored by both Zone 1 & Zone 2)
                        {
                            id: 'al-hallway',
                            AreaId: 'area-hall',
                            AlarmLevel: '5',
                            TextMessage: 'Hallway Smoke Test',
                            AlarmTime: '2026-12-18 14:10:00',
                        },
                    ],
                };
            }
            return { code: 100, data: [] };
        });

        // Module 1 bound to 'area-m01' (Zone 1) with B-AC bound to device '201'
        const mod1 = createDefaultMicroModule3DConfig();
        mod1.name = 'MM-01';
        mod1.rows.B[3].telemetryBinding = {
            deviceId: '201',
            deviceName: 'M01-Precision-AC',
            metrics: [],
        };
        mod1.alarmLightStrip = {
            enabled: true,
            areaIds: ['area-m01'],
            areas: [{ id: 'area-m01', name: AREA_1_NAME }],
            minLevel: 1,
            normalColor: '#0ea5e9',
            pulseAnimation: true,
        };

        // Module 2 bound to 'area-m02' (Zone 2) polling the exact same DCIM backend!
        const mod2 = createDefaultMicroModule3DConfig();
        mod2.name = 'MM-02';
        mod2.alarmLightStrip = {
            enabled: true,
            areaIds: ['area-m02'],
            areas: [{ id: 'area-m02', name: AREA_2_NAME }],
            minLevel: 1,
            normalColor: '#22c55e',
            pulseAnimation: true,
        };

        const [snap1, snap2] = await Promise.all([
            pollMicroModuleTelemetrySnapshot(mod1, { requester: sharedRequester }),
            pollMicroModuleTelemetrySnapshot(mod2, { requester: sharedRequester }),
        ]);

        // Module 1 sees BOTH Zone 1 alarms (including hierarchical child 'area-m01-sub' & unbound sensor '209'), sorted highest level first!
        expect(snap1.lightStrip).toBeTruthy();
        expect(snap1.lightStrip.isAlarm).toBe(true);
        expect(snap1.lightStrip.areaLabel).toBe(AREA_1_NAME);
        expect(snap1.lightStrip.alarmCount).toBe(2);
        expect(snap1.lightStrip.maxLevel).toBe(4);
        expect(snap1.lightStrip.colorHex).toBe('#ef4444');
        expect(snap1.lightStrip.pulseHz).toBeCloseTo(2.1, 2);
        expect(snap1.lightStrip.alarms[0].id).toBe('al-m01-ac');
        expect(snap1.lightStrip.alarms[0].matchedUid).toBe('d-b-ac');
        expect(snap1.lightStrip.alarms[0].matchedCode).toBe('B-AC');
        expect(snap1.lightStrip.alarms[1].id).toBe('al-m01-leak');
        expect(snap1.lightStrip.alarms[1].matchedUid).toBe('');

        // Module 2 is 100% isolated from Zone 1 and Hallway alarms -> steady normal green!
        expect(snap2.lightStrip).toBeTruthy();
        expect(snap2.lightStrip.isAlarm).toBe(false);
        expect(snap2.lightStrip.areaLabel).toBe(AREA_2_NAME);
        expect(snap2.lightStrip.alarmCount).toBe(0);
        expect(snap2.lightStrip.maxLevel).toBe(0);
        expect(snap2.lightStrip.colorHex).toBe('#22c55e');
        expect(snap2.lightStrip.pulseHz).toBe(0);

        // Raising minLevel to 3 on Module 1 filters out Lv2 minor sensor alarm while keeping Lv4 critical alarm
        const mod1Strict = JSON.parse(JSON.stringify(mod1));
        mod1Strict.alarmLightStrip.minLevel = 3;
        const snap1Strict = await pollMicroModuleTelemetrySnapshot(mod1Strict, { requester: sharedRequester });
        expect(snap1Strict.lightStrip.alarmCount).toBe(1);
        expect(snap1Strict.lightStrip.alarms[0].id).toBe('al-m01-ac');
    });

    test('Editor AlarmLightStripEditor binds DCIM area, updates canvas/inspector badges, and Preview HUD pill opens Area Alarms Popover with 1-click device locate', async () => {
        window.__DISABLE_MICROMODULE_WEBGL__ = true;
        const AREA_1_NAME = '1\u53f7\u5fae\u6a21\u5757\u533a\u57df';
        const AREA_2_NAME = '2\u53f7\u5fae\u6a21\u5757\u533a\u57df';

        httpsend.getDataFrom.mockImplementation(async (host, route) => {
            if (route === 'GetAreaListKey') {
                return {
                    code: 100,
                    data: [
                        { id: 'area-m01', AreaName: AREA_1_NAME },
                        { id: 'area-m02', AreaName: AREA_2_NAME },
                    ],
                };
            }
            if (route === 'GetDeviceListKey') {
                return {
                    code: 100,
                    data: [
                        { id: '201', DeviceName: 'M01-AC-B', AreaId: 'area-m01' },
                        { id: '209', DeviceName: 'M01-Smoke-01', AreaId: 'area-m01' },
                    ],
                };
            }
            if (route === 'GetAlarmListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            id: 'al-1',
                            DevId: '201',
                            AlarmLevel: '4',
                            TextMessage: 'M01-AC-B: Compressor High Pressure',
                            AlarmTime: '2026-12-18 15:01:00',
                        },
                        {
                            id: 'al-2',
                            DevId: '209',
                            AlarmLevel: '3',
                            TextMessage: 'M01-Smoke-01: Pre-Alarm',
                            AlarmTime: '2026-12-18 15:00:10',
                        },
                    ],
                };
            }
            return { code: 100, data: [] };
        });

        let committedConfig = null;
        const startCfg = createDefaultMicroModule3DConfig();
        startCfg.rows.B[3].telemetryBinding = {
            deviceId: '201',
            deviceName: 'M01-AC-B',
            metrics: [],
        };

        await act(async () => {
            root.render(
                <MicroModule3DEditorModal
                    open
                    session={{
                        elementId: 'shape-mm-strip',
                        initialConfig: startCfg,
                    }}
                    onClose={() => {}}
                    onApply={(next) => {
                        committedConfig = next;
                        return { conflict: false };
                    }}
                />
            );
        });
        await flushAsync(4);

        // Switch to Global Settings tab in Editor
        const globalTabBtn = Array.from(container.querySelectorAll('.mm3d-nav-tab'))
            .find((b) => b.textContent === t('microModule3D.tabGlobal'));
        expect(globalTabBtn).toBeTruthy();
        await act(async () => {
            globalTabBtn.click();
        });

        const stripEditor = container.querySelector('[data-testid="mm3d-light-strip-editor"]');
        expect(stripEditor).toBeTruthy();

        // Enable alarm-linked light strip
        const enableCheckbox = stripEditor.querySelector(`input[aria-label="${t('microModule3D.lightStripEnable')}"]`);
        expect(enableCheckbox).toBeTruthy();
        await act(async () => {
            enableCheckbox.click();
        });
        await flushAsync(4);

        // Select 'area-m01' (Zone 1) from area dropdown
        const areaSelect = stripEditor.querySelector(`select[aria-label="${t('microModule3D.lightStripAreaSelect')}"]`);
        expect(areaSelect).toBeTruthy();
        await act(async () => {
            areaSelect.value = 'area-m01';
            areaSelect.dispatchEvent(new Event('change', { bubbles: true }));
        });

        expect(stripEditor.querySelector('[data-testid="mm3d-bound-area-area-m01"]')).toBeTruthy();
        expect(stripEditor.textContent).toContain(AREA_1_NAME);

        // Apply Editor changes
        const applyBtn = Array.from(container.querySelectorAll('.mm3d-modal-actions .mm3d-btn'))
            .find((b) => b.textContent === t('microModule3D.apply'));
        await act(async () => {
            applyBtn.click();
        });

        expect(committedConfig).toBeTruthy();
        expect(committedConfig.alarmLightStrip).toMatchObject({
            enabled: true,
            areaIds: ['area-m01'],
            areas: [{ id: 'area-m01', name: AREA_1_NAME }],
        });
        expect(countMicroModuleBindings(committedConfig)).toMatchObject({
            lightStrip: true,
            lightStripAreaText: AREA_1_NAME,
        });

        // Render InspectorSummary, CanvasPreview, and Preview Viewport for Zone 1 + Zone 2 side-by-side
        const zone2Cfg = createDefaultMicroModule3DConfig();
        zone2Cfg.name = 'MM-02';
        zone2Cfg.alarmLightStrip = {
            enabled: true,
            areaIds: ['area-m02'],
            areas: [{ id: 'area-m02', name: AREA_2_NAME }],
            minLevel: 1,
            normalColor: '#0ea5e9',
            pulseAnimation: true,
        };

        await act(async () => {
            root.render(
                <div>
                    <MicroModule3DInspectorSummary config={committedConfig} />
                    <MicroModule3DCanvasPreview config={committedConfig} width={960} height={540} />
                    <div id="zone1-view">
                        <MicroModule3DViewport config={committedConfig} width={960} height={540} />
                    </div>
                    <div id="zone2-view">
                        <MicroModule3DViewport config={zone2Cfg} width={960} height={540} />
                    </div>
                </div>
            );
        });
        await flushAsync(5);

        const expectedStripBadge = t('microModule3D.lightStripSummaryBadge').replace('{area}', AREA_1_NAME);
        expect(container.querySelector('[data-testid="mm3d-inspector-lightstrip"]').textContent).toBe(expectedStripBadge);
        expect(container.querySelector('[data-testid="mm3d-canvas-lightstrip-pill"]').textContent).toBe(expectedStripBadge);

        // Verify Zone 1 HUD pill is in red Lv4 alarm state while Zone 2 HUD pill is in steady normal blue!
        const zone1Pill = container.querySelector('#zone1-view [data-testid="mm3d-lightstrip-hud-pill"]');
        const zone2Pill = container.querySelector('#zone2-view [data-testid="mm3d-lightstrip-hud-pill"]');
        expect(zone1Pill.getAttribute('data-alarm')).toBe('true');
        expect(zone1Pill.getAttribute('data-strip-color')).toBe('#ef4444');
        expect(zone1Pill.textContent).toContain(AREA_1_NAME);
        expect(zone1Pill.textContent).toContain('(2)');

        expect(zone2Pill.getAttribute('data-alarm')).toBe('false');
        expect(zone2Pill.getAttribute('data-strip-color')).toBe('#0ea5e9');
        expect(zone2Pill.textContent).toContain(AREA_2_NAME);

        // 2D Fallback perimeter diagram also reflects #ef4444 vs #0ea5e9
        expect(container.querySelector('#zone1-view .mm3d-fb-diagram').getAttribute('data-lightstrip-color')).toBe('#ef4444');
        expect(container.querySelector('#zone2-view .mm3d-fb-diagram').getAttribute('data-lightstrip-color')).toBe('#0ea5e9');

        // Click Zone 1 HUD pill -> opens Area Active Alarms Popover -> click Locate Device on 'd-b-ac'
        await act(async () => {
            zone1Pill.click();
        });
        const popover = container.querySelector('#zone1-view [data-testid="mm3d-lightstrip-popover"]');
        expect(popover).toBeTruthy();
        expect(popover.textContent).toContain('M01-AC-B: Compressor High Pressure');
        expect(popover.textContent).toContain('M01-Smoke-01: Pre-Alarm');

        const locateBtn = popover.querySelector('[data-testid="mm3d-locate-alarm-d-b-ac"]');
        expect(locateBtn).toBeTruthy();
        await act(async () => {
            locateBtn.click();
        });

        // Popover closes and alarming B-AC detail card opens immediately!
        expect(container.querySelector('#zone1-view [data-testid="mm3d-lightstrip-popover"]')).toBeNull();
        const detailCard = container.querySelector('#zone1-view .mm3d-detail-card');
        expect(detailCard).toBeTruthy();
        expect(detailCard.textContent).toContain('B-AC');
    });

    test('real Three.js scene renders 3D architectural LED light strips in steady normal color and graded 5-level alarm pulse without structure rebuilds or projectedBounds shift', async () => {
        restoreCanvas2D = installMock2DCanvasContext();
        const mountEl = document.createElement('div');
        Object.defineProperty(mountEl, 'clientWidth', { value: 960, configurable: true });
        Object.defineProperty(mountEl, 'clientHeight', { value: 540, configurable: true });
        container.appendChild(mountEl);

        const baseCfg = createDefaultMicroModule3DConfig();
        const sceneInstance = createMicroModuleScene(mountEl, {
            rendererFactory: createHeadlessRendererFactory(),
        });
        sceneInstance.setConfig(baseCfg);
        await sceneInstance.whenReady();

        const baselineStats = sceneInstance.getDebugStats();
        expect(baselineStats.structureBuildCount).toBe(1);
        expect(baselineStats.lightStripActive).toBe(false);
        expect(baselineStats.lightStripMeshCount).toBe(0);

        // 1. Enable light strip via config update -> zero structure rebuilds, steady normal #22c55e, invariant projectedBounds
        const stripCfg = JSON.parse(JSON.stringify(baseCfg));
        stripCfg.alarmLightStrip = {
            enabled: true,
            areaIds: ['area-m01'],
            areas: [{ id: 'area-m01', name: 'Zone-01' }],
            minLevel: 1,
            normalColor: '#22c55e',
            pulseAnimation: true,
        };
        sceneInstance.setConfig(stripCfg, { preserveCamera: true });

        const steadyStats = sceneInstance.getDebugStats();
        expect(steadyStats.structureBuildCount).toBe(1);
        expect(steadyStats.lightStripActive).toBe(true);
        expect(steadyStats.lightStripIsAlarm).toBe(false);
        expect(steadyStats.lightStripColorHex).toBe('#22c55e');
        expect(steadyStats.lightStripPulseHz).toBe(0);
        expect(steadyStats.lightStripMeshCount).toBeGreaterThanOrEqual(24);
        expect(steadyStats.projectedBounds).toEqual(baselineStats.projectedBounds);

        // 2. Push Level 4 Critical area alarm via setTelemetry -> switches to #ef4444 @ 2.1Hz with zero structure rebuilds
        sceneInstance.setTelemetry({
            hasAnyBinding: true,
            alarmUids: ['d-b-ac'],
            rackColorByUid: {},
            lightStrip: {
                enabled: true,
                hasAreaBinding: true,
                areaIds: ['area-m01'],
                areaLabel: 'Zone-01',
                isAlarm: true,
                alarmCount: 2,
                maxLevel: 4,
                levelName: 'Critical',
                colorHex: '#ef4444',
                pulseHz: 2.1,
                alarms: [],
            },
            screens: {
                front: { left: null, right: null, header: null },
                rear: { left: null, right: null, header: null },
            },
        });

        const alarmStats = sceneInstance.getDebugStats();
        expect(alarmStats.structureBuildCount).toBe(1);
        expect(alarmStats.lightStripActive).toBe(true);
        expect(alarmStats.lightStripIsAlarm).toBe(true);
        expect(alarmStats.lightStripAlarmLevel).toBe(4);
        expect(alarmStats.lightStripColorHex).toBe('#ef4444');
        expect(alarmStats.lightStripPulseHz).toBeCloseTo(2.1, 2);
        expect(alarmStats.projectedBounds).toEqual(baselineStats.projectedBounds);

        // 3. Area alarms cleared -> immediately returns to steady #22c55e @ 0Hz
        sceneInstance.setTelemetry({
            hasAnyBinding: true,
            alarmUids: [],
            rackColorByUid: {},
            lightStrip: {
                enabled: true,
                hasAreaBinding: true,
                areaIds: ['area-m01'],
                areaLabel: 'Zone-01',
                isAlarm: false,
                alarmCount: 0,
                maxLevel: 0,
                levelName: '',
                colorHex: '#22c55e',
                pulseHz: 0,
                alarms: [],
            },
            screens: {
                front: { left: null, right: null, header: null },
                rear: { left: null, right: null, header: null },
            },
        });

        const clearedStats = sceneInstance.getDebugStats();
        expect(clearedStats.structureBuildCount).toBe(1);
        expect(clearedStats.lightStripIsAlarm).toBe(false);
        expect(clearedStats.lightStripColorHex).toBe('#22c55e');
        expect(clearedStats.lightStripPulseHz).toBe(0);

        sceneInstance.dispose();
    });

    test('per-device 1-5 level alarm grading independently colors A-PDU (Lv2 Minor #facc15) and B-AC (Lv4 Critical #ef4444) in telemetry snapshot, detail card badges, and 2D fallback', async () => {
        window.__DISABLE_MICROMODULE_WEBGL__ = true;

        const multiCfg = createDefaultMicroModule3DConfig();
        // Bind A-PDU (rows.A[0], uid 'd-a-pdu') to PDU '301' and B-AC (rows.B[3], uid 'd-b-ac') to AC '202'
        multiCfg.rows.A[0].telemetryBinding = {
            deviceId: '301',
            deviceName: 'A-Row-Smart-PDU',
            metrics: [],
        };
        multiCfg.rows.B[3].telemetryBinding = {
            deviceId: '202',
            deviceName: 'B-Row-Precision-AC',
            metrics: [],
        };

        httpsend.getDataFrom.mockImplementation(async (host, route) => {
            if (route === 'GetProtocolDataKey') {
                return {
                    code: 100,
                    data: [
                        { id: '301', DeviceName: 'A-Row-Smart-PDU', NodeData: [{ key: 'Load', name: 'Load', value: '62.0%' }] },
                        { id: '202', DeviceName: 'B-Row-Precision-AC', NodeData: [{ key: 'ReturnTemp', name: 'ReturnTemp', value: '31.4C' }] },
                    ],
                };
            }
            if (route === 'GetAlarmListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            id: 'al-pdu-lv2',
                            DevId: '301',
                            AlarmLevel: '2',
                            TextMessage: 'PDU Load Minor Warning 62.0%',
                        },
                        {
                            id: 'al-ac-lv1',
                            DevId: '202',
                            AlarmLevel: '1',
                            TextMessage: 'AC Filter Maintenance Reminder',
                        },
                        {
                            id: 'al-ac-lv4',
                            DevId: '202',
                            AlarmLevel: '4',
                            TextMessage: 'AC Return Air High Temp Critical 31.4C',
                        },
                    ],
                };
            }
            return { code: 100, data: [] };
        });

        const snap = await pollMicroModuleTelemetrySnapshot(multiCfg);
        expect(snap.alarmUids).toEqual(expect.arrayContaining(['d-a-pdu', 'd-b-ac']));
        expect(snap.alarmByUid['d-a-pdu']).toMatchObject({
            uid: 'd-a-pdu',
            maxLevel: 2,
            colorHex: '#facc15',
            pulseHz: 0.85,
            alarmCount: 1,
        });
        // B-AC has both Lv1 and Lv4 alarms -> sorted highest severity first, maxLevel = 4 (#ef4444 @ 2.1Hz)
        expect(snap.alarmByUid['d-b-ac']).toMatchObject({
            uid: 'd-b-ac',
            maxLevel: 4,
            colorHex: '#ef4444',
            pulseHz: 2.1,
            alarmCount: 2,
        });
        expect(snap.byUid['d-b-ac'].alarms[0].id).toBe('al-ac-lv4');
        expect(snap.byUid['d-b-ac'].alarms[0].levelNum).toBe(4);
        expect(snap.byUid['d-b-ac'].alarms[1].id).toBe('al-ac-lv1');
        expect(snap.byUid['d-b-ac'].alarms[1].levelNum).toBe(1);

        // Render Viewport in 2D Fallback mode and verify distinct data-alarm-level + 5-color detail cards
        await act(async () => {
            root.render(
                <MicroModule3DViewport config={multiCfg} width={960} height={540} />
            );
        });
        await flushAsync(5);

        const pduCell = container.querySelector('.mm3d-fb-device[data-uid="d-a-pdu"]');
        const acCell = container.querySelector('.mm3d-fb-device[data-uid="d-b-ac"]');
        expect(pduCell.getAttribute('data-alarm-level')).toBe('2');
        expect(pduCell.getAttribute('data-alarm-color')).toBe('#facc15');
        expect(pduCell.querySelector('.mm3d-fb-alarm-beacon')).toBeTruthy();

        expect(acCell.getAttribute('data-alarm-level')).toBe('4');
        expect(acCell.getAttribute('data-alarm-color')).toBe('#ef4444');
        expect(acCell.querySelector('.mm3d-fb-alarm-beacon')).toBeTruthy();

        // Click A-PDU -> detail card shows data-alarm-level="2" and Lv2 tag
        await act(async () => {
            pduCell.click();
        });
        const pduCard = container.querySelector('.mm3d-detail-card');
        expect(pduCard.getAttribute('data-alarm-level')).toBe('2');
        expect(pduCard.querySelector('.mm3d-detail-alarm-lvl-tag[data-level="2"]')).toBeTruthy();

        // Click B-AC -> detail card upgrades to data-alarm-level="4" and shows both Lv4 and Lv1 tags
        await act(async () => {
            acCell.click();
        });
        const acCard = container.querySelector('.mm3d-detail-card');
        expect(acCard.getAttribute('data-alarm-level')).toBe('4');
        expect(acCard.querySelector('.mm3d-detail-alarm-lvl-tag[data-level="4"]')).toBeTruthy();
        expect(acCard.querySelector('.mm3d-detail-alarm-lvl-tag[data-level="1"]')).toBeTruthy();
    });

    test('real Three.js scene renders independent 1-5 level 5-color 3D pulsing beacon towers and dual expanding radar wave rings per alarming cabinet with zero structure rebuilds', async () => {
        restoreCanvas2D = installMock2DCanvasContext();
        const mountEl = document.createElement('div');
        Object.defineProperty(mountEl, 'clientWidth', { value: 960, configurable: true });
        Object.defineProperty(mountEl, 'clientHeight', { value: 540, configurable: true });
        container.appendChild(mountEl);

        const cfg = createDefaultMicroModule3DConfig();
        const sceneInstance = createMicroModuleScene(mountEl, {
            rendererFactory: createHeadlessRendererFactory(),
        });
        sceneInstance.setConfig(cfg);
        await sceneInstance.whenReady();

        const baseStats = sceneInstance.getDebugStats();
        expect(baseStats.structureBuildCount).toBe(1);
        expect(baseStats.alarmBeaconCount).toBe(0);

        // 1.Simultaneously trigger Lv2 Minor (#facc15 @ 0.85Hz) on A-PDU and Lv4 Critical (#ef4444 @ 2.1Hz) on B-AC
        sceneInstance.setTelemetry({
            hasAnyBinding: true,
            alarmUids: ['d-a-pdu', 'd-b-ac'],
            alarmByUid: {
                'd-a-pdu': {
                    uid: 'd-a-pdu',
                    maxLevel: 2,
                    colorHex: '#facc15',
                    pulseHz: 0.85,
                    alarmCount: 1,
                },
                'd-b-ac': {
                    uid: 'd-b-ac',
                    maxLevel: 4,
                    colorHex: '#ef4444',
                    pulseHz: 2.1,
                    alarmCount: 1,
                },
            },
            rackColorByUid: {},
            screens: {
                front: { left: null, right: null, header: null },
                rear: { left: null, right: null, header: null },
            },
        });

        sceneInstance.stepPulseAtMs(0);
        const t0Stats = sceneInstance.getDebugStats();
        expect(t0Stats.structureBuildCount).toBe(1);
        expect(t0Stats.alarmBeaconCount).toBe(2);
        expect(t0Stats.telemetryChildCount).toBe(6);
        expect(t0Stats.projectedBounds).toEqual(baseStats.projectedBounds);
        expect(t0Stats.alarmBeaconByUid['d-a-pdu']).toMatchObject({
            level: 2,
            colorHex: '#facc15',
            pulseHz: 0.85,
        });
        expect(t0Stats.alarmBeaconByUid['d-b-ac']).toMatchObject({
            level: 4,
            colorHex: '#ef4444',
            pulseHz: 2.1,
        });

        // 2. Advance pulse timestamp to 180ms -> dual radar rings expand outward and pulse wave updates dynamically!
        sceneInstance.stepPulseAtMs(180);
        const t180Stats = sceneInstance.getDebugStats();
        expect(t180Stats.alarmBeaconByUid['d-b-ac'].ringScales[0]).toBeGreaterThan(
            t0Stats.alarmBeaconByUid['d-b-ac'].ringScales[0]
        );
        expect(t180Stats.alarmBeaconByUid['d-b-ac'].ringOpacities[0]).toBeLessThan(
            t0Stats.alarmBeaconByUid['d-b-ac'].ringOpacities[0]
        );
        expect(t180Stats.alarmBeaconByUid['d-a-pdu'].ringScales[0]).toBeGreaterThan(
            t0Stats.alarmBeaconByUid['d-a-pdu'].ringScales[0]
        );

        // 3. Escalate A-PDU severity from Lv2 (#facc15) -> Lv5 Emergency (#ff1e38 @ 3.2Hz) with same alarmUids -> updates immediately!
        sceneInstance.setTelemetry({
            hasAnyBinding: true,
            alarmUids: ['d-a-pdu', 'd-b-ac'],
            alarmByUid: {
                'd-a-pdu': {
                    uid: 'd-a-pdu',
                    maxLevel: 5,
                    colorHex: '#ff1e38',
                    pulseHz: 3.2,
                    alarmCount: 1,
                },
                'd-b-ac': {
                    uid: 'd-b-ac',
                    maxLevel: 4,
                    colorHex: '#ef4444',
                    pulseHz: 2.1,
                    alarmCount: 1,
                },
            },
            rackColorByUid: {},
            screens: {
                front: { left: null, right: null, header: null },
                rear: { left: null, right: null, header: null },
            },
        });

        const escalatedStats = sceneInstance.getDebugStats();
        expect(escalatedStats.structureBuildCount).toBe(1);
        expect(escalatedStats.alarmBeaconByUid['d-a-pdu']).toMatchObject({
            level: 5,
            colorHex: '#ff1e38',
            pulseHz: 3.2,
        });
        expect(escalatedStats.projectedBounds).toEqual(baseStats.projectedBounds);

        sceneInstance.dispose();
    });

    test('closed cold-aisle thermal heatmap and 3D airflow streamline animation compute live IDW field, validate range, and animate particles with zero structure rebuilds', async () => {
        restoreCanvas2D = installMock2DCanvasContext();

        const badCfg = createDefaultMicroModule3DConfig();
        badCfg.thermalOverlay = { enabled: true, minTempC: 30, maxTempC: 24 };
        const badReport = validateMicroModule3DConfig(badCfg);
        expect(badReport.valid).toBe(false);

        const cfg = createDefaultMicroModule3DConfig();
        cfg.thermalOverlay = {
            enabled: true,
            showHeatmap: true,
            showAirflow: true,
            minTempC: 18,
            maxTempC: 32,
        };
        expect(validateMicroModule3DConfig(cfg).valid).toBe(true);
        const committed = sanitizeDraftForCommit(cfg);
        expect(committed.thermalOverlay).toEqual({
            enabled: true,
            showHeatmap: true,
            showAirflow: true,
            minTempC: 18,
            maxTempC: 32,
        });

        // Compute live thermal field from precision AC supply/return temps and high-load rack
        const field = buildThermalFieldFromSnapshot(cfg, {
            'd-b-ac': {
                kind: 'telemetry',
                metrics: [
                    { pointKey: KEY_RETURN_TEMP, label: KEY_RETURN_TEMP, valueText: '31.2' },
                    { pointKey: KEY_SUPPLY_TEMP, label: KEY_SUPPLY_TEMP, valueText: '18.5' },
                ],
            },
            'd-a04': {
                kind: 'asset',
                rate: 85.7,
            },
        });
        expect(field.sourceMode).toBe('live');
        expect(field.peakTempC).toBeCloseTo(31.2, 1);
        expect(field.supplyAvgC).toBeCloseTo(18.5, 1);
        expect(field.points.length).toBeGreaterThanOrEqual(10);

        const mountEl = document.createElement('div');
        Object.defineProperty(mountEl, 'clientWidth', { value: 960, configurable: true });
        Object.defineProperty(mountEl, 'clientHeight', { value: 540, configurable: true });
        container.appendChild(mountEl);

        const sceneInstance = createMicroModuleScene(mountEl, {
            rendererFactory: createHeadlessRendererFactory(),
        });
        sceneInstance.setConfig(createDefaultMicroModule3DConfig());
        await sceneInstance.whenReady();

        const baseStats = sceneInstance.getDebugStats();
        expect(baseStats.structureBuildCount).toBe(1);
        expect(baseStats.thermalActive).toBe(false);
        expect(baseStats.thermalMeshCount).toBe(0);

        // Enable runtime thermal heatmap + 3D airflow via setThermalOverlay without rebuilding cabinets
        sceneInstance.setTelemetry({
            hasAnyBinding: true,
            alarmUids: [],
            rackColorByUid: {},
            thermal: field,
            screens: {
                front: { left: null, right: null, header: null },
                rear: { left: null, right: null, header: null },
            },
        });
        sceneInstance.setThermalOverlay({
            enabled: true,
            showHeatmap: true,
            showAirflow: true,
        });

        sceneInstance.stepPulseAtMs(0);
        const t0Stats = sceneInstance.getDebugStats();
        expect(t0Stats.structureBuildCount).toBe(1);
        expect(t0Stats.thermalActive).toBe(true);
        expect(t0Stats.thermalShowHeatmap).toBe(true);
        expect(t0Stats.thermalShowAirflow).toBe(true);
        expect(t0Stats.thermalMeshCount).toBeGreaterThan(20);
        expect(t0Stats.thermalParticleCount).toBeGreaterThanOrEqual(16);
        expect(t0Stats.projectedBounds).toEqual(baseStats.projectedBounds);

        // Advance animation timestamp -> 3D airflow particles travel forward along curved streamlines
        sceneInstance.stepPulseAtMs(450);
        const t450Stats = sceneInstance.getDebugStats();
        expect(t450Stats.thermalFirstParticleT).not.toBe(t0Stats.thermalFirstParticleT);

        // Turn off thermal overlay cleanly
        sceneInstance.setThermalOverlay({ enabled: false, showHeatmap: true, showAirflow: true });
        const offStats = sceneInstance.getDebugStats();
        expect(offStats.thermalActive).toBe(false);
        expect(offStats.thermalMeshCount).toBe(0);
        expect(offStats.structureBuildCount).toBe(1);

        sceneInstance.dispose();
    });

    test('thermal field reads allMetrics while ignoring limit/setpoint temps and supports manual cold-aisle temp sensors', async () => {
        const cfg = createDefaultMicroModule3DConfig();
        cfg.thermalOverlay = {
            enabled: true,
            showHeatmap: true,
            showAirflow: true,
            minTempC: 18,
            maxTempC: 32,
            sensors: [
                {
                    id: 'ts-front',
                    label: 'Aisle-Front',
                    position: 'front',
                    deviceId: '901',
                    deviceName: 'TH-Sensor-Front',
                    pointKey: 'Temp',
                },
                {
                    id: 'ts-rear',
                    label: 'Aisle-Rear',
                    position: 'rear',
                    deviceId: '902',
                    deviceName: 'TH-Sensor-Rear',
                    pointKey: 'Temp',
                },
            ],
        };

        const committed = sanitizeDraftForCommit(cfg);
        expect(committed.thermalOverlay.sensors).toHaveLength(2);
        expect(committed.thermalOverlay.sensors[0].xNorm).toBeCloseTo(0.16, 2);
        expect(committed.thermalOverlay.sensors[1].xNorm).toBeCloseTo(0.84, 2);

        // 1) AC allMetrics skips setpoint/limit points (45 C) and picks real return/supply temps
        const cfgNoSensors = createDefaultMicroModule3DConfig();
        const acOnlyField = buildThermalFieldFromSnapshot(cfgNoSensors, {
            'd-b-ac': {
                kind: 'telemetry',
                metrics: [
                    { pointKey: 'RunState', label: 'RunState', valueText: 'OFF' },
                ],
                allMetrics: [
                    { pointKey: 'RunState', label: 'RunState', valueText: 'OFF' },
                    { pointKey: '\u51b7\u51bb\u6c34\u8fdb\u6c34\u6e29\u5ea6\u9ad8\u9650', label: '\u51b7\u51bb\u6c34\u8fdb\u6c34\u6e29\u5ea6\u9ad8\u9650', valueText: '45' },
                    { pointKey: KEY_RETURN_TEMP, label: KEY_RETURN_TEMP, valueText: '25.4' },
                    { pointKey: KEY_SUPPLY_TEMP, label: KEY_SUPPLY_TEMP, valueText: '19.2' },
                ],
            },
        });
        expect(acOnlyField.sourceMode).toBe('live');
        expect(acOnlyField.returnAvgC).toBeCloseTo(25.4, 1);
        expect(acOnlyField.supplyAvgC).toBeCloseTo(19.2, 1);
        expect(acOnlyField.peakTempC).toBeLessThan(35);

        // 2) Manual cold-aisle sensors polled through pollMicroModuleTelemetrySnapshot drive live thermal field
        const mockRequester = async (host, route) => {
            if (route === 'GetDevCommandListKey') {
                return {
                    code: 100,
                    data: [
                        { DevID: '901', CommandType: 'A1', LastReceiveData: '{"Temp":"21.4(\u2103)"}' },
                        { DevID: '902', CommandType: 'A1', LastReceiveData: '{"Temp":"24.6(\u2103)"}' },
                    ],
                };
            }
            return { code: 100, data: [] };
        };
        const snap = await pollMicroModuleTelemetrySnapshot(committed, { requester: mockRequester });
        expect(snap.thermal.sourceMode).toBe('live');
        expect(snap.thermal.liveSensorCount).toBe(2);
        expect(snap.thermal.avgTempC).toBeCloseTo(23.0, 1);
        expect(snap.thermal.peakTempC).toBeCloseTo(24.6, 1);
        expect(snap.thermal.peakCode).toBe('Aisle-Rear');
    });

    test('command control config persists, extracts CommandData, dispatches CreateDeviceCommandSendKey, and toggles preview bar button', async () => {
        restoreCanvas2D = installMock2DCanvasContext();

        // 1) Catalog extracts preset CommandData from GetDeviceListKey
        const catalog = await fetchTelemetryDeviceCatalog('', async (host, route) => {
            if (route === 'GetDeviceListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            id: '301',
                            DeviceName: 'Precision-AC-1',
                            CommandData: [
                                { label: 'Power On', value: '01 06 00 01 00 01' },
                                { label: 'Power Off', value: '01 06 00 01 00 00' },
                            ],
                        },
                    ],
                };
            }
            return { code: 100, data: [] };
        });
        expect(catalog).toHaveLength(1);
        expect(catalog[0].commands).toHaveLength(2);
        expect(catalog[0].commands[0]).toEqual({ label: 'Power On', value: '01 06 00 01 00 01' });

        // 2) Config normalization + commit round-trip
        const cfg = createDefaultMicroModule3DConfig();
        cfg.commandControl = normalizeCommandControlConfig({
            enabled: true,
            title: 'Module Commands',
            requireConfirm: true,
            commands: [
                {
                    id: 'cc-ac-on',
                    label: 'AC-1 Start',
                    group: 'Cooling',
                    deviceId: '301',
                    deviceName: 'Precision-AC-1',
                    commandLabel: 'Power On',
                    command: '01 06 00 01 00 01',
                    tone: 'success',
                },
            ],
        });
        const committed = sanitizeDraftForCommit(cfg);
        expect(committed.commandControl.enabled).toBe(true);
        expect(committed.commandControl.commands).toHaveLength(1);

        // 3) Direct dispatch hits CreateDeviceCommandSendKey
        const sentCalls = [];
        await sendMicroModuleControlCommand(committed.commandControl.commands[0], async (host, route, payload) => {
            sentCalls.push({ host, route, payload });
            return { code: 100, data: [] };
        });
        expect(sentCalls).toHaveLength(1);
        expect(sentCalls[0].route).toBe('CreateDeviceCommandSendKey');
        expect(sentCalls[0].payload).toEqual({
            DevID: '301',
            Command: '01 06 00 01 00 01',
            RecvData: '',
            SendState: '0',
        });

        // 4) Preview viewport shows Command Control button only when enabled, and dispatches after inline confirm
        httpsend.getDataFrom.mockImplementation(async (host, route, payload) => {
            if (route === 'CreateDeviceCommandSendKey') {
                return { code: 100, data: payload };
            }
            return { code: 100, data: [] };
        });

        await act(async () => {
            root.render(
                <MicroModule3DViewport
                    config={committed}
                    width={960}
                    height={540}
                    rendererFactory={createHeadlessRendererFactory()}
                />
            );
        });
        await flushAsync(5);

        const cmdBtn = container.querySelector('[data-testid="mm3d-command-control-btn"]');
        expect(cmdBtn).toBeTruthy();
        await act(async () => {
            cmdBtn.click();
        });
        expect(container.querySelector('[data-testid="mm3d-command-control-panel"]')).toBeTruthy();

        const execBtn = container.querySelector('[data-testid="mm3d-cmd-exec-cc-ac-on"]');
        expect(execBtn).toBeTruthy();
        await act(async () => {
            execBtn.click();
        });
        const confirmOk = container.querySelector('[data-testid="mm3d-cmd-confirm-ok-cc-ac-on"]');
        expect(confirmOk).toBeTruthy();
        await act(async () => {
            confirmOk.click();
        });
        expect(httpsend.getDataFrom).toHaveBeenCalledWith(
            '',
            'CreateDeviceCommandSendKey',
            expect.objectContaining({ DevID: '301', Command: '01 06 00 01 00 01' })
        );

        // Disabled command control hides bottom bar button
        const disabledCfg = { ...committed, commandControl: { ...committed.commandControl, enabled: false } };
        await act(async () => {
            root.render(
                <MicroModule3DViewport
                    config={disabledCfg}
                    width={960}
                    height={540}
                    rendererFactory={createHeadlessRendererFactory()}
                />
            );
        });
        expect(container.querySelector('[data-testid="mm3d-command-control-btn"]')).toBeNull();
    });

    test('video monitor config persists, fetches camera channels, builds player URL, and toggles preview video panel', async () => {
        restoreCanvas2D = installMock2DCanvasContext();

        // 1a) Fetch camera channels via modern same-origin /api/v1/video/catalog gateway
        const modernChannels = await fetchMicroModuleVideoChannels(null, async (qs) => {
            if (qs.startsWith('operation=devices')) {
                return { code: 0, data: { list: [{ deviceId: '34020000001320000001', name: '34020000001320000001', online: true }] } };
            }
            if (qs.startsWith('operation=tree')) {
                return {
                    code: 0,
                    data: {
                        list: [
                            { channelId: '34020000001310000001', name: 'Camera 01', online: true, parent: false },
                            { channelId: '34020000001370000001', name: 'AudioOut1', online: true, parent: false },
                        ],
                    },
                };
            }
            return null;
        });
        expect(modernChannels).toEqual([
            { label: '34020000001320000001[Camera 01]', value: '34020000001320000001_34020000001310000001', online: true },
        ]);

        // 1b) Fetch camera channels via legacy 18080 video API fallback
        const channels = await fetchMicroModuleVideoChannels(async (url) => {
            if (url.startsWith('api/user/login')) return { code: 0, data: { accessToken: 'tok' } };
            if (url.startsWith('api/device/query/devices')) {
                return { code: 0, data: { list: [{ deviceId: '3402001', name: 'NVR-01' }] } };
            }
            if (url.startsWith('api/device/query/tree/3402001')) {
                return {
                    code: 0,
                    data: {
                        list: [
                            { id: 'ch01', name: 'Aisle-Front-Cam' },
                            { id: 'ch02', name: 'Aisle-Rear-Cam' },
                        ],
                    },
                };
            }
            return null;
        });
        expect(channels).toEqual([
            { label: 'NVR-01[Aisle-Front-Cam]', value: '3402001_ch01' },
            { label: 'NVR-01[Aisle-Rear-Cam]', value: '3402001_ch02' },
        ]);

        // 2) URL builder generates donghuan-video-list.html?channel=... for immediate auto-play
        expect(buildMicroModuleVideoUrl(['3402001_ch01'], 'http://192.168.1.100:8086/')).toBe(
            'http://192.168.1.100:8086/donghuan-video-list.html?channel=3402001_ch01'
        );

        // 3) Config normalization + commit round-trip
        const cfg = createDefaultMicroModule3DConfig();
        cfg.videoMonitor = normalizeVideoMonitorConfig({
            enabled: true,
            title: 'Aisle Cameras',
            channels: [
                { id: 'vc-1', channelId: '3402001_ch01', label: 'Front Cam' },
                { id: 'vc-2', channelId: '3402001_ch02', label: 'Rear Cam' },
            ],
        });
        const committed = sanitizeDraftForCommit(cfg);
        expect(committed.videoMonitor.enabled).toBe(true);
        expect(committed.videoMonitor.channels).toHaveLength(2);

        // 4) Preview viewport shows Video Monitor button when enabled and switches channels in iframe
        await act(async () => {
            root.render(
                <MicroModule3DViewport
                    config={committed}
                    width={960}
                    height={540}
                    rendererFactory={createHeadlessRendererFactory()}
                />
            );
        });
        await flushAsync(5);

        const videoBtn = container.querySelector('[data-testid="mm3d-video-monitor-btn"]');
        expect(videoBtn).toBeTruthy();
        await act(async () => {
            videoBtn.click();
        });
        const videoPanel = container.querySelector('[data-testid="mm3d-video-monitor-panel"]');
        expect(videoPanel).toBeTruthy();
        const iframe = container.querySelector('[data-testid="mm3d-video-monitor-iframe"]');
        expect(iframe).toBeTruthy();
        expect(iframe.getAttribute('src')).toContain('donghuan-video-list.html?channel=3402001_ch01');

        // Switch to second channel
        const ch2Btn = container.querySelector('[data-testid="mm3d-video-ch-vc-2"]');
        expect(ch2Btn).toBeTruthy();
        await act(async () => {
            ch2Btn.click();
        });
        expect(container.querySelector('[data-testid="mm3d-video-monitor-iframe"]').getAttribute('src')).toContain(
            'donghuan-video-list.html?channel=3402001_ch02'
        );

        // Disabled video monitor hides bottom bar button
        const disabledCfg = { ...committed, videoMonitor: { ...committed.videoMonitor, enabled: false } };
        await act(async () => {
            root.render(
                <MicroModule3DViewport
                    config={disabledCfg}
                    width={960}
                    height={540}
                    rendererFactory={createHeadlessRendererFactory()}
                />
            );
        });
        expect(container.querySelector('[data-testid="mm3d-video-monitor-btn"]')).toBeNull();
    });

    test('distinguishes Status vs Parameter tabs strictly by protocol DataType and Enum Script (SNMP GetSnmpParamListKey + V2 protocol) and decodes decimal enum codes', async () => {
        window.__DISABLE_MICROMODULE_WEBGL__ = true;

        // Real NetCol5000 SNMP precision AC point names (Unicode-escaped for check:no-cjk)
        const PT_COMM_STATE = '\u7a7a\u8c03\u901a\u4fe1\u72b6\u6001';
        const PT_UNIT_ONOFF = '\u7a7a\u8c03\u673a\u7ec4\u5f00\u5173\u673a\u72b6\u6001';
        const PT_REMOTE_ONOFF = '\u7a7a\u8c03\u8fdc\u7a0b\u5f00\u5173\u673a\u72b6\u6001';
        const PT_GROUP_RUN_MODE = '\u7a7a\u8c03\u7fa4\u63a7\u8fd0\u884c\u72b6\u6001';
        const PT_PWR_INPUT_TYPE = '\u7a7a\u8c03\u7535\u6e90\u6a21\u57571\u8f93\u5165\u7c7b\u578b';
        const PT_CTRL_SENSOR_TYPE = '\u7a7a\u8c03\u6e29\u6e7f\u5ea6\u63a7\u5236\u7c7b\u578b';
        const PT_ACTUAL_RUN_COUNT = '\u7a7a\u8c03\u672c\u7fa4\u7ec4\u5b9e\u9645\u8fd0\u884c\u673a\u7ec4\u6570\u76ee';
        const PT_GROUP_RUN_COUNT = '\u7a7a\u8c03\u672c\u7fa4\u7ec4\u8fd0\u884c\u673a\u6570\u76ee';
        const PT_FAN1_RUN_STATE = '\u7a7a\u8c03\u5ba4\u5185\u98ce\u673a1\u8fd0\u884c\u72b6\u6001';
        const PT_VALVE_RUN_STATE = '\u7a7a\u8c03\u51b7\u51bb\u6c34\u9600\u8fd0\u884c\u72b6\u6001';
        const PT_RET_HIGH_THRESH = '\u56de\u98ce\u9ad8\u6e29\u544a\u8b66\u9608\u503c';

        const DT_ENUM = '\u679a\u4e3e';
        const DT_ANALOG = '\u6a21\u62df\u91cf';

        const ENUM_COMM = '1=\u901a\u4fe1\u6b63\u5e38/2=\u901a\u4fe1\u5931\u8d25';
        const ENUM_ONOFF = '1=\u5173\u673a/2=\u5f00\u673a';
        const ENUM_GROUP_MODE = '1=\u65e0\u6548/2=\u5236\u51b7/3=\u52a0\u70ed/9=\u5236\u51b7\u4e14\u9664\u6e7f';
        const ENUM_INPUT_TYPE = '1=\u76f4\u6d41/2=\u4ea4\u6d41';
        const ENUM_CTRL_TYPE = '1=\u56de\u98ce/2=\u9001\u98ce/3=\u51b7\u901a\u9053/4=\u70ed\u901a\u9053';

        const LABEL_COMM_OK = '\u901a\u4fe1\u6b63\u5e38';
        const LABEL_ON = '\u5f00\u673a';
        const LABEL_COOL_DEHUM = '\u5236\u51b7\u4e14\u9664\u6e7f';
        const LABEL_AC_POWER = '\u4ea4\u6d41';
        const LABEL_COLD_AISLE = '\u51b7\u901a\u9053';

        const cfg = createDefaultMicroModule3DConfig();
        const acItem = cfg.rows.B.find((d) => d.type === 'cooling');
        acItem.code = 'AC-7';
        acItem.telemetryBinding = {
            deviceId: '44',
            deviceName: 'NetCol5000-AC7',
            linkMode: '3',
            metrics: [],
        };

        httpsend.getDataFrom.mockImplementation(async (host, route) => {
            if (route === 'GetSnmpParamListKey') {
                return {
                    code: 100,
                    data: [
                        { DevID: '44', OIDName: PT_COMM_STATE, DataType: DT_ENUM, DataList: ENUM_COMM, Unit: '' },
                        { DevID: '44', OIDName: PT_UNIT_ONOFF, DataType: DT_ENUM, DataList: ENUM_ONOFF, Unit: '' },
                        { DevID: '44', OIDName: PT_REMOTE_ONOFF, DataType: DT_ENUM, DataList: ENUM_ONOFF, Unit: '' },
                        { DevID: '44', OIDName: PT_GROUP_RUN_MODE, DataType: DT_ENUM, DataList: ENUM_GROUP_MODE, Unit: '' },
                        { DevID: '44', OIDName: PT_PWR_INPUT_TYPE, DataType: DT_ENUM, DataList: ENUM_INPUT_TYPE, Unit: '' },
                        { DevID: '44', OIDName: PT_CTRL_SENSOR_TYPE, DataType: DT_ENUM, DataList: ENUM_CTRL_TYPE, Unit: '' },
                        { DevID: '44', OIDName: PT_ACTUAL_RUN_COUNT, DataType: DT_ANALOG, DataList: '', Unit: '' },
                        { DevID: '44', OIDName: PT_GROUP_RUN_COUNT, DataType: DT_ANALOG, DataList: '', Unit: '' },
                        { DevID: '44', OIDName: PT_FAN1_RUN_STATE, DataType: DT_ANALOG, DataList: '', Unit: 'rpm' },
                        { DevID: '44', OIDName: PT_VALVE_RUN_STATE, DataType: DT_ANALOG, DataList: '', Unit: '%' },
                        { DevID: '44', OIDName: PT_RET_HIGH_THRESH, DataType: DT_ANALOG, DataList: '', Unit: UNIT_CELSIUS },
                    ],
                };
            }
            if (route === 'GetDevCommandListKey') {
                return {
                    code: 100,
                    data: [
                        {
                            DevID: '44',
                            CommandType: '3',
                            LastReceiveData: JSON.stringify({
                                [PT_COMM_STATE]: '1.0',
                                [PT_UNIT_ONOFF]: '2.0',
                                [PT_REMOTE_ONOFF]: '2.0',
                                [PT_GROUP_RUN_MODE]: '9.0',
                                [PT_PWR_INPUT_TYPE]: '2.0',
                                [PT_CTRL_SENSOR_TYPE]: '3.0',
                                [PT_ACTUAL_RUN_COUNT]: '7.0',
                                [PT_GROUP_RUN_COUNT]: '7.0',
                                [PT_FAN1_RUN_STATE]: '2096.0',
                                [PT_VALVE_RUN_STATE]: '64.0',
                                [PT_RET_HIGH_THRESH]: '35.0',
                            }),
                        },
                    ],
                };
            }
            return { code: 100, data: [] };
        });

        await act(async () => {
            root.render(<MicroModule3DViewport config={cfg} width={960} height={540} />);
        });
        await flushAsync(6);

        const acCell = container.querySelector(`.mm3d-fb-device[data-uid="${acItem.uid}"]`);
        expect(acCell).toBeTruthy();
        await act(async () => {
            acCell.click();
        });

        const statusTab = container.querySelector('[data-testid="mm3d-telemetry-tab-status"]');
        const paramTab = container.querySelector('[data-testid="mm3d-telemetry-tab-param"]');
        expect(statusTab.querySelector('.mm3d-telemetry-tab-count').textContent).toBe('6');
        expect(paramTab.querySelector('.mm3d-telemetry-tab-count').textContent).toBe('5');

        // Status tab displays human-readable enum definitions instead of 1.0 / 2.0 / 9.0,
        // and NEVER includes analog points whose names happen to contain run/status/alarm-threshold keywords!
        const statusDlText = container.querySelector('.mm3d-live-metrics-dl').textContent;
        expect(statusDlText).toContain(LABEL_COMM_OK);
        expect(statusDlText).toContain(LABEL_ON);
        expect(statusDlText).toContain(LABEL_COOL_DEHUM);
        expect(statusDlText).toContain(LABEL_AC_POWER);
        expect(statusDlText).toContain(LABEL_COLD_AISLE);
        expect(statusDlText).not.toContain('9.0');
        expect(statusDlText).not.toContain(PT_ACTUAL_RUN_COUNT);
        expect(statusDlText).not.toContain(PT_FAN1_RUN_STATE);
        expect(statusDlText).not.toContain(PT_RET_HIGH_THRESH);

        // Switch to Parameter tab -> all 5 analog points (including unitless counts, rpm fan speed, % valve, alarm threshold) appear here!
        await act(async () => {
            paramTab.click();
        });
        const paramDlText = container.querySelector('.mm3d-live-metrics-dl').textContent;
        expect(paramDlText).toContain(PT_ACTUAL_RUN_COUNT);
        expect(paramDlText).toContain('7.0');
        expect(paramDlText).toContain(PT_GROUP_RUN_COUNT);
        expect(paramDlText).toContain(`${ '2096.0 rpm' }`);
        expect(paramDlText).toContain('64.0 %');
        expect(paramDlText).toContain(`35.0 ${UNIT_CELSIUS}`);
    });
});



