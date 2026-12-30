import React from 'react';
import { Switch } from 'antd';
import { t } from '../i18n';

export default function DepthStyleSwitch({ enabled, onChange }) {
    const id = React.useId();
    const label = t('chart.depthStyle');
    return (
        <div className="attrBox">
            <label htmlFor={id}>{label}</label>
            <Switch id={id} className="depth-style-switch" aria-label={label} data-attrcode="depthStyle" checked={enabled}
                checkedChildren={t('chart.depthOn')} unCheckedChildren={t('chart.depthOff')}
                onChange={checked => { if (checked !== enabled) onChange(checked); }} />
        </div>
    );
}
