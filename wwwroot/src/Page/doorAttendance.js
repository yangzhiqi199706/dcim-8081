export const ATTENDANCE_BRANDS = ['zkt', 'hik'];
export const ATTENDANCE_INTERVALS = [0, 5, 10, 15, 30, 60, 120];
export const ATTENDANCE_ROW_COUNTS = [3, 4, 5, 6, 8, 10, 12];
export const ATTENDANCE_PAGE_SIZE = 15;
export const DOOR_EVENT_FILTERS = ['access', 'accessAndDoor', 'alerts', 'all'];
export const DOOR_APPEARANCES = ['dark', 'transparent', 'compact'];
export const DOOR_STATUS_LAYOUTS = ['auto', 'grid', 'list'];
export const DOOR_STATS_CHART_TYPES = ['trend', 'methods', 'topPeople'];

const deviceList = (input, brands) => {
    const devices = new Map();
    (Array.isArray(input) ? input : []).forEach(device => {
        if (!device || !brands.includes(device.brand)) return;
        const id = String(device.id || '');
        if (/^[1-9]\d{0,9}$/.test(id) && !devices.has(id) && devices.size < 100) {
            devices.set(id, {
                id,
                brand: device.brand,
                name: String(device.name || '').slice(0, 150),
                ...(device.protocol ? { protocol: String(device.protocol) } : {}),
                ...(device.ip ? { ip: String(device.ip).slice(0, 64) } : {}),
            });
        }
    });
    return Array.from(devices.values());
};

const normalizeSingleDevice = (device) => {
    if (!device || typeof device !== 'object') return null;
    const id = String(device.id || '');
    if (!/^[1-9]\d{0,9}$/.test(id)) return null;
    const brand = ATTENDANCE_BRANDS.includes(device.brand)
        ? device.brand
        : (String(device.protocol) === '14001' ? 'hik' : 'zkt');
    return {
        id,
        brand,
        protocol: String(device.protocol || (brand === 'hik' ? '14001' : '14002')),
        name: String(device.name || '').slice(0, 150),
        ip: String(device.ip || '').slice(0, 64),
    };
};

export const normalizeAttendance = (value) => {
    const input = value || {};
    const brands = Array.isArray(input.brands)
        ? ATTENDANCE_BRANDS.filter(brand => input.brands.includes(brand))
        : ATTENDANCE_BRANDS;
    return {
        brands,
        devices: deviceList(input.devices, brands),
        range: input.range === 'week' ? 'week' : 'today',
        refresh: ATTENDANCE_INTERVALS.includes(input.refresh) ? input.refresh : 30,
        rows: ATTENDANCE_ROW_COUNTS.includes(input.rows) ? input.rows : 6,
        details: input.details !== false,
        eventFilter: DOOR_EVENT_FILTERS.includes(input.eventFilter) ? input.eventFilter : 'access',
        appearance: DOOR_APPEARANCES.includes(input.appearance) ? input.appearance : 'dark',
        showMethod: input.showMethod !== false,
        autoSyncHik: input.autoSyncHik !== false,
    };
};

export const normalizeDoorStatusConfig = (value) => {
    const input = value || {};
    const brands = Array.isArray(input.brands)
        ? ATTENDANCE_BRANDS.filter(brand => input.brands.includes(brand))
        : ATTENDANCE_BRANDS;
    return {
        title: typeof input.title === 'string' ? input.title.slice(0, 80) : '',
        brands,
        devices: deviceList(input.devices, brands),
        refresh: ATTENDANCE_INTERVALS.includes(input.refresh) ? input.refresh : 15,
        appearance: DOOR_APPEARANCES.includes(input.appearance) ? input.appearance : 'dark',
        layout: DOOR_STATUS_LAYOUTS.includes(input.layout) ? input.layout : 'auto',
        showStats: input.showStats !== false,
        showLastAccess: input.showLastAccess !== false,
        showActions: input.showActions !== false,
        autoSyncHik: input.autoSyncHik !== false,
    };
};

export const normalizeDoorRemoteConfig = (value) => {
    const input = value || {};
    const rawControls = Array.isArray(input.controls) ? input.controls : ['open'];
    const controls = ['open', 'unalarm'].filter(key => rawControls.includes(key));
    return {
        title: typeof input.title === 'string' ? input.title.slice(0, 80) : '',
        device: normalizeSingleDevice(input.device),
        controls: controls.length ? controls : ['open'],
        requireConfirm: input.requireConfirm !== false,
        requirePassword: Boolean(input.requirePassword),
        passwordCredential: input.passwordCredential && typeof input.passwordCredential === 'object'
            ? input.passwordCredential
            : null,
        showAuditLog: input.showAuditLog !== false,
        auditRows: [3, 5, 8, 10].includes(Number(input.auditRows)) ? Number(input.auditRows) : 5,
        refresh: ATTENDANCE_INTERVALS.includes(input.refresh) ? input.refresh : 30,
        appearance: DOOR_APPEARANCES.includes(input.appearance) ? input.appearance : 'dark',
    };
};

export const normalizeDoorStatsConfig = (value) => {
    const input = value || {};
    const brands = Array.isArray(input.brands)
        ? ATTENDANCE_BRANDS.filter(brand => input.brands.includes(brand))
        : ATTENDANCE_BRANDS;
    return {
        title: typeof input.title === 'string' ? input.title.slice(0, 80) : '',
        brands,
        devices: deviceList(input.devices, brands),
        range: input.range === 'week' ? 'week' : 'today',
        chartType: DOOR_STATS_CHART_TYPES.includes(input.chartType) ? input.chartType : 'trend',
        refresh: ATTENDANCE_INTERVALS.includes(input.refresh) ? input.refresh : 60,
        appearance: DOOR_APPEARANCES.includes(input.appearance) ? input.appearance : 'dark',
        autoSyncHik: input.autoSyncHik !== false,
    };
};

const calendarDay = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const ms = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : NaN;
};

export const validAttendanceDates = (start, end) => {
    const days = (calendarDay(end) - calendarDay(start)) / 86400000;
    return days >= 0 && days < 31;
};

const numericCode = (value) => /^\d+$/.test(String(value)) ? Number(value) : -1;
const hikPassed = [1, 2, 16, 38, 40, 43, 46, 54, 57, 60, 63, 66, 69, 72, 75, 77, 101, 181];
const hikFailed = [3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 39, 41, 42, 44, 45, 47, 48,
    55, 56, 58, 59, 61, 62, 64, 65, 67, 68, 70, 71, 73, 74, 76, 78, 79, 102, 103];
const hikCardPassed = [1, 2, 16, 40, 43, 46, 54, 57, 60, 63, 66, 69];
const hikFingerPassed = [38, 40, 43, 54, 57, 60, 66, 69, 72];
const hikFacePassed = [75, 77, 101, 181];
const hikFaceFailed = [76, 78, 79, 102, 103];
const hikCardFailed = [3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15];
const hikDoorAlertMinors = [25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 119, 169];

export function attendanceResult(row) {
    const status = numericCode(row.status);
    switch (String(row.protocol)) {
        case '14002': {
            if (status === 201) return ['unauthorized', 'warning'];
            if (status >= 0 && status <= 250) return ['normal', 'success'];
            const known = { 252: 'invalidPeriod', 253: 'invalidCombination', 254: 'invalidUser', 255: 'noStatus' };
            return known[status] ? [known[status], 'warning'] : ['unknown', 'neutral'];
        }
        case '14001': {
            const major = numericCode(row.major);
            const minor = numericCode(row.minor);
            if (major === 5 && hikPassed.includes(minor)) return ['passed', 'success'];
            if (major === 5 && hikFailed.includes(minor)) return ['failedVerification', 'warning'];
            return major >= 0 && minor >= 0 ? ['eventCode', 'neutral'] : ['unknown', 'neutral'];
        }
        case '14005':
            return [status === 0 ? 'entry' : status === 1 ? 'exit' : 'unknown', 'neutral'];
        default:
            return ['unknown', 'neutral'];
    }
}

export function describeDoorEvent(row) {
    const protocol = String((row && row.protocol) || '');
    if (protocol === '14001') {
        const major = numericCode(row.major);
        const minor = numericCode(row.minor);
        if (major === 5) {
            if (minor === 1) {
                return { category: 'access', method: 'card', labelKey: 'cardPassed', tone: 'success', isPersonAccess: true, isDoorMotion: false, isAlert: false, isSystemNoise: false };
            }
            if (hikFacePassed.includes(minor)) {
                return { category: 'access', method: 'face', labelKey: 'facePassed', tone: 'success', isPersonAccess: true, isDoorMotion: false, isAlert: false, isSystemNoise: false };
            }
            if (hikPassed.includes(minor)) {
                const method = hikFingerPassed.includes(minor) ? 'finger' : (hikCardPassed.includes(minor) ? 'card' : 'other');
                return { category: 'access', method, labelKey: method === 'finger' ? 'fingerPassed' : 'passed', tone: 'success', isPersonAccess: true, isDoorMotion: false, isAlert: false, isSystemNoise: false };
            }
            if (hikFaceFailed.includes(minor)) {
                return { category: 'alert', method: 'face', labelKey: 'faceFailed', tone: 'warning', isPersonAccess: true, isDoorMotion: false, isAlert: true, isSystemNoise: false };
            }
            if (minor === 9 || minor === 8) {
                return { category: 'alert', method: 'card', labelKey: 'invalidCard', tone: 'danger', isPersonAccess: true, isDoorMotion: false, isAlert: true, isSystemNoise: false };
            }
            if (hikFailed.includes(minor)) {
                const method = hikCardFailed.includes(minor) ? 'card' : 'other';
                return { category: 'alert', method, labelKey: 'failedVerification', tone: 'warning', isPersonAccess: true, isDoorMotion: false, isAlert: true, isSystemNoise: false };
            }
            if (minor === 21) {
                return { category: 'door', method: 'door', labelKey: 'doorUnlocked', tone: 'info', isPersonAccess: false, isDoorMotion: true, isAlert: false, isSystemNoise: false };
            }
            if (minor === 22) {
                return { category: 'door', method: 'door', labelKey: 'doorLocked', tone: 'neutral', isPersonAccess: false, isDoorMotion: true, isAlert: false, isSystemNoise: false };
            }
            if (minor === 23) {
                return { category: 'door', method: 'button', labelKey: 'exitButtonPressed', tone: 'info', isPersonAccess: false, isDoorMotion: true, isAlert: false, isSystemNoise: false };
            }
            if (minor === 24) {
                return { category: 'door', method: 'button', labelKey: 'exitButtonReleased', tone: 'neutral', isPersonAccess: false, isDoorMotion: true, isAlert: false, isSystemNoise: false };
            }
            if (minor === 27) {
                return { category: 'alert', method: 'alarm', labelKey: 'doorOpenTimeout', tone: 'danger', isPersonAccess: false, isDoorMotion: false, isAlert: true, isSystemNoise: false };
            }
            if (hikDoorAlertMinors.includes(minor)) {
                return { category: 'alert', method: 'alarm', labelKey: 'doorException', tone: 'warning', isPersonAccess: false, isDoorMotion: false, isAlert: true, isSystemNoise: false };
            }
            return { category: 'other', method: 'other', labelKey: 'eventCode', tone: 'neutral', isPersonAccess: false, isDoorMotion: false, isAlert: false, isSystemNoise: false };
        }
        if (major === 1) {
            return { category: 'alert', method: 'alarm', labelKey: 'doorAlarm', tone: 'danger', isPersonAccess: false, isDoorMotion: false, isAlert: true, isSystemNoise: false };
        }
        if (major === 2) {
            return { category: 'alert', method: 'system', labelKey: 'doorException', tone: 'warning', isPersonAccess: false, isDoorMotion: false, isAlert: true, isSystemNoise: false };
        }
        if (major === 3) {
            return { category: 'system', method: 'system', labelKey: 'systemEvent', tone: 'neutral', isPersonAccess: false, isDoorMotion: false, isAlert: false, isSystemNoise: true };
        }
        return { category: 'other', method: 'other', labelKey: major >= 0 && minor >= 0 ? 'eventCode' : 'unknown', tone: 'neutral', isPersonAccess: false, isDoorMotion: false, isAlert: false, isSystemNoise: false };
    }
    const [labelKey, tone] = attendanceResult(row || {});
    const isAlert = tone === 'warning' || tone === 'danger';
    const verify = String((row && row.verify) || '').toLowerCase();
    let method = 'other';
    if (protocol === '14005') method = 'palm';
    else if (verify === '15' || verify.includes('face')) method = 'face';
    else if (verify === '1' || verify.includes('finger')) method = 'finger';
    else if (verify === '4' || verify.includes('card') || (row && row.cardNo)) method = 'card';
    else if (verify === '3' || verify.includes('pass')) method = 'password';
    return {
        category: isAlert ? 'alert' : 'access',
        method,
        labelKey,
        tone,
        isPersonAccess: true,
        isDoorMotion: false,
        isAlert,
        isSystemNoise: false,
    };
}

export function filterDoorEvents(rows, filterMode = 'access') {
    const list = Array.isArray(rows) ? rows : [];
    if (filterMode === 'all') return list;
    return list.filter(row => {
        const info = describeDoorEvent(row);
        if (filterMode === 'access') return info.isPersonAccess;
        if (filterMode === 'accessAndDoor') return info.isPersonAccess || info.isDoorMotion;
        if (filterMode === 'alerts') return info.isAlert;
        return true;
    });
}

const getTodayPrefix = (now = new Date()) => {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

export function deriveDoorState(device, recentRows, now = new Date()) {
    const rows = Array.isArray(recentRows) ? recentRows : [];
    const devId = device ? String(device.id) : '';
    const scoped = devId ? rows.filter(r => !r.devId || String(r.devId) === devId) : rows;
    const todayPrefix = getTodayPrefix(now);

    let lockState = 'unknown';
    let lockUpdatedAt = '';
    let lastAccess = null;
    let accessCount = 0;
    let passCount = 0;
    let failCount = 0;
    let alertCount = 0;
    let openCount = 0;

    scoped.forEach(row => {
        const info = describeDoorEvent(row);
        const recTime = String(row.recordedAt || '');
        const isToday = recTime.startsWith(todayPrefix);

        if (lockState === 'unknown' && String(row.protocol) === '14001' && numericCode(row.major) === 5) {
            const minor = numericCode(row.minor);
            if (minor === 21) { lockState = 'open'; lockUpdatedAt = recTime; }
            else if (minor === 22) { lockState = 'closed'; lockUpdatedAt = recTime; }
        }
        if (!lastAccess && info.isPersonAccess) {
            lastAccess = { ...row, eventInfo: info };
        }
        if (isToday) {
            if (info.isPersonAccess) {
                accessCount += 1;
                if (info.tone === 'success') passCount += 1;
                else if (info.isAlert) failCount += 1;
            }
            if (info.isAlert) alertCount += 1;
            if (String(row.protocol) === '14001' && numericCode(row.major) === 5 && numericCode(row.minor) === 21) {
                openCount += 1;
            }
        }
    });

    const rawStatus = device && device.deviceStatus !== undefined && device.deviceStatus !== null
        ? String(device.deviceStatus) : '';
    const online = rawStatus === '1' ? 'online' : (rawStatus === '0' ? 'offline' : 'unknown');

    return {
        online,
        lockState,
        lockUpdatedAt,
        lastAccess,
        todayStats: { accessCount, passCount, failCount, alertCount, openCount },
    };
}

export function aggregateDoorStats(rows, range = 'today', now = new Date()) {
    const list = Array.isArray(rows) ? rows : [];
    const buckets = new Map();
    const methodCounts = { face: 0, card: 0, button: 0, finger: 0, palm: 0, other: 0 };
    const peopleMap = new Map();

    if (range === 'week') {
        for (let i = 6; i >= 0; i -= 1) {
            const dt = new Date(now.getTime() - i * 86400000);
            const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
            buckets.set(key, { label: key.slice(5), pass: 0, fail: 0, doorOpen: 0 });
        }
    } else {
        for (let h = 0; h < 24; h += 1) {
            const key = String(h).padStart(2, '0');
            buckets.set(key, { label: `${key}:00`, pass: 0, fail: 0, doorOpen: 0 });
        }
    }

    let totalAccess = 0;
    let passCount = 0;
    let failCount = 0;
    let alertCount = 0;
    let doorOpenCount = 0;

    list.forEach(row => {
        const info = describeDoorEvent(row);
        const recTime = String(row.recordedAt || '');
        const bucketKey = range === 'week' ? recTime.slice(0, 10) : recTime.slice(11, 13);
        const bucket = buckets.get(bucketKey);

        if (info.isPersonAccess) {
            totalAccess += 1;
            if (info.tone === 'success') {
                passCount += 1;
                if (bucket) bucket.pass += 1;
            } else if (info.isAlert) {
                failCount += 1;
                if (bucket) bucket.fail += 1;
            }
            const methodKey = Object.prototype.hasOwnProperty.call(methodCounts, info.method) ? info.method : 'other';
            methodCounts[methodKey] += 1;

            const name = row.personName || row.pin || '';
            if (name) {
                const prev = peopleMap.get(name) || { name, pin: row.pin || '', count: 0, failCount: 0 };
                prev.count += 1;
                if (info.isAlert) prev.failCount += 1;
                peopleMap.set(name, prev);
            }
        } else if (info.method === 'button' && info.labelKey === 'exitButtonPressed') {
            methodCounts.button += 1;
        }

        if (info.isAlert) alertCount += 1;
        if (info.labelKey === 'doorUnlocked') {
            doorOpenCount += 1;
            if (bucket) bucket.doorOpen += 1;
        }
    });

    const methodBreakdown = Object.entries(methodCounts)
        .filter(([, count]) => count > 0)
        .map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count);

    const topPeople = Array.from(peopleMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);

    const passRate = totalAccess > 0 ? Math.round((passCount / totalAccess) * 1000) / 10 : 100;

    return {
        timeline: Array.from(buckets.values()),
        methodBreakdown,
        topPeople,
        summary: { totalAccess, passCount, failCount, alertCount, doorOpenCount, passRate },
    };
}
