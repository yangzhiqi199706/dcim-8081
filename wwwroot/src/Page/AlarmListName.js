import React from 'react';
import { t } from '../i18n';

export const separateDeviceColumn = width => Number(width) >= 560;

export function AlarmNameHeaders({ separate }) {
    return separate ? <><th>{t('preview.alarmDeviceName')}</th><th>{t('preview.alarmEvent')}</th></>
        : <th>{t('preview.alarmDeviceEvent')}</th>;
}

export function AlarmNameCells({ separate, device, event }) {
    return separate ? <>
        <td title={device}><span className="alarm-list-device">{device || '-'}</span></td>
        <td title={event}><span className="alarm-list-event">{event}</span></td>
    </> : <td><AlarmListName device={device} event={event} /></td>;
}

export default function AlarmListName({ device, event }) {
    return <span className="alarm-list-name" title={[device, event].filter(Boolean).join(' · ')}>
        {device && <span className="alarm-list-device">{device}</span>}
        <span className="alarm-list-event">{event}</span>
    </span>;
}
