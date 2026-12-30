import React, { useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import { cabinetId } from './cabinetAssets';
import { loadOperationPeople } from './cabinetAssetOperations';
import {
    loadCabinetAssetEditContext,
    normalizeEditValues,
    diffAssetEditFields,
    submitCabinetAssetEdit,
} from './cabinetAssetEdit';
import { popupAppearanceProps } from './popupAppearance';

const text = key => t('cabinetAssets.' + key);
const errorKey = error => error && /^cabinetAssets\.(authRequired|operation\w+|owner\w+|edit\w+|loadFailed)$/.test(error.message)
    ? error.message
    : 'cabinetAssets.operationFailed';

const maintenanceOptionLabel = row => {
    const name = row.MaintenanceName || row.id;
    return row.endDate ? `${name} (${row.endDate})` : name;
};

export default function CabinetAssetEditDialog({
    cabinetId: cabinet,
    asset,
    enabled,
    onClose,
    onSuccess,
    backgroundColor,
}) {
    const [context, setContext] = useState(null);
    const [people, setPeople] = useState([]);
    const [peopleLoading, setPeopleLoading] = useState(false);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [locked, setLocked] = useState(false);
    const [retry, setRetry] = useState(0);
    const [fields, setFields] = useState({
        AssetsNumber: '',
        AssetsDescribe: '',
        BuyTime: '',
        DeptId: '',
        EmpId: '',
        SupplierId: '',
        RentId: '',
        MaintenanceId: '',
        ip: '',
        SerialNumber: '',
    });

    const submitting = useRef(false);
    const mounted = useRef(true);
    const initialEmpRef = useRef('');

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');
        setLocked(false);
        setContext(null);
        setPeople([]);
        initialEmpRef.current = '';

        loadCabinetAssetEditContext(cabinet, asset.id).then(value => {
            if (!active) return;
            initialEmpRef.current = value.initial.EmpId || '';
            setContext(value);
            setFields({
                AssetsNumber: value.initial.AssetsNumber || '',
                AssetsDescribe: value.initial.AssetsDescribe || '',
                BuyTime: value.initial.BuyTime || '',
                DeptId: value.initial.DeptId || '',
                EmpId: value.initial.EmpId || '',
                SupplierId: value.initial.SupplierId || '',
                RentId: value.initial.RentId || '',
                MaintenanceId: value.initial.MaintenanceId || '',
                ip: value.initial.ip || '',
                SerialNumber: value.initial.SerialNumber || '',
            });
            setLoading(false);
        }).catch(err => {
            if (!active) return;
            setContext(null);
            setError(errorKey(err));
            setLoading(false);
        });
        return () => { active = false; };
    }, [cabinet, asset.id, retry]);

    useEffect(() => {
        let active = true;
        setPeople([]);
        if (!fields.DeptId) {
            setPeopleLoading(false);
            return undefined;
        }
        const presetEmp = initialEmpRef.current;
        initialEmpRef.current = '';
        setPeopleLoading(true);
        loadOperationPeople(fields.DeptId).then(rows => {
            if (!active) return;
            setPeople(rows);
            setFields(previous => {
                if (presetEmp && rows.some(row => cabinetId(row.id) === presetEmp)) {
                    return { ...previous, EmpId: presetEmp };
                }
                if (previous.EmpId && rows.some(row => cabinetId(row.id) === previous.EmpId)) {
                    return previous;
                }
                return { ...previous, EmpId: '' };
            });
            setPeopleLoading(false);
        }).catch(err => {
            if (!active) return;
            setPeopleLoading(false);
            setError(errorKey(err));
        });
        return () => { active = false; };
    }, [fields.DeptId]);

    const handleChange = key => event => {
        const value = event.target.value;
        setFields(previous => ({
            ...previous,
            [key]: value,
            ...(key === 'DeptId' ? { EmpId: '' } : {}),
        }));
        setError('');
    };

    let hasChanges = false;
    let validForSubmit = false;
    if (context) {
        try {
            const normalized = normalizeEditValues(fields, context);
            const diff = diffAssetEditFields(normalized, context);
            hasChanges = diff.hasChanges;
            validForSubmit = hasChanges && (!normalized.DeptId || (Boolean(normalized.EmpId) && people.some(row => cabinetId(row.id) === normalized.EmpId)));
        } catch (err) {
            validForSubmit = false;
        }
    }

    const submit = async () => {
        if (submitting.current || !enabled || !context || locked || peopleLoading) return;
        try {
            const normalized = normalizeEditValues(fields, context);
            if (normalized.DeptId && !people.some(row => cabinetId(row.id) === normalized.EmpId)) {
                throw new Error('cabinetAssets.operationRequired');
            }
            const diff = diffAssetEditFields(normalized, context);
            if (!diff.hasChanges) {
                throw new Error('cabinetAssets.editUnchanged');
            }
        } catch (err) {
            setError(errorKey(err));
            return;
        }

        submitting.current = true;
        setBusy(true);
        setError('');
        try {
            await submitCabinetAssetEdit(context, fields);
            if (mounted.current) onSuccess();
        } catch (err) {
            if (mounted.current) {
                const key = errorKey(err);
                setError(key);
                if (['cabinetAssets.operationUncertain', 'cabinetAssets.operationChanged', 'cabinetAssets.operationUnavailable', 'cabinetAssets.authRequired'].includes(key)) {
                    setLocked(true);
                }
            }
        } finally {
            submitting.current = false;
            if (mounted.current) setBusy(false);
        }
    };

    const close = () => {
        if (!submitting.current) onClose();
    };

    const appearance = popupAppearanceProps(backgroundColor);

    return <Modal
        open
        centered
        title={`${text('editAssetTitle')} \u00b7 ${asset.name || asset.id}`}
        width={720}
        footer={null}
        onCancel={close}
        closable={!busy}
        keyboard={!busy}
        maskClosable={false}
        zIndex={2300}
        className={`cabinet-assets-modal ${appearance.className}`}
        style={appearance.style}
    >
        <div className="ca-operation" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}>
            <p className="ca-hint">{text('editAssetHint')}</p>
            {loading && <p role="status">{text('loading')}</p>}
            {context && <p className="ca-operation-identity">
                {context.name} {'\u00b7'} {context.number || context.assetId} {'\u00b7'} {context.positions.join(', ')} U
            </p>}
            {error && <p role="alert" className="ca-warning">{t(error)}</p>}
            {!enabled && <p role="alert" className="ca-warning">{text('operationRefreshHint')}</p>}
            {!loading && !context && <button type="button" onClick={() => setRetry(n => n + 1)}>{text('refresh')}</button>}
            {context && <div className="ca-operation-fields">
                <label className="ca-operation-field">
                    <span>{text('detail_AssetsNumber')}</span>
                    <input
                        aria-label={text('detail_AssetsNumber')}
                        maxLength={200}
                        value={fields.AssetsNumber}
                        onChange={handleChange('AssetsNumber')}
                        disabled={busy || locked}
                    />
                </label>
                <label className="ca-operation-field">
                    <span>{text('detail_AssetsDescribe')}</span>
                    <input
                        aria-label={text('detail_AssetsDescribe')}
                        maxLength={500}
                        value={fields.AssetsDescribe}
                        onChange={handleChange('AssetsDescribe')}
                        disabled={busy || locked}
                    />
                </label>
                <label className="ca-operation-field">
                    <span>{text('detail_DeptName')}</span>
                    <select
                        aria-label={text('detail_DeptName')}
                        value={fields.DeptId}
                        onChange={handleChange('DeptId')}
                        disabled={busy || locked}
                    >
                        <option value="">{text('operationChoose')}</option>
                        {context.choices.departments.filter(row => cabinetId(row.id)).map(row => (
                            <option key={row.id} value={String(row.id)}>{row.DeptName || row.id}</option>
                        ))}
                    </select>
                </label>
                <label className="ca-operation-field">
                    <span>{text('detail_PersonName')}</span>
                    <select
                        aria-label={text('detail_PersonName')}
                        value={fields.EmpId}
                        onChange={handleChange('EmpId')}
                        disabled={busy || locked || peopleLoading || !fields.DeptId}
                    >
                        <option value="">{text(peopleLoading ? 'loading' : 'operationChoose')}</option>
                        {people.filter(row => cabinetId(row.id)).map(row => (
                            <option key={row.id} value={String(row.id)}>{row.PersonName || row.id}</option>
                        ))}
                    </select>
                </label>
                <label className="ca-operation-field">
                    <span>{text('detail_BuyTime')}</span>
                    <input
                        type="date"
                        aria-label={text('detail_BuyTime')}
                        value={fields.BuyTime}
                        onChange={handleChange('BuyTime')}
                        disabled={busy || locked}
                    />
                </label>
                <label className="ca-operation-field">
                    <span>{text('detail_SupplierName')}</span>
                    <select
                        aria-label={text('detail_SupplierName')}
                        value={fields.SupplierId}
                        onChange={handleChange('SupplierId')}
                        disabled={busy || locked}
                    >
                        <option value="">{text('editNone')}</option>
                        {context.choices.suppliers.filter(row => cabinetId(row.id)).map(row => (
                            <option key={row.id} value={String(row.id)}>{row.SupplierName || row.id}</option>
                        ))}
                    </select>
                </label>
                <label className="ca-operation-field">
                    <span>{text('detail_TenantName')}</span>
                    <select
                        aria-label={text('detail_TenantName')}
                        value={fields.RentId}
                        onChange={handleChange('RentId')}
                        disabled={busy || locked}
                    >
                        <option value="">{text('editNone')}</option>
                        {context.choices.tenants.filter(row => cabinetId(row.id)).map(row => (
                            <option key={row.id} value={String(row.id)}>{row.TenantName || row.id}</option>
                        ))}
                    </select>
                </label>
                <label className="ca-operation-field">
                    <span>{text('editMaintenance')}</span>
                    <select
                        aria-label={text('editMaintenance')}
                        value={fields.MaintenanceId}
                        onChange={handleChange('MaintenanceId')}
                        disabled={busy || locked}
                    >
                        <option value="">{text('editNone')}</option>
                        {context.choices.maintenances.filter(row => cabinetId(row.id)).map(row => (
                            <option key={row.id} value={String(row.id)}>{maintenanceOptionLabel(row)}</option>
                        ))}
                    </select>
                </label>
                {context.hasIpField && <label className="ca-operation-field">
                    <span>{text('detail_ip')}</span>
                    <input
                        aria-label={text('detail_ip')}
                        maxLength={100}
                        value={fields.ip}
                        onChange={handleChange('ip')}
                        disabled={busy || locked}
                    />
                </label>}
                {context.hasSerialField && <label className="ca-operation-field">
                    <span>{text('detail_serial')}</span>
                    <input
                        aria-label={text('detail_serial')}
                        maxLength={200}
                        value={fields.SerialNumber}
                        onChange={handleChange('SerialNumber')}
                        disabled={busy || locked}
                    />
                </label>}
            </div>}
            <div className="ca-operation-buttons">
                <button type="button" onClick={close} disabled={busy}>{text('operationCancel')}</button>
                <button
                    type="button"
                    className="ca-operation-primary"
                    disabled={!context || loading || busy || locked || !enabled || peopleLoading || !validForSubmit}
                    onClick={submit}
                >
                    {text(busy ? 'operationSubmitting' : 'ownerSave')}
                </button>
            </div>
        </div>
    </Modal>;
}
