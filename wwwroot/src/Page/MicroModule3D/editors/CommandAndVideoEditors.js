import React, { useEffect, useMemo, useState } from 'react';
import { t } from '../../../i18n';
import {
    COMMAND_CONTROL_TONES,
    fetchMicroModuleVideoChannels,
    fetchTelemetryDeviceCatalog,
    normalizeCommandControlConfig,
    normalizeVideoMonitorConfig,
} from '../telemetry';
/**
 * Remote Command Control Config Editor for 3D Editor "Command Control" tab.
 * Lets designers toggle command control on/off and bind DCIM device commands from GetDeviceListKey (CommandData).
 */
export function CommandControlEditor({ value, onChange }) {
    const cfg = useMemo(() => normalizeCommandControlConfig(value), [value]);
    const commands = useMemo(() => (Array.isArray(cfg.commands) ? cfg.commands : []), [cfg.commands]);

    const [catalog, setCatalog] = useState([]);
    const [loadingCatalog, setLoadingCatalog] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        let active = true;
        setLoadingCatalog(true);
        fetchTelemetryDeviceCatalog('')
            .then((list) => {
                if (!active) return;
                const safeList = Array.isArray(list) ? list : [];
                // Put devices with preset CommandData at the top for easier binding
                const ordered = safeList.slice().sort((a, b) => {
                    const ca = Array.isArray(a.commands) ? a.commands.length : 0;
                    const cb = Array.isArray(b.commands) ? b.commands.length : 0;
                    if (ca > 0 && cb === 0) return -1;
                    if (ca === 0 && cb > 0) return 1;
                    return 0;
                });
                setCatalog(ordered);
                setLoadingCatalog(false);
            })
            .catch(() => {
                if (!active) return;
                setCatalog([]);
                setLoadingCatalog(false);
            });
        return () => {
            active = false;
        };
    }, [reloadTick]);

    const emitNext = (patch) => {
        if (!onChange) return;
        const merged = { ...cfg, ...patch };
        const nextCmds = Array.isArray(merged.commands) ? merged.commands : [];
        if (!merged.enabled && !merged.title && merged.requireConfirm !== false && nextCmds.length === 0) {
            onChange(null);
            return;
        }
        onChange(normalizeCommandControlConfig(merged));
    };

    const handleAddCommand = () => {
        if (commands.length >= 24) return;
        const nextId = `cc-${Date.now().toString(36)}-${commands.length + 1}`;
        emitNext({
            commands: [
                ...commands,
                {
                    id: nextId,
                    label: '',
                    group: '',
                    sourceHost: '',
                    deviceId: '',
                    deviceName: '',
                    commandLabel: '',
                    command: '',
                    tone: 'primary',
                },
            ],
        });
    };

    const handleUpdateCommand = (cmdId, patch) => {
        emitNext({
            commands: commands.map((item) => (item.id === cmdId ? { ...item, ...patch } : item)),
        });
    };

    const handleSelectDevice = (cmdId, nextDevId) => {
        const cleanId = String(nextDevId || '').trim();
        const foundDev = catalog.find((d) => String(d.id) === cleanId);
        const devCommands = foundDev && Array.isArray(foundDev.commands) ? foundDev.commands : [];
        const firstCmd = devCommands.length > 0 ? devCommands[0] : null;
        const current = commands.find((c) => c.id === cmdId);
        const shouldAutoLabel = !current || !current.label || current.label === `${current.deviceName} ${current.commandLabel}`.trim() || current.label === current.commandLabel;
        handleUpdateCommand(cmdId, {
            deviceId: cleanId,
            deviceName: foundDev ? foundDev.name : '',
            commandLabel: firstCmd ? firstCmd.label : '',
            command: firstCmd ? firstCmd.value : '',
            label: shouldAutoLabel
                ? (firstCmd ? `${foundDev ? foundDev.name : ''} ${firstCmd.label}`.trim() : '')
                : current.label,
        });
    };

    const handleSelectPresetCommand = (cmdId, nextVal) => {
        const current = commands.find((c) => c.id === cmdId);
        if (!current) return;
        const foundDev = catalog.find((d) => String(d.id) === String(current.deviceId));
        const devCommands = foundDev && Array.isArray(foundDev.commands) ? foundDev.commands : [];
        const matched = devCommands.find((c) => c.value === nextVal);
        const prevAuto = `${current.deviceName} ${current.commandLabel}`.trim();
        const shouldAutoLabel = !current.label || current.label === prevAuto || current.label === current.commandLabel;
        handleUpdateCommand(cmdId, {
            command: nextVal,
            commandLabel: matched ? matched.label : '',
            label: shouldAutoLabel
                ? (matched ? `${current.deviceName} ${matched.label}`.trim() : current.label)
                : current.label,
        });
    };

    const handleMoveCommand = (idx, delta) => {
        const target = idx + delta;
        if (target < 0 || target >= commands.length) return;
        const nextList = commands.slice();
        const [moved] = nextList.splice(idx, 1);
        nextList.splice(target, 0, moved);
        emitNext({ commands: nextList });
    };

    const handleRemoveCommand = (cmdId) => {
        emitNext({ commands: commands.filter((c) => c.id !== cmdId) });
    };

    return (
        <div className="mm3d-binding-section" data-testid="mm3d-command-control-editor">
            <div className="mm3d-binding-head">
                <span className="mm3d-binding-title">{t('microModule3D.commandControlSection')}</span>
            </div>

            <div className="mm3d-binding-hint">
                {t('microModule3D.commandControlHint')}
            </div>

            <label className="mm3d-check-row">
                <span>{t('microModule3D.commandControlEnable')}</span>
                <input
                    type="checkbox"
                    aria-label={t('microModule3D.commandControlEnable')}
                    data-testid="mm3d-command-control-enable"
                    checked={cfg.enabled}
                    onChange={(e) => emitNext({ enabled: e.target.checked })}
                />
            </label>

            {cfg.enabled && (
                <>
                    <label className="mm3d-check-row">
                        <span>{t('microModule3D.commandControlRequireConfirm')}</span>
                        <input
                            type="checkbox"
                            aria-label={t('microModule3D.commandControlRequireConfirm')}
                            checked={cfg.requireConfirm}
                            onChange={(e) => emitNext({ requireConfirm: e.target.checked })}
                        />
                    </label>

                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.commandControlTitleLabel')}</span>
                        <input
                            type="text"
                            className="mm3d-input is-compact"
                            placeholder={t('microModule3D.commandControlTitlePlaceholder')}
                            value={cfg.title || ''}
                            onChange={(e) => emitNext({ title: e.target.value })}
                        />
                    </label>

                    <div className="mm3d-thermal-sensors-box" data-testid="mm3d-command-control-list">
                        <div className="mm3d-metrics-toolbar">
                            <span className="mm3d-field-label">
                                {`${t('microModule3D.commandControlListTitle')} (${commands.length})`}
                            </span>
                            <div className="mm3d-binding-actions">
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={loadingCatalog}
                                    onClick={() => setReloadTick((n) => n + 1)}
                                >
                                    {t('microModule3D.commandControlRefresh')}
                                </button>
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={commands.length >= 24}
                                    data-testid="mm3d-command-control-add"
                                    onClick={handleAddCommand}
                                >
                                    {t('microModule3D.commandControlAdd')}
                                </button>
                            </div>
                        </div>

                        {commands.length === 0 ? (
                            <div className="mm3d-binding-hint">
                                {t('microModule3D.commandControlEmpty')}
                            </div>
                        ) : (
                            <div className="mm3d-thermal-sensor-list">
                                {commands.map((item, idx) => {
                                    const foundDev = catalog.find((d) => String(d.id) === String(item.deviceId));
                                    const devCommands = foundDev && Array.isArray(foundDev.commands) ? foundDev.commands : [];
                                    const presetMatches = item.command && devCommands.some((c) => c.value === item.command);
                                    return (
                                        <div key={item.id} className="mm3d-thermal-sensor-card" data-testid={`mm3d-cmd-item-${idx}`}>
                                            <div className="mm3d-thermal-sensor-head">
                                                <input
                                                    type="text"
                                                    className="mm3d-input is-compact"
                                                    placeholder={t('microModule3D.commandControlLabelPlaceholder')}
                                                    value={item.label || ''}
                                                    onChange={(e) => handleUpdateCommand(item.id, { label: e.target.value })}
                                                />
                                                <div className="mm3d-binding-actions">
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn"
                                                        disabled={idx === 0}
                                                        aria-label="Move up"
                                                        onClick={() => handleMoveCommand(idx, -1)}
                                                    >
                                                        {'\u2191'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn"
                                                        disabled={idx === commands.length - 1}
                                                        aria-label="Move down"
                                                        onClick={() => handleMoveCommand(idx, 1)}
                                                    >
                                                        {'\u2193'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn is-clear"
                                                        onClick={() => handleRemoveCommand(item.id)}
                                                    >
                                                        {t('microModule3D.thermalSensorRemove')}
                                                    </button>
                                                </div>
                                            </div>

                                            <select
                                                className="mm3d-select is-compact"
                                                aria-label={t('microModule3D.commandControlDevice')}
                                                value={item.deviceId || ''}
                                                onChange={(e) => handleSelectDevice(item.id, e.target.value)}
                                            >
                                                <option value="">{t('microModule3D.commandControlDevicePlaceholder')}</option>
                                                {item.deviceId && !foundDev && (
                                                    <option value={item.deviceId}>{item.deviceName || item.deviceId}</option>
                                                )}
                                                {catalog.map((dev) => {
                                                    const cnt = Array.isArray(dev.commands) ? dev.commands.length : 0;
                                                    return (
                                                        <option key={dev.id} value={dev.id}>
                                                            {cnt > 0
                                                                ? `${dev.name} (${t('microModule3D.commandControlCmdCountTag').replace('{count}', String(cnt))})`
                                                                : dev.name}
                                                        </option>
                                                    );
                                                })}
                                            </select>

                                            {devCommands.length > 0 && (
                                                <select
                                                    className="mm3d-select is-compact"
                                                    aria-label={t('microModule3D.commandControlCmd')}
                                                    value={presetMatches ? item.command : ''}
                                                    disabled={!item.deviceId}
                                                    onChange={(e) => {
                                                        if (e.target.value) {
                                                            handleSelectPresetCommand(item.id, e.target.value);
                                                        }
                                                    }}
                                                >
                                                    <option value="">{t('microModule3D.commandControlCmdPlaceholder')}</option>
                                                    {devCommands.map((cmd, cIdx) => (
                                                        <option key={`${cmd.value}-${cIdx}`} value={cmd.value}>
                                                            {cmd.label}
                                                        </option>
                                                    ))}
                                                </select>
                                            )}

                                            <input
                                                type="text"
                                                className="mm3d-input is-compact"
                                                placeholder={t('microModule3D.commandControlRawCmdPlaceholder')}
                                                value={item.command || ''}
                                                onChange={(e) => handleUpdateCommand(item.id, { command: e.target.value })}
                                            />

                                            <div className="mm3d-field-row-2">
                                                <input
                                                    type="text"
                                                    className="mm3d-input is-compact"
                                                    placeholder={t('microModule3D.commandControlGroupPlaceholder')}
                                                    value={item.group || ''}
                                                    onChange={(e) => handleUpdateCommand(item.id, { group: e.target.value })}
                                                />
                                                <select
                                                    className="mm3d-select is-compact"
                                                    value={item.tone || 'primary'}
                                                    onChange={(e) => handleUpdateCommand(item.id, { tone: e.target.value })}
                                                >
                                                    {COMMAND_CONTROL_TONES.map((toneKey) => (
                                                        <option key={toneKey} value={toneKey}>
                                                            {t(`microModule3D.commandControlTone_${toneKey}`)}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}

/**
 * Video Monitor Channel Binding Editor for 3D Editor "Video Monitor" tab.
 * Fetches camera channels from the existing DCIM video API (18080) and binds them for preview playback.
 */
export function VideoMonitorEditor({ value, onChange }) {
    const cfg = useMemo(() => normalizeVideoMonitorConfig(value), [value]);
    const channels = useMemo(() => (Array.isArray(cfg.channels) ? cfg.channels : []), [cfg.channels]);

    const [videoOptions, setVideoOptions] = useState([]);
    const [loadingChannels, setLoadingChannels] = useState(false);
    const [loadedOnce, setLoadedOnce] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        if (!cfg.enabled && channels.length === 0) return undefined;
        let active = true;
        setLoadingChannels(true);
        fetchMicroModuleVideoChannels()
            .then((list) => {
                if (!active) return;
                setVideoOptions(Array.isArray(list) ? list : []);
                setLoadingChannels(false);
                setLoadedOnce(true);
            })
            .catch(() => {
                if (!active) return;
                setVideoOptions([]);
                setLoadingChannels(false);
                setLoadedOnce(true);
            });
        return () => {
            active = false;
        };
    }, [cfg.enabled, channels.length, reloadTick]);

    const emitNext = (patch) => {
        if (!onChange) return;
        const merged = { ...cfg, ...patch };
        const nextChannels = Array.isArray(merged.channels) ? merged.channels : [];
        if (!merged.enabled && !merged.title && nextChannels.length === 0) {
            onChange(null);
            return;
        }
        onChange(normalizeVideoMonitorConfig(merged));
    };

    const handleAddChannel = () => {
        if (channels.length >= 16) return;
        const usedIds = new Set(channels.map((c) => c.channelId).filter(Boolean));
        const firstUnused = videoOptions.find((opt) => opt && opt.value && !usedIds.has(opt.value));
        const nextId = `vc-${Date.now().toString(36)}-${channels.length + 1}`;
        emitNext({
            channels: [
                ...channels,
                {
                    id: nextId,
                    channelId: firstUnused ? firstUnused.value : '',
                    label: firstUnused ? firstUnused.label : '',
                },
            ],
        });
    };

    const handleUpdateChannel = (itemId, patch) => {
        emitNext({
            channels: channels.map((c) => (c.id === itemId ? { ...c, ...patch } : c)),
        });
    };

    const handleSelectChannelOption = (itemId, nextChannelId) => {
        const current = channels.find((c) => c.id === itemId);
        const matched = videoOptions.find((opt) => opt.value === nextChannelId);
        const prevOpt = current ? videoOptions.find((opt) => opt.value === current.channelId) : null;
        const shouldAutoLabel = !current || !current.label || (prevOpt && current.label === prevOpt.label);
        handleUpdateChannel(itemId, {
            channelId: nextChannelId,
            label: shouldAutoLabel ? (matched ? matched.label : '') : current.label,
        });
    };

    const handleMoveChannel = (idx, delta) => {
        const target = idx + delta;
        if (target < 0 || target >= channels.length) return;
        const nextList = channels.slice();
        const [moved] = nextList.splice(idx, 1);
        nextList.splice(target, 0, moved);
        emitNext({ channels: nextList });
    };

    const handleRemoveChannel = (itemId) => {
        emitNext({ channels: channels.filter((c) => c.id !== itemId) });
    };

    return (
        <div className="mm3d-binding-section" data-testid="mm3d-video-monitor-editor">
            <div className="mm3d-binding-head">
                <span className="mm3d-binding-title">{t('microModule3D.videoMonitorSection')}</span>
            </div>

            <div className="mm3d-binding-hint">
                {t('microModule3D.videoMonitorHint')}
            </div>

            <label className="mm3d-check-row">
                <span>{t('microModule3D.videoMonitorEnable')}</span>
                <input
                    type="checkbox"
                    aria-label={t('microModule3D.videoMonitorEnable')}
                    data-testid="mm3d-video-monitor-enable"
                    checked={cfg.enabled}
                    onChange={(e) => emitNext({ enabled: e.target.checked })}
                />
            </label>

            {cfg.enabled && (
                <>
                    <label className="mm3d-field">
                        <span className="mm3d-field-label">{t('microModule3D.videoMonitorTitleLabel')}</span>
                        <input
                            type="text"
                            className="mm3d-input is-compact"
                            placeholder={t('microModule3D.videoMonitorTitlePlaceholder')}
                            value={cfg.title || ''}
                            onChange={(e) => emitNext({ title: e.target.value })}
                        />
                    </label>

                    <div className="mm3d-thermal-sensors-box" data-testid="mm3d-video-monitor-list">
                        <div className="mm3d-metrics-toolbar">
                            <span className="mm3d-field-label">
                                {`${t('microModule3D.videoMonitorListTitle')} (${channels.length})`}
                            </span>
                            <div className="mm3d-binding-actions">
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={loadingChannels}
                                    onClick={() => setReloadTick((n) => n + 1)}
                                >
                                    {t('microModule3D.videoMonitorRefresh')}
                                </button>
                                <button
                                    type="button"
                                    className="mm3d-mini-btn"
                                    disabled={channels.length >= 16}
                                    data-testid="mm3d-video-monitor-add"
                                    onClick={handleAddChannel}
                                >
                                    {t('microModule3D.videoMonitorAdd')}
                                </button>
                            </div>
                        </div>

                        {loadingChannels && (
                            <div className="mm3d-binding-hint" role="status">
                                {t('microModule3D.videoMonitorLoading')}
                            </div>
                        )}
                        {!loadingChannels && loadedOnce && videoOptions.length === 0 && (
                            <div className="mm3d-binding-hint">
                                {t('microModule3D.videoMonitorLoadEmpty')}
                            </div>
                        )}

                        {channels.length === 0 ? (
                            <div className="mm3d-binding-hint">
                                {t('microModule3D.videoMonitorEmpty')}
                            </div>
                        ) : (
                            <div className="mm3d-thermal-sensor-list">
                                {channels.map((item, idx) => {
                                    const hasInOptions = item.channelId && videoOptions.some((o) => o.value === item.channelId);
                                    return (
                                        <div key={item.id} className="mm3d-thermal-sensor-card" data-testid={`mm3d-video-item-${idx}`}>
                                            <div className="mm3d-thermal-sensor-head">
                                                <input
                                                    type="text"
                                                    className="mm3d-input is-compact"
                                                    placeholder={t('microModule3D.videoMonitorChannelLabelPlaceholder')}
                                                    value={item.label || ''}
                                                    onChange={(e) => handleUpdateChannel(item.id, { label: e.target.value })}
                                                />
                                                <div className="mm3d-binding-actions">
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn"
                                                        disabled={idx === 0}
                                                        aria-label="Move up"
                                                        onClick={() => handleMoveChannel(idx, -1)}
                                                    >
                                                        {'\u2191'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn"
                                                        disabled={idx === channels.length - 1}
                                                        aria-label="Move down"
                                                        onClick={() => handleMoveChannel(idx, 1)}
                                                    >
                                                        {'\u2193'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="mm3d-mini-btn is-clear"
                                                        onClick={() => handleRemoveChannel(item.id)}
                                                    >
                                                        {t('microModule3D.thermalSensorRemove')}
                                                    </button>
                                                </div>
                                            </div>

                                            <select
                                                className="mm3d-select is-compact"
                                                aria-label={t('microModule3D.videoMonitorChannelSelect')}
                                                value={hasInOptions ? item.channelId : ''}
                                                onChange={(e) => {
                                                    if (e.target.value) {
                                                        handleSelectChannelOption(item.id, e.target.value);
                                                    }
                                                }}
                                            >
                                                <option value="">{t('microModule3D.videoMonitorChannelPlaceholder')}</option>
                                                {videoOptions.map((opt) => (
                                                    <option key={opt.value} value={opt.value}>
                                                        {opt.label}
                                                    </option>
                                                ))}
                                            </select>

                                            <input
                                                type="text"
                                                className="mm3d-input is-compact"
                                                placeholder={t('microModule3D.videoMonitorChannelIdPlaceholder')}
                                                value={item.channelId || ''}
                                                onChange={(e) => handleUpdateChannel(item.id, { channelId: e.target.value })}
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}


