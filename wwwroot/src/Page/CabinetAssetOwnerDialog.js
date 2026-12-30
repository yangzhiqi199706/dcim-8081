import React, { useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import { cabinetId } from './cabinetAssets';
import { loadOperationPeople } from './cabinetAssetOperations';
import { loadCabinetOwnerContext, validateOwnerFields, submitCabinetAssetOwner } from './cabinetAssetOwner';
import { popupAppearanceProps } from './popupAppearance';

const text = key => t('cabinetAssets.' + key);
const errorKey = error => error && /^cabinetAssets\.(authRequired|operation\w+|owner\w+|loadFailed)$/.test(error.message)
    ? error.message
    : 'cabinetAssets.operationFailed';
const display = value => value === null || value === undefined || value === '' ? '\u2014' : value;

export default function CabinetAssetOwnerDialog({
    cabinetId: cabinet,
    asset,
    focusField = 'DeptId',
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
    const [fields, setFields] = useState({ DeptId: '', EmpId: '' });

    const submitting = useRef(false);
    const mounted = useRef(true);
    const initialEmpRef = useRef('');
    const deptSelectRef = useRef(null);
    const empSelectRef = useRef(null);
    const focusedRef = useRef(false);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    useEffect(() => {
        let active = true;
        focusedRef.current = false;
        setLoading(true);
        setError('');
        setLocked(false);
        setContext(null);
        setPeople([]);
        setFields({ DeptId: '', EmpId: '' });
        initialEmpRef.current = '';

        loadCabinetOwnerContext(cabinet, asset.id).then(value => {
            if (!active) return;
            initialEmpRef.current = value.currentEmpId || '';
            setContext(value);
            setFields({ DeptId: value.currentDeptId || '', EmpId: value.currentEmpId || '' });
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

    useEffect(() => {
        if (loading || !context || focusedRef.current) return;
        if (focusField === 'EmpId' && fields.DeptId && peopleLoading) return;
        const target = focusField === 'EmpId' && fields.DeptId ? empSelectRef.current : deptSelectRef.current;
        if (target && typeof target.focus === 'function') {
            target.focus();
            focusedRef.current = true;
        }
    }, [loading, context, focusField, fields.DeptId, peopleLoading]);

    const handleChange = key => event => {
        const value = event.target.value;
        setFields(previous => ({
            ...previous,
            [key]: value,
            ...(key === 'DeptId' ? { EmpId: '' } : {}),
        }));
        setError('');
    };

    const submit = async () => {
        if (submitting.current || !enabled || !context || locked || peopleLoading) return;
        try {
            validateOwnerFields(fields);
            if (!context.departments.some(row => cabinetId(row.id) === fields.DeptId)
                || !people.some(row => cabinetId(row.id) === fields.EmpId)) {
                throw new Error('cabinetAssets.operationRequired');
            }
        } catch (err) {
            setError(errorKey(err));
            return;
        }

        submitting.current = true;
        setBusy(true);
        setError('');
        try {
            await submitCabinetAssetOwner(context, fields);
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
    const unchanged = Boolean(
        context
        && fields.EmpId
        && fields.EmpId === context.currentEmpId
        && fields.EmpId === context.assetEmpId
        && (!context.groundingId || fields.EmpId === context.groundingEmpId)
    );

    return <Modal
        open
        centered
        title={`${text('ownerEditTitle')} \u00b7 ${asset.name || asset.id}`}
        width={620}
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
            <p className="ca-hint">{text('ownerEditHint')}</p>
            {loading && <p role="status">{text('loading')}</p>}
            {context && <p className="ca-operation-identity">
                {context.name} {'\u00b7'} {context.number || context.assetId} {'\u00b7'} {text('detail_DeptName')}: {display(context.currentDeptName)} {'\u00b7'} {text('detail_PersonName')}: {display(context.currentPersonName)}
            </p>}
            {error && <p role="alert" className="ca-warning">{t(error)}</p>}
            {!enabled && <p role="alert" className="ca-warning">{text('operationRefreshHint')}</p>}
            {!loading && !context && <button type="button" onClick={() => setRetry(n => n + 1)}>{text('refresh')}</button>}
            {context && <div className="ca-operation-fields">
                <label className="ca-operation-field">
                    <span>{text('operationDepartment')} *</span>
                    <select
                        ref={deptSelectRef}
                        aria-label={text('operationDepartment')}
                        value={fields.DeptId}
                        onChange={handleChange('DeptId')}
                        disabled={busy || locked}
                    >
                        <option value="">{text('operationChoose')}</option>
                        {context.departments.filter(row => cabinetId(row.id)).map(row => (
                            <option key={row.id} value={String(row.id)}>{row.DeptName || row.id}</option>
                        ))}
                    </select>
                </label>
                <label className="ca-operation-field">
                    <span>{text('operationPerson')} *</span>
                    <select
                        ref={empSelectRef}
                        aria-label={text('operationPerson')}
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
            </div>}
            <div className="ca-operation-buttons">
                <button type="button" onClick={close} disabled={busy}>{text('operationCancel')}</button>
                <button
                    type="button"
                    className="ca-operation-primary"
                    disabled={!context || loading || busy || locked || !enabled || peopleLoading || !fields.DeptId || !fields.EmpId || unchanged}
                    onClick={submit}
                >
                    {text(busy ? 'operationSubmitting' : 'ownerSave')}
                </button>
            </div>
        </div>
    </Modal>;
}
