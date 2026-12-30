import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import { buildMainApiUrl } from '../config/endpoints';
import { cabinetId, cabinetText } from './cabinetAssets';
import { cabinetSession, invalidateCabinetSnapshot } from './cabinetAssetsApi';
import { loadOperationChoices, loadOperationPeople } from './cabinetAssetOperations';
import { loadRackContext, recommendCabinetPositions, submitCabinetRacking, verifyCabinetRacking } from './cabinetRacking';
import * as intake from './cabinetAssetIntake';
import { popupAppearanceProps } from './popupAppearance';

const text = key => t('cabinetAssets.' + key);
const errorKey = error => (
    error && /^cabinetAssets\.[a-zA-Z]+$/.test(error.message)
        ? error.message
        : 'cabinetAssets.loadFailed'
);

const catalogPages = [
    ['intakeType', 'asset-type-list.html'],
    ['model', 'asset-brand-list.html'],
    ['intakeAttributes', 'asset-attr-list.html'],
    ['returnStore', 'system-store-list.html'],
    ['intakeSupplier', 'system-supplier-list.html'],
    ['intakeCatalogPeople', 'system-person-list.html'],
];

const WARRANTY_PRESETS = ['12', '36', '60', '0'];

const createInitialFields = () => ({
    AssetsTypeId: '',
    ModelId: '',
    AssetsNumber: '',
    AssetsDescribe: '',
    UId: '',
    BuyTime: intake.todayIsoDate(),
    AssetsQa: '36',
    AssetsPrice: '',
    StoreLocationId: '',
    SupplierId: '',
    DeptId: '',
    EmpId: '',
});

const MEANINGFUL_DRAFT_KEYS = [
    'AssetsTypeId', 'ModelId', 'AssetsNumber', 'AssetsDescribe',
    'UId', 'AssetsPrice', 'StoreLocationId', 'SupplierId', 'DeptId', 'EmpId',
];

const isMeaningfulDraft = (fields) => Boolean(
    fields && MEANINGFUL_DRAFT_KEYS.some(key => Boolean(String(fields[key] || '').trim()))
);

const drafts = new Map();
const lastOwners = new Map();
let draftSession;

const sessionForDrafts = () => {
    const current = cabinetSession();
    if (current !== draftSession) {
        drafts.clear();
        lastOwners.clear();
        draftSession = current;
    }
    return current;
};

export const getLastIntakeOwner = () => {
    const session = sessionForDrafts();
    return session && lastOwners.get(session) ? lastOwners.get(session) : null;
};

export const __clearIntakeDraftsForTests = () => {
    drafts.clear();
    lastOwners.clear();
};

const isSessionStorageChange = event => event.key === 'token' || event.key === 'wl' || event.key === null;
if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
        if (isSessionStorageChange(event)) sessionForDrafts();
    });
}

const idOf = row => cabinetId(row && (row.id || row.assetId));
const optionName = (rows, id) => {
    const list = Array.isArray(rows) ? rows : [];
    const row = list.find(item => idOf(item) === id);
    return row ? (row.name || id) : id;
};

function IntakeSelect({
    label,
    value,
    options,
    onChange,
    disabled,
    required = true,
    filterPlaceholder = '',
    filterThreshold = 7,
}) {
    const [keyword, setKeyword] = useState('');
    const validOptions = useMemo(() => options.filter(idOf), [options]);
    const showFilter = Boolean(filterPlaceholder) && validOptions.length >= filterThreshold;
    const filteredOptions = useMemo(() => {
        const needle = keyword.trim().toLowerCase();
        if (!showFilter || !needle) return validOptions;
        return validOptions.filter(row => (
            idOf(row) === value || String(row.name || idOf(row)).toLowerCase().includes(needle)
        ));
    }, [validOptions, keyword, showFilter, value]);

    return (
        <label className="ca-operation-field">
            <span className="ca-field-head">
                <span>{text(label)}{required ? ' *' : ''}</span>
            </span>
            {showFilter && (
                <input
                    type="search"
                    className="ca-select-filter"
                    value={keyword}
                    disabled={disabled}
                    placeholder={filterPlaceholder}
                    aria-label={filterPlaceholder}
                    onChange={event => setKeyword(event.target.value)}
                />
            )}
            <select
                aria-label={text(label)}
                value={value}
                required={required}
                disabled={disabled}
                onChange={event => onChange(event.target.value)}
            >
                <option value="">{text('operationChoose')}</option>
                {filteredOptions.map(row => (
                    <option value={idOf(row)} key={idOf(row)}>{row.name || idOf(row)}</option>
                ))}
            </select>
        </label>
    );
}

function IntakeInput({ label, value, onChange, type = 'text', required = false, headerExtra = null, ...inputProps }) {
    return (
        <label className="ca-operation-field">
            <span className="ca-field-head">
                <span>{text(label)}{required ? ' *' : ''}</span>
                {headerExtra}
            </span>
            <input
                aria-label={text(label)}
                type={type}
                required={required}
                value={value}
                onChange={event => onChange(event.target.value)}
                {...inputProps}
            />
        </label>
    );
}

const directoryRows = (rows, field) => (Array.isArray(rows) ? rows : []).map(row => ({
    id: idOf(row),
    name: cabinetText(row[field]),
}));

const assetIdentity = asset => (
    asset ? [asset.name, asset.number, asset.model, idOf(asset)].filter(Boolean).join(' \u00b7 ') : ''
);

const pickRecommendedStart = (positions, preferredStart, currentStart) => {
    if (!Array.isArray(positions) || !positions.length) return '';
    if (currentStart && positions.some(item => String(item.start) === String(currentStart))) {
        return String(currentStart);
    }
    if (preferredStart && positions.some(item => Number(item.start) === Number(preferredStart))) {
        return String(preferredStart);
    }
    return String(positions[0].start);
};

export default function CabinetAssetIntakeDialog({
    cabinetId: targetId,
    cabinet,
    cabinetName,
    summary,
    preferredStart,
    enabled,
    backgroundColor,
    onClose,
    onRack,
    onSuccess,
}) {
    const draftKey = cabinetId(targetId);
    const [initial] = useState(() => {
        const session = sessionForDrafts();
        const savedDraft = session && drafts.get(draftKey);
        return { session, draft: isMeaningfulDraft(savedDraft) ? savedDraft : null };
    });

    const canOneStopRack = Boolean(onSuccess && summary && summary.valid);

    const [stage, setStage] = useState('source');
    const [fields, setFields] = useState(() => initial.draft || createInitialFields());
    const [draftRestored, setDraftRestored] = useState(Boolean(initial.draft));
    const [hasDraftBadge, setHasDraftBadge] = useState(Boolean(initial.draft));
    const [rackDirect, setRackDirect] = useState(canOneStopRack);
    const [startU, setStartU] = useState(preferredStart ? String(preferredStart) : '');

    const [catalog, setCatalog] = useState(null);
    const [models, setModels] = useState([]);
    const [modelDetail, setModelDetail] = useState(null);
    const [stockModelDetail, setStockModelDetail] = useState(null);
    const [departments, setDepartments] = useState([]);
    const [people, setPeople] = useState([]);
    const [listing, setListing] = useState(null);
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);

    const [asset, setAsset] = useState(null);
    const [review, setReview] = useState(null);
    const [completed, setCompleted] = useState(null);
    const [catalogModal, setCatalogModal] = useState(null);
    const [catalogFrameKey, setCatalogFrameKey] = useState(0);

    const [loading, setLoading] = useState('');
    const [loadingModels, setLoadingModels] = useState(false);
    const [loadingModelDetail, setLoadingModelDetail] = useState(false);
    const [loadingPeople, setLoadingPeople] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [uncertain, setUncertain] = useState(false);

    // Checkpoint tracking for one-stop execution so completed phases never re-submit.
    const [checkpoint, setCheckpoint] = useState({
        phase: '',
        asset: null,
        pending: null,
        rackContext: null,
    });
    const checkpointRef = useRef({ phase: '', asset: null, pending: null, rackContext: null });

    const mounted = useRef(false);
    const gate = useRef(false);
    const appearance = popupAppearanceProps(backgroundColor);
    const target = cabinetName || cabinetText(cabinet && cabinet.CabinetName) || targetId;
    const locationLabel = cabinet
        ? [cabinetText(cabinet.ServerName), cabinetText(cabinet.AreaName)].filter(Boolean).join(' / ')
        : '';
    const ownerStage = stage === 'new' || stage === 'outbound';

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    useEffect(() => {
        if (canOneStopRack) setRackDirect(true);
    }, [canOneStopRack]);

    useEffect(() => {
        const handleSessionChange = event => {
            if (isSessionStorageChange(event) && sessionForDrafts() !== initial.session) onClose();
        };
        window.addEventListener('storage', handleSessionChange);
        return () => window.removeEventListener('storage', handleSessionChange);
    }, [initial.session, onClose]);

    useEffect(() => {
        if (!['new', 'stock', 'outbound'].includes(stage)) return undefined;
        let active = true;
        setLoading(stage);
        const read = stage === 'new'
            ? Promise.all([intake.loadIntakeCatalog(), loadOperationChoices('repair')])
            : (stage === 'stock' ? intake.loadIntakeStock(query, page) : loadOperationChoices('repair'));
        read.then(result => {
            if (!active) return;
            if (stage === 'new') {
                const loadedCatalog = result[0];
                const loadedDepts = directoryRows(result[1].departments, 'DeptName');
                setCatalog(loadedCatalog);
                setDepartments(loadedDepts);
                // Auto-select single-choice warehouse or supplier to reduce clicks.
                setFields(prev => {
                    let next = prev;
                    if (!prev.StoreLocationId && loadedCatalog.stores.length === 1) {
                        next = { ...next, StoreLocationId: idOf(loadedCatalog.stores[0]) };
                    }
                    if (!next.SupplierId && loadedCatalog.suppliers.length === 1) {
                        next = { ...next, SupplierId: idOf(loadedCatalog.suppliers[0]) };
                    }
                    return next;
                });
            } else if (stage === 'stock') {
                setListing(result);
            } else {
                setDepartments(directoryRows(result.departments, 'DeptName'));
            }
        }).catch(failure => {
            if (active) setError(errorKey(failure));
        }).finally(() => {
            if (active) setLoading('');
        });
        return () => { active = false; };
    }, [stage, page, query, revision]);

    useEffect(() => {
        if (stage !== 'new' || !fields.AssetsTypeId) return undefined;
        let active = true;
        setLoadingModels(true);
        intake.loadIntakeModels(fields.AssetsTypeId)
            .then(rows => { if (active) setModels(rows); })
            .catch(failure => { if (active) setError(errorKey(failure)); })
            .finally(() => { if (active) setLoadingModels(false); });
        return () => { active = false; };
    }, [stage, fields.AssetsTypeId, revision]);

    useEffect(() => {
        if (stage !== 'new' || !fields.ModelId) return undefined;
        let active = true;
        setModelDetail(null);
        setLoadingModelDetail(true);
        intake.loadIntakeModel(fields.ModelId, fields.AssetsTypeId)
            .then(model => { if (active) setModelDetail(model); })
            .catch(failure => { if (active) setError(errorKey(failure)); })
            .finally(() => { if (active) setLoadingModelDetail(false); });
        return () => { active = false; };
    }, [stage, fields.AssetsTypeId, fields.ModelId, revision]);

    useEffect(() => {
        if (stage !== 'outbound' || !asset || !canOneStopRack || !cabinetId(asset.ModelId)) {
            setStockModelDetail(null);
            return undefined;
        }
        let active = true;
        setStockModelDetail(null);
        setLoadingModelDetail(true);
        intake.loadIntakeModel(asset.ModelId, asset.AssetsTypeId)
            .then(model => { if (active) setStockModelDetail(model); })
            .catch(failure => { if (active) setError(errorKey(failure)); })
            .finally(() => { if (active) setLoadingModelDetail(false); });
        return () => { active = false; };
    }, [stage, asset, canOneStopRack, revision]);

    useEffect(() => {
        if (!ownerStage || !fields.DeptId) return undefined;
        let active = true;
        setLoadingPeople(true);
        loadOperationPeople(fields.DeptId)
            .then(rows => {
                if (!active) return;
                const mapped = directoryRows(rows, 'PersonName');
                setPeople(mapped);
            })
            .catch(failure => { if (active) setError(errorKey(failure)); })
            .finally(() => { if (active) setLoadingPeople(false); });
        return () => { active = false; };
    }, [ownerStage, fields.DeptId, revision]);

    const activeHeight = stage === 'new'
        ? (modelDetail && modelDetail.height ? modelDetail.height : null)
        : (stage === 'outbound' && stockModelDetail && stockModelDetail.height ? stockModelDetail.height : null);

    const recommendedPositions = useMemo(() => (
        summary && summary.valid && activeHeight
            ? recommendCabinetPositions(summary, activeHeight)
            : []
    ), [summary, activeHeight]);

    useEffect(() => {
        if (!canOneStopRack) return;
        if (!recommendedPositions.length) {
            setStartU('');
            return;
        }
        setStartU(prev => pickRecommendedStart(recommendedPositions, preferredStart, prev));
    }, [canOneStopRack, recommendedPositions, preferredStart]);

    const updateCheckpoint = (next) => {
        checkpointRef.current = next;
        setCheckpoint(next);
    };

    const patch = (key, value) => {
        setError('');
        if (key === 'AssetsTypeId') {
            setModels([]);
            setModelDetail(null);
            setLoadingModels(Boolean(value));
            setLoadingModelDetail(false);
            setFields(previous => ({ ...previous, AssetsTypeId: value, ModelId: '' }));
        } else if (key === 'DeptId') {
            setPeople([]);
            setLoadingPeople(Boolean(value));
            setFields(previous => ({ ...previous, DeptId: value, EmpId: '' }));
        } else {
            if (key === 'ModelId') {
                setModelDetail(null);
                setLoadingModelDetail(Boolean(value));
            }
            setFields(previous => ({ ...previous, [key]: value }));
        }
    };

    const sessionIsCurrent = () => sessionForDrafts() === initial.session;

    const rememberOwner = (deptId, empId) => {
        if (!sessionIsCurrent() || !initial.session) return;
        if (deptId && empId) {
            lastOwners.set(initial.session, { DeptId: deptId, EmpId: empId });
        }
    };

    const keepDraft = () => {
        if (!sessionIsCurrent() || !initial.session || !draftKey) return;
        if (isMeaningfulDraft(fields)) {
            drafts.set(draftKey, fields);
            setHasDraftBadge(true);
        } else {
            drafts.delete(draftKey);
            setHasDraftBadge(false);
        }
    };

    const discardDraft = () => {
        if (sessionIsCurrent()) {
            drafts.delete(draftKey);
            setHasDraftBadge(false);
            setDraftRestored(false);
        }
    };

    const clearCurrentForm = () => {
        discardDraft();
        setModels([]);
        setPeople([]);
        setModelDetail(null);
        setFields(createInitialFields());
        setError('');
    };

    const resetCheckpoint = () => {
        updateCheckpoint({ phase: '', asset: null, pending: null, rackContext: null });
        setUncertain(false);
    };

    const selectStage = next => {
        if (stage === 'new' && next === 'source') keepDraft();
        if (next === 'new') {
            const saved = sessionIsCurrent() ? drafts.get(draftKey) : null;
            const validSaved = isMeaningfulDraft(saved) ? saved : null;
            setFields(validSaved || createInitialFields());
            setDraftRestored(Boolean(validSaved));
            setModels([]);
            setPeople([]);
            setModelDetail(null);
        }
        setError('');
        setReview(null);
        resetCheckpoint();
        setLoading('');
        setStage(next);
    };

    const reload = () => {
        setError('');
        setRevision(value => value + 1);
    };

    const searchStock = event => {
        event.preventDefault();
        setQuery(search.trim());
        setPage(1);
        setListing(null);
        reload();
    };

    const close = () => {
        if (gate.current) return;
        if (stage === 'new' && !uncertain && !checkpointRef.current.asset) keepDraft();
        onClose();
    };

    const ownerValid = departments.some(row => idOf(row) === fields.DeptId)
        && people.some(row => idOf(row) === fields.EmpId);

    const missingNewFields = useMemo(() => {
        if (stage !== 'new') return [];
        const missing = [];
        if (!fields.AssetsTypeId) missing.push(text('intakeType'));
        if (!fields.ModelId) missing.push(text('model'));
        if (!String(fields.AssetsNumber || '').trim()) missing.push(text('number'));
        if (!fields.BuyTime) missing.push(text('intakeBuyTime'));
        if (String(fields.AssetsQa === undefined || fields.AssetsQa === null ? '' : fields.AssetsQa).trim() === '') {
            missing.push(text('intakeWarranty'));
        }
        if (!fields.StoreLocationId) missing.push(text('returnStore'));
        if (!fields.SupplierId) missing.push(text('intakeSupplier'));
        if (!fields.DeptId) missing.push(text('operationDepartment'));
        if (!fields.EmpId || !ownerValid) missing.push(text('operationPerson'));
        if (canOneStopRack && rackDirect && modelDetail && modelDetail.height && recommendedPositions.length > 0 && !startU) {
            missing.push(text('rackPosition'));
        }
        return missing;
    }, [stage, fields, ownerValid, canOneStopRack, rackDirect, modelDetail, recommendedPositions, startU]);

    const missingOutboundFields = useMemo(() => {
        if (stage !== 'outbound') return [];
        const missing = [];
        if (!fields.DeptId) missing.push(text('operationDepartment'));
        if (!fields.EmpId || !ownerValid) missing.push(text('operationPerson'));
        if (canOneStopRack && stockModelDetail && stockModelDetail.height && recommendedPositions.length > 0 && !startU) {
            missing.push(text('rackPosition'));
        }
        return missing;
    }, [stage, fields, ownerValid, canOneStopRack, stockModelDetail, recommendedPositions, startU]);

    const run = async (task, success, { writing = false, verifying = false } = {}) => {
        if (!enabled || gate.current || (uncertain && !verifying)) return;
        if (!sessionIsCurrent()) {
            onClose();
            return;
        }
        gate.current = true;
        setBusy(true);
        setError('');
        try {
            const result = await task();
            if (mounted.current && sessionIsCurrent()) success(result);
        } catch (failure) {
            if (mounted.current) {
                const key = errorKey(failure);
                setError(key);
                if (writing && ['cabinetAssets.operationUncertain', 'cabinetAssets.intakeUncertain'].includes(key)) {
                    if (review && (review.kind === 'inbound' || review.kind === 'onestop-new')) discardDraft();
                    setUncertain(true);
                }
            }
        } finally {
            gate.current = false;
            if (mounted.current) setBusy(false);
        }
    };

    const beginOutbound = selected => {
        if (stage === 'stock') {
            setPeople([]);
            setFields(previous => ({ ...previous, DeptId: '', EmpId: '' }));
        }
        setAsset(selected);
        selectStage('outbound');
    };

    const prepareInbound = event => {
        event.preventDefault();
        if (!catalog || loadingModelDetail) return;
        if (missingNewFields.length > 0) {
            setError(text('intakeValidateMissing').replace('{fields}', missingNewFields.join('\u3001')));
            return;
        }
        if (!modelDetail || !modelDetail.height) {
            setError('cabinetAssets.intakeMissingHeight');
            return;
        }
        const useOneStop = Boolean(canOneStopRack && rackDirect);
        if (useOneStop) {
            if (!recommendedPositions.length) {
                setError(
                    text('intakePrecheckNoSpace')
                        .replace('{max}', String((summary && summary.longestFree) || 0))
                        .replace('{h}', String(modelDetail.height))
                );
                return;
            }
            const chosenPos = recommendedPositions.find(pos => String(pos.start) === String(startU));
            if (!chosenPos) {
                setError('cabinetAssets.operationRequired');
                return;
            }
            run(
                () => intake.prepareIntakeInbound(fields),
                inboundContext => {
                    rememberOwner(fields.DeptId, fields.EmpId);
                    resetCheckpoint();
                    setReview({
                        kind: 'onestop-new',
                        context: inboundContext,
                        inboundContext,
                        height: inboundContext.height,
                        startU: chosenPos.start,
                        endU: chosenPos.end,
                        owner: { DeptId: fields.DeptId, EmpId: fields.EmpId },
                    });
                }
            );
            return;
        }
        run(
            () => intake.prepareIntakeInbound(fields),
            context => {
                rememberOwner(fields.DeptId, fields.EmpId);
                resetCheckpoint();
                setReview({ kind: 'inbound', context });
            }
        );
    };

    const prepareOutbound = event => {
        event.preventDefault();
        if (!asset || loadingModelDetail) return;
        if (missingOutboundFields.length > 0) {
            setError(text('intakeValidateMissing').replace('{fields}', missingOutboundFields.join('\u3001')));
            return;
        }
        if (canOneStopRack) {
            if (!stockModelDetail || !stockModelDetail.height) {
                setError('cabinetAssets.intakeMissingHeight');
                return;
            }
            if (!recommendedPositions.length) {
                setError(
                    text('intakePrecheckNoSpace')
                        .replace('{max}', String((summary && summary.longestFree) || 0))
                        .replace('{h}', String(stockModelDetail.height))
                );
                return;
            }
            const chosenPos = recommendedPositions.find(pos => String(pos.start) === String(startU));
            if (!chosenPos) {
                setError('cabinetAssets.operationRequired');
                return;
            }
            run(
                () => intake.prepareIntakeOutbound(targetId, idOf(asset), fields),
                outboundContext => {
                    rememberOwner(fields.DeptId, fields.EmpId);
                    resetCheckpoint();
                    setReview({
                        kind: 'onestop-stock',
                        context: outboundContext,
                        outboundContext,
                        height: outboundContext.height,
                        startU: chosenPos.start,
                        endU: chosenPos.end,
                        owner: { DeptId: fields.DeptId, EmpId: fields.EmpId },
                    });
                }
            );
            return;
        }
        run(
            () => intake.prepareIntakeOutbound(targetId, idOf(asset), fields),
            context => {
                rememberOwner(fields.DeptId, fields.EmpId);
                resetCheckpoint();
                setReview({ kind: 'outbound', context });
            }
        );
    };

    const complete = result => {
        if (!result) {
            if (review && review.kind === 'inbound') discardDraft();
            setUncertain(true);
            setError('cabinetAssets.intakeStillUncertain');
            return;
        }
        setUncertain(false);
        if (review.kind === 'inbound') {
            discardDraft();
            setAsset(result);
            selectStage('stored');
        } else {
            setCompleted(result);
            selectStage('pending');
        }
    };

    const executeOneStop = async () => {
        const currentCp = { ...checkpointRef.current };
        let activeAsset = currentCp.asset || (review.kind === 'onestop-stock' ? review.outboundContext.asset : null);

        if (review.kind === 'onestop-new' && !activeAsset) {
            updateCheckpoint({ ...currentCp, phase: 'inbound' });
            const created = await intake.submitIntakeInbound(review.inboundContext);
            discardDraft();
            activeAsset = created;
            currentCp.asset = created;
            currentCp.phase = 'outbound';
            updateCheckpoint({ ...currentCp });
        }

        let activePending = currentCp.pending;
        if (!activePending) {
            updateCheckpoint({ ...currentCp, asset: activeAsset, phase: 'outbound' });
            const outCtx = review.kind === 'onestop-stock' && !currentCp.asset
                ? review.outboundContext
                : await intake.prepareIntakeOutbound(targetId, idOf(activeAsset), review.owner);
            const issued = await intake.submitIntakeOutbound(outCtx);
            activePending = issued;
            currentCp.asset = activeAsset;
            currentCp.pending = issued;
            currentCp.phase = 'rack';
            updateCheckpoint({ ...currentCp });
        }

        const putoutId = cabinetId(activePending.preferredPutoutId || activePending.putoutId);
        const assetId = cabinetId(activePending.preferredAssetId || idOf(activeAsset));
        const reviewBody = review.inboundContext ? review.inboundContext.body : null;
        const candidate = {
            putoutId,
            assetId,
            number: cabinetText(activeAsset.number || (reviewBody && reviewBody.AssetsNumber)),
            name: cabinetText(activeAsset.name || (reviewBody && reviewBody.AssetsDescribe)),
            model: cabinetText(activeAsset.model),
            height: review.height,
        };
        const rackQuery = {
            search: cabinetText(activePending.preferredSearch || activePending.search || candidate.number),
            pageNo: Number(activePending.preferredPage || activePending.page) || 1,
        };
        const rackCtx = await loadRackContext(targetId, candidate, rackQuery, Number(review.startU));
        currentCp.rackContext = rackCtx;
        currentCp.phase = 'rack';
        updateCheckpoint({ ...currentCp });

        await submitCabinetRacking(rackCtx, review.owner, { verifyResult: true });
        currentCp.phase = 'done';
        updateCheckpoint({ ...currentCp });
        return true;
    };

    const verifyOneStopPhase = async () => {
        const currentCp = { ...checkpointRef.current };
        if (currentCp.phase === 'inbound') {
            const verifiedAsset = await intake.verifyIntakeInbound(review.inboundContext);
            if (!verifiedAsset) return { verified: false, finished: false };
            discardDraft();
            updateCheckpoint({ ...currentCp, asset: verifiedAsset, phase: 'outbound' });
            return { verified: true, finished: false };
        }
        if (currentCp.phase === 'outbound') {
            const targetAssetId = idOf(currentCp.asset || (review.outboundContext && review.outboundContext.asset));
            const verifiedOut = await intake.verifyIntakeOutbound(targetId, targetAssetId);
            if (!verifiedOut) return { verified: false, finished: false };
            updateCheckpoint({ ...currentCp, pending: verifiedOut, phase: 'rack' });
            return { verified: true, finished: false };
        }
        if (currentCp.phase === 'rack' && currentCp.rackContext) {
            const verifiedRack = await verifyCabinetRacking(currentCp.rackContext);
            if (!verifiedRack) return { verified: false, finished: false };
            invalidateCabinetSnapshot(currentCp.rackContext.cabinetId);
            updateCheckpoint({ ...currentCp, phase: 'done' });
            return { verified: true, finished: true };
        }
        return { verified: false, finished: false };
    };

    const submit = () => {
        if (!review) return;
        if (review.kind === 'onestop-new' || review.kind === 'onestop-stock') {
            run(executeOneStop, () => {
                setUncertain(false);
                if (typeof onSuccess === 'function') onSuccess();
            }, { writing: true });
            return;
        }
        const write = review.kind === 'inbound'
            ? () => intake.submitIntakeInbound(review.context)
            : () => intake.submitIntakeOutbound(review.context);
        run(write, complete, { writing: true });
    };

    const verify = () => {
        if (!review) return;
        if (review.kind === 'onestop-new' || review.kind === 'onestop-stock') {
            run(verifyOneStopPhase, outcome => {
                if (!outcome || !outcome.verified) {
                    setUncertain(true);
                    setError('cabinetAssets.intakeStillUncertain');
                    return;
                }
                setUncertain(false);
                setError('');
                if (outcome.finished && typeof onSuccess === 'function') {
                    onSuccess();
                }
            }, { verifying: true });
            return;
        }
        const read = review.kind === 'inbound'
            ? () => intake.verifyIntakeInbound(review.context)
            : () => intake.verifyIntakeOutbound(targetId, idOf(review.context.asset));
        run(read, complete, { verifying: true });
    };

    const handoff = () => {
        if (stage !== 'pending' || !enabled || !completed || !sessionIsCurrent()) return;
        const preferredAssetId = cabinetId(completed.preferredAssetId || completed.id);
        const preferredPutoutId = cabinetId(completed.preferredPutoutId || completed.putoutId);
        if (preferredAssetId === idOf(asset) && preferredPutoutId) {
            onRack({
                preferredAssetId,
                preferredPutoutId,
                preferredSearch: completed.preferredSearch || completed.search,
                preferredPage: completed.preferredPage || completed.page,
            });
        }
    };

    const select = (key, label, options, disabled = false, extraProps = {}) => (
        <IntakeSelect
            label={label}
            options={options}
            value={fields[key]}
            onChange={value => patch(key, value)}
            disabled={busy || disabled}
            {...extraProps}
        />
    );

    const input = (key, label, props = {}) => (
        <IntakeInput
            label={label}
            value={fields[key]}
            onChange={value => patch(key, value)}
            disabled={busy}
            {...props}
        />
    );

    const owner = (
        <>
            {select('DeptId', 'operationDepartment', departments, Boolean(loading))}
            {select('EmpId', 'operationPerson', people, loadingPeople || !fields.DeptId, {
                filterPlaceholder: text('intakePersonFilter'),
                filterThreshold: 8,
            })}
        </>
    );

    const stepIndex = stage === 'source'
        ? 1
        : (review || stage === 'stored' || stage === 'pending' ? 3 : 2);

    const renderPhaseState = (phaseName) => {
        const order = review && review.kind === 'onestop-new'
            ? ['inbound', 'outbound', 'rack']
            : ['outbound', 'rack'];
        const targetIdx = order.indexOf(phaseName);
        if (checkpoint.phase === 'done') return 'done';
        if (!checkpoint.phase) return 'pending';
        const currentIdx = order.indexOf(checkpoint.phase);
        if (currentIdx > targetIdx) return 'done';
        if (currentIdx === targetIdx) return error || uncertain ? 'error' : 'active';
        return 'pending';
    };

    const isOneStopReview = Boolean(review && (review.kind === 'onestop-new' || review.kind === 'onestop-stock'));
    const reviewedFields = review && (
        review.inboundContext
            ? review.inboundContext.body
            : (review.context && (review.context.body || review.context.fields))
    );
    const reviewedScope = review && review.context && review.context.scope;
    const hasPartialProgress = isOneStopReview && Boolean(checkpoint.asset || checkpoint.pending);

    const confirmView = review && (
        <section className="ca-operation-review">
            <h3>
                {text(
                    review.kind === 'onestop-new'
                        ? 'intakeReviewOneStopNew'
                        : (review.kind === 'onestop-stock'
                            ? 'intakeReviewOneStopStock'
                            : (review.kind === 'inbound' ? 'intakeReviewInbound' : 'intakeReviewOutbound'))
                )}
            </h3>
            {isOneStopReview && (
                <div className="ca-intake-progress" role="status">
                    {review.kind === 'onestop-new' && (
                        <span data-state={renderPhaseState('inbound')}>{text('intakeProgressInbound')}</span>
                    )}
                    <span data-state={renderPhaseState('outbound')}>{text('intakeProgressOutbound')}</span>
                    <span data-state={renderPhaseState('rack')}>{text('intakeProgressRack')}</span>
                </div>
            )}
            <dl className="ca-intake-review">
                {(review.kind === 'inbound' || review.kind === 'onestop-new') && catalog ? (
                    <>
                        <div><dt>{text('number')}</dt><dd>{reviewedFields.AssetsNumber}</dd></div>
                        <div><dt>{text('intakeDescription')}</dt><dd>{reviewedFields.AssetsDescribe || '\u2014'}</dd></div>
                        <div><dt>{text('intakeType')}</dt><dd>{optionName(catalog.types, reviewedFields.AssetsTypeId)}</dd></div>
                        <div><dt>{text('model')}</dt><dd>{optionName(models, reviewedFields.ModelId)}</dd></div>
                        {reviewedFields.UId && <div><dt>{text('intakeUid')}</dt><dd>{reviewedFields.UId}</dd></div>}
                        <div><dt>{text('intakeBuyTime')}</dt><dd>{reviewedFields.BuyTime}</dd></div>
                        <div><dt>{text('intakeWarranty')}</dt><dd>{reviewedFields.AssetsQa}</dd></div>
                        {reviewedFields.AssetsPrice && <div><dt>{text('intakePrice')}</dt><dd>{reviewedFields.AssetsPrice}</dd></div>}
                        <div><dt>{text('returnStore')}</dt><dd>{optionName(catalog.stores, reviewedFields.StoreLocationId)}</dd></div>
                        <div><dt>{text('intakeSupplier')}</dt><dd>{optionName(catalog.suppliers, reviewedFields.SupplierId)}</dd></div>
                    </>
                ) : (
                    <div><dt>{text('rackAssetId')}</dt><dd>{assetIdentity(review.context.asset)}</dd></div>
                )}
                <div><dt>{text('spaceHeight')}</dt><dd>{review.height || review.context.height} U</dd></div>
                <div><dt>{text('cabinet')}</dt><dd>{target}</dd></div>
                {isOneStopReview && (
                    <div><dt>{text('rackPosition')}</dt><dd><strong>{review.startU}{'\u2013'}{review.endU} U</strong></dd></div>
                )}
                {reviewedScope && (
                    <div>
                        <dt>{text('server')} / {text('area')}</dt>
                        <dd>{reviewedScope.ServerName || reviewedScope.ServerCode} / {reviewedScope.AreaName || reviewedScope.AreaId}</dd>
                    </div>
                )}
                <div><dt>{text('operationDepartment')}</dt><dd>{optionName(departments, (review.owner || reviewedFields).DeptId)}</dd></div>
                <div><dt>{text('operationPerson')}</dt><dd>{optionName(people, (review.owner || reviewedFields).EmpId)}</dd></div>
            </dl>
            <p className="ca-hint">
                {text(
                    review.kind === 'onestop-new'
                        ? 'intakeOneStopNewImpact'
                        : (review.kind === 'onestop-stock'
                            ? 'intakeOneStopStockImpact'
                            : (review.kind === 'inbound' ? 'intakeInboundImpact' : 'intakeOutboundImpact'))
                )}
            </p>
            <div className="ca-intake-footer">
                <div className="ca-intake-footer-left">
                    {!uncertain && !hasPartialProgress && (
                        <button type="button" disabled={busy} onClick={() => { setReview(null); setError(''); }}>
                            {text('operationBack')}
                        </button>
                    )}
                </div>
                <div className="ca-intake-footer-right">
                    {uncertain ? (
                        <>
                            <button type="button" disabled={busy} onClick={close}>{text('intakeClose')}</button>
                            <button type="button" className="ca-operation-primary" disabled={busy || !enabled} onClick={verify}>
                                {text(busy ? 'loading' : 'intakeCheckResult')}
                            </button>
                        </>
                    ) : (
                        <>
                            {hasPartialProgress && (
                                <button type="button" disabled={busy} onClick={close}>{text('intakeClose')}</button>
                            )}
                            <button type="button" className="ca-operation-primary" disabled={busy || !enabled} onClick={submit}>
                                {text(
                                    busy
                                        ? 'operationSubmitting'
                                        : (hasPartialProgress
                                            ? 'intakeResumeRemaining'
                                            : (isOneStopReview
                                                ? 'intakeConfirmOneStop'
                                                : (review.kind === 'inbound' ? 'intakeConfirmInbound' : 'intakeConfirmOutbound')))
                                )}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </section>
    );

    const errorAlertText = error
        ? (error === 'cabinetAssets.operationUncertain'
            ? text('intakeUncertain')
            : (/^cabinetAssets\./.test(error) ? t(error) : error))
        : '';

    const renderRackPositionPicker = (heightValue) => {
        if (!canOneStopRack || (stage === 'new' && !rackDirect)) return null;
        if (!heightValue) return null;
        if (!recommendedPositions.length) {
            return (
                <p role="alert" className="ca-warning">
                    {text('intakePrecheckNoSpace')
                        .replace('{max}', String((summary && summary.longestFree) || 0))
                        .replace('{h}', String(heightValue))}
                </p>
            );
        }
        return (
            <div className="ca-operation-fields" style={{ marginTop: 8, marginBottom: 4 }}>
                <label className="ca-operation-field">
                    <span className="ca-field-head">
                        <span>{text('rackPosition')} *</span>
                        <small className="ca-hint" style={{ margin: 0 }}>
                            {text('intakeSpaceReady').replace('{n}', String(recommendedPositions.length))}
                        </small>
                    </span>
                    <select
                        aria-label={text('rackPosition')}
                        value={startU}
                        disabled={busy}
                        onChange={event => { setError(''); setStartU(event.target.value); }}
                    >
                        <option value="">{text('operationChoose')}</option>
                        {recommendedPositions.map(pos => (
                            <option key={pos.start} value={String(pos.start)}>
                                {pos.start}{'\u2013'}{pos.end} U ({heightValue} U)
                            </option>
                        ))}
                    </select>
                </label>
            </div>
        );
    };

    return (
        <Modal
            open
            centered
            title={text('intakeTitle')}
            width={880}
            footer={null}
            onCancel={close}
            closable={!busy}
            keyboard={!busy}
            maskClosable={false}
            className={`cabinet-assets-modal ${appearance.className}`}
            style={appearance.style}
            zIndex={2300}
        >
            <div
                className="ca-operation ca-intake"
                onClick={event => event.stopPropagation()}
                onKeyDown={event => event.stopPropagation()}
                onWheel={event => event.stopPropagation()}
            >
                <div className="ca-operation-identity ca-intake-banner">
                    <div className="ca-intake-banner-title">
                        <span>{text('cabinet')} {'\u00b7'} <strong>{target}</strong></span>
                        {locationLabel && <span className="ca-intake-banner-sub">{locationLabel}</span>}
                    </div>
                    {summary && summary.valid && (
                        <div className="ca-intake-pills">
                            <span className="ca-intake-pill">{text('total')} {summary.total} U</span>
                            <span className={`ca-intake-pill ${summary.free > 0 ? 'ca-intake-pill-ok' : 'ca-intake-pill-warn'}`}>
                                {text('free')} {summary.free} U
                            </span>
                            <span className={`ca-intake-pill ${summary.longestFree > 0 ? 'ca-intake-pill-ok' : 'ca-intake-pill-warn'}`}>
                                {text('longestFree')} {summary.longestFree} U
                            </span>
                        </div>
                    )}
                </div>

                <ol className="ca-intake-stepper" aria-label={text('intakeTitle')}>
                    {[
                        [1, 'intakeStep1'],
                        [2, 'intakeStep2'],
                        [3, 'intakeStep3'],
                    ].map(([num, labelKey]) => {
                        const stateClass = stepIndex === num
                            ? ' ca-intake-step-active'
                            : (stepIndex > num ? ' ca-intake-step-done' : '');
                        return (
                            <li key={num} className={`ca-intake-step${stateClass}`}>
                                <span className="ca-intake-step-num">{stepIndex > num ? '\u2713' : num}</span>
                                <span>{text(labelKey)}</span>
                            </li>
                        );
                    })}
                </ol>

                {!enabled && <p role="alert" className="ca-warning">{text('operationRefreshHint')}</p>}
                {errorAlertText && <p role="alert" className="ca-warning">{errorAlertText}</p>}
                {loading && <p role="status">{text('loading')}</p>}

                {review ? confirmView : (
                    <>
                        {stage === 'source' && (
                            <div className="ca-intake-sources ca-rack-candidates">
                                <div className="ca-intake-source-card">
                                    <div className="ca-intake-source-head">
                                        <button type="button" disabled={!enabled} onClick={() => selectStage('new')}>
                                            {text('intakeNew')}
                                        </button>
                                        {hasDraftBadge && <span className="ca-intake-badge">{text('intakeDraftBadge')}</span>}
                                    </div>
                                    <span className="ca-intake-source-desc">{text('intakeNewDesc')}</span>
                                </div>
                                <div className="ca-intake-source-card">
                                    <div className="ca-intake-source-head">
                                        <button type="button" disabled={!enabled} onClick={() => selectStage('stock')}>
                                            {text('intakeStock')}
                                        </button>
                                    </div>
                                    <span className="ca-intake-source-desc">{text('intakeStockDesc')}</span>
                                </div>
                                <div className="ca-intake-source-card">
                                    <div className="ca-intake-source-head">
                                        <button
                                            type="button"
                                            disabled={!enabled}
                                            onClick={() => { if (sessionIsCurrent()) onRack({}); }}
                                        >
                                            {text('intakePending')}
                                        </button>
                                    </div>
                                    <span className="ca-intake-source-desc">{text('intakePendingDesc')}</span>
                                </div>
                            </div>
                        )}

                        {stage === 'new' && (
                            <>
                                {draftRestored && (
                                    <div className="ca-intake-draft-bar" role="status">
                                        <span>{text('intakeDraftRestored')}</span>
                                        <button type="button" disabled={busy} onClick={clearCurrentForm}>
                                            {text('intakeDraftClear')}
                                        </button>
                                    </div>
                                )}
                                <div className="ca-tools ca-intake-catalog">
                                    <span>{text('intakeCatalogHint')}</span>
                                    {catalogPages.map(([label, path]) => (
                                        <button
                                            type="button"
                                            key={label}
                                            className="ca-intake-catalog-link"
                                            data-catalog-page={path}
                                            disabled={busy}
                                            onClick={() => {
                                                setCatalogModal({ label, path });
                                                setCatalogFrameKey(n => n + 1);
                                            }}
                                        >
                                            {text(label)}
                                        </button>
                                    ))}
                                    <button type="button" className="ca-intake-catalog-refresh" disabled={busy || Boolean(loading)} onClick={reload}>
                                        {text('refresh')}
                                    </button>
                                </div>

                                {catalog && (
                                    <form onSubmit={prepareInbound} noValidate>
                                        <div className="ca-operation-fields">
                                            {select('AssetsTypeId', 'intakeType', catalog.types, false, {
                                                filterPlaceholder: text('intakeTypeFilter'),
                                                filterThreshold: 12,
                                            })}
                                            {select('ModelId', 'model', models, loadingModels || !fields.AssetsTypeId, {
                                                filterPlaceholder: text('intakeModelFilter'),
                                                filterThreshold: 7,
                                            })}
                                            {input('AssetsNumber', 'number', {
                                                required: true,
                                                maxLength: 50,
                                                autoComplete: 'off',
                                                headerExtra: (
                                                    <button
                                                        type="button"
                                                        className="ca-mini-chip"
                                                        disabled={busy}
                                                        onClick={event => {
                                                            event.preventDefault();
                                                            patch('AssetsNumber', intake.generateIntakeAssetNumber());
                                                        }}
                                                    >
                                                        {text('intakeAutoNumber')}
                                                    </button>
                                                ),
                                            })}
                                            {input('AssetsDescribe', 'intakeDescription', { maxLength: 200, autoComplete: 'off' })}
                                            {input('UId', 'intakeUid', { maxLength: 100, autoComplete: 'off' })}
                                            {input('BuyTime', 'intakeBuyTime', { type: 'date', required: true })}
                                            {input('AssetsQa', 'intakeWarranty', {
                                                type: 'number',
                                                min: 0,
                                                step: 1,
                                                required: true,
                                                headerExtra: (
                                                    <span className="ca-field-chips">
                                                        {WARRANTY_PRESETS.map(preset => (
                                                            <button
                                                                type="button"
                                                                key={preset}
                                                                className="ca-mini-chip"
                                                                aria-pressed={String(fields.AssetsQa) === preset}
                                                                disabled={busy}
                                                                onClick={event => {
                                                                    event.preventDefault();
                                                                    patch('AssetsQa', preset);
                                                                }}
                                                            >
                                                                {preset === '0' ? '0' : `${preset}${text('intakeWarrantyUnit')}`}
                                                            </button>
                                                        ))}
                                                    </span>
                                                ),
                                            })}
                                            {input('AssetsPrice', 'intakePrice', { type: 'number', min: 0, step: '0.01' })}
                                            {select('StoreLocationId', 'returnStore', catalog.stores)}
                                            {select('SupplierId', 'intakeSupplier', catalog.suppliers)}
                                            {owner}
                                        </div>

                                        {loadingModels && <p role="status">{text('loading')}</p>}
                                        {Boolean(fields.AssetsTypeId) && !loadingModels && models.length === 0 && (
                                            <p role="status" className="ca-warning">{text('intakeNoModelsForType')}</p>
                                        )}
                                        {loadingModelDetail && <p role="status">{text('loading')}</p>}

                                        {modelDetail && (
                                            <section className="ca-operation-review">
                                                <h3>{text('intakeAttributes')}</h3>
                                                {modelDetail.height ? (
                                                    <p>{text('spaceHeight')} {'\u00b7'} <strong>{modelDetail.height} U</strong></p>
                                                ) : (
                                                    <p role="alert" className="ca-warning">{text('rackHeightMissing')}</p>
                                                )}
                                                {modelDetail.attrs.length > 0 && (
                                                    <dl className="ca-intake-review">
                                                        {modelDetail.attrs.map((row, index) => (
                                                            <div key={row.id || index}>
                                                                <dt>{cabinetText(row.AttrName)}</dt>
                                                                <dd>{cabinetText(row.AttributeVal) || '\u2014'}</dd>
                                                            </div>
                                                        ))}
                                                    </dl>
                                                )}
                                            </section>
                                        )}

                                        {canOneStopRack && (
                                            <section className="ca-intake-mode-box">
                                                <h3>{text('intakeModeSection')}</h3>
                                                <div className="ca-intake-mode-radios">
                                                    <label data-active={String(rackDirect)}>
                                                        <input
                                                            type="radio"
                                                            name="intake-rack-mode"
                                                            checked={rackDirect}
                                                            disabled={busy}
                                                            onChange={() => { setError(''); setRackDirect(true); }}
                                                        />
                                                        <span>{text('intakeModeOneStop')}</span>
                                                    </label>
                                                    <label data-active={String(!rackDirect)}>
                                                        <input
                                                            type="radio"
                                                            name="intake-rack-mode"
                                                            checked={!rackDirect}
                                                            disabled={busy}
                                                            onChange={() => { setError(''); setRackDirect(false); }}
                                                        />
                                                        <span>{text('intakeModeInboundOnly')}</span>
                                                    </label>
                                                </div>
                                                {renderRackPositionPicker(modelDetail && modelDetail.height)}
                                            </section>
                                        )}

                                        <div className="ca-intake-footer">
                                            <div className="ca-intake-footer-left">
                                                <button type="button" disabled={busy} onClick={() => selectStage('source')}>
                                                    {text('intakeBackToSource')}
                                                </button>
                                                {initial.session && (
                                                    <button type="button" disabled={busy} onClick={close}>
                                                        {text('intakeSaveDraft')}
                                                    </button>
                                                )}
                                            </div>
                                            <div className="ca-intake-footer-right">
                                                {missingNewFields.length > 0 && (
                                                    <span className="ca-intake-missing-hint" title={missingNewFields.join('\u3001')}>
                                                        {text('intakeMissingFieldsHint').replace('{fields}', missingNewFields.slice(0, 3).join('\u3001'))}
                                                    </span>
                                                )}
                                                <button
                                                    type="submit"
                                                    className="ca-operation-primary"
                                                    disabled={busy || !enabled || Boolean(loading) || loadingModelDetail}
                                                >
                                                    {text('operationReview')}
                                                </button>
                                            </div>
                                        </div>
                                    </form>
                                )}
                            </>
                        )}

                        {stage === 'stock' && (
                            <>
                                <form className="ca-tools" onSubmit={searchStock}>
                                    <input
                                        aria-label={text('intakeStockSearch')}
                                        placeholder={text('intakeStockSearch')}
                                        value={search}
                                        maxLength={120}
                                        onChange={event => setSearch(event.target.value)}
                                    />
                                    <button type="submit" disabled={Boolean(loading)}>{text('rackSearchButton')}</button>
                                    <button type="button" disabled={Boolean(loading)} onClick={reload}>{text('refresh')}</button>
                                </form>
                                {listing && (
                                    <>
                                        <div className="ca-rack-candidates">
                                            {listing.rows.map(row => (
                                                <button
                                                    type="button"
                                                    key={idOf(row)}
                                                    disabled={!enabled || Boolean(loading)}
                                                    onClick={() => beginOutbound(row)}
                                                >
                                                    {assetIdentity(row)}
                                                </button>
                                            ))}
                                            {!listing.rows.length && <p>{text('intakeStockEmpty')}</p>}
                                        </div>
                                        <div className="ca-history-pagination">
                                            <button
                                                type="button"
                                                disabled={Boolean(loading) || page <= 1}
                                                onClick={() => setPage(value => value - 1)}
                                            >
                                                {text('historyPrevious')}
                                            </button>
                                            <span>{page} / {listing.pages}</span>
                                            <button
                                                type="button"
                                                disabled={Boolean(loading) || page >= listing.pages}
                                                onClick={() => setPage(value => value + 1)}
                                            >
                                                {text('historyNext')}
                                            </button>
                                        </div>
                                    </>
                                )}
                                <div className="ca-intake-footer">
                                    <div className="ca-intake-footer-left">
                                        <button type="button" disabled={busy} onClick={() => selectStage('source')}>
                                            {text('intakeBackToSource')}
                                        </button>
                                    </div>
                                </div>
                            </>
                        )}

                        {stage === 'outbound' && asset && (
                            <form onSubmit={prepareOutbound} noValidate>
                                <p className="ca-hint">
                                    {text(canOneStopRack ? 'intakeOneStopStockImpact' : 'intakeOutboundImpact')}
                                </p>
                                <p className="ca-operation-identity">{assetIdentity(asset)}</p>
                                {loadingModelDetail && <p role="status">{text('loading')}</p>}
                                {stockModelDetail && (
                                    <p className="ca-hint">
                                        {text('spaceHeight')} {'\u00b7'} <strong>{stockModelDetail.height ? `${stockModelDetail.height} U` : text('rackHeightMissing')}</strong>
                                    </p>
                                )}
                                <div className="ca-operation-fields">{owner}</div>
                                {renderRackPositionPicker(stockModelDetail && stockModelDetail.height)}
                                <div className="ca-intake-footer">
                                    <div className="ca-intake-footer-left">
                                        <button type="button" disabled={busy} onClick={() => selectStage('stock')}>
                                            {text('operationBack')}
                                        </button>
                                        <button type="button" disabled={busy} onClick={() => selectStage('source')}>
                                            {text('intakeBackToSource')}
                                        </button>
                                    </div>
                                    <div className="ca-intake-footer-right">
                                        {missingOutboundFields.length > 0 && (
                                            <span className="ca-intake-missing-hint">
                                                {text('intakeMissingFieldsHint').replace('{fields}', missingOutboundFields.join('\u3001'))}
                                            </span>
                                        )}
                                        <button
                                            type="submit"
                                            className="ca-operation-primary"
                                            disabled={busy || !enabled || Boolean(loading) || loadingModelDetail}
                                        >
                                            {text('operationReview')}
                                        </button>
                                    </div>
                                </div>
                            </form>
                        )}

                        {stage === 'stored' && (
                            <section className="ca-operation-review">
                                <h3>{text('intakeStored')}</h3>
                                <p>{assetIdentity(asset)}</p>
                                <div className="ca-intake-footer">
                                    <div className="ca-intake-footer-left">
                                        <button type="button" onClick={close}>{text('intakeClose')}</button>
                                    </div>
                                    <div className="ca-intake-footer-right">
                                        <button
                                            type="button"
                                            disabled={!enabled}
                                            className="ca-operation-primary"
                                            onClick={() => beginOutbound(asset)}
                                        >
                                            {text('intakeContinueOutbound')}
                                        </button>
                                    </div>
                                </div>
                            </section>
                        )}

                        {stage === 'pending' && (
                            <section className="ca-operation-review">
                                <h3>{text('intakeOutboundDone')}</h3>
                                <p>{assetIdentity(asset)}</p>
                                <div className="ca-intake-footer">
                                    <div className="ca-intake-footer-left">
                                        <button type="button" onClick={close}>{text('intakeClose')}</button>
                                    </div>
                                    <div className="ca-intake-footer-right">
                                        <button
                                            type="button"
                                            disabled={!enabled}
                                            className="ca-operation-primary"
                                            onClick={handoff}
                                        >
                                            {text('intakeContinueRack')}
                                        </button>
                                    </div>
                                </div>
                            </section>
                        )}
                    </>
                )}
            </div>
            {catalogModal && (
                <Modal
                    open
                    centered
                    title={`${text('intakeCatalogModalTitle')} \u00b7 ${text(catalogModal.label)}`}
                    width={1180}
                    footer={null}
                    onCancel={() => {
                        setCatalogModal(null);
                        reload();
                    }}
                    maskClosable={false}
                    zIndex={2400}
                    className={`cabinet-assets-modal ca-catalog-modal ${appearance.className}`}
                    style={appearance.style}
                >
                    <div
                        className="ca-catalog-shell"
                        onClick={event => event.stopPropagation()}
                        onKeyDown={event => { if (event.key !== 'Escape') event.stopPropagation(); }}
                        onWheel={event => event.stopPropagation()}
                    >
                        <div className="ca-catalog-toolbar">
                            <div className="ca-catalog-tabs" role="tablist" aria-label={text('intakeCatalogModalTitle')}>
                                {catalogPages.map(([label, path]) => (
                                    <button
                                        type="button"
                                        role="tab"
                                        key={label}
                                        aria-selected={catalogModal.path === path}
                                        data-catalog-tab={path}
                                        onClick={() => {
                                            setCatalogModal({ label, path });
                                            setCatalogFrameKey(n => n + 1);
                                        }}
                                    >
                                        {text(label)}
                                    </button>
                                ))}
                            </div>
                            <div className="ca-catalog-toolbar-actions">
                                <button type="button" onClick={() => setCatalogFrameKey(n => n + 1)}>
                                    {text('refresh')}
                                </button>
                                <button
                                    type="button"
                                    className="ca-operation-primary"
                                    onClick={() => {
                                        setCatalogModal(null);
                                        reload();
                                    }}
                                >
                                    {text('intakeCatalogDone')}
                                </button>
                            </div>
                        </div>
                        <iframe
                            key={`${catalogModal.path}:${catalogFrameKey}`}
                            className="ca-catalog-frame"
                            src={buildMainApiUrl(catalogModal.path)}
                            title={text(catalogModal.label)}
                        />
                    </div>
                </Modal>
            )}
        </Modal>
    );
}
