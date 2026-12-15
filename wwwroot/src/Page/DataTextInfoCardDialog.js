import React, { useEffect, useState } from 'react';
import { Modal } from 'antd';
import httpsend from '../Assets/httpsend';
import { t } from '../i18n';
import DataDetailsHistoryDialog from './DataDetailsHistoryDialog';
import { readDetailView } from './dataDetailsView';
import './DataDetails.css';
import { popupAppearanceProps } from './popupAppearance';

export default function DataTextInfoCardDialog({ target, onClose, backgroundColor }) {
    const appearance = popupAppearanceProps(backgroundColor);
    const targetKey = JSON.stringify(target);
    const [state, setState] = useState({ key: '', target: null });
    const [view] = useState(() => readDetailView().value);
    useEffect(() => {
        let active = true;
        const parameter = JSON.parse(targetKey);
        const custom = parameter.kind === 'custom';
        // Optional catalog metadata improves names and units for legacy bindings.
        httpsend.getDataFrom(parameter.sourceHost, custom ? 'GetParamListKey' : 'GetDeviceListKey', { ComboBox: 'all' }).then(response => {
            const records = response && Array.isArray(response.data) ? response.data : [];
            const record = records.find(item => String(item.id) === (custom ? parameter.paramId : parameter.deviceId));
            if (record) {
                if (custom) { parameter.name = record.ParamName || parameter.name; parameter.unit = record.Unit || record.ParamUnit || parameter.unit; }
                else parameter.deviceName = record.DeviceName || parameter.deviceName;
            }
        }).catch(() => {}).then(() => { if (active) setState({ key: targetKey, target: parameter }); });
        return () => { active = false; };
    }, [targetKey]);
    if (state.key === targetKey && state.target) return <DataDetailsHistoryDialog target={state.target} view={view} backgroundColor={backgroundColor} onClose={onClose} />;
    return <Modal open centered title={t('dataText.infoCard')} footer={null} onCancel={onClose} zIndex={2100}
        className={'data-details-dialog ' + appearance.className} style={appearance.style} wrapClassName="data-details-wrap">
        <div role="status" className="data-details-empty">{t('dataDetails.history.loading')}</div>
    </Modal>;
}
