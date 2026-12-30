export const text = value => ['string', 'number'].includes(typeof value) ? String(value).trim() : '';
export const list = value => Array.isArray(value) ? value.filter(Boolean) : [];
export const integer = (value, fallback, min, max) => text(value) && Number.isInteger(Number(value))
    ? Math.max(min, Math.min(max, Number(value))) : fallback;
export const numeric = value => {
    const raw = text(value);
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) return null;
    return Number.isFinite(Number(raw)) ? Number(raw) : null;
};
export const compact = (value, precision = 3) => Number.isFinite(value) ? String(Number(value.toFixed(precision))) : '--';
export const stamp = value => {
    const v = text(value);
    if (/^\d{9,10}(?:\.\d+)?$/.test(v)) return Math.round(Number(v) * 1000) || null;
    if (/^\d{12,13}$/.test(v)) return Number(v) || null;
    // Date.parse rolls Feb 30 into March. Invalid or date-only values cannot establish sequence.
    const match = v.match(/^(\d{4})[-/](\d\d?)[-/](\d\d?)[ T](\d\d?):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?$/i);
    if (!match || Number(match[4]) > 23) return null;
    const [, year, month, day, hour] = match;
    const date = new Date(Date.UTC(+year, +month - 1, +day));
    if (date.getUTCMonth() !== +month - 1 || date.getUTCDate() !== +day) return null;
    const iso = [year, month.padStart(2,'0'), day.padStart(2,'0')].join('-') +
        'T' + hour.padStart(2,'0') + v.slice(v.indexOf(':'));
    const ms = Date.parse(iso);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
};
export const pointId = b => text(b && (b.key || b.devkey));
export const pointKey = b => JSON.stringify([pointId(b), text(b && b.cmdtype), text(b && b.name)]);
export const labelPoint = b => b ? [b.devName || b.dev || pointId(b), b.name].filter(Boolean).join(' · ') : '';

export const rawSample = value => {
    const raw = text(value);
    const match = raw.match(/^([^(\uff08]*?)(?:[(\uff08]([^()\uff08\uff09]*)[)\uff09])?$/);
    return match ? { raw: match[1].trim(), unit: text(match[2]) } : { raw: '', unit: '' };
};

// A missing timestamp or ambiguous command must not turn into a trusted reading.
export function measuredSample(row, binding, ttl, now) {
    const time = stamp(row.LastReceiveTime || row.CollectTime || row.ReceiveTime || row.DataTime);
    if (!time || time > now + 60000) return { reason: 'noTime' };
    if (now - time > ttl * 1000) return { reason: 'stale' };
    const source = row.rawCollectData && Object.prototype.hasOwnProperty.call(row.rawCollectData, binding.name)
        ? row.rawCollectData : row.collectData;
    const parsed = rawSample(source && source[binding.name]);
    return parsed.raw ? { ...parsed, time } : { reason: 'missing' };
}

function nextIndex(series, time) {
    let lo = 0, hi = series.length;
    while (lo < hi) {
        const mid = Math.floor((hi + lo) / 2);
        if (series[mid].time < time) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

export function nearestSample(series, time, tolerance) {
    const lo = nextIndex(series, time);
    const prev = series[lo - 1], next = series[lo];
    const sample = prev && (!next || time - prev.time <= next.time - time) ? prev : next;
    return sample && Math.abs(sample.time - time) <= tolerance ? sample : null;
}

export function plottedSample(series, time, step) {
    const lo = nextIndex(series, time);
    const left = series[lo - 1], right = series[lo];
    if (right && right.time === time) return right;
    if (!left || !right || right.gap || !Number.isFinite(left.value) || !Number.isFinite(right.value)) return null;
    return step || time - left.time <= right.time - time ? left : right;
}

export function sampleCadence(samples) {
    const intervals = samples.slice(1).map((s, i) => s.time - samples[i].time).filter(n => n > 0).sort((a,b) => a-b);
    const typical = intervals[Math.floor((intervals.length - 1) / 2)];
    return {
        interval: intervals.length ? [intervals[0], intervals[intervals.length - 1]] : null,
        isGap: i => i > 0 && samples[i].time - samples[i - 1].time > typical * 3
    };
}
