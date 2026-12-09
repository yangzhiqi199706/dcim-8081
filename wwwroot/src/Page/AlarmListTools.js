import React from 'react';
import { t } from '../i18n';
import { normalizeAlarmListTools, alarmListToolsStyle } from './alarmListQuery';
import './AlarmListTools.css';

const label = key => t('alarmListTools.' + key);
const stop = event => event.stopPropagation();

export function AlarmListToolsEditor({ value, onChange }) {
    const settings = normalizeAlarmListTools(value);
    return <div className="alarm-playback-editor">
        {['quickFilter', 'severeFirst', 'compactCard', 'showCountBadge'].map(key => <div className="attrBox" key={key}>
            <label>{label(key)}</label><button type="button" role="switch" aria-label={label(key)} aria-checked={Boolean(settings[key])}
                className="alarm-playback-switch" onClick={() => onChange(normalizeAlarmListTools({ ...settings, [key]: !settings[key] }))}>
                <span aria-hidden="true" /><span>{t(settings[key] ? 'alarmListPlayback.on' : 'alarmListPlayback.off')}</span>
            </button>
        </div>)}
        <div className="attrBox"><label htmlFor="alarm-empty-normal-text">{label('emptyNormalText')}</label>
            <input id="alarm-empty-normal-text" type="text" aria-label={label('emptyNormalText')}
                value={settings.emptyNormalText || ''}
                placeholder={label('emptyNormalDefault')}
                onChange={event => onChange(normalizeAlarmListTools({ ...settings, emptyNormalText: event.target.value }))} />
        </div>
        <div className="attrBox"><label htmlFor="alarm-tools-background">{label('backgroundColor')}</label>
            <input id="alarm-tools-background" type="color" aria-label={label('backgroundColor')}
                value={settings.backgroundColor || '#102535'}
                onChange={event => onChange({ ...settings, backgroundColor: event.target.value })} />
        </div>
        <p className="alarm-list-scope-hint">{label('hint')}</p>
    </div>;
}

export default function AlarmListTools({ filters, onChange, count, appearance }) {
    return <div className="alarm-list-tools" style={alarmListToolsStyle(appearance)} role="group" aria-label={label('title')} onClick={stop} onDoubleClick={stop}
        onKeyDown={stop} onMouseDown={stop} onTouchStart={stop}>
        <input type="search" value={filters.query} aria-label={t('alarmDetails.search')} placeholder={t('alarmDetails.search')}
            onChange={event => onChange({ query: event.target.value })} />
        <select aria-label={t('alarmDetails.levelName')} value={filters.level} onChange={event => onChange({ level: event.target.value })}>
            <option value="">{t('alarmDetails.allLevels')}</option>
            {['5', '4', '3', '2', '1'].map(level => <option key={level} value={level}>{t('auto.k060' + (Number(level) + 1))}</option>)}
        </select>
        <button type="button" className="alarm-list-clear" disabled={!filters.query && !filters.level}
            onClick={() => onChange({ query: '', level: '' })}>{label('clear')}</button>
        <button type="button" className="alarm-list-severe-first" aria-pressed={filters.severeFirst}
            onClick={() => onChange({ severeFirst: !filters.severeFirst })}>{label('severeFirst')}</button>
        <span className="alarm-list-match-count" aria-live="polite">{t('alarmDetails.matching').replace('{count}', String(count))}</span>
    </div>;
}
