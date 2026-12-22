import {
    aggregateDoorStats,
    attendanceResult,
    deriveDoorState,
    describeDoorEvent,
    filterDoorEvents,
    normalizeAttendance,
    normalizeDoorRemoteConfig,
    normalizeDoorStatsConfig,
    normalizeDoorStatusConfig,
    validAttendanceDates,
} from './doorAttendance';

jest.mock('../Assets/httpsend', () => ({
    getData: jest.fn(),
}));

import httpsend from '../Assets/httpsend';
import { readAttendance, resetDoorApiCache, resolveDateWindow } from './doorAttendanceApi';

beforeEach(() => {
    jest.clearAllMocks();
    resetDoorApiCache();
    localStorage.setItem('token', 'test-token');
});

afterEach(() => {
    localStorage.clear();
    if (typeof window !== 'undefined') {
        delete window.__RUNTIME_ENDPOINTS__;
    }
});

test('retains explicit device bindings without widening an empty or filtered scope', () => {
    const input = { brands: ['hik', 'zkt'], devices: [
        { id: 3, brand: 'hik', name: 'A' }, { id: '3', brand: 'hik' },
        { id: 5, brand: 'dahua' }, { id: 'bad', brand: 'zkt' },
    ] };
    expect(normalizeAttendance(input)).toMatchObject({
        brands: ['zkt', 'hik'], devices: [{ id: '3', brand: 'hik', name: 'A' }],
        range: 'today', refresh: 30, rows: 6, details: true,
        eventFilter: 'access', appearance: 'dark', showMethod: true,
    });
    expect(normalizeAttendance({ ...input, brands: ['zkt'] }).devices).toEqual([]);
    expect(normalizeAttendance({ refresh: 5, autoSyncHik: true })).toMatchObject({ refresh: 5, autoSyncHik: true });
    expect(normalizeAttendance({ refresh: 10, autoSyncHik: false })).toMatchObject({ refresh: 10, autoSyncHik: false });
});

test('distinguishes ZKT attendance statuses from Hikvision event codes', () => {
    expect(attendanceResult({ protocol: '14002', status: 201 })).toEqual(['unauthorized', 'warning']);
    expect(attendanceResult({ protocol: '14001', status: 201, major: 5, minor: 75 })).toEqual(['passed', 'success']);
    expect(attendanceResult({ protocol: '14001', status: 201, major: 5, minor: 76 })).toEqual(['failedVerification', 'warning']);
    expect(attendanceResult({ protocol: '14001', status: 201, major: 9, minor: 201 })).toEqual(['eventCode', 'neutral']);
    expect(attendanceResult({ protocol: '14002', status: '' })).toEqual(['unknown', 'neutral']);
});

test('accepts valid calendar windows of at most 31 days', () => {
    expect(validAttendanceDates('2024-02-29', '2024-03-30')).toBe(true);
    expect(validAttendanceDates('2026-02-29', '2026-03-01')).toBe(false);
    expect(validAttendanceDates('2026-01-01', '2026-02-01')).toBe(false);
    expect(validAttendanceDates('2026-01-02', '2026-01-01')).toBe(false);
});

test('describes and filters Hikvision 14001 access, lock motion, alert, and system noise events', () => {
    const sampleRows = [
        { id: '1', protocol: '14001', major: 5, minor: 75, personName: 'Alice' },
        { id: '2', protocol: '14001', major: 5, minor: 1, personName: 'Bob', cardNo: '2699460509' },
        { id: '3', protocol: '14001', major: 5, minor: 76 },
        { id: '4', protocol: '14001', major: 5, minor: 21 },
        { id: '5', protocol: '14001', major: 5, minor: 22 },
        { id: '6', protocol: '14001', major: 5, minor: 23 },
        { id: '7', protocol: '14001', major: 3, minor: 1029 },
        { id: '8', protocol: '14001', major: 1, minor: 1028 },
    ];
    expect(describeDoorEvent(sampleRows[0])).toMatchObject({ method: 'face', labelKey: 'facePassed', tone: 'success', isPersonAccess: true });
    expect(describeDoorEvent(sampleRows[1])).toMatchObject({ method: 'card', labelKey: 'cardPassed', tone: 'success', isPersonAccess: true });
    expect(describeDoorEvent(sampleRows[2])).toMatchObject({ method: 'face', labelKey: 'faceFailed', tone: 'warning', isAlert: true });
    expect(describeDoorEvent(sampleRows[3])).toMatchObject({ method: 'door', labelKey: 'doorUnlocked', isDoorMotion: true });
    expect(describeDoorEvent(sampleRows[6])).toMatchObject({ isSystemNoise: true, isPersonAccess: false });

    expect(filterDoorEvents(sampleRows, 'access').map(r => r.id)).toEqual(['1', '2', '3']);
    expect(filterDoorEvents(sampleRows, 'accessAndDoor').map(r => r.id)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(filterDoorEvents(sampleRows, 'alerts').map(r => r.id)).toEqual(['3', '8']);
    expect(filterDoorEvents(sampleRows, 'all')).toHaveLength(8);
});

test('derives live door lock state, last access, and today counters from recent rows', () => {
    const now = new Date('2026-12-07T11:00:00');
    const device = { id: '43', brand: 'hik', protocol: '14001', deviceStatus: '1' };
    const rows = [
        { id: '1399', devId: '43', protocol: '14001', major: 5, minor: 22, recordedAt: '2026-12-07 10:39:21' },
        { id: '1398', devId: '43', protocol: '14001', major: 5, minor: 1, personName: 'Alice', recordedAt: '2026-12-07 10:39:16' },
        { id: '1397', devId: '43', protocol: '14001', major: 5, minor: 21, recordedAt: '2026-12-07 10:39:16' },
        { id: '1396', devId: '43', protocol: '14001', major: 5, minor: 76, recordedAt: '2026-12-07 10:05:49' },
        { id: '1200', devId: '43', protocol: '14001', major: 5, minor: 75, recordedAt: '2026-12-06 09:00:00' },
    ];
    const state = deriveDoorState(device, rows, now);
    expect(state.online).toBe('online');
    expect(state.lockState).toBe('closed');
    expect(state.lockUpdatedAt).toBe('2026-12-07 10:39:21');
    expect(state.lastAccess.personName).toBe('Alice');
    expect(state.todayStats).toEqual({
        accessCount: 2,
        passCount: 1,
        failCount: 1,
        alertCount: 1,
        openCount: 1,
    });
});

test('aggregates hourly/daily door stats, method breakdown, and top personnel', () => {
    const now = new Date('2026-12-07T11:00:00');
    const rows = [
        { devId: '43', protocol: '14001', major: 5, minor: 75, personName: 'Alice', recordedAt: '2026-12-07 10:10:00' },
        { devId: '43', protocol: '14001', major: 5, minor: 75, personName: 'Alice', recordedAt: '2026-12-07 10:20:00' },
        { devId: '43', protocol: '14001', major: 5, minor: 1, personName: 'Bob', recordedAt: '2026-12-07 09:05:00' },
        { devId: '43', protocol: '14001', major: 5, minor: 76, personName: 'Bob', recordedAt: '2026-12-07 09:06:00' },
        { devId: '43', protocol: '14001', major: 5, minor: 23, recordedAt: '2026-12-07 09:08:00' },
        { devId: '43', protocol: '14001', major: 5, minor: 21, recordedAt: '2026-12-07 10:10:01' },
    ];
    const stats = aggregateDoorStats(rows, 'today', now);
    expect(stats.summary).toEqual({
        totalAccess: 4,
        passCount: 3,
        failCount: 1,
        alertCount: 1,
        doorOpenCount: 1,
        passRate: 75,
    });
    expect(stats.timeline).toHaveLength(24);
    expect(stats.timeline[10]).toEqual({ label: '10:00', pass: 2, fail: 0, doorOpen: 1 });
    expect(stats.methodBreakdown[0]).toEqual({ key: 'face', count: 3 });
    expect(stats.topPeople[0]).toMatchObject({ name: 'Alice', count: 2, failCount: 0 });
});

test('normalizes new door status, remote control, and stats configs safely', () => {
    expect(normalizeDoorStatusConfig({ layout: 'grid', appearance: 'transparent', devices: [{ id: 43, brand: 'hik', name: 'Rear' }] })).toMatchObject({
        layout: 'grid',
        appearance: 'transparent',
        devices: [{ id: '43', brand: 'hik', name: 'Rear' }],
    });
    expect(normalizeDoorRemoteConfig({ device: { id: 43, protocol: '14001', name: 'Rear' }, controls: ['open', 'invalid'] })).toMatchObject({
        device: { id: '43', brand: 'hik', protocol: '14001', name: 'Rear' },
        controls: ['open'],
        requireConfirm: true,
        showAuditLog: true,
    });
    expect(normalizeDoorStatsConfig({ chartType: 'methods', range: 'week' })).toMatchObject({
        chartType: 'methods',
        range: 'week',
    });
    expect(resolveDateWindow('today', '', '', new Date('2026-12-07T10:30:00'))).toEqual({
        startDateTime: '2026-12-07 00:00:00',
        endDateTime: '2026-12-07 23:59:59',
    });
});

test('uses native DCIM door endpoints directly by default without probing non-existent GetViDoorAttendanceKey (zero 404s)', async () => {
    httpsend.getData.mockImplementation(async (route) => {
        if (route === 'GetViDoorAttendanceKey') {
            throw new Error('Should not probe GetViDoorAttendanceKey by default');
        }
        if (route === 'GetDeviceListKey') {
            return {
                code: 100,
                data: [
                    { id: '43', DeviceName: 'Rear Door', ProtocolCode: '14001', DeviceIP: '10.164.97.234', DeviceStatus: '1', status: '1' },
                ],
            };
        }
        if (route === 'GetEmpListKey') {
            return {
                code: 100,
                data: [
                    { DevId: '43', PersonNumber: '1', PersonName: 'Alice' },
                    { DevId: '44', PersonNumber: '1', PersonName: 'OtherDoor' },
                ],
            };
        }
        if (route === 'GetDoorZktAttListKey') {
            return {
                code: 100,
                data: {
                    info: [
                        { id: '1398', DevId: '43', Pin: '1', Time: '2026-12-07 10:39:16', Workcode: '5', SiteCode: '1', DoorCardNum: '2699460509' },
                    ],
                    page: { total: 1, p_n: 1, p: 1 },
                },
            };
        }
        return { code: 100, data: [] };
    });

    const devRes = await readAttendance('devices', {}, 'test-token');
    expect(devRes.devices).toEqual([
        expect.objectContaining({ id: '43', brand: 'hik', protocol: '14001', name: 'Rear Door', deviceStatus: '1' }),
    ]);

    const recRes = await readAttendance('records', { deviceIds: ['43'], range: 'today', page: 1, size: 15 }, 'test-token');
    expect(recRes.rows).toHaveLength(1);
    expect(recRes.rows[0]).toMatchObject({
        devId: '43',
        deviceName: 'Rear Door',
        personName: 'Alice',
        cardNo: '2699460509',
        major: '5',
        minor: '1',
    });
    expect(httpsend.getData).not.toHaveBeenCalledWith('GetViDoorAttendanceKey', expect.anything(), expect.anything());
});

test('still falls back smoothly from 404 GetViDoorAttendanceKey when enableViDoorAttendanceEndpoint is explicitly enabled', async () => {
    window.__RUNTIME_ENDPOINTS__ = { enableViDoorAttendanceEndpoint: true };
    httpsend.getData.mockImplementation(async (route) => {
        if (route === 'GetViDoorAttendanceKey') {
            const err = new Error('Not Found');
            err.status = 404;
            throw err;
        }
        if (route === 'GetDeviceListKey') {
            return {
                code: 100,
                data: [
                    { id: '43', DeviceName: 'Rear Door', ProtocolCode: '14001', DeviceIP: '10.164.97.234', DeviceStatus: '1', status: '1' },
                ],
            };
        }
        return { code: 100, data: [] };
    });

    const devRes = await readAttendance('devices', {}, 'test-token');
    expect(devRes.devices).toHaveLength(1);
    expect(httpsend.getData).toHaveBeenCalledWith('GetViDoorAttendanceKey', expect.anything(), expect.anything());
});

test('prefers Hikvision EventPersonName snapshot even when device user directory is empty and respects empty snapshots', async () => {
    httpsend.getData.mockImplementation(async (route) => {
        if (route === 'GetViDoorAttendanceKey') {
            const err = new Error('Not Found');
            err.status = 404;
            throw err;
        }
        if (route === 'GetDeviceListKey') {
            return {
                code: 100,
                data: [
                    { id: '47', DeviceName: 'Outer Door', ProtocolCode: '14001', DeviceIP: '10.164.97.240', DeviceStatus: '0', status: '1' },
                ],
            };
        }
        if (route === 'GetEmpListKey') {
            return {
                code: 100,
                data: [
                    { DevId: '47', PersonNumber: '9', PersonName: 'DirectoryFallback' },
                ],
            };
        }
        if (route === 'GetDoorZktAttListKey') {
            return {
                code: 100,
                data: {
                    info: [
                        { id: '2564', DevId: '47', Pin: '1', Time: '2026-12-08 11:38:38', Workcode: '5', SiteCode: '75', EventPersonName: 'SnapshotUser' },
                        { id: '2563', DevId: '47', Pin: '9', Time: '2026-12-08 11:30:00', Workcode: '5', SiteCode: '75', EventPersonName: '' },
                        { id: '2562', DevId: '47', Pin: '9', Time: '2026-12-08 11:21:24', Workcode: '5', SiteCode: '75', EventPersonName: null },
                    ],
                    page: { total: 3, p_n: 1, p: 1 },
                },
            };
        }
        return { code: 100, data: [] };
    });

    const recRes = await readAttendance('records', { deviceIds: ['47'], range: 'today', page: 1, size: 15, autoSyncHik: false }, 'test-token');
    expect(recRes.rows).toHaveLength(3);
    expect(recRes.rows[0]).toMatchObject({ devId: '47', pin: '1', personName: 'SnapshotUser' });
    expect(recRes.rows[1]).toMatchObject({ devId: '47', pin: '9', personName: '' });
    expect(recRes.rows[2]).toMatchObject({ devId: '47', pin: '9', personName: 'DirectoryFallback' });
});

test('scans past Hikvision system/lock noise events before slicing when eventFilter=access', async () => {
    const noiseRows = Array.from({ length: 29 }, (_, idx) => ({
        id: String(5000 - idx),
        DevId: '43',
        Pin: '',
        Time: `2026-12-21 12:${String(59 - idx).padStart(2, '0')}:00`,
        Workcode: idx % 3 === 0 ? '3' : '5',
        SiteCode: idx % 3 === 0 ? '312' : '22',
    }));
    const facePassRow = {
        id: '4970',
        DevId: '43',
        Pin: '1',
        Time: '2026-12-21 11:14:48',
        Workcode: '5',
        SiteCode: '75',
        DoorCardNum: '2699460509',
        EventPersonName: 'FaceUser',
    };
    const allRows = [...noiseRows, facePassRow];

    httpsend.getData.mockImplementation(async (route, params) => {
        if (route === 'GetDeviceListKey') {
            return {
                code: 100,
                data: [{ id: '43', DeviceName: 'Rear Door', ProtocolCode: '14001', status: '1' }],
            };
        }
        if (route === 'GetEmpListKey') {
            return { code: 100, data: [] };
        }
        if (route === 'GetDoorZktAttListKey') {
            const pNo = Number(params.pageNo) || 1;
            const pSize = Number(params.pageSize) || 15;
            const start = (pNo - 1) * pSize;
            return {
                code: 100,
                data: {
                    info: allRows.slice(start, start + pSize),
                    page: { total: allRows.length, p_n: pNo, p: pNo },
                },
            };
        }
        return { code: 100, data: [] };
    });

    const res = await readAttendance(
        'records',
        { deviceIds: ['43'], range: 'today', page: 1, size: 6, eventFilter: 'access', autoSyncHik: false },
        'test-token'
    );
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({
        devId: '43',
        personName: 'FaceUser',
        cardNo: '2699460509',
        major: '5',
        minor: '75',
        recordedAt: '2026-12-21 11:14:48',
    });
    expect(res.hasNext).toBe(false);
});
