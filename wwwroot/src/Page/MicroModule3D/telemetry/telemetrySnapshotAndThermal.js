import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../../i18n';
import { isFrameActive } from '../../frameActivity';
import { PREVIEW_REALTIME_INTERVAL_MS } from '../../previewIncrementalRender';
import {
    cabinetText,
    capacityColor,
    unknownCapacityColor,
} from '../../cabinetAssets';
import {
    ALARM_LEVEL_VISUALS,
    EMPTY_TELEMETRY_SNAPSHOT,
    TELEMETRY_LIMIT_SETPOINT_RE,
    createDefaultCabinetReader,
    defaultTelemetryRequester,
    normalizeAlarmLightStripConfig,
    normalizeRackAssetBinding,
    normalizeTelemetryBinding,
    normalizeThermalOverlayConfig,
    parseAlarmLevelNumber,
    resolveEffectiveSourceHost,
} from './telemetryConfigAndVideo';
import {
    autoMatchTelemetryMetrics,
    buildAlarmsByDeviceId,
    buildDevicePointMapFromCommandRows,
    classifyTelemetryMetricCategory,
    collectCockpitManualBindings,
    fetchMicroModuleAreaCatalog,
    isPointMatchedByLiveAlarm,
    loadProtocolMetadataForHost,
    loadSnmpMetadataForDevices,
    resolveLightStripSnapshot,
    resolveMetricsForBinding,
    splitEmbeddedUnit,
    tryParseFiniteNumber,
} from './telemetryCatalogAndProtocol';
export const pollMicroModuleTelemetrySnapshot = async (
    config,
    {
        requester = defaultTelemetryRequester,
        cabinetReader = createDefaultCabinetReader(requester),
    } = {}
) => {
    if (!config || typeof config !== 'object') {
        return EMPTY_TELEMETRY_SNAPSHOT;
    }

    const activeRows = config.rowMode === 'single' ? ['A'] : ['A', 'B'];
    const rackTasks = [];
    const deviceBindings = [];
    const screenBindings = [];
    const stripConfig = normalizeAlarmLightStripConfig(config.alarmLightStrip);
    const hasLightStrip = Boolean(stripConfig && stripConfig.enabled);

    activeRows.forEach((rk) => {
        const list = config.rows && Array.isArray(config.rows[rk]) ? config.rows[rk] : [];
        list.forEach((item) => {
            if (!item || typeof item !== 'object' || !item.uid) return;
            if (item.type === 'it') {
                const assetB = normalizeRackAssetBinding(item.assetBinding);
                if (assetB && assetB.cabinetId) {
                    rackTasks.push({ uid: item.uid, item, binding: assetB });
                }
            } else if (item.type === 'cooling' || item.type === 'power') {
                const teleB = normalizeTelemetryBinding(item.telemetryBinding);
                if (teleB && teleB.deviceId) {
                    deviceBindings.push({ uid: item.uid, item, binding: teleB });
                }
            }
        });
    });

    if (config.rowMode !== 'single' && config.ends && typeof config.ends === 'object') {
        ['front', 'rear'].forEach((ek) => {
            const endObj = config.ends[ek];
            if (!endObj || typeof endObj !== 'object') return;
            ['left', 'right', 'header'].forEach((sk) => {
                const slot = endObj[sk];
                if (!slot || !slot.kind || slot.kind === 'none') return;
                const sb = normalizeTelemetryBinding(slot.telemetryBinding, { isScreen: true });
                if (sb) {
                    screenBindings.push({ endKey: ek, slotKey: sk, slot, binding: sb });
                }
            });
        });
    }

    const cockpitManualBindings = collectCockpitManualBindings(config);
    const thermalCfgNormalized = normalizeThermalOverlayConfig(config.thermalOverlay);
    const thermalSensorBindings = Array.isArray(thermalCfgNormalized.sensors)
        ? thermalCfgNormalized.sensors.filter((s) => s && s.deviceId && s.pointKey)
        : [];

    if (
        rackTasks.length === 0
        && deviceBindings.length === 0
        && screenBindings.length === 0
        && !hasLightStrip
        && cockpitManualBindings.length === 0
        && thermalSensorBindings.length === 0
    ) {
        return EMPTY_TELEMETRY_SNAPSHOT;
    }

    // 1. Group all DCIM telemetry device IDs by effective sourceHost
    const hostToDevIds = new Map();
    const registerHostDev = (rawHost, devId) => {
        if (!devId) return;
        const host = resolveEffectiveSourceHost(rawHost);
        if (!hostToDevIds.has(host)) {
            hostToDevIds.set(host, new Set());
        }
        hostToDevIds.get(host).add(String(devId));
    };

    deviceBindings.forEach(({ binding }) => registerHostDev(binding.sourceHost, binding.deviceId));
    cockpitManualBindings.forEach(({ deviceId }) => registerHostDev('', deviceId));
    thermalSensorBindings.forEach((s) => registerHostDev(s.sourceHost, s.deviceId));
    screenBindings.forEach(({ binding }) => {
        if (binding.mode === 'device' && binding.deviceId) {
            registerHostDev(binding.sourceHost, binding.deviceId);
        }
    });

    const stripHost = hasLightStrip ? resolveEffectiveSourceHost(stripConfig.sourceHost) : '';

    // 2. Fetch DCIM telemetry, area catalog & alarms per host in parallel with unique cabinet asset snapshots
    const hostResults = new Map();
    const uniqueCabinetIds = Array.from(new Set(rackTasks.map((rt) => rt.binding.cabinetId)));
    const cabinetResults = new Map();
    let stripAreaCatalog = null;
    let stripOnlyAlarmRows = null;

    const hostPromises = Array.from(hostToDevIds.entries()).map(async ([host, idSet]) => {
        const devIds = Array.from(idSet);
        const [protocolMeta, snmpMeta, cmdRes, alarmRes] = await Promise.all([
            loadProtocolMetadataForHost(host, requester),
            loadSnmpMetadataForDevices(host, devIds, requester),
            requester(host, 'GetDevCommandListKey', { ComboBox: 'all', DevIDs: devIds.join(',') }).catch(() => null),
            requester(host, 'GetAlarmListKey', { type: '1', ComboBox: 'all' }).catch(() => null),
        ]);
        const cmdRows = cmdRes && Number(cmdRes.code) === 100 && Array.isArray(cmdRes.data) ? cmdRes.data : [];
        const alarmRows = alarmRes && Number(alarmRes.code) === 100 && Array.isArray(alarmRes.data) ? alarmRes.data : [];
        hostResults.set(host, {
            pointsByDevId: buildDevicePointMapFromCommandRows(
                cmdRows,
                protocolMeta ? protocolMeta.normalizedItems : [],
                protocolMeta,
                snmpMeta
            ),
            alarmsByDevId: buildAlarmsByDeviceId(alarmRows),
            rawAlarmRows: alarmRows,
        });
    });

    const stripPromises = [];
    if (hasLightStrip) {
        if (stripConfig.areaIds.length > 0) {
            stripPromises.push(
                fetchMicroModuleAreaCatalog(stripConfig.sourceHost, requester)
                    .then((cat) => { stripAreaCatalog = cat; })
                    .catch(() => { stripAreaCatalog = { areas: [], devices: [] }; })
            );
        }
        if (!hostToDevIds.has(stripHost)) {
            stripPromises.push(
                requester(stripHost, 'GetAlarmListKey', { type: '1', ComboBox: 'all' })
                    .then((res) => {
                        stripOnlyAlarmRows = res && Number(res.code) === 100 && Array.isArray(res.data) ? res.data : [];
                    })
                    .catch(() => {
                        stripOnlyAlarmRows = [];
                    })
            );
        }
    }

    const cabinetPromises = uniqueCabinetIds.map(async (cabId) => {
        try {
            const snap = await cabinetReader(cabId);
            cabinetResults.set(cabId, { ok: true, snap });
        } catch (err) {
            cabinetResults.set(cabId, { ok: false, error: err && err.message ? err.message : 'loadFailed' });
        }
    });

    await Promise.all([...hostPromises, ...stripPromises, ...cabinetPromises]);

    const byUid = {};
    const alarmUids = [];
    const alarmByUid = {};
    const rackColorByUid = {};

    // Aggregation accumulators for summary screens
    const tempSamples = [];
    const humSamples = [];
    let powerSumKw = 0;
    let powerSampleCount = 0;
    let totalUsedU = 0;
    let totalRatedU = 0;
    let totalInstalledAssets = 0;
    let totalActiveAlarms = 0;

    // 3. Resolve cooling & power telemetry bindings
    deviceBindings.forEach(({ uid, item, binding }) => {
        const host = resolveEffectiveSourceHost(binding.sourceHost);
        const hostData = hostResults.get(host);
        const pointMap = hostData ? hostData.pointsByDevId.get(String(binding.deviceId)) : null;
        const alarms = (hostData && hostData.alarmsByDevId.get(String(binding.deviceId))) || [];
        const rawAlarmRows = (hostData && hostData.rawAlarmRows) || [];
        const metrics = resolveMetricsForBinding(binding, pointMap, alarms, item.type, rawAlarmRows);
        const allMetrics = (() => {
            if (!pointMap || pointMap.size === 0) return metrics;
            const seen = new Set();
            const merged = [];
            const pushMetric = (m) => {
                if (!m || !m.pointKey || seen.has(m.pointKey)) return;
                seen.add(m.pointKey);
                merged.push(m);
            };
            metrics.forEach(pushMetric);
            const discovered = Array.from(pointMap.values());
            const prioritized = autoMatchTelemetryMetrics(discovered, item.type, Math.min(12, discovered.length));
            prioritized.forEach((m) => {
                const hit = pointMap.get(m.pointKey);
                const valueText = hit && hit.valueText !== '' ? hit.valueText : '--';
                const isEnum = Boolean(hit && hit.isEnum);
                const isAnalog = Boolean(hit && hit.isAnalog);
                const dataType = (hit && hit.dataType) || '';
                const unit = isEnum ? '' : ((hit && hit.unit) || m.unit || '');
                const cmdType = (hit && hit.cmdType) || m.cmdType || '';
                const isAlarm = isPointMatchedByLiveAlarm(binding.deviceId, m.pointKey, rawAlarmRows, alarms);
                pushMetric({
                    pointKey: m.pointKey,
                    label: m.label || m.pointKey,
                    valueText,
                    unit,
                    cmdType,
                    dataType,
                    isEnum,
                    isAnalog,
                    category: classifyTelemetryMetricCategory({
                        cmdType,
                        pointKey: m.pointKey,
                        label: m.label || m.pointKey,
                        valueText,
                        unit,
                        isEnum,
                        isAnalog,
                        dataType,
                        isAlarm,
                    }),
                    formatted: valueText === '--' ? '--' : (unit ? `${valueText} ${unit}` : valueText),
                    isAlarm,
                });
            });
            discovered.forEach((pt) => {
                if (!pt || !pt.pointKey || seen.has(pt.pointKey)) return;
                const valueText = pt.valueText !== undefined && pt.valueText !== '' ? pt.valueText : '--';
                const isEnum = Boolean(pt.isEnum);
                const isAnalog = Boolean(pt.isAnalog);
                const dataType = pt.dataType || '';
                const unit = isEnum ? '' : (pt.unit || '');
                const cmdType = pt.cmdType || '';
                const isAlarm = isPointMatchedByLiveAlarm(binding.deviceId, pt.pointKey, rawAlarmRows, alarms);
                pushMetric({
                    pointKey: pt.pointKey,
                    label: pt.label || pt.pointKey,
                    valueText,
                    unit,
                    cmdType,
                    dataType,
                    isEnum,
                    isAnalog,
                    category: classifyTelemetryMetricCategory({
                        cmdType,
                        pointKey: pt.pointKey,
                        label: pt.label || pt.pointKey,
                        valueText,
                        unit,
                        isEnum,
                        isAnalog,
                        dataType,
                        isAlarm,
                    }),
                    formatted: valueText === '--' ? '--' : (unit ? `${valueText} ${unit}` : valueText),
                    isAlarm,
                });
            });
            return merged;
        })();

        let maxAlarmLevel = 0;
        let alarmLevelName = '';
        let alarmColorHex = '';
        let alarmPulseHz = 0;
        if (alarms.length > 0) {
            alarmUids.push(uid);
            totalActiveAlarms += alarms.length;
            const topAlarm = alarms[0];
            maxAlarmLevel = topAlarm.levelNum || parseAlarmLevelNumber(topAlarm.level);
            const vis = ALARM_LEVEL_VISUALS[maxAlarmLevel] || ALARM_LEVEL_VISUALS[4];
            alarmLevelName = t(vis.shortKey);
            alarmColorHex = vis.colorHex;
            alarmPulseHz = vis.pulseHz;
            alarmByUid[uid] = {
                uid,
                maxLevel: maxAlarmLevel,
                levelName: alarmLevelName,
                colorHex: alarmColorHex,
                pulseHz: alarmPulseHz,
                alarmCount: alarms.length,
            };
        }

        const summarySourceMetrics = (Array.isArray(allMetrics) && allMetrics.length > 0) ? allMetrics : metrics;
        let deviceTempPicked = false;
        let deviceHumPicked = false;
        let devicePowerPicked = false;
        summarySourceMetrics.forEach((m) => {
            const num = tryParseFiniteNumber(m.valueText);
            if (num === null) return;
            const keyText = `${m.pointKey || ''} ${m.label || ''}`;
            if (TELEMETRY_LIMIT_SETPOINT_RE.test(keyText)) return;
            if (item.type === 'cooling') {
                if (!deviceTempPicked && /\u56de\u98ce\u6e29|\u9001\u98ce\u6e29|\u6e29\u5ea6|temp/i.test(keyText) && num >= -10 && num <= 70) {
                    tempSamples.push(num);
                    deviceTempPicked = true;
                } else if (!deviceHumPicked && /\u56de\u98ce\u6e7f|\u9001\u98ce\u6e7f|\u6e7f\u5ea6|hum/i.test(keyText) && num >= 0 && num <= 100) {
                    humSamples.push(num);
                    deviceHumPicked = true;
                }
            } else if (item.type === 'power') {
                if (!devicePowerPicked && (/\u6709\u529f\u529f\u7387|\u603b\u529f\u7387|\u529f\u7387|power|\bkw\b/i.test(keyText) || /^kw$/i.test(m.unit))) {
                    powerSumKw += num;
                    powerSampleCount += 1;
                    devicePowerPicked = true;
                }
            }
        });

        byUid[uid] = {
            kind: 'telemetry',
            deviceId: binding.deviceId,
            deviceName: binding.deviceName || binding.deviceId,
            sourceHost: binding.sourceHost || '',
            online: Boolean(pointMap && pointMap.size > 0),
            hasAlarm: alarms.length > 0,
            alarmCount: alarms.length,
            maxAlarmLevel,
            alarmLevelName,
            alarmColorHex,
            alarmPulseHz,
            alarms,
            metrics,
            allMetrics,
        };
    });

    // 4. Resolve IT rack cabinet asset bindings (VIBuilder v2 4-color capacity standard)
    rackTasks.forEach(({ uid, binding }) => {
        const res = cabinetResults.get(binding.cabinetId);
        if (!res || !res.ok || !res.snap || !res.snap.summary) {
            rackColorByUid[uid] = unknownCapacityColor;
            byUid[uid] = {
                kind: 'asset',
                cabinetId: binding.cabinetId,
                cabinetName: binding.cabinetName || binding.cabinetId,
                locationText: '',
                valid: false,
                usedU: null,
                totalU: null,
                freeU: null,
                longestFreeU: null,
                rate: null,
                rateColor: unknownCapacityColor,
                assetCount: 0,
                slots: [],
                assets: [],
                usedPower: null,
                ratedPower: null,
                hasAlarm: false,
                error: t('microModule3D.assetLoadFailed'),
            };
            return;
        }
        const { cabinet, summary, capacityMetrics = {} } = res.snap;
        const rate = summary.valid && Number.isFinite(summary.rate) ? Math.round(summary.rate * 10) / 10 : null;
        const rateColor = rate !== null ? capacityColor(rate, binding) : unknownCapacityColor;
        rackColorByUid[uid] = rateColor;

        if (summary.valid && Number.isFinite(summary.used) && Number.isFinite(summary.total)) {
            totalUsedU += summary.used;
            totalRatedU += summary.total;
        }
        const assetsList = Array.isArray(summary.assets) ? summary.assets : [];
        const slotsList = Array.isArray(summary.slots) ? summary.slots : [];
        totalInstalledAssets += assetsList.length;

        const cabName = cabinetText(cabinet && cabinet.CabinetName)
            || binding.cabinetName
            || binding.cabinetId;
        const locationParts = [
            cabinetText(cabinet && cabinet.ServerName),
            cabinetText(cabinet && cabinet.AreaName),
            cabinetText(cabinet && cabinet.column),
        ].filter(Boolean);

        byUid[uid] = {
            kind: 'asset',
            cabinetId: binding.cabinetId,
            cabinetName: cabName,
            locationText: locationParts.join(' / '),
            valid: Boolean(summary.valid),
            usedU: summary.used,
            totalU: summary.total,
            freeU: summary.free,
            longestFreeU: summary.longestFree,
            rate,
            rateColor,
            assetCount: assetsList.length,
            slots: slotsList,
            assets: assetsList.map((a) => {
                const sortedPos = Array.isArray(a.positions)
                    ? a.positions.filter((n) => Number.isFinite(Number(n))).map(Number).sort((x, y) => x - y)
                    : [];
                const uStart = sortedPos.length > 0 ? sortedPos[0] : 1;
                const uEnd = sortedPos.length > 0 ? sortedPos[sortedPos.length - 1] : uStart;
                const uSpan = Math.max(1, uEnd - uStart + 1);
                const pos = sortedPos.length > 0
                    ? (uStart === uEnd
                        ? `U${String(uStart).padStart(2, '0')}`
                        : `U${String(uStart).padStart(2, '0')}-U${String(uEnd).padStart(2, '0')}`)
                    : 'U--';
                const statusVal = Array.isArray(a.statuses) && a.statuses.length > 0
                    ? a.statuses[0]
                    : 'installed';
                return {
                    id: String(a.id),
                    uRange: pos,
                    uStart,
                    uEnd,
                    uSpan,
                    positions: sortedPos,
                    name: a.name || a.number || String(a.id),
                    number: a.number || '',
                    model: a.model || '',
                    ip: a.ip || '',
                    serial: a.serial || '',
                    status: statusVal,
                };
            }),
            usedPower: capacityMetrics.UsedPower !== undefined ? capacityMetrics.UsedPower : null,
            ratedPower: capacityMetrics.RatedPower !== undefined ? capacityMetrics.RatedPower : null,
            hasAlarm: false,
            error: '',
        };
    });

    // 5. Resolve area-bound alarm-linked ambient light strip
    let lightStrip = null;
    if (hasLightStrip) {
        const stripHostData = hostResults.get(stripHost);
        const stripAlarmsRaw = stripHostData ? stripHostData.rawAlarmRows : (stripOnlyAlarmRows || []);
        lightStrip = resolveLightStripSnapshot(stripConfig, stripAlarmsRaw, stripAreaCatalog, deviceBindings);
        if (lightStrip && lightStrip.isAlarm) {
            totalActiveAlarms = Math.max(totalActiveAlarms, lightStrip.alarmCount);
        }
    }

    // 6. Build end-door screen live display payloads
    const screens = {
        front: { left: null, right: null, header: null },
        rear: { left: null, right: null, header: null },
    };

    const buildSummaryLines = () => {
        const lines = [];
        if (tempSamples.length > 0) {
            const avgT = (tempSamples.reduce((acc, v) => acc + v, 0) / tempSamples.length).toFixed(1);
            lines.push({ label: t('microModule3D.screenSummaryTemp'), value: `${avgT} \u00b0C` });
        }
        if (humSamples.length > 0) {
            const avgH = (humSamples.reduce((acc, v) => acc + v, 0) / humSamples.length).toFixed(1);
            lines.push({ label: t('microModule3D.screenSummaryHum'), value: `${avgH} %` });
        }
        if (powerSampleCount > 0) {
            lines.push({ label: t('microModule3D.screenSummaryPower'), value: `${powerSumKw.toFixed(1)} kW` });
        }
        if (totalRatedU > 0) {
            const pct = ((totalUsedU / totalRatedU) * 100).toFixed(0);
            lines.push({ label: t('microModule3D.screenSummaryRackU'), value: `${totalUsedU}/${totalRatedU}U (${pct}%)` });
        }
        if (rackTasks.length > 0) {
            lines.push({
                label: t('microModule3D.screenSummaryAssets'),
                value: t('microModule3D.assetInstalledCountVal').replace('{count}', String(totalInstalledAssets)),
            });
        }
        lines.push({
            label: t('microModule3D.screenSummaryAlarms'),
            value: String(totalActiveAlarms),
            isAlarm: totalActiveAlarms > 0,
        });
        return lines;
    };

    screenBindings.forEach(({ endKey, slotKey, slot, binding }) => {
        const isHeader = slotKey === 'header';
        if (binding.mode === 'summary') {
            const lines = buildSummaryLines();
            const headerSummaryText = lines
                .slice(0, 3)
                .map((l) => `${l.label} ${l.value}`)
                .join('  |  ');
            screens[endKey][slotKey] = {
                mode: 'summary',
                title: binding.title || config.name || t('microModule3D.screenCardEnvTitle'),
                headerText: isHeader
                    ? `${binding.title || slot.text || config.name || ''}  ${headerSummaryText}`.trim()
                    : '',
                lines: lines.slice(0, 5),
                hasAlarm: totalActiveAlarms > 0,
            };
        } else if (binding.mode === 'device' && binding.deviceId) {
            const host = resolveEffectiveSourceHost(binding.sourceHost);
            const hostData = hostResults.get(host);
            const pointMap = hostData ? hostData.pointsByDevId.get(String(binding.deviceId)) : null;
            const alarms = (hostData && hostData.alarmsByDevId.get(String(binding.deviceId))) || [];
            const rawAlarmRows = (hostData && hostData.rawAlarmRows) || [];
            const metrics = resolveMetricsForBinding(binding, pointMap, alarms, 'screen', rawAlarmRows);
            const lines = metrics.slice(0, 5).map((m) => ({
                label: m.label,
                value: m.formatted,
                isAlarm: m.isAlarm,
            }));
            const headerDeviceText = lines
                .slice(0, 3)
                .map((l) => `${l.label} ${l.value}`)
                .join('  |  ');
            screens[endKey][slotKey] = {
                mode: 'device',
                title: binding.title || binding.deviceName || t('microModule3D.screenCardEnvTitle'),
                headerText: isHeader
                    ? `${binding.title || slot.text || binding.deviceName || ''}  ${headerDeviceText}`.trim()
                    : '',
                lines,
                hasAlarm: alarms.length > 0,
            };
        }
    });

    const cockpitPointsByKey = {};
    const defaultHost = resolveEffectiveSourceHost('');
    const defaultHostData = hostResults.get(defaultHost);
    cockpitManualBindings.forEach(({ composite, deviceId, pointKey, unit }) => {
        const pointMap = defaultHostData ? defaultHostData.pointsByDevId.get(String(deviceId)) : null;
        const alarms = (defaultHostData && defaultHostData.alarmsByDevId.get(String(deviceId))) || [];
        let matched = null;
        if (pointMap) {
            matched = pointMap.get(pointKey) || pointMap.get(pointKey.toLowerCase()) || null;
            if (!matched) {
                for (const [, pt] of pointMap.entries()) {
                    if (pt && (pt.pointKey === pointKey || pt.label === pointKey)) {
                        matched = pt;
                        break;
                    }
                }
            }
        }
        const rawVal = matched ? (matched.valueText !== undefined ? matched.valueText : matched.value) : '';
        const split = splitEmbeddedUnit(rawVal);
        const defaultRawAlarms = (defaultHostData && defaultHostData.rawAlarmRows) || [];
        const isEnum = Boolean(matched && matched.isEnum);
        cockpitPointsByKey[composite] = {
            valueText: split.valueText || (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '' ? String(rawVal).trim() : ''),
            unit: isEnum ? '' : (unit || (matched && matched.unit) || split.unit || ''),
            isEnum,
            online: Boolean(pointMap && pointMap.size > 0),
            hasAlarm: isPointMatchedByLiveAlarm(deviceId, pointKey, defaultRawAlarms, alarms),
        };
    });

    const thermalSensorReadings = {};
    thermalSensorBindings.forEach((sensor) => {
        const host = resolveEffectiveSourceHost(sensor.sourceHost);
        const hostData = hostResults.get(host);
        const pointMap = hostData ? hostData.pointsByDevId.get(String(sensor.deviceId)) : null;
        let matched = null;
        if (pointMap) {
            matched = pointMap.get(sensor.pointKey) || pointMap.get(sensor.pointKey.toLowerCase()) || null;
            if (!matched) {
                for (const [, pt] of pointMap.entries()) {
                    if (pt && (pt.pointKey === sensor.pointKey || pt.label === sensor.pointKey)) {
                        matched = pt;
                        break;
                    }
                }
            }
        }
        const rawVal = matched ? (matched.valueText !== undefined ? matched.valueText : matched.value) : '';
        const split = splitEmbeddedUnit(rawVal);
        const valueText = split.valueText || (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '' ? String(rawVal).trim() : '');
        const num = tryParseFiniteNumber(valueText);
        if (num !== null && num >= -10 && num <= 70) {
            tempSamples.push(num);
        }
        thermalSensorReadings[sensor.id] = {
            valueText,
            tempC: (num !== null && num >= -10 && num <= 70) ? num : null,
            unit: (matched && matched.unit) || split.unit || '\u00b0C',
            online: Boolean(pointMap && pointMap.size > 0),
        };
    });

    const thermal = buildThermalFieldFromSnapshot(config, byUid, thermalSensorReadings);

    return {
        hasAnyBinding: true,
        loading: false,
        updatedAt: Date.now(),
        byUid,
        alarmUids,
        alarmByUid,
        rackColorByUid,
        lightStrip,
        thermal,
        thermalSensorReadings,
        screens,
        cockpitPointsByKey,
    };
};

/**
 * Computes a normalized cold-aisle temperature thermal field from live bound DCIM telemetry
 * (manual cold-aisle temp sensors + precision AC supply/return temperatures + IT rack capacity load),
 * falling back to a realistic baseline profile when no live temperature sensors are bound yet.
 */
export const buildThermalFieldFromSnapshot = (config, byUid = {}, thermalSensorReadings = {}) => {
    const safeCfg = config && typeof config === 'object' ? config : {};
    const thermalCfg = normalizeThermalOverlayConfig(safeCfg.thermalOverlay);
    const activeRows = safeCfg.rowMode === 'single' ? ['A'] : ['A', 'B'];
    const points = [];
    const liveTempValues = [];
    const supplyTemps = [];
    const returnTemps = [];
    const liveSensorPoints = [];

    const rowTotalLen = (rowKey) => {
        const list = safeCfg.rows && Array.isArray(safeCfg.rows[rowKey]) ? safeCfg.rows[rowKey] : [];
        return list.reduce((acc, it) => acc + Math.max(100, Number(it && it.widthMm) || 600), 0);
    };
    const maxLenMm = Math.max(600, ...activeRows.map((rk) => rowTotalLen(rk)));

    // Priority 1: Manual cold-aisle temperature sensor bindings
    const configuredSensors = Array.isArray(thermalCfg.sensors) ? thermalCfg.sensors : [];
    configuredSensors.forEach((sensor) => {
        if (!sensor || !sensor.id || !sensor.deviceId || !sensor.pointKey) return;
        const reading = thermalSensorReadings && thermalSensorReadings[sensor.id];
        const tempC = reading && Number.isFinite(Number(reading.tempC)) ? Number(reading.tempC) : null;
        if (tempC === null) return;
        const rounded = Math.round(tempC * 10) / 10;
        const pt = {
            uid: `sensor:${sensor.id}`,
            code: sensor.label || sensor.deviceName || sensor.pointKey || sensor.id,
            rowKey: sensor.position === 'rowB' ? 'B' : 'A',
            xNorm: sensor.xNorm,
            zNorm: sensor.zNorm,
            tempC: rounded,
            role: 'sensor',
            isLive: true,
        };
        points.push(pt);
        liveSensorPoints.push(pt);
        liveTempValues.push(rounded);
    });

    activeRows.forEach((rk) => {
        const list = safeCfg.rows && Array.isArray(safeCfg.rows[rk]) ? safeCfg.rows[rk] : [];
        const lenMm = rowTotalLen(rk);
        let cursorMm = Math.max(0, maxLenMm - lenMm);
        const zNorm = rk === 'B' ? 0.14 : 0.86;

        list.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            const wMm = Math.max(100, Number(item.widthMm) || 600);
            const xNorm = Math.max(0.03, Math.min(0.97, (cursorMm + wMm * 0.5) / maxLenMm));
            cursorMm += wMm;
            if (item.type === 'blank') return;

            const entry = byUid && item.uid ? byUid[item.uid] : null;
            if (item.type === 'cooling') {
                let supplyC = null;
                let returnC = null;
                let genericC = null;
                const candidateMetrics = entry && entry.kind === 'telemetry'
                    ? ((Array.isArray(entry.allMetrics) && entry.allMetrics.length > 0)
                        ? entry.allMetrics
                        : (Array.isArray(entry.metrics) ? entry.metrics : []))
                    : [];
                if (candidateMetrics.length > 0) {
                    candidateMetrics.forEach((m) => {
                        const num = tryParseFiniteNumber(m.valueText);
                        if (num === null || num < -10 || num > 70) return;
                        const k = `${m.pointKey || ''} ${m.label || ''}`;
                        if (TELEMETRY_LIMIT_SETPOINT_RE.test(k)) return;
                        if (supplyC === null && /\u9001\u98ce\u6e29|\u51fa\u98ce\u6e29|\u9001\u98ce.*\u6e29|supply.*temp/i.test(k)) {
                            supplyC = num;
                        } else if (returnC === null && /\u56de\u98ce\u6e29|\u8fdb\u98ce\u6e29|\u56de\u98ce.*\u6e29|return.*temp/i.test(k)) {
                            returnC = num;
                        } else if (
                            genericC === null
                            && /\u6e29\u5ea6|temp/i.test(k)
                            && !/\u51b7\u51bb\u6c34|\u51b7\u5374\u6c34|\u76d8\u7ba1|\u51b7\u51dd|\u84b8\u53d1|\u6392\u6c14|\u5438\u6c14|water|coil|pipe/i.test(k)
                        ) {
                            genericC = num;
                        }
                    });
                }
                const hasLive = supplyC !== null || returnC !== null || genericC !== null;
                const effReturnC = returnC !== null ? returnC : (genericC !== null ? genericC : 23.2);
                const effSupplyC = supplyC !== null ? supplyC : Math.max(16.0, Math.round((effReturnC - 5.2) * 10) / 10);
                if (hasLive) {
                    if (supplyC !== null) supplyTemps.push(supplyC);
                    if (returnC !== null) returnTemps.push(returnC);
                    liveTempValues.push(effReturnC);
                }
                // Cold-aisle diffuser point near aisle center + return-air point near cabinet face
                points.push({
                    uid: item.uid,
                    code: item.code || item.uid,
                    rowKey: rk,
                    xNorm,
                    zNorm: rk === 'B' ? 0.34 : 0.66,
                    tempC: Math.round(effSupplyC * 10) / 10,
                    supplyTempC: Math.round(effSupplyC * 10) / 10,
                    returnTempC: Math.round(effReturnC * 10) / 10,
                    role: 'coolingSupply',
                    isLive: hasLive,
                });
                points.push({
                    uid: `${item.uid}:ret`,
                    code: item.code || item.uid,
                    rowKey: rk,
                    xNorm,
                    zNorm,
                    tempC: Math.round(effReturnC * 10) / 10,
                    supplyTempC: Math.round(effSupplyC * 10) / 10,
                    returnTempC: Math.round(effReturnC * 10) / 10,
                    role: 'coolingReturn',
                    isLive: hasLive,
                });
            } else if (item.type === 'it') {
                const ratePct = entry && entry.kind === 'asset' && Number.isFinite(Number(entry.rate))
                    ? Number(entry.rate)
                    : null;
                const estRackTemp = ratePct !== null
                    ? Math.round((20.8 + (ratePct / 100) * 7.8) * 10) / 10
                    : 22.8;
                points.push({
                    uid: item.uid,
                    code: item.code || item.uid,
                    rowKey: rk,
                    xNorm,
                    zNorm,
                    tempC: estRackTemp,
                    role: 'rackLoad',
                    isLive: ratePct !== null,
                });
            }
        });
    });

    const sourceMode = liveTempValues.length > 0 ? 'live' : 'estimated';
    const evalPoints = liveSensorPoints.length > 0
        ? liveSensorPoints
        : points.filter((p) => p.role !== 'coolingSupply');
    const allTemps = (evalPoints.length > 0 ? evalPoints : points).map((p) => p.tempC);
    const avgTempC = allTemps.length > 0
        ? Math.round((allTemps.reduce((a, b) => a + b, 0) / allTemps.length) * 10) / 10
        : 22.5;
    let peakTempC = avgTempC;
    let peakCode = '';
    (evalPoints.length > 0 ? evalPoints : points).forEach((p) => {
        if (p.tempC >= peakTempC) {
            peakTempC = p.tempC;
            peakCode = p.code;
        }
    });
    const supplyAvgC = supplyTemps.length > 0
        ? Math.round((supplyTemps.reduce((a, b) => a + b, 0) / supplyTemps.length) * 10) / 10
        : 18.2;
    const returnAvgC = returnTemps.length > 0
        ? Math.round((returnTemps.reduce((a, b) => a + b, 0) / returnTemps.length) * 10) / 10
        : avgTempC;

    return {
        sourceMode,
        liveSensorCount: liveSensorPoints.length,
        minTempC: thermalCfg.minTempC,
        maxTempC: thermalCfg.maxTempC,
        avgTempC,
        peakTempC,
        peakCode,
        supplyAvgC,
        returnAvgC,
        points,
    };
};

export const computeBindingSignature = (config) => {
    if (!config || typeof config !== 'object') return '';
    const activeRows = config.rowMode === 'single' ? ['A'] : ['A', 'B'];
    const parts = [];
    activeRows.forEach((rk) => {
        const list = config.rows && Array.isArray(config.rows[rk]) ? config.rows[rk] : [];
        list.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            if (item.type === 'it' && item.assetBinding && item.assetBinding.cabinetId) {
                parts.push(`A:${item.uid}:${item.assetBinding.cabinetId}`);
            } else if ((item.type === 'cooling' || item.type === 'power') && item.telemetryBinding && item.telemetryBinding.deviceId) {
                parts.push(`T:${item.uid}:${item.telemetryBinding.sourceHost || ''}:${item.telemetryBinding.deviceId}:${JSON.stringify(item.telemetryBinding.metrics || [])}`);
            }
        });
    });
    if (config.rowMode !== 'single' && config.ends && typeof config.ends === 'object') {
        ['front', 'rear'].forEach((ek) => {
            const endObj = config.ends[ek];
            if (!endObj || typeof endObj !== 'object') return;
            ['left', 'right', 'header'].forEach((sk) => {
                const slot = endObj[sk];
                if (slot && slot.kind && slot.kind !== 'none' && slot.telemetryBinding && slot.telemetryBinding.mode && slot.telemetryBinding.mode !== 'none') {
                    parts.push(`S:${ek}.${sk}:${JSON.stringify(slot.telemetryBinding)}`);
                }
            });
        });
    }
    const strip = normalizeAlarmLightStripConfig(config.alarmLightStrip);
    if (strip && strip.enabled) {
        parts.push(`L:${strip.sourceHost}:${strip.areaIds.join(',')}:${strip.minLevel}:${strip.normalColor}:${strip.pulseAnimation ? 1 : 0}`);
    }
    const manualPts = collectCockpitManualBindings(config);
    if (manualPts.length > 0) {
        parts.push(`C:${manualPts.map((p) => p.composite).sort().join(',')}`);
    }
    const thermCfg = normalizeThermalOverlayConfig(config.thermalOverlay);
    if (Array.isArray(thermCfg.sensors) && thermCfg.sensors.length > 0) {
        const boundSensors = thermCfg.sensors.filter((s) => s && s.deviceId && s.pointKey);
        if (boundSensors.length > 0) {
            parts.push(`TS:${boundSensors.map((s) => `${s.id}:${s.sourceHost || ''}:${s.deviceId}:${s.pointKey}:${s.position}`).join(',')}`);
        }
    }
    return parts.join('|');
};

/**
 * React hook used by MicroModule3DViewport to poll live telemetry, alarms, and cabinet assets
 * without remounting or rebuilding the 3D scene.
 */
export const useMicroModuleTelemetry = (config, { enabled = true, pollIntervalMs = PREVIEW_REALTIME_INTERVAL_MS } = {}) => {
    const bindingSig = useMemo(() => computeBindingSignature(config), [config]);
    const configRef = useRef(config);
    configRef.current = config;

    const [snapshot, setSnapshot] = useState(EMPTY_TELEMETRY_SNAPSHOT);

    useEffect(() => {
        if (!enabled || !bindingSig) {
            setSnapshot(EMPTY_TELEMETRY_SNAPSHOT);
            return undefined;
        }

        let disposed = false;
        let inFlight = false;
        let rerunRequested = false;

        const executePoll = async () => {
            if (disposed) return;
            if (inFlight) {
                rerunRequested = true;
                return;
            }
            if (typeof document !== 'undefined' && document.hidden) return;
            if (!isFrameActive()) return;
            inFlight = true;
            try {
                const next = await pollMicroModuleTelemetrySnapshot(configRef.current);
                if (!disposed) {
                    setSnapshot(next);
                }
            } catch (err) {
                // Keep last valid snapshot on transient network error
            } finally {
                inFlight = false;
                if (!disposed && rerunRequested) {
                    rerunRequested = false;
                    void executePoll();
                }
            }
        };

        setSnapshot((prev) => (prev.hasAnyBinding ? prev : { ...EMPTY_TELEMETRY_SNAPSHOT, hasAnyBinding: true, loading: true }));
        void executePoll();

        const handleCabinetChanged = () => {
            void executePoll();
        };
        if (typeof window !== 'undefined') {
            window.addEventListener('cabinet-assets-changed', handleCabinetChanged);
        }

        const timerId = pollIntervalMs > 0
            ? setInterval(() => {
                void executePoll();
            }, pollIntervalMs)
            : null;

        return () => {
            disposed = true;
            if (timerId !== null) clearInterval(timerId);
            if (typeof window !== 'undefined') {
                window.removeEventListener('cabinet-assets-changed', handleCabinetChanged);
            }
        };
    }, [enabled, bindingSig, pollIntervalMs]);

    return snapshot;
};
