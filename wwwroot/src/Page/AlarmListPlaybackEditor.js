import React from 'react';
import { t } from '../i18n';
import { normalizeAlarmListPlayback } from './alarmListPlayback';
import './AlarmListPlayback.css';

export default function AlarmListPlaybackEditor({ value, onChange }) {
    const settings = normalizeAlarmListPlayback(value);
    const toggle = field => <button type="button" role="switch" aria-label={t('alarmListPlayback.' + field)}
        aria-checked={settings[field]} disabled={field !== 'enabled' && !settings.enabled}
        className="alarm-playback-switch" onClick={() => onChange({ ...settings, [field]: !settings[field] })}>
        <span aria-hidden="true" /><span>{t(settings[field] ? 'alarmListPlayback.on' : 'alarmListPlayback.off')}</span>
    </button>;
    return <div className="alarm-playback-editor">
        <div className="attrBox"><label>{t('alarmListPlayback.enabled')}</label>{toggle('enabled')}</div>
        <div className="attrBox"><label htmlFor="alarm-playback-interval">{t('alarmListPlayback.interval')}</label>
            <input id="alarm-playback-interval" type="number" aria-label={t('alarmListPlayback.interval')}
                min="1" max="60" step="1" disabled={!settings.enabled} value={settings.intervalSeconds}
                onChange={event => onChange(normalizeAlarmListPlayback({ ...settings, intervalSeconds: event.target.value }))} />
        </div>
        <div className="attrBox"><label>{t('alarmListPlayback.pauseOnHover')}</label>{toggle('pauseOnHover')}</div>
        <p className="alarm-list-scope-hint">{t('alarmListPlayback.hint')}</p>
    </div>;
}
