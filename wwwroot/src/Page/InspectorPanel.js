import React, { useLayoutEffect, useRef } from 'react';
import { ConfigProvider, theme } from 'antd';
import { ControlOutlined, LayoutOutlined, ProfileOutlined } from '@ant-design/icons';
import { resolveI18nToken, t } from '../i18n';
import { getPaletteIcon } from './paletteIcons';

const inspectorTheme = {
    algorithm: theme.darkAlgorithm,
    token: { colorPrimary: '#2DD4BF', colorBgContainer: '#1C232B', colorBgElevated: '#29323C',
        colorText: '#E8EDF3', colorTextSecondary: '#9AA8B7', colorBorder: '#3B4652', borderRadius: 6, controlHeight: 34, fontSize: 13 },
};

export function SelectedComponentHeader({ shape, count = 0, sameCount = 0, selectSame }) {
    const first = shape && shape.moduleJson && (shape.moduleJson.children || [])[0];
    const attrs = (first && first.attrs) || {};
    const industrialLabelMap = {
        leakRope: shape && shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.leakRope && shape.moduleJson.attrs.leakRope.sections !== undefined ? 'rope.locating' : 'rope.title',
        flowLine: 'industrialWidgets.flowLine',
        dataMatrix: 'industrialWidgets.dataMatrix',
        signalGrid: 'industrialWidgets.signalGrid',
        kpiCard: 'industrialWidgets.kpiCard',
        progressBar: 'industrialWidgets.progressBar',
        headerBar: 'industrialWidgets.headerBar',
        panelCard: 'industrialWidgets.panelCard',
        cellArray: 'industrialWidgets.cellArray',
        deviceCard: 'industrialWidgets.deviceCard',
        topoNode: 'industrialWidgets.topoNode',
        tabPanel: 'industrialWidgets.tabPanel',
        navBar: 'industrialWidgetsV5.navBar',
        alarmSummaryBar: 'industrialWidgetsV5.alarmSummaryBar',
        pueGaugeCard: 'industrialWidgetsV5.pueGaugeCard',
        envSensorStrip: 'industrialWidgetsV5.envSensorStrip',
        leakDetectorBar: 'industrialWidgetsV5.leakDetectorBar',
        trendKpiCard: 'industrialWidgetsV5.trendKpiCard',
        dualArcGauge: 'industrialWidgetsV6.dualArcGauge',
        comboBarLine: 'industrialWidgetsV6.comboBarLine',
        envRadarCard: 'industrialWidgetsV6.envRadarCard',
        spatialZoneMap: 'industrialWidgetsV6.spatialZoneMap',
        doorStatusCard: 'doorAccess.statusTitle',
        doorRemoteControl: 'doorAccess.remoteTitle',
        doorStatsChart: 'doorAccess.statsTitle',
        pageCarousel: 'pageCarousel.title',
    };
    const thermal = shape && shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.temperatureMap;
    const componentName = first && first.className === 'thermalMap'
        ? t(thermal && thermal.freeform ? 'thermal.free' : 'thermal.title')
        : first && ['faultTimeline','energyRanking'].includes(first.className)
        ? t('ops.' + first.className)
        : first && first.className === 'doorAttendance'
        ? t('doorAttendance.title')
        : (first && industrialLabelMap[first.className]
            ? t(industrialLabelMap[first.className])
            : shape && resolveI18nToken(shape.moduleName || attrs.text || attrs.name));
    const name = count > 0 ? t('inspector.selection').replace('{count}', String(count))
        : componentName || t('inspector.noSelection');
    return <div className="inspector-selection">
        <span className="inspector-component-icon" aria-hidden="true">
            {shape ? <img src={getPaletteIcon(shape)} alt="" /> : <ControlOutlined />}
        </span>
        <div><strong title={name}>{name}</strong><small title={shape ? String(shape.id) : ''}>
            {shape && !count ? `ID: ${shape.id}` : t('inspector.selectedComponent')}
        </small></div>
        {sameCount > 1 && <button type="button" className="vi-select-same" title={t('bulk.selectSameHint')}
            onClick={selectSame}>{t('bulk.selectSame').replace('{n}', sameCount)}</button>}
    </div>;
}

export default function InspectorPanel({ tab, onTabChange, tabFlash, children, selectionKey }) {
    const panelRef = useRef(null);
    useLayoutEffect(() => {
        if (tab === 1) panelRef.current.querySelector('.inspector-content').scrollTop = 0;
    }, [tab, selectionKey]);
    useLayoutEffect(() => {
        const panel = panelRef.current;
        const shell = panel.parentElement;
        const header = shell.querySelector('.designerHeader');
        const fitPanel = () => {
            if (header) shell.style.setProperty('--designer-header-height', `${header.getBoundingClientRect().height}px`);
            panel.style.height = `${Math.max(0, window.innerHeight - panel.getBoundingClientRect().top)}px`;
        };
        fitPanel();
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitPanel);
        if (observer && header) observer.observe(header);
        window.addEventListener('resize', fitPanel);
        return () => { if (observer) observer.disconnect(); window.removeEventListener('resize', fitPanel); };
    }, []);
    const tabs = [
        { id: 1, label: t('auto.k0394'), icon: <ControlOutlined /> },
        { id: 2, label: t('auto.k0395'), icon: <LayoutOutlined /> },
        { id: 3, label: t('designer.interfaceProperties'), icon: <ProfileOutlined /> },
    ];
    return <ConfigProvider theme={inspectorTheme}>
        <aside ref={panelRef} className="eleAttrs designerInspector" aria-label={t('inspector.properties')}>
            <div className="inspector-tabs" role="tablist" aria-label={t('inspector.properties')}>
                {tabs.map(item => <button key={item.id} type="button" role="tab" id={`inspector-tab-${item.id}`}
                    aria-selected={tab === item.id} aria-controls="inspector-content" tabIndex={tab === item.id ? 0 : -1}
                    className={`${tab === item.id ? 'active' : ''} ${item.id === 1 && tabFlash === 'component' ? 'inspector-tab-flash' : ''}`}
                    onClick={() => onTabChange(item.id)} onKeyDown={event => {
                        let next;
                        if (event.key === 'ArrowRight') next = tab % 3 + 1;
                        if (event.key === 'ArrowLeft') next = (tab + 1) % 3 + 1;
                        if (event.key === 'Home') next = 1;
                        if (event.key === 'End') next = 3;
                        if (next) { event.preventDefault(); event.stopPropagation(); onTabChange(next); event.currentTarget.parentElement.children[next - 1].focus(); }
                    }}>{item.icon}<span>{item.label}</span></button>)}
            </div>
            <div key={tab} className="inspector-content" id="inspector-content" role="tabpanel" aria-labelledby={`inspector-tab-${tab}`} tabIndex={0}>
                {children}
            </div>
        </aside>
    </ConfigProvider>;
}
