import React, { useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import { cabinetId } from './cabinetAssets';
import { loadCabinetOperationContext, loadOperationChoices, loadOperationPeople, validateOperationFields, submitCabinetAssetOperation } from './cabinetAssetOperations';
import { popupAppearanceProps } from './popupAppearance';

const text = key => t('cabinetAssets.' + key);
const errorKey = error => error && /^cabinetAssets\.(authRequired|operation\w+|loadFailed)$/.test(error.message) ? error.message : 'cabinetAssets.operationFailed';
const localDate = () => { const date = new Date();return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export default function CabinetAssetOperationDialog({ cabinetId: cabinet, asset, action, enabled, onClose, onSuccess, backgroundColor }) {
    const [context, setContext] = useState(null), [choices, setChoices] = useState({ departments: [], stores: [] });
    const [people, setPeople] = useState([]), [peopleLoading, setPeopleLoading] = useState(false);
    const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [review, setReview] = useState(false), [locked, setLocked] = useState(false), [retry, setRetry] = useState(0);
    const [fields, setFields] = useState({ RepairType: 'FR', RepairTime: localDate(), RepairEmp: '', DeptId: '', EmpId: '', FaultDescribe: '', mode: 'old', StoreLocationId: '' });
    const submitting = useRef(false), mounted = useRef(true);
    useEffect(() => { mounted.current = true;return () => { mounted.current = false; }; }, []);
    useEffect(() => {
        let active = true;setLoading(true);setError('');
        Promise.all([loadCabinetOperationContext(cabinet, asset.id), loadOperationChoices(action)]).then(([value, options]) => {
            if (active) { setContext(value);setChoices(options);setLoading(false); }
        }).catch(err => { if (active) { setContext(null);setError(errorKey(err));setLoading(false); } });
        return () => { active = false; };
    }, [cabinet, asset.id, action, retry]);
    useEffect(() => {
        let active = true;setPeople([]);
        if (!fields.DeptId) { setPeopleLoading(false);return undefined; }
        setPeopleLoading(true);
        loadOperationPeople(fields.DeptId).then(rows => { if (active) { setPeople(rows);setPeopleLoading(false); } })
            .catch(err => { if (active) { setPeopleLoading(false);setError(errorKey(err)); } });
        return () => { active = false; };
    }, [fields.DeptId]);
    const change = key => event => {
        const value = event.target.value;
        setFields(previous => ({ ...previous, [key]: value, ...(key === 'DeptId' || key === 'mode' ? { EmpId: '', ...(key === 'mode' ? { DeptId: '' } : {}) } : {}) }));
        setError('');
    };
    const prepare = () => {
        try {
            validateOperationFields(action, fields, context);
            if ((action === 'repair' || fields.mode === 'new') && (!choices.departments.some(row => cabinetId(row.id) === fields.DeptId) || !people.some(row => cabinetId(row.id) === fields.EmpId))) throw new Error('cabinetAssets.operationRequired');
            if (action === 'offrack' && fields.mode === 'new' && !choices.stores.some(row => cabinetId(row.id) === fields.StoreLocationId)) throw new Error('cabinetAssets.operationRequired');
            setReview(true);setError('');
        } catch (err) { setError(errorKey(err)); }
    };
    const submit = async () => {
        if (submitting.current || !review || !enabled || !context || locked) return;
        submitting.current = true;setBusy(true);setError('');
        try {
            await submitCabinetAssetOperation(context, action, fields);
            if (mounted.current) onSuccess();
        } catch (err) {
            if (mounted.current) { const key = errorKey(err);setError(key);if (['cabinetAssets.operationUncertain', 'cabinetAssets.operationChanged', 'cabinetAssets.operationUnavailable', 'cabinetAssets.authRequired'].includes(key)) setLocked(true); }
        } finally { submitting.current = false;if (mounted.current) setBusy(false); }
    };
    const select = (key, label, rows, name) => <label className="ca-operation-field"><span>{text(label)} *</span><select aria-label={text(label)} value={fields[key]} onChange={change(key)} disabled={busy || (peopleLoading && key === 'EmpId')}>
        <option value="">{text('operationChoose')}</option>{rows.filter(row => cabinetId(row.id)).map(row => <option key={row.id} value={String(row.id)}>{row[name] || row.id}</option>)}
    </select></label>;
    const appearance = popupAppearanceProps(backgroundColor);
    const needsPerson = action === 'repair' || fields.mode === 'new';
    const selectedName = (rows, id, field) => { const row = rows.find(value => String(value.id) === id);return row ? row[field] || id : id; };
    const close = () => { if (!submitting.current) onClose(); };
    return <Modal open centered title={`${text(action === 'repair' ? 'repairAction' : 'offrackAction')} · ${asset.name || asset.id}`} width={690} footer={null}
        onCancel={close} closable={!busy} keyboard={!busy} maskClosable={false} zIndex={2300} className={`cabinet-assets-modal ${appearance.className}`} style={appearance.style}>
        <div className="ca-operation" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}>
            <p className="ca-hint">{text('operationWorkflowHint')}</p>
            {loading && <p role="status">{text('loading')}</p>}
            {context && <p className="ca-operation-identity">{context.name} · {context.number || context.assetId} · {context.positions.join(', ')} U</p>}
            {error && <p role="alert" className="ca-warning">{t(error)}</p>}
            {!enabled && <p role="alert" className="ca-warning">{text('operationRefreshHint')}</p>}
            {!loading && !context && <button type="button" onClick={() => setRetry(n => n + 1)}>{text('refresh')}</button>}
            {context && !review && <div className="ca-operation-fields">
                {action === 'repair' ? <>
                    <label className="ca-operation-field"><span>{text('repairType')} *</span><select aria-label={text('repairType')} value={fields.RepairType} onChange={change('RepairType')}><option value="FR">{text('repairFR')}</option><option value="DF">{text('repairDF')}</option></select></label>
                    <label className="ca-operation-field"><span>{text('repairTime')} *</span><input type="datetime-local" aria-label={text('repairTime')} value={fields.RepairTime} onChange={change('RepairTime')} /></label>
                    <label className="ca-operation-field"><span>{text('repairHandler')} *</span><input aria-label={text('repairHandler')} maxLength={100} value={fields.RepairEmp} onChange={change('RepairEmp')} /></label>
                </> : <>
                    <label className="ca-operation-field"><span>{text('returnMode')}</span><select aria-label={text('returnMode')} value={fields.mode} onChange={change('mode')}><option value="old">{text('returnOld')}</option><option value="new">{text('returnNew')}</option></select></label>
                    {fields.mode === 'old' ? <p>{text('returnStore')}: {context.location.StoreLocationName || context.location.StoreLocationId || text('operationMissingLocation')} · {context.location.PersonName || context.location.EmpId || '—'}</p>
                        : select('StoreLocationId', 'returnStore', choices.stores, 'StoreLocationName')}
                </>}
                {needsPerson && <>{select('DeptId', 'operationDepartment', choices.departments, 'DeptName')}{select('EmpId', 'operationPerson', people, 'PersonName')}</>}
                {action === 'repair' && <label className="ca-operation-field"><span>{text('repairFault')} *</span><textarea aria-label={text('repairFault')} maxLength={2000} rows={3} value={fields.FaultDescribe} onChange={change('FaultDescribe')} /></label>}
            </div>}
            {context && review && <div className="ca-operation-review"><h3>{text('operationConfirmHint')}</h3>
                {action === 'repair' ? <>
                    <p>{text('repairType')}: {text(fields.RepairType === 'DF' ? 'repairDF' : 'repairFR')}</p>
                    <p>{text('repairTime')}: {fields.RepairTime.replace('T', ' ')} · {text('repairHandler')}: {fields.RepairEmp}</p>
                    <p>{text('operationDepartment')}: {selectedName(choices.departments, fields.DeptId, 'DeptName')} · {text('operationPerson')}: {selectedName(people, fields.EmpId, 'PersonName')}</p>
                    <p>{text('repairFault')}: {fields.FaultDescribe}</p><p className="ca-warning">{text(fields.RepairType === 'DF' ? 'repairDFImpact' : 'repairFRImpact')}</p>
                </> : <><p>{text('returnStore')}: {fields.mode === 'old' ? context.location.StoreLocationName || context.location.StoreLocationId : selectedName(choices.stores, fields.StoreLocationId, 'StoreLocationName')}</p>
                    <p>{text('operationPerson')}: {fields.mode === 'old' ? context.location.PersonName || context.location.EmpId : selectedName(people, fields.EmpId, 'PersonName')}</p><p className="ca-warning">{text('offrackImpact')}</p></>}
            </div>}
            <div className="ca-operation-buttons"><button type="button" onClick={close} disabled={busy}>{text('operationCancel')}</button>
                {review ? <><button type="button" disabled={busy || locked} onClick={() => { setReview(false);setError(''); }}>{text('operationBack')}</button>
                    <button type="button" className="ca-operation-primary" disabled={busy || locked || !enabled} onClick={submit}>{text(busy ? 'operationSubmitting' : 'operationConfirm')}</button></>
                    : <button type="button" className="ca-operation-primary" disabled={!context || loading || busy || locked || !enabled || peopleLoading} onClick={prepare}>{text('operationReview')}</button>}
            </div>
        </div>
    </Modal>;
}
