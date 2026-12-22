import React, { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n';
import { capacityColor, normalizeCabinetConfig } from './cabinetAssets';
import { cabinetSession } from './cabinetAssetsApi';
import { readAssetChartData } from './assetCapacityChartsApi';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import './AssetKpiStrip.css';

const V2_SCALE = normalizeCabinetConfig({ capacityScaleVersion: 2 });
const DEFAULT_REFRESH_SECONDS = 30;

const SAMPLE_METRICS = Object.freeze({
    totalAssets: 328,
    installedAssets: 296,
    installedRate: 90.2,
    usedU: 432,
    totalU: 672,
    uRate: 64.3,
    warrantyAlert: 12,
    expiredCount: 3,
    dueSoonCount: 9,
    cabinetCount: 16,
});

const isInstalledStatusRow = (row) => {
    const text = String((row && (row.key || row.name)) || '').toLowerCase();
    return text === '1'
        || text.includes('installed')
        || text.includes('normal')
        || text.includes('active')
        || text.includes('online')
        || text.includes('running')
        || text.includes('in_use')
        || text.includes('inuse');
};

export const aggregateAssetKpiMetrics = ({ typeData, statusData, warrantyData, cabinetData } = {}) => {
    const statusRows = (statusData && Array.isArray(statusData.rows)) ? statusData.rows : [];
    const typeRows = (typeData && Array.isArray(typeData.rows)) ? typeData.rows : [];
    const warrantyRows = (warrantyData && Array.isArray(warrantyData.rows)) ? warrantyData.rows : [];
    const cabinetRows = (cabinetData && Array.isArray(cabinetData.rows)) ? cabinetData.rows : [];

    const statusTotal = statusRows.reduce((sum, r) => sum + (Number(r && r.value) || 0), 0);
    const typeTotal = typeRows.reduce((sum, r) => sum + (Number(r && r.value) || 0), 0);
    const hasAssetData = statusRows.length > 0 || typeRows.length > 0;
    const totalAssets = hasAssetData ? (statusTotal || typeTotal) : null;

    let installedAssets = null;
    if (statusRows.length > 0) {
        const matched = statusRows.filter(isInstalledStatusRow);
        installedAssets = matched.length > 0
            ? matched.reduce((sum, r) => sum + (Number(r && r.value) || 0), 0)
            : (Number(statusRows[0] && statusRows[0].value) || 0);
    }
    const installedRate = (totalAssets && installedAssets !== null)
        ? Math.round((installedAssets / totalAssets) * 1000) / 10
        : null;

    const validCabinets = cabinetRows.filter((c) => c && c.valid && Number(c.total) > 0);
    const totalU = validCabinets.reduce((sum, c) => sum + (Number(c.total) || 0), 0);
    const usedU = validCabinets.reduce((sum, c) => sum + (Number(c.occupied) || 0) + (Number(c.unavailable) || 0), 0);
    const uRate = totalU > 0 ? Math.round((usedU / totalU) * 1000) / 10 : null;

    let expiredCount = 0;
    let dueSoonCount = 0;
    warrantyRows.forEach((row) => {
        const key = String((row && row.key) || '');
        const val = Number(row && row.value) || 0;
        if (key === 'expired') expiredCount += val;
        else if (key === 'dueMonth' || key === 'dueQuarter') dueSoonCount += val;
    });
    const warrantyAlert = warrantyRows.length > 0 ? (expiredCount + dueSoonCount) : null;

    return {
        totalAssets,
        installedAssets,
        installedRate,
        usedU: totalU > 0 ? usedU : null,
        totalU: totalU > 0 ? totalU : null,
        uRate,
        warrantyAlert,
        expiredCount,
        dueSoonCount,
        cabinetCount: validCabinets.length,
    };
};

export const resolveUtilizationColor = (rate) => {
    if (rate === null || rate === undefined || !Number.isFinite(Number(rate))) return '#38bdf8';
    return capacityColor(Number(rate), V2_SCALE);
};

const Icons = {
    total: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="6" rx="1.5" />
            <rect x="3" y="14" width="18" height="6" rx="1.5" />
            <circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" />
            <circle cx="7" cy="17" r="1" fill="currentColor" stroke="none" />
            <line x1="11" y1="7" x2="17" y2="7" />
            <line x1="11" y1="17" x2="17" y2="17" />
        </svg>
    ),
    installed: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 2L4 5v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V5l-8-3z" />
            <path d="M9 12l2 2 4-4" />
        </svg>
    ),
    capacity: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <line x1="8" y1="8" x2="16" y2="8" />
            <line x1="8" y1="12" x2="16" y2="12" />
            <line x1="8" y1="16" x2="13" y2="16" />
        </svg>
    ),
    warranty: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
        </svg>
    ),
};

export default function AssetKpiStrip({ config, width, height, designMode = false }) {
    const refreshSeconds = Math.max(10, Number(config && config.refreshSeconds) || DEFAULT_REFRESH_SECONDS);
    const [metrics, setMetrics] = useState(() => (designMode ? SAMPLE_METRICS : null));
    const [visible, setVisible] = useState(() => isFrameActive());
    const [session, setSession] = useState(cabinetSession);
    const aliveRef = useRef(true);

    useEffect(() => {
        aliveRef.current = true;
        return () => {
            aliveRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (designMode) return undefined;
        const onActivity = (active) => {
            setVisible(active);
            if (active) setSession(cabinetSession());
        };
        const unsub = subscribeFrameActivity(onActivity);
        const onFocus = () => {
            setVisible(isFrameActive());
            setSession(cabinetSession());
        };
        window.addEventListener('focus', onFocus);
        window.addEventListener('storage', onFocus);
        return () => {
            unsub();
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('storage', onFocus);
        };
    }, [designMode]);

    useEffect(() => {
        if (designMode) {
            setMetrics(SAMPLE_METRICS);
            return undefined;
        }
        if (!visible || !session) return undefined;
        let cancelled = false;
        const load = async () => {
            const [typeRes, statusRes, warrantyRes, cabinetRes] = await Promise.allSettled([
                readAssetChartData('assetType', { assetCategory: 'all' }),
                readAssetChartData('assetStatus', {}),
                readAssetChartData('assetWarranty', { assetCategory: 'all' }),
                readAssetChartData('cabinetRank', {
                    includeAllCabinets: true,
                    capacityScaleVersion: 2,
                    serverId: (config && config.serverId) || '',
                    areaId: (config && config.areaId) || '',
                    column: (config && config.column) || '',
                }),
            ]);
            if (cancelled || !aliveRef.current) return;
            setMetrics(aggregateAssetKpiMetrics({
                typeData: typeRes.status === 'fulfilled' ? typeRes.value : null,
                statusData: statusRes.status === 'fulfilled' ? statusRes.value : null,
                warrantyData: warrantyRes.status === 'fulfilled' ? warrantyRes.value : null,
                cabinetData: cabinetRes.status === 'fulfilled' ? cabinetRes.value : null,
            }));
        };
        load();
        const timer = setInterval(load, refreshSeconds * 1000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [designMode, visible, session, refreshSeconds, config]);

    const data = metrics || {};
    const uColor = useMemo(() => resolveUtilizationColor(data.uRate), [data.uRate]);
    const alertColor = data.warrantyAlert > 0 ? (data.expiredCount > 0 ? '#f42e2e' : '#f3af2c') : '#44d560';

    const cards = [
        {
            key: 'total',
            label: t('assetKpiStrip.totalAssets'),
            value: data.totalAssets !== null && data.totalAssets !== undefined ? String(data.totalAssets) : '--',
            unit: t('assetKpiStrip.unitCount'),
            sub: designMode
                ? t('assetKpiStrip.sampleTag')
                : t('assetKpiStrip.totalSub'),
            accent: '#38bdf8',
            icon: Icons.total,
        },
        {
            key: 'installed',
            label: t('assetKpiStrip.installedAssets'),
            value: data.installedAssets !== null && data.installedAssets !== undefined ? String(data.installedAssets) : '--',
            unit: t('assetKpiStrip.unitCount'),
            sub: data.installedRate !== null && data.installedRate !== undefined
                ? `${t('assetKpiStrip.ratioPrefix')} ${data.installedRate}%`
                : t('assetKpiStrip.installedSub'),
            accent: '#44d560',
            icon: Icons.installed,
        },
        {
            key: 'capacity',
            label: t('assetKpiStrip.uUtilization'),
            value: data.uRate !== null && data.uRate !== undefined ? `${data.uRate}` : '--',
            unit: '%',
            sub: data.totalU
                ? `${data.usedU}U / ${data.totalU}U`
                : t('assetKpiStrip.capacitySub'),
            accent: uColor,
            progress: data.uRate !== null && data.uRate !== undefined ? Math.max(0, Math.min(100, Number(data.uRate))) : null,
            icon: Icons.capacity,
        },
        {
            key: 'warranty',
            label: t('assetKpiStrip.warrantyAlert'),
            value: data.warrantyAlert !== null && data.warrantyAlert !== undefined ? String(data.warrantyAlert) : '--',
            unit: t('assetKpiStrip.unitCount'),
            sub: data.warrantyAlert !== null && data.warrantyAlert !== undefined
                ? `${t('assetKpiStrip.expiredLabel')} ${data.expiredCount || 0} · ${t('assetKpiStrip.dueSoonLabel')} ${data.dueSoonCount || 0}`
                : t('assetKpiStrip.warrantySub'),
            accent: alertColor,
            icon: Icons.warranty,
        },
    ];

    return (
        <div
            className="asset-kpi-strip"
            style={{ width: width || '100%', height: height || '100%' }}
            data-testid="asset-kpi-strip"
        >
            {cards.map((card) => (
                <div
                    key={card.key}
                    className="asset-kpi-card"
                    style={{ '--kpi-accent': card.accent }}
                >
                    <div className="asset-kpi-icon">{card.icon}</div>
                    <div className="asset-kpi-body">
                        <div className="asset-kpi-label">{card.label}</div>
                        <div className="asset-kpi-value-row">
                            <span className="asset-kpi-value">{card.value}</span>
                            <span className="asset-kpi-unit">{card.unit}</span>
                        </div>
                        {card.progress !== null && card.progress !== undefined ? (
                            <div className="asset-kpi-progress-wrap">
                                <div className="asset-kpi-progress-track">
                                    <div className="asset-kpi-progress-fill" style={{ width: `${card.progress}%` }} />
                                </div>
                                <span className="asset-kpi-sub">{card.sub}</span>
                            </div>
                        ) : (
                            <div className="asset-kpi-sub">{card.sub}</div>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}
