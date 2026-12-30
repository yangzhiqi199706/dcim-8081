import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../i18n';
import { isFrameActive, subscribeFrameActivity } from '../frameActivity';
import './operations.css';

export const o = key => t('ops.' + key);

export function useQuery(key, load, interval = 0) {
    const [state, setState] = useState({});
    const [revision, refresh] = React.useReducer(n => n + 1, 0);
    const loader = useRef(load);
    loader.current = load;
    useEffect(() => {
        if (!interval || !key) return undefined;
        const timer = setInterval(() => { if (isFrameActive()) refresh(); }, interval);
        const unsubscribe = subscribeFrameActivity(active => { if (active) refresh(); });
        return () => { clearInterval(timer); unsubscribe(); };
    }, [interval, key]);
    useEffect(() => {
        if (!key) return undefined;
        let active = true;
        const run = loader.current;
        setState(previous => previous.key === key && previous.data && interval
            ? { key, data: previous.data, refreshing: true } : { key, loading: true });
        Promise.resolve().then(() => run(() => active)).then(data => {
            if (active) setState({ key, data });
        }).catch(() => { if (active) setState({ key, error: true }); });
        return () => { active = false; };
    }, [key, revision, interval]);
    return { ...(state.key === key ? state : { loading: !!key }), refresh };
}

export function Status({ query }) {
    if (query.loading) return <div role="status" className="ops-message">{o('loading')}</div>;
    if (query.error) return <div role="alert" className="ops-message ops-warning">{o('error')}
        <button type="button" onClick={query.refresh}>{o('refresh')}</button></div>;
    return null;
}

export function Panel({ title, onClose, children, className = '' }) {
    const close = useRef(onClose);
    close.current = onClose;
    const ref = useRef(null);
    useEffect(() => {
        const previous = document.activeElement;
        if (ref.current) ref.current.focus();
        const escape = event => {
            if (event.key === 'Escape') { event.stopPropagation(); close.current(); }
        };
        document.addEventListener('keydown', escape, true);
        return () => {
            document.removeEventListener('keydown', escape, true);
            if (previous && previous.isConnected && previous.focus) previous.focus();
        };
    }, []);
    return createPortal(<div className="ops-shade" onClick={e => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
    }}>
        <div className={'ops ops-panel ' + className} role="dialog" aria-modal="true" aria-label={title}>
            <div className="ops-panel-title"><strong>{title}</strong>
                <button ref={ref} type="button" onClick={onClose} aria-label={o('close')}>×</button>
            </div>
            <div className="ops-body">{children}</div>
        </div>
    </div>, document.body);
}

export function Field({ label, children }) {
    return <label className="ops-field"><span>{o(label)}</span>{children}</label>;
}
export function NumberField({ label, value, min, max, onChange, step = 1 }) {
    const [draft, setDraft] = useState(null);
    return <Field label={label}><input type="number" min={min} max={max} step={step}
        value={draft === null ? value : draft}
        onChange={e => {
            setDraft(e.target.value);
            if (e.target.value !== '' && e.target.validity.valid) onChange(Number(e.target.value));
        }}
        onBlur={() => setDraft(null)} /></Field>;
}
export function Toggle({ label, checked, onChange }) {
    return <Field label={label}><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} /></Field>;
}
export function Tabs({ items, value, onChange }) {
    return <div className="ops-tabs">{items.map(item => <button key={item} type="button" aria-pressed={value === item}
        onClick={e => { e.stopPropagation(); onChange(item); }}>{o(item)}</button>)}</div>;
}
