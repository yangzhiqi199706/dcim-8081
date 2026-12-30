export const RULE_OPERATORS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'range', 'default'];

export const AGGREGATE_MODES = ['single', 'sum', 'max', 'avg', 'min', 'countEq'];

export const parseNumericCandidate = (value) => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    const direct = Number(trimmed);
    if (Number.isFinite(direct)) return direct;
    const stripped = trimmed.replace(/\([^)]*\)/g, '').trim();
    const numStripped = Number(stripped);
    if (Number.isFinite(numStripped)) return numStripped;
    const match = stripped.match(/^-?\d+(?:\.\d+)?/);
    if (!match) return null;
    const parsed = Number(match[0]);
    return Number.isFinite(parsed) ? parsed : null;
};

export const evaluateOperator = (rawValue, operator, targetValue, maxValue) => {
    const op = RULE_OPERATORS.includes(operator) ? operator : 'eq';
    if (op === 'default') return true;
    const numVal = parseNumericCandidate(rawValue);
    const numTarget = parseNumericCandidate(targetValue);
    const strVal = rawValue === null || rawValue === undefined ? '' : String(rawValue).trim();
    const strTarget = targetValue === null || targetValue === undefined ? '' : String(targetValue).trim();

    if (op === 'eq') {
        if (numVal !== null && numTarget !== null) return numVal === numTarget;
        return strVal === strTarget;
    }
    if (op === 'ne') {
        if (numVal !== null && numTarget !== null) return numVal !== numTarget;
        return strVal !== strTarget;
    }
    if (numVal === null || numTarget === null) return false;
    if (op === 'gt') return numVal > numTarget;
    if (op === 'gte') return numVal >= numTarget;
    if (op === 'lt') return numVal < numTarget;
    if (op === 'lte') return numVal <= numTarget;
    if (op === 'range') {
        const numMax = parseNumericCandidate(maxValue);
        if (numMax === null) return numVal >= numTarget;
        return numVal >= Math.min(numTarget, numMax) && numVal <= Math.max(numTarget, numMax);
    }
    return false;
};

const toRuleResult = (rule, rawValue) => ({
    matched: true,
    rule,
    text: rule.conditionText !== undefined && rule.conditionText !== ''
        ? rule.conditionText
        : (rule.text !== undefined && rule.text !== '' ? rule.text : (rawValue === null || rawValue === undefined ? '' : String(rawValue))),
    color: rule.statusSelectColor || rule.color || '',
    bgColor: rule.bgColor || '',
    borderColor: rule.borderColor || '',
    dotColor: rule.dotColor || rule.statusSelectColor || rule.color || '',
    blink: Boolean(rule.blink),
});

export const matchWhereRule = (rawValue, rules, fallbackValue) => {
    if (!Array.isArray(rules) || rules.length === 0) return null;
    let defaultRule = null;
    const candidates = [rawValue];
    if (fallbackValue !== undefined && fallbackValue !== rawValue) {
        candidates.push(fallbackValue);
    }

    for (let i = 0; i < rules.length; i += 1) {
        const rule = rules[i];
        if (!rule || typeof rule !== 'object') continue;
        const op = RULE_OPERATORS.includes(rule.operator) ? rule.operator : 'eq';
        if (op === 'default') {
            if (!defaultRule) defaultRule = rule;
            continue;
        }
        const target = rule.conditionNum !== undefined ? rule.conditionNum : rule.value;
        const maxVal = rule.conditionMax !== undefined ? rule.conditionMax : rule.maxValue;
        for (let c = 0; c < candidates.length; c += 1) {
            if (evaluateOperator(candidates[c], op, target, maxVal)) {
                return toRuleResult(rule, candidates[c]);
            }
        }
    }

    // Also match when backend protocol already translated an enum code to the exact rule label.
    for (let i = 0; i < rules.length; i += 1) {
        const rule = rules[i];
        if (!rule || typeof rule !== 'object') continue;
        const op = RULE_OPERATORS.includes(rule.operator) ? rule.operator : 'eq';
        if (op !== 'eq') continue;
        const label = rule.conditionText !== undefined ? String(rule.conditionText).trim() : '';
        if (!label) continue;
        for (let c = 0; c < candidates.length; c += 1) {
            const valStr = candidates[c] === null || candidates[c] === undefined ? '' : String(candidates[c]).trim();
            if (valStr && valStr === label) {
                return toRuleResult(rule, candidates[c]);
            }
        }
    }

    if (defaultRule) {
        return toRuleResult(defaultRule, fallbackValue !== undefined ? fallbackValue : rawValue);
    }
    return null;
};

export const evaluateNumericThresholds = (rawValue, thresholds) => {
    if (!Array.isArray(thresholds) || thresholds.length === 0) return null;
    for (let i = 0; i < thresholds.length; i += 1) {
        const item = thresholds[i];
        if (!item || typeof item !== 'object') continue;
        const op = RULE_OPERATORS.includes(item.operator) ? item.operator : 'gte';
        if (evaluateOperator(rawValue, op, item.value, item.maxValue)) {
            return {
                color: item.color || '',
                bgColor: item.bgColor || '',
                label: item.label || '',
            };
        }
    }
    return null;
};

export const normalizeDataFormatConfig = (config) => {
    const src = config && typeof config === 'object' ? config : {};
    const decimalsRaw = src.decimals;
    const decimals = decimalsRaw === '' || decimalsRaw === null || decimalsRaw === undefined
        ? null
        : (Number.isFinite(Number(decimalsRaw)) ? Math.max(0, Math.min(6, Math.round(Number(decimalsRaw)))) : null);
    const aggregateMode = AGGREGATE_MODES.includes(src.aggregateMode) ? src.aggregateMode : 'single';
    const thresholds = Array.isArray(src.thresholds)
        ? src.thresholds.filter(Boolean).map((item, idx) => ({
            id: item.id || `th_${idx + 1}`,
            operator: RULE_OPERATORS.includes(item.operator) ? item.operator : 'gte',
            value: item.value === undefined || item.value === null ? '' : String(item.value),
            maxValue: item.maxValue === undefined || item.maxValue === null ? '' : String(item.maxValue),
            color: item.color || '#f3af2c',
        }))
        : [];
    const unitFontSizeRaw = src.unitFontSize;
    const unitFontSize = unitFontSizeRaw === '' || unitFontSizeRaw === null || unitFontSizeRaw === undefined
        ? null
        : (Number.isFinite(Number(unitFontSizeRaw)) && Number(unitFontSizeRaw) > 0 ? Math.max(8, Math.min(72, Math.round(Number(unitFontSizeRaw)))) : null);
    return {
        prefix: typeof src.prefix === 'string' ? src.prefix : '',
        suffix: typeof src.suffix === 'string' ? src.suffix : '',
        decimals,
        emptyText: typeof src.emptyText === 'string' ? src.emptyText : '--',
        unitFontSize,
        unitColor: typeof src.unitColor === 'string' ? src.unitColor : '',
        aggregateMode,
        countTarget: src.countTarget === undefined || src.countTarget === null ? '1' : String(src.countTarget),
        thresholds,
    };
};

export const hasCustomUnitStyle = (formatConfig) => {
    if (!formatConfig || typeof formatConfig !== 'object') return false;
    const cfg = normalizeDataFormatConfig(formatConfig);
    return Boolean(cfg.suffix && (cfg.unitFontSize !== null || Boolean(cfg.unitColor)));
};

export const formatDataTextParts = (rawValue, formatConfig) => {
    const cfg = normalizeDataFormatConfig(formatConfig);
    const isMissing = rawValue === null || rawValue === undefined || String(rawValue).trim() === '';
    if (isMissing) {
        return {
            prefix: '',
            valueText: cfg.emptyText || '--',
            suffix: '',
            text: cfg.emptyText || '--',
            color: '',
            unitFontSize: cfg.unitFontSize,
            unitColor: cfg.unitColor,
            isMissing: true,
        };
    }
    const numVal = parseNumericCandidate(rawValue);
    let coreText = String(rawValue).trim();
    if (numVal !== null && cfg.decimals !== null) {
        coreText = numVal.toFixed(cfg.decimals);
    }
    const thresholdHit = evaluateNumericThresholds(numVal !== null ? numVal : rawValue, cfg.thresholds);
    const prefix = cfg.prefix || '';
    const suffix = cfg.suffix ? (cfg.suffix.startsWith(' ') || cfg.suffix === '%' ? cfg.suffix : ` ${cfg.suffix}`) : '';
    return {
        prefix,
        valueText: coreText,
        suffix,
        text: `${prefix}${coreText}${suffix}`,
        color: thresholdHit ? thresholdHit.color : '',
        unitFontSize: cfg.unitFontSize,
        unitColor: cfg.unitColor,
        isMissing: false,
    };
};

export const formatDataTextValue = (rawValue, formatConfig) => {
    const parts = formatDataTextParts(rawValue, formatConfig);
    return {
        text: parts.text,
        color: parts.color,
        isMissing: parts.isMissing,
    };
};

export const computeAggregateDetail = (rawValues, aggregateMode = 'single', countTarget = '1', alternateValues = null) => {
    const list = Array.isArray(rawValues) ? rawValues : [rawValues];
    const altList = Array.isArray(alternateValues) ? alternateValues : null;
    const mode = AGGREGATE_MODES.includes(aggregateMode) ? aggregateMode : 'single';
    const totalCount = list.length;

    if (mode === 'single') {
        const val = list.length > 0 ? list[0] : null;
        const valid = val !== null && val !== undefined && String(val).trim() !== '';
        return { value: val, winnerIndex: valid ? 0 : -1, validCount: valid ? 1 : 0, totalCount };
    }
    if (mode === 'countEq') {
        let matched = 0;
        let validCount = 0;
        list.forEach((item, idx) => {
            const alt = altList ? altList[idx] : undefined;
            const hasVal = (item !== null && item !== undefined && String(item).trim() !== '')
                || (alt !== null && alt !== undefined && String(alt).trim() !== '');
            if (hasVal) validCount += 1;
            const hit = evaluateOperator(item, 'eq', countTarget)
                || (alt !== undefined && alt !== item && evaluateOperator(alt, 'eq', countTarget));
            if (hit) matched += 1;
        });
        return { value: matched, winnerIndex: -1, validCount, totalCount };
    }

    const entries = [];
    list.forEach((item, idx) => {
        const primary = parseNumericCandidate(item);
        const num = primary !== null ? primary : (altList ? parseNumericCandidate(altList[idx]) : null);
        if (num !== null) entries.push({ index: idx, value: num });
    });
    if (entries.length === 0) {
        return { value: null, winnerIndex: -1, validCount: 0, totalCount };
    }
    if (mode === 'sum') {
        return {
            value: entries.reduce((acc, entry) => acc + entry.value, 0),
            winnerIndex: -1,
            validCount: entries.length,
            totalCount,
        };
    }
    if (mode === 'max') {
        let best = entries[0];
        for (let i = 1; i < entries.length; i += 1) {
            if (entries[i].value > best.value) best = entries[i];
        }
        return { value: best.value, winnerIndex: best.index, validCount: entries.length, totalCount };
    }
    if (mode === 'min') {
        let best = entries[0];
        for (let i = 1; i < entries.length; i += 1) {
            if (entries[i].value < best.value) best = entries[i];
        }
        return { value: best.value, winnerIndex: best.index, validCount: entries.length, totalCount };
    }
    if (mode === 'avg') {
        const sum = entries.reduce((acc, entry) => acc + entry.value, 0);
        return { value: sum / entries.length, winnerIndex: -1, validCount: entries.length, totalCount };
    }
    return { value: entries[0].value, winnerIndex: entries[0].index, validCount: entries.length, totalCount };
};

export const computeAggregateValue = (rawValues, aggregateMode = 'single', countTarget = '1', alternateValues = null) => (
    computeAggregateDetail(rawValues, aggregateMode, countTarget, alternateValues).value
);

export const resolveChartPointLabel = (binding, index, defaultLabel, chartAliases) => {
    if (binding && typeof binding.alias === 'string' && binding.alias.trim()) {
        return binding.alias.trim();
    }
    if (Array.isArray(chartAliases) && typeof chartAliases[index] === 'string' && chartAliases[index].trim()) {
        return chartAliases[index].trim();
    }
    if (chartAliases && typeof chartAliases === 'object' && binding && binding.name && typeof chartAliases[binding.name] === 'string' && chartAliases[binding.name].trim()) {
        return chartAliases[binding.name].trim();
    }
    return defaultLabel;
};

export const buildGroupedBarSeriesData = (entries, fallbackSeriesName = '') => {
    const list = Array.isArray(entries) ? entries : [];
    const hasGroups = list.some((e) => e && typeof e.seriesName === 'string' && e.seriesName.trim());
    if (!hasGroups) {
        return {
            isGrouped: false,
            categories: list.map((e) => e.category),
            series: [{
                name: fallbackSeriesName,
                type: 'bar',
                data: list.map((e) => e.value),
            }],
        };
    }
    const categories = [];
    const seriesNames = [];
    const valueMap = new Map();
    list.forEach((entry) => {
        const cat = String(entry.category || '');
        const sName = String(entry.seriesName || fallbackSeriesName || 'Series').trim();
        if (!categories.includes(cat)) categories.push(cat);
        if (!seriesNames.includes(sName)) seriesNames.push(sName);
        valueMap.set(`${sName}::${cat}`, entry.value);
    });
    const series = seriesNames.map((sName) => ({
        name: sName,
        type: 'bar',
        data: categories.map((cat) => {
            const key = `${sName}::${cat}`;
            return valueMap.has(key) ? valueMap.get(key) : 0;
        }),
    }));
    return { isGrouped: true, categories, series };
};

export const applyBarThresholdColors = (seriesData, thresholds, fallbackColor) => {
    if (!Array.isArray(seriesData) || !Array.isArray(thresholds) || thresholds.length === 0) {
        return seriesData;
    }
    return seriesData.map((entry) => {
        if (entry === null) return null;
        const isObj = entry && typeof entry === 'object' && !Array.isArray(entry);
        const val = isObj ? entry.value : entry;
        const hit = evaluateNumericThresholds(val, thresholds);
        if (!hit || !hit.color) {
            return fallbackColor && isObj ? entry : entry;
        }
        if (isObj) {
            return {
                ...entry,
                itemStyle: {
                    ...(entry.itemStyle || {}),
                    color: hit.color,
                },
            };
        }
        return {
            value: val,
            itemStyle: { color: hit.color },
        };
    });
};

const normalizePointKey = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, '');

const buildPointLookup = (devicePoints) => {
    const exact = new Map();
    const norm = new Map();
    (Array.isArray(devicePoints) ? devicePoints : []).forEach((pt) => {
        if (!pt || !pt.name) return;
        const raw = String(pt.name).trim();
        const k = normalizePointKey(raw);
        exact.set(raw, [...(exact.get(raw) || []), pt]);
        norm.set(k, [...(norm.get(k) || []), pt]);
    });
    return { exact, norm };
};

const buildBindingRecord = (device, point, isMultiChart = false, alias = '', seriesName = '') => {
    const devId = String(device.id);
    const devName = device.DeviceName || device.name || devId;
    const type = String(device.LinkMode || device.type || '1');
    const src = device.SlaveID && device.ServerIP
        ? `${device.ServerIP}@${device.SlaveID}`
        : (device.src || '1');
    const cmdtype = point.cmdtype || point.CommandType || '';
    const sourceHost = device.sourceHost || '';
    const base = isMultiChart
        ? {
            devkey: devId,
            dev: devName,
            cmdtype,
            name: point.name,
            type,
            src,
        }
        : {
            key: devId,
            name: point.name,
            type,
            src,
            cmdtype,
        };
    if (sourceHost) base.sourceHost = sourceHost;
    if (alias) base.alias = alias;
    if (seriesName) base.seriesName = seriesName;
    return base;
};

export const collectTemplateBindTargets = (shapes) => {
    const targets = [];
    (Array.isArray(shapes) ? shapes : []).forEach((shape) => {
        if (!shape || !shape.moduleJson) return;
        const mAttrs = shape.moduleJson.attrs || {};
        const firstChild = Array.isArray(shape.moduleJson.children) ? shape.moduleJson.children[0] : null;
        const className = firstChild ? firstChild.className : '';
        const shapeName = shape.moduleJson.moduleName || shape.id;

        const singlePoint = mAttrs.bindTemplatePoint || mAttrs.templatePoint || mAttrs.mr33PointName || shape.bindTemplatePoint || shape.mr33PointName;
        const multiPoints = mAttrs.bindTemplatePoints || mAttrs.mr33MultiBindings || shape.bindTemplatePoints || shape.mr33MultiBindings;

        if (Array.isArray(multiPoints) && multiPoints.length > 0) {
            targets.push({
                shapeId: shape.id,
                shapeName,
                kind: className === 'Echart' ? 'chartMulti' : 'multi',
                points: multiPoints.map((p) => (typeof p === 'string' ? p : (p && p.name) || '')).filter(Boolean),
            });
        } else if (typeof singlePoint === 'string' && singlePoint.trim()) {
            targets.push({
                shapeId: shape.id,
                shapeName,
                kind: className === 'Echart' ? 'chartSingle' : 'single',
                points: [singlePoint.trim()],
            });
        }

        if (className === 'dataMatrix' && mAttrs.dataMatrix && Array.isArray(mAttrs.dataMatrix.rows)) {
            mAttrs.dataMatrix.rows.forEach((row) => {
                (row.cells || []).forEach((cell) => {
                    if (cell && cell.templatePoint) {
                        targets.push({
                            shapeId: shape.id,
                            shapeName: `${shapeName} / ${row.label || row.id}`,
                            kind: 'matrixCell',
                            rowId: row.id,
                            cellId: cell.id,
                            points: [cell.templatePoint],
                        });
                    }
                });
            });
        }

        if (className === 'signalGrid' && mAttrs.signalGrid && Array.isArray(mAttrs.signalGrid.items)) {
            mAttrs.signalGrid.items.forEach((item) => {
                if (item && item.templatePoint) {
                    targets.push({ shapeId: shape.id, shapeName: `${shapeName} / ${item.label || item.id}`, kind: 'signalItem', itemId: item.id, points: [item.templatePoint] });
                }
                if (item && item.subTemplatePoint) {
                    targets.push({ shapeId: shape.id, shapeName: `${shapeName} / ${item.label || item.id} (sub)`, kind: 'signalSub', itemId: item.id, points: [item.subTemplatePoint] });
                }
            });
        }
        if (className === 'cellArray' && mAttrs.cellArray && Array.isArray(mAttrs.cellArray.items)) {
            mAttrs.cellArray.items.forEach((item) => {
                if (!item) return;
                const pts = [item.primaryTemplatePoint, item.secondaryTemplatePoint, item.statusTemplatePoint, ...(item.extraMetrics || []).map((m) => m && m.templatePoint)].filter(Boolean);
                if (pts.length) targets.push({ shapeId: shape.id, shapeName: `${shapeName} / ${item.code || item.id}`, kind: 'cellArrayItem', points: pts });
            });
        }
        if (className === 'deviceCard' && mAttrs.deviceCard) {
            const pts = [mAttrs.deviceCard.statusTemplatePoint, ...(mAttrs.deviceCard.metrics || []).map((m) => m && m.templatePoint)].filter(Boolean);
            if (pts.length) targets.push({ shapeId: shape.id, shapeName, kind: 'deviceCard', points: pts });
        }
        if (className === 'topoNode' && mAttrs.topoNode) {
            const pts = [mAttrs.topoNode.statusTemplatePoint, ...(mAttrs.topoNode.metrics || []).map((m) => m && m.templatePoint)].filter(Boolean);
            if (pts.length) targets.push({ shapeId: shape.id, shapeName, kind: 'topoNode', points: pts });
        }
        if (className === 'tabPanel' && mAttrs.tabPanel && Array.isArray(mAttrs.tabPanel.tabs)) {
            mAttrs.tabPanel.tabs.forEach((tab) => {
                if (tab && tab.matrixConfig && Array.isArray(tab.matrixConfig.rows)) {
                    tab.matrixConfig.rows.forEach((r) => (r.cells || []).forEach((c) => {
                        if (c && c.templatePoint) targets.push({ shapeId: shape.id, shapeName: `${shapeName} / ${tab.label}`, kind: 'tabMatrixCell', points: [c.templatePoint] });
                    }));
                }
                if (tab && tab.signalConfig && Array.isArray(tab.signalConfig.items)) {
                    tab.signalConfig.items.forEach((it) => {
                        if (it && it.templatePoint) targets.push({ shapeId: shape.id, shapeName: `${shapeName} / ${tab.label}`, kind: 'tabSignal', points: [it.templatePoint] });
                    });
                }
            });
        }

        if (className === 'kpiCard' && mAttrs.kpiCard && mAttrs.kpiCard.secondaryTemplatePoint) {
            targets.push({
                shapeId: shape.id,
                shapeName: `${shapeName} (secondary)`,
                kind: 'kpiSecondary',
                points: [mAttrs.kpiCard.secondaryTemplatePoint],
            });
        }
        if (className === 'Echart' && firstChild && firstChild.attrs && firstChild.attrs.secondaryTemplatePoint) {
            targets.push({
                shapeId: shape.id,
                shapeName: `${shapeName} (subtitle)`,
                kind: 'chartSecondary',
                points: [firstChild.attrs.secondaryTemplatePoint],
            });
        }

        if (className === 'panelCard' && mAttrs.panelCard && mAttrs.panelCard.badgeTemplatePoint) {
            targets.push({
                shapeId: shape.id,
                shapeName: `${shapeName} (badge)`,
                kind: 'panelBadge',
                points: [mAttrs.panelCard.badgeTemplatePoint],
            });
        }

        if (className === 'flowLine' && mAttrs.flowLine && Array.isArray(mAttrs.flowLine.templatePoints) && mAttrs.flowLine.templatePoints.length > 0) {
            targets.push({
                shapeId: shape.id,
                shapeName,
                kind: 'flowPoints',
                points: mAttrs.flowLine.templatePoints.filter(Boolean),
            });
        }

        if (className === 'navBar' && mAttrs.navBar && Array.isArray(mAttrs.navBar.items)) {
            const pts = mAttrs.navBar.items.map((it) => it && it.badgeTemplatePoint).filter(Boolean);
            if (pts.length) targets.push({ shapeId: shape.id, shapeName, kind: 'navBar', points: pts });
        }

        if (className === 'pueGaugeCard' && mAttrs.pueGaugeCard) {
            const c = mAttrs.pueGaugeCard;
            const pts = [
                c.pueTemplatePoint,
                c.itPowerTemplatePoint,
                c.coolingPowerTemplatePoint,
                c.powerLossTemplatePoint,
                c.yesterdayPueTemplatePoint,
            ].filter(Boolean);
            if (pts.length) targets.push({ shapeId: shape.id, shapeName, kind: 'pueGaugeCard', points: pts });
        }

        if (className === 'envSensorStrip' && mAttrs.envSensorStrip && Array.isArray(mAttrs.envSensorStrip.zones)) {
            mAttrs.envSensorStrip.zones.forEach((zone) => {
                if (!zone) return;
                const pts = [zone.tempTemplatePoint, zone.humTemplatePoint].filter(Boolean);
                if (pts.length) targets.push({ shapeId: shape.id, shapeName: `${shapeName} / ${zone.name || zone.id}`, kind: 'envSensorZone', points: pts });
            });
        }

        if (className === 'leakDetectorBar' && mAttrs.leakDetectorBar) {
            const c = mAttrs.leakDetectorBar;
            const pts = [
                c.statusTemplatePoint,
                c.distanceTemplatePoint,
                ...(Array.isArray(c.auxItems) ? c.auxItems.map((it) => it && it.templatePoint) : []),
            ].filter(Boolean);
            if (pts.length) targets.push({ shapeId: shape.id, shapeName, kind: 'leakDetectorBar', points: pts });
        }

        if (className === 'trendKpiCard' && mAttrs.trendKpiCard) {
            const pts = [
                mAttrs.trendKpiCard.secondaryTemplatePoint,
                ...(Array.isArray(mAttrs.trendKpiCard.secondaryTemplatePoints) ? mAttrs.trendKpiCard.secondaryTemplatePoints : []),
            ].filter(Boolean);
            if (pts.length) {
                targets.push({
                    shapeId: shape.id,
                    shapeName: `${shapeName} (secondary)`,
                    kind: 'trendKpiSecondary',
                    points: pts,
                });
            }
        }

        if (className === 'dualArcGauge' && mAttrs.dualArcGauge) {
            const c = mAttrs.dualArcGauge;
            const pts = [
                c.left && c.left.templatePoint,
                ...(Array.isArray(c.left && c.left.templatePoints) ? c.left.templatePoints : []),
                c.right && c.right.templatePoint,
                ...(Array.isArray(c.right && c.right.templatePoints) ? c.right.templatePoints : []),
                c.footerTemplatePoint,
            ].filter(Boolean);
            if (pts.length) targets.push({ shapeId: shape.id, shapeName, kind: 'dualArcGauge', points: pts });
        }

        if (className === 'comboBarLine' && mAttrs.comboBarLine && Array.isArray(mAttrs.comboBarLine.items)) {
            mAttrs.comboBarLine.items.forEach((it) => {
                if (!it) return;
                const pts = [it.barTemplatePoint, it.lineTemplatePoint].filter(Boolean);
                if (pts.length) targets.push({ shapeId: shape.id, shapeName: `${shapeName} / ${it.label || it.id}`, kind: 'comboBarLine', points: pts });
            });
        }

        if (className === 'envRadarCard' && mAttrs.envRadarCard && Array.isArray(mAttrs.envRadarCard.axes)) {
            const pts = mAttrs.envRadarCard.axes.map((ax) => ax && ax.templatePoint).filter(Boolean);
            if (pts.length) targets.push({ shapeId: shape.id, shapeName, kind: 'envRadarCard', points: pts });
        }

        if (className === 'spatialZoneMap' && mAttrs.spatialZoneMap && Array.isArray(mAttrs.spatialZoneMap.pins)) {
            mAttrs.spatialZoneMap.pins.forEach((pin) => {
                if (!pin || !Array.isArray(pin.metrics)) return;
                const pts = [];
                pin.metrics.forEach((m) => {
                    if (!m) return;
                    if (Array.isArray(m.templatePoints) && m.templatePoints.length > 0) {
                        m.templatePoints.forEach((tp) => { if (tp) pts.push(tp); });
                    } else if (m.templatePoint) {
                        pts.push(m.templatePoint);
                    }
                });
                if (pts.length) targets.push({ shapeId: shape.id, shapeName: `${shapeName} / ${pin.title || pin.id}`, kind: 'spatialZoneMap', points: pts });
            });
        }
    });
    return targets;
};

export const applyBatchDeviceBinding = (shapes, targetDevice, devicePoints, options = {}) => {
    const scopeIds = Array.isArray(options.scopeIds) && options.scopeIds.length > 0 ? new Set(options.scopeIds) : null;
    const lookup = buildPointLookup(devicePoints);
    const details = [];
    let matchedCount = 0;
    let unmatchedCount = 0;
    const unmatchedNames = [];

    const nextShapes = (Array.isArray(shapes) ? shapes : []).map((rawShape) => {
        if (!rawShape || !rawShape.moduleJson) return rawShape;
        if (scopeIds && !scopeIds.has(rawShape.id)) return rawShape;

        const shape = JSON.parse(JSON.stringify(rawShape));
        const mAttrs = shape.moduleJson.attrs || {};
        shape.moduleJson.attrs = mAttrs;
        const firstChild = Array.isArray(shape.moduleJson.children) ? shape.moduleJson.children[0] : null;
        const className = firstChild ? firstChild.className : '';
        const isMultiChart = className === 'Echart' && firstChild && firstChild.attrs && ['bar', 'line', 'pie', 'huan', 'waterBall'].includes(firstChild.attrs.cat);

        let pointIndex = 0;
        const findDevicePoint = (index, name) => {
            const raw = String(name || '').trim();
            const exact = index.exact.get(raw);
            const rawCandidates = exact || index.norm.get(normalizePointKey(raw)) || [];
            const typedCandidates = rawCandidates.filter((pt) => pt && String(pt.cmdtype || pt.CommandType || '').trim());
            const hasUntypedDuplicate = rawCandidates.some((pt) => !String((pt && (pt.cmdtype || pt.CommandType)) || '').trim());
            const candidates = typedCandidates.length === 1 && hasUntypedDuplicate ? typedCandidates : rawCandidates;
            const token = JSON.stringify([shape.id, raw, pointIndex++]);
            const manual = options.overrides && options.overrides[token];
            const hit = manual !== undefined ? devicePoints[manual] : candidates.length === 1 ? candidates[0] : null;
            details.push({ id: shape.id, token, name: raw, hit,
                status: manual !== undefined ? 'manual' : hit ? (exact ? 'exact' : 'similar') : candidates.length ? 'ambiguous' : 'missing' });
            return hit;
        };
        const singlePoint = mAttrs.bindTemplatePoint || mAttrs.templatePoint || mAttrs.mr33PointName || shape.bindTemplatePoint || shape.mr33PointName;
        const multiPoints = mAttrs.bindTemplatePoints || mAttrs.mr33MultiBindings || shape.bindTemplatePoints || shape.mr33MultiBindings;

        if (Array.isArray(multiPoints) && multiPoints.length > 0) {
            const before = details.length;
            const bound = [];
            multiPoints.forEach((entry) => {
                const name = typeof entry === 'string' ? entry : (entry && entry.name) || '';
                const alias = typeof entry === 'object' && entry && entry.alias ? entry.alias : '';
                const seriesName = typeof entry === 'object' && entry && entry.seriesName ? entry.seriesName : '';
                const hit = findDevicePoint(lookup, name);
                if (hit) {
                    bound.push(buildBindingRecord(targetDevice, hit, isMultiChart, alias, seriesName));
                    matchedCount += 1;
                } else if (name) {
                    unmatchedCount += 1;
                    unmatchedNames.push(name);
                }
            });
            if (bound.length && bound.length !== multiPoints.length && Array.isArray(mAttrs.dataKey) && mAttrs.dataKey.length) {
                matchedCount -= bound.length;
                details.slice(before).forEach(row => { row.retained = true; });
            } else if (bound.length > 0) {
                mAttrs.dataKey = bound;
            }
        } else if (typeof singlePoint === 'string' && singlePoint.trim()) {
            const hit = findDevicePoint(lookup, singlePoint);
            if (hit) {
                mAttrs.dataKey = [buildBindingRecord(targetDevice, hit, isMultiChart)];
                matchedCount += 1;
            } else {
                unmatchedCount += 1;
                unmatchedNames.push(singlePoint.trim());
            }
        }

        if (className === 'dataMatrix' && mAttrs.dataMatrix && Array.isArray(mAttrs.dataMatrix.rows)) {
            mAttrs.dataMatrix.rows.forEach((row) => {
                (row.cells || []).forEach((cell) => {
                    if (!cell || !cell.templatePoint) return;
                    const hit = findDevicePoint(lookup, cell.templatePoint);
                    if (hit) {
                        cell.dataKey = buildBindingRecord(targetDevice, hit, false);
                        matchedCount += 1;
                    } else {
                        unmatchedCount += 1;
                        unmatchedNames.push(cell.templatePoint);
                    }
                });
            });
        }

        const bindOnePoint = (pointName, assign) => {
            if (!pointName) return;
            const hit = findDevicePoint(lookup, pointName);
            if (hit) {
                assign(buildBindingRecord(targetDevice, hit, false));
                matchedCount += 1;
            } else {
                unmatchedCount += 1;
                unmatchedNames.push(pointName);
            }
        };

        if (className === 'signalGrid' && mAttrs.signalGrid && Array.isArray(mAttrs.signalGrid.items)) {
            mAttrs.signalGrid.items.forEach((item) => {
                if (!item) return;
                bindOnePoint(item.templatePoint, (rec) => { item.dataKey = rec; });
                bindOnePoint(item.subTemplatePoint, (rec) => { item.subDataKey = rec; });
            });
        }
        if (className === 'cellArray' && mAttrs.cellArray && Array.isArray(mAttrs.cellArray.items)) {
            mAttrs.cellArray.items.forEach((item) => {
                if (!item) return;
                bindOnePoint(item.primaryTemplatePoint, (rec) => { item.primaryDataKey = rec; });
                bindOnePoint(item.secondaryTemplatePoint, (rec) => { item.secondaryDataKey = rec; });
                bindOnePoint(item.statusTemplatePoint, (rec) => { item.statusDataKey = rec; });
                (item.extraMetrics || []).forEach((m) => { if (m) bindOnePoint(m.templatePoint, (rec) => { m.dataKey = rec; }); });
            });
        }
        if (className === 'deviceCard' && mAttrs.deviceCard) {
            bindOnePoint(mAttrs.deviceCard.statusTemplatePoint, (rec) => { mAttrs.deviceCard.statusDataKey = rec; });
            (mAttrs.deviceCard.metrics || []).forEach((m) => { if (m) bindOnePoint(m.templatePoint, (rec) => { m.dataKey = rec; }); });
        }
        if (className === 'topoNode' && mAttrs.topoNode) {
            bindOnePoint(mAttrs.topoNode.statusTemplatePoint, (rec) => { mAttrs.topoNode.statusDataKey = rec; });
            (mAttrs.topoNode.metrics || []).forEach((m) => { if (m) bindOnePoint(m.templatePoint, (rec) => { m.dataKey = rec; }); });
        }
        if (className === 'tabPanel' && mAttrs.tabPanel && Array.isArray(mAttrs.tabPanel.tabs)) {
            mAttrs.tabPanel.tabs.forEach((tab) => {
                if (tab && tab.matrixConfig && Array.isArray(tab.matrixConfig.rows)) {
                    tab.matrixConfig.rows.forEach((r) => (r.cells || []).forEach((c) => {
                        if (c) bindOnePoint(c.templatePoint, (rec) => { c.dataKey = rec; });
                    }));
                }
                if (tab && tab.signalConfig && Array.isArray(tab.signalConfig.items)) {
                    tab.signalConfig.items.forEach((it) => {
                        if (!it) return;
                        bindOnePoint(it.templatePoint, (rec) => { it.dataKey = rec; });
                        bindOnePoint(it.subTemplatePoint, (rec) => { it.subDataKey = rec; });
                    });
                }
            });
        }

        if (className === 'kpiCard' && mAttrs.kpiCard && mAttrs.kpiCard.secondaryTemplatePoint) {
            const hit = findDevicePoint(lookup, mAttrs.kpiCard.secondaryTemplatePoint);
            if (hit) {
                mAttrs.kpiCard.secondaryDataKey = buildBindingRecord(targetDevice, hit, false);
                matchedCount += 1;
            } else {
                unmatchedCount += 1;
                unmatchedNames.push(mAttrs.kpiCard.secondaryTemplatePoint);
            }
        }
        if (className === 'Echart' && firstChild && firstChild.attrs && firstChild.attrs.secondaryTemplatePoint) {
            const hit = findDevicePoint(lookup, firstChild.attrs.secondaryTemplatePoint);
            if (hit) {
                firstChild.attrs.secondaryDataKey = buildBindingRecord(targetDevice, hit, false);
                matchedCount += 1;
            } else {
                unmatchedCount += 1;
                unmatchedNames.push(firstChild.attrs.secondaryTemplatePoint);
            }
        }

        if (className === 'panelCard' && mAttrs.panelCard && mAttrs.panelCard.badgeTemplatePoint) {
            const hit = findDevicePoint(lookup, mAttrs.panelCard.badgeTemplatePoint);
            if (hit) {
                mAttrs.panelCard.badgeDataKey = buildBindingRecord(targetDevice, hit, false);
                matchedCount += 1;
            } else {
                unmatchedCount += 1;
                unmatchedNames.push(mAttrs.panelCard.badgeTemplatePoint);
            }
        }

        if (className === 'navBar' && mAttrs.navBar && Array.isArray(mAttrs.navBar.items)) {
            mAttrs.navBar.items.forEach((item) => {
                if (item) bindOnePoint(item.badgeTemplatePoint, (rec) => { item.badgeDataKey = rec; });
            });
        }

        if (className === 'pueGaugeCard' && mAttrs.pueGaugeCard) {
            const c = mAttrs.pueGaugeCard;
            bindOnePoint(c.pueTemplatePoint, (rec) => { c.pueDataKey = rec; });
            bindOnePoint(c.itPowerTemplatePoint, (rec) => { c.itPowerDataKey = rec; });
            bindOnePoint(c.coolingPowerTemplatePoint, (rec) => { c.coolingPowerDataKey = rec; });
            bindOnePoint(c.powerLossTemplatePoint, (rec) => { c.powerLossDataKey = rec; });
            bindOnePoint(c.yesterdayPueTemplatePoint, (rec) => { c.yesterdayPueDataKey = rec; });
        }

        if (className === 'envSensorStrip' && mAttrs.envSensorStrip && Array.isArray(mAttrs.envSensorStrip.zones)) {
            mAttrs.envSensorStrip.zones.forEach((zone) => {
                if (!zone) return;
                bindOnePoint(zone.tempTemplatePoint, (rec) => { zone.tempDataKey = rec; });
                bindOnePoint(zone.humTemplatePoint, (rec) => { zone.humDataKey = rec; });
            });
        }

        if (className === 'leakDetectorBar' && mAttrs.leakDetectorBar) {
            const c = mAttrs.leakDetectorBar;
            bindOnePoint(c.statusTemplatePoint, (rec) => { c.statusDataKey = rec; });
            bindOnePoint(c.distanceTemplatePoint, (rec) => { c.distanceDataKey = rec; });
            (c.auxItems || []).forEach((it) => {
                if (it) bindOnePoint(it.templatePoint, (rec) => { it.dataKey = rec; });
            });
        }

        if (className === 'trendKpiCard' && mAttrs.trendKpiCard) {
            const tc = mAttrs.trendKpiCard;
            if (Array.isArray(tc.secondaryTemplatePoints) && tc.secondaryTemplatePoints.length > 0) {
                const bound = [];
                tc.secondaryTemplatePoints.forEach((ptName) => {
                    const hit = findDevicePoint(lookup, ptName);
                    if (hit) {
                        bound.push(buildBindingRecord(targetDevice, hit, false));
                        matchedCount += 1;
                    } else if (ptName) {
                        unmatchedCount += 1;
                        unmatchedNames.push(ptName);
                    }
                });
                if (bound.length > 0) {
                    tc.secondaryDataKeys = bound;
                    tc.secondaryDataKey = bound[0];
                }
            } else if (tc.secondaryTemplatePoint) {
                bindOnePoint(tc.secondaryTemplatePoint, (rec) => {
                    tc.secondaryDataKey = rec;
                    tc.secondaryDataKeys = [];
                });
            }
        }

        if (className === 'dualArcGauge' && mAttrs.dualArcGauge) {
            const c = mAttrs.dualArcGauge;
            ['left', 'right'].forEach((side) => {
                const dial = c[side];
                if (!dial) return;
                if (Array.isArray(dial.templatePoints) && dial.templatePoints.length > 0) {
                    const bound = [];
                    dial.templatePoints.forEach((ptName) => {
                        const hit = findDevicePoint(lookup, ptName);
                        if (hit) {
                            bound.push(buildBindingRecord(targetDevice, hit, false));
                            matchedCount += 1;
                        } else if (ptName) {
                            unmatchedCount += 1;
                            unmatchedNames.push(ptName);
                        }
                    });
                    if (bound.length > 0) {
                        dial.dataKeys = bound;
                        dial.dataKey = bound[0];
                    }
                } else if (dial.templatePoint) {
                    bindOnePoint(dial.templatePoint, (rec) => {
                        dial.dataKey = rec;
                        dial.dataKeys = [];
                    });
                }
            });
            if (c.footerTemplatePoint) {
                bindOnePoint(c.footerTemplatePoint, (rec) => { c.footerDataKey = rec; });
            }
        }

        if (className === 'comboBarLine' && mAttrs.comboBarLine && Array.isArray(mAttrs.comboBarLine.items)) {
            mAttrs.comboBarLine.items.forEach((it) => {
                if (!it) return;
                bindOnePoint(it.barTemplatePoint, (rec) => { it.barDataKey = rec; });
                bindOnePoint(it.lineTemplatePoint, (rec) => { it.lineDataKey = rec; });
            });
        }

        if (className === 'envRadarCard' && mAttrs.envRadarCard && Array.isArray(mAttrs.envRadarCard.axes)) {
            mAttrs.envRadarCard.axes.forEach((ax) => {
                if (ax) bindOnePoint(ax.templatePoint, (rec) => { ax.dataKey = rec; });
            });
        }

        if (className === 'spatialZoneMap' && mAttrs.spatialZoneMap && Array.isArray(mAttrs.spatialZoneMap.pins)) {
            mAttrs.spatialZoneMap.pins.forEach((pin) => {
                if (!pin || !Array.isArray(pin.metrics)) return;
                pin.metrics.forEach((m) => {
                    if (!m) return;
                    if (Array.isArray(m.templatePoints) && m.templatePoints.length > 0) {
                        const bound = [];
                        m.templatePoints.forEach((ptName) => {
                            const hit = findDevicePoint(lookup, ptName);
                            if (hit) {
                                bound.push(buildBindingRecord(targetDevice, hit, false));
                                matchedCount += 1;
                            } else if (ptName) {
                                unmatchedCount += 1;
                                unmatchedNames.push(ptName);
                            }
                        });
                        if (bound.length > 0) {
                            m.dataKeys = bound;
                            m.dataKey = bound[0];
                        }
                    } else if (m.templatePoint) {
                        bindOnePoint(m.templatePoint, (rec) => {
                            m.dataKey = rec;
                            m.dataKeys = [];
                        });
                    }
                });
            });
        }

        if (className === 'flowLine' && mAttrs.flowLine && Array.isArray(mAttrs.flowLine.templatePoints) && mAttrs.flowLine.templatePoints.length > 0) {
            const before = details.length;
            const bound = [];
            mAttrs.flowLine.templatePoints.forEach((ptName) => {
                const hit = findDevicePoint(lookup, ptName);
                if (hit) {
                    bound.push(buildBindingRecord(targetDevice, hit, false));
                    matchedCount += 1;
                } else if (ptName) {
                    unmatchedCount += 1;
                    unmatchedNames.push(ptName);
                }
            });
            if (bound.length && bound.length !== mAttrs.flowLine.templatePoints.length && Array.isArray(mAttrs.dataKey) && mAttrs.dataKey.length) {
                matchedCount -= bound.length;
                details.slice(before).forEach(row => { row.retained = true; });
            } else if (bound.length > 0) {
                mAttrs.dataKey = bound;
            }
        }

        if ((className === 'alarmList' || className === 'alarmSummaryBar') && options.bindAlarmScope && targetDevice && targetDevice.id) {
            const prevScope = mAttrs.alarmListFilter || {};
            mAttrs.alarmListFilter = {
                ...prevScope,
                enabled: true,
                deviceIds: [String(targetDevice.id)],
            };
        }

        return shape;
    });

    return {
        details,
        shapes: nextShapes,
        matchedCount,
        unmatchedCount,
        unmatchedNames: [...new Set(unmatchedNames)],
    };
};

const replaceBindingDeviceId = (binding, replaceMap) => {
    if (!binding || typeof binding !== 'object') return false;
    const oldId = String(binding.key || binding.devkey || binding.deveventskey || '');
    if (!oldId || !replaceMap.has(oldId)) return false;
    const target = replaceMap.get(oldId);
    if (binding.key !== undefined) binding.key = target.id;
    if (binding.devkey !== undefined) binding.devkey = target.id;
    if (binding.deveventskey !== undefined) binding.deveventskey = target.id;
    if (target.name && binding.dev !== undefined) binding.dev = target.name;
    return true;
};

export const replaceDeviceAcrossShapes = (shapes, replacements, scopeIds = null) => {
    const replaceMap = new Map();
    (Array.isArray(replacements) ? replacements : []).forEach((item) => {
        if (!item || !item.oldId || !item.newId) return;
        replaceMap.set(String(item.oldId), {
            id: String(item.newId),
            name: item.newName || '',
        });
    });
    if (replaceMap.size === 0) return { shapes, updatedCount: 0 };

    const scopeSet = Array.isArray(scopeIds) && scopeIds.length > 0 ? new Set(scopeIds) : null;
    let updatedCount = 0;

    const nextShapes = (Array.isArray(shapes) ? shapes : []).map((rawShape) => {
        if (!rawShape || !rawShape.moduleJson) return rawShape;
        if (scopeSet && !scopeSet.has(rawShape.id)) return rawShape;
        const shape = JSON.parse(JSON.stringify(rawShape));
        const mAttrs = shape.moduleJson.attrs || {};

        if (Array.isArray(mAttrs.dataKey)) {
            mAttrs.dataKey.forEach((b) => {
                if (replaceBindingDeviceId(b, replaceMap)) updatedCount += 1;
            });
        }
        if (mAttrs.dataMatrix && Array.isArray(mAttrs.dataMatrix.rows)) {
            mAttrs.dataMatrix.rows.forEach((row) => {
                (row.cells || []).forEach((cell) => {
                    if (cell && replaceBindingDeviceId(cell.dataKey, replaceMap)) updatedCount += 1;
                });
            });
        }
        if (mAttrs.signalGrid && Array.isArray(mAttrs.signalGrid.items)) {
            mAttrs.signalGrid.items.forEach((item) => {
                if (item && replaceBindingDeviceId(item.dataKey, replaceMap)) updatedCount += 1;
                if (item && replaceBindingDeviceId(item.subDataKey, replaceMap)) updatedCount += 1;
            });
        }
        if (mAttrs.cellArray && Array.isArray(mAttrs.cellArray.items)) {
            mAttrs.cellArray.items.forEach((item) => {
                if (!item) return;
                if (replaceBindingDeviceId(item.primaryDataKey, replaceMap)) updatedCount += 1;
                if (replaceBindingDeviceId(item.secondaryDataKey, replaceMap)) updatedCount += 1;
                if (replaceBindingDeviceId(item.statusDataKey, replaceMap)) updatedCount += 1;
                (item.extraMetrics || []).forEach((m) => { if (m && replaceBindingDeviceId(m.dataKey, replaceMap)) updatedCount += 1; });
            });
        }
        if (mAttrs.deviceCard) {
            if (replaceBindingDeviceId(mAttrs.deviceCard.statusDataKey, replaceMap)) updatedCount += 1;
            (mAttrs.deviceCard.metrics || []).forEach((m) => { if (m && replaceBindingDeviceId(m.dataKey, replaceMap)) updatedCount += 1; });
        }
        if (mAttrs.topoNode) {
            if (replaceBindingDeviceId(mAttrs.topoNode.statusDataKey, replaceMap)) updatedCount += 1;
            (mAttrs.topoNode.metrics || []).forEach((m) => { if (m && replaceBindingDeviceId(m.dataKey, replaceMap)) updatedCount += 1; });
        }
        if (mAttrs.tabPanel && Array.isArray(mAttrs.tabPanel.tabs)) {
            mAttrs.tabPanel.tabs.forEach((tab) => {
                if (tab && tab.matrixConfig && Array.isArray(tab.matrixConfig.rows)) {
                    tab.matrixConfig.rows.forEach((r) => (r.cells || []).forEach((c) => {
                        if (c && replaceBindingDeviceId(c.dataKey, replaceMap)) updatedCount += 1;
                    }));
                }
                if (tab && tab.signalConfig && Array.isArray(tab.signalConfig.items)) {
                    tab.signalConfig.items.forEach((it) => {
                        if (it && replaceBindingDeviceId(it.dataKey, replaceMap)) updatedCount += 1;
                        if (it && replaceBindingDeviceId(it.subDataKey, replaceMap)) updatedCount += 1;
                    });
                }
            });
        }
        if (mAttrs.kpiCard && replaceBindingDeviceId(mAttrs.kpiCard.secondaryDataKey, replaceMap)) {
            updatedCount += 1;
        }
        if (mAttrs.panelCard && replaceBindingDeviceId(mAttrs.panelCard.badgeDataKey, replaceMap)) {
            updatedCount += 1;
        }
        if (mAttrs.navBar && Array.isArray(mAttrs.navBar.items)) {
            mAttrs.navBar.items.forEach((item) => {
                if (item && replaceBindingDeviceId(item.badgeDataKey, replaceMap)) updatedCount += 1;
            });
        }
        if (mAttrs.pueGaugeCard) {
            const c = mAttrs.pueGaugeCard;
            ['pueDataKey', 'itPowerDataKey', 'coolingPowerDataKey', 'powerLossDataKey', 'yesterdayPueDataKey'].forEach((k) => {
                if (replaceBindingDeviceId(c[k], replaceMap)) updatedCount += 1;
            });
        }
        if (mAttrs.envSensorStrip && Array.isArray(mAttrs.envSensorStrip.zones)) {
            mAttrs.envSensorStrip.zones.forEach((z) => {
                if (!z) return;
                if (replaceBindingDeviceId(z.tempDataKey, replaceMap)) updatedCount += 1;
                if (replaceBindingDeviceId(z.humDataKey, replaceMap)) updatedCount += 1;
            });
        }
        if (mAttrs.leakDetectorBar) {
            const c = mAttrs.leakDetectorBar;
            if (replaceBindingDeviceId(c.statusDataKey, replaceMap)) updatedCount += 1;
            if (replaceBindingDeviceId(c.distanceDataKey, replaceMap)) updatedCount += 1;
            (c.auxItems || []).forEach((it) => {
                if (it && replaceBindingDeviceId(it.dataKey, replaceMap)) updatedCount += 1;
            });
        }
        if (mAttrs.trendKpiCard) {
            if (replaceBindingDeviceId(mAttrs.trendKpiCard.secondaryDataKey, replaceMap)) {
                updatedCount += 1;
            }
            if (Array.isArray(mAttrs.trendKpiCard.secondaryDataKeys)) {
                mAttrs.trendKpiCard.secondaryDataKeys.forEach((dk) => {
                    if (replaceBindingDeviceId(dk, replaceMap)) updatedCount += 1;
                });
            }
        }
        if (mAttrs.dualArcGauge) {
            const c = mAttrs.dualArcGauge;
            ['left', 'right'].forEach((side) => {
                const dial = c[side];
                if (!dial) return;
                if (replaceBindingDeviceId(dial.dataKey, replaceMap)) updatedCount += 1;
                if (Array.isArray(dial.dataKeys)) {
                    dial.dataKeys.forEach((dk) => {
                        if (replaceBindingDeviceId(dk, replaceMap)) updatedCount += 1;
                    });
                }
            });
            if (replaceBindingDeviceId(c.footerDataKey, replaceMap)) updatedCount += 1;
        }
        if (mAttrs.comboBarLine && Array.isArray(mAttrs.comboBarLine.items)) {
            mAttrs.comboBarLine.items.forEach((it) => {
                if (!it) return;
                if (replaceBindingDeviceId(it.barDataKey, replaceMap)) updatedCount += 1;
                if (replaceBindingDeviceId(it.lineDataKey, replaceMap)) updatedCount += 1;
            });
        }
        if (mAttrs.envRadarCard && Array.isArray(mAttrs.envRadarCard.axes)) {
            mAttrs.envRadarCard.axes.forEach((ax) => {
                if (ax && replaceBindingDeviceId(ax.dataKey, replaceMap)) updatedCount += 1;
            });
        }
        if (mAttrs.spatialZoneMap && Array.isArray(mAttrs.spatialZoneMap.pins)) {
            mAttrs.spatialZoneMap.pins.forEach((pin) => {
                if (!pin || !Array.isArray(pin.metrics)) return;
                pin.metrics.forEach((m) => {
                    if (!m) return;
                    if (replaceBindingDeviceId(m.dataKey, replaceMap)) updatedCount += 1;
                    if (Array.isArray(m.dataKeys)) {
                        m.dataKeys.forEach((dk) => {
                            if (replaceBindingDeviceId(dk, replaceMap)) updatedCount += 1;
                        });
                    }
                });
            });
        }
        const firstChild = Array.isArray(shape.moduleJson.children) ? shape.moduleJson.children[0] : null;
        if (firstChild && firstChild.className === 'Echart' && firstChild.attrs && replaceBindingDeviceId(firstChild.attrs.secondaryDataKey, replaceMap)) {
            updatedCount += 1;
        }
        if (mAttrs.alarmListFilter && Array.isArray(mAttrs.alarmListFilter.deviceIds)) {
            mAttrs.alarmListFilter.deviceIds = mAttrs.alarmListFilter.deviceIds.map((id) => {
                const key = String(id);
                if (replaceMap.has(key)) {
                    updatedCount += 1;
                    return replaceMap.get(key).id;
                }
                return id;
            });
        }
        return shape;
    });

    return { shapes: nextShapes, updatedCount };
};
