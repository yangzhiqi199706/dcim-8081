import React from 'react';
import { t } from '../../i18n';
import WetRowsEditor from '../WetRowsEditor';
import { WET_ALWAYS_ANIMATIONS, WET_HOVER_ANIMATIONS } from '../wetAnimations';
import TextBoxEditor from '../TextBoxEditor';
import { isTextBoxShape } from '../textBoxModel';
import { isDataTextShape } from '../dataTextInfoCard';
import {
    ChartEnhanceEditor,
    DataMatrixEditor,
    DataTextEnhanceEditor,
    EnhancedRectEditor,
    LeakRopeEditor,
    FlowLineEditor,
    HeaderBarEditor,
    KpiCardEditor,
    PanelCardEditor,
    ProgressBarEditor,
    SignalGridEditor,
    StatusBadgeEnhanceEditor,
    StatusImageTemplateEditor,
} from '../IndustrialWidgetEditors';
import {
    CellArrayEditor,
    DeviceCardEditor,
    TabPanelEditor,
    TopoNodeEditor,
} from '../IndustrialWidgetsV4Editors';
import {
    AlarmSummaryBarEditor,
    EnvSensorStripEditor,
    LeakDetectorBarEditor,
    NavBarEditor,
    PueGaugeCardEditor,
    TrendKpiCardEditor,
} from '../IndustrialWidgetsV5Editors';
import {
    ComboBarLineEditor,
    DualArcGaugeEditor,
    EnvRadarCardEditor,
    SpatialZoneMapEditor,
} from '../IndustrialWidgetsV6Editors';
import ThermalEditor from '../thermal/ThermalEditor';
import AssetCapacityChartEditor, { AssetStripEditor } from '../AssetCapacityChartEditor';
import { PropertySection } from '../PropertySection';
import { CorrelationEditor } from '../operations/RelatedAlarms';
import { AnalysisEditor } from '../operations/AnalysisWidget';
import PowerEditor from '../operations/PowerEditor';
import { RoomSummary } from '../BlenderRoom/Editor';
import { isRoom } from '../BlenderRoom/model';
import DoorAttendanceEditor from '../DoorAttendanceEditor';
import { DoorRemoteControlEditor, DoorStatsChartEditor, DoorStatusCardEditor } from '../DoorAccessEditors';
import PageCarouselEditor from '../PageCarouselEditor';
import { resizeCarouselShape } from '../pageCarousel';
import CabinetAssetsEditor from '../CabinetAssetsEditor';
import { normalizeCabinetConfig, resizeCabinetAssetsShape } from '../cabinetAssets';
import MicroModule3DInspectorSummary from '../MicroModule3D/InspectorSummary';
import SetpointRegulatorEditor from '../SetpointRegulatorEditor';
import PopupAppearanceEditor from '../PopupAppearanceEditor';
import { AlarmListToolsEditor } from '../AlarmListTools';
import AlarmListPlaybackEditor from '../AlarmListPlaybackEditor';
import AlarmListScopeEditor from '../AlarmListScopeEditor';

export function buildSpecializedWidgetInspectorItems({
    dragShape,
    shapeId,
    shapeAttr,
    firstChildNode,
    hoverSensor,
    isAlarmListComponent,
    hasAlarmScopeComponent,
    dataSourceHost,
    props,
    handleValChange,
    onOpenWetParamBind,
}) {
    const items = [];

    if (hoverSensor) {
        items.push(<WetRowsEditor key={'wet-rows-' + shapeId} moduleJson={shapeAttr}
            onChange={moduleJson => props.onChange({ ...dragShape, moduleJson })}
            onBind={onOpenWetParamBind} />);
        items.push(<div className="attrBox" key="temperature-humidity-label-display">
            <label>{t('temperatureHumidity2.labelDisplay')}</label>
            <select value={hoverSensor.attrs.labelDisplay || 'hover'}
                onChange={(event) => handleValChange({
                    target: {
                        value: event.target.value,
                        dataset: { ...event.target.dataset }
                    }
                })}
                data-attrcode="labelDisplay"
                data-attrtype="labelDisplay"
                data-attrwhere={hoverSensor.attrs.name}>
                <option value="always">{t('temperatureHumidity2.always')}</option>
                <option value="hover">{t('temperatureHumidity2.hover')}</option>
            </select>
        </div>);
        const alwaysVisible = hoverSensor.attrs.labelDisplay === 'always';
        const animationField = alwaysVisible ? 'alwaysAnimation' : 'hoverAnimation';
        const animationOptions = alwaysVisible ? WET_ALWAYS_ANIMATIONS : WET_HOVER_ANIMATIONS;
        items.push(<div className="attrBox" key="temperature-humidity-animation">
            <label>{t('temperatureHumidity2.' + animationField)}</label>
            <select aria-label={t('temperatureHumidity2.' + animationField)}
                value={hoverSensor.attrs[animationField] || (alwaysVisible ? 'none' : 'fade')}
                onChange={event => {
                    hoverSensor.attrs[animationField] = event.target.value;
                    props.onChange({ ...dragShape });
                }}>
                {animationOptions.map(value => <option key={value} value={value}>
                    {t('temperatureHumidity2.animations.' + value)}
                </option>)}
            </select>
        </div>);
    }
    if (isTextBoxShape(dragShape)) {
        items.push(<TextBoxEditor key={`text-box:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (isDataTextShape(dragShape)) {
        items.push(<DataTextEnhanceEditor key={`data-text-enhance:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'Text' && firstChildNode.attrs && firstChildNode.attrs.name === 'complexTextValue') {
        items.push(<StatusBadgeEnhanceEditor key={`status-badge:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'Image' && firstChildNode.attrs && firstChildNode.attrs.name === 'statusImage') {
        items.push(<StatusImageTemplateEditor key={`status-image-tpl:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'Echart') {
        items.push(<ChartEnhanceEditor key={`chart-enhance:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'Rect' && firstChildNode.attrs && firstChildNode.attrs.name === 'myShape') {
        items.push(<EnhancedRectEditor key={`rect-enhance:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'leakRope') {
        items.push(<LeakRopeEditor key={`rope:${shapeId}`} shape={dragShape} onChange={props.onChange}
            editing={props.ropeEditId === shapeId}
            onEdit={!props.batchDraft && !props.MultiSelect && !props.isSimulationMode && dragShape.draggable !== false && props.onEditRope} />);
    }
    if (firstChildNode && firstChildNode.className === 'flowLine') {
        items.push(<FlowLineEditor key={`flow-line:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'dataMatrix') {
        items.push(<DataMatrixEditor key={`data-matrix:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'signalGrid') {
        items.push(<SignalGridEditor key={`signal-grid:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'kpiCard') {
        items.push(<KpiCardEditor key={`kpi-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'progressBar') {
        items.push(<ProgressBarEditor key={`progress-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'headerBar') {
        items.push(<HeaderBarEditor key={`header-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'panelCard') {
        items.push(<PanelCardEditor key={`panel-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && ['faultTimeline','energyRanking'].includes(firstChildNode.className)) {
        items.push(<AnalysisEditor key={'analysis-' + shapeId} shape={dragShape} host={dataSourceHost} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'cellArray') {
        items.push(<CellArrayEditor key={`cell-array:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'deviceCard') {
        items.push(<DeviceCardEditor key={`device-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && ['topoNode','flowLine'].includes(firstChildNode.className)) {
        items.push(<PowerEditor key={'power-' + shapeId} shape={dragShape} shapes={props.diagramShapes} batch={props.batchDraft}
            host={dataSourceHost} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'topoNode') {
        items.push(<TopoNodeEditor key={`topo-node:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'tabPanel') {
        items.push(<TabPanelEditor key={`tab-panel:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'navBar') {
        items.push(<NavBarEditor key={`nav-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'alarmSummaryBar') {
        items.push(<AlarmSummaryBarEditor key={`alarm-summary-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'pueGaugeCard') {
        items.push(<PueGaugeCardEditor key={`pue-gauge-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'envSensorStrip') {
        items.push(<EnvSensorStripEditor key={`env-sensor-strip:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'leakDetectorBar') {
        items.push(<LeakDetectorBarEditor key={`leak-detector-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'trendKpiCard') {
        items.push(<TrendKpiCardEditor key={`trend-kpi-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'dualArcGauge') {
        items.push(<DualArcGaugeEditor key={`dual-arc-gauge:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'comboBarLine') {
        items.push(<ComboBarLineEditor key={`combo-bar-line:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'envRadarCard') {
        items.push(<EnvRadarCardEditor key={`env-radar-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'spatialZoneMap') {
        items.push(<SpatialZoneMapEditor key={`spatial-zone-map:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (!props.batchDraft && firstChildNode && firstChildNode.className === 'thermalMap') {
        const map = shapeAttr.attrs.temperatureMap;
        items.push(<div className="attrTitle" key="thermal-title">{t(map && map.freeform ? 'thermal.free' : 'thermal.title')}</div>);
        items.push(<ThermalEditor key={`thermal:${shapeId}`} shape={dragShape} host={dataSourceHost} onChange={props.onChange} />);
    }
    const popupActions = dragShape.clickEvnt || shapeAttr.clickEvnt || [];
    if (firstChildNode && firstChildNode.className === 'assetKpiStrip') {
        items.push(<PropertySection key={'strip-'+shapeId} title={t('assetKpiStrip.widgetName')}>
            <AssetStripEditor value={shapeAttr.attrs.assetKpiStrip} onChange={assetKpiStrip=>props.onChange({
                ...dragShape,moduleJson:{...shapeAttr,attrs:{...shapeAttr.attrs,assetKpiStrip}}
            })} />
        </PropertySection>);
    }
    const assetChartChild = shapeAttr.children && shapeAttr.children.find(child => child.className === 'assetCapacityChart');
    if (assetChartChild) {
        items.push(<div className="attrTitle" key="asset-chart-title">{t('assetCharts.' + assetChartChild.attrs.kind)}</div>);
        items.push(<AssetCapacityChartEditor key={`asset-chart:${shapeId}`} kind={assetChartChild.attrs.kind}
            value={shapeAttr.attrs.assetCapacityChart}
            onChange={assetCapacityChart => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, assetCapacityChart } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'doorAttendance')) {
        items.push(<div className="attrTitle" key="door-attendance-title">{t('doorAttendance.title')}</div>);
        items.push(<DoorAttendanceEditor key={`door-attendance:${shapeId}`} value={shapeAttr.attrs.doorAttendance}
            onChange={doorAttendance => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, doorAttendance } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'doorStatusCard')) {
        items.push(<div className="attrTitle" key="door-status-card-title">{t('doorAccess.statusTitle')}</div>);
        items.push(<DoorStatusCardEditor key={`door-status-card:${shapeId}`} value={shapeAttr.attrs.doorStatusCard}
            onChange={doorStatusCard => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, doorStatusCard } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'doorRemoteControl')) {
        items.push(<div className="attrTitle" key="door-remote-control-title">{t('doorAccess.remoteTitle')}</div>);
        items.push(<DoorRemoteControlEditor key={`door-remote-control:${shapeId}`} value={shapeAttr.attrs.doorRemoteControl}
            onChange={doorRemoteControl => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, doorRemoteControl } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'doorStatsChart')) {
        items.push(<div className="attrTitle" key="door-stats-chart-title">{t('doorAccess.statsTitle')}</div>);
        items.push(<DoorStatsChartEditor key={`door-stats-chart:${shapeId}`} value={shapeAttr.attrs.doorStatsChart}
            onChange={doorStatsChart => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, doorStatsChart } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'pageCarousel')) {
        items.push(<div className="attrTitle" key="page-carousel-title">{t('pageCarousel.title')}</div>);
        items.push(<PageCarouselEditor key={`page-carousel:${shapeId}`} value={shapeAttr.attrs.pageCarousel}
            onChange={pageCarousel => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, pageCarousel } },
            })}
            onResize={(width, height) => props.onChange(resizeCarouselShape(dragShape, width, height))} />);
    }
    const cabinetChild = shapeAttr.children && shapeAttr.children.find(child => child.className === 'cabinetAssets');
    if (cabinetChild) {
        items.push(<div className="attrTitle" key="cabinet-assets-title">{t('cabinetAssets.title')}</div>);
        items.push(<CabinetAssetsEditor key={`cabinet-assets:${shapeId}`} value={shapeAttr.attrs.cabinetAssets}
            batchSource={dragShape} batchContext={props.cabinetBatchContext} onBatchCreate={props.onCreateCabinets}
            onResize={(width, height, patch) => props.onChange(resizeCabinetAssetsShape({
                ...dragShape,
                moduleJson: {
                    ...shapeAttr,
                    attrs: {
                        ...shapeAttr.attrs,
                        cabinetAssets: { ...normalizeCabinetConfig(shapeAttr.attrs.cabinetAssets), ...patch }
                    }
                },
            }, width, height))}
            onChange={cabinetAssets => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, cabinetAssets } },
            })} />);
    }
    if (!props.batchDraft && isRoom(dragShape)) {
        items.push(<RoomSummary key={'blender-room-' + shapeId} attrs={shapeAttr.attrs}
            disabled={dragShape.draggable === false || props.isSimulationMode || (props.selectedShapes || []).length > 1}
            onEdit={() => props.onOpenRoomEditor && props.onOpenRoomEditor(shapeId)} />);
    }
    const microModuleChild = shapeAttr.children && shapeAttr.children.find(child => child.className === 'microModule3D');
    if (!props.batchDraft && microModuleChild) {
        const canOpenMicroModule = dragShape.draggable !== false
            && !props.isSimulationMode
            && (!Array.isArray(props.selectedShapes) || props.selectedShapes.length <= 1);
        items.push(<div className="attrTitle" key="micro-module-3d-title">{t('microModule3D.title')}</div>);
        items.push(<MicroModule3DInspectorSummary
            key={`micro-module-3d:${shapeId}`}
            config={shapeAttr.attrs.microModule3D}
            canOpenEditor={canOpenMicroModule}
            onOpenEditor={() => props.onOpenMicroModuleEditor && props.onOpenMicroModuleEditor(shapeId)}
        />);
    }
    const regulatorChild = shapeAttr.children && shapeAttr.children.find(child => child.className === 'setpointRegulator');
    if (regulatorChild) {
        items.push(<div className="attrTitle" key="regulator-title">{t(regulatorChild.attrs.kind === 'humidity' ? 'regulator.humidityTitle' : 'regulator.temperatureTitle')}</div>);
        items.push(<SetpointRegulatorEditor key={`regulator:${shapeId}`} value={shapeAttr.attrs.regulator} kind={regulatorChild.attrs.kind}
            onChange={regulator => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, regulator } },
            })} />);
    }
    if (cabinetChild || isAlarmListComponent || isDataTextShape(dragShape) || (popupActions[0] && popupActions[0].dataDetails)) {
        items.push(<PopupAppearanceEditor key={`popup:${shapeId}`} value={shapeAttr.attrs.popupBackgroundColor}
            defaultColor={isAlarmListComponent ? '#111f30' : '#1b2b41'} onChange={popupBackgroundColor => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, popupBackgroundColor } },
            })} />);
    }
    if (isAlarmListComponent) {
        items.push(<CorrelationEditor key={'correlation:' + shapeId} value={shapeAttr.attrs.alarmCorrelation}
            sourceHost={dataSourceHost} onChange={alarmCorrelation => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, alarmCorrelation } },
            })} />);
        items.push(<div className="attrTitle" key="alarm-list-tools-title">{t('alarmListTools.title')}</div>);
        items.push(<AlarmListToolsEditor key={`tools:${shapeId}`} value={shapeAttr.attrs.alarmListTools}
            onChange={alarmListTools => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, alarmListTools } },
            })} />);
        items.push(<div className="attrTitle" key="alarm-list-playback-title">{t('alarmListPlayback.title')}</div>);
        items.push(<AlarmListPlaybackEditor key={`playback:${shapeId}`} value={shapeAttr.attrs.alarmListPlayback}
            onChange={alarmListPlayback => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, alarmListPlayback } },
            })} />);
    }
    if (hasAlarmScopeComponent) {
        items.push(<div className="attrTitle" key="alarm-list-scope-title">{t('alarmListFilter.title')}</div>);
        items.push(<AlarmListScopeEditor key={`${shapeId}:${dataSourceHost}`} value={shapeAttr.attrs.alarmListFilter}
            sourceHost={dataSourceHost} onChange={alarmListFilter => props.onChange({
                ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, alarmListFilter } },
            })} />);
    }

    return items;
}
