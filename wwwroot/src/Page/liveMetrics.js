import { normalizeDataSourceHost, safeNormalizeDataSourceHost } from '../Assets/dataSource';
import { measuredSample } from './operations/values';
import { collectIndustrialWidgetBindings } from './industrialWidgets';
import { connectionIssue, notice } from './deviceConnection';
import { computeAggregateValue, parseNumericCandidate, resolveChartPointLabel } from './dataEnhancements';
import { t } from '../i18n';

const proportions = new Set(['pie', 'huan']);
export function isLiveMetric(child) {
    return !!child && (child.className === 'kpiCard' || child.className === 'pueHtml'
        || (child.className === 'Echart' && child.attrs &&
            (['gauge', 'pue', 'waterBall'].includes(child.attrs.cat) || proportions.has(child.attrs.cat))));
}

export function metricBindings(module) {
    const child = module && module.children && module.children[0];
    const cell = module && module.attrs && module.attrs.cellArray;
    if (child && child.className === 'topoNode' && module.attrs && module.attrs.powerNode && module.attrs.powerNode.enabled) {
        return collectIndustrialWidgetBindings({ moduleJson:module }).concat(module.attrs.dataKey || []).filter(Boolean);
    }
    if (child && child.className === 'cellArray' && cell && cell.comparison && cell.comparison.enabled) {
        return collectIndustrialWidgetBindings({ moduleJson: module });
    }
    if (!isLiveMetric(child)) return [];
    const attrs = module.attrs || {};
    const extra = child.className === 'kpiCard' ? attrs.kpiCard : child.attrs;
    return (Array.isArray(attrs.dataKey) ? attrs.dataKey : []).concat((extra && extra.secondaryDataKey) || []).filter(Boolean);
}

const clean = value => value == null ? '' : String(value).trim();
const strip = value => clean(value).split('(')[0].trim();
const missing = { reason:'missing', value:null, raw:null };

export function createMetricReader(commands, parameters, context) {
    const byDevice = new Map();
    commands.forEach(row => {
        if (!row) return;
        const id = clean(row.DevID);
        if (!byDevice.has(id)) byDevice.set(id, []);
        byDevice.get(id).push(row);
    });
    const params = new Map((Array.isArray(parameters) ? parameters : []).filter(Boolean).map(row => [clean(row.id), row]));
    return (binding, ttl, measured = false) => {
        if (!binding) return missing;
        const param = clean(binding.parkey || binding.paramskey);
        if (param) {
            if (context.paramFailed) return { ...missing, reason:'error' };
            const row = params.get(param);
            const value = row && strip(row.Result);
            return value ? { value, raw:value } : missing;
        }
        const reason = connectionIssue(context.connection, binding, 'metric', ttl);
        if (reason) return { ...missing, reason };
        const rows = byDevice.get(clean(binding.key || binding.devkey)) || [];
        if (measured) {
            const candidates = rows.filter(item => (!binding.cmdtype || clean(item.CommandType) === clean(binding.cmdtype))
                && (!binding.commandId || clean(item.id) === clean(binding.commandId))
                && item.collectData && Object.prototype.hasOwnProperty.call(item.collectData, binding.name));
            if (candidates.length !== 1) return { reason: candidates.length > 1 ? 'ambiguous' : 'missing' };
            return measuredSample(candidates[0], binding, ttl, (context.connection || {}).now || Date.now());
        }
        const row = rows.find(item => (!binding.cmdtype || clean(item.CommandType) === clean(binding.cmdtype))
            && (!binding.commandId || clean(item.id) === clean(binding.commandId))
            && item.collectData && Object.prototype.hasOwnProperty.call(item.collectData, binding.name));
        if (!row) return missing;
        const value = strip(row.collectData[binding.name]);
        const raw = row.rawCollectData && Object.prototype.hasOwnProperty.call(row.rawCollectData, binding.name)
            ? strip(row.rawCollectData[binding.name]) : value;
        return value && raw ? { value, raw } : missing;
    };
}

// A display timeout is separate from battery comparison and power proof TTLs.
// Report a partial outage without replacing the other readings or the scene.
export function analysisNotice(module, localReader, context) {
    const style = module.attrs.connectionStyle;
    if (!style || !context.connection) return null;
    const points = metricBindings(module);
    const read = analysisReader(localReader, context);
    let stale = false;
    for (const point of points.length ? points : (module.attrs.dataKey || [])) {
        const sample = read(point, Number(style.timeout) || 120);
        if (sample.reason === 'offline') return notice('offline', style);
        if (sample.reason === 'stale') stale = true;
    }
    return stale ? notice('stale', style) : null;
}

export function analysisReader(localReader, context) {
    const cache = new Map();
    return (binding, ttl = 120) => {
        if (!binding || !binding.name || binding.parkey || binding.paramskey) return { reason: 'noBinding' };
        if (!cache.has(binding)) {
            let host;
            try { host = normalizeDataSourceHost(binding.sourceHost); }
            catch (e) { return { reason: 'unknown' }; }
            const reader = host === (context.sourceHost || '') ? localReader : context.readerFor && context.readerFor(host);
            cache.set(binding, reader ? reader(binding, ttl, true) : missing);
        }
        return cache.get(binding);
    };
}

export function renderLiveMetric(shape, localReader, context, resolveWidget) {
    const module = shape.moduleJson;
    const child = module.children[0];
    const attrs = module.attrs;
    const chart = child.attrs;
    const cfg = attrs.connectionStyle || {};
    const bindings = Array.isArray(attrs.dataKey) ? attrs.dataKey : [];
    const samples = new Map();
    const read = binding => {
        if (!binding) return missing;
        if (!samples.has(binding)) {
            const host = safeNormalizeDataSourceHost(binding.sourceHost);
            const reader = context.readerFor && host !== context.sourceHost ? context.readerFor(host) : localReader;
            samples.set(binding, reader ? reader(binding, Number(cfg.timeout) || 120) : missing);
        }
        return samples.get(binding);
    };
    const ratio = proportions.has(chart.cat);
    const format = (child.className === 'kpiCard' ? attrs.kpiCard : attrs.dataFormat) || {};
    const aggregate = chart.cat !== 'waterBall' && bindings.length > 1 && format.aggregateMode && format.aggregateMode !== 'single';
    const main = (ratio || aggregate ? bindings : bindings.slice(0, 1)).map(read);
    const isPartialSafe = aggregate && ['avg', 'max', 'min', 'countEq'].includes(format.aggregateMode);
    const validMain = main.filter((item) => !item.reason && (format.aggregateMode === 'countEq' || parseNumericCandidate(item.value) !== null));
    const failed = isPartialSafe
        ? (validMain.length === 0 ? (main.find(item => item.reason === 'offline') || main.find(item => item.reason)) : null)
        : (main.find(item => item.reason === 'offline') || main.find(item => item.reason));
    if (child.className === 'kpiCard') {
        const resolved = resolveWidget(shape, b => read(b).value, b => read(b).raw);
        const card = resolved.moduleJson.attrs.kpiCard;
        const invalidTotal = isPartialSafe
            ? validMain.length === 0
            : (['sum', 'min', 'max', 'avg'].includes(card.aggregateMode)
                && main.some(item => parseNumericCandidate(item.value) === null));
        if (failed || invalidTotal) {
            const status = notice(failed ? failed.reason : 'missing', cfg);
            card.displayValue = status.label;
            card.valueColor = status.color;
        }
        if (card.secondaryDataKey && !card.secondaryFromAggregate) {
            const secondary = read(card.secondaryDataKey);
            if (secondary.reason) card.secondaryDisplayValue = notice(secondary.reason, cfg).label;
        }
        return resolved;
    }
    if (chart.secondaryDataKey) {
        const secondary = read(chart.secondaryDataKey);
        chart.subtitleText = secondary.reason ? notice(secondary.reason, cfg).label
            : secondary.value + (chart.secondaryUnit ? ' ' + chart.secondaryUnit : '');
    }
    if (!main.length) return shape;
    const numeric = main.map(item => parseNumericCandidate(item.value));
    const invalid = isPartialSafe
        ? validMain.length === 0
        : numeric.some(value => !Number.isFinite(value) || (ratio && value < 0));
    if (failed || (invalid && !(aggregate && !ratio && format.aggregateMode === 'countEq'))) {
        const reason = failed ? failed.reason : 'missing';
        chart.connection = notice(reason, cfg);
        if (ratio && bindings.length > 1) chart.connection.label = t('connection.incomplete') + ' · ' + chart.connection.label;
        chart.data = ratio ? [] : null;
    } else if (ratio) {
        if (numeric.every(value => value === 0)) {
            chart.connection = { reason:'zeroTotal', label:t('connection.zeroTotal'), color:'#b9defa' };
        }
        chart.data = bindings.map((binding, i) => ({
            value:numeric[i],
            name:resolveChartPointLabel(binding, i, binding.dev ? binding.dev + '-' + binding.name : binding.name, chart.chartAliases)
        }));
    } else {
        chart.data = aggregate
            ? computeAggregateValue(main.map(item => item.value), format.aggregateMode, format.countTarget)
            : numeric[0];
        if (chart.cat === 'waterBall') chart.value = chart.data;
    }
    return shape;
}
