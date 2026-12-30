import { AGGREGATE_MODES } from './dataEnhancements';

const normalizePointKey = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, '');

const normalizeMatchText = (value) => (
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[\s\-_./\\()[\]{}:;|,\uff0c\u3002\u3001\u00b7]+/g, '')
);

export const buildDevicePointLookup = (devicePoints) => {
    const list = Array.isArray(devicePoints) ? devicePoints : [];
    const exact = new Map();
    const norm = new Map();
    const byPointKey = new Map();
    list.forEach((pt, idx) => {
        if (!pt || !pt.name) return;
        const raw = String(pt.name).trim();
        const k = normalizePointKey(raw);
        const ct = String(pt.cmdtype || pt.CommandType || '').trim();
        const pk = `${raw}::${ct}`;
        if (!byPointKey.has(pk)) byPointKey.set(pk, pt);
        if (!byPointKey.has(String(idx))) byPointKey.set(String(idx), pt);
        exact.set(raw, [...(exact.get(raw) || []), pt]);
        norm.set(k, [...(norm.get(k) || []), pt]);
    });
    return { list, exact, norm, byPointKey };
};

export const buildDeviceBindingRecord = (device, point, options = {}) => {
    const {
        isMultiChart = false,
        alias = '',
        seriesName = '',
        sourceHost = '',
    } = options;
    const devId = String(device.id);
    const devName = device.DeviceName || device.name || devId;
    const type = String(device.LinkMode || device.type || '1');
    const src = device.SlaveID && device.ServerIP
        ? `${device.ServerIP}@${device.SlaveID}`
        : (device.src || '1');
    const cmdtype = point.cmdtype || point.CommandType || '';
    const effHost = device.sourceHost || sourceHost || '';
    const base = isMultiChart
        ? {
            devkey: devId,
            dev: devName,
            cmdtype,
            name: point.name,
            type,
            src,
        }
        : {
            key: devId,
            name: point.name,
            type,
            src,
            cmdtype,
        };
    if (effHost) base.sourceHost = effHost;
    if (alias) base.alias = alias;
    if (seriesName) base.seriesName = seriesName;
    return base;
};

const hasBoundKey = (dk) => Boolean(
    dk
    && typeof dk === 'object'
    && String(dk.key || dk.devkey || dk.deveventskey || dk.parkey || '').trim()
);

const extractBoundDeviceIds = (dkOrList) => {
    const list = Array.isArray(dkOrList) ? dkOrList : (dkOrList ? [dkOrList] : []);
    const ids = [];
    list.forEach((item) => {
        if (!hasBoundKey(item)) return;
        const id = String(item.key || item.devkey || item.deveventskey || '').trim();
        if (id && !ids.includes(id)) ids.push(id);
    });
    return ids;
};

const resolveShapeDisplayTitle = (shape, className) => {
    const mj = (shape && shape.moduleJson) || {};
    const mAttrs = mj.attrs || {};
    const titleWidgetClasses = [
        'kpiCard', 'trendKpiCard', 'pueGaugeCard', 'envSensorStrip', 'leakDetectorBar',
        'dataMatrix', 'signalGrid', 'cellArray', 'deviceCard', 'topoNode', 'panelCard',
        'dualArcGauge', 'comboBarLine', 'envRadarCard', 'spatialZoneMap',
    ];
    for (let i = 0; i < titleWidgetClasses.length; i += 1) {
        const cls = titleWidgetClasses[i];
        if (className === cls && mAttrs[cls] && mAttrs[cls].title) {
            return String(mAttrs[cls].title);
        }
    }
    if (className === 'progressBar' && mAttrs.progressBar && mAttrs.progressBar.label) {
        return String(mAttrs.progressBar.label);
    }
    const rawName = mj.moduleName || className || shape.id;
    return typeof rawName === 'string' && !rawName.startsWith('__i18n__.') ? rawName : (className || String(shape.id));
};

/**
 * Traverses scoped shapes and extracts logical device-binding groups and individual point slots.
 * When `mutator` is true, each slot includes an `apply(records, aggMode)` writer on the cloned shape.
 */
const scanShapeBindGroups = (shapes, scopeIds = null, cloneForWrite = false) => {
    const scopeSet = Array.isArray(scopeIds) && scopeIds.length > 0 ? new Set(scopeIds) : null;
    const groups = [];
    const groupMap = new Map();
    const workingShapes = (Array.isArray(shapes) ? shapes : []).map((rawShape) => {
        if (!rawShape || rawShape.draggable === false || !rawShape.moduleJson) return rawShape;
        if (scopeSet && !scopeSet.has(rawShape.id)) return rawShape;
        return cloneForWrite ? JSON.parse(JSON.stringify(rawShape)) : rawShape;
    });

    const ensureGroup = ({
        groupId,
        shapeId,
        shapeTitle,
        groupTitle,
        className,
        deviceHint = '',
        explicitTemplateDevice = '',
        supportsMultiDevice = false,
        defaultAggregateMode = 'avg',
        sequenceIndex = null,
    }) => {
        if (!groupMap.has(groupId)) {
            const g = {
                groupId,
                shapeId,
                shapeTitle,
                groupTitle,
                fullTitle: groupTitle && groupTitle !== shapeTitle ? `${shapeTitle} › ${groupTitle}` : shapeTitle,
                className,
                deviceHint: String(explicitTemplateDevice || deviceHint || '').trim(),
                explicitTemplateDevice: String(explicitTemplateDevice || '').trim(),
                supportsMultiDevice: Boolean(supportsMultiDevice),
                defaultAggregateMode: AGGREGATE_MODES.includes(defaultAggregateMode) ? defaultAggregateMode : 'avg',
                sequenceIndex,
                slots: [],
                existingDeviceIds: [],
            };
            groupMap.set(groupId, g);
            groups.push(g);
        }
        return groupMap.get(groupId);
    };

    const registerSlot = (group, slot) => {
        const existingIds = extractBoundDeviceIds(slot.currentBinding);
        existingIds.forEach((id) => {
            if (!group.existingDeviceIds.includes(id)) group.existingDeviceIds.push(id);
        });
        const fullSlot = {
            ...slot,
            groupId: group.groupId,
            shapeId: group.shapeId,
            shapeTitle: group.shapeTitle,
            groupTitle: group.groupTitle,
            fullGroupTitle: group.fullTitle,
            alreadyBound: existingIds.length > 0,
            existingDeviceIds: existingIds,
            supportsMultiDevice: Boolean(slot.supportsMultiDevice || group.supportsMultiDevice),
        };
        group.slots.push(fullSlot);
        return fullSlot;
    };

    const detectColumnOrientedMatrix = (matrixCfg) => {
        if (!matrixCfg || typeof matrixCfg !== 'object') return false;
        if (matrixCfg.groupBy === 'column') return true;
        if (matrixCfg.groupBy === 'row') return false;

        const cols = Array.isArray(matrixCfg.columns) ? matrixCfg.columns : [];
        const rows = Array.isArray(matrixCfg.rows) ? matrixCfg.rows : [];
        if (rows.length === 0) return false;

        if (cols.some((col) => Boolean(col && String(col.templateDevice || '').trim()))) {
            return true;
        }
        if (rows.some((row) => Boolean(row && String(row.templateDevice || '').trim()))) {
            return false;
        }
        if (cols.length < 2) return false;

        // Uniform per-column cell.templateDevice across >= 2 rows targeting >= 2 distinct devices
        const colDevSets = cols.map(() => new Set());
        let rowsWithCellDevs = 0;
        rows.forEach((row) => {
            if (!row || !Array.isArray(row.cells)) return;
            let rowHasDev = false;
            row.cells.forEach((cell, cIdx) => {
                if (!cell || !cell.templatePoint || cIdx >= cols.length) return;
                const devHint = String(cell.templateDevice || '').trim();
                if (devHint) {
                    colDevSets[cIdx].add(devHint);
                    rowHasDev = true;
                }
            });
            if (rowHasDev) rowsWithCellDevs += 1;
        });
        if (
            rowsWithCellDevs >= 2
            && colDevSets.every((s) => s.size <= 1)
            && new Set(colDevSets.map((s) => [...s][0]).filter(Boolean)).size >= 2
        ) {
            return true;
        }

        // Side-by-side multi-device comparison table: rows = metrics, columns = devices,
        // so >= 50% of multi-cell rows bind the same templatePoint across different columns.
        let multiCellRowCount = 0;
        let duplicatePointRowCount = 0;
        rows.forEach((row) => {
            if (!row || !Array.isArray(row.cells)) return;
            const rowPointKeys = [];
            row.cells.forEach((cell) => {
                if (!cell || !cell.templatePoint) return;
                const pk = normalizePointKey(cell.templatePoint);
                if (pk) rowPointKeys.push(pk);
            });
            if (rowPointKeys.length < 2) return;
            multiCellRowCount += 1;
            if (new Set(rowPointKeys).size < rowPointKeys.length) {
                duplicatePointRowCount += 1;
            }
        });

        return multiCellRowCount > 0 && (duplicatePointRowCount * 2 >= multiCellRowCount);
    };

    const registerMatrixBindGroups = (matrixCfg, opts) => {
        const {
            shapeId,
            shapeTitle,
            className,
            baseDev = '',
            groupPrefix,
            colGroupPrefix,
            cellGroupPrefix = null,
            tokenPrefix,
            titlePrefix = '',
        } = opts;
        const cols = Array.isArray(matrixCfg.columns) ? matrixCfg.columns : [];
        const rows = Array.isArray(matrixCfg.rows) ? matrixCfg.rows : [];

        if (detectColumnOrientedMatrix(matrixCfg)) {
            const maxCols = rows.reduce(
                (mx, r) => Math.max(mx, Array.isArray(r && r.cells) ? r.cells.length : 0),
                cols.length
            );
            for (let cIdx = 0; cIdx < maxCols; cIdx += 1) {
                const col = cols[cIdx] || {};
                const colLabel = col.label || col.id || `C${cIdx + 1}`;
                const cellDevsInCol = new Set();
                let boundCellsInCol = 0;
                rows.forEach((row) => {
                    const cell = row && Array.isArray(row.cells) ? row.cells[cIdx] : null;
                    if (!cell || !cell.templatePoint) return;
                    boundCellsInCol += 1;
                    const cd = String(cell.templateDevice || '').trim();
                    if (cd) cellDevsInCol.add(cd);
                });
                if (boundCellsInCol === 0) continue;

                const uniformCellDev = cellDevsInCol.size === 1 ? [...cellDevsInCol][0] : '';
                const colExplicitDev = String(col.templateDevice || uniformCellDev || baseDev || '').trim();
                const grpTitle = titlePrefix ? `${titlePrefix} \u00b7 ${colLabel}` : colLabel;
                const grpHint = colExplicitDev || (titlePrefix ? `${titlePrefix} ${colLabel}`.trim() : colLabel) || shapeTitle;

                rows.forEach((row, rIdx) => {
                    if (!row || !Array.isArray(row.cells)) return;
                    const cell = row.cells[cIdx];
                    if (!cell || !cell.templatePoint) return;
                    const rowLabel = row.label || row.id || `Row ${rIdx + 1}`;
                    const cellDev = String(cell.templateDevice || '').trim();
                    const grp = ensureGroup({
                        groupId: `${colGroupPrefix}::${col.id || cIdx}`,
                        shapeId,
                        shapeTitle,
                        groupTitle: grpTitle,
                        className,
                        explicitTemplateDevice: colExplicitDev,
                        deviceHint: grpHint,
                        sequenceIndex: cIdx,
                    });
                    registerSlot(grp, {
                        token: `${tokenPrefix}::${rIdx}::${cIdx}`,
                        slotLabel: rowLabel,
                        pointName: String(cell.templatePoint).trim(),
                        explicitTemplateDevice: cellDev && cellDev !== colExplicitDev ? cellDev : '',
                        currentBinding: cell.dataKey || null,
                        apply: (records) => { if (records[0]) cell.dataKey = records[0]; },
                    });
                });
            }
            return;
        }

        rows.forEach((row, rIdx) => {
            if (!row || !Array.isArray(row.cells)) return;
            row.cells.forEach((cell, cIdx) => {
                if (!cell || !cell.templatePoint) return;
                const colLabel = (cols[cIdx] && cols[cIdx].label) || cell.id || `C${cIdx + 1}`;
                const explicitDev = cell.templateDevice || row.templateDevice || baseDev;
                const rowBaseTitle = row.label || row.id || `Row ${rIdx + 1}`;
                const useCellGroup = Boolean(cellGroupPrefix && cell.templateDevice);
                const grpId = useCellGroup
                    ? `${cellGroupPrefix}::${rIdx}_${cIdx}`
                    : `${groupPrefix}::${row.id || rIdx}`;
                const rawTitle = useCellGroup
                    ? `${row.label || row.id} \u00b7 ${colLabel}`
                    : rowBaseTitle;
                const grpTitle = titlePrefix ? `${titlePrefix} \u00b7 ${rawTitle}` : rawTitle;
                const grpHint = explicitDev || (titlePrefix ? `${titlePrefix} ${row.label || ''}`.trim() : (row.label || shapeTitle));
                const grp = ensureGroup({
                    groupId: grpId,
                    shapeId,
                    shapeTitle,
                    groupTitle: grpTitle,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: grpHint,
                    sequenceIndex: rIdx,
                });
                registerSlot(grp, {
                    token: `${tokenPrefix}::${rIdx}::${cIdx}`,
                    slotLabel: colLabel,
                    pointName: String(cell.templatePoint).trim(),
                    explicitTemplateDevice: cell.templateDevice || '',
                    currentBinding: cell.dataKey || null,
                    apply: (records) => { if (records[0]) cell.dataKey = records[0]; },
                });
            });
        });
    };

    workingShapes.forEach((shape) => {
        if (!shape || shape.draggable === false || !shape.moduleJson) return;
        const meta = shape.moduleJson.attrs || {};
        const child = (shape.moduleJson.children || [])[0];
        if ((child && child.className === 'wetHtml' && child.attrs && Array.isArray(child.attrs.rows)) ||
            (Array.isArray(meta.dataKey) && meta.dataKey.some(item => item && item.commandId))) return;
        if (scopeSet && !scopeSet.has(shape.id)) return;

        const mAttrs = shape.moduleJson.attrs || {};
        if (cloneForWrite) shape.moduleJson.attrs = mAttrs;
        const firstChild = Array.isArray(shape.moduleJson.children) ? shape.moduleJson.children[0] : null;
        const className = firstChild ? firstChild.className : '';
        const cat = firstChild && firstChild.attrs ? firstChild.attrs.cat : '';
        const isMultiChart = className === 'Echart' && ['bar', 'line', 'pie', 'huan', 'waterBall'].includes(cat);
        const isMultiSeriesChart = className === 'Echart' && ['bar', 'line', 'pie', 'huan'].includes(cat);
        const shapeTitle = resolveShapeDisplayTitle(shape, className);
        const topExplicitDev = mAttrs.bindTemplateDevice || mAttrs.templateDevice || shape.bindTemplateDevice || shape.templateDevice || '';

        const singlePoint = mAttrs.bindTemplatePoint || mAttrs.templatePoint || mAttrs.mr33PointName || shape.bindTemplatePoint || shape.mr33PointName;
        const multiPoints = mAttrs.bindTemplatePoints || mAttrs.mr33MultiBindings || shape.bindTemplatePoints || shape.mr33MultiBindings;

        // 1. Top-level multiPoints / singlePoint (Text, Echart, kpiCard primary, trendKpiCard primary, progressBar)
        if (Array.isArray(multiPoints) && multiPoints.length > 0) {
            const existingArr = Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey : [];
            const hasPerEntryDeviceHints = multiPoints.some((p) => (
                p && typeof p === 'object' && (p.templateDevice || p.device || p.alias)
            ));
            const multiPending = new Map();

            multiPoints.forEach((entry, idx) => {
                const ptName = typeof entry === 'string' ? entry.trim() : String((entry && entry.name) || '').trim();
                if (!ptName) return;
                const alias = typeof entry === 'object' && entry && entry.alias ? String(entry.alias) : '';
                const seriesName = typeof entry === 'object' && entry && entry.seriesName ? String(entry.seriesName) : '';
                const entryExplicitDev = typeof entry === 'object' && entry
                    ? String(entry.templateDevice || entry.device || '')
                    : '';
                const subGroupKey = hasPerEntryDeviceHints
                    ? `${shape.id}::multi::${idx}`
                    : `${shape.id}::primary`;
                const subGroupTitle = hasPerEntryDeviceHints
                    ? (alias || seriesName || `#${idx + 1} ${ptName}`)
                    : '';
                const grp = ensureGroup({
                    groupId: subGroupKey,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: subGroupTitle,
                    className,
                    explicitTemplateDevice: entryExplicitDev || topExplicitDev,
                    deviceHint: entryExplicitDev || alias || seriesName || topExplicitDev || shapeTitle,
                    supportsMultiDevice: !hasPerEntryDeviceHints && multiPoints.length === 1,
                    sequenceIndex: hasPerEntryDeviceHints ? idx : null,
                });
                const token = `${shape.id}::multi::${idx}`;
                registerSlot(grp, {
                    token,
                    slotLabel: alias || seriesName || ptName,
                    pointName: ptName,
                    explicitTemplateDevice: entryExplicitDev,
                    isMultiChart,
                    alias,
                    seriesName,
                    currentBinding: existingArr[idx] || null,
                    queueMultiEntry: (records) => {
                        multiPending.set(idx, records);
                    },
                });
            });

            if (cloneForWrite) {
                shape.__commitMultiTopLevel = (preserveBound) => {
                    if (multiPending.size === 0) return;
                    const nextDataKey = [];
                    let resolvedCount = 0;
                    multiPoints.forEach((entry, idx) => {
                        if (multiPending.has(idx)) {
                            const recs = multiPending.get(idx) || [];
                            nextDataKey.push(...recs);
                            if (recs.length > 0) resolvedCount += 1;
                        } else if (existingArr[idx]) {
                            nextDataKey.push(existingArr[idx]);
                            resolvedCount += 1;
                        }
                    });
                    if (!preserveBound && existingArr.length > 0 && resolvedCount < multiPoints.filter(Boolean).length) {
                        return false;
                    }
                    if (nextDataKey.length > 0) {
                        mAttrs.dataKey = nextDataKey;
                    }
                    return true;
                };
            }
        } else if (typeof singlePoint === 'string' && singlePoint.trim()) {
            const canAggMulti = ['kpiCard', 'trendKpiCard', 'progressBar', 'Text'].includes(className) || isMultiSeriesChart;
            const curAgg = (className === 'kpiCard' && mAttrs.kpiCard && mAttrs.kpiCard.aggregateMode)
                || (className === 'trendKpiCard' && mAttrs.trendKpiCard && mAttrs.trendKpiCard.aggregateMode)
                || (className === 'progressBar' && mAttrs.progressBar && mAttrs.progressBar.aggregateMode)
                || (mAttrs.dataFormat && mAttrs.dataFormat.aggregateMode)
                || 'avg';
            const grp = ensureGroup({
                groupId: `${shape.id}::primary`,
                shapeId: shape.id,
                shapeTitle,
                groupTitle: '',
                className,
                explicitTemplateDevice: topExplicitDev,
                deviceHint: topExplicitDev || shapeTitle,
                supportsMultiDevice: canAggMulti,
                defaultAggregateMode: ['single', 'first'].includes(curAgg) ? 'avg' : curAgg,
            });
            registerSlot(grp, {
                token: `${shape.id}::single::0`,
                slotLabel: singlePoint.trim(),
                pointName: singlePoint.trim(),
                explicitTemplateDevice: topExplicitDev,
                isMultiChart,
                supportsMultiDevice: canAggMulti,
                currentBinding: Array.isArray(mAttrs.dataKey) && mAttrs.dataKey.length > 0 ? mAttrs.dataKey : null,
                apply: (records, aggMode) => {
                    if (!records || records.length === 0) return;
                    mAttrs.dataKey = records;
                    if (records.length > 1) {
                        const effAgg = AGGREGATE_MODES.includes(aggMode) && aggMode !== 'single' ? aggMode : 'avg';
                        if (className === 'kpiCard' && mAttrs.kpiCard) {
                            if (!mAttrs.kpiCard.aggregateMode || mAttrs.kpiCard.aggregateMode === 'single') {
                                mAttrs.kpiCard.aggregateMode = effAgg;
                            } else if (aggMode) {
                                mAttrs.kpiCard.aggregateMode = effAgg;
                            }
                        } else if (className === 'trendKpiCard' && mAttrs.trendKpiCard) {
                            if (!mAttrs.trendKpiCard.aggregateMode || mAttrs.trendKpiCard.aggregateMode === 'first' || aggMode) {
                                mAttrs.trendKpiCard.aggregateMode = effAgg;
                            }
                        } else if (className === 'progressBar' && mAttrs.progressBar) {
                            if (!mAttrs.progressBar.aggregateMode || mAttrs.progressBar.aggregateMode === 'single' || aggMode) {
                                mAttrs.progressBar.aggregateMode = effAgg;
                            }
                        } else if (className === 'Text') {
                            const df = mAttrs.dataFormat && typeof mAttrs.dataFormat === 'object' ? mAttrs.dataFormat : {};
                            if (!df.aggregateMode || df.aggregateMode === 'single' || aggMode) {
                                mAttrs.dataFormat = { ...df, aggregateMode: effAgg };
                            }
                        }
                    }
                },
            });
        }

        // 2. dataMatrix
        if (className === 'dataMatrix' && mAttrs.dataMatrix && Array.isArray(mAttrs.dataMatrix.rows)) {
            registerMatrixBindGroups(mAttrs.dataMatrix, {
                shapeId: shape.id,
                shapeTitle,
                className,
                baseDev: mAttrs.dataMatrix.templateDevice || topExplicitDev,
                groupPrefix: `${shape.id}::matrixRow`,
                colGroupPrefix: `${shape.id}::matrixCol`,
                cellGroupPrefix: `${shape.id}::matrixCell`,
                tokenPrefix: `${shape.id}::matrix`,
            });
        }

        // 3. signalGrid
        if (className === 'signalGrid' && mAttrs.signalGrid && Array.isArray(mAttrs.signalGrid.items)) {
            mAttrs.signalGrid.items.forEach((item, idx) => {
                if (!item || (!item.templatePoint && !item.subTemplatePoint)) return;
                const explicitDev = item.templateDevice || mAttrs.signalGrid.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::signal::${item.id || idx}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: item.label || item.id || `#${idx + 1}`,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || item.label || shapeTitle,
                    sequenceIndex: idx,
                });
                if (item.templatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::signal::${idx}::main`,
                        slotLabel: item.label || item.templatePoint,
                        pointName: String(item.templatePoint).trim(),
                        explicitTemplateDevice: item.templateDevice || '',
                        currentBinding: item.dataKey || null,
                        apply: (records) => { if (records[0]) item.dataKey = records[0]; },
                    });
                }
                if (item.subTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::signal::${idx}::sub`,
                        slotLabel: `${item.label || item.id} (sub)`,
                        pointName: String(item.subTemplatePoint).trim(),
                        explicitTemplateDevice: item.subTemplateDevice || item.templateDevice || '',
                        currentBinding: item.subDataKey || null,
                        apply: (records) => { if (records[0]) item.subDataKey = records[0]; },
                    });
                }
            });
        }

        // 4. cellArray
        if (className === 'cellArray' && mAttrs.cellArray && Array.isArray(mAttrs.cellArray.items)) {
            mAttrs.cellArray.items.forEach((item, idx) => {
                if (!item) return;
                const hasAny = item.primaryTemplatePoint
                    || item.secondaryTemplatePoint
                    || item.statusTemplatePoint
                    || (Array.isArray(item.extraMetrics) && item.extraMetrics.some((m) => m && m.templatePoint));
                if (!hasAny) return;
                const explicitDev = item.templateDevice || mAttrs.cellArray.templateDevice || topExplicitDev;
                const itemTitle = [item.code, item.label].filter(Boolean).join(' ') || item.id || `#${idx + 1}`;
                const grp = ensureGroup({
                    groupId: `${shape.id}::cell::${item.id || idx}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: itemTitle,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || itemTitle,
                    sequenceIndex: idx,
                });
                if (item.primaryTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::cell::${idx}::primary`,
                        slotLabel: item.primaryLabel || 'Primary',
                        pointName: String(item.primaryTemplatePoint).trim(),
                        currentBinding: item.primaryDataKey || null,
                        apply: (records) => { if (records[0]) item.primaryDataKey = records[0]; },
                    });
                }
                if (item.secondaryTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::cell::${idx}::secondary`,
                        slotLabel: item.secondaryLabel || 'Secondary',
                        pointName: String(item.secondaryTemplatePoint).trim(),
                        currentBinding: item.secondaryDataKey || null,
                        apply: (records) => { if (records[0]) item.secondaryDataKey = records[0]; },
                    });
                }
                if (item.statusTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::cell::${idx}::status`,
                        slotLabel: 'Status',
                        pointName: String(item.statusTemplatePoint).trim(),
                        currentBinding: item.statusDataKey || null,
                        apply: (records) => { if (records[0]) item.statusDataKey = records[0]; },
                    });
                }
                (item.extraMetrics || []).forEach((m, mi) => {
                    if (!m || !m.templatePoint) return;
                    registerSlot(grp, {
                        token: `${shape.id}::cell::${idx}::extra::${mi}`,
                        slotLabel: m.label || `Extra ${mi + 1}`,
                        pointName: String(m.templatePoint).trim(),
                        currentBinding: m.dataKey || null,
                        apply: (records) => { if (records[0]) m.dataKey = records[0]; },
                    });
                });
            });
        }

        // 5. deviceCard & topoNode
        if (className === 'deviceCard' && mAttrs.deviceCard) {
            const dc = mAttrs.deviceCard;
            const hasAny = dc.statusTemplatePoint || (Array.isArray(dc.metrics) && dc.metrics.some((m) => m && m.templatePoint));
            if (hasAny) {
                const explicitDev = dc.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::deviceCard`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: dc.title || '',
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || `${dc.title || ''} ${dc.subtitle || ''}`.trim() || shapeTitle,
                });
                if (dc.statusTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::deviceCard::status`,
                        slotLabel: 'Status',
                        pointName: String(dc.statusTemplatePoint).trim(),
                        currentBinding: dc.statusDataKey || null,
                        apply: (records) => { if (records[0]) dc.statusDataKey = records[0]; },
                    });
                }
                (dc.metrics || []).forEach((m, mi) => {
                    if (!m || !m.templatePoint) return;
                    registerSlot(grp, {
                        token: `${shape.id}::deviceCard::metric::${mi}`,
                        slotLabel: m.label || m.templatePoint,
                        pointName: String(m.templatePoint).trim(),
                        explicitTemplateDevice: m.templateDevice || '',
                        currentBinding: m.dataKey || null,
                        apply: (records) => { if (records[0]) m.dataKey = records[0]; },
                    });
                });
            }
        }

        if (className === 'topoNode' && mAttrs.topoNode) {
            const tn = mAttrs.topoNode;
            const hasAny = tn.statusTemplatePoint || (Array.isArray(tn.metrics) && tn.metrics.some((m) => m && m.templatePoint));
            if (hasAny) {
                const explicitDev = tn.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::topoNode`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: tn.title || '',
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || tn.title || shapeTitle,
                });
                if (tn.statusTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::topoNode::status`,
                        slotLabel: 'Status',
                        pointName: String(tn.statusTemplatePoint).trim(),
                        currentBinding: tn.statusDataKey || null,
                        apply: (records) => { if (records[0]) tn.statusDataKey = records[0]; },
                    });
                }
                (tn.metrics || []).forEach((m, mi) => {
                    if (!m || !m.templatePoint) return;
                    registerSlot(grp, {
                        token: `${shape.id}::topoNode::metric::${mi}`,
                        slotLabel: m.label || m.templatePoint,
                        pointName: String(m.templatePoint).trim(),
                        explicitTemplateDevice: m.templateDevice || '',
                        currentBinding: m.dataKey || null,
                        apply: (records) => { if (records[0]) m.dataKey = records[0]; },
                    });
                });
            }
        }

        // 6. tabPanel
        if (className === 'tabPanel' && mAttrs.tabPanel && Array.isArray(mAttrs.tabPanel.tabs)) {
            mAttrs.tabPanel.tabs.forEach((tab, tIdx) => {
                if (!tab) return;
                const tabDev = tab.templateDevice || mAttrs.tabPanel.templateDevice || topExplicitDev;
                if (tab.matrixConfig && Array.isArray(tab.matrixConfig.rows)) {
                    registerMatrixBindGroups(tab.matrixConfig, {
                        shapeId: shape.id,
                        shapeTitle,
                        className,
                        baseDev: tab.matrixConfig.templateDevice || tabDev,
                        groupPrefix: `${shape.id}::tabMatrix::${tIdx}`,
                        colGroupPrefix: `${shape.id}::tabMatrixCol::${tIdx}`,
                        tokenPrefix: `${shape.id}::tabMatrix::${tIdx}`,
                        titlePrefix: tab.label || `Tab ${tIdx + 1}`,
                    });
                }
                if (tab.signalConfig && Array.isArray(tab.signalConfig.items)) {
                    tab.signalConfig.items.forEach((it, sIdx) => {
                        if (!it || (!it.templatePoint && !it.subTemplatePoint)) return;
                        const explicitDev = it.templateDevice || tabDev;
                        const grp = ensureGroup({
                            groupId: `${shape.id}::tabSignal::${tIdx}::${it.id || sIdx}`,
                            shapeId: shape.id,
                            shapeTitle,
                            groupTitle: `${tab.label || `Tab ${tIdx + 1}`} · ${it.label || it.id}`,
                            className,
                            explicitTemplateDevice: explicitDev,
                            deviceHint: explicitDev || `${tab.label || ''} ${it.label || ''}`.trim(),
                            sequenceIndex: sIdx,
                        });
                        if (it.templatePoint) {
                            registerSlot(grp, {
                                token: `${shape.id}::tabSignal::${tIdx}::${sIdx}::main`,
                                slotLabel: it.label || it.templatePoint,
                                pointName: String(it.templatePoint).trim(),
                                currentBinding: it.dataKey || null,
                                apply: (records) => { if (records[0]) it.dataKey = records[0]; },
                            });
                        }
                        if (it.subTemplatePoint) {
                            registerSlot(grp, {
                                token: `${shape.id}::tabSignal::${tIdx}::${sIdx}::sub`,
                                slotLabel: `${it.label || it.id} (sub)`,
                                pointName: String(it.subTemplatePoint).trim(),
                                currentBinding: it.subDataKey || null,
                                apply: (records) => { if (records[0]) it.subDataKey = records[0]; },
                            });
                        }
                    });
                }
            });
        }

        // 7. kpiCard secondary, Echart secondary, panelCard badge, flowLine
        if (className === 'kpiCard' && mAttrs.kpiCard && mAttrs.kpiCard.secondaryTemplatePoint) {
            const kc = mAttrs.kpiCard;
            const explicitDev = kc.secondaryTemplateDevice || kc.templateDevice || topExplicitDev;
            const grp = ensureGroup({
                groupId: `${shape.id}::kpiSecondary`,
                shapeId: shape.id,
                shapeTitle,
                groupTitle: kc.secondaryLabel || 'Secondary',
                className,
                explicitTemplateDevice: explicitDev,
                deviceHint: explicitDev || kc.secondaryLabel || shapeTitle,
            });
            registerSlot(grp, {
                token: `${shape.id}::kpiSecondary::0`,
                slotLabel: kc.secondaryLabel || kc.secondaryTemplatePoint,
                pointName: String(kc.secondaryTemplatePoint).trim(),
                currentBinding: kc.secondaryDataKey || null,
                apply: (records) => { if (records[0]) kc.secondaryDataKey = records[0]; },
            });
        }

        if (className === 'Echart' && firstChild && firstChild.attrs && firstChild.attrs.secondaryTemplatePoint) {
            const ca = firstChild.attrs;
            const explicitDev = ca.secondaryTemplateDevice || topExplicitDev;
            const grp = ensureGroup({
                groupId: `${shape.id}::chartSecondary`,
                shapeId: shape.id,
                shapeTitle,
                groupTitle: 'Subtitle',
                className,
                explicitTemplateDevice: explicitDev,
                deviceHint: explicitDev || shapeTitle,
            });
            registerSlot(grp, {
                token: `${shape.id}::chartSecondary::0`,
                slotLabel: ca.secondaryTemplatePoint,
                pointName: String(ca.secondaryTemplatePoint).trim(),
                currentBinding: ca.secondaryDataKey || null,
                apply: (records) => { if (records[0]) ca.secondaryDataKey = records[0]; },
            });
        }

        if (className === 'panelCard' && mAttrs.panelCard && mAttrs.panelCard.badgeTemplatePoint) {
            const pc = mAttrs.panelCard;
            const explicitDev = pc.badgeTemplateDevice || pc.templateDevice || topExplicitDev;
            const grp = ensureGroup({
                groupId: `${shape.id}::panelBadge`,
                shapeId: shape.id,
                shapeTitle,
                groupTitle: 'Badge',
                className,
                explicitTemplateDevice: explicitDev,
                deviceHint: explicitDev || pc.title || shapeTitle,
            });
            registerSlot(grp, {
                token: `${shape.id}::panelBadge::0`,
                slotLabel: pc.badgeTemplatePoint,
                pointName: String(pc.badgeTemplatePoint).trim(),
                currentBinding: pc.badgeDataKey || null,
                apply: (records) => { if (records[0]) pc.badgeDataKey = records[0]; },
            });
        }

        if (className === 'flowLine' && mAttrs.flowLine && Array.isArray(mAttrs.flowLine.templatePoints) && mAttrs.flowLine.templatePoints.length > 0) {
            const fl = mAttrs.flowLine;
            const existingArr = Array.isArray(mAttrs.dataKey) ? mAttrs.dataKey : [];
            const flowPending = new Map();
            const explicitDev = fl.templateDevice || topExplicitDev;
            const grp = ensureGroup({
                groupId: `${shape.id}::flowLine`,
                shapeId: shape.id,
                shapeTitle,
                groupTitle: '',
                className,
                explicitTemplateDevice: explicitDev,
                deviceHint: explicitDev || shapeTitle,
            });
            fl.templatePoints.forEach((ptName, idx) => {
                if (!ptName) return;
                registerSlot(grp, {
                    token: `${shape.id}::flow::${idx}`,
                    slotLabel: `#${idx + 1} ${ptName}`,
                    pointName: String(ptName).trim(),
                    currentBinding: existingArr[idx] || null,
                    queueMultiEntry: (records) => { flowPending.set(idx, records); },
                });
            });
            if (cloneForWrite) {
                shape.__commitFlowLine = (preserveBound) => {
                    if (flowPending.size === 0) return;
                    const nextDataKey = [];
                    let resolvedCount = 0;
                    fl.templatePoints.forEach((ptName, idx) => {
                        if (flowPending.has(idx)) {
                            const recs = flowPending.get(idx) || [];
                            nextDataKey.push(...recs);
                            if (recs.length > 0) resolvedCount += 1;
                        } else if (existingArr[idx]) {
                            nextDataKey.push(existingArr[idx]);
                            resolvedCount += 1;
                        }
                    });
                    if (!preserveBound && existingArr.length > 0 && resolvedCount < fl.templatePoints.filter(Boolean).length) {
                        return false;
                    }
                    if (nextDataKey.length > 0) {
                        mAttrs.dataKey = nextDataKey;
                    }
                    return true;
                };
            }
        }

        // 8. V5 widgets: navBar, pueGaugeCard, envSensorStrip, leakDetectorBar, trendKpiCard secondary
        if (className === 'navBar' && mAttrs.navBar && Array.isArray(mAttrs.navBar.items)) {
            mAttrs.navBar.items.forEach((item, idx) => {
                if (!item || !item.badgeTemplatePoint) return;
                const explicitDev = item.badgeTemplateDevice || item.templateDevice || mAttrs.navBar.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::navBar::${item.id || idx}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: item.label || item.id,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || item.label || shapeTitle,
                    sequenceIndex: idx,
                });
                registerSlot(grp, {
                    token: `${shape.id}::navBar::${idx}::badge`,
                    slotLabel: item.label || item.badgeTemplatePoint,
                    pointName: String(item.badgeTemplatePoint).trim(),
                    currentBinding: item.badgeDataKey || null,
                    apply: (records) => { if (records[0]) item.badgeDataKey = records[0]; },
                });
            });
        }

        if (className === 'pueGaugeCard' && mAttrs.pueGaugeCard) {
            const c = mAttrs.pueGaugeCard;
            const pueFields = [
                { key: 'pue', tpl: c.pueTemplatePoint, dev: c.pueTemplateDevice, dkKey: 'pueDataKey', label: 'PUE' },
                { key: 'itPower', tpl: c.itPowerTemplatePoint, dev: c.itPowerTemplateDevice, dkKey: 'itPowerDataKey', label: c.itLabel || 'IT Power' },
                { key: 'coolingPower', tpl: c.coolingPowerTemplatePoint, dev: c.coolingPowerTemplateDevice, dkKey: 'coolingPowerDataKey', label: c.coolingLabel || 'Cooling Power' },
                { key: 'powerLoss', tpl: c.powerLossTemplatePoint, dev: c.powerLossTemplateDevice, dkKey: 'powerLossDataKey', label: c.lossLabel || 'Power Loss' },
                { key: 'yesterdayPue', tpl: c.yesterdayPueTemplatePoint, dev: c.yesterdayPueTemplateDevice, dkKey: 'yesterdayPueDataKey', label: 'Yesterday PUE' },
            ];
            pueFields.forEach((f) => {
                if (!f.tpl) return;
                const explicitDev = f.dev || c.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::pue::${f.key}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: f.label,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || f.label,
                });
                registerSlot(grp, {
                    token: `${shape.id}::pue::${f.key}`,
                    slotLabel: f.label,
                    pointName: String(f.tpl).trim(),
                    currentBinding: c[f.dkKey] || null,
                    apply: (records) => { if (records[0]) c[f.dkKey] = records[0]; },
                });
            });
        }

        if (className === 'envSensorStrip' && mAttrs.envSensorStrip && Array.isArray(mAttrs.envSensorStrip.zones)) {
            mAttrs.envSensorStrip.zones.forEach((zone, zIdx) => {
                if (!zone || (!zone.tempTemplatePoint && !zone.humTemplatePoint)) return;
                const explicitDev = zone.templateDevice || mAttrs.envSensorStrip.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::envZone::${zone.id || zIdx}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: zone.name || zone.id || `Zone ${zIdx + 1}`,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || zone.name || shapeTitle,
                    sequenceIndex: zIdx,
                });
                if (zone.tempTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::envZone::${zIdx}::temp`,
                        slotLabel: 'Temp',
                        pointName: String(zone.tempTemplatePoint).trim(),
                        currentBinding: zone.tempDataKey || null,
                        apply: (records) => { if (records[0]) zone.tempDataKey = records[0]; },
                    });
                }
                if (zone.humTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::envZone::${zIdx}::hum`,
                        slotLabel: 'Humidity',
                        pointName: String(zone.humTemplatePoint).trim(),
                        currentBinding: zone.humDataKey || null,
                        apply: (records) => { if (records[0]) zone.humDataKey = records[0]; },
                    });
                }
            });
        }

        if (className === 'leakDetectorBar' && mAttrs.leakDetectorBar) {
            const c = mAttrs.leakDetectorBar;
            if (c.statusTemplatePoint || c.distanceTemplatePoint) {
                const explicitDev = c.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::leakMain`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: c.title || 'Leak Rope',
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || c.title || 'Leak',
                });
                if (c.statusTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::leakMain::status`,
                        slotLabel: 'Status',
                        pointName: String(c.statusTemplatePoint).trim(),
                        currentBinding: c.statusDataKey || null,
                        apply: (records) => { if (records[0]) c.statusDataKey = records[0]; },
                    });
                }
                if (c.distanceTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::leakMain::distance`,
                        slotLabel: 'Distance',
                        pointName: String(c.distanceTemplatePoint).trim(),
                        currentBinding: c.distanceDataKey || null,
                        apply: (records) => { if (records[0]) c.distanceDataKey = records[0]; },
                    });
                }
            }
            (c.auxItems || []).forEach((it, idx) => {
                if (!it || !it.templatePoint) return;
                const explicitDev = it.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::leakAux::${it.id || idx}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: it.label || it.id || `Aux ${idx + 1}`,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || it.label || it.templatePoint,
                    sequenceIndex: idx,
                });
                registerSlot(grp, {
                    token: `${shape.id}::leakAux::${idx}`,
                    slotLabel: it.label || it.templatePoint,
                    pointName: String(it.templatePoint).trim(),
                    currentBinding: it.dataKey || null,
                    apply: (records) => { if (records[0]) it.dataKey = records[0]; },
                });
            });
        }

        if (className === 'trendKpiCard' && mAttrs.trendKpiCard) {
            const tc = mAttrs.trendKpiCard;
            const secPoints = Array.isArray(tc.secondaryTemplatePoints) && tc.secondaryTemplatePoints.length > 0
                ? tc.secondaryTemplatePoints.filter(Boolean)
                : (tc.secondaryTemplatePoint ? [tc.secondaryTemplatePoint] : []);
            if (secPoints.length > 0) {
                const explicitDev = tc.secondaryTemplateDevice || tc.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::trendKpiSecondary`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: tc.secondaryLabel || 'Secondary',
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || tc.secondaryLabel || shapeTitle,
                    supportsMultiDevice: secPoints.length === 1,
                    defaultAggregateMode: tc.secondaryAggregateMode || 'avg',
                });
                const curList = Array.isArray(tc.secondaryDataKeys) && tc.secondaryDataKeys.length > 0
                    ? tc.secondaryDataKeys
                    : (tc.secondaryDataKey ? [tc.secondaryDataKey] : []);
                if (secPoints.length === 1) {
                    registerSlot(grp, {
                        token: `${shape.id}::trendSec::0`,
                        slotLabel: tc.secondaryLabel || secPoints[0],
                        pointName: String(secPoints[0]).trim(),
                        supportsMultiDevice: true,
                        currentBinding: curList.length > 0 ? curList : null,
                        apply: (records, aggMode) => {
                            if (!records || records.length === 0) return;
                            tc.secondaryDataKey = records[0];
                            tc.secondaryDataKeys = records.length > 1 ? records : [];
                            if (records.length > 1 && aggMode && AGGREGATE_MODES.includes(aggMode)) {
                                tc.secondaryAggregateMode = aggMode;
                            }
                        },
                    });
                } else {
                    const secPending = [];
                    secPoints.forEach((ptName, idx) => {
                        registerSlot(grp, {
                            token: `${shape.id}::trendSec::${idx}`,
                            slotLabel: `#${idx + 1} ${ptName}`,
                            pointName: String(ptName).trim(),
                            currentBinding: curList[idx] || null,
                            apply: (records) => {
                                if (records[0]) {
                                    secPending.push(records[0]);
                                    tc.secondaryDataKeys = [...secPending];
                                    tc.secondaryDataKey = secPending[0];
                                }
                            },
                        });
                    });
                }
            }
        }

        // 9. V6 widgets: dualArcGauge, comboBarLine, envRadarCard, spatialZoneMap
        if (className === 'dualArcGauge' && mAttrs.dualArcGauge) {
            const c = mAttrs.dualArcGauge;
            ['left', 'right'].forEach((side) => {
                const dial = c[side];
                if (!dial) return;
                const dialPts = Array.isArray(dial.templatePoints) && dial.templatePoints.length > 0
                    ? dial.templatePoints.filter(Boolean)
                    : (dial.templatePoint ? [dial.templatePoint] : []);
                if (dialPts.length === 0) return;
                const explicitDev = dial.templateDevice || c.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::dualArc::${side}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: dial.label || side,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || dial.label || shapeTitle,
                    supportsMultiDevice: dialPts.length === 1,
                    defaultAggregateMode: dial.aggregateMode || 'avg',
                });
                const curList = Array.isArray(dial.dataKeys) && dial.dataKeys.length > 0
                    ? dial.dataKeys
                    : (dial.dataKey ? [dial.dataKey] : []);
                if (dialPts.length === 1) {
                    registerSlot(grp, {
                        token: `${shape.id}::dualArc::${side}::0`,
                        slotLabel: dial.label || dialPts[0],
                        pointName: String(dialPts[0]).trim(),
                        supportsMultiDevice: true,
                        currentBinding: curList.length > 0 ? curList : null,
                        apply: (records, aggMode) => {
                            if (!records || records.length === 0) return;
                            dial.dataKey = records[0];
                            dial.dataKeys = records.length > 1 ? records : [];
                            if (records.length > 1 && aggMode && AGGREGATE_MODES.includes(aggMode)) {
                                dial.aggregateMode = aggMode;
                            }
                        },
                    });
                } else {
                    const dialPending = [];
                    dialPts.forEach((ptName, idx) => {
                        registerSlot(grp, {
                            token: `${shape.id}::dualArc::${side}::${idx}`,
                            slotLabel: `#${idx + 1} ${ptName}`,
                            pointName: String(ptName).trim(),
                            currentBinding: curList[idx] || null,
                            apply: (records) => {
                                if (records[0]) {
                                    dialPending.push(records[0]);
                                    dial.dataKeys = [...dialPending];
                                    dial.dataKey = dialPending[0];
                                }
                            },
                        });
                    });
                }
            });
            if (c.footerTemplatePoint) {
                const explicitDev = c.footerTemplateDevice || c.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::dualArc::footer`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: c.footerLabel || 'Footer',
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || c.footerLabel || shapeTitle,
                });
                registerSlot(grp, {
                    token: `${shape.id}::dualArc::footer::0`,
                    slotLabel: c.footerLabel || c.footerTemplatePoint,
                    pointName: String(c.footerTemplatePoint).trim(),
                    currentBinding: c.footerDataKey || null,
                    apply: (records) => { if (records[0]) c.footerDataKey = records[0]; },
                });
            }
        }

        if (className === 'comboBarLine' && mAttrs.comboBarLine && Array.isArray(mAttrs.comboBarLine.items)) {
            mAttrs.comboBarLine.items.forEach((it, idx) => {
                if (!it || (!it.barTemplatePoint && !it.lineTemplatePoint)) return;
                const explicitDev = it.templateDevice || mAttrs.comboBarLine.templateDevice || topExplicitDev;
                const titleParts = [it.zone, it.label, it.subLabel].filter(Boolean);
                const grp = ensureGroup({
                    groupId: `${shape.id}::comboItem::${it.id || idx}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: titleParts.join(' · ') || it.id || `#${idx + 1}`,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || titleParts.join(' ') || shapeTitle,
                    sequenceIndex: idx,
                });
                if (it.barTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::comboItem::${idx}::bar`,
                        slotLabel: mAttrs.comboBarLine.barLegend || 'Bar',
                        pointName: String(it.barTemplatePoint).trim(),
                        explicitTemplateDevice: it.barTemplateDevice || '',
                        currentBinding: it.barDataKey || null,
                        apply: (records) => { if (records[0]) it.barDataKey = records[0]; },
                    });
                }
                if (it.lineTemplatePoint) {
                    registerSlot(grp, {
                        token: `${shape.id}::comboItem::${idx}::line`,
                        slotLabel: mAttrs.comboBarLine.lineLegend || 'Line',
                        pointName: String(it.lineTemplatePoint).trim(),
                        explicitTemplateDevice: it.lineTemplateDevice || '',
                        currentBinding: it.lineDataKey || null,
                        apply: (records) => { if (records[0]) it.lineDataKey = records[0]; },
                    });
                }
            });
        }

        if (className === 'envRadarCard' && mAttrs.envRadarCard && Array.isArray(mAttrs.envRadarCard.axes)) {
            mAttrs.envRadarCard.axes.forEach((ax, idx) => {
                if (!ax || !ax.templatePoint) return;
                const explicitDev = ax.templateDevice || mAttrs.envRadarCard.templateDevice || topExplicitDev;
                const grp = ensureGroup({
                    groupId: `${shape.id}::radarAxis::${ax.id || idx}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: ax.label || ax.id || `Axis ${idx + 1}`,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || ax.label || shapeTitle,
                    sequenceIndex: idx,
                });
                registerSlot(grp, {
                    token: `${shape.id}::radarAxis::${idx}`,
                    slotLabel: ax.label || ax.templatePoint,
                    pointName: String(ax.templatePoint).trim(),
                    currentBinding: ax.dataKey || null,
                    apply: (records) => { if (records[0]) ax.dataKey = records[0]; },
                });
            });
        }

        if (className === 'spatialZoneMap' && mAttrs.spatialZoneMap && Array.isArray(mAttrs.spatialZoneMap.pins)) {
            mAttrs.spatialZoneMap.pins.forEach((pin, pIdx) => {
                if (!pin || !Array.isArray(pin.metrics)) return;
                const activeMetrics = pin.metrics.filter((m) => (
                    m && (m.templatePoint || (Array.isArray(m.templatePoints) && m.templatePoints.length > 0))
                ));
                if (activeMetrics.length === 0) return;
                const explicitDev = pin.templateDevice || mAttrs.spatialZoneMap.templateDevice || topExplicitDev;
                const pinTitle = [pin.zone, pin.title].filter(Boolean).join(' · ') || pin.id || `Pin ${pIdx + 1}`;
                const grp = ensureGroup({
                    groupId: `${shape.id}::zonePin::${pin.id || pIdx}`,
                    shapeId: shape.id,
                    shapeTitle,
                    groupTitle: pinTitle,
                    className,
                    explicitTemplateDevice: explicitDev,
                    deviceHint: explicitDev || [pin.zone, pin.title].filter(Boolean).join(' '),
                    supportsMultiDevice: true,
                    defaultAggregateMode: (activeMetrics[0] && activeMetrics[0].aggregateMode) || 'avg',
                    sequenceIndex: pIdx,
                });
                pin.metrics.forEach((m, mIdx) => {
                    if (!m) return;
                    const pts = Array.isArray(m.templatePoints) && m.templatePoints.length > 0
                        ? m.templatePoints.filter(Boolean)
                        : (m.templatePoint ? [m.templatePoint] : []);
                    if (pts.length === 0) return;
                    const curList = Array.isArray(m.dataKeys) && m.dataKeys.length > 0
                        ? m.dataKeys
                        : (m.dataKey ? [m.dataKey] : []);
                    if (pts.length === 1) {
                        registerSlot(grp, {
                            token: `${shape.id}::zonePin::${pIdx}::m::${mIdx}`,
                            slotLabel: `#${mIdx + 1} ${pts[0]}`,
                            pointName: String(pts[0]).trim(),
                            explicitTemplateDevice: m.templateDevice || '',
                            supportsMultiDevice: true,
                            currentBinding: curList.length > 0 ? curList : null,
                            apply: (records, aggMode) => {
                                if (!records || records.length === 0) return;
                                m.dataKey = records[0];
                                m.dataKeys = records.length > 1 ? records : [];
                                if (records.length > 1 && aggMode && AGGREGATE_MODES.includes(aggMode)) {
                                    m.aggregateMode = aggMode;
                                }
                            },
                        });
                    } else {
                        const metricPending = [];
                        pts.forEach((ptName, tpIdx) => {
                            registerSlot(grp, {
                                token: `${shape.id}::zonePin::${pIdx}::m::${mIdx}::${tpIdx}`,
                                slotLabel: `#${mIdx + 1}.${tpIdx + 1} ${ptName}`,
                                pointName: String(ptName).trim(),
                                explicitTemplateDevice: m.templateDevice || '',
                                currentBinding: curList[tpIdx] || null,
                                apply: (records) => {
                                    if (records[0]) {
                                        metricPending.push(records[0]);
                                        m.dataKeys = [...metricPending];
                                        m.dataKey = metricPending[0];
                                    }
                                },
                            });
                        });
                    }
                });
            });
        }
    });

    const slots = groups.reduce((acc, g) => acc.concat(g.slots), []);
    return { groups, slots, workingShapes };
};

export const collectBindGroupsAndSlots = (shapes, scopeIds = null) => {
    const { groups, slots } = scanShapeBindGroups(shapes, scopeIds, false);
    return { groups, slots };
};

// Domain keyword families using Unicode escapes so source remains 100% ASCII for check-no-cjk.
const DOMAIN_CLUSTERS = [
    { id: 'ups', deviceRe: /ups|\u4e0d\u95f4\u65ad/i, hintRe: /ups|\u4e0d\u95f4\u65ad|\u9006\u53d8|\u65c1\u8def|\u6574\u6d41/i },
    { id: 'ac', deviceRe: /crac|\bprec.*ac\b|\u7cbe\u5bc6\u7a7a\u8c03|\u7a7a\u8c03|\u5236\u51b7/i, hintRe: /crac|\u7cbe\u5bc6\u7a7a\u8c03|\u7a7a\u8c03|\u5236\u51b7|\u9001\u98ce|\u56de\u98ce|\u51b7\u51bb\u6c34|\u538b\u7f29\u673a|\u6e29\u5dee/i },
    { id: 'freshAir', deviceRe: /fresh|\u65b0\u98ce/i, hintRe: /fresh|\u65b0\u98ce/i },
    { id: 'th', deviceRe: /\bth\b|temp|hum|\u6e29\u6e7f\u5ea6|\u6e29\u5ea6\u4f20\u611f/i, hintRe: /\bth\b|\u6e29\u6e7f\u5ea6|\u6e29\u5ea6|\u6e7f\u5ea6|\u51b7\u901a\u9053|\u70ed\u901a\u9053|\u73af\u5883/i },
    { id: 'leak', deviceRe: /leak|\u6f0f\u6c34/i, hintRe: /leak|\u6f0f\u6c34|\u5b89\u9632/i },
    { id: 'smoke', deviceRe: /smoke|\u70df\u611f|\u70df\u96fe|\u6d88\u9632/i, hintRe: /smoke|\u70df\u611f|\u70df\u96fe|\u6d88\u9632/i },
    { id: 'door', deviceRe: /door|access|\u95e8\u78c1|\u95e8\u7981/i, hintRe: /door|access|\u95e8\u78c1|\u95e8\u7981/i },
    { id: 'skylight', deviceRe: /skylight|\u5929\u7a97/i, hintRe: /skylight|\u5929\u7a97/i },
    { id: 'battery', deviceRe: /batt|\u7535\u6c60|\u84c4\u7535\u6c60/i, hintRe: /batt|\u7535\u6c60|\u84c4\u7535\u6c60|\u5355\u4f53|\u5185\u963b|\u6c22\u6c14/i },
    { id: 'meter', deviceRe: /pdu|meter|pue|\u7535\u8868|\u7535\u91cf|\u914d\u7535|\u5217\u5934\u67dc|\u80fd\u8017/i, hintRe: /pdu|meter|pue|\u7535\u8868|\u7535\u91cf|\u914d\u7535|\u5217\u5934\u67dc|\u6709\u529f\u529f\u7387|\u7535\u80fd/i },
];

const LOCATION_TOKENS = [
    '\u4e3b\u673a\u623f', // Main room
    '\u7535\u6c60\u95f4', // Battery room
    '\u7535\u6c60\u5ba4', // Battery room alt
    '\u914d\u7535\u5ba4', // Power room
    '\u914d\u7535\u95f4', // Power room alt
    '\u51b7\u901a\u9053', // Cold aisle
    '\u70ed\u901a\u9053', // Hot aisle
    'a\u6392', // Row A
    'b\u6392', // Row B
    'a\u8def', // Bus A
    'b\u8def', // Bus B
    '\u524d', // Front
    '\u4e2d', // Mid
    '\u540e', // Rear
    'mainroom',
    'batteryroom',
    'cold',
    'hot',
    'rowa',
    'rowb',
];

const extractNumberTokens = (text) => {
    const raw = String(text || '');
    const matches = raw.match(/\d+/g);
    if (!matches) return [];
    return [...new Set(matches.map((n) => String(parseInt(n, 10))))];
};

const extractBigrams = (normText) => {
    const s = String(normText || '');
    const set = new Set();
    for (let i = 0; i < s.length - 1; i += 1) {
        set.add(s.slice(i, i + 2));
    }
    return set;
};

const scoreDeviceForGroup = (group, device) => {
    const devId = String(device.id || '').trim();
    const devNameRaw = String(device.DeviceName || device.name || '').trim();
    if (!devId && !devNameRaw) return 0;

    const explicit = String(group.explicitTemplateDevice || '').trim();
    if (explicit) {
        const cleanExpId = explicit.replace(/^#/, '').trim();
        if (cleanExpId === devId) return 1000;
        const normExp = normalizeMatchText(explicit);
        const normDev = normalizeMatchText(devNameRaw);
        if (normExp && normDev) {
            if (normExp === normDev) return 960;
            if (normDev.includes(normExp) || normExp.includes(normDev)) return 760;
        }
    }

    const combinedHintRaw = [
        group.explicitTemplateDevice,
        group.groupTitle,
        group.deviceHint,
        ...group.slots.map((sl) => sl.pointName),
    ].filter(Boolean).join(' ');
    const primaryLabelRaw = group.explicitTemplateDevice || group.groupTitle || group.deviceHint || group.shapeTitle || '';

    const normLabel = normalizeMatchText(primaryLabelRaw);
    const normCombined = normalizeMatchText(combinedHintRaw);
    const normDev = normalizeMatchText(devNameRaw);
    if (!normDev || !normCombined) return 0;

    let score = 0;
    if (normLabel && normLabel === normDev) score += 520;
    else if (normLabel && normLabel.length >= 2 && (normDev.includes(normLabel) || normLabel.includes(normDev))) score += 260;

    // Domain cluster alignment
    let domainMatched = false;
    let domainConflict = false;
    DOMAIN_CLUSTERS.forEach((cluster) => {
        const devHas = cluster.deviceRe.test(devNameRaw);
        const hintHas = cluster.hintRe.test(combinedHintRaw);
        if (devHas && hintHas) {
            score += cluster.id === 'th' ? 110 : 145;
            domainMatched = true;
        } else if (devHas && !hintHas && cluster.id !== 'th') {
            domainConflict = true;
        }
    });
    if (domainConflict && !domainMatched) {
        score -= 70;
    }

    // Location token alignment
    LOCATION_TOKENS.forEach((tok) => {
        const normTok = normalizeMatchText(tok);
        if (normTok && normCombined.includes(normTok) && normDev.includes(normTok)) {
            score += normTok.length >= 2 ? 75 : 22;
        }
    });

    // Equipment index / number alignment (e.g. M1# -> 1# TH Sensor, 2#UPS -> 2#UPS)
    const labelNums = extractNumberTokens(primaryLabelRaw);
    const devNums = extractNumberTokens(devNameRaw);
    if (labelNums.length > 0 && devNums.length > 0) {
        if (labelNums.some((n) => devNums.includes(n))) {
            score += 95;
        } else {
            score -= 35;
        }
    } else if (labelNums.length === 0 && Number.isInteger(group.sequenceIndex) && devNums.includes(String(group.sequenceIndex + 1))) {
        score += 45;
    }

    // Character bigram overlap
    if (normLabel.length >= 2 && normDev.length >= 2) {
        const bgA = extractBigrams(normLabel);
        const bgB = extractBigrams(normDev);
        let overlap = 0;
        bgA.forEach((bg) => {
            if (bgB.has(bg)) overlap += 1;
        });
        score += Math.min(120, overlap * 26);
    }

    return score;
};

/**
 * Layer 2 + Layer 3 smart auto-matcher:
 * Matches each logical bind group against available DCIM devices using explicit `templateDevice`,
 * sub-item labels/zones/numbers, and point-domain semantics.
 * For aggregate `supportsMultiDevice` groups without a single-unit number (e.g. "Room Avg Temp"),
 * if multiple homogeneous sensors match the domain, returns an array of matched device IDs!
 */
export const autoMatchDeviceAssignments = (groups, devices, options = {}) => {
    const devList = Array.isArray(devices) ? devices : [];
    const assignments = {};
    if (devList.length === 0 || !Array.isArray(groups) || groups.length === 0) {
        return assignments;
    }

    const minScore = Number.isFinite(options.minScore) ? options.minScore : 105;

    // Group siblings by shapeId + className so sequential siblings (Zone 1..4) avoid colliding on the same sensor when equally tied
    const usedByShape = new Map();

    groups.forEach((group) => {
        if (!group) return;
        const ranked = devList
            .map((dev) => ({
                dev,
                id: String(dev.id),
                score: scoreDeviceForGroup(group, dev),
            }))
            .filter((entry) => entry.score >= minScore)
            .sort((a, b) => b.score - a.score);

        if (ranked.length === 0) return;

        const labelNums = extractNumberTokens(group.explicitTemplateDevice || group.groupTitle || '');
        const wantsAggregatePool = Boolean(
            group.supportsMultiDevice
            && !group.explicitTemplateDevice
            && labelNums.length === 0
            && /avg|sum|mean|total|all|\u5e73\u5747|\u603b|\u6c47\u603b|\u5168\u90e8/i.test(
                `${group.groupTitle || ''} ${group.shapeTitle || ''} ${group.defaultAggregateMode || ''}`
            )
        );

        if (wantsAggregatePool && ranked.length > 1) {
            const topScore = ranked[0].score;
            const pool = ranked
                .filter((r) => r.score >= Math.max(minScore, topScore - 55))
                .slice(0, 12)
                .map((r) => r.id);
            if (pool.length > 1) {
                assignments[group.groupId] = pool;
                return;
            }
        }

        const shapeBucketKey = `${group.shapeId}::${group.className}`;
        const usedIds = usedByShape.get(shapeBucketKey) || new Set();
        let chosen = ranked[0];
        if (Number.isInteger(group.sequenceIndex) && usedIds.has(chosen.id) && ranked.length > 1) {
            const closeUnused = ranked.find((r) => !usedIds.has(r.id) && r.score >= chosen.score - 45);
            if (closeUnused) chosen = closeUnused;
        }
        assignments[group.groupId] = chosen.id;
        if (Number.isInteger(group.sequenceIndex)) {
            usedIds.add(chosen.id);
            usedByShape.set(shapeBucketKey, usedIds);
        }
    });

    return assignments;
};

export const autoMatchSlotAssignments = (groups, devices, options = {}) => {
    const devList = Array.isArray(devices) ? devices : [];
    const slotAssignments = {};
    if (devList.length === 0 || !Array.isArray(groups) || groups.length === 0) {
        return slotAssignments;
    }
    const minScore = Number.isFinite(options.minScore) ? options.minScore : 105;
    groups.forEach((group) => {
        if (!group || !Array.isArray(group.slots)) return;
        group.slots.forEach((slot) => {
            const slotExp = String((slot && slot.explicitTemplateDevice) || '').trim();
            if (!slotExp || slotExp === group.explicitTemplateDevice) return;
            const pseudoGroup = {
                explicitTemplateDevice: slotExp,
                groupTitle: slot.slotLabel || '',
                deviceHint: slotExp,
                shapeTitle: group.shapeTitle || '',
                slots: [slot],
                sequenceIndex: null,
            };
            const ranked = devList
                .map((dev) => ({ id: String(dev.id), score: scoreDeviceForGroup(pseudoGroup, dev) }))
                .filter((entry) => entry.score >= minScore)
                .sort((a, b) => b.score - a.score);
            if (ranked.length > 0) {
                slotAssignments[slot.token] = ranked[0].id;
            }
        });
    });
    return slotAssignments;
};

const normalizeDeviceIdList = (val) => {
    if (Array.isArray(val)) {
        return [...new Set(val.map((v) => String(v || '').trim()).filter(Boolean))];
    }
    if (val !== undefined && val !== null && String(val).trim() !== '') {
        return [String(val).trim()];
    }
    return [];
};

const resolveScopedManualPointSpec = (rawSpec, devId) => {
    if (rawSpec === undefined || rawSpec === null || rawSpec === '') return '';
    const str = String(rawSpec);
    const sepIdx = str.indexOf('@@');
    if (sepIdx > 0) {
        const specDevId = str.slice(0, sepIdx);
        return specDevId === String(devId) ? str.slice(sepIdx + 2) : '';
    }
    return str;
};

const matchPointOnLookup = (lookup, pointName, manualPointSpec) => {
    if (!lookup) return { hit: null, status: 'noDevice' };
    const raw = String(pointName || '').trim();
    if (manualPointSpec !== undefined && manualPointSpec !== null && manualPointSpec !== '') {
        const manualHit = lookup.byPointKey.get(String(manualPointSpec)) || lookup.list[Number(manualPointSpec)] || null;
        return {
            hit: manualHit,
            status: manualHit ? 'manual' : 'missing',
        };
    }
    const exact = lookup.exact.get(raw);
    const rawCandidates = exact || lookup.norm.get(normalizePointKey(raw)) || [];
    const typedCandidates = rawCandidates.filter((pt) => pt && String(pt.cmdtype || pt.CommandType || '').trim());
    const hasUntypedDuplicate = rawCandidates.some((pt) => !String((pt && (pt.cmdtype || pt.CommandType)) || '').trim());
    const candidates = typedCandidates.length === 1 && hasUntypedDuplicate ? typedCandidates : rawCandidates;
    if (candidates.length === 1) {
        return { hit: candidates[0], status: exact ? 'exact' : 'similar' };
    }
    return { hit: null, status: candidates.length > 1 ? 'ambiguous' : 'missing' };
};

/**
 * Full 3-layer multi-device batch binding executor:
 * - Layer 1: Default device + per-group device + per-slot device + `preserveBound` incremental mode
 * - Layer 2: Works seamlessly with `autoMatchDeviceAssignments` pre-populated `groupDeviceMap`
 * - Layer 3: Multi-device array assignment (`string[]`) on aggregate/multi-series slots expands into `dataKeys[]` / `dataKey[]`
 */
export const applyMultiDeviceBatchBinding = (shapes, config = {}) => {
    const {
        defaultDeviceId = '',
        groupDeviceMap = {},
        groupAggregateMap = {},
        slotDeviceMap = {},
        pointOverrides = {},
        devices = [],
        pointsByDeviceId = {},
        sourceHost = '',
        scopeIds = null,
        preserveBound = false,
        bindAlarmScope = true,
    } = config;

    const deviceMap = new Map();
    (Array.isArray(devices) ? devices : []).forEach((d) => {
        if (d && d.id !== undefined && d.id !== null) {
            deviceMap.set(String(d.id), d);
        }
    });

    const lookupByDeviceId = new Map();
    const getLookup = (devId) => {
        const key = String(devId || '');
        if (!key) return null;
        if (!lookupByDeviceId.has(key)) {
            const pts = pointsByDeviceId instanceof Map
                ? pointsByDeviceId.get(key)
                : pointsByDeviceId[key];
            if (!Array.isArray(pts)) return null;
            lookupByDeviceId.set(key, buildDevicePointLookup(pts));
        }
        return lookupByDeviceId.get(key);
    };

    const { groups, workingShapes } = scanShapeBindGroups(shapes, scopeIds, true);
    const scopeSet = Array.isArray(scopeIds) && scopeIds.length > 0 ? new Set(scopeIds) : null;

    const details = [];
    const unmatchedNames = [];
    const touchedAlarmDeviceIds = new Set();
    let matchedCount = 0;
    let unmatchedCount = 0;
    let preservedCount = 0;

    groups.forEach((group) => {
        const hasExplicitGroupDev = Object.prototype.hasOwnProperty.call(groupDeviceMap, group.groupId)
            && normalizeDeviceIdList(groupDeviceMap[group.groupId]).length > 0;
        const groupDevIds = hasExplicitGroupDev
            ? normalizeDeviceIdList(groupDeviceMap[group.groupId])
            : normalizeDeviceIdList(defaultDeviceId);
        const aggMode = groupAggregateMap[group.groupId] || group.defaultAggregateMode || 'avg';

        group.slots.forEach((slot) => {
            const hasExplicitSlotDev = Object.prototype.hasOwnProperty.call(slotDeviceMap, slot.token)
                && normalizeDeviceIdList(slotDeviceMap[slot.token]).length > 0;

            const effectiveDevIds = hasExplicitSlotDev
                ? normalizeDeviceIdList(slotDeviceMap[slot.token])
                : (group.supportsMultiDevice || slot.supportsMultiDevice
                    ? groupDevIds
                    : (groupDevIds.length > 0 ? [groupDevIds[0]] : []));

            const scopedManualSpec = effectiveDevIds.length === 1
                ? resolveScopedManualPointSpec(pointOverrides[slot.token], effectiveDevIds[0])
                : '';
            const hasManualPoint = Boolean(scopedManualSpec);

            // Preserve existing binding when preserveBound is enabled and user did not explicitly target this group/slot
            if (preserveBound && slot.alreadyBound && !hasExplicitGroupDev && !hasExplicitSlotDev && !hasManualPoint) {
                preservedCount += 1;
                slot.existingDeviceIds.forEach((id) => touchedAlarmDeviceIds.add(id));
                details.push({
                    id: slot.shapeId,
                    groupId: group.groupId,
                    groupTitle: group.fullTitle,
                    slotLabel: slot.slotLabel,
                    token: slot.token,
                    name: slot.pointName,
                    deviceIds: slot.existingDeviceIds,
                    hit: null,
                    hits: [],
                    preserved: true,
                    status: 'preserved',
                });
                return;
            }

            if (effectiveDevIds.length === 0) {
                if (slot.alreadyBound) {
                    slot.existingDeviceIds.forEach((id) => touchedAlarmDeviceIds.add(id));
                }
                details.push({
                    id: slot.shapeId,
                    groupId: group.groupId,
                    groupTitle: group.fullTitle,
                    slotLabel: slot.slotLabel,
                    token: slot.token,
                    name: slot.pointName,
                    deviceIds: [],
                    hit: null,
                    hits: [],
                    status: 'unassigned',
                });
                return;
            }

            const records = [];
            const hits = [];
            let lastStatus = 'missing';

            effectiveDevIds.forEach((devId) => {
                const dev = deviceMap.get(devId);
                const lookup = getLookup(devId);
                if (!dev || !lookup) {
                    lastStatus = 'loading';
                    return;
                }
                const manualSpec = effectiveDevIds.length === 1 ? scopedManualSpec : undefined;
                const { hit, status } = matchPointOnLookup(lookup, slot.pointName, manualSpec);
                lastStatus = status;
                if (hit) {
                    const autoAlias = slot.alias || (
                        effectiveDevIds.length > 1 && slot.isMultiChart
                            ? (dev.DeviceName || devId)
                            : ''
                    );
                    const rec = buildDeviceBindingRecord(dev, hit, {
                        isMultiChart: Boolean(slot.isMultiChart),
                        alias: autoAlias,
                        seriesName: slot.seriesName || '',
                        sourceHost,
                    });
                    records.push(rec);
                    hits.push({ deviceId: devId, point: hit });
                    touchedAlarmDeviceIds.add(devId);
                }
            });

            if (records.length > 0) {
                if (typeof slot.queueMultiEntry === 'function') {
                    slot.queueMultiEntry(records);
                } else if (typeof slot.apply === 'function') {
                    slot.apply(records, aggMode);
                }
                matchedCount += records.length;
                details.push({
                    id: slot.shapeId,
                    groupId: group.groupId,
                    groupTitle: group.fullTitle,
                    slotLabel: slot.slotLabel,
                    token: slot.token,
                    name: slot.pointName,
                    deviceIds: effectiveDevIds,
                    hit: hits[0].point,
                    hits,
                    status: hits.length === effectiveDevIds.length
                        ? (hasManualPoint ? 'manual' : lastStatus)
                        : 'partial',
                });
                if (hits.length < effectiveDevIds.length) {
                    unmatchedCount += (effectiveDevIds.length - hits.length);
                    unmatchedNames.push(`${group.fullTitle}: ${slot.pointName}`);
                }
            } else {
                unmatchedCount += 1;
                unmatchedNames.push(`${group.fullTitle}: ${slot.pointName}`);
                details.push({
                    id: slot.shapeId,
                    groupId: group.groupId,
                    groupTitle: group.fullTitle,
                    slotLabel: slot.slotLabel,
                    token: slot.token,
                    name: slot.pointName,
                    deviceIds: effectiveDevIds,
                    hit: null,
                    hits: [],
                    status: lastStatus,
                });
            }
        });
    });

    // Finalize multi-entry arrays and alarmList/alarmSummaryBar device scope
    const allChosenAlarmIds = [...touchedAlarmDeviceIds];
    if (allChosenAlarmIds.length === 0 && defaultDeviceId) {
        allChosenAlarmIds.push(String(defaultDeviceId));
    }

    workingShapes.forEach((shape) => {
        if (!shape || shape.draggable === false || !shape.moduleJson) return;
        const meta = shape.moduleJson.attrs || {};
        const child = (shape.moduleJson.children || [])[0];
        if ((child && child.className === 'wetHtml' && child.attrs && Array.isArray(child.attrs.rows)) ||
            (Array.isArray(meta.dataKey) && meta.dataKey.some(item => item && item.commandId))) return;
        if (scopeSet && !scopeSet.has(shape.id)) return;
        if (typeof shape.__commitMultiTopLevel === 'function') {
            const committed = shape.__commitMultiTopLevel(preserveBound);
            if (committed === false) {
                details.forEach((d) => {
                    if (d.id === shape.id && d.token.includes('::multi::') && d.hit) {
                        matchedCount -= 1;
                        d.retained = true;
                    }
                });
            }
            delete shape.__commitMultiTopLevel;
        }
        if (typeof shape.__commitFlowLine === 'function') {
            const committed = shape.__commitFlowLine(preserveBound);
            if (committed === false) {
                details.forEach((d) => {
                    if (d.id === shape.id && d.token.includes('::flow::') && d.hit) {
                        matchedCount -= 1;
                        d.retained = true;
                    }
                });
            }
            delete shape.__commitFlowLine;
        }

        const firstChild = Array.isArray(shape.moduleJson.children) ? shape.moduleJson.children[0] : null;
        const className = firstChild ? firstChild.className : '';
        if ((className === 'alarmList' || className === 'alarmSummaryBar') && bindAlarmScope && allChosenAlarmIds.length > 0) {
            const mAttrs = shape.moduleJson.attrs || {};
            const prevScope = mAttrs.alarmListFilter || {};
            const prevIds = preserveBound && Array.isArray(prevScope.deviceIds) ? prevScope.deviceIds.map(String) : [];
            const mergedIds = [...new Set([...prevIds, ...allChosenAlarmIds])];
            mAttrs.alarmListFilter = {
                ...prevScope,
                enabled: true,
                deviceIds: mergedIds,
            };
        }
    });

    return {
        groups,
        details,
        shapes: workingShapes,
        matchedCount,
        unmatchedCount,
        preservedCount,
        boundDeviceIds: allChosenAlarmIds,
        unmatchedNames: [...new Set(unmatchedNames)],
    };
};
