import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { normalizeAlarmDetails } from './alarmDetails';

export const normalizeAlarmListPlayback = value => {
    const settings = value && typeof value === 'object' ? value : {};
    const interval = Number(settings.intervalSeconds);
    return {
        enabled: settings.enabled === true || settings.enabled === '2',
        intervalSeconds: Number.isFinite(interval) && interval > 0 ? Math.min(60, Math.max(1, interval)) : 3,
        pauseOnHover: settings.pauseOnHover !== false && settings.pauseOnHover !== '1',
    };
};

const countNewRows = (previous, latest) => {
    const counts = new Map();
    normalizeAlarmDetails(previous).forEach(row => counts.set(row.key, (counts.get(row.key) || 0) + 1));
    return normalizeAlarmDetails(latest).reduce((count, row) => {
        const remaining = counts.get(row.key) || 0;
        if (!remaining) return count + 1;
        counts.set(row.key, remaining - 1);
        return count;
    }, 0);
};

export function useAlarmListPlayback(rows, value, scopeKey, detailsOpen) {
    const settings = normalizeAlarmListPlayback(value);
    const viewportRef = useRef(null), pointerFocus = useRef(false);
    const [hovered, setHovered] = useState(false), [focused, setFocused] = useState(false);
    const [hidden, setHidden] = useState(() => document.hidden);
    const [snapshot, setSnapshot] = useState(() => ({ scopeKey, rows }));
    const paused = settings.enabled && ((hovered && settings.pauseOnHover) || focused || hidden || detailsOpen);
    useEffect(() => {
        const update = () => setHidden(document.hidden);
        document.addEventListener('visibilitychange', update);
        return () => document.removeEventListener('visibilitychange', update);
    }, []);
    useLayoutEffect(() => {
        // Retain row values as well as order while new data arrives during a pause.
        setSnapshot(previous => paused && previous.scopeKey === scopeKey ? previous
            : { scopeKey, rows: rows.map(row => ({ ...row })) });
    }, [rows, paused, scopeKey]); // Snapshot changes alone must not recapture the live rows.
    useLayoutEffect(() => {
        if (viewportRef.current) viewportRef.current.scrollTop = 0;
    }, [scopeKey, settings.enabled]);
    useEffect(() => {
        if (!settings.enabled || paused) return undefined;
        const timer = setInterval(() => {
            const viewport = viewportRef.current;
            if (!viewport || viewport.clientHeight <= 0) return;
            const maximum = viewport.scrollHeight - viewport.clientHeight;
            if (maximum <= 1) return;
            if (viewport.scrollTop >= maximum - 1) { viewport.scrollTop = 0; return; }
            const elements = Array.from(viewport.querySelectorAll('.alarm-list-row, .alarm-list-compact-item'));
            if (!elements.length) return;
            const first = elements[0].offsetTop;
            const next = elements.find(element => element.offsetTop - first > viewport.scrollTop + 1);
            viewport.scrollTop = Math.min(maximum, next ? next.offsetTop - first : maximum);
        }, settings.intervalSeconds * 1000);
        return () => clearInterval(timer);
    }, [settings.enabled, settings.intervalSeconds, paused, scopeKey]);
    const frozen = paused && snapshot.scopeKey === scopeKey;
    const pending = useMemo(() => frozen ? countNewRows(snapshot.rows, rows) : 0, [frozen, snapshot.rows, rows]);
    return {
        viewportRef, rows: frozen ? snapshot.rows : rows, pending,
        events: {
            onMouseEnter: () => setHovered(true), onMouseLeave: () => setHovered(false),
            onMouseDown: () => { pointerFocus.current = true; setFocused(false); },
            onFocus: () => { if (!pointerFocus.current) setFocused(true); },
            onBlur: event => {
                if (!event.currentTarget.contains(event.relatedTarget)) { pointerFocus.current = false; setFocused(false); }
            },
        },
    };
}
