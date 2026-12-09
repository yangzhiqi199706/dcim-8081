import React, { useEffect, useRef, useState } from 'react';
import httpsend from '../Assets/httpsend';
import { normalizeDataSourceHost } from '../Assets/dataSource';
import { t } from '../i18n';
import { getDeviceDetailRows } from './dataDetails';
import { prepareCommandPassword } from './commandPassword';
import { normalizeRegulatorConfig, regulatorNumber } from './setpointRegulator';
import './SetpointRegulatorEditor.css';

const parameterKey = item => item ? JSON.stringify([item.name, item.cmdtype]) : '';
const parameterLabel = item => `${item.name}${item.cmdtype ? ` (${item.cmdtype})` : ''}`;
const emptyBindings = config => ({ ...config, deviceId: '', deviceName: '', valueBinding: null, stateBinding: null,
    tiers: config.tiers.map(({ commandId, ...tier }) => ({ ...tier, command: '', label: '' })) });
const commandKey = tier => tier.commandId ? JSON.stringify([tier.commandId, tier.command]) : tier.command;

function TierValue({ tier, onCommit }) {
    const [draft, setDraft] = useState(String(tier.value));
    useEffect(() => setDraft(String(tier.value)), [tier.value]);
    return <input type="text" inputMode="decimal" aria-label={t('regulator.tierValue')} value={draft}
        onChange={event => setDraft(event.target.value)} onBlur={() => onCommit(draft)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />;
}

function InvalidSourceEditor({ value, kind, onChange }) {
    const originalHost = String(value && value.sourceHost !== undefined && value.sourceHost !== null ? value.sourceHost : '');
    const [draft, setDraft] = useState(originalHost);
    useEffect(() => setDraft(originalHost), [originalHost]);
    const repair = () => {
        let repaired;
        try {
            const sourceHost = normalizeDataSourceHost(draft);
            repaired = emptyBindings(normalizeRegulatorConfig({ ...value, sourceHost }, kind));
        } catch (failure) { return; }
        onChange(repaired);
    };
    return <section className="regulator-editor">
        <p role="alert" className="regulator-editor-error">{t('regulator.invalidSource')}</p>
        <label className="regulator-editor-field">{t('regulator.sourceHost')}
            <span className="regulator-source-control"><input aria-label={t('regulator.sourceHost')} placeholder={t('regulator.sourcePlaceholder')} value={draft}
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); repair(); } }} />
                <button type="button" aria-label={t('regulator.applySource')} onClick={repair}>{t('regulator.applySource')}</button>
            </span>
        </label>
    </section>;
}

export default function SetpointRegulatorEditor(props) {
    try { normalizeDataSourceHost(props.value && props.value.sourceHost); }
    catch (failure) { return <InvalidSourceEditor {...props} />; }
    return <RegulatorEditorFields {...props} />;
}

function RegulatorEditorFields({ value, kind, onChange }) {
    const config = normalizeRegulatorConfig(value, kind);
    const current = useRef(config); current.current = config;
    const [hostDraft, setHostDraft] = useState(config.sourceHost);
    const [catalog, setCatalog] = useState({ host: config.sourceHost, devices: [] });
    const [loading, setLoading] = useState(false), [loadError, setLoadError] = useState(false);
    const [error, setError] = useState(''), [reload, setReload] = useState(0), [newTier, setNewTier] = useState('');
    const [password, setPassword] = useState(''), [savingPassword, setSavingPassword] = useState(false);
    const passwordGeneration = useRef(0);
    useEffect(() => { setHostDraft(config.sourceHost); }, [config.sourceHost]);
    useEffect(() => () => { passwordGeneration.current += 1; }, []);
    useEffect(() => {
        let active = true;
        setLoading(true); setLoadError(false);
        Promise.resolve().then(() => httpsend.getDataFrom(config.sourceHost, 'GetDeviceListKey', { ComboBox: 'all' }))
            .then(response => {
                if (!response || Number(response.code) !== 100 || !Array.isArray(response.data)) throw new Error('regulator.loadFailed');
                if (active) setCatalog({ host: config.sourceHost, devices: response.data.filter(device => device && device.id !== undefined && device.id !== null) });
            }).catch(() => { if (active) setLoadError(true); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [config.sourceHost, reload]);
    const update = patch => onChange({ ...current.current, ...patch });
    const applyHost = () => {
        try {
            const host = normalizeDataSourceHost(hostDraft);
            setHostDraft(host); setError('');
            if (host !== current.current.sourceHost) onChange({ ...emptyBindings(current.current), sourceHost: host });
            else setReload(previous => previous + 1);
        } catch (failure) { setError('regulator.invalidSource'); }
    };
    const devices = catalog.host === config.sourceHost ? catalog.devices : [];
    const selectedDevice = devices.find(device => String(device.id) === config.deviceId);
    const parameters = new Map(getDeviceDetailRows(selectedDevice).map(row => {
        const item = { name: row.name, cmdtype: String(row.cmdtype || '') };
        return [parameterKey(item), item];
    }));
    [config.valueBinding, config.stateBinding].filter(Boolean).forEach(item => {
        if (!parameters.has(parameterKey(item))) parameters.set(parameterKey(item), item);
    });
    const commands = new Map((Array.isArray(selectedDevice && selectedDevice.CommandData) ? selectedDevice.CommandData : [])
        .filter(item => item && typeof item.value === 'string' && item.value !== '')
        .map(item => {
            const commandId = typeof item.id === 'string' || (typeof item.id === 'number' && Number.isFinite(item.id)) ? String(item.id) : '';
            const entry = { command: item.value, ...(commandId ? { commandId } : {}), label: String(item.label === undefined ? item.value : item.label) };
            return [commandKey(entry), entry];
        }));
    const validateTier = (raw, previous) => {
        const number = regulatorNumber(raw);
        if (number === null || (kind === 'humidity' && (number < 0 || number > 100))) { setError('regulator.invalidTier'); return null; }
        if (current.current.tiers.some(tier => tier.value === number && tier.value !== previous)) { setError('regulator.duplicateTier'); return null; }
        setError(''); return number;
    };
    const sortTiers = tiers => tiers.slice().sort((left, right) => left.value - right.value);
    const addTier = () => {
        if (current.current.tiers.length >= 200) { setError('regulator.tierLimit'); return; }
        const number = validateTier(newTier);
        if (number === null) return;
        update({ tiers: sortTiers(current.current.tiers.concat({ value: number, command: '', label: '' })) }); setNewTier('');
    };
    const editTier = (number, patch) => update({ tiers: sortTiers(current.current.tiers.map(tier => tier.value === number ? { ...tier, ...patch } : tier)) });
    const savePassword = async () => {
        const generation = ++passwordGeneration.current;
        setSavingPassword(true); setError('');
        try {
            const credential = await prepareCommandPassword(password, current.current.password);
            if (generation !== passwordGeneration.current) return;
            update({ password: credential }); setPassword('');
        } catch (failure) { if (generation === passwordGeneration.current) setError(failure.message === 'commandPassword.tooLong' ? 'regulator.passwordTooLong' : 'regulator.passwordFailed'); }
        finally { if (generation === passwordGeneration.current) setSavingPassword(false); }
    };
    const field = (key, content) => <label className="regulator-editor-field">{t(`regulator.${key}`)}{content}</label>;
    const parameterSelect = key => <select aria-label={t(`regulator.${key}`)} value={parameterKey(config[key])} disabled={!config.deviceId}
        onChange={event => update({ [key]: parameters.get(event.target.value) || null })}>
        <option value="">{t('regulator.unbound')}</option>
        {Array.from(parameters, ([key, item]) => <option key={key} value={key}>{parameterLabel(item)}</option>)}
    </select>;
    return <section className="regulator-editor">
        {field('title', <input aria-label={t('regulator.title')} value={config.title} onChange={event => update({ title: event.target.value })} />)}
        {field('sourceHost', <span className="regulator-source-control"><input aria-label={t('regulator.sourceHost')} placeholder={t('regulator.sourcePlaceholder')} value={hostDraft}
            onChange={event => setHostDraft(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); applyHost(); } }} />
            <button type="button" aria-label={t('regulator.applySource')} onClick={applyHost}>{t('regulator.applySource')}</button></span>)}
        {!loadError && <p className="regulator-editor-hint regulator-source-status" role="status">
            {loading ? t('regulator.loading') : t('regulator.sourceReady')
                .replace('{source}', config.sourceHost || t('regulator.currentServer')).replace('{count}', String(devices.length))}
        </p>}
        {field('device', <select aria-label={t('regulator.device')} value={config.deviceId} onChange={event => {
            const device = devices.find(item => String(item.id) === event.target.value);
            if (event.target.value === current.current.deviceId) return;
            onChange({ ...emptyBindings(current.current), deviceId: device ? String(device.id) : '', deviceName: device ? String(device.DeviceName || device.id) : '' });
        }}><option value="">{t('regulator.unbound')}</option>
            {config.deviceId && !selectedDevice && <option value={config.deviceId}>{config.deviceName || config.deviceId}</option>}
            {devices.map(device => <option key={device.id} value={String(device.id)}>{String(device.DeviceName || device.id)}</option>)}
        </select>)}
        {loadError && <div className="regulator-editor-error" role="alert">{t('regulator.loadFailed')} <button type="button"
            aria-label={t('regulator.retry')} onClick={() => setReload(reload + 1)} disabled={loading}>{t('regulator.retry')}</button></div>}
        {field('valueBinding', parameterSelect('valueBinding'))}
        {field('stateBinding', parameterSelect('stateBinding'))}
        {field('showState', <input type="checkbox" aria-label={t('regulator.showState')} checked={config.showState} onChange={event => update({ showState: event.target.checked })} />)}
        <div className="regulator-editor-pair">
            {field('onValue', <input aria-label={t('regulator.onValue')} value={config.onValue} onChange={event => update({ onValue: event.target.value })} />)}
            {field('offValue', <input aria-label={t('regulator.offValue')} value={config.offValue} onChange={event => update({ offValue: event.target.value })} />)}
        </div>
        <fieldset className="regulator-tiers"><legend>{t('regulator.tiers')} ({config.tiers.length}/200)</legend>
            <div className="regulator-tier-list">{config.tiers.map(tier => <div className="regulator-tier" key={tier.value}>
                <div className="regulator-tier-heading"><TierValue tier={tier} onCommit={raw => {
                    const number = validateTier(raw, tier.value); if (number !== null && number !== tier.value) editTier(tier.value, { value: number });
                }} /><span className="regulator-unit">{kind === 'humidity' ? '%RH' : '\u00b0C'}</span>
                    <button type="button" aria-label={t('regulator.removeTier')} disabled={config.tiers.length <= 1}
                        onClick={() => { if (current.current.tiers.length > 1) update({ tiers: current.current.tiers.filter(item => item.value !== tier.value) }); }}>{t('regulator.removeTier')}</button>
                </div>
                {field('tierLabel', <input aria-label={t('regulator.tierLabel')} value={tier.label} onChange={event => editTier(tier.value, { label: event.target.value })} />)}
                {field('command', <select aria-label={t('regulator.command')} value={commandKey(tier)} disabled={!config.deviceId}
                    onChange={event => {
                        const entry = commands.get(event.target.value);
                        editTier(tier.value, { command: entry ? entry.command : '', commandId: entry && entry.commandId });
                    }}>
                    <option value="">{t('regulator.unbound')}</option>
                    {tier.command && !commands.has(commandKey(tier)) && <option value={commandKey(tier)}>{tier.command}</option>}
                    {Array.from(commands, ([key, entry]) => <option key={key} value={key}>{entry.label}</option>)}
                </select>)}
            </div>)}</div>
            <div className="regulator-add-tier"><input type="text" inputMode="decimal" aria-label={t('regulator.newTier')} value={newTier}
                onChange={event => setNewTier(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addTier(); } }} />
                <button type="button" aria-label={t('regulator.addTier')} disabled={config.tiers.length >= 200} onClick={addTier}>{t('regulator.addTier')}</button></div>
        </fieldset>
        {field('confirm', <input type="checkbox" aria-label={t('regulator.confirm')} checked={config.confirm} onChange={event => update({ confirm: event.target.checked })} />)}
        {field('password', <input type="password" aria-label={t('regulator.password')} placeholder={t('regulator.passwordPlaceholder')} autoComplete="new-password"
            value={password} onChange={event => setPassword(event.target.value)} />)}
        <p className="regulator-editor-hint">{t(config.password ? 'regulator.passwordSet' : 'regulator.passwordNotSet')}</p>
        <div className="regulator-password-actions"><button type="button" aria-label={t('regulator.savePassword')} disabled={savingPassword || !password} onClick={savePassword}>{t('regulator.savePassword')}</button>
            <button type="button" aria-label={t('regulator.clearPassword')} disabled={!config.password && !savingPassword} onClick={() => {
                passwordGeneration.current += 1; setSavingPassword(false); setPassword(''); update({ password: null });
            }}>{t('regulator.clearPassword')}</button></div>
        {error && <p role="alert" className="regulator-editor-error">{t(error)}</p>}
    </section>;
}
