import React, { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { readGlobalDataSource } from '../Assets/globalDataSource';
import { createRegulatorConfig, normalizeRegulatorConfig, getRegulatorTarget } from './setpointRegulator';
import { loadRegulatorSnapshot, isRegulatorReadingValid, submitRegulatorCommand } from './regulatorApi';
import { hasCommandPassword, verifyCommandPassword } from './commandPassword';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import './RegulatorControl.css';

const readWithDeadline = config => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('regulator.loadFailed')), 20000);
    Promise.resolve().then(() => loadRegulatorSnapshot(config)).then(resolve, reject).finally(() => clearTimeout(timer));
});
const stateMatches = (actual, configured) => String(actual).trim() !== '' && String(configured).trim() !== ''
    && (String(actual).trim() === String(configured).trim()
        || (Number.isFinite(Number(actual)) && Number.isFinite(Number(configured)) && Number(actual) === Number(configured)));

export default function RegulatorControl({ config: input, kind, width = 300, height = 400, designMode = false, useSlaveId = false }) {
    const [clock, setClock] = useState(Date.now());
    const globalSource = readGlobalDataSource();
    let config, invalid = false;
    try { config = normalizeRegulatorConfig({ ...input, ...(globalSource.enabled ? { sourceHost: globalSource.host } : {}) }, kind); }
    catch (error) { config = createRegulatorConfig(kind); invalid = true; }
    const signature = JSON.stringify([config, invalid, designMode, useSlaveId]);
    const signatureRef = useRef(signature); signatureRef.current = signature;
    const [reading, setReading] = useState(null), [loading, setLoading] = useState(true);
    const [message, setMessage] = useState(''), [dialog, setDialog] = useState(null), [busy, setBusy] = useState(false);
    const [password, setPassword] = useState(''), [passwordError, setPasswordError] = useState('');
    const flow = useRef(null), waiting = useRef(null), card = useRef(null), dialogRef = useRef(null), returnFocus = useRef(null);
    const isCurrent = token => Boolean(token) && signatureRef.current === token.signature && flow.current === token
        && JSON.stringify(readGlobalDataSource()) === token.source;

    useEffect(() => {
        let active = true, pollTimer;
        let unsubscribeResume = null;
        const clearResume = () => {
            if (unsubscribeResume) {
                unsubscribeResume();
                unsubscribeResume = null;
            }
        };
        flow.current = null; waiting.current = null;
        setDialog(null); setBusy(false); setMessage(''); setReading(null); setLoading(!designMode); setPassword('');
        const poll = async () => {
            if (!active) return;
            if (!designMode && !invalid && config.deviceId && config.valueBinding) {
                try {
                    const next = await readWithDeadline(config);
                    if (!active) return;
                    setReading(next); setLoading(false);
                    const pending = waiting.current;
                    if (pending && isRegulatorReadingValid(next) && next.value === pending.value && next.updatedAt >= pending.sentAt - 1000) {
                        waiting.current = null; flow.current = null; setBusy(false); setMessage('regulator.readbackConfirmed');
                    }
                } catch (error) {
                    if (active) { setReading(null); setLoading(false); setMessage('regulator.loadFailed'); }
                }
            } else if (active) setLoading(false);
            if (active && !designMode) {
                pollTimer = setTimeout(() => {
                    if (!active) return;
                    if (!isFrameActive()) {
                        clearResume();
                        unsubscribeResume = subscribeFrameActivity((frameActive) => {
                            if (active && frameActive) {
                                clearResume();
                                void poll();
                            }
                        });
                        return;
                    }
                    void poll();
                }, 5000);
            }
        };
        poll();
        return () => { active = false; clearTimeout(pollTimer); clearResume(); flow.current = null; waiting.current = null; };
        // The signature includes every value that may change the destination or command.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [signature]);

    useEffect(() => {
        if (designMode) return undefined;
        const tick = () => {
            setClock(Date.now());
            if (waiting.current && Date.now() - waiting.current.sentAt > 60000) {
                waiting.current = null; flow.current = null; setBusy(false); setMessage('regulator.readbackTimeout');
            }
        };
        const timer = setInterval(() => {
            if (isFrameActive()) tick();
        }, 1000);
        const unsubscribeActivity = subscribeFrameActivity((active) => {
            if (active) tick();
        });
        return () => {
            clearInterval(timer);
            unsubscribeActivity();
        };
    }, [designMode]);

    useEffect(() => {
        if (!dialog) return undefined;
        const background = card.current && card.current.querySelector('.regulator-content');
        if (background) background.setAttribute('inert', '');
        const first = dialogRef.current && dialogRef.current.querySelector('input, button');
        if (first) first.focus();
        return () => { if (background) background.removeAttribute('inert'); if (returnFocus.current) returnFocus.current.focus(); };
    }, [dialog]);

    const value = designMode ? (kind === 'humidity' ? 50 : 24) : reading && reading.value;
    const valid = !invalid && !designMode && isRegulatorReadingValid(reading, clock);
    const unit = kind === 'humidity' ? '%RH' : '\u00b0C';
    const title = config.title || t(kind === 'humidity' ? 'regulator.humidityTitle' : 'regulator.temperatureTitle');
    const freshState = reading && reading.online === 'online' && !reading.partial && Number.isFinite(reading.stateUpdatedAt)
        && clock - reading.stateUpdatedAt >= -5000 && clock - reading.stateUpdatedAt <= 60000;
    const status = designMode || !freshState ? 'unknown' : stateMatches(reading.state, config.onValue) ? 'on'
        : stateMatches(reading.state, config.offValue) ? 'off' : 'unknown';
    const cancel = () => { if (busy) return; flow.current = null; setDialog(null); setPassword(''); setPasswordError(''); };

    const send = async token => {
        if (!isCurrent(token) || token.started) return;
        token.started = true; setDialog(null); setBusy(true); setMessage('regulator.checking');
        try {
            const latest = await readWithDeadline(config);
            if (!isCurrent(token)) return;
            setReading(latest);
            if (!isRegulatorReadingValid(latest) || latest.value !== token.from) throw new Error('regulator.valueChanged');
            if (!Array.isArray(latest.commands) || !latest.commands.includes(token.target.command)) throw new Error('regulator.commandUnavailable');
            setMessage('regulator.sending');
            const sentAt = Date.now();
            await submitRegulatorCommand(config, token.target, undefined, {
                useSlaveId, isCurrent: () => isCurrent(token) && isRegulatorReadingValid(latest),
            });
            if (!isCurrent(token)) return;
            waiting.current = { value: token.target.value, sentAt };
            setMessage('regulator.waitingReadback');
        } catch (error) {
            if (!isCurrent(token)) return;
            waiting.current = null; flow.current = null; setBusy(false);
            setMessage(error.message === 'regulator.valueChanged' || error.message === 'regulator.commandUnavailable' ? error.message
                : error.message === 'regulator.recordFailed' ? error.message : 'regulator.sendFailed');
        }
    };
    const afterPassword = token => { if (config.confirm) setDialog('confirm'); else send(token); };
    const start = (direction, event) => {
        const target = getRegulatorTarget(config, value, direction);
        if (!valid || busy || flow.current || !target || !target.command.trim()
            || !Array.isArray(reading.commands) || !reading.commands.includes(target.command)) return;
        returnFocus.current = event.currentTarget;
        const token = { signature, from: value, target, source: JSON.stringify(readGlobalDataSource()) };
        flow.current = token; setMessage(''); setPasswordError('');
        if (hasCommandPassword(config.password)) setDialog('password'); else afterPassword(token);
    };
    const checkPassword = async event => {
        event.preventDefault();
        const token = flow.current;
        if (!token || token.checkingPassword) return;
        token.checkingPassword = true;
        const accepted = await verifyCommandPassword(password, config.password);
        token.checkingPassword = false;
        if (!isCurrent(token)) return;
        setPassword('');
        if (accepted) afterPassword(token); else setPasswordError('regulator.passwordFailed');
    };
    const trapKeys = event => {
        if (event.key === 'Escape') { event.preventDefault(); cancel(); }
        if (event.key !== 'Tab' || !dialogRef.current) return;
        const nodes = Array.from(dialogRef.current.querySelectorAll('button, input')).filter(node => !node.disabled);
        const index = nodes.indexOf(document.activeElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); nodes[nodes.length - 1].focus(); }
        else if (!event.shiftKey && (index === nodes.length - 1 || index < 0)) { event.preventDefault(); nodes[0].focus(); }
    };
    const hint = designMode ? 'regulator.designHint' : invalid ? 'regulator.invalidConfig' : !config.deviceId || !config.valueBinding ? 'regulator.noBinding'
        : loading ? 'regulator.loading' : reading && reading.online === 'offline' ? 'regulator.offline'
            : !valid && !designMode ? 'regulator.unavailable' : 'regulator.deviceReadback';
    const target = flow.current && flow.current.target;

    return <div ref={card} className={`setpoint-regulator regulator-${kind === 'humidity' ? 'humidity' : 'temperature'}`}
        style={{ width, height }} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
        <div className="regulator-content" aria-hidden={dialog ? true : undefined}>
            <header><span className="regulator-symbol" aria-hidden="true">{kind === 'humidity' ? '\u25c8' : '\u2668'}</span><strong>{title}</strong></header>
            {config.deviceName && <div className="regulator-device" title={config.deviceName}>{config.deviceName}</div>}
            <div className="regulator-reading"><span>{t(designMode ? 'regulator.designSample' : 'regulator.deviceReadback')}</span>
                <div className="regulator-value">{Number.isFinite(value) ? value : '\u2014'}<small>{unit}</small></div>
                {config.showState && <div className={`regulator-state state-${status}`}><i />{t('regulator.' + status)}</div>}
            </div>
            <div className="regulator-controls">{['down', 'up'].map(direction => {
                const next = getRegulatorTarget(config, value, direction);
                return <button key={direction} type="button" data-regulator-direction={direction}
                    disabled={!valid || busy || Boolean(dialog) || !next || !next.command.trim()
                        || !reading || !Array.isArray(reading.commands) || !reading.commands.includes(next.command)}
                    onClick={event => start(direction, event)}>
                    <b aria-hidden="true">{direction === 'up' ? '+' : '\u2212'}</b><span>{t('regulator.' + (direction === 'up' ? 'increase' : 'decrease'))}</span>
                    <small>{next ? `${next.value} ${unit}${!next.command.trim() ? ' ' + t('regulator.unbound') : ''}` : t('regulator.limit')}</small>
                </button>;
            })}</div>
            <div className="regulator-feedback" role="status">{t(message || hint)}</div>
            <footer>{config.tiers.length ? `${config.tiers[0].value} ~ ${config.tiers[config.tiers.length - 1].value} ${unit}` : t('regulator.noTiers')}
                <span>{config.tiers.length} {t('regulator.tierCount')}</span></footer>
        </div>
        {dialog && <div className="regulator-overlay" onKeyDown={trapKeys}>
            <div className="regulator-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-label={t(dialog === 'password' ? 'regulator.passwordRequired' : 'regulator.confirmTitle')}>
                <strong>{t(dialog === 'password' ? 'regulator.passwordRequired' : 'regulator.confirmTitle')}</strong>
                <p>{config.deviceName || title} · {flow.current && flow.current.from} {unit} → {target && target.value} {unit}{target && target.label ? ` · ${target.label}` : ''}</p>
                {dialog === 'password' ? <form onSubmit={checkPassword}>
                    <input type="password" autoComplete="off" value={password} maxLength={72} aria-label={t('regulator.password')}
                        onChange={event => setPassword(event.target.value)} />
                    {passwordError && <p role="alert">{t(passwordError)}</p>}
                    <div><button type="button" data-regulator-cancel onClick={cancel}>{t('regulator.cancel')}</button>
                        <button type="submit">{t('regulator.verify')}</button></div>
                </form> : <div className="regulator-dialog-actions"><button type="button" data-regulator-cancel onClick={cancel}>{t('regulator.cancel')}</button>
                    <button type="button" data-regulator-confirm onClick={() => send(flow.current)}>{t('regulator.confirmSend')}</button></div>}
            </div>
        </div>}
    </div>;
}
