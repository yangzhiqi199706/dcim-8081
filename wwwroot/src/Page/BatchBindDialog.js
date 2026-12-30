import { inventory, replacementRows, chosenReplacements, readSnapshots } from './bindingInventory';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, ConfigProvider, Select, Checkbox, message, theme } from 'antd';
import Close from '@mui/icons-material/Close';
import { t } from '../i18n';
import {
    replaceDeviceAcrossShapes,
} from './dataEnhancements';
import { loadPickerDevicePoints, loadPickerDevices } from './PointBindPicker';
import {
    applyMultiDeviceBatchBinding,
    autoMatchDeviceAssignments,
    autoMatchSlotAssignments,
    collectBindGroupsAndSlots,
} from './multiDeviceBatchBind';

const batchDialogTheme = {
    ...(theme && theme.darkAlgorithm ? { algorithm: theme.darkAlgorithm } : {}),
    token: {
        colorPrimary: '#2DD4BF',
        colorBgContainer: '#141C26',
        colorBgElevated: '#1F2B38',
        colorText: '#E8EDF3',
        colorTextPlaceholder: '#7E93AB',
        colorBorder: '#3B4A5E',
        borderRadius: 6,
    },
};

const AGG_MODE_KEYS = ['avg', 'sum', 'max', 'min', 'countEq'];

const toIdArray = (val) => {
    if (Array.isArray(val)) {
        return [...new Set(val.map((v) => String(v || '').trim()).filter(Boolean))];
    }
    if (val !== undefined && val !== null && String(val).trim() !== '') {
        return [String(val).trim()];
    }
    return [];
};

const buildPointOptionKey = (pt) => {
    const raw = String((pt && pt.name) || '').trim();
    const ct = String((pt && (pt.cmdtype || pt.CommandType)) || '').trim();
    return `${raw}::${ct}`;
};

export default function BatchBindDialog(props) {
    if (!props.open) return null;
    // Discard pending device choices, point overrides and requests with the scope.
    return <BatchBindSession key={JSON.stringify([props.scopeIds, props.sourceHost])} {...props} />;
}

function BatchBindSession({ open, shapes, scopeIds, sourceHost, onClose, onApply }) {
    const [tab, setTab] = useState('template');
    const [devices, setDevices] = useState([]);
    const [loadingDevices, setLoadingDevices] = useState(false);
    const [defaultDeviceId, setDefaultDeviceId] = useState('');
    const [groupDeviceMap, setGroupDeviceMap] = useState({});
    const [groupAggregateMap, setGroupAggregateMap] = useState({});
    const [multiModeGroups, setMultiModeGroups] = useState({});
    const [slotDeviceMap, setSlotDeviceMap] = useState({});
    const [expandedSlotDevTokens, setExpandedSlotDevTokens] = useState({});
    const [pointOverrides, setPointOverrides] = useState({});
    const [pointsByDeviceId, setPointsByDeviceId] = useState({});
    const [loadingDevicePointIds, setLoadingDevicePointIds] = useState({});
    const [preserveBound, setPreserveBound] = useState(false);
    const [bindAlarmScope, setBindAlarmScope] = useState(true);
    const [groupQuery, setGroupQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [displayGroupCount, setDisplayGroupCount] = useState(40);
    const [replacePairs, setReplacePairs] = useState({});
    const autoHintAppliedRef = useRef(false);
    const inFlightPointIdsRef = useRef(new Set());
    const sessionIdRef = useRef(0);

    const { groups, slots } = useMemo(
        () => collectBindGroupsAndSlots(shapes || [], scopeIds),
        [shapes, scopeIds]
    );
    const scopedShapes = useMemo(() => {
        const set = Array.isArray(scopeIds) ? new Set(scopeIds) : null;
        return (shapes || []).filter(s => s && (!set || set.has(s.id)));
    }, [shapes, scopeIds]);

    const entries = useMemo(() => inventory(scopedShapes, null, { editableOnly: true }), [scopedShapes]);
    const lockedCount = scopedShapes.filter(s => s.draggable === false).length;
    const alarmCount = scopedShapes.filter(s => s.draggable !== false && s.moduleJson && s.moduleJson.children &&
        s.moduleJson.children[0] && s.moduleJson.children[0].className === 'alarmList').length;
    const [remoteLists, setRemoteLists] = useState(new Map());
    useEffect(() => {
        let active = true;
        setRemoteLists(new Map());
        if (!sourceHost && tab === 'replace' && entries.some(row => row.host)) {
            readSnapshots(entries, host => host ? loadPickerDevices(host) : null)
                .then(lists => { if (active) setRemoteLists(lists); });
        }
        return () => { active = false; };
    }, [entries, tab, sourceHost]);
    const rows = useMemo(() => {
        const lists = new Map(remoteLists).set('', devices);
        if (sourceHost) entries.forEach(row => lists.set(row.host, devices));
        return replacementRows(entries, lists);
    }, [entries, remoteLists, devices, sourceHost]);

    const replacements = chosenReplacements(rows, replacePairs);
    const changeCount = entries.reduce((count, row, index) => {
        const target = replacePairs[row.token];
        return count + (target && target !== row.id && rows[index].options.some(d => d.value === target) ? row.count : 0);
    }, 0);

    useEffect(() => {
        sessionIdRef.current += 1;
        inFlightPointIdsRef.current.clear();
        if (!open) return undefined;
        setTab('template');
        setDefaultDeviceId('');
        setGroupDeviceMap({});
        setGroupAggregateMap({});
        setMultiModeGroups({});
        setSlotDeviceMap({});
        setExpandedSlotDevTokens({});
        setPointOverrides({});
        setPointsByDeviceId({});
        setLoadingDevicePointIds({});
        setGroupQuery('');
        setStatusFilter('all');
        setDisplayGroupCount(40);
        setReplacePairs({});
        autoHintAppliedRef.current = false;

        const curSession = sessionIdRef.current;
        setDevices([]);
        setLoadingDevices(true);
        loadPickerDevices(sourceHost || '')
            .then((list) => {
                if (sessionIdRef.current === curSession) setDevices(Array.isArray(list) ? list : []);
            })
            .catch(() => {
                if (sessionIdRef.current === curSession) setDevices([]);
            })
            .finally(() => {
                if (sessionIdRef.current === curSession) setLoadingDevices(false);
            });
        return () => {
            sessionIdRef.current += 1;
            inFlightPointIdsRef.current.clear();
        };
    }, [open, sourceHost]);

    // Auto-apply explicit AI templateDevice hints once when devices finish loading
    useEffect(() => {
        if (!open || loadingDevices || devices.length === 0 || autoHintAppliedRef.current) return;
        autoHintAppliedRef.current = true;
        const explicitGroups = groups.filter((g) => Boolean(g.explicitTemplateDevice));
        const hasExplicitSlots = groups.some((g) => g.slots.some((sl) => Boolean(sl.explicitTemplateDevice)));
        if (explicitGroups.length === 0 && !hasExplicitSlots) return;

        const matchedGroups = autoMatchDeviceAssignments(explicitGroups, devices);
        const matchedSlots = autoMatchSlotAssignments(groups, devices);
        if (Object.keys(matchedGroups).length > 0) {
            setGroupDeviceMap((prev) => ({ ...matchedGroups, ...prev }));
            const multiFlags = {};
            Object.keys(matchedGroups).forEach((gid) => {
                if (Array.isArray(matchedGroups[gid]) && matchedGroups[gid].length > 1) {
                    multiFlags[gid] = true;
                }
            });
            if (Object.keys(multiFlags).length > 0) {
                setMultiModeGroups((prev) => ({ ...multiFlags, ...prev }));
            }
        }
        if (Object.keys(matchedSlots).length > 0) {
            setSlotDeviceMap((prev) => ({ ...matchedSlots, ...prev }));
            const expanded = {};
            Object.keys(matchedSlots).forEach((tok) => { expanded[tok] = true; });
            setExpandedSlotDevTokens((prev) => ({ ...expanded, ...prev }));
        }
    }, [open, loadingDevices, devices, groups]);

    // Collect all unique device IDs currently assigned anywhere
    const activeAssignedDeviceIds = useMemo(() => {
        const set = new Set();
        if (defaultDeviceId) set.add(String(defaultDeviceId));
        Object.values(groupDeviceMap).forEach((val) => {
            toIdArray(val).forEach((id) => set.add(id));
        });
        Object.values(slotDeviceMap).forEach((val) => {
            toIdArray(val).forEach((id) => set.add(id));
        });
        return [...set];
    }, [defaultDeviceId, groupDeviceMap, slotDeviceMap]);

    // Load points in parallel for any assigned device not yet cached in state
    useEffect(() => {
        if (!open || devices.length === 0 || activeAssignedDeviceIds.length === 0) return;
        const missingIds = activeAssignedDeviceIds.filter((id) => (
            !Object.prototype.hasOwnProperty.call(pointsByDeviceId, id)
            && !inFlightPointIdsRef.current.has(id)
        ));
        if (missingIds.length === 0) return;

        const targetDevs = missingIds
            .map((id) => devices.find((d) => String(d.id) === String(id)))
            .filter(Boolean);
        if (targetDevs.length === 0) return;

        const curSession = sessionIdRef.current;
        targetDevs.forEach((d) => inFlightPointIdsRef.current.add(String(d.id)));
        setLoadingDevicePointIds((prev) => {
            const next = { ...prev };
            targetDevs.forEach((d) => { next[String(d.id)] = true; });
            return next;
        });

        Promise.all(
            targetDevs.map((dev) => (
                loadPickerDevicePoints(dev, sourceHost || '')
                    .then((list) => ({ id: String(dev.id), list: Array.isArray(list) ? list : [] }))
                    .catch(() => ({ id: String(dev.id), list: [] }))
            ))
        ).then((results) => {
            if (sessionIdRef.current !== curSession) return;
            results.forEach(({ id }) => inFlightPointIdsRef.current.delete(id));
            setPointsByDeviceId((prev) => {
                const next = { ...prev };
                results.forEach(({ id, list }) => { next[id] = list; });
                return next;
            });
            setLoadingDevicePointIds((prev) => {
                const next = { ...prev };
                results.forEach(({ id }) => { delete next[id]; });
                return next;
            });
        });
    }, [open, devices, activeAssignedDeviceIds, pointsByDeviceId, sourceHost]);

    const loadingAnyPoints = Object.keys(loadingDevicePointIds).length > 0;

    const deviceOptions = useMemo(() => devices.map((d) => ({
        value: String(d.id),
        label: `${d.DeviceName || d.id} (#${d.id})`,
    })), [devices]);

    const deviceById = useMemo(() => {
        const map = new Map();
        devices.forEach((d) => map.set(String(d.id), d));
        return map;
    }, [devices]);

    const pointOptionsByDeviceId = useMemo(() => {
        const out = {};
        Object.keys(pointsByDeviceId).forEach((devId) => {
            const pts = pointsByDeviceId[devId] || [];
            const seen = new Set();
            const opts = [];
            pts.forEach((pt) => {
                if (!pt || !pt.name) return;
                const pk = buildPointOptionKey(pt);
                if (seen.has(pk)) return;
                seen.add(pk);
                const ct = pt.cmdtype || pt.CommandType || '';
                opts.push({
                    value: pk,
                    label: `${pt.name}${ct ? ` [${ct}]` : ''}`,
                });
            });
            out[devId] = opts;
        });
        return out;
    }, [pointsByDeviceId]);

    const aggModeOptions = useMemo(() => AGG_MODE_KEYS.map((mode) => ({
        value: mode,
        label: t(`batchBind.agg_${mode}`),
    })), []);

    const previewMatch = useMemo(() => {
        if (!open || loadingDevices) return null;
        return applyMultiDeviceBatchBinding(shapes, {
            defaultDeviceId,
            groupDeviceMap,
            groupAggregateMap,
            slotDeviceMap,
            pointOverrides,
            devices,
            pointsByDeviceId,
            sourceHost: sourceHost || '',
            scopeIds,
            preserveBound,
            bindAlarmScope,
        });
    }, [
        open,
        loadingDevices,
        shapes,
        defaultDeviceId,
        groupDeviceMap,
        groupAggregateMap,
        slotDeviceMap,
        pointOverrides,
        devices,
        pointsByDeviceId,
        sourceHost,
        scopeIds,
        preserveBound,
        bindAlarmScope,
    ]);

    const detailByToken = useMemo(() => {
        const map = new Map();
        if (previewMatch && Array.isArray(previewMatch.details)) {
            previewMatch.details.forEach((d) => map.set(d.token, d));
        }
        return map;
    }, [previewMatch]);

    const filteredGroups = useMemo(() => {
        const q = String(groupQuery || '').trim().toLowerCase();
        return groups.filter((group) => {
            if (q) {
                const hay = [
                    group.fullTitle,
                    group.explicitTemplateDevice,
                    ...group.slots.map((s) => `${s.slotLabel} ${s.pointName}`),
                ].filter(Boolean).join(' ').toLowerCase();
                if (!hay.includes(q)) return false;
            }
            if (statusFilter === 'pending') {
                return group.slots.some((s) => {
                    const det = detailByToken.get(s.token);
                    return !det || (!det.hit && !det.preserved) || det.status === 'partial';
                });
            }
            if (statusFilter === 'ready') {
                return group.slots.every((s) => {
                    const det = detailByToken.get(s.token);
                    return Boolean(det && ((det.hit && det.status !== 'partial') || det.preserved));
                });
            }
            return true;
        });
    }, [groups, groupQuery, statusFilter, detailByToken]);

    if (!open) return null;

    const customAssignedCount = Object.keys(groupDeviceMap).filter((k) => toIdArray(groupDeviceMap[k]).length > 0).length
        + Object.keys(slotDeviceMap).filter((k) => toIdArray(slotDeviceMap[k]).length > 0).length;

    const handleAutoMatchDevices = () => {
        if (devices.length === 0 || groups.length === 0) return;
        const candidateGroups = preserveBound
            ? groups.filter((g) => g.slots.some((s) => !s.alreadyBound))
            : groups;
        const matchedGroups = autoMatchDeviceAssignments(candidateGroups, devices);
        const rawMatchedSlots = autoMatchSlotAssignments(candidateGroups, devices);
        const matchedSlots = {};
        Object.keys(rawMatchedSlots).forEach((tok) => {
            const slotObj = slots.find((s) => s.token === tok);
            if (!preserveBound || !(slotObj && slotObj.alreadyBound)) {
                matchedSlots[tok] = rawMatchedSlots[tok];
            }
        });
        const count = Object.keys(matchedGroups).length + Object.keys(matchedSlots).length;
        if (count === 0) {
            message.info(t('batchBind.autoMatchEmpty'));
            return;
        }
        setGroupDeviceMap((prev) => ({ ...prev, ...matchedGroups }));
        const multiFlags = {};
        Object.keys(matchedGroups).forEach((gid) => {
            if (Array.isArray(matchedGroups[gid]) && matchedGroups[gid].length > 1) {
                multiFlags[gid] = true;
            }
        });
        if (Object.keys(multiFlags).length > 0) {
            setMultiModeGroups((prev) => ({ ...prev, ...multiFlags }));
        }
        if (Object.keys(matchedSlots).length > 0) {
            setSlotDeviceMap((prev) => ({ ...prev, ...matchedSlots }));
            const expanded = {};
            Object.keys(matchedSlots).forEach((tok) => { expanded[tok] = true; });
            setExpandedSlotDevTokens((prev) => ({ ...prev, ...expanded }));
        }
        message.success(t('batchBind.autoMatchSummary').replace('{count}', String(count)));
    };

    const handleClearGroupDevices = () => {
        setGroupDeviceMap({});
        setSlotDeviceMap({});
        setMultiModeGroups({});
        setExpandedSlotDevTokens({});
        setPointOverrides({});
    };

    const handleToggleGroupMultiMode = (group) => {
        const gid = group.groupId;
        const nextMulti = !multiModeGroups[gid];
        setMultiModeGroups((prev) => ({ ...prev, [gid]: nextMulti }));
        setGroupDeviceMap((prev) => {
            const cur = toIdArray(prev[gid]);
            const fallback = cur.length > 0 ? cur : (defaultDeviceId ? [String(defaultDeviceId)] : []);
            if (nextMulti) {
                return { ...prev, [gid]: fallback };
            }
            return { ...prev, [gid]: fallback[0] || '' };
        });
    };

    const handleApplyTemplateBind = () => {
        if (!previewMatch || previewMatch.matchedCount === 0) return;
        onApply(previewMatch.shapes);
        message.success(
            t('batchBind.appliedSummary')
                .replace('{matched}', String(previewMatch.matchedCount))
                .replace('{unmatched}', String(previewMatch.unmatchedCount))
        );
        onClose();
    };

    const handleApplyReplace = () => {
        if (!replacements.length) return;
        const res = replaceDeviceAcrossShapes(shapes, replacements, scopeIds);
        if (!res.updatedCount) return;
        onApply(res.shapes);
        message.success(t('batchBind.replacedSummary').replace('{count}', String(res.updatedCount)));
        onClose();
    };


    const defaultDevObj = defaultDeviceId ? deviceById.get(String(defaultDeviceId)) : null;
    const groupSelectPlaceholder = defaultDevObj
        ? t('batchBind.followDefaultDevice').replace('{name}', defaultDevObj.DeviceName || String(defaultDevObj.id))
        : t('batchBind.selectGroupDevice');

    const renderSlotStatus = (det) => {
        if (!det) return null;
        if (det.status === 'preserved') {
            return <span style={{ color: '#8BB8FF', fontSize: 11.5 }}>{t('batchBind.statusPreserved')}</span>;
        }
        if (det.status === 'unassigned') {
            return <span style={{ color: '#7E93AB', fontSize: 11.5 }}>{t('batchBind.statusUnassigned')}</span>;
        }
        if (det.status === 'loading') {
            return <span style={{ color: '#47DCFF', fontSize: 11.5 }}>{t('batchBind.statusLoading')}</span>;
        }
        if (Array.isArray(det.deviceIds) && det.deviceIds.length > 1) {
            const hitLen = Array.isArray(det.hits) ? det.hits.length : 0;
            const ok = hitLen === det.deviceIds.length && hitLen > 0;
            return (
                <span style={{ color: ok ? '#5EEAD4' : '#FFBF69', fontSize: 11.5 }}>
                    {t('batchBind.statusAggregated')
                        .replace('{matched}', String(hitLen))
                        .replace('{total}', String(det.deviceIds.length))}
                </span>
            );
        }
        const ok = Boolean(det.hit && !det.retained);
        return (
            <span style={{ color: ok ? '#5EEAD4' : '#FFBF69', fontSize: 11.5 }}>
                {t(`assist.${det.status}`)}
                {det.retained ? ` / ${t('assist.retained')}` : ''}
            </span>
        );
    };

    return (
        <ConfigProvider theme={batchDialogTheme}>
            <div
                className="iw-batch-modal-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label={t('batchBind.title')}
                onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
            >
                <div className="iw-batch-modal">
                    <div className="iw-batch-modal-header">
                        <span>{t('batchBind.title')}</span>
                        <button type="button" className="iw-editor-mini-btn" aria-label={t('common.close')} onClick={onClose}>
                            <Close fontSize="small" />
                        </button>
                    </div>
                    <div className="iw-batch-modal-body">
                    <div className="iw-batch-summary" role="status">
                        {t('bulkHost.scope')
                            .replace('{scope}', t(Array.isArray(scopeIds) ? 'bulkHost.selection' : 'bulkHost.page'))
                            .replace('{count}', scopedShapes.length - lockedCount)
                            .replace('{locked}', lockedCount)}
                        {tab === 'template' && !!alarmCount && bindAlarmScope &&
                            <div>{t('bulkHost.alarm').replace('{count}', alarmCount)}</div>}
                        {tab === 'replace' && !!changeCount &&
                            <div>{t('bulkHost.replacements').replace('{count}', changeCount)}</div>}
                    </div>
                        <div className="iw-batch-tabs">
                            <button
                                type="button"
                                className={`iw-batch-tab${tab === 'template' ? ' is-active' : ''}`}
                                onClick={() => setTab('template')}
                            >
                                {t('batchBind.tabTemplate')} ({slots.length})
                            </button>
                            <button
                                type="button"
                                className={`iw-batch-tab${tab === 'replace' ? ' is-active' : ''}`}
                                onClick={() => setTab('replace')}
                            >
                                {t('batchBind.tabReplace')} ({rows.length})
                            </button>
                        </div>

                        {tab === 'template' ? (
                            <div>
                                <div style={{ marginBottom: 8, fontSize: 12, color: '#9DBCE8' }}>
                                    {t('batchBind.multiTemplateHint')}
                                </div>

                                <div className="iw-batch-toolbar">
                                    <label style={{ fontSize: 12.5, color: '#DCEBFF', whiteSpace: 'nowrap' }}>
                                        {t('batchBind.defaultDevice')}
                                    </label>
                                    <Select
                                        showSearch
                                        allowClear
                                        loading={loadingDevices}
                                        style={{ flex: 1, minWidth: 220 }}
                                        popupClassName="iw-batch-select-dropdown"
                                        dropdownStyle={{ zIndex: 100100 }}
                                        placeholder={t('batchBind.selectDefaultDevice')}
                                        value={defaultDeviceId || undefined}
                                        onChange={(val) => setDefaultDeviceId(val || '')}
                                        optionFilterProp="label"
                                        options={deviceOptions}
                                    />
                                    <Button
                                        size="small"
                                        disabled={loadingDevices || devices.length === 0 || groups.length === 0}
                                        onClick={handleAutoMatchDevices}
                                    >
                                        {t('batchBind.autoMatchDevices')}
                                    </Button>
                                    {customAssignedCount > 0 && (
                                        <Button size="small" onClick={handleClearGroupDevices}>
                                            {t('batchBind.clearGroupDevices')}
                                        </Button>
                                    )}
                                </div>

                                <div className="iw-batch-options-row">
                                    <Checkbox checked={preserveBound} onChange={(e) => setPreserveBound(e.target.checked)}>
                                        <span style={{ color: '#DCEBFF', fontSize: 12 }}>{t('batchBind.preserveBound')}</span>
                                    </Checkbox>
                                    <Checkbox checked={bindAlarmScope} onChange={(e) => setBindAlarmScope(e.target.checked)}>
                                        <span style={{ color: '#DCEBFF', fontSize: 12 }}>{t('batchBind.bindAlarmScopeMulti')}</span>
                                    </Checkbox>
                                </div>

                                <div className="iw-batch-summary">
                                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                                        <span>
                                            {t('batchBind.detectedGroupsAndTargets')
                                                .replace('{groups}', String(groups.length))
                                                .replace('{count}', String(slots.length))}
                                        </span>
                                        {activeAssignedDeviceIds.length > 0 && (
                                            <span style={{ color: '#7CE8FF' }}>
                                                {t('batchBind.activeDevicesCount').replace('{count}', String(activeAssignedDeviceIds.length))}
                                            </span>
                                        )}
                                    </div>
                                    {loadingAnyPoints && <div style={{ color: '#47DCFF' }}>{t('batchBind.loadingPoints')}</div>}
                                    {previewMatch && (previewMatch.matchedCount > 0 || activeAssignedDeviceIds.length > 0 || previewMatch.preservedCount > 0) && (
                                        <div style={{ color: '#34E5B8', marginTop: 2 }}>
                                            {t('batchBind.matchPreview')
                                                .replace('{matched}', String(previewMatch.matchedCount))
                                                .replace('{unmatched}', String(previewMatch.unmatchedCount))}
                                            {previewMatch.preservedCount > 0
                                                ? ` · ${t('batchBind.preservedPreview').replace('{count}', String(previewMatch.preservedCount))}`
                                                : ''}
                                        </div>
                                    )}

                                    {groups.length > 3 && (
                                        <div className="iw-batch-filter-bar">
                                            <input
                                                type="text"
                                                className="iw-batch-filter-input"
                                                placeholder={t('batchBind.filterGroupsPlaceholder')}
                                                value={groupQuery}
                                                onChange={(e) => setGroupQuery(e.target.value)}
                                            />
                                            <div className="iw-batch-filter-pills">
                                                {['all', 'pending', 'ready'].map((key) => (
                                                    <button
                                                        key={key}
                                                        type="button"
                                                        className={`iw-batch-pill-btn${statusFilter === key ? ' is-active' : ''}`}
                                                        onClick={() => setStatusFilter(key)}
                                                    >
                                                        {t(`batchBind.filter_${key}`)}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {filteredGroups.length > 0 && (
                                        <div className="iw-batch-group-list">
                                            {filteredGroups.slice(0, displayGroupCount).map((group) => {
                                                const rawAssigned = groupDeviceMap[group.groupId];
                                                const assignedIds = toIdArray(rawAssigned);
                                                const isMulti = Boolean(
                                                    group.supportsMultiDevice
                                                    && (multiModeGroups[group.groupId] || assignedIds.length > 1)
                                                );
                                                const showAggModeSelect = isMulti && group.className !== 'Echart';
                                                const curAggMode = groupAggregateMap[group.groupId] || group.defaultAggregateMode || 'avg';

                                                return (
                                                    <div
                                                        key={group.groupId}
                                                        className={`iw-batch-group-card${assignedIds.length > 0 ? ' has-custom-device' : ''}`}
                                                    >
                                                        <div className="iw-batch-group-head">
                                                            <div className="iw-batch-group-title-wrap">
                                                                <span className="iw-batch-group-title" title={String(group.shapeId)}>
                                                                    {group.fullTitle}
                                                                </span>
                                                                {group.explicitTemplateDevice && (
                                                                    <span className="iw-batch-chip is-hint">
                                                                        AI: {group.explicitTemplateDevice}
                                                                    </span>
                                                                )}
                                                                {group.existingDeviceIds.length > 0 && (
                                                                    <span className="iw-batch-chip is-bound">
                                                                        {t('batchBind.alreadyBoundChip').replace('{ids}', group.existingDeviceIds.map((id) => `#${id}`).join(','))}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="iw-batch-group-controls">
                                                                {group.supportsMultiDevice && (
                                                                    <button
                                                                        type="button"
                                                                        className={`iw-batch-agg-toggle${isMulti ? ' is-active' : ''}`}
                                                                        onClick={() => handleToggleGroupMultiMode(group)}
                                                                    >
                                                                        {t('batchBind.multiAggToggle')}
                                                                    </button>
                                                                )}
                                                                {showAggModeSelect && (
                                                                    <Select
                                                                        size="small"
                                                                        style={{ width: 118 }}
                                                                        popupClassName="iw-batch-select-dropdown"
                                                                        dropdownStyle={{ zIndex: 100100 }}
                                                                        value={curAggMode}
                                                                        onChange={(val) => setGroupAggregateMap((prev) => ({ ...prev, [group.groupId]: val }))}
                                                                        options={aggModeOptions}
                                                                    />
                                                                )}
                                                                {isMulti ? (
                                                                    <Select
                                                                        mode="multiple"
                                                                        maxTagCount={1}
                                                                        maxTagTextLength={14}
                                                                        showSearch
                                                                        allowClear
                                                                        size="small"
                                                                        style={{ width: 295 }}
                                                                        popupClassName="iw-batch-select-dropdown"
                                                                        dropdownStyle={{ zIndex: 100100 }}
                                                                        placeholder={t('batchBind.selectMultiDevices')}
                                                                        value={assignedIds}
                                                                        onChange={(vals) => setGroupDeviceMap((prev) => ({
                                                                            ...prev,
                                                                            [group.groupId]: Array.isArray(vals) ? vals : [],
                                                                        }))}
                                                                        optionFilterProp="label"
                                                                        options={deviceOptions}
                                                                    />
                                                                ) : (
                                                                    <Select
                                                                        showSearch
                                                                        allowClear
                                                                        size="small"
                                                                        style={{ minWidth: 220, maxWidth: 310 }}
                                                                        popupClassName="iw-batch-select-dropdown"
                                                                        dropdownStyle={{ zIndex: 100100 }}
                                                                        placeholder={groupSelectPlaceholder}
                                                                        value={assignedIds[0] || undefined}
                                                                        onChange={(val) => setGroupDeviceMap((prev) => ({
                                                                            ...prev,
                                                                            [group.groupId]: val || '',
                                                                        }))}
                                                                        optionFilterProp="label"
                                                                        options={deviceOptions}
                                                                    />
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="iw-batch-slot-list">
                                                            {group.slots.map((slot) => {
                                                                const det = detailByToken.get(slot.token);
                                                                const slotDevId = toIdArray(slotDeviceMap[slot.token])[0] || '';
                                                                const showSlotDev = Boolean(expandedSlotDevTokens[slot.token] || slotDevId);
                                                                const effIds = det && Array.isArray(det.deviceIds) ? det.deviceIds : [];
                                                                const singleDevId = effIds.length === 1 ? effIds[0] : '';
                                                                const slotPtOptions = singleDevId ? (pointOptionsByDeviceId[singleDevId] || []) : [];
                                                                const selectedPtKey = det && det.hit && singleDevId
                                                                    ? buildPointOptionKey(det.hit)
                                                                    : undefined;

                                                                return (
                                                                    <div key={slot.token} className="iw-batch-slot-row">
                                                                        <div className="iw-batch-slot-meta">
                                                                            <span className="iw-batch-slot-label">{slot.slotLabel}</span>
                                                                            {slot.pointName !== slot.slotLabel && (
                                                                                <span className="iw-batch-slot-point">{slot.pointName}</span>
                                                                            )}
                                                                            {renderSlotStatus(det)}
                                                                        </div>
                                                                        <div className="iw-batch-slot-actions">
                                                                            {group.slots.length > 1 && !isMulti && (
                                                                                <button
                                                                                    type="button"
                                                                                    className={`iw-batch-slot-dev-btn${showSlotDev ? ' is-active' : ''}`}
                                                                                    onClick={() => {
                                                                                        if (showSlotDev && slotDevId) {
                                                                                            setSlotDeviceMap((prev) => {
                                                                                                const next = { ...prev };
                                                                                                delete next[slot.token];
                                                                                                return next;
                                                                                            });
                                                                                        }
                                                                                        setExpandedSlotDevTokens((prev) => ({
                                                                                            ...prev,
                                                                                            [slot.token]: !showSlotDev,
                                                                                        }));
                                                                                    }}
                                                                                >
                                                                                    {t('batchBind.slotDeviceBtn')}
                                                                                </button>
                                                                            )}
                                                                            {showSlotDev && !isMulti && (
                                                                                <Select
                                                                                    showSearch
                                                                                    allowClear
                                                                                    size="small"
                                                                                    style={{ width: 175 }}
                                                                                    popupClassName="iw-batch-select-dropdown"
                                                                                    dropdownStyle={{ zIndex: 100100 }}
                                                                                    placeholder={t('batchBind.selectSlotDevice')}
                                                                                    value={slotDevId || undefined}
                                                                                    onChange={(val) => setSlotDeviceMap((prev) => ({
                                                                                        ...prev,
                                                                                        [slot.token]: val || '',
                                                                                    }))}
                                                                                    optionFilterProp="label"
                                                                                    options={deviceOptions}
                                                                                />
                                                                            )}
                                                                            {singleDevId && slotPtOptions.length > 0 && det && det.status !== 'preserved' && (
                                                                                <Select
                                                                                    showSearch
                                                                                    allowClear
                                                                                    size="small"
                                                                                    style={{ width: 185 }}
                                                                                    popupClassName="iw-batch-select-dropdown"
                                                                                    dropdownStyle={{ zIndex: 100100 }}
                                                                                    optionFilterProp="label"
                                                                                    placeholder={t('assist.choose')}
                                                                                    value={selectedPtKey}
                                                                                    options={slotPtOptions}
                                                                                    onChange={(val) => setPointOverrides((prev) => ({
                                                                                        ...prev,
                                                                                        [slot.token]: val ? `${singleDevId}@@${val}` : '',
                                                                                    }))}
                                                                                />
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            {filteredGroups.length > displayGroupCount && (
                                                <Button size="small" onClick={() => setDisplayGroupCount((n) => n + 40)}>
                                                    {t('assist.more')}
                                                </Button>
                                            )}
                                        </div>
                                    )}

                                    {previewMatch && previewMatch.unmatchedNames.length > 0 && (
                                        <div style={{ color: '#F7B955', marginTop: 6 }}>
                                            {t('batchBind.unmatchedList')}: {previewMatch.unmatchedNames.slice(0, 10).join(', ')}
                                            {previewMatch.unmatchedNames.length > 10 ? ` (+${previewMatch.unmatchedNames.length - 10})` : ''}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div>
                                <div style={{ marginBottom: 8, fontSize: 12, color: '#9DBCE8' }}>
                                    {t('batchBind.replaceHint')}
                                </div>
                            {rows.length === 0 ? (
                                <div className="iw-batch-summary">{t('batchBind.noBoundDevices')}</div>
                            ) : (
                                rows.map(({ token: oldId, label: oldLabel, options, pinned }) => {
                                    return (
                                        <div key={oldId} className="iw-editor-row">
                                            <input readOnly value={oldLabel} title={oldLabel} style={{ background: '#141B23', color: '#B4C3D4', border: '1px solid #323D4B', padding: '5px 8px', borderRadius: 4 }} />
                                            <span>→</span>
                                            <Select
                                                showSearch
                                                allowClear
                                                loading={loadingDevices}
                                                style={{ flex: 1 }}
                                                popupClassName="iw-batch-select-dropdown"
                                                dropdownStyle={{ zIndex: 100100 }}
                                                placeholder={t(pinned ? 'assist.pinned' : options.length ? 'batchBind.selectReplacement' : 'assist.noSnapshot')}
                                                value={replacePairs[oldId] || undefined}
                                                onChange={(val) => setReplacePairs((prev) => ({ ...prev, [oldId]: val }))}
                                                optionFilterProp="label"
                                                options={options} disabled={!options.length}
                                            />
                                        </div>
                                    );
                                })
                            )}
                            </div>
                        )}
                    </div>
                    <div className="iw-batch-modal-footer">
                        <Button onClick={onClose}>{t('common.close')}</Button>
                        {tab === 'template' ? (
                            <Button
                                type="primary"
                                disabled={!previewMatch || previewMatch.matchedCount === 0 || loadingAnyPoints}
                                onClick={handleApplyTemplateBind}
                            >
                                {t('batchBind.applyBind')}
                            </Button>
                        ) : (
                            <Button
                                type="primary"
                                disabled={!replacements.length}
                                onClick={handleApplyReplace}
                            >
                                {t('batchBind.applyReplace')}
                            </Button>
                        )}
                    </div>
                </div>
            </div>
        </ConfigProvider>
    );
}
