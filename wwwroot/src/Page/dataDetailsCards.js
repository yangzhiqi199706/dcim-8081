import { parseHistoryNumber } from './dataDetailsHistory';
import { detailFavoriteKey } from './dataDetailsFavorites';
import { isDetailRowStale } from './dataDetails';

const text = value => (value == null ? '' : String(value));

// Semantic keyword patterns using Unicode escapes so source files stay CJK-free.
const POWER_QUALITY_EXCLUSION_RE = /(?:(?:\u96f6\u5730|\u96f6\u5e8f|\u6f0f\u7535|\u5269\u4f59\u7535\u6d41|\u4e0d\u5e73\u8861|\u8c10\u6ce2)|zero[-\s]?ground|zero[-\s]?seq|leakage|unbalance|thd)/i;

const ALARM_OR_SIGNAL_NAME_RE = /(?:(?:\u544a\u8b66|\u62a5\u8b66|\u6545\u969c|\u8fc7\u8f7d|\u7f3a\u76f8|\u5f02\u5e38|\u901a\u8baf|\u901a\u4fe1|\u9632\u96f7|\u8d85\u6e29|\u6b20\u538b|\u8fc7\u538b|\u8fc7\u6d41|\u79bb\u7ebf|\u65ad\u7535|\u6389\u7535|\u6c34\u6d78|\u70df\u611f|\u95e8\u78c1|\u5f00\u5173\u72b6\u6001|\u8fd0\u884c\u72b6\u6001|\u5de5\u4f5c\u72b6\u6001|\u72b6\u6001)|alarm|fault|error|overload|comm|breaker|switch|status|state|leak|smoke|door|trip)/i;

const SWITCH_NAME_RE = /(?:(?:\u5f00\u5173\u72b6\u6001|\u5f00\u5173|\u65ad\u8def\u5668)|switch|breaker)/i;

const CLOSED_VALUE_RE = /(?:(?:\u5408\u95f8|\u95ed\u5408|\u5f00\u542f|\u8fd0\u884c|\u6b63\u5e38|\u5728\u7ebf)|closed|on|running|normal|online|ok)/i;
const OPEN_VALUE_RE = /(?:(?:\u5206\u95f8|\u65ad\u5f00|\u5173\u95ed|\u505c\u6b62|\u5f85\u673a|\u79bb\u7ebf)|open|off|stopped|standby|offline)/i;
const ABNORMAL_VALUE_RE = /(?:(?:\u544a\u8b66|\u62a5\u8b66|\u6545\u969c|\u5f02\u5e38|\u8fc7\u8f7d|\u8131\u6263|\u8df3\u95f8)|alarm|fault|abnormal|overload|trip|fail)/i;

const LOAD_RATE_RE = /(?:(?:\u8d1f\u8f7d\u7387|\u8d1f\u8f7d)|load\s*rate|load\b|utilization)/i;
const HIGHER_IS_BETTER_PERCENT_RE = /(?:(?:\u5bb9\u91cf|\u5065\u5eb7\u5ea6|\u5065\u5eb7|\u8377\u7535|\u5269\u4f59\u7535\u91cf|\u7535\u6c60\u7535\u91cf|\u6548\u7387|\u5b8c\u597d\u7387|\u53ef\u7528\u7387|\u5728\u7ebf\u7387|\u5408\u683c\u7387)|\bsoc\b|\bsoh\b|capacity|health|efficiency|availability)/i;
const PERCENT_BAR_RE = /(?:(?:\u8d1f\u8f7d\u7387|\u8d1f\u8f7d|\u5bb9\u91cf|\u5065\u5eb7\u5ea6|\u6e7f\u5ea6|\u5f00\u5ea6|\u4e0d\u5e73\u8861\u5ea6|\u8c10\u6ce2)|load|soc|soh|capacity|health|humidity|opening|unbalance|thd)/i;
const UNBALANCE_RE = /(?:(?:\u4e0d\u5e73\u8861|\u8c10\u6ce2)|unbalance|thd)/i;
const ZERO_GROUND_RE = /(?:(?:\u96f6\u5730\u7535\u538b|\u96f6\u5730)|zero[-\s]?ground|n[-\s]?g\s*volt)/i;
const ZERO_SEQ_RE = /(?:(?:\u96f6\u5e8f\u7535\u6d41|\u96f6\u5e8f)|zero[-\s]?seq)/i;
const LEAKAGE_RE = /(?:(?:\u6f0f\u7535\u6d41|\u6f0f\u7535|\u5269\u4f59\u7535\u6d41)|leakage|residual\s*curr)/i;
const POWER_FACTOR_RE = /(?:(?:\u529f\u7387\u56e0\u6570)|power\s*factor|\bpf\b)/i;
const FREQUENCY_RE = /(?:(?:\u9891\u7387)|freq)/i;
const TOTAL_POWER_RE = /(?:(?:\u603b\u6709\u529f\u529f\u7387|\u603b\u529f\u7387)|total\s*(?:active\s*)?power)/i;

// Ordered longest-first so compound metric suffixes match before shorter ones.
const ENTITY_METRIC_SUFFIXES = [
    { role: 'switch', priority: 90, re: /(?:\u5f00\u5173\u72b6\u6001|switch\s*status|breaker\s*status)$/i },
    { role: 'status', priority: 92, re: /(?:\u8fd0\u884c\u72b6\u6001|\u5de5\u4f5c\u72b6\u6001|\u63a7\u5236\u72b6\u6001|\u72b6\u6001|running\s*status|control\s*status|status|state)$/i },
    { role: 'alarm', priority: 95, re: /(?:\u8fc7\u8f7d\u544a\u8b66|\u544a\u8b66|\u62a5\u8b66|\u6545\u969c|alarm|fault)$/i },
    { role: 'load', priority: 20, re: /(?:\u8d1f\u8f7d\u7387|\u8d1f\u8f7d|load\s*rate|load)$/i },
    { role: 'current', priority: 10, re: /(?:\u8f93\u51fa\u7535\u6d41|\u8f93\u5165\u7535\u6d41|\u652f\u8def\u7535\u6d41|\u7535\u6d41|output\s*current|input\s*current|current)$/i },
    { role: 'power', priority: 30, re: /(?:\u6709\u529f\u529f\u7387|\u65e0\u529f\u529f\u7387|\u89c6\u5728\u529f\u7387|\u529f\u7387|active\s*power|reactive\s*power|apparent\s*power|power)$/i },
    { role: 'voltage', priority: 40, re: /(?:\u8f93\u51fa\u7535\u538b|\u8f93\u5165\u7535\u538b|\u652f\u8def\u7535\u538b|\u5355\u4f53\u7535\u538b|\u7535\u538b|output\s*voltage|input\s*voltage|voltage)$/i },
    { role: 'energy', priority: 50, re: /(?:\u6709\u529f\u7535\u80fd|\u65e0\u529f\u7535\u80fd|\u7d2f\u8ba1\u7535\u80fd|\u7535\u80fd|\u7535\u91cf|active\s*energy|energy|kwh)$/i },
    { role: 'pf', priority: 55, re: /(?:\u529f\u7387\u56e0\u6570|power\s*factor|pf)$/i },
    { role: 'freq', priority: 58, re: /(?:\u9891\u7387|frequency|freq)$/i },
    { role: 'poleTemp', priority: 45, re: /(?:\u6781\u67f1\u6e29\u5ea6|pole\s*temp(?:erature)?)$/i },
    { role: 'temp', priority: 15, re: /(?:\u6e29\u5ea6|temperature|temp)$/i },
    { role: 'humidity', priority: 25, re: /(?:\u6e7f\u5ea6|humidity|rh)$/i },
    { role: 'resistance', priority: 35, re: /(?:\u5185\u963b|resistance|impedance)$/i },
    { role: 'soh', priority: 36, re: /(?:\u5065\u5eb7\u5ea6|soh|health)$/i },
    { role: 'initCap', priority: 52, re: /(?:\u521d\u59cb\u5bb9\u91cf|initial\s*capacity)$/i },
    { role: 'soc', priority: 22, re: /(?:\u5269\u4f59\u5bb9\u91cf|\u5bb9\u91cf|soc)$/i },
    { role: 'speed', priority: 28, re: /(?:\u8f6c\u901f|\u98ce\u901f|speed|rpm)$/i },
    { role: 'opening', priority: 29, re: /(?:\u5f00\u5ea6|opening|valve)$/i },
    { role: 'pressure', priority: 38, re: /(?:\u538b\u529b|pressure)$/i },
    { role: 'runtime', priority: 60, re: /(?:\u7d2f\u8ba1\u8fd0\u884c\u65f6\u95f4|\u8fd0\u884c\u65f6\u95f4|accumulated\s*runtime|runtime|hours)$/i },
];

const THREE_PHASE_LINE_RE = /^(.*?)(AB|BC|CA)(?:\u76f8)?(\u7ebf\u7535\u538b|\u7535\u538b|\s*line\s*volt(?:age)?|\s*volt(?:age)?)$/i;
const THREE_PHASE_CN_RE = /^(.*?)([ABCUVW])\u76f8(.*)$/i;
const THREE_PHASE_CN_SUFFIX_RE = /^(.*?)([ABCUVW])\u76f8$/i;
const THREE_PHASE_LN_RE = /^(.*?)(?:^|[\s_-])(?:phase\s*([ABC])|(L[123]))(?:$|[\s_-])(.*)$/i;

const PHASE_INDEX_MAP = {
    A: 0, U: 0, L1: 0, AB: 0,
    B: 1, V: 1, L2: 1, BC: 1,
    C: 2, W: 2, L3: 2, CA: 2,
};

const cleanSegment = value => text(value).replace(/^[\s\-_/:.]+|[\s\-_/:.]+$/g, '').trim();

export const isRowNumeric = row => {
    if (!row || row.value == null || row.value === '' || row.value === '--') return false;
    return parseHistoryNumber(row.value) !== null;
};

export const getRowNumericValue = row => {
    const parsed = parseHistoryNumber(row && row.value);
    return parsed ? parsed.value : null;
};

const ANALOG_QUANTITY_NAME_RE = /(?:(?:\u9608\u503c|\u95e8\u9650|\u4e0a\u9650|\u4e0b\u9650|\u9ad8\u9650|\u4f4e\u9650|\u8bbe\u5b9a|\u6570\u76ee|\u6570\u91cf|\u6b21\u6570|\u65f6\u95f4|\u65f6\u957f|\u5bff\u547d|\u8f6c\u901f|\u5f00\u5ea6|\u8f93\u51fa)|threshold|limit|setpoint|count|runtime|hours|speed|opening)/i;

export const isSignalRow = row => {
    if (!row) return false;
    // 1. Authoritative protocol DataType & Enum Script rule:
    //    Enum (\u679a\u4e3e / enum script) -> Signal (status); Analog (\u6a21\u62df\u91cf) -> Metric (parameter).
    if (row.isEnum === true) return true;
    if (row.isAnalog === true) return false;
    const cleanDt = text(row.dataType).trim();
    const cleanUnit = text(row.unit).trim();
    if (cleanDt === '\u679a\u4e3e' || /^enum$/i.test(cleanDt)) return !cleanUnit;
    if (cleanDt === '\u6a21\u62df\u91cf' || /^analog$/i.test(cleanDt)) return false;

    // 2. Fallback when protocol metadata is absent:
    if (cleanUnit) return false;
    const name = text(row.name);
    if (ANALOG_QUANTITY_NAME_RE.test(name)) return false;
    const numeric = isRowNumeric(row);
    const valueText = text(row.value).trim();
    if (!numeric) {
        if (row.status === 'noData' && !ALARM_OR_SIGNAL_NAME_RE.test(name)) return false;
        return true;
    }
    // Pure 0/1 flags whose name clearly indicates an alarm, fault, or breaker state belong in LED signals.
    const num = getRowNumericValue(row);
    if ((num === 0 || num === 1) && !cleanUnit && ALARM_OR_SIGNAL_NAME_RE.test(name)) return true;
    if (ABNORMAL_VALUE_RE.test(valueText) || CLOSED_VALUE_RE.test(valueText) || OPEN_VALUE_RE.test(valueText)) return true;
    return false;
};

export const computeMetricBar = row => {
    const num = getRowNumericValue(row);
    if (num === null) return null;
    const name = text(row.name);
    const unit = text(row.unit).trim();

    if (unit === '%' || PERCENT_BAR_RE.test(name)) {
        const clamped = Math.max(0, Math.min(100, num));
        let tone = 'good';
        if (row.status === 'alarm') tone = 'danger';
        else if (HIGHER_IS_BETTER_PERCENT_RE.test(name)) tone = 'good';
        else if (UNBALANCE_RE.test(name)) tone = num >= 10 ? 'warn' : 'good';
        else if (LOAD_RATE_RE.test(name)) tone = num >= 70 ? 'warn' : 'good';
        else tone = 'info';
        return { percent: clamped, tone };
    }
    if (POWER_FACTOR_RE.test(name) && num >= 0 && num <= 1.05) {
        const clamped = Math.max(0, Math.min(100, num * 100));
        const tone = row.status === 'alarm' ? 'danger' : num < 0.85 ? 'warn' : 'info';
        return { percent: clamped, tone };
    }
    if (ZERO_GROUND_RE.test(name)) {
        const clamped = Math.max(0, Math.min(100, (num / 5) * 100));
        const tone = row.status === 'alarm' ? 'danger' : num >= 2 ? 'warn' : 'info';
        return { percent: clamped, tone };
    }
    if (ZERO_SEQ_RE.test(name)) {
        const clamped = Math.max(0, Math.min(100, (num / 30) * 100));
        const tone = row.status === 'alarm' ? 'danger' : num >= 10 ? 'warn' : 'info';
        return { percent: clamped, tone };
    }
    if (LEAKAGE_RE.test(name)) {
        const scale = unit.toLowerCase() === 'ma' ? 500 : 0.5;
        const clamped = Math.max(0, Math.min(100, (num / scale) * 100));
        const tone = row.status === 'alarm' ? 'danger' : clamped >= 30 ? 'warn' : 'good';
        return { percent: clamped, tone };
    }
    return null;
};

export const getSignalTone = (row, now, staleAfterMs) => {
    if (!row) return 'muted';
    if (row.status === 'alarm') return 'danger';
    if (row.status === 'noData') return 'warn';
    const val = text(row.value).trim();
    if (ABNORMAL_VALUE_RE.test(val)) return 'warn';
    if (OPEN_VALUE_RE.test(val)) return 'muted';
    if (CLOSED_VALUE_RE.test(val)) return 'good';
    if (isDetailRowStale(row, now, staleAfterMs)) return 'warn';
    if (row.status === 'normal') return 'good';
    return 'info';
};

const parseThreePhaseRow = row => {
    if (!isRowNumeric(row)) return null;
    const name = text(row.name).trim();
    if (ALARM_OR_SIGNAL_NAME_RE.test(name) || POWER_QUALITY_EXCLUSION_RE.test(name)) return null;

    let match = name.match(THREE_PHASE_LINE_RE);
    if (match) {
        const groupPrefix = cleanSegment(match[1]);
        const phaseCode = match[2].toUpperCase();
        const metricLabel = cleanSegment(match[3]) || 'Line Voltage';
        return { groupPrefix, metricLabel, phaseIndex: PHASE_INDEX_MAP[phaseCode], isLine: true };
    }

    match = name.match(THREE_PHASE_CN_SUFFIX_RE);
    if (match) {
        const metricLabel = cleanSegment(match[1]);
        const phaseCode = match[2].toUpperCase();
        if (metricLabel) return { groupPrefix: '', metricLabel, phaseIndex: PHASE_INDEX_MAP[phaseCode], isLine: false };
    }

    match = name.match(THREE_PHASE_CN_RE);
    if (match) {
        const groupPrefix = cleanSegment(match[1]);
        const phaseCode = match[2].toUpperCase();
        const metricLabel = cleanSegment(match[3]);
        if (metricLabel) return { groupPrefix, metricLabel, phaseIndex: PHASE_INDEX_MAP[phaseCode], isLine: false };
    }

    match = name.match(THREE_PHASE_LN_RE);
    if (match) {
        const groupPrefix = cleanSegment(match[1]);
        const phaseCode = (match[2] || match[3] || '').toUpperCase();
        const metricLabel = cleanSegment(match[4]);
        if (phaseCode && (groupPrefix || metricLabel)) {
            return {
                groupPrefix: metricLabel ? groupPrefix : '',
                metricLabel: metricLabel || groupPrefix,
                phaseIndex: PHASE_INDEX_MAP[phaseCode],
                isLine: false,
            };
        }
    }
    return null;
};

const parseEntityMetric = row => {
    const name = text(row.name).trim();
    if (!name || POWER_QUALITY_EXCLUSION_RE.test(name)) return null;
    const cleanUnit = text(row && row.unit).trim();
    const isAnalog = Boolean(row && row.isAnalog) || Boolean(cleanUnit);
    for (let i = 0; i < ENTITY_METRIC_SUFFIXES.length; i += 1) {
        const spec = ENTITY_METRIC_SUFFIXES[i];
        const match = name.match(spec.re);
        if (match) {
            const prefix = cleanSegment(name.slice(0, match.index));
            const label = cleanSegment(match[0]);
            if (prefix && prefix.length >= 2) {
                if (isAnalog && (spec.role === 'status' || spec.role === 'switch' || spec.role === 'alarm')) {
                    if (/^rpm$/i.test(cleanUnit)) {
                        return { entityName: prefix, metricLabel: label, role: 'speed', priority: 28 };
                    }
                    if (cleanUnit === '%') {
                        return { entityName: prefix, metricLabel: label, role: 'opening', priority: 29 };
                    }
                    return { entityName: prefix, metricLabel: label, role: 'metric', priority: 32 };
                }
                return { entityName: prefix, metricLabel: label, role: spec.role, priority: spec.priority };
            }
        }
    }
    return null;
};

export const buildSmartCardModel = (rows = [], options = {}) => {
    const favoriteKeys = options.favoriteKeys || new Set();
    const now = options.now || Date.now();
    const staleAfterMs = options.staleAfterMs || 300000;
    const consumedIds = new Set();

    // 1. Detect 3-phase electrical matrices (only when >= 2 phases exist for a metric).
    const phaseTableMap = new Map();
    rows.forEach(row => {
        const parsed = parseThreePhaseRow(row);
        if (!parsed) return;
        const devicePrefix = text(row.deviceName);
        const tableKey = `${devicePrefix}\u0000${parsed.groupPrefix}`;
        if (!phaseTableMap.has(tableKey)) {
            phaseTableMap.set(tableKey, {
                key: tableKey,
                deviceName: devicePrefix,
                groupPrefix: parsed.groupPrefix,
                metrics: new Map(),
                badges: [],
            });
        }
        const table = phaseTableMap.get(tableKey);
        const metricKey = `${parsed.isLine ? 'L' : 'P'}:${parsed.metricLabel}`;
        if (!table.metrics.has(metricKey)) {
            table.metrics.set(metricKey, { label: parsed.metricLabel, isLine: parsed.isLine, phases: [null, null, null] });
        }
        const metric = table.metrics.get(metricKey);
        if (!metric.phases[parsed.phaseIndex]) {
            metric.phases[parsed.phaseIndex] = row;
        }
    });

    const threePhaseTables = [];
    phaseTableMap.forEach(table => {
        const validRows = [];
        table.metrics.forEach(metric => {
            const count = metric.phases.filter(Boolean).length;
            if (count >= 2) {
                validRows.push(metric);
                metric.phases.forEach(cell => { if (cell) consumedIds.add(cell.id); });
            }
        });
        if (validRows.length > 0) {
            threePhaseTables.push({
                key: table.key,
                deviceName: table.deviceName,
                title: table.groupPrefix,
                rows: validRows,
                badges: [],
                hasAlarm: validRows.some(metric => metric.phases.some(cell => cell && cell.status === 'alarm')),
            });
        }
    });

    // Attach companion header badges (Frequency / Power Factor / Total Power) sharing a 3-phase table prefix.
    if (threePhaseTables.length > 0) {
        rows.forEach(row => {
            if (consumedIds.has(row.id) || !isRowNumeric(row)) return;
            const name = text(row.name).trim();
            if (!FREQUENCY_RE.test(name) && !POWER_FACTOR_RE.test(name) && !TOTAL_POWER_RE.test(name)) return;
            const matchTable = threePhaseTables.find(table =>
                table.title
                && table.deviceName === text(row.deviceName)
                && name.startsWith(table.title)
                && table.badges.length < 3);
            if (matchTable) {
                const shortLabel = cleanSegment(name.slice(matchTable.title.length)) || name;
                matchTable.badges.push({ row, label: shortLabel });
                consumedIds.add(row.id);
            }
        });
    }

    // 2. Group sub-entity composite cards (e.g., IT Cabinet A1..B34, Battery Cell 1..32, Module 1..N).
    const entityGroups = new Map();
    rows.forEach((row, index) => {
        if (consumedIds.has(row.id)) return;
        const parsed = parseEntityMetric(row);
        if (!parsed) return;
        const deviceName = text(row.deviceName);
        const key = `${deviceName}\u0000${parsed.entityName}`;
        if (!entityGroups.has(key)) {
            entityGroups.set(key, { key, deviceName, entityName: parsed.entityName, firstIndex: index, items: [] });
        }
        entityGroups.get(key).items.push({ row, ...parsed });
    });

    const entityCards = [];
    entityGroups.forEach(group => {
        const hasNumeric = group.items.some(item => isRowNumeric(item.row));
        if (group.items.length < 2 || !hasNumeric) return;
        // Avoid duplicating identical metric labels inside a single entity card.
        const uniqueLabels = new Set(group.items.map(item => item.metricLabel));
        if (uniqueLabels.size < 2) return;

        group.items.forEach(item => consumedIds.add(item.row.id));

        const statusItem = group.items.find(item => item.role === 'switch')
            || group.items.find(item => item.role === 'status')
            || group.items.find(item => item.role === 'alarm');

        const numericItems = group.items
            .filter(item => item !== statusItem && isRowNumeric(item.row))
            .sort((left, right) => left.priority - right.priority);

        const primaryItem = numericItems[0] || group.items.find(item => item !== statusItem) || group.items[0];
        const loadItem = group.items.find(item => item !== primaryItem && item !== statusItem && (item.role === 'load' || item.role === 'soc' || text(item.row.unit).trim() === '%'))
            || (primaryItem && (primaryItem.role === 'load' || primaryItem.role === 'soc' || text(primaryItem.row.unit).trim() === '%') ? primaryItem : null);

        const subItems = group.items.filter(item => item !== primaryItem && item !== statusItem && item !== loadItem);
        const alarmItem = group.items.find(item => item.row.status === 'alarm') || null;
        const hasFavorite = group.items.some(item => favoriteKeys.has(detailFavoriteKey(item.row.history)));
        const hasStale = group.items.some(item => isDetailRowStale(item.row, now, staleAfterMs));
        const barRow = loadItem ? loadItem.row : primaryItem ? primaryItem.row : null;
        const bar = barRow ? computeMetricBar(barRow) : null;
        const isHighLoad = Boolean(bar && (bar.tone === 'danger' || bar.tone === 'warn'));

        let badgeTone = 'good';
        if (alarmItem) badgeTone = 'danger';
        else if (statusItem) badgeTone = getSignalTone(statusItem.row, now, staleAfterMs);
        else if (bar && bar.tone === 'danger') badgeTone = 'danger';
        else if (bar && bar.tone === 'warn') badgeTone = 'warn';
        else if (hasStale) badgeTone = 'warn';

        entityCards.push({
            key: group.key,
            deviceName: group.deviceName,
            entityName: group.entityName,
            firstIndex: group.firstIndex,
            items: group.items,
            primaryItem,
            loadItem: loadItem === primaryItem ? null : loadItem,
            statusItem,
            subItems,
            bar,
            hasAlarm: Boolean(alarmItem),
            alarmItem,
            hasFavorite,
            hasStale,
            isHighLoad,
            badgeTone,
        });
    });

    // Preserve row-derived ordering (respects alarmFirst / favoritesFirst / sortBy from parent!).
    entityCards.sort((left, right) => {
        if (options.favoritesFirst && left.hasFavorite !== right.hasFavorite) {
            return Number(right.hasFavorite) - Number(left.hasFavorite);
        }
        if (options.alarmFirst && left.hasAlarm !== right.hasAlarm) {
            return Number(right.hasAlarm) - Number(left.hasAlarm);
        }
        return left.firstIndex - right.firstIndex;
    });

    // 3. Split remaining rows into Telemetry Micro-Cards vs LED Signal Matrix.
    const metricCards = [];
    const signalRows = [];
    rows.forEach(row => {
        if (consumedIds.has(row.id)) return;
        if (isSignalRow(row)) {
            signalRows.push({
                row,
                tone: getSignalTone(row, now, staleAfterMs),
                stale: isDetailRowStale(row, now, staleAfterMs),
            });
        } else {
            metricCards.push({
                row,
                bar: computeMetricBar(row),
                stale: isDetailRowStale(row, now, staleAfterMs),
            });
        }
    });

    // 4. Compute Health Summary insights across all visible rows.
    let peakLoad = null;
    let switchTotal = 0;
    let switchClosed = 0;
    let alarmCount = 0;
    let staleCount = 0;

    rows.forEach(row => {
        if (row.status === 'alarm') alarmCount += 1;
        if (isDetailRowStale(row, now, staleAfterMs)) staleCount += 1;

        const name = text(row.name);
        const unit = text(row.unit).trim();
        const num = getRowNumericValue(row);
        if (num !== null && LOAD_RATE_RE.test(name) && !UNBALANCE_RE.test(name) && !HIGHER_IS_BETTER_PERCENT_RE.test(name)) {
            if (!peakLoad || num > peakLoad.numericValue) {
                peakLoad = { name, value: row.value, numericValue: num, unit: unit || '%' };
            }
        }
        if (SWITCH_NAME_RE.test(name) && !/(?:\u6545\u969c|\u544a\u8b66|\u62a5\u8b66|fault|alarm)/i.test(name)) {
            switchTotal += 1;
            const valText = text(row.value).trim();
            if (CLOSED_VALUE_RE.test(valText) || num === 1) switchClosed += 1;
        }
    });

    const multipleDevices = new Set(rows.map(row => text(row.deviceName)).filter(Boolean)).size > 1;

    return {
        entityCards,
        threePhaseTables,
        metricCards,
        signalRows,
        multipleDevices,
        summary: {
            total: rows.length,
            alarmCount,
            staleCount,
            peakLoad,
            switchSummary: switchTotal >= 3 ? { closed: switchClosed, total: switchTotal } : null,
        },
    };
};
