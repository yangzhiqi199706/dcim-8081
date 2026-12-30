import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import { cabinetId, cabinetText } from './cabinetAssets';
import {
    buildDualRackCablePath,
    buildSingleRackCablePath,
    computeRackDeviceBlockGeometry,
    loadCabinetAssetRoutes,
    loadCabinetRouteVisual,
    resolveRouteCableStyle,
} from './cabinetAssetRoutes';
import { popupAppearanceProps } from './popupAppearance';

const text = (key) => t('cabinetAssets.' + key);
const shown = (val) => cabinetText(val) || '\u2014';
const errorKey = (err) => (
    err && /^cabinetAssets\.[a-zA-Z0-9_]+$/.test(err.message)
        ? err.message
        : 'cabinetAssets.loadFailed'
);

const estimateSvgTextWidth = (str, fontSize = 11) => {
    const s = String(str || '');
    let units = 0;
    for (let i = 0; i < s.length; i += 1) {
        units += s.charCodeAt(i) > 255 ? 1.05 : 0.6;
    }
    return units * fontSize;
};

const formatEndpointLocation = (ep) => {
    if (!ep) return text('route_unknownLoc');
    if (ep.racked === false) return text('route_unracked');
    const parts = [];
    if (ep.areaName) parts.push(ep.areaName);
    if (ep.column) parts.push(`${ep.column}${text('route_colSuffix')}`);
    if (ep.position) parts.push(`${ep.position}${text('route_cabSuffix')}`);
    if (ep.uLocationLabel) parts.push(ep.uLocationLabel);
    return parts.length ? parts.join(' / ') : text('route_racked');
};

const formatCompactSideSummary = (ep) => {
    if (!ep) return '\u2014';
    const loc = [
        ep.column ? `${ep.column}${text('route_colSuffix')}` : '',
        ep.position ? `${ep.position}${text('route_cabSuffix')}` : '',
        ep.uLocation ? `${ep.uLocation}U` : '',
    ].filter(Boolean).join('');
    const title = loc || ep.assetsNumber || ep.brandModel || ep.areaName || '\u2014';
    return ep.port ? `${title} [${ep.port}]` : title;
};

const formatCabinetTitle = (cab) => {
    if (!cab) return text('route_unknownCab');
    const pos = cab.position ? `${cab.position}${text('route_cabSuffix')}` : `#${cab.cabinetId || ''}`;
    const col = cab.column ? `${cab.column}${text('route_colSuffix')}` : '';
    return col ? `${col} \u00b7 ${pos}` : pos;
};

function RackElevationColumn({ cab, sideRole, rowHeightPx, relatedPeerMap, currentAssetId, onJumpRoute }) {
    const totalU = Math.max(1, Number.parseInt(cab.totalU, 10) || 42);
    const devices = Array.isArray(cab.devices) ? cab.devices : [];
    const targetUMap = {};
    devices.forEach((dev) => {
        if (dev.role === 'A' || dev.role === 'B' || dev.role === 'AB' || dev.role === 'M') {
            for (let u = dev.uStart; u <= dev.uEnd; u += 1) {
                targetUMap[u] = dev.role;
            }
        }
    });

    const headerClass = sideRole === 'AB'
        ? 'is-ab'
        : (sideRole === 'B' ? 'is-b' : (sideRole === 'CHAIN' ? 'is-chain' : 'is-a'));
    const roleLabel = sideRole === 'AB'
        ? text('route_sameCabinetAB')
        : (sideRole === 'B'
            ? text('route_bCabinet')
            : (sideRole === 'CHAIN'
                ? `${text('route_chainNode')} ${(cab.nodeIndices || []).join(', ')}`
                : text('route_aCabinet')));
    const subTitle = [cab.areaName || text('route_unassignedArea'), cab.serverName, roleLabel]
        .filter(Boolean)
        .join(' \u00b7 ');
    const totalHeight = totalU * rowHeightPx;

    const uNumbers = [];
    for (let u = totalU; u >= 1; u -= 1) {
        uNumbers.push(u);
    }

    return (
        <div className="ca-rv-rack-col" data-rv-rack-side={sideRole}>
            <div className={`ca-rv-rack-head ${headerClass}`}>
                <div className="ca-rv-rack-titles">
                    <div className="ca-rv-rack-title-main">{formatCabinetTitle(cab)}</div>
                    <div className="ca-rv-rack-title-sub">{subTitle}</div>
                </div>
                <div className="ca-rv-rack-stat">{`${cab.usedU || 0} / ${totalU}U`}</div>
            </div>
            <div className="ca-rv-rack-frame">
                <div className="ca-rv-rack-rails" style={{ height: totalHeight }}>
                    {uNumbers.map((u) => {
                        const role = targetUMap[u];
                        const cls = role === 'A' || role === 'AB'
                            ? 'is-target-a'
                            : (role === 'B' ? 'is-target-b' : (role === 'M' ? 'is-target-m' : ''));
                        return (
                            <div key={u} className={`ca-rv-u-num ${cls}`.trim()} style={{ height: rowHeightPx }}>
                                {u}
                            </div>
                        );
                    })}
                </div>
                <div className="ca-rv-rack-slots" style={{ height: totalHeight }}>
                    {uNumbers.map((u) => (
                        <div key={u} className="ca-rv-u-row" style={{ height: rowHeightPx }} />
                    ))}
                    {devices.map((item, idx) => {
                        const geo = computeRackDeviceBlockGeometry(totalU, item.uStart, item.uEnd, rowHeightPx);
                        const relPeer = relatedPeerMap[`${cab.cabinetId}::${item.assetId}`] || null;
                        const isSelf = cabinetId(item.assetId) && cabinetId(item.assetId) === cabinetId(currentAssetId);
                        let roleCls = '';
                        let anchorRole = undefined;
                        let badgeText = '';
                        let badgeTone = '';

                        if (item.linkNodeIndex && item.linkNodeIndex > 0) {
                            if (item.linkNodeRole === 'start') {
                                roleCls = 'role-a';
                                anchorRole = 'A';
                                badgeText = String(item.linkNodeIndex);
                                badgeTone = 'a';
                            } else if (item.linkNodeRole === 'end') {
                                roleCls = 'role-b';
                                anchorRole = 'B';
                                badgeText = String(item.linkNodeIndex);
                                badgeTone = 'b';
                            } else {
                                roleCls = 'role-mid';
                                badgeText = String(item.linkNodeIndex);
                                badgeTone = 'mid';
                            }
                        } else if (item.role === 'A') {
                            roleCls = 'role-a';
                            anchorRole = 'A';
                            badgeText = 'A';
                            badgeTone = 'a';
                        } else if (item.role === 'B') {
                            roleCls = 'role-b';
                            anchorRole = 'B';
                            badgeText = 'B';
                            badgeTone = 'b';
                        } else if (item.role === 'AB') {
                            roleCls = 'role-ab';
                            anchorRole = 'AB';
                            badgeText = 'A/B';
                            badgeTone = 'a';
                        } else if (relPeer) {
                            roleCls = 'role-peer';
                            badgeText = text('route_relShort');
                            badgeTone = 'peer';
                        }

                        const displayName = (item.brandModel && item.assetsNumber && geo.height >= 16)
                            ? `${item.assetsNumber} \u00b7 ${item.brandModel}`
                            : (item.assetsNumber || item.assetsDescribe || item.brandModel || `#${item.assetId}`);
                        const tipParts = [
                            `${formatCabinetTitle(cab)} / ${item.uLocationLabel || ''}`,
                            item.assetsTypeName,
                            item.brandModel,
                            item.assetsDescribe,
                        ].filter(Boolean);

                        return (
                            <div
                                key={`${item.assetId || idx}-${item.uStart}`}
                                className={`ca-rv-device ${roleCls}${isSelf ? ' is-self-device' : ''}`.trim()}
                                style={{ top: geo.top, height: geo.height }}
                                data-rv-anchor={anchorRole}
                                data-rv-node-index={item.linkNodeIndex && item.linkNodeIndex > 0 ? String(item.linkNodeIndex) : undefined}
                                data-rv-cabinet-id={String(cab.cabinetId)}
                                data-rv-asset-id={String(item.assetId)}
                                title={tipParts.join(' | ')}
                                onClick={relPeer ? () => onJumpRoute(String(relPeer.id)) : undefined}
                            >
                                {badgeText && <span className={`ca-rv-badge tone-${badgeTone}`}>{badgeText}</span>}
                                <span className="ca-rv-dev-name">{displayName}</span>
                                <span className="ca-rv-dev-u">{item.uLocationLabel}</span>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

function UnrackedEndpointColumn({ ep, sideRole }) {
    const isMid = ep && ep.nodeRole === 'mid';
    const isA = sideRole === 'A';
    const headerCls = isMid ? 'is-chain' : (isA ? 'is-a' : 'is-b');
    const roleCls = isMid ? 'role-mid' : (isA ? 'role-a' : 'role-b');
    const name = (ep && (ep.assetsNumber || ep.assetsDescribe)) || `#${(ep && ep.assetId) || ''}`;
    const titleLabel = ep && ep.nodeIndex
        ? `${text('route_nodePrefix')} ${ep.nodeIndex} (${text('route_unracked')})`
        : `${sideRole} (${text('route_unracked')})`;

    return (
        <div className="ca-rv-rack-col" data-rv-rack-side={sideRole}>
            <div className={`ca-rv-rack-head ${headerCls}`}>
                <div className="ca-rv-rack-titles">
                    <div className="ca-rv-rack-title-main">{titleLabel}</div>
                    <div className="ca-rv-rack-title-sub">{text('route_unrackedHint')}</div>
                </div>
            </div>
            <div className="ca-rv-unracked-box">
                <div
                    className={`ca-rv-unracked-anchor ${roleCls}`}
                    data-rv-anchor={sideRole}
                    data-rv-node-index={ep && ep.nodeIndex ? String(ep.nodeIndex) : undefined}
                    data-rv-asset-id={ep && ep.assetId ? String(ep.assetId) : undefined}
                >
                    <strong>{name}</strong>
                    <span>{[ep && ep.assetsTypeName, ep && ep.brandModel].filter(Boolean).join(' \u00b7 ') || '\u2014'}</span>
                    {ep && ep.assetsDescribe && <small>{ep.assetsDescribe}</small>}
                </div>
            </div>
        </div>
    );
}

export default function CabinetAssetRouteDialog({
    asset,
    allowedIds,
    backgroundColor,
    onClose,
}) {
    const appearance = popupAppearanceProps(backgroundColor);
    const scopeKey = JSON.stringify(allowedIds || []);
    const [routeType, setRouteType] = useState('');
    const [keyword, setKeyword] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [listRetry, setListRetry] = useState(0);
    const [listState, setListState] = useState({ loading: true, error: '', data: null });

    const [activeRouteId, setActiveRouteId] = useState('');
    const [historyStack, setHistoryStack] = useState([]);
    const [zoomed, setZoomed] = useState(false);
    const [showRelated, setShowRelated] = useState(false);
    const [visualRetry, setVisualRetry] = useState(0);
    const [visualState, setVisualState] = useState({ loading: false, error: '', data: null });
    const [cableShapes, setCableShapes] = useState({ width: 0, height: 0, items: [], related: [] });

    const stageWrapRef = useRef(null);
    const canvasRef = useRef(null);
    const autoCenteredKeyRef = useRef('');

    const translateCableType = useCallback((key) => text('route_cable_' + key), []);

    // 1. Load routes associated with the current device
    useEffect(() => {
        let active = true;
        setListState((prev) => ({ ...prev, loading: true, error: '' }));
        loadCabinetAssetRoutes(
            asset && asset.id,
            JSON.parse(scopeKey),
            {
                page: 1,
                pageSize: 50,
                routeType,
                search: appliedSearch,
                currentAssetNumber: asset && asset.number,
                translateCableType,
            }
        )
            .then((data) => {
                if (!active) return;
                setListState({ loading: false, error: '', data });
                const nextRows = data && Array.isArray(data.rows) ? data.rows : [];
                setActiveRouteId((prevId) => {
                    if (prevId && nextRows.some((r) => r.id === prevId)) return prevId;
                    const firstValid = nextRows.find((r) => cabinetId(r.id));
                    return firstValid ? firstValid.id : '';
                });
            })
            .catch((err) => {
                if (active) {
                    setListState({ loading: false, error: errorKey(err), data: null });
                }
            });
        return () => { active = false; };
    }, [asset, scopeKey, routeType, appliedSearch, listRetry, translateCableType]);

    // 2. Load visual rack topology immediately for the active route
    useEffect(() => {
        const cleanId = cabinetId(activeRouteId);
        if (!cleanId) {
            setVisualState({ loading: false, error: '', data: null });
            return undefined;
        }
        let active = true;
        setVisualState({ loading: true, error: '', data: null });
        loadCabinetRouteVisual(cleanId)
            .then((data) => {
                if (active) setVisualState({ loading: false, error: '', data });
            })
            .catch((err) => {
                if (active) setVisualState({ loading: false, error: errorKey(err), data: null });
            });
        return () => { active = false; };
    }, [activeRouteId, visualRetry]);

    const allRows = useMemo(() => (listState.data ? listState.data.rows : []), [listState.data]);
    const filteredRows = useMemo(() => {
        const needle = keyword.trim().toLowerCase();
        if (!needle) return allRows;
        return allRows.filter((row) => {
            const hay = [
                row.id,
                row.routeName,
                row.middleSummary,
                row.cable.summaryText,
                row.endpointA.areaName,
                row.endpointA.column,
                row.endpointA.position,
                row.endpointA.uLocation,
                row.endpointA.port,
                row.endpointA.assetsNumber,
                row.endpointA.brandModel,
                row.endpointA.assetsDescribe,
                row.endpointB.areaName,
                row.endpointB.column,
                row.endpointB.position,
                row.endpointB.uLocation,
                row.endpointB.port,
                row.endpointB.assetsNumber,
                row.endpointB.brandModel,
                row.endpointB.assetsDescribe,
            ].filter(Boolean).join(' ').toLowerCase();
            return hay.includes(needle);
        });
    }, [allRows, keyword]);

    const selectRouteFromList = (targetId) => {
        const clean = cabinetId(targetId);
        if (!clean || clean === activeRouteId) return;
        setHistoryStack([]);
        setShowRelated(false);
        setActiveRouteId(clean);
    };

    const jumpToRelatedRoute = useCallback((targetId) => {
        const clean = cabinetId(targetId);
        if (!clean || clean === activeRouteId) return;
        setHistoryStack((prev) => [...prev, activeRouteId]);
        setActiveRouteId(clean);
    }, [activeRouteId]);

    const goBackRoute = () => {
        if (!historyStack.length) return;
        const prev = historyStack[historyStack.length - 1];
        setHistoryStack((s) => s.slice(0, -1));
        setActiveRouteId(prev);
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        setAppliedSearch(keyword.trim());
    };

    const handleResetFilters = () => {
        setKeyword('');
        setAppliedSearch('');
        setRouteType('');
    };

    const handleRefreshAll = () => {
        setListRetry((n) => n + 1);
        if (cabinetId(activeRouteId)) {
            setVisualRetry((n) => n + 1);
        }
    };

    const data = visualState.data;
    const epA = useMemo(() => (data && data.endpointA) || {}, [data]);
    const epB = useMemo(() => (data && data.endpointB) || {}, [data]);
    const rel = useMemo(() => (data && data.relation) || { layout: 'dual', label: '' }, [data]);
    const cabinets = useMemo(() => (data && Array.isArray(data.cabinets) ? data.cabinets : []), [data]);
    const nodes = useMemo(() => (data && Array.isArray(data.nodes) ? data.nodes : []), [data]);
    const hops = useMemo(() => (data && Array.isArray(data.hops) ? data.hops : []), [data]);
    const relatedRoutes = useMemo(() => (data && Array.isArray(data.relatedRoutes) ? data.relatedRoutes : []), [data]);
    const relatedTotal = Number(data && data.relatedTotal) || relatedRoutes.length;
    const isChain = Boolean(data && data.route && data.route.routeType === 'link' && nodes.length >= 3 && hops.length >= 2);

    const cabById = useMemo(() => {
        const map = {};
        cabinets.forEach((c) => {
            if (c && c.cabinetId !== undefined) map[String(c.cabinetId)] = c;
        });
        return map;
    }, [cabinets]);

    const isSingle = Boolean(!isChain && rel.layout === 'single' && epA.cabinetId && cabById[String(epA.cabinetId)]);
    const rowHeightPx = zoomed ? 21 : 13;

    const relatedPeerMap = useMemo(() => {
        const map = {};
        if (!showRelated) return map;
        relatedRoutes.forEach((item) => {
            if (item && item.inCurrentView && item.peerCabinetId && item.peerAssetId) {
                const k = `${item.peerCabinetId}::${item.peerAssetId}`;
                if (!map[k]) map[k] = item;
            }
        });
        return map;
    }, [showRelated, relatedRoutes]);

    const measureCables = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas || !data) return;
        const cRect = canvas.getBoundingClientRect();
        if (!cRect.width || !cRect.height) return;

        const findAnchor = (side, ep) => (
            canvas.querySelector(`[data-rv-anchor="${side}"]`)
            || canvas.querySelector('[data-rv-anchor="AB"]')
            || (ep && ep.cabinetId && ep.assetId
                ? canvas.querySelector(`[data-rv-cabinet-id="${ep.cabinetId}"][data-rv-asset-id="${ep.assetId}"]`)
                : null)
            || canvas.querySelector(`[data-rv-rack-side="${side}"] .ca-rv-rack-head`)
            || canvas.querySelector('[data-rv-rack-side="AB"] .ca-rv-rack-head')
        );

        const elA = findAnchor('A', epA);
        const elB = findAnchor('B', epB);
        const relatedLines = [];

        if (showRelated && relatedRoutes.length > 0) {
            let relDrawn = 0;
            relatedRoutes.forEach((item) => {
                if (!item || !item.inCurrentView || !item.peerCabinetId || !item.peerAssetId) return;
                const localEl = item.anchorSide === 'B' ? elB : elA;
                const peerEl = canvas.querySelector(`[data-rv-cabinet-id="${item.peerCabinetId}"][data-rv-asset-id="${item.peerAssetId}"]`);
                if (!localEl || !peerEl) return;
                const lRect = localEl.getBoundingClientRect();
                const pRect = peerEl.getBoundingClientRect();
                const sameX = Math.abs((lRect.left + lRect.width / 2) - (pRect.left + pRect.width / 2)) < 40;
                let rp1;
                let rp2;
                let curve;
                if (sameX) {
                    rp1 = { x: lRect.left - cRect.left, y: lRect.top - cRect.top + lRect.height / 2 };
                    rp2 = { x: pRect.left - cRect.left, y: pRect.top - cRect.top + pRect.height / 2 };
                    curve = buildSingleRackCablePath(rp1, rp2, 'left', 36 + (relDrawn % 3) * 14);
                } else if (lRect.left < pRect.left) {
                    rp1 = { x: lRect.right - cRect.left, y: lRect.top - cRect.top + lRect.height / 2 };
                    rp2 = { x: pRect.left - cRect.left, y: pRect.top - cRect.top + pRect.height / 2 };
                    curve = buildDualRackCablePath(rp1, rp2, (relDrawn % 2 === 0 ? -1 : 1) * (18 + (relDrawn % 3) * 10));
                } else {
                    rp1 = { x: lRect.left - cRect.left, y: lRect.top - cRect.top + lRect.height / 2 };
                    rp2 = { x: pRect.right - cRect.left, y: pRect.top - cRect.top + pRect.height / 2 };
                    curve = buildDualRackCablePath(rp1, rp2, (relDrawn % 2 === 0 ? 1 : -1) * (18 + (relDrawn % 3) * 10));
                }
                const st = resolveRouteCableStyle(item, translateCableType);
                relatedLines.push({
                    id: String(item.id),
                    d: curve.d,
                    endPt: rp2,
                    color: st.color || '#C084FC',
                });
                relDrawn += 1;
            });
        }

        const mainItems = [];
        const buildPortTag = (pt, portText, alignRight, borderColor) => {
            if (!portText) return null;
            const tw = Math.max(36, estimateSvgTextWidth(portText, 10) + 14);
            const tx = alignRight ? (pt.x - tw - 9) : (pt.x + 9);
            const ty = pt.y - 20;
            return { x: tx, y: ty, w: tw, text: portText, color: borderColor };
        };

        if (isChain) {
            const hopPalette = ['#38BDF8', '#A855F7', '#22D3A6', '#FACC15', '#F97316', '#EC4899'];
            let sameCabCount = 0;
            hops.forEach((hop, hi) => {
                const fromEl = canvas.querySelector(`[data-rv-node-index="${hop.fromNodeIndex}"]`);
                const toEl = canvas.querySelector(`[data-rv-node-index="${hop.toNodeIndex}"]`);
                if (!fromEl || !toEl) return;
                const fRect = fromEl.getBoundingClientRect();
                const tRect = toEl.getBoundingClientRect();
                const sameX = Math.abs((fRect.left + fRect.width / 2) - (tRect.left + tRect.width / 2)) < 44;
                let hp1;
                let hp2;
                let curve;
                let alignEndRight = true;
                if (sameX) {
                    hp1 = { x: fRect.right - cRect.left, y: fRect.top - cRect.top + fRect.height / 2 };
                    hp2 = { x: tRect.right - cRect.left, y: tRect.top - cRect.top + tRect.height / 2 };
                    curve = buildSingleRackCablePath(hp1, hp2, 'right', 54 + (sameCabCount % 4) * 20);
                    alignEndRight = false;
                    sameCabCount += 1;
                } else if (fRect.left < tRect.left) {
                    hp1 = { x: fRect.right - cRect.left, y: fRect.top - cRect.top + fRect.height / 2 };
                    hp2 = { x: tRect.left - cRect.left, y: tRect.top - cRect.top + tRect.height / 2 };
                    const spanPx = hp2.x - hp1.x;
                    const arcOffset = spanPx > 320 ? (-42 - (hi % 3) * 18) : ((hi % 2 === 0 ? -1 : 1) * 10);
                    curve = buildDualRackCablePath(hp1, hp2, arcOffset);
                } else {
                    hp1 = { x: fRect.left - cRect.left, y: fRect.top - cRect.top + fRect.height / 2 };
                    hp2 = { x: tRect.right - cRect.left, y: tRect.top - cRect.top + tRect.height / 2 };
                    curve = buildDualRackCablePath(hp1, hp2, 46 + (hi % 3) * 18);
                    alignEndRight = false;
                }
                const hStyle = resolveRouteCableStyle(hop, translateCableType);
                const hColor = hStyle.hasCustomColor ? hStyle.color : hopPalette[hi % hopPalette.length];
                const pillText = `${text('route_hopShort')}${hop.hopIndex}${hStyle.summaryText ? ` \u00b7 ${hStyle.summaryText}` : ''}`;
                const pillW = Math.max(58, estimateSvgTextWidth(pillText, 10.5) + 20);
                mainItems.push({
                    key: `hop-${hop.hopIndex || hi}`,
                    d: curve.d,
                    p1: hp1,
                    p2: hp2,
                    stroke: hColor,
                    accent: hColor,
                    portA: buildPortTag(hp1, hop.fromPort, !sameX && fRect.left > tRect.left, hColor),
                    portB: buildPortTag(hp2, hop.toPort, alignEndRight, hColor),
                    pill: { x: curve.midX - pillW / 2, y: curve.midY - 10, w: pillW, h: 20, midX: curve.midX, midY: curve.midY, text: pillText },
                });
            });
        } else if (elA && elB) {
            const aRect = elA.getBoundingClientRect();
            const bRect = elB.getBoundingClientRect();
            const p1 = { x: aRect.right - cRect.left, y: aRect.top - cRect.top + aRect.height / 2 };
            const p2 = isSingle
                ? { x: bRect.right - cRect.left, y: bRect.top - cRect.top + bRect.height / 2 }
                : { x: bRect.left - cRect.left, y: bRect.top - cRect.top + bRect.height / 2 };
            const curve = isSingle
                ? buildSingleRackCablePath(p1, p2, 'right')
                : buildDualRackCablePath(p1, p2, 0);
            const st = resolveRouteCableStyle(data.route || {}, translateCableType);
            const uSummary = `${epA.uLocationLabel || 'A'} \u21c4 ${epB.uLocationLabel || 'B'}`;
            const pillText = st.summaryText ? `${st.summaryText} \u00b7 ${uSummary}` : uSummary;
            const pillW = Math.max(96, estimateSvgTextWidth(pillText, 11) + 26);
            mainItems.push({
                key: 'main',
                d: curve.d,
                p1,
                p2,
                stroke: st.hasCustomColor ? st.color : 'url(#caRvCableGrad)',
                accent: st.color || '#38BDF8',
                portA: buildPortTag(p1, epA.port, false, st.color || '#38BDF8'),
                portB: buildPortTag(p2, epB.port, !isSingle, st.hasCustomColor ? st.color : '#22D3A6'),
                pill: { x: curve.midX - pillW / 2, y: curve.midY - 11, w: pillW, h: 22, midX: curve.midX, midY: curve.midY, text: pillText },
            });
        }

        setCableShapes({
            width: Math.ceil(cRect.width),
            height: Math.ceil(cRect.height),
            items: mainItems,
            related: relatedLines,
        });

        // Auto-center the left cabinet scroll viewport onto the connected target U-slots once per route/zoom change
        const scrollKey = `${activeRouteId}:${zoomed ? 'z' : 'f'}`;
        const wrap = stageWrapRef.current;
        if (wrap && autoCenteredKeyRef.current !== scrollKey && mainItems.length > 0) {
            autoCenteredKeyRef.current = scrollKey;
            const avgY = mainItems.reduce((acc, it) => acc + (it.p1.y + it.p2.y) / 2, 0) / mainItems.length;
            if (wrap.scrollHeight > wrap.clientHeight + 12) {
                wrap.scrollTop = Math.max(0, Math.round(avgY - wrap.clientHeight / 2));
            }
        }
    }, [activeRouteId, data, epA, epB, hops, isChain, isSingle, relatedRoutes, showRelated, translateCableType, zoomed]);

    useLayoutEffect(() => {
        if (!data) return undefined;
        measureCables();
        const t1 = setTimeout(measureCables, 70);
        const onResize = () => measureCables();
        window.addEventListener('resize', onResize);
        return () => {
            clearTimeout(t1);
            window.removeEventListener('resize', onResize);
        };
    }, [data, zoomed, showRelated, measureCables]);

    const mainCableStyle = useMemo(
        () => resolveRouteCableStyle(data && data.route, translateCableType),
        [data, translateCableType]
    );

    const renderChainStage = () => {
        const seen = new Set();
        const cols = [];
        nodes.forEach((node, idx) => {
            if (node.racked && node.cabinetId && cabById[String(node.cabinetId)]) {
                const cid = String(node.cabinetId);
                if (!seen.has(cid)) {
                    seen.add(cid);
                    cols.push(
                        <RackElevationColumn
                            key={`cab-${cid}`}
                            cab={cabById[cid]}
                            sideRole="CHAIN"
                            rowHeightPx={rowHeightPx}
                            relatedPeerMap={relatedPeerMap}
                            currentAssetId={asset && asset.id}
                            onJumpRoute={jumpToRelatedRoute}
                        />
                    );
                }
            } else {
                const role = node.nodeRole === 'start' ? 'A' : (node.nodeRole === 'end' ? 'B' : `N${node.nodeIndex || idx + 1}`);
                cols.push(<UnrackedEndpointColumn key={`unr-${idx}`} ep={node} sideRole={role} />);
            }
        });
        return cols.reduce((acc, col, idx) => {
            if (idx > 0) acc.push(<div key={`sp-${idx}`} className="ca-rv-chain-spacer" />);
            acc.push(col);
            return acc;
        }, []);
    };

    const renderEndpointCard = (ep, side) => {
        const isA = side === 'A';
        const isSelf = Boolean(
            (cabinetId(ep.assetId) && cabinetId(asset && asset.id) && cabinetId(ep.assetId) === cabinetId(asset && asset.id))
            || (ep.assetsNumber && asset && asset.number && ep.assetsNumber === asset.number)
        );
        return (
            <div className={`ca-rv-ep-card ${isA ? 'is-a' : 'is-b'}`}>
                <div className="ca-rv-ep-head">
                    <span className={`ca-rv-pill ${isA ? 'tone-a' : 'tone-b'}`}>{isA ? text('route_sideA') : text('route_sideB')}</span>
                    <strong>{isA ? text('route_epATitle') : text('route_epBTitle')}</strong>
                    {isSelf && <span className={`ca-route-self-tag${isA ? '' : ' is-b'}`}>{text('route_selfTag')}</span>}
                </div>
                <dl className="ca-rv-ep-grid">
                    <div><dt>{text('detail_AssetsNumber')}</dt><dd>{shown(ep.assetsNumber || (ep.assetId ? `#${ep.assetId}` : ''))}</dd></div>
                    <div><dt>{text('detail_AssetsTypeName')}</dt><dd>{shown(ep.assetsTypeName)}</dd></div>
                    <div><dt>{text('detail_BrandModel')}</dt><dd>{shown(ep.brandModel)}</dd></div>
                    <div><dt>{text('positions')}</dt><dd>{shown(ep.uLocationLabel)}</dd></div>
                    <div><dt>{text('route_colPort')}</dt><dd>{ep.port ? <span className={`ca-route-port${isA ? '' : ' is-b'}`}>{ep.port}</span> : '\u2014'}</dd></div>
                    <div><dt>{text('route_location')}</dt><dd>{formatEndpointLocation(ep)}</dd></div>
                    <div className="is-full"><dt>{text('detail_AssetsDescribe')}</dt><dd>{shown(ep.assetsDescribe)}</dd></div>
                </dl>
            </div>
        );
    };

    const totalRoutes = listState.data ? listState.data.total : allRows.length;
    const modalTitle = activeRouteId
        ? `${text('route_topologyTitle')} #${activeRouteId} \u00b7 ${(asset && (asset.name || asset.id)) || ''}`
        : `${text('routeQueryTitle')} \u00b7 ${(asset && (asset.name || asset.id)) || ''}`;

    return (
        <Modal
            open
            centered
            width={1360}
            zIndex={2260}
            footer={null}
            maskClosable={false}
            onCancel={onClose}
            title={modalTitle}
            className={`cabinet-assets-modal ca-route-dialog ca-route-workbench-modal ${appearance.className}`}
            style={appearance.style}
        >
            <div
                className="ca-rv-workbench"
                onClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }}
            >
                {/* Top Path Summary & Topology Toolbar */}
                <div className="ca-rv-topbar">
                    <div className="ca-rv-path-summary">
                        {data ? (
                            isChain ? (
                                <>
                                    <span className="ca-rv-pill tone-mid">
                                        {`${rel.label || text('route_typeLink')}${data.route && data.route.routeName ? ` \u00b7 ${data.route.routeName}` : ''}`}
                                    </span>
                                    {nodes.map((pn, idx) => (
                                        <React.Fragment key={pn.nodeIndex || idx}>
                                            <span className={`ca-rv-pill ${pn.nodeRole === 'start' ? 'tone-a' : (pn.nodeRole === 'end' ? 'tone-b' : 'tone-mid')}`}>
                                                {`${pn.nodeIndex} \u00b7 ${pn.assetsNumber || `#${pn.assetId}`}${pn.uLocationLabel ? ` (${pn.uLocationLabel})` : ''}`}
                                            </span>
                                            {idx < nodes.length - 1 && <span className="ca-rv-arrow">{'\u2501\u2501\u25b6'}</span>}
                                        </React.Fragment>
                                    ))}
                                </>
                            ) : (
                                <>
                                    <span className="ca-rv-pill tone-a">
                                        {`A \u00b7 ${formatEndpointLocation(epA)}${epA.port ? ` [${epA.port}]` : ''}`}
                                    </span>
                                    <span className="ca-rv-arrow">{'\u2501\u2501'}</span>
                                    {rel.label && <span className="ca-rv-pill tone-rel">{rel.label}</span>}
                                    {mainCableStyle.summaryText && (
                                        <span className="ca-route-cable-pill" style={{ borderColor: mainCableStyle.color, color: mainCableStyle.color }}>
                                            <i style={{ backgroundColor: mainCableStyle.color }} />
                                            {mainCableStyle.summaryText}
                                        </span>
                                    )}
                                    <span className="ca-rv-arrow">{'\u2501\u2501\u25b6'}</span>
                                    <span className="ca-rv-pill tone-b">
                                        {`B \u00b7 ${formatEndpointLocation(epB)}${epB.port ? ` [${epB.port}]` : ''}`}
                                    </span>
                                </>
                            )
                        ) : (
                            <span className="ca-rv-device-summary">
                                <strong>{(asset && (asset.name || asset.id)) || '\u2014'}</strong>
                                {asset && asset.number && <span>{` \u00b7 ${asset.number}`}</span>}
                            </span>
                        )}
                    </div>
                    <div className="ca-rv-controls">
                        {historyStack.length > 0 && (
                            <button type="button" className="ca-rv-btn" onClick={goBackRoute}>
                                {`\u2190 #${historyStack[historyStack.length - 1]}`}
                            </button>
                        )}
                        <button
                            type="button"
                            className={`ca-rv-btn${showRelated ? ' is-active' : ''}`}
                            disabled={!data || relatedTotal === 0}
                            onClick={() => setShowRelated((v) => !v)}
                        >
                            {relatedTotal > 0
                                ? `${text(showRelated ? 'route_hideRelated' : 'route_showRelated')} (${relatedTotal})`
                                : text('route_noRelated')}
                        </button>
                        <button type="button" className={`ca-rv-btn${!zoomed ? ' is-active' : ''}`} disabled={!data} onClick={() => setZoomed(false)}>
                            {text('route_zoomFit')}
                        </button>
                        <button type="button" className={`ca-rv-btn${zoomed ? ' is-active' : ''}`} disabled={!data} onClick={() => setZoomed(true)}>
                            {text('route_zoomDetail')}
                        </button>
                        <button type="button" className="ca-rv-btn" disabled={listState.loading || visualState.loading} onClick={handleRefreshAll}>
                            {text('refresh')}
                        </button>
                    </div>
                </div>

                {/* Main Split Workbench: Left = Full-Height Cabinet Topology Stage, Right = Route Query/Jump Box + Endpoint Detail Box */}
                <div className="ca-rv-split-body">
                    {/* LEFT: Cabinet Elevation & Cable Display Area */}
                    <div className="ca-rv-left-pane">
                        <div
                            ref={stageWrapRef}
                            className={`ca-rv-stage-wrap${zoomed ? ' is-zoomed' : ''}`}
                        >
                            {(listState.loading && !activeRouteId) || visualState.loading ? (
                                <div className="ca-rv-stage-placeholder" role="status">{text('loading')}</div>
                            ) : visualState.error ? (
                                <div className="ca-rv-stage-placeholder ca-warning" role="alert">
                                    <span>{t(visualState.error)}</span>
                                    <button type="button" className="ca-rv-btn" onClick={() => setVisualRetry((n) => n + 1)}>
                                        {text('refresh')}
                                    </button>
                                </div>
                            ) : !data ? (
                                <div className="ca-rv-stage-placeholder">{text(listState.error ? 'loadFailed' : 'route_empty')}</div>
                            ) : (
                                <div
                                    ref={canvasRef}
                                    className={`ca-rv-stage-canvas ${isChain ? 'layout-chain' : (isSingle ? 'layout-single' : 'layout-dual')}`}
                                >
                                    {cableShapes.width > 0 && (
                                        <svg
                                            className="ca-rv-svg"
                                            width={cableShapes.width}
                                            height={cableShapes.height}
                                            viewBox={`0 0 ${cableShapes.width} ${cableShapes.height}`}
                                        >
                                            <defs>
                                                <linearGradient id="caRvCableGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                                                    <stop offset="0%" stopColor="#38BDF8" />
                                                    <stop offset="50%" stopColor="#60A5FA" />
                                                    <stop offset="100%" stopColor="#22D3A6" />
                                                </linearGradient>
                                            </defs>
                                            {cableShapes.related.map((relLine) => (
                                                <g
                                                    key={`rel-${relLine.id}`}
                                                    className="ca-rv-rel-hit"
                                                    onClick={() => jumpToRelatedRoute(relLine.id)}
                                                >
                                                    <path d={relLine.d} fill="none" stroke="transparent" strokeWidth="12" />
                                                    <path d={relLine.d} fill="none" stroke={relLine.color} strokeWidth="2" strokeDasharray="5 4" strokeOpacity="0.82" />
                                                    <circle cx={relLine.endPt.x} cy={relLine.endPt.y} r="3.5" fill={relLine.color} stroke="#060D38" strokeWidth="1.2" />
                                                </g>
                                            ))}
                                            {cableShapes.items.map((item) => (
                                                <g key={item.key}>
                                                    <path d={item.d} fill="none" stroke={item.stroke} strokeWidth="6" strokeOpacity="0.22" />
                                                    <path d={item.d} fill="none" stroke={item.stroke} strokeWidth="2.8" strokeLinecap="round" />
                                                    <path d={item.d} fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.72" className="ca-rv-cable-flow" />
                                                    <circle cx={item.p1.x} cy={item.p1.y} r="4.8" fill={item.accent} stroke="#040B38" strokeWidth="1.8" />
                                                    <circle cx={item.p2.x} cy={item.p2.y} r="4.8" fill={item.accent} stroke="#040B38" strokeWidth="1.8" />
                                                    {item.portA && (
                                                        <g>
                                                            <rect x={item.portA.x} y={item.portA.y} width={item.portA.w} height="16" rx="4" fill="#061042" fillOpacity="0.94" stroke={item.portA.color} strokeWidth="1" />
                                                            <text x={item.portA.x + item.portA.w / 2} y={item.portA.y + 11.5} fill="#F8FAFC" fontSize="10" textAnchor="middle">{item.portA.text}</text>
                                                        </g>
                                                    )}
                                                    {item.portB && (
                                                        <g>
                                                            <rect x={item.portB.x} y={item.portB.y} width={item.portB.w} height="16" rx="4" fill="#061042" fillOpacity="0.94" stroke={item.portB.color} strokeWidth="1" />
                                                            <text x={item.portB.x + item.portB.w / 2} y={item.portB.y + 11.5} fill="#F8FAFC" fontSize="10" textAnchor="middle">{item.portB.text}</text>
                                                        </g>
                                                    )}
                                                    {item.pill && (
                                                        <g>
                                                            <rect x={item.pill.x} y={item.pill.y} width={item.pill.w} height={item.pill.h} rx="11" fill="#071248" stroke={item.accent} strokeWidth="1.2" />
                                                            <text x={item.pill.midX} y={item.pill.midY + 3.6} fill="#F8FAFC" fontSize="11" fontWeight="600" textAnchor="middle">{item.pill.text}</text>
                                                        </g>
                                                    )}
                                                </g>
                                            ))}
                                        </svg>
                                    )}

                                    {isChain ? renderChainStage() : isSingle ? (
                                        <RackElevationColumn
                                            cab={cabById[String(epA.cabinetId)]}
                                            sideRole="AB"
                                            rowHeightPx={rowHeightPx}
                                            relatedPeerMap={relatedPeerMap}
                                            currentAssetId={asset && asset.id}
                                            onJumpRoute={jumpToRelatedRoute}
                                        />
                                    ) : (
                                        <>
                                            {epA.racked && epA.cabinetId && cabById[String(epA.cabinetId)] ? (
                                                <RackElevationColumn
                                                    cab={cabById[String(epA.cabinetId)]}
                                                    sideRole="A"
                                                    rowHeightPx={rowHeightPx}
                                                    relatedPeerMap={relatedPeerMap}
                                                    currentAssetId={asset && asset.id}
                                                    onJumpRoute={jumpToRelatedRoute}
                                                />
                                            ) : <UnrackedEndpointColumn ep={epA} sideRole="A" />}

                                            <div className="ca-rv-bridge-lane">
                                                <div className="ca-rv-bridge-divider" />
                                                <div className="ca-rv-bridge-caption">
                                                    <strong>{rel.label}</strong>
                                                    {rel.summary && <span>{rel.summary}</span>}
                                                </div>
                                            </div>

                                            {epB.racked && epB.cabinetId && cabById[String(epB.cabinetId)] ? (
                                                <RackElevationColumn
                                                    cab={cabById[String(epB.cabinetId)]}
                                                    sideRole="B"
                                                    rowHeightPx={rowHeightPx}
                                                    relatedPeerMap={relatedPeerMap}
                                                    currentAssetId={asset && asset.id}
                                                    onJumpRoute={jumpToRelatedRoute}
                                                />
                                            ) : <UnrackedEndpointColumn ep={epB} sideRole="B" />}
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                        <div className="ca-rv-legend">
                            <span><i className="is-a" />{text('route_sideA')}</span>
                            {isChain && <span><i className="is-mid" />{text('route_midNode')}</span>}
                            <span><i className="is-b" />{text('route_sideB')}</span>
                            <span><i className="is-self" />{text('route_selfTag')}</span>
                            <span><i className="is-other" />{text('route_refDevice')}</span>
                        </div>
                    </div>

                    {/* RIGHT: Top Box = Route Query & Quick Switcher, Bottom Box = Endpoint / Chain Asset Details */}
                    <div className="ca-rv-right-pane">
                        {/* Top-Right Box: Query & Switch Device Routes */}
                        <section className="ca-rv-query-card">
                            <div className="ca-rv-query-head">
                                <strong>{text('route_switcherTitle')}</strong>
                                <span className="ca-route-count-pill">
                                    {text('route_totalCount').replace('{count}', String(totalRoutes))}
                                </span>
                            </div>
                            <form className="ca-rv-query-controls" onSubmit={handleSearchSubmit}>
                                <select
                                    aria-label={text('route_typeFilter')}
                                    value={routeType}
                                    onChange={(e) => setRouteType(e.target.value)}
                                >
                                    <option value="">{text('route_typeAll')}</option>
                                    <option value="p2p">{text('route_typeP2p')}</option>
                                    <option value="link">{text('route_typeLinkFull')}</option>
                                </select>
                                <input
                                    type="search"
                                    aria-label={text('route_searchPlaceholder')}
                                    placeholder={text('route_searchShortPlaceholder')}
                                    value={keyword}
                                    onChange={(e) => setKeyword(e.target.value)}
                                />
                                {(keyword || routeType || appliedSearch) && (
                                    <button type="button" className="ca-rv-mini-btn" onClick={handleResetFilters}>
                                        {text('route_resetBtn')}
                                    </button>
                                )}
                            </form>
                            {listState.error && <p role="alert" className="ca-warning">{t(listState.error)}</p>}
                            <div className="ca-rv-route-list">
                                {filteredRows.map((row, idx) => {
                                    const isActive = row.id && String(row.id) === String(activeRouteId);
                                    const roleBadge = row.currentRole === 'A'
                                        ? `A${text('route_endSuffix')}\u00b7${text('route_selfTag')}`
                                        : (row.currentRole === 'B'
                                            ? `B${text('route_endSuffix')}\u00b7${text('route_selfTag')}`
                                            : (row.currentRole === 'mid' ? text('route_selfViaTag') : ''));
                                    const peerDesc = row.currentRole === 'A'
                                        ? (row.endpointB.assetsDescribe || row.endpointB.brandModel || row.endpointB.assetsNumber)
                                        : (row.endpointA.assetsDescribe || row.endpointA.brandModel || row.endpointA.assetsNumber);
                                    return (
                                        <button
                                            key={row.id || idx}
                                            type="button"
                                            data-route-row={row.id || idx}
                                            aria-pressed={Boolean(isActive)}
                                            className={`ca-rv-route-item${isActive ? ' is-active' : ''}`}
                                            onClick={() => selectRouteFromList(row.id)}
                                        >
                                            <div className="ca-rv-route-item-top">
                                                <span className="ca-rv-route-id">{`#${row.id}`}</span>
                                                <span className={`ca-route-type-badge ${row.isLink ? 'is-link' : 'is-p2p'}`}>
                                                    {row.isLink
                                                        ? text('route_linkHops').replace('{count}', String(row.hopCount))
                                                        : text('route_typeP2p')}
                                                </span>
                                                {roleBadge && (
                                                    <span className={`ca-route-self-tag${row.currentRole === 'B' ? ' is-b' : (row.currentRole === 'mid' ? ' is-mid' : '')}`}>
                                                        {roleBadge}
                                                    </span>
                                                )}
                                                {row.cable.summaryText && (
                                                    <span
                                                        className="ca-route-cable-pill"
                                                        style={{ borderColor: row.cable.color, color: row.cable.color }}
                                                    >
                                                        <i style={{ backgroundColor: row.cable.color }} />
                                                        {row.cable.summaryText}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="ca-rv-route-item-path">
                                                <span>{formatCompactSideSummary(row.endpointA)}</span>
                                                <em>{'\u21c4'}</em>
                                                <span>{formatCompactSideSummary(row.endpointB)}</span>
                                            </div>
                                            {(row.middleSummary || peerDesc) && (
                                                <div className="ca-rv-route-item-sub">
                                                    {row.middleSummary
                                                        ? `${text('route_viaPrefix')}${row.middleSummary}`
                                                        : peerDesc}
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                                {!listState.loading && filteredRows.length === 0 && (
                                    <div className="ca-rv-list-empty">
                                        {text(keyword || routeType || appliedSearch ? 'noMatches' : 'route_empty')}
                                    </div>
                                )}
                            </div>
                        </section>

                        {/* Bottom-Right Box: Active Route A / B / Chain Endpoint Details & Related Hops */}
                        <section className="ca-rv-details-card">
                            {data ? (
                                <>
                                    {isChain ? (
                                        nodes.map((n, idx) => (
                                            <div key={n.nodeIndex || idx} className={`ca-rv-ep-card ${n.nodeRole === 'start' ? 'is-a' : (n.nodeRole === 'end' ? 'is-b' : 'is-mid')}`}>
                                                <div className="ca-rv-ep-head">
                                                    <span className={`ca-rv-pill ${n.nodeRole === 'start' ? 'tone-a' : (n.nodeRole === 'end' ? 'tone-b' : 'tone-mid')}`}>
                                                        {`${text('route_nodePrefix')} ${n.nodeIndex}`}
                                                    </span>
                                                    <strong>
                                                        {n.nodeRole === 'start' ? text('route_sideA') : (n.nodeRole === 'end' ? text('route_sideB') : text('route_midNode'))}
                                                    </strong>
                                                </div>
                                                <dl className="ca-rv-ep-grid">
                                                    <div><dt>{text('detail_AssetsNumber')}</dt><dd>{shown(n.assetsNumber || `#${n.assetId}`)}</dd></div>
                                                    <div><dt>{text('detail_AssetsTypeName')}</dt><dd>{shown(n.assetsTypeName)}</dd></div>
                                                    <div><dt>{text('detail_BrandModel')}</dt><dd>{shown(n.brandModel)}</dd></div>
                                                    <div><dt>{text('positions')}</dt><dd>{shown(n.uLocationLabel)}</dd></div>
                                                    <div className="is-full">
                                                        <dt>{text('route_colPort')}</dt>
                                                        <dd>
                                                            {n.inPort && <span className="ca-route-port">{`${text('route_inPort')}: ${n.inPort}`}</span>}
                                                            {n.outPort && <span className="ca-route-port is-b">{`${text('route_outPort')}: ${n.outPort}`}</span>}
                                                            {!n.inPort && !n.outPort && '\u2014'}
                                                        </dd>
                                                    </div>
                                                    <div className="is-full"><dt>{text('route_location')}</dt><dd>{formatEndpointLocation(n)}</dd></div>
                                                    <div className="is-full"><dt>{text('detail_AssetsDescribe')}</dt><dd>{shown(n.assetsDescribe)}</dd></div>
                                                </dl>
                                            </div>
                                        ))
                                    ) : (
                                        <>
                                            {renderEndpointCard(epA, 'A')}
                                            {renderEndpointCard(epB, 'B')}
                                        </>
                                    )}

                                    {showRelated && relatedRoutes.length > 0 && (
                                        <div className="ca-rv-related-box">
                                            <div className="ca-rv-related-head">{text('route_relatedHeader')}</div>
                                            <div className="ca-rv-related-list">
                                                {relatedRoutes.map((relItem) => {
                                                    const st = resolveRouteCableStyle(relItem, translateCableType);
                                                    const peerName = relItem.peerAssetsNumber || relItem.peerAssetsDescribe || `#${relItem.peerAssetId}`;
                                                    const arrow = relItem.direction === 'out' ? '\u2192' : '\u2190';
                                                    return (
                                                        <button
                                                            key={relItem.id}
                                                            type="button"
                                                            className="ca-rv-related-item"
                                                            onClick={() => jumpToRelatedRoute(String(relItem.id))}
                                                        >
                                                            <span>
                                                                {st.color && <i className="ca-route-dot" style={{ backgroundColor: st.color }} />}
                                                                {`${relItem.anchorSide || 'A'} ${arrow} ${peerName}`}
                                                            </span>
                                                            <small>{[relItem.localPort && relItem.peerPort ? `${relItem.localPort} ${arrow} ${relItem.peerPort}` : '', st.summaryText, relItem.peerAreaName].filter(Boolean).join(' \u00b7 ')}</small>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <div className="ca-rv-list-empty">
                                    {text(visualState.loading || listState.loading ? 'loading' : 'route_empty')}
                                </div>
                            )}
                        </section>
                    </div>
                </div>
            </div>
        </Modal>
    );
}
