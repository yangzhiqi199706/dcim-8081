import React, { useEffect, useState } from 'react';
import { t } from '../i18n';
import { mainApiBase } from '../config/endpoints';
import { previewPalette } from './previewAppearanceModel';
import { previewContainer } from './previewViewport';
import './previewAppearance.css';

const choices = ['follow','original','night','day'];
const systemKey = 'dcim.appearance.v1';
const temporary = new Map();

function systemSkin() {
    try {
        const { owner } = previewContainer(window);
        const value = owner ? owner.read() : JSON.parse(localStorage.getItem(systemKey));
        return value && value.skin === 'day' ? 'day' : 'night';
    } catch (_) { return 'night'; }
}
function preference(key) {
    if (temporary.has(key)) return temporary.get(key);
    try {
        const value = key && localStorage.getItem(key);
        return { key, policy:choices.includes(value) ? value : 'follow', saved:Boolean(key) };
    } catch (_) { return { key, policy:'follow', saved:false }; }
}
export function usePreviewAppearance(title, background, scene) {
    const key = title ? 'dcim.preview.appearance.v1:' + window.location.pathname + ':' + title : '';
    const [entry, update] = useState(() => preference(key));
    const [system, setSystem] = useState(systemSkin);
    const { policy, saved } = entry.key === key ? entry : preference(key);
    const { reason, light, dark, photo, background:fill } = previewPalette(background, scene, policy, system);
    const { owner, fit, embedded } = previewContainer(window);

    useEffect(() => {
        const sync = () => setSystem(systemSkin());
        const listener = event => {
            if (event.key === null || event.key === systemKey) sync();
            if (event.key === null || event.key === key) update(preference(key));
        };
        update(preference(key));
        sync();
        window.addEventListener('storage', listener);
        // Removing a tab can destroy its document without unmounting the React tree.
        let unsubscribe;
        const connect = () => {
            if (owner && !unsubscribe) unsubscribe = owner.subscribe(sync);
        };
        const disconnect = () => {
            if (unsubscribe) unsubscribe();
            unsubscribe = null;
        };
        const restore = event => {
            if (event.persisted) {
                connect();
                sync();
                update(preference(key));
            }
        };
        connect();
        window.addEventListener('pagehide', disconnect);
        window.addEventListener('pageshow', restore);
        // The welcome screen also supports a same-host VIBuilder on another port.
        const remote = !owner && window.parent !== window && mainApiBase !== window.location.origin;
        const receive = event => {
            if (event.source !== window.parent || event.origin !== mainApiBase) return;
            const msg = event.data;
            if (msg && msg.type === 'dcim:appearance:v1' && ['day', 'night'].includes(msg.skin)) {
                setSystem(msg.skin);
            }
        };
        if (remote) {
            window.addEventListener('message', receive);
            window.parent.postMessage({type:'dcim:appearance:ready'}, mainApiBase);
        }
        return () => {
            if (remote) window.removeEventListener('message', receive);
            window.removeEventListener('storage', listener);
            window.removeEventListener('pagehide', disconnect);
            window.removeEventListener('pageshow', restore);
            disconnect();
        };
    }, [key, owner]);

    const choose = React.useCallback(value => {
        if (!choices.includes(value)) return;
        const next = { key, policy:value, saved:Boolean(key) };
        try {
            if (key) localStorage.setItem(key, value);
        } catch (_) { next.saved = false; }
        if (next.saved) temporary.delete(key);
        else temporary.set(key, next);
        update(next);
    }, [key]);

    useEffect(() => {
        const root = document.documentElement;
        root.dataset.previewSkin = light ? 'day' : dark ? 'night' : 'original';
        root.dataset.previewPolicy = policy;
        root.dataset.previewFallback = reason;
        const release = embedded && owner.bindPreview(window, {
            title, policy, reason, saved, choose
        });
        return () => {
            if (release) release();
            delete root.dataset.previewSkin;
            delete root.dataset.previewPolicy;
            delete root.dataset.previewFallback;
        };
    }, [light, dark, policy, reason, embedded, owner, title, saved, choose]);

    const sceneNight = scene && (policy === 'night' || (policy === 'follow' && system === 'night'));
    return { light, dark, photo, sceneNight, fill, embedded, fit, choose, policy, saved, reason };
}

export function PreviewAppearance({ state }) {
    if (state.embedded) return null;
    return <details className="vi-appearance" onKeyDown={event => {
        if (event.key === 'Escape') event.currentTarget.open = false;
    }}>
        <summary title={t('appearance.title')} aria-label={t('appearance.title')}>{state.reason ? '◐ !' : '◐'}</summary>
        <label>{t('appearance.title')}
            <select value={state.policy} onChange={e => state.choose(e.target.value)}>
                {choices.map(value => <option key={value} value={value}>{t('appearance.' + value)}</option>)}
            </select>
        </label>
        {state.reason && <div role="status">{t('appearance.' + state.reason)}</div>}
        {!state.saved && <div>{t('appearance.temporary')}</div>}
    </details>;
}
