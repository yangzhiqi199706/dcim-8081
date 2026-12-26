import React, { memo, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Close from '@mui/icons-material/Close';
import Lock from '@mui/icons-material/Lock';
import PermMedia from '@mui/icons-material/PermMedia';
import httpsend from '../Assets/httpsend';
import { Select, Button } from 'antd';
import { resolveI18nToken, t } from '../i18n';
import WetRowsEditor from './WetRowsEditor';
import GeometryInput from './GeometryInput';
import { hasCommandPassword, prepareCommandPassword } from './commandPassword';
import './CommandPassword.css';
import { AttributeSections, PropertySection } from './PropertySection';
import DataDetailsEditor from './DataDetailsEditor';
import AlarmListScopeEditor from './AlarmListScopeEditor';
import AlarmListPlaybackEditor from './AlarmListPlaybackEditor';
import { AlarmListToolsEditor } from './AlarmListTools';
import { ensureDataTextInfoCardControl, isDataTextShape } from './dataTextInfoCard';
import PopupAppearanceEditor from './PopupAppearanceEditor';
import TextBoxEditor from './TextBoxEditor';
import {
    ChartEnhanceEditor,
    DataMatrixEditor,
    DataTextEnhanceEditor,
    EnhancedRectEditor,
    FlowLineEditor,
    HeaderBarEditor,
    KpiCardEditor,
    PanelCardEditor,
    ProgressBarEditor,
    SignalGridEditor,
    StatusBadgeEnhanceEditor,
    StatusImageTemplateEditor,
} from './IndustrialWidgetEditors';
import {
    CellArrayEditor,
    DeviceCardEditor,
    TabPanelEditor,
    TopoNodeEditor,
} from './IndustrialWidgetsV4Editors';
import {
    AlarmSummaryBarEditor,
    EnvSensorStripEditor,
    LeakDetectorBarEditor,
    NavBarEditor,
    PueGaugeCardEditor,
    TrendKpiCardEditor,
} from './IndustrialWidgetsV5Editors';
import {
    ComboBarLineEditor,
    DualArcGaugeEditor,
    EnvRadarCardEditor,
    SpatialZoneMapEditor,
} from './IndustrialWidgetsV6Editors';
import SetpointRegulatorEditor from './SetpointRegulatorEditor';
import CabinetAssetsEditor from './CabinetAssetsEditor';
import MicroModule3DInspectorSummary from './MicroModule3D/InspectorSummary';
import { fetchMicroModuleVideoChannels } from './MicroModule3D/telemetry';
import DoorAttendanceEditor from './DoorAttendanceEditor';
import { DoorRemoteControlEditor, DoorStatsChartEditor, DoorStatusCardEditor } from './DoorAccessEditors';
import { BubbleBindings, BubbleStyle } from './BubbleEditor';
import { ConnectionSettings } from './ConnectionNotice';
import { monitorsDevice } from './deviceConnection';
import { isBubble, updateBubble } from './bubble';
import ThermalEditor from './thermal/ThermalEditor';
import PageCarouselEditor from './PageCarouselEditor';
import { resizeCarouselShape } from './pageCarousel';
import AssetCapacityChartEditor from './AssetCapacityChartEditor';
import { normalizeCabinetConfig, resizeCabinetAssetsShape } from './cabinetAssets';
import { isTextBoxShape } from './textBoxModel';
import { normalizeDetailConfig, validateDetailConfig } from './dataDetails';
import {
    MAX_MODAL_HEIGHT,
    MAX_MODAL_WIDTH,
    MIN_MODAL_HEIGHT,
    MIN_MODAL_WIDTH,
    PAGE_SWITCH_MODE_MODAL,
    PAGE_SWITCH_MODE_NEW_TAB,
    PAGE_SWITCH_MODE_REPLACE,
    buildWeblinkEventEntry,
    isBackPageEvent,
    normalizeWeblinkEvent,
} from './pageNavigation';
import { initializeWetRows } from './wetRows';
import { WET_HOVER_ANIMATIONS, WET_ALWAYS_ANIMATIONS } from './wetAnimations';
import { createLatestDataSourceRequestGuard, normalizeDataSourceHost } from '../Assets/dataSource';
import { ensureChartAttributeControls } from './chartAttributeControls';
// import { Select, Button, message } from 'antd';
// import GifImages from './Data/GifImages';
import debounce from 'lodash.debounce';

const normalizeHostBinding = (binding) => {
    if (!binding || binding.key === undefined || binding.key === null || binding.type === undefined || binding.type === null || binding.src === undefined || binding.src === null) {
        return null;
    }
    const sourceHost = normalizeDataSourceHost(binding.sourceHost || '');
    return {
        key: String(binding.key),
        type: String(binding.type),
        src: String(binding.src),
        ...(sourceHost ? { sourceHost } : {}),
    };
};

const getHostBinding = (shape) => {
    const dataKey = shape && shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.dataKey;
    return Array.isArray(dataKey) && dataKey.length > 0 ? normalizeHostBinding(dataKey[0]) : null;
};

export const isHostBindingEditable = (shape) => {
    const moduleAttr = shape && shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.moduleAttr;
    return Array.isArray(moduleAttr) && moduleAttr.some((group) => (
        group && Array.isArray(group.attrGroupContent) && group.attrGroupContent.some((attr) => (
            attr && attr.attrType === 'hardwareInputNew' && (attr.attrCode === 'dataDevKey' || attr.attrCode === 'dataKey')
        ))
    ));
};

const isParameterHostBinding = (shape) => {
    const moduleAttr = shape && shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.moduleAttr;
    return Array.isArray(moduleAttr) && moduleAttr.some((group) => (
        group && Array.isArray(group.attrGroupContent) && group.attrGroupContent.some((attr) => (
            attr && attr.attrType === 'hardwareInputNew' && attr.attrCode === 'dataKey'
        ))
    ));
};

const areHostBindingsEqual = (first, second) => (
    first === second || (!!first && !!second
        && first.key === second.key
        && first.type === second.type
        && first.src === second.src
        && (first.sourceHost || '') === (second.sourceHost || ''))
);

export const getBatchHostBindingState = (selectedShapes) => {
    const shapes = Array.isArray(selectedShapes) ? selectedShapes.filter(Boolean) : [];
    if (shapes.length === 0 || !shapes.every(isHostBindingEditable)) {
        return { available: false, binding: null, mixed: false };
    }
    const firstBinding = getHostBinding(shapes[0]);
    const mixed = !shapes.every((shape) => areHostBindingsEqual(firstBinding, getHostBinding(shape)));
    return { available: true, binding: mixed ? null : firstBinding, mixed };
};

export const getBatchHostDataSourceState = (selectedShapes) => {
    const sourceHosts = Array.from(new Set(
        (Array.isArray(selectedShapes) ? selectedShapes : [])
            .map(getHostBinding)
            .filter(Boolean)
            .map((binding) => binding.sourceHost || '')
    ));
    return {
        sourceHost: sourceHosts.length === 1 ? sourceHosts[0] : '',
        mixed: sourceHosts.length > 1,
    };
};

export const parseHostBindingOption = (value, sourceHost = '') => {
    const match = String(value || '').match(/^([^&]+)&([^/]+)\/(.+)$/);
    return match ? normalizeHostBinding({ key: match[1], type: match[2], src: match[3], sourceHost }) : null;
};

export const applyHostBindingToSelection = (allShapes, selectedIds, binding) => {
    const normalizedBinding = normalizeHostBinding(binding);
    const selectedIdSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    if (!normalizedBinding || selectedIdSet.size === 0) return allShapes;
    return (Array.isArray(allShapes) ? allShapes : []).map((shape) => {
        if (!shape || !selectedIdSet.has(shape.id) || !isHostBindingEditable(shape)) return shape;
        const moduleJson = shape.moduleJson || {};
        const attrs = moduleJson.attrs || {};
        const dataKey = Array.isArray(attrs.dataKey) ? attrs.dataKey : [];
        const nextDataKey = isParameterHostBinding(shape) && dataKey.length > 0
            ? dataKey.map((item) => {
                const localItem = { ...item };
                delete localItem.sourceHost;
                return { ...localItem, ...normalizedBinding };
            })
            : [{ ...normalizedBinding }];
        return {
            ...shape,
            moduleJson: {
                ...moduleJson,
                attrs: {
                    ...attrs,
                    dataKey: nextDataKey,
                },
            },
        };
    });
};

const batchCommonAttributeTypes = new Set([
    'textarea',
    'number',
    'text',
    'color',
    'selectFamily',
    'select',
    'selectAlign',
    'selectverticalAlign',
    'selectTime',
    'selectDataType',
    'aniSelect',
]);

const getAttributeIdentity = (attribute) => (
    `${attribute.attrType}|${attribute.attrWhere}|${attribute.attrCode}`
);

const getShapeAttributeDeclaration = (shape, attribute) => {
    const moduleAttr = shape && shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.moduleAttr;
    if (!Array.isArray(moduleAttr)) return null;
    const identity = getAttributeIdentity(attribute);
    for (let groupIndex = 0; groupIndex < moduleAttr.length; groupIndex += 1) {
        const content = moduleAttr[groupIndex] && moduleAttr[groupIndex].attrGroupContent;
        if (!Array.isArray(content)) continue;
        const match = content.find((item) => item && getAttributeIdentity(item) === identity);
        if (match) return match;
    }
    return null;
};

const getShapeAttributeTarget = (shape, attribute) => {
    const children = shape && shape.moduleJson && shape.moduleJson.children;
    if (!Array.isArray(children)) return null;
    return children.find((child) => (
        child && child.attrs && child.attrs.name === attribute.attrWhere
        && Object.prototype.hasOwnProperty.call(child.attrs, attribute.attrCode)
    )) || null;
};

const isBatchCommonAttributeEditable = (shape, attribute) => (
    !!attribute
    && batchCommonAttributeTypes.has(attribute.attrType)
    && !!getShapeAttributeDeclaration(shape, attribute)
    && !!getShapeAttributeTarget(shape, attribute)
);

export const getBatchCommonAttributeGroups = (selectedShapes) => {
    const shapes = Array.isArray(selectedShapes) ? selectedShapes.filter(Boolean) : [];
    const firstShapeGroups = shapes[0] && shapes[0].moduleJson && shapes[0].moduleJson.attrs && shapes[0].moduleJson.attrs.moduleAttr;
    if (shapes.length === 0 || !Array.isArray(firstShapeGroups)) return [];
    return firstShapeGroups.map((group) => {
        const attributes = Array.isArray(group && group.attrGroupContent)
            ? group.attrGroupContent.filter((attribute) => (
                isBatchCommonAttributeEditable(shapes[0], attribute)
                && shapes.every((shape) => isBatchCommonAttributeEditable(shape, attribute))
            ))
            : [];
        return {
            name: group && group.attrGroupName,
            attributes,
        };
    }).filter((group) => group.attributes.length > 0);
};

const getBatchCommonAttributeState = (selectedShapes, attribute) => {
    const values = (Array.isArray(selectedShapes) ? selectedShapes : []).map((shape) => {
        const target = getShapeAttributeTarget(shape, attribute);
        return target && target.attrs ? target.attrs[attribute.attrCode] : undefined;
    });
    const value = values[0];
    return {
        value,
        mixed: values.some((item) => item !== value),
    };
};

export const applyCommonAttributeToSelection = (allShapes, selectedIds, attribute, value) => {
    const selectedIdSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    if (!attribute || selectedIdSet.size === 0) return allShapes;
    if (attribute.attrType === 'bubbleStyle') {
        return allShapes.map(shape => selectedIdSet.has(shape.id) ? updateBubble(shape, value) : shape);
    }
    const nextValue = attribute.attrType === 'number' ? Number(value) : value;
    if (attribute.attrType === 'number' && !Number.isFinite(nextValue)) return allShapes;
    return (Array.isArray(allShapes) ? allShapes : []).map((shape) => {
        if (!shape || !selectedIdSet.has(shape.id) || !isBatchCommonAttributeEditable(shape, attribute)) return shape;
        const moduleJson = shape.moduleJson || {};
        const children = Array.isArray(moduleJson.children) ? moduleJson.children : [];
        return {
            ...shape,
            moduleJson: {
                ...moduleJson,
                children: children.map((child) => {
                    if (!child || !child.attrs || child.attrs.name !== attribute.attrWhere) return child;
                    return {
                        ...child,
                        attrs: {
                            ...child.attrs,
                            [attribute.attrCode]: nextValue,
                        },
                    };
                }),
            },
        };
    });
};

const getHostOptionValue = (binding) => (
    binding ? `${binding.key}&${binding.type}/${binding.src}` : undefined
);

const createHostDeviceOptions = (devices, useSlaveId) => (
    (Array.isArray(devices) ? devices : []).filter((device) => device && device.id !== undefined && device.id !== null).map((device) => {
        const source = useSlaveId && device.SlaveID ? `${device.ServerIP}@${device.SlaveID}` : '1';
        return {
            value: `${device.id}&${device.LinkMode}/${source}`,
            label: device.DeviceName || String(device.id),
        };
    })
);

const BatchHostAttributes = memo((props) => {
    const selectedShapes = Array.isArray(props.selectedShapes) ? props.selectedShapes : [];
    const bindingState = getBatchHostBindingState(selectedShapes);
    const dataSourceState = getBatchHostDataSourceState(selectedShapes);
    const globalDataSourceHost = normalizeDataSourceHost(props.globalDataSourceHost || '');
    const dataSourceHost = globalDataSourceHost || dataSourceState.sourceHost;
    const initialHostValue = getHostOptionValue(bindingState.binding);
    const [deviceOptions, setDeviceOptions] = useState([]);
    const [hostValue, setHostValue] = useState(initialHostValue);

    useEffect(() => {
        setHostValue(initialHostValue);
    }, [initialHostValue, bindingState.mixed]);

    useEffect(() => {
        let active = true;
        if (!bindingState.available || (!globalDataSourceHost && dataSourceState.mixed)) {
            setDeviceOptions([]);
            return () => {
                active = false;
            };
        }
        const loadDevices = async () => {
            const res = await httpsend.getDataFrom(dataSourceHost, 'GetDeviceListKey', { ComboBox: 'all' });
            if (active) setDeviceOptions(createHostDeviceOptions(res && res.data, props.useSlaveId === true));
        };
        loadDevices();
        return () => {
            active = false;
        };
    }, [bindingState.available, dataSourceState.mixed, dataSourceHost, globalDataSourceHost, props.useSlaveId]);

    if (!bindingState.available) return null;

    return <PropertySection title={t('designer.batchHost.title')}>
        <div className="attrBox batchHostSelectionCount">{t('designer.batchHost.selectedElements').replace('{count}', String(selectedShapes.length))}</div>
        <div className="attrBox">
            <label>{t('designer.batchHost.host')}</label>
            <Select
                showSearch
                value={hostValue}
                placeholder={t(bindingState.mixed ? 'designer.batchHost.mixedHost' : 'designer.batchHost.selectHost')}
                optionFilterProp="label"
                onChange={setHostValue}
                options={deviceOptions}
            />
        </div>
        <div className="attrBox batchHostApply">
            <Button
                type="primary"
                disabled={!hostValue}
                onClick={() => {
                    const binding = parseHostBindingOption(hostValue, dataSourceHost);
                    if (binding && typeof props.onBatchHostBindingChange === 'function') props.onBatchHostBindingChange(binding);
                }}
            >{t('designer.batchHost.apply')}</Button>
        </div>
    </PropertySection>;
});

const getBatchSelectOptions = (attributeType) => {
    if (attributeType === 'selectFamily') {
        return [
            [t('auto.k0011'), t('auto.k0011')],
            [t('auto.k0231'), t('auto.k0231')],
            [t('auto.k0232'), t('auto.k0232')],
            [t('auto.k0233'), t('auto.k0233')],
        ];
    }
    if (attributeType === 'select') return [
        ['normal', t('auto.k0438')],
        ['bold', t('auto.k0439')],
        ['italic normal', t('auto.k0440')],
        ['italic bold', t('auto.k0613')],
    ];
    if (attributeType === 'selectAlign') return [
        ['center', t('auto.k0614')],
        ['left', t('auto.k0615')],
        ['right', t('auto.k0616')],
    ];
    if (attributeType === 'selectverticalAlign') return [
        ['middle', t('auto.k0617')],
        ['top', t('auto.k0618')],
        ['bottom', t('auto.k0619')],
    ];
    if (attributeType === 'selectTime') return [
        ['1', 'y/m/d h:m:s'],
        ['2', 'y-m-d h:m:s'],
        ['3', 'y/m/d'],
        ['4', 'y-m-d'],
        ['5', 'h:m:s'],
    ];
    if (attributeType === 'selectDataType') return [
        ['hour', t('auto.k0435')],
        ['day', t('auto.k0436')],
        ['month', t('auto.k0437')],
    ];
    if (attributeType === 'aniSelect') return [
        ['slide', t('auto.k0430')],
        ['fade', t('auto.k0431')],
        ['cube', t('auto.k0432')],
        ['coverflow', t('auto.k0433')],
        ['flip', t('auto.k0434')],
    ];
    return [];
};

const BatchCommonAttributeControl = memo((props) => {
    const attribute = props.attribute;
    const attrLabel = resolveI18nToken(attribute.attrName);
    const state = getBatchCommonAttributeState(props.selectedShapes, attribute);
    const inputValue = state.mixed ? '' : state.value;
    const controlKey = `${getAttributeIdentity(attribute)}|${state.mixed}|${String(inputValue)}`;
    const applyValue = (value) => {
        if (typeof props.onApply === 'function') props.onApply(attribute, value);
    };
    const applyBlurValue = (event) => {
        if (event.target.value !== String(inputValue === undefined || inputValue === null ? '' : inputValue)) {
            applyValue(event.target.value);
        }
    };

    if (attribute.attrType === 'textarea') {
        return <div className="attrBox">
            <label>{attrLabel}</label>
            <textarea
                key={controlKey}
                defaultValue={inputValue}
                placeholder={state.mixed ? t('designer.batchAttributes.mixedValue') : ''}
                onBlur={applyBlurValue}
            />
        </div>;
    }
    if (attribute.attrType === 'text' || attribute.attrType === 'number') {
        return <div className="attrBox">
            <label>{attrLabel}</label>
            <input
                key={controlKey}
                type={attribute.attrType === 'number' ? 'number' : 'text'}
                step={attribute.attrType === 'number' ? '0.1' : undefined}
                defaultValue={inputValue}
                placeholder={state.mixed ? t('designer.batchAttributes.mixedValue') : ''}
                onBlur={applyBlurValue}
            />
        </div>;
    }
    if (attribute.attrType === 'color') {
        return <div className="attrBox">
            <label>{attrLabel}</label>
            <input
                type="color"
                value={state.value || '#000000'}
                onChange={(event) => applyValue(event.target.value)}
            />
        </div>;
    }
    const options = getBatchSelectOptions(attribute.attrType);
    return <div className="attrBox">
        <label>{attrLabel}</label>
        <select
            key={controlKey}
            defaultValue={inputValue}
            onChange={(event) => applyValue(event.target.value)}
        >
            {state.mixed && <option value="" disabled>{t('designer.batchAttributes.mixedValue')}</option>}
            {options.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
    </div>;
});

const BatchCommonAttributes = memo((props) => {
    const selectedShapes = Array.isArray(props.selectedShapes) ? props.selectedShapes : [];
    const groups = getBatchCommonAttributeGroups(selectedShapes);
    if (groups.length === 0) return null;
    return <PropertySection title={t('designer.batchAttributes.title')}>
        <div className="attrBox batchHostSelectionCount">{t('designer.batchHost.selectedElements').replace('{count}', String(selectedShapes.length))}</div>
        {groups.map((group, groupIndex) => <PropertySection key={`${group.name || 'group'}-${groupIndex}`} title={group.name}>
            {group.attributes.map((attribute) => <BatchCommonAttributeControl
                key={getAttributeIdentity(attribute)}
                attribute={attribute}
                selectedShapes={selectedShapes}
                onApply={props.onBatchCommonAttributeChange}
            />)}
        </PropertySection>)}
    </PropertySection>;
});

const BatchAttributes = memo((props) => {
    const selectedShapes = Array.isArray(props.selectedShapes) ? props.selectedShapes : [];
    if (selectedShapes.length && selectedShapes.every(isBubble)) {
        return <>
            <BubbleStyle shapes={selectedShapes} apply={patch =>
                props.onBatchCommonAttributeChange({ attrType: 'bubbleStyle' }, patch)} />
            <BatchCommonAttributes {...props} />
        </>;
    }
    const hasHostBinding = getBatchHostBindingState(selectedShapes).available;
    const hasCommonAttributes = getBatchCommonAttributeGroups(selectedShapes).length > 0;
    if (!hasHostBinding && !hasCommonAttributes) {
        return <div className="attrLocked">
            <PermMedia fontSize="large" color="disabled" />
            <div>{t('designer.batchAttributes.noCommonAttributes')}</div>
        </div>;
    }
    return <>
        <BatchHostAttributes {...props} />
        <BatchCommonAttributes {...props} />
    </>;
});

const ElementAttr = memo((props) => {
    const useSlaveId = props.useSlaveId === true;
    const splitToken = (text, delimiter, index) => {
        if (typeof text !== 'string') return '';
        const parts = text.split(delimiter);
        return parts[index] !== undefined ? parts[index] : '';
    };

    if (props.MultiSelect) {
        return <BatchAttributes
            selectedShapes={props.selectedShapes}
            useSlaveId={useSlaveId}
            globalDataSourceHost={props.globalDataSourceHost}
            onBatchHostBindingChange={props.onBatchHostBindingChange}
            onBatchCommonAttributeChange={props.onBatchCommonAttributeChange}
        />;
    }

    let dragShape = props.dragShape ? JSON.parse(JSON.stringify(props.dragShape)) : null;
    if (!dragShape || (dragShape && !dragShape.moduleJson)) {
        return [<div className="attrLocked" key='123456'>
            <PermMedia fontSize="large" color="disabled" />
            <div>{t('auto.k0424')}</div>
        </div>
        ]
    }
    // Comment translated to English.
    // console.log(dragShape);

    if (dragShape.draggable === false) {
        return [<div className="attrLocked" key={dragShape.id}>
            <Lock fontSize="large" color="disabled" />
            <div>{t('auto.k0425')}</div>
        </div>
        ]
    }

    let shapeId = dragShape.id;
    let shapeAttr = dragShape.moduleJson;// Comment translated to English.
    if (!shapeAttr.attrs) shapeAttr.attrs = {};
    if (!Array.isArray(shapeAttr.children)) shapeAttr.children = [];
    shapeAttr.attrs.moduleAttr = ensureDataTextInfoCardControl(dragShape);
    const isEchartComponent = !!(shapeAttr.children && shapeAttr.children.some((v) => v.className === 'Echart'));
    if (isEchartComponent) {
        const echartChild = shapeAttr.children.find((v) => v.className === 'Echart');
        if (echartChild && echartChild.attrs) {
            if (!echartChild.attrs.chartStyle) echartChild.attrs.chartStyle = 'original';
            if (!echartChild.attrs.chartAnimation) echartChild.attrs.chartAnimation = 'off';
            if (echartChild.attrs.cat === 'bar' && !echartChild.attrs.chartBarStyle) echartChild.attrs.chartBarStyle = 'original';
        }
        if (shapeAttr.attrs && shapeAttr.attrs.moduleAttr) {
            shapeAttr.attrs.moduleAttr = ensureChartAttributeControls(
                shapeAttr.attrs.moduleAttr,
                true,
                echartChild && echartChild.attrs ? echartChild.attrs.cat : undefined
            );
        }
    }
    // Comment translated to English.
    let newparamDevId = null;
    let newparam = null;
    let initialDataSourceHost = '';
    const isAlarmListComponent = shapeAttr.children.some(child => child.className === 'alarmList');
    const isAlarmSummaryBarComponent = shapeAttr.children.some(child => child.className === 'alarmSummaryBar');
    const hasAlarmScopeComponent = isAlarmListComponent || isAlarmSummaryBarComponent;
    if (hasAlarmScopeComponent && shapeAttr.attrs.alarmListFilter) {
        try { initialDataSourceHost = normalizeDataSourceHost(shapeAttr.attrs.alarmListFilter.sourceHost || ''); }
        catch (error) { initialDataSourceHost = ''; }
    }
    const safeDataKeys = Array.isArray(shapeAttr.attrs.dataKey)
        ? shapeAttr.attrs.dataKey.filter((item) => item && typeof item === 'object')
        : [];
    const firstDataKey = safeDataKeys.length > 0 ? safeDataKeys[0] : null;
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'key')) {
        newparamDevId = firstDataKey.key + '&' + firstDataKey.type + '/' + firstDataKey.src
        // Comment translated to English.
        if (Object.prototype.hasOwnProperty.call(firstDataKey, 'name')) {
            newparam = firstDataKey.name + '~' + firstDataKey.type + '%' + firstDataKey.cmdtype + '|' + firstDataKey.src
        }
    }
    if (!hasAlarmScopeComponent && firstDataKey) {
        try {
            initialDataSourceHost = normalizeDataSourceHost(firstDataKey.sourceHost || '');
        } catch (error) {
            initialDataSourceHost = '';
        }
    }
    const globalDataSourceHost = normalizeDataSourceHost(props.globalDataSourceHost || '');
    const dataSourceHost = globalDataSourceHost || initialDataSourceHost;
    // Comment translated to English.
    let newparams = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'devkey')) {
        safeDataKeys.forEach(element => {
            newparams.push(element.devkey + '&' + element.dev + '/' + element.name + '~' + element.type + '%' + element.cmdtype + '|' + element.src)
        });
    }
    // Comment translated to English.
    let newcusparams = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'paramskey')) {
        safeDataKeys.forEach(element => {
            newcusparams.push(element.paramskey + '&' + element.name)
        });
    }
    // Comment translated to English.
    let newpages = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'pagekey')) {
        safeDataKeys.forEach(element => {
            newpages.push(element.pagekey + '-' + element.name)
        });
    }
    // Comment translated to English.
    let newevents = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'eventskey')) {
        safeDataKeys.forEach(element => {
            newevents.push(element.eventsdevname + '&' + element.eventskey + '/' + element.name + '~' + element.eventsdevkey + '%' + element.src)
        });
    }
    // Comment translated to English.
    let newdevevents = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'deveventskey')) {
        safeDataKeys.forEach(element => {
            newdevevents.push(element.deveventskey + '&' + element.type + '/' + element.src)
        });
    }
    // Comment translated to English.
    let newcommand = [];
    let newclicktype = 'order';
    if (dragShape.clickEvnt && dragShape.clickEvnt.length > 0) {
        if (dragShape.clickEvnt[0].hasOwnProperty('devkey')) {
            dragShape.clickEvnt.forEach(element => {
                newcommand.push(element.devkey + '/' + element.command + '/' + element.devname + '/' + element.desc + '/' + element.src)
            });
            newclicktype = 'order';
        }
        if (dragShape.clickEvnt[0].hasOwnProperty('weblink')) {
            newclicktype = 'weblink';
        }
        if (dragShape.clickEvnt[0].hasOwnProperty('link')) {
            newclicktype = 'link';
        }
        if (dragShape.clickEvnt[0].hasOwnProperty('newlink')) {
            newclicktype = 'newlink';
        }
        if (dragShape.clickEvnt[0].hasOwnProperty('videoChannel')) {
            newclicktype = 'videoChannel';
        }
        if (dragShape.clickEvnt[0].hasOwnProperty('dataDetails')) {
            newclicktype = 'dataDetails';
        }
        if (isBackPageEvent(dragShape.clickEvnt[0])) {
            newclicktype = 'backPage';
        }
        // if (dragShape.clickEvnt[0].hasOwnProperty('full')) {
        //     newclicktype = 'full';
        // }
        // if (dragShape.clickEvnt[0].hasOwnProperty('exitfull')) {
        //     newclicktype = 'exitfull';
        // }
    }

    let x, y, scaleX, scaleY, rotation;
    x = dragShape.x;// Comment translated to English.
    y = dragShape.y;// Comment translated to English.
    scaleX = dragShape.scaleX || 1;
    scaleY = dragShape.scaleY || 1;
    rotation = dragShape.rotation;

    let attrList = [];// Comment translated to English.
    const [devList, setdevList] = useState([]);// Comment translated to English.
    const [paramDevId, setparamDevId] = useState(newparamDevId);// Comment translated to English.

    const [commandList, setcommandList] = useState([]);// Comment translated to English.
    const [videoList, setvideoList] = useState([]);// Comment translated to English.
    const [command, setcommand] = useState(newcommand);// Comment translated to English.
    const [commandPasswordDraft, setCommandPasswordDraft] = useState('');
    const [commandPasswordCleared, setCommandPasswordCleared] = useState(false);
    const [commandPasswordSaving, setCommandPasswordSaving] = useState(false);
    const [commandPasswordError, setCommandPasswordError] = useState('');
    const commandPasswordSaveRef = useRef(0);
    const commandPasswordBusyRef = useRef(false);
    useEffect(() => () => { commandPasswordSaveRef.current += 1; }, []);
    const latestDragShapeRef = useRef(dragShape);
    latestDragShapeRef.current = dragShape;
    const [clickDesc, setclickDesc] = useState(dragShape.clickEvnt ? JSON.stringify(dragShape.clickEvnt) : null);// Comment translated to English.
    const [tipsVal, settipsVal] = useState(dragShape.tipsVal ? dragShape.tipsVal : 1);// Comment translated to English.

    const [paramsList, setparamsList] = useState([]);// Comment translated to English.
    const [paramsDevFilter, setParamsDevFilter] = useState('');
    const [params, setparams] = useState(newparams);// Comment translated to English.
    const [paramList, setparamList] = useState([]);// Comment translated to English.
    const [param, setparam] = useState(newparam);// Comment translated to English.

    const [cusparamList, setcusparamList] = useState([]);// Comment translated to English.
    const [cusparam, setcusparam] = useState(firstDataKey ? firstDataKey.parkey : null);// Comment translated to English.
    const [cusparams, setcusparams] = useState(newcusparams);// Comment translated to English.
    const [cusparamsList, setcusparamsList] = useState([]);// Comment translated to English.

    const [ShowParaIndex, setShowParaIndex] = useState(0);// Comment translated to English.
    const [ShowParasIndex, setShowParasIndex] = useState(0);// Comment translated to English.

    const [pagesList, setpagesList] = useState([]);// Comment translated to English.
    const [pages, setpages] = useState(newpages);// Comment translated to English.

    const [eventsList, seteventsList] = useState([]);// Comment translated to English.
    const [ShowEventIndex, setShowEventIndex] = useState(0);// Comment translated to English.
    const [events, setevents] = useState(newevents);// Comment translated to English.
    const [devevents, setdevevents] = useState(newdevevents);// Comment translated to English.

    const [paramData, setparamData] = useState((shapeAttr.attrs.dataKey && shapeAttr.attrs.dataKey.length > 0) ? JSON.stringify(shapeAttr.attrs.dataKey) : null);// Comment translated to English.
    const externalDataKeySig = JSON.stringify((shapeAttr.attrs && shapeAttr.attrs.dataKey) || []);
    const externalClickEvntSig = JSON.stringify(dragShape.clickEvnt || null);
    useEffect(() => {
        const nextList = (shapeAttr.attrs && Array.isArray(shapeAttr.attrs.dataKey)) ? shapeAttr.attrs.dataKey : [];
        setparamData(nextList.length > 0 ? JSON.stringify(nextList) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shapeId, externalDataKeySig]);
    useEffect(() => {
        setclickDesc(dragShape.clickEvnt ? JSON.stringify(dragShape.clickEvnt) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shapeId, externalClickEvntSig]);

    const [showDevBox, setshowDevBox] = useState(0);// Comment translated to English.
    const [showParamBox, setshowParamBox] = useState(0);// Comment translated to English.
    const [wetBindingRow, setWetBindingRow] = useState(null);
    const consumedBindingEditRef = useRef(null);
    const bindingEditRequest = props.bindingEditRequest;
    useEffect(() => {
        if (!bindingEditRequest || bindingEditRequest.id !== shapeId || !isDataTextShape(dragShape)
            || consumedBindingEditRef.current === bindingEditRequest.serial) return;
        consumedBindingEditRef.current = bindingEditRequest.serial;
        setWetBindingRow(null);
        setshowParamBox(1);
        if (props.onBindingEditHandled) props.onBindingEditHandled(bindingEditRequest);
    }, [bindingEditRequest, shapeId, dragShape, props.onBindingEditHandled]);
    const [showParamsBox, setshowParamsBox] = useState(0);// Comment translated to English.
    const [showPagesBox, setshowPagesBox] = useState(0);// Comment translated to English.
    const [showEventsBox, setshowEventsBox] = useState(0);// Comment translated to English.
    const dataSourceRequestGuardRef = useRef(createLatestDataSourceRequestGuard());

    useEffect(() => {
        dataSourceRequestGuardRef.current.invalidate();
    }, [shapeId, initialDataSourceHost, globalDataSourceHost]);

    useEffect(() => () => {
        dataSourceRequestGuardRef.current.invalidate();
    }, []);

    const [showImgBox, setshowImgBox] = useState(0);// Comment translated to English.
    const [showGifImgBox, setshowGifImgBox] = useState(0);// Comment translated to English.
    const [showClickBox, setshowClickBox] = useState(0);// Comment translated to English.

    const [imgUrl, setimgUrl] = useState((shapeAttr.children.length > 0 && shapeAttr.children[0].className === 'Image') ? shapeAttr.children[0].attrs.image : null);// Comment translated to English.
    const [imgalarmUrl, setimgalarmUrl] = useState((shapeAttr.children.length > 0 && shapeAttr.children[0].className === 'Image') ? shapeAttr.children[0].attrs.alarmImage : null);// Comment translated to English.
    const [imgUrlId, setimgUrlId] = useState(0)// Comment translated to English.
    const [MyImages, setMyImages] = useState([]);// Comment translated to English.
    const [DefImages, setDefImages] = useState([]);// Comment translated to English.
    const [ShowImagesIndex, setShowImagesIndex] = useState(0);// Comment translated to English.
    const [hoverPreviewImg, setHoverPreviewImg] = useState(null);
    const [hoverPreviewKey, setHoverPreviewKey] = useState('');

    const [dialogPositions, setDialogPositions] = useState({});
    const dialogRefs = useRef({});
    const draggingDialogIdRef = useRef('');
    const dragOffsetRef = useRef({ x: 0, y: 0 });

    const handleDialogMouseMove = useCallback((e) => {
        const dialogId = draggingDialogIdRef.current;
        if (!dialogId) return;
        const dialog = dialogRefs.current[dialogId];
        if (!dialog) return;

        const rect = dialog.getBoundingClientRect();
        const canvasBody = document.querySelector('.canvasBody');
        const boundaryRect = canvasBody ? canvasBody.getBoundingClientRect() : {
            left: 0,
            top: 0,
            right: window.innerWidth,
            bottom: window.innerHeight,
            width: window.innerWidth,
            height: window.innerHeight
        };
        const dialogWidth = Math.min(rect.width, boundaryRect.width || rect.width);
        const dialogHeight = Math.min(rect.height, boundaryRect.height || rect.height);
        const minLeft = boundaryRect.left;
        const maxLeft = Math.max(minLeft, boundaryRect.right - dialogWidth);
        const minTop = boundaryRect.top;
        const maxTop = Math.max(minTop, boundaryRect.bottom - dialogHeight);
        const nextLeft = Math.min(Math.max(e.clientX - dragOffsetRef.current.x, minLeft), maxLeft);
        const nextTop = Math.min(Math.max(e.clientY - dragOffsetRef.current.y, minTop), maxTop);

        setDialogPositions((prev) => ({
            ...prev,
            [dialogId]: { left: nextLeft, top: nextTop }
        }));
    }, []);

    const handleDialogMouseUp = useCallback(() => {
        draggingDialogIdRef.current = '';
        window.removeEventListener('mousemove', handleDialogMouseMove);
        window.removeEventListener('mouseup', handleDialogMouseUp);
    }, [handleDialogMouseMove]);

    const handleDialogMouseDown = useCallback((dialogId, e) => {
        if (e.button !== 0) return;
        const dialog = dialogRefs.current[dialogId];
        if (!dialog) return;

        const rect = dialog.getBoundingClientRect();
        draggingDialogIdRef.current = dialogId;
        dragOffsetRef.current = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };

        window.addEventListener('mousemove', handleDialogMouseMove);
        window.addEventListener('mouseup', handleDialogMouseUp);
    }, [handleDialogMouseMove, handleDialogMouseUp]);

    const getDialogStyle = useCallback((dialogId, visible) => {
        if (!visible) return { display: 'none' };
        const position = dialogPositions[dialogId];
        if (!position) return { display: 'block' };
        return {
            display: 'block',
            left: position.left,
            top: position.top,
            transform: 'none'
        };
    }, [dialogPositions]);

    useEffect(() => {
        return () => {
            window.removeEventListener('mousemove', handleDialogMouseMove);
            window.removeEventListener('mouseup', handleDialogMouseUp);
        };
    }, [handleDialogMouseMove, handleDialogMouseUp]);

    const [dataSelect, setdataSelect] = useState({
        all: [],
        datadata: [],
        statedata: [],
        alarmdata: []
    });// Comment translated to English.

    const normalizeValue = (v) => (v === undefined || v === null ? '' : String(v).trim());
    const getDeviceSrc = (val, fallback = '1') => {
        if (!useSlaveId) return fallback;
        if (!val || !val.SlaveID) return fallback;
        return val.ServerIP + '@' + val.SlaveID;
    };

    const getDataKeyFirst = () => {
        if (!shapeAttr.attrs.dataKey || shapeAttr.attrs.dataKey.length === 0) return null;
        return shapeAttr.attrs.dataKey[0] || null;
    };

    const resolveCommandCategory = (typeRaw) => {
        const typeText = normalizeValue(typeRaw).toUpperCase();
        const prefix = typeText.charAt(0);

        // Rule requested by user: A=analog(data), B=state, C=alarm.
        if (prefix === 'A') return 'datadata';
        if (prefix === 'B') return 'statedata';
        if (prefix === 'C') return 'alarmdata';
        return '';
    };

    const buildParaDataSelect = (rows = []) => {
        const placeholder = { data: t('auto.k0512') };
        const all = [];
        const datadata = [];
        const statedata = [];
        const alarmdata = [];

        const seenAll = new Set();
        const seenData = new Set();
        const seenState = new Set();
        const seenAlarm = new Set();

        const pushUnique = (arr, seen, text) => {
            if (!text || seen.has(text)) return;
            seen.add(text);
            arr.push({ data: text });
        };

        rows.forEach((row) => {
            const desc = normalizeValue(
                row && (row.CommandDesc || row.commandDesc || row.CommandName || row.commandName || row.Desc || row.desc)
            );
            if (!desc) return;

            pushUnique(all, seenAll, desc);
            const cmdType = row && (row.CommandType || row.commandType || row.CmdType || row.cmdType || row.Type || row.type);
            const category = resolveCommandCategory(cmdType, desc);

            if (category === 'datadata') pushUnique(datadata, seenData, desc);
            if (category === 'statedata') pushUnique(statedata, seenState, desc);
            if (category === 'alarmdata') pushUnique(alarmdata, seenAlarm, desc);
        });

        return {
            all: [placeholder].concat(all),
            // Keep category lists strict, do not fallback to all.
            datadata: [placeholder].concat(datadata),
            statedata: [placeholder].concat(statedata),
            alarmdata: [placeholder].concat(alarmdata)
        };
    };

    const getDataSelectOptionsByAttrCode = (attrCode) => {
        if (attrCode === 'datadata') return dataSelect.datadata || [];
        if (attrCode === 'statedata') return dataSelect.statedata || [];
        if (attrCode === 'alarmdata') return dataSelect.alarmdata || [];
        return dataSelect.all || [];
    };

    const [clickType, setclickType] = useState(newclicktype);// Comment translated to English.
    const [detailConfig, setDetailConfig] = useState(() => normalizeDetailConfig(dragShape.clickEvnt && dragShape.clickEvnt[0] && dragShape.clickEvnt[0].dataDetails));
    const [eleLink, seteleLink] = useState((dragShape.clickEvnt && dragShape.clickEvnt.length > 0 && dragShape.clickEvnt[0].hasOwnProperty('link')) ? dragShape.clickEvnt[0]['link'] : null);// Comment translated to English.
    const [neweleLink, setneweleLink] = useState((dragShape.clickEvnt && dragShape.clickEvnt.length > 0 && dragShape.clickEvnt[0].hasOwnProperty('newlink')) ? dragShape.clickEvnt[0]['newlink'] : null);// Comment translated to English.
    const initialWeblinkConfig = normalizeWeblinkEvent(
        dragShape.clickEvnt && dragShape.clickEvnt.length > 0 && dragShape.clickEvnt[0].hasOwnProperty('weblink')
            ? dragShape.clickEvnt[0]
            : null
    );
    const [savePagePidSel, setsavePagePidSel] = useState();// Comment translated to English.
    const [savePagePid, setsavePagePid] = useState(initialWeblinkConfig.weblink || null);// Comment translated to English.
    const [savePagePname, setsavePagePname] = useState();// Comment translated to English.
    const [pageSwitchMode, setPageSwitchMode] = useState(initialWeblinkConfig.openMode);
    const [pageModalWidth, setPageModalWidth] = useState(initialWeblinkConfig.modalWidth);
    const [pageModalHeight, setPageModalHeight] = useState(initialWeblinkConfig.modalHeight);
    const [videoChannel, setvideoChannel] = useState(
        Array.isArray(dragShape.clickEvnt)
            ? dragShape.clickEvnt.map((item) => item && item.videoChannel).filter(Boolean)
            : []
    );

    // Comment translated to English.

    const paraClassName = shapeAttr.children && shapeAttr.children[0] ? shapeAttr.children[0].className : '';
    const dataKeyFirst = getDataKeyFirst();
    const paraDevKey = dataKeyFirst ? (dataKeyFirst.key || dataKeyFirst.devkey || '') : '';

    useEffect(() => {// Comment translated to English.
        async function getdataSelect() {
            const request = dataSourceRequestGuardRef.current.begin('commandSelect');
            if (paraClassName !== 'paraHtml' || !paraDevKey) {
                setdataSelect(buildParaDataSelect([]));
                return;
            }
            let res = await httpsend.getDataFrom(dataSourceHost, 'GetDeviceCommandListKey', {
                DevID: paraDevKey,
                ComboBox: '1'
            });
            if (!dataSourceRequestGuardRef.current.isCurrent(request)) return;
            if (res && Array.isArray(res.data)) {
                setdataSelect(buildParaDataSelect(res.data));
            } else {
                setdataSelect(buildParaDataSelect([]));
            }
        }
        getdataSelect();
    }, [paraClassName, paraDevKey, dataSourceHost]);

    // Comment translated to English.
    useEffect(() => {
        if (showImgBox === 1 || showGifImgBox === 1) {
            getImgData('system');
            getImgData('upload');
        }
    }, [showImgBox, showGifImgBox]);

    // Comment translated to English.
    useEffect(() => {
        if (showEventsBox === 1) {
            geteventData();
        }
    }, [showEventsBox, useSlaveId]);

    const geteventData = async () => {
        let res = await httpsend.getData('GetEventListKey', {
            ComboBox: "all"
        });
        if (res && Array.isArray(res.data)) {
            let eventsArr = [];
            res.data.forEach((val, n) => {
                eventsArr.push({
                    'label': val.DeviceName + '/' + val.AlarmName,
                    'value': val.DeviceName + '&' + val.id + '/' + val.AlarmName + '~' + val.DevId + '%' + getDeviceSrc(val, '')// Comment translated to English.
                });
            })
            seteventsList(eventsArr);
        }
    }

    // Comment translated to English.
    const getImgData = async (type) => {
        try {
            let res = await httpsend.getDataLocal('imgData', { action: type });
            let imgData = [];
            if (res && Array.isArray(res.data)) {
                res.data.forEach(element => {
                    if (!element || typeof element.imgUrl !== 'string') return;
                    let imgOne = { "img": element.imgUrl, "isani": element.imgUrl.endsWith('.gif') }
                    imgData.push(imgOne);
                });
            }
            if (type === 'upload') setMyImages(imgData);
            if (type === 'system') setDefImages(imgData);
        } catch (err) {
            if (type === 'upload') setMyImages([]);
            if (type === 'system') setDefImages([]);
        }
    }
    // Comment translated to English.
    const getParamData = async () => {
        const request = dataSourceRequestGuardRef.current.begin('params');
        let res = await httpsend.getDataFrom(dataSourceHost, 'GetParamListKey', {
            ComboBox: "all"
        });
        if (!dataSourceRequestGuardRef.current.isCurrent(request)) return;
        let parData = [];
        let parsData = [];
        if (res && Array.isArray(res.data)) {
            res.data.forEach(element => {
                parData.push({
                    'label': element.ParamName,
                    'value': element.id
                });
                parsData.push({
                    'label': element.ParamName,
                    'value': element.id + '&' + element.ParamName,
                });
            });
        }
        setcusparamList(parData);
        setcusparamsList(parsData);
    }
    // Comment translated to English.
    const getevData = async () => {
        const request = dataSourceRequestGuardRef.current.begin('devices');
        let res = await httpsend.getDataFrom(dataSourceHost, 'GetDeviceListKey', {
            ComboBox: "all"
        });
        if (!dataSourceRequestGuardRef.current.isCurrent(request)) return;
        let devList = [];
        if (res && Array.isArray(res.data)) {
            let paramsArr = [];
            let commandArr = [];
            res.data.forEach((val, n) => {
                const commandData = Array.isArray(val.CommandData) ? val.CommandData : [];
                const lastDataArr = Array.isArray(val.DeviceLastDataArr) ? val.DeviceLastDataArr : [];
                devList.push({
                    value: val.id + '&' + val.LinkMode + '/' + getDeviceSrc(val, '1'),// Comment translated to English.
                    label: val.DeviceName,
                    param: val.DeviceLastDataArr
                })
                if (commandData.length !== 0) {
                    for (var kes in commandData) {
                        commandArr.push({
                            value: val.id + '/' + commandData[kes].value + '/' + val.DeviceName + '/' + commandData[kes].label + '/' + getDeviceSrc(val, '1'),// Comment translated to English.
                            label: val.DeviceName + '/' + commandData[kes].label
                        })
                    }
                }

                // Comment translated to English.
                if (!val.DeviceLastData) return true;
                // let LastReceiveData = val.DeviceLastData.replace(/'/g, '"');
                if (lastDataArr.length > 0) {
                    lastDataArr.forEach((item) => {
                        if (item) dealParamArr(val, item.data, paramsArr, item.cmdType);
                    })
                } else {
                    dealParamArr(val, val.DeviceLastData, paramsArr);
                }

                // Comment translated to English.
                if (paramDevId && String(val.id) === splitToken(String(paramDevId), '&', 0)) {
                    let paramArr = [];
                    lastDataArr.forEach((item) => {
                        const rawStr = item && typeof item.data === 'string' ? item.data : '';
                        if (!rawStr) return true;
                        let jsonarr2 = {};
                        try {
                            jsonarr2 = JSON.parse(rawStr);
                        } catch (e) {
                            try {
                                jsonarr2 = JSON.parse(rawStr.replace(/'/g, '"'));
                            } catch (e2) {
                                jsonarr2 = {};
                            }
                        }
                        if (jsonarr2 && typeof jsonarr2 === 'object' && !Array.isArray(jsonarr2)) {
                            for (var keys in jsonarr2) {
                                paramArr.push({
                                    'label': keys,
                                    'value': keys + '~' + val.LinkMode + '%' + item.cmdType + '|' + getDeviceSrc(val, '1'),// Comment translated to English.
                                });
                            }
                        }
                    })
                    setparamList(paramArr);

                }
            })
            const dedupMap = new Map();
            paramsArr.forEach((opt) => {
                if (opt && opt.value && !dedupMap.has(opt.value)) {
                    dedupMap.set(opt.value, opt);
                }
            });
            setparamsList(Array.from(dedupMap.values()));
            setdevList(devList);
            setcommandList(commandArr);
        }
    }
    // Comment translated to English.
    const dealParamArr = (val, revData, paramsArr, revDataType = '') => {
        const rawStr = typeof revData === 'string' ? revData : '';
        if (!rawStr) return true;
        var jsonarr = null;
        try {
            jsonarr = JSON.parse(rawStr);
        } catch (e) {
            try {
                jsonarr = JSON.parse(rawStr.replace(/'/g, '"'));
            } catch (e2) {
                if (e2 instanceof SyntaxError) {
                    console.log(t('auto.k0515') + val.id + t('auto.k0516') + rawStr);
                }
                return true;
            }
        }
        if (!jsonarr || typeof jsonarr !== 'object' || Array.isArray(jsonarr)) return true;
        const devLabel = val.DeviceName !== undefined && val.DeviceName !== null ? String(val.DeviceName) : String(val.id || '');
        for (var key in jsonarr) {
            paramsArr.push({
                'devId': String(val.id || ''),
                'label': devLabel + '/' + key,
                'value': val.id + '&' + devLabel + '/' + key + '~' + val.LinkMode + '%' + revDataType + '|' + getDeviceSrc(val, '1')// Comment translated to English.
            });
        }
    }
    // Comment translated to English.
    const getPageListData = async () => {
        let res = null;
        try {
            res = await httpsend.getData('GetDmpageListKey', { ComboBox: '1' });
        } catch (err) {
            setsavePagePidSel([]);
            setpagesList([]);
            return;
        }
        let options = [];
        let pname = '';
        if (res && Array.isArray(res.data)) {
            res.data.forEach((el) => {
                if (savePagePid !== null && savePagePid !== undefined && String(savePagePid) === String(el.id)) pname = el.PageName;
                const firstChildren = Array.isArray(el.children) ? el.children : [];
                let firstop = {
                    value: el.id + '-' + el.PageName,
                    label: el.PageName
                }
                if (firstChildren.length !== 0) {
                    firstChildren.forEach((y) => {
                        if (savePagePid !== null && savePagePid !== undefined && String(savePagePid) === String(y.id)) pname = y.PageName;
                        const secondChildren = Array.isArray(y.children) ? y.children : [];
                        let secop = {
                            value: y.id + '-' + y.PageName,
                            label: y.PageName
                        }
                        if (secondChildren.length !== 0) {
                            secondChildren.forEach((m) => {
                                if (savePagePid !== null && savePagePid !== undefined && String(savePagePid) === String(m.id)) pname = m.PageName;
                                let throp = {
                                    value: m.id + '-' + m.PageName,
                                    label: m.PageName
                                }
                                options.push(throp);
                            })
                        }
                        options.push(secop);
                    })
                }
                options.push(firstop);
            })
        }
        setsavePagePidSel(options);
        setsavePagePname(pname);
        setpagesList(options);
    }

    // Comment translated to English.
    const getVideoListData = async () => {
        try {
            const channels = await fetchMicroModuleVideoChannels();
            setvideoList(Array.isArray(channels) ? channels : []);
        } catch (err) {
            setvideoList([]);
        }
    };
    useEffect(() => {
        const hasOpenLayer = showDevBox === 1 || showParamBox === 1 || showParamsBox === 1 || showClickBox === 1 || showPagesBox === 1 || showEventsBox === 1;
        if (hasOpenLayer) {
            getevData();
            if (showParamBox === 1 || showParamsBox === 1) getParamData();
            if (showClickBox === 1 || showPagesBox === 1) getPageListData();
            if (showClickBox === 1 && clickType === 'videoChannel') getVideoListData();
        } else {
            setdevList([]);// Comment translated to English.
            setparamsList([]);
            setcommandList([]);
            setpagesList([]);// Comment translated to English.
            setvideoList([]);// Comment translated to English.
            setcusparamList([]);
            setsavePagePidSel([]);
            setcusparamsList([]);
        }
    }, [showDevBox, showParamBox, showParamsBox, showClickBox, showPagesBox, showEventsBox, useSlaveId, dataSourceHost, clickType]);

    // Keep where-rule state pure for React 18 (avoid mutating state or calling onChange inside useReducer).
    const externalWhereSig = JSON.stringify((shapeAttr.attrs && shapeAttr.attrs.where) || []);
    const [formData, setFormData] = useState(() => (
        Array.isArray(shapeAttr.attrs && shapeAttr.attrs.where)
            ? JSON.parse(JSON.stringify(shapeAttr.attrs.where))
            : []
    ));
    useEffect(() => {
        const externalWhere = Array.isArray(shapeAttr.attrs && shapeAttr.attrs.where)
            ? JSON.parse(JSON.stringify(shapeAttr.attrs.where))
            : [];
        setFormData(externalWhere);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shapeId, externalWhereSig]);

    const onChangeRef = useRef(props.onChange);
    onChangeRef.current = props.onChange;

    const dispatch = useCallback((action) => {
        if (!action || action.type !== 'patch' || !action.formData) {
            throw new Error('Unsupported where-rule dispatch action');
        }
        const did = action.formData.id;
        const name = action.formData.name;
        const nextVal = action.formData.val;
        const baseShape = latestDragShapeRef.current;
        if (!baseShape || !baseShape.moduleJson) return;
        const currentWhere = Array.isArray(baseShape.moduleJson.attrs && baseShape.moduleJson.attrs.where)
            ? baseShape.moduleJson.attrs.where
            : [];
        const nextWhere = currentWhere.map((item) => (
            item && item.id === did ? { ...item, [name]: nextVal } : item
        ));
        setFormData(nextWhere);
        onChangeRef.current({
            ...baseShape,
            moduleJson: {
                ...baseShape.moduleJson,
                attrs: {
                    ...(baseShape.moduleJson.attrs || {}),
                    where: nextWhere,
                },
            },
        });
    }, []);

    // Stable debounced updater reading the latest dragShape ref to prevent stale overwrites and unmount leaks.
    const applyValChange = useMemo(() => debounce((payload) => {
        if (!payload) return;
        const { attrwhere, attrcode, attrtype, rawValue } = payload;
        const baseShape = latestDragShapeRef.current;
        if (!baseShape || !baseShape.moduleJson || !Array.isArray(baseShape.moduleJson.children)) return;
        const nextModuleJson = JSON.parse(JSON.stringify(baseShape.moduleJson));
        const findAttr = nextModuleJson.children.filter((v) => v && v.attrs && v.attrs.name === attrwhere);
        // Comment translated to English.
        if (attrcode === 'rowNum' || attrcode === 'colNum' || attrcode === 'cellWidth' || attrcode === 'cellHeight') {
            if (!Array.isArray(findAttr) || findAttr.length === 0 || !findAttr[0] || !findAttr[0].attrs) return;
            const numVal = Number(rawValue);
            if (!Number.isFinite(numVal) || numVal < 0) return;
            // Comment translated to English.
            if (attrcode === 'rowNum') findAttr[0].attrs['rowNum'] = rawValue;
            if (attrcode === 'colNum') findAttr[0].attrs['colNum'] = rawValue;
            if (attrcode === 'cellWidth') findAttr[0].attrs['cellWidth'] = rawValue;
            if (attrcode === 'cellHeight') findAttr[0].attrs['cellHeight'] = rawValue;
            // Comment translated to English.
            let wtoatl = findAttr[0].attrs['colNum'] * findAttr[0].attrs['cellWidth'];
            let htoatl = findAttr[0].attrs['rowNum'] * findAttr[0].attrs['cellHeight'];
            let wpath = [];
            let hpath = [];
            for (let w = 0; w <= findAttr[0].attrs['rowNum']; w++) {
                let val1 = '0,' + w * findAttr[0].attrs['cellHeight'];
                let val2 = wtoatl + ',' + w * findAttr[0].attrs['cellHeight'];
                if (w % 2 === 0) {
                    wpath.push(val1 + ',' + val2)
                } else {
                    wpath.push(val2 + ',' + val1)
                }
            }
            for (let h = 0; h <= findAttr[0].attrs['colNum']; h++) {
                let val1 = h * findAttr[0].attrs['cellWidth'] + ',0';
                let val2 = h * findAttr[0].attrs['cellWidth'] + ',' + htoatl;
                if (h % 2 === 0) {
                    hpath.push(val1 + ',' + val2)
                } else {
                    hpath.push(val2 + ',' + val1)
                }
            }
            findAttr[0]['attrs']['points'] = wpath.toString().split(',');
            if (findAttr[1] && findAttr[1].attrs) {
                findAttr[1]['attrs']['points'] = hpath.toString().split(',');
            }
            // Comment translated to English.
            if (nextModuleJson.children[0] && nextModuleJson.children[0].attrs) {
                nextModuleJson.children[0]['attrs']['width'] = wtoatl;
                nextModuleJson.children[0]['attrs']['height'] = htoatl;
            }
            if (nextModuleJson.children[3] && nextModuleJson.children[3].attrs) {
                nextModuleJson.children[3]['attrs']['width'] = wtoatl;
                nextModuleJson.children[3]['attrs']['height'] = htoatl;
            }
        } else {
            let changed = false;
            findAttr.forEach(element => {
                const isNumberLike = attrtype === 'number' || attrtype === 'sortTopN';
                if (isNumberLike) {
                    const parsed = parseFloat(rawValue);
                    if (!Number.isFinite(parsed)) {
                        if (attrtype === 'sortTopN') {
                            element['attrs'][attrcode] = 0;
                            changed = true;
                        }
                        return;
                    }
                    if ((attrcode === 'width' || attrcode === 'height') && parsed <= 0) {
                        return;
                    }
                    element['attrs'][attrcode] = parsed;
                    changed = true;
                } else {
                    element['attrs'][attrcode] = rawValue;
                    changed = true;
                }
                if (attrwhere === 'buttonRect') {// Comment translated to English.
                    if (attrcode === 'width' || attrcode === 'height') {
                        if (nextModuleJson.children[1] && nextModuleJson.children[1].attrs) {
                            nextModuleJson.children[1]['attrs'][attrcode] = element['attrs'][attrcode];
                        }
                    }
                }
            });
            if (!changed) return;
        }
        onChangeRef.current({
            ...baseShape,
            moduleJson: nextModuleJson,
        });
    }, 100), []);

    useEffect(() => () => {
        applyValChange.cancel();
    }, [applyValChange, shapeId]);
    const handleValChange = (e) => {
        if (!e || !e.target || !e.target.dataset) return;
        applyValChange({
            attrwhere: e.target.dataset.attrwhere,
            attrcode: e.target.dataset.attrcode,
            attrtype: e.target.dataset.attrtype,
            rawValue: e.target.value,
        });
    };

    // Comment translated to English.
    // Comment translated to English.
    const ondataDevOptionChange = (value) => {
        setparamList([]);
        setparam(null);
        setparamDevId(value);
        const valueTypeSrc = splitToken(value, '&', 1);
        const valueType = splitToken(valueTypeSrc, '/', 0);
        const valueSrc = splitToken(value, '/', 1);
        const valueDevId = splitToken(value, '&', 0);
        if (devList.length > 0) {
            devList.forEach(val => {
                if (val.value === value) {
                    // let LastReceiveData = v.param.replace(/'/g, '"');
                    // if (!LastReceiveData) return true;
                    // let paramArr = [];
                    // var jsonarr = [];
                    // try {
                    //     jsonarr = JSON.parse(LastReceiveData);
                    //     for (var key in jsonarr) {
                    //         paramArr.push({
                    //             'label': key,
                    //             'value': key
                    //         });
                    //     }
                    // } catch (e) {
                    //     if (e instanceof SyntaxError) {
                    // Comment translated to English.
                    //     }
                    // }
                    // setparamList(paramArr);
                    if (!Array.isArray(val.param)) return true;
                    let paramArr = [];
                    val.param.forEach((item) => {
                        try {
                            let LastReceiveData = typeof item.data === 'string' ? item.data.replace(/'/g, '"') : '';
                            if (!LastReceiveData) return true;
                            let jsonarr = JSON.parse(LastReceiveData);
                            for (var keys in jsonarr) {
                                paramArr.push({
                                    'label': keys,
                                    'value': keys + '~' + valueType + '%' + item.cmdType + '|' + valueSrc,
                                });
                            }
                        } catch (e) {
                            if (e instanceof SyntaxError) {
                                console.log(t('auto.k0515') + valueDevId + t('auto.k0516') + item.data);
                            }
                        }
                        setparamList(paramArr);
                    })
                }
            })
        }
    };
    const ondataDevOptionSearch = (value) => { };
    // Comment translated to English.
    const onCommandOptionChange = (value) => { setcommand(value) };
    const onCommandOptionSearch = (value) => { };
    // Comment translated to English.
    const onParamOptionChange = (value) => { setparam(value) };
    const onParamOptionSearch = (value) => { };
    // Comment translated to English.
    const onCusParamOptionChange = (value) => { setcusparam(value) };
    const onCusParamOptionSearch = (value) => { };
    // Comment translated to English.
    const onParamsOptionChange = (value) => { setparams(value) };
    const onParamsOptionSearch = (value) => { };
    // Comment translated to English.
    const onCusParamsOptionChange = (value) => { setcusparams(value) };
    const onCusParamsOptionSearch = (value) => { };
    // Comment translated to English.
    const onPagesOptionChange = (value) => { setpages(value) };
    const onPagesOptionSearch = (value) => { };
    // Comment translated to English.
    const onDevEventsOptionChange = (value) => { setdevevents(value) };
    const onDevEventsOptionSearch = (value) => { };
    // Comment translated to English.
    const onEventsOptionChange = (value) => { setevents(value) };
    const onEventsOptionSearch = (value) => { };
    // Comment translated to English.
    const onLinkOptionChange = (value) => {
        const raw = String(value || '');
        const sepIdx = raw.indexOf('-');
        if (sepIdx === -1) {
            setsavePagePid(raw);
            setsavePagePname('');
        } else {
            setsavePagePid(raw.slice(0, sepIdx));
            setsavePagePname(raw.slice(sepIdx + 1));
        }
    };
    const onlinkOptionSearch = (value) => { };
    // Comment translated to English.
    const ondataVideoOptionChange = (value) => { setvideoChannel(value) };
    const ondataVideoOptionSearch = (value) => { };
    // Comment translated to English.
    const filterOption = (input, option) => String((option && option.label) || '').toLowerCase().includes(String(input || '').toLowerCase());
    // Comment translated to English.
    const onClickOptionChange = (value) => {
        commandPasswordSaveRef.current += 1;
        commandPasswordBusyRef.current = false;
        setCommandPasswordSaving(false);
        setCommandPasswordError('');
        setclickType(value);
    };

    // Comment translated to English.
    const [handleImgWhere, sethandleImgWhere] = useState('myImage');
    // Comment translated to English.
    const [handleImgCode, sethandleImgCode] = useState('image');
    // Comment translated to English.
    function setimgChange(img, e) {
        if (handleImgCode === 'alarmImage') {
            setimgalarmUrl(img);
        } else {
            setimgUrl(img);
        }
        // console.log(handleImgWhere);
        // console.log(handleImgCode);
        const findAttr = dragShape.moduleJson.children.find((v) => v.attrs.name === handleImgWhere);
        if (findAttr) {// Comment translated to English.
            findAttr['attrs'][handleImgCode] = img;
            props.onChange({
                ...dragShape
            })
        } else {// Comment translated to English.
            dispatch({ type: "patch", formData: { val: img, name: "statusSelectColor", id: imgUrlId } })
        }
    }
    // Comment translated to English.
    const hoverSensor = shapeAttr.children.find(child => child.className === 'wetHtml' && child.attrs.hoverOnly);
    if (hoverSensor) {
        attrList.push(<WetRowsEditor key={'wet-rows-' + shapeId} moduleJson={shapeAttr}
            onChange={moduleJson => props.onChange({ ...dragShape, moduleJson })}
            onBind={rowId => {
                setWetBindingRow(rowId);
                setparam(null);
                setcusparam(null);
                setshowParamBox(1);
            }} />);
        attrList.push(<div className="attrBox" key="temperature-humidity-label-display">
            <label>{t('temperatureHumidity2.labelDisplay')}</label>
            <select value={hoverSensor.attrs.labelDisplay || 'hover'}
                onChange={(event) => handleValChange({ target: {
                    value: event.target.value,
                    dataset: { ...event.target.dataset }
                } })}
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
        attrList.push(<div className="attrBox" key="temperature-humidity-animation">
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
        attrList.push(<TextBoxEditor key={`text-box:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (isDataTextShape(dragShape)) {
        attrList.push(<DataTextEnhanceEditor key={`data-text-enhance:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    const firstChildNode = shapeAttr.children && shapeAttr.children[0] ? shapeAttr.children[0] : null;
    if (firstChildNode && firstChildNode.className === 'Text' && firstChildNode.attrs && firstChildNode.attrs.name === 'complexTextValue') {
        attrList.push(<StatusBadgeEnhanceEditor key={`status-badge:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'Image' && firstChildNode.attrs && firstChildNode.attrs.name === 'statusImage') {
        attrList.push(<StatusImageTemplateEditor key={`status-image-tpl:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'Echart') {
        attrList.push(<ChartEnhanceEditor key={`chart-enhance:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'Rect' && firstChildNode.attrs && firstChildNode.attrs.name === 'myShape') {
        attrList.push(<EnhancedRectEditor key={`rect-enhance:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'flowLine') {
        attrList.push(<FlowLineEditor key={`flow-line:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'dataMatrix') {
        attrList.push(<DataMatrixEditor key={`data-matrix:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'signalGrid') {
        attrList.push(<SignalGridEditor key={`signal-grid:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'kpiCard') {
        attrList.push(<KpiCardEditor key={`kpi-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'progressBar') {
        attrList.push(<ProgressBarEditor key={`progress-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'headerBar') {
        attrList.push(<HeaderBarEditor key={`header-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'panelCard') {
        attrList.push(<PanelCardEditor key={`panel-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'cellArray') {
        attrList.push(<CellArrayEditor key={`cell-array:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'deviceCard') {
        attrList.push(<DeviceCardEditor key={`device-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'topoNode') {
        attrList.push(<TopoNodeEditor key={`topo-node:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'tabPanel') {
        attrList.push(<TabPanelEditor key={`tab-panel:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'navBar') {
        attrList.push(<NavBarEditor key={`nav-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'alarmSummaryBar') {
        attrList.push(<AlarmSummaryBarEditor key={`alarm-summary-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'pueGaugeCard') {
        attrList.push(<PueGaugeCardEditor key={`pue-gauge-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'envSensorStrip') {
        attrList.push(<EnvSensorStripEditor key={`env-sensor-strip:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'leakDetectorBar') {
        attrList.push(<LeakDetectorBarEditor key={`leak-detector-bar:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'trendKpiCard') {
        attrList.push(<TrendKpiCardEditor key={`trend-kpi-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'dualArcGauge') {
        attrList.push(<DualArcGaugeEditor key={`dual-arc-gauge:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'comboBarLine') {
        attrList.push(<ComboBarLineEditor key={`combo-bar-line:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'envRadarCard') {
        attrList.push(<EnvRadarCardEditor key={`env-radar-card:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'spatialZoneMap') {
        attrList.push(<SpatialZoneMapEditor key={`spatial-zone-map:${shapeId}`} shape={dragShape} onChange={props.onChange} />);
    }
    if (firstChildNode && firstChildNode.className === 'thermalMap') {
        const map = shapeAttr.attrs.temperatureMap;
        attrList.push(<div className="attrTitle" key="thermal-title">{t(map && map.freeform ? 'thermal.free' : 'thermal.title')}</div>);
        attrList.push(<ThermalEditor key={`thermal:${shapeId}`} shape={dragShape} host={dataSourceHost} onChange={props.onChange} />);
    }
    const popupActions = dragShape.clickEvnt || shapeAttr.clickEvnt || [];
    const assetChartChild = shapeAttr.children && shapeAttr.children.find(child => child.className === 'assetCapacityChart');
    if (assetChartChild) {
        attrList.push(<div className="attrTitle" key="asset-chart-title">{t('assetCharts.' + assetChartChild.attrs.kind)}</div>);
        attrList.push(<AssetCapacityChartEditor key={`asset-chart:${shapeId}`} kind={assetChartChild.attrs.kind}
            value={shapeAttr.attrs.assetCapacityChart}
            onChange={assetCapacityChart => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, assetCapacityChart } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'doorAttendance')) {
        attrList.push(<div className="attrTitle" key="door-attendance-title">{t('doorAttendance.title')}</div>);
        attrList.push(<DoorAttendanceEditor key={`door-attendance:${shapeId}`} value={shapeAttr.attrs.doorAttendance}
            onChange={doorAttendance => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, doorAttendance } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'doorStatusCard')) {
        attrList.push(<div className="attrTitle" key="door-status-card-title">{t('doorAccess.statusTitle')}</div>);
        attrList.push(<DoorStatusCardEditor key={`door-status-card:${shapeId}`} value={shapeAttr.attrs.doorStatusCard}
            onChange={doorStatusCard => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, doorStatusCard } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'doorRemoteControl')) {
        attrList.push(<div className="attrTitle" key="door-remote-control-title">{t('doorAccess.remoteTitle')}</div>);
        attrList.push(<DoorRemoteControlEditor key={`door-remote-control:${shapeId}`} value={shapeAttr.attrs.doorRemoteControl}
            onChange={doorRemoteControl => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, doorRemoteControl } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'doorStatsChart')) {
        attrList.push(<div className="attrTitle" key="door-stats-chart-title">{t('doorAccess.statsTitle')}</div>);
        attrList.push(<DoorStatsChartEditor key={`door-stats-chart:${shapeId}`} value={shapeAttr.attrs.doorStatsChart}
            onChange={doorStatsChart => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, doorStatsChart } },
            })} />);
    }
    if (shapeAttr.children && shapeAttr.children.some(child => child.className === 'pageCarousel')) {
        attrList.push(<div className="attrTitle" key="page-carousel-title">{t('pageCarousel.title')}</div>);
        attrList.push(<PageCarouselEditor key={`page-carousel:${shapeId}`} value={shapeAttr.attrs.pageCarousel}
            onChange={pageCarousel => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, pageCarousel } },
            })}
            onResize={(width, height) => props.onChange(resizeCarouselShape(dragShape, width, height))} />);
    }
    const cabinetChild = shapeAttr.children && shapeAttr.children.find(child => child.className === 'cabinetAssets');
    if (cabinetChild) {
        attrList.push(<div className="attrTitle" key="cabinet-assets-title">{t('cabinetAssets.title')}</div>);
        attrList.push(<CabinetAssetsEditor key={`cabinet-assets:${shapeId}`} value={shapeAttr.attrs.cabinetAssets}
            batchSource={dragShape} batchContext={props.cabinetBatchContext} onBatchCreate={props.onCreateCabinets}
            onResize={(width, height, patch) => props.onChange(resizeCabinetAssetsShape({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs,
                    cabinetAssets: { ...normalizeCabinetConfig(shapeAttr.attrs.cabinetAssets), ...patch } } },
            }, width, height))}
            onChange={cabinetAssets => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, cabinetAssets } },
            })} />);
    }
    const microModuleChild = shapeAttr.children && shapeAttr.children.find(child => child.className === 'microModule3D');
    if (microModuleChild) {
        const canOpenMicroModule = dragShape.draggable !== false
            && !props.isSimulationMode
            && (!Array.isArray(props.selectedShapes) || props.selectedShapes.length <= 1);
        attrList.push(<div className="attrTitle" key="micro-module-3d-title">{t('microModule3D.title')}</div>);
        attrList.push(<MicroModule3DInspectorSummary
            key={`micro-module-3d:${shapeId}`}
            config={shapeAttr.attrs.microModule3D}
            canOpenEditor={canOpenMicroModule}
            onOpenEditor={() => props.onOpenMicroModuleEditor && props.onOpenMicroModuleEditor(shapeId)}
        />);
    }
    const regulatorChild = shapeAttr.children && shapeAttr.children.find(child => child.className === 'setpointRegulator');
    if (regulatorChild) {
        attrList.push(<div className="attrTitle" key="regulator-title">{t(regulatorChild.attrs.kind === 'humidity' ? 'regulator.humidityTitle' : 'regulator.temperatureTitle')}</div>);
        attrList.push(<SetpointRegulatorEditor key={`regulator:${shapeId}`} value={shapeAttr.attrs.regulator} kind={regulatorChild.attrs.kind}
            onChange={regulator => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, regulator } },
            })} />);
    }
    if (cabinetChild || isAlarmListComponent || isDataTextShape(dragShape) || (popupActions[0] && popupActions[0].dataDetails)) {
        attrList.push(<PopupAppearanceEditor key={`popup:${shapeId}`} value={shapeAttr.attrs.popupBackgroundColor}
            defaultColor={isAlarmListComponent ? '#111f30' : '#1b2b41'} onChange={popupBackgroundColor => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, popupBackgroundColor } },
            })} />);
    }
    if (isAlarmListComponent) {
        attrList.push(<div className="attrTitle" key="alarm-list-tools-title">{t('alarmListTools.title')}</div>);
        attrList.push(<AlarmListToolsEditor key={`tools:${shapeId}`} value={shapeAttr.attrs.alarmListTools}
            onChange={alarmListTools => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, alarmListTools } },
            })} />);
        attrList.push(<div className="attrTitle" key="alarm-list-playback-title">{t('alarmListPlayback.title')}</div>);
        attrList.push(<AlarmListPlaybackEditor key={`playback:${shapeId}`} value={shapeAttr.attrs.alarmListPlayback}
            onChange={alarmListPlayback => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, alarmListPlayback } },
            })} />);
    }
    if (hasAlarmScopeComponent) {
        attrList.push(<div className="attrTitle" key="alarm-list-scope-title">{t('alarmListFilter.title')}</div>);
        attrList.push(<AlarmListScopeEditor key={`${shapeId}:${dataSourceHost}`} value={shapeAttr.attrs.alarmListFilter}
            sourceHost={dataSourceHost} onChange={alarmListFilter => props.onChange({ ...dragShape,
                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, alarmListFilter } },
            })} />);
    }
    if (shapeAttr.attrs.moduleAttr) {
        shapeAttr.attrs.moduleAttr.forEach((ats, y) => {
            let tleunikey = shapeId + '-' + y;// Comment translated to English.
            attrList.push(<div className="attrTitle" key={tleunikey}>{resolveI18nToken(ats.attrGroupName)}</div>)
            if (isBubble(dragShape) && ats.attrGroupContent.some(item => item.attrCode === 'width')) {
                attrList.push(<BubbleStyle key={shapeId + '-style'} shapes={[dragShape]}
                    apply={patch => props.onChange(updateBubble(dragShape, patch))} />);
            }
            ats.attrGroupContent.forEach((rawAttr, z) => {
                const a = rawAttr && typeof rawAttr.attrName === 'string' && rawAttr.attrName.startsWith('__i18n__.')
                    ? { ...rawAttr, attrName: resolveI18nToken(rawAttr.attrName) }
                    : rawAttr;
                const val = Array.isArray(shapeAttr.children)
                    ? shapeAttr.children.find((v) => v && v.attrs && v.attrs.name === a.attrWhere)
                    : null;
                if (a.attrType !== 'infoCardSwitch' && (!val || !val.attrs)) {
                    return;
                }
                let unikey = shapeId + '-' + y + '-' + z;
                if (a.attrType === 'infoCardSwitch') {
                    const enabled = shapeAttr.attrs.infoCardEnabled === true || shapeAttr.attrs.infoCardEnabled === '2';
                    attrList.push(<div className="attrBox data-text-info-card-control" key={unikey}>
                        <label>{t('dataText.infoCard')}</label>
                        <button type="button" role="switch" aria-label={t('dataText.infoCard')} aria-checked={enabled}
                            className="data-text-info-card-switch" onClick={() => props.onChange({ ...dragShape,
                                moduleJson: { ...shapeAttr, attrs: { ...shapeAttr.attrs, infoCardEnabled: !enabled } },
                            }, true)}>
                            <span aria-hidden="true" className="data-text-info-card-track"><span /></span>
                            <span>{t(enabled ? 'dataText.infoCardOn' : 'dataText.infoCardOff')}</span>
                        </button>
                    </div>);
                }
                if (a.attrType === 'textarea') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <textarea
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}
                        ></textarea>
                    </div>)
                }
                if (a.attrType === 'selectFamily') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            {/* {FontSelect && FontSelect.map((fontone,n) => {
                                return <option value={fontone.name} key={n}>{fontone.name}</option>
                            })} */}
                            <option value={t('auto.k0011')}>{t('auto.k0011')}</option>
                            <option value={t('auto.k0231')}>{t('auto.k0231')}</option>
                            <option value={t('auto.k0232')}>{t('auto.k0232')}</option>
                            <option value={t('auto.k0233')}>{t('auto.k0233')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'aniSelect') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            {/* {FontSelect && FontSelect.map((fontone,n) => {
                                return <option value={fontone.name} key={n}>{fontone.name}</option>
                            })} */}
                            <option value='slide'>{t('auto.k0430')}</option>
                            <option value='fade'>{t('auto.k0431')}</option>
                            <option value='cube'>{t('auto.k0432')}</option>
                            <option value='coverflow'>{t('auto.k0433')}</option>
                            <option value='flip'>{t('auto.k0434')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'selectDataType') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='hour'>{t('auto.k0435')}</option>
                            <option value='day'>{t('auto.k0436')}</option>
                            <option value='month'>{t('auto.k0437')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'select') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='normal'>{t('auto.k0438')}</option>
                            <option value='bold'>{t('auto.k0439')}</option>
                            <option value='italic normal'>{t('auto.k0440')}</option>
                            <option value='italic bold'>{t('auto.k0613')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'selectAlign') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='center'>{t('auto.k0614')}</option>
                            <option value='left'>{t('auto.k0615')}</option>
                            <option value='right'>{t('auto.k0616')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'selectverticalAlign') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='middle'>{t('auto.k0617')}</option>
                            <option value='top'>{t('auto.k0618')}</option>
                            <option value='bottom'>{t('auto.k0619')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'number') {
                    if (a.attrCode === 'width' || a.attrCode === 'height') {
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <div style={{ 'display': 'inline-block' }}>
                                <input style={{ 'width': 'calc(50% - 9px)', 'display': 'inline-block' }}
                                    type="number"
                                    step='0.1'
                                    defaultValue={val.attrs[a.attrCode]}
                                    onChange={handleValChange}
                                    data-attrcode={a.attrCode}
                                    data-attrtype={a.attrType}
                                    data-attrwhere={a.attrWhere} />
                                <span style={{ 'margin': '0 5px', 'display': 'inline-block' }}>*</span>
                                <input style={{ 'width': 'calc(50% - 9px)', 'display': 'inline-block' }} value={a.attrCode === 'width' ? parseFloat(scaleX).toFixed(2) : parseFloat(scaleY).toFixed(2)} disabled />
                                <div style={{ 'marginTop': '5px' }}>
                                    <span style={{ 'marginRight': '5px', 'display': 'inline-block' }}>=</span>
                                    <input style={{ 'width': 'calc(100% - 17px)', 'display': 'inline-block' }} value={a.attrCode === 'width' ? (val.attrs[a.attrCode] * parseFloat(scaleX).toFixed(2)).toFixed(2) : (val.attrs[a.attrCode] * parseFloat(scaleY).toFixed(2)).toFixed(2)} disabled />
                                </div>
                            </div>
                        </div>)
                    } else {
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <input
                                type="number"
                                step='0.1'
                                defaultValue={val.attrs[a.attrCode]}
                                onChange={handleValChange}
                                data-attrcode={a.attrCode}
                                data-attrtype={a.attrType}
                                data-attrwhere={a.attrWhere} />
                        </div>)
                    }
                }
                if (a.attrType === 'text') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <input
                            type="text"
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere} />
                    </div>)
                }
                if (a.attrType === 'color') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <input
                            type="color"
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}
                        />
                    </div>)
                }
                if (a.attrType === 'selectTime') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='1'>y/m/d h:m:s</option>
                            <option value='2'>y-m-d h:m:s</option>
                            <option value='3'>y/m/d</option>
                            <option value='4'>y-m-d</option>
                            <option value='5'>h:m:s</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'image') {
                    if (a.attrCode === 'alarmImage') {
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <img src={imgalarmUrl ? imgalarmUrl : val.attrs[a.attrCode]}
                                alt={a.attrName}
                                data-attrcode={a.attrCode}
                                data-attrtype={a.attrType}
                                data-attrwhere={a.attrWhere}
                                onClick={() => {
                                    setshowImgBox(1);
                                    sethandleImgWhere(a.attrWhere);
                                    sethandleImgCode(a.attrCode);
                                }}
                            />
                        </div>)
                    } else {
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <img src={imgUrl ? imgUrl : val.attrs[a.attrCode]}
                                alt={a.attrName}
                                data-attrcode={a.attrCode}
                                data-attrtype={a.attrType}
                                data-attrwhere={a.attrWhere}
                                onClick={() => {
                                    setshowImgBox(1);
                                    sethandleImgWhere(a.attrWhere);
                                    sethandleImgCode(a.attrCode);
                                }}
                            />
                        </div>)
                    }

                }
                if (a.attrType === 'hardwareInputNew') {
                    if (a.attrCode === 'dataDevKey' && !hoverSensor) {// Comment translated to English.
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <textarea className="attrTextarea" autoComplete="off" id="defDevKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                            <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowDevBox(1)}>{t('auto.k0448')}</button>
                        </div>)
                    }
                    if (a.attrCode === 'dataKey') {// Comment translated to English.
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <textarea className="attrTextarea" autoComplete="off" id="defDataKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                            <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowParamBox(1)}>{t('auto.k0449')}</button>
                        </div>)
                    }
                    if (a.attrCode === 'dataParamsKey') {// Comment translated to English.
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <textarea className="attrTextarea" autoComplete="off" id="defDataParamsKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                            <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowParamsBox(1)}>{t('auto.k0450')}</button>
                        </div>)
                    }
                    if (a.attrCode === 'pageKey') {// Comment translated to English.
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <textarea className="attrTextarea" autoComplete="off" id="defPageKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                            <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowPagesBox(1)}>{t('auto.k0451')}</button>
                        </div>)
                    }
                    if (a.attrCode === 'eventKey' && isBubble(dragShape)) {
                        attrList.push(<BubbleBindings key={unikey + dataSourceHost} value={shapeAttr.attrs.dataKey || []}
                            host={dataSourceHost} useSlave={useSlaveId}
                            save={dataKey => props.onChange({ ...dragShape, moduleJson: { ...shapeAttr,
                                attrs: { ...shapeAttr.attrs, dataKey } } })} />);
                    } else if (a.attrCode === 'eventKey') {// Comment translated to English.
                        attrList.push(<div className="attrBox" key={unikey}>
                            <label>{a.attrName}</label>
                            <textarea className="attrTextarea" autoComplete="off" id="defEventsKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                            <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowEventsBox(1)}>{t('auto.k0452')}</button>
                        </div>)
                    }
                    // Comment translated to English.
                    //     attrList.push(<div className="attrBox" key={unikey}>
                    //         <label>{a.attrName}</label>
                    // Comment translated to English.
                    //             setparamData(e.target.value);
                    //             shapeAttr.attrs.dataKey = e.target.value;
                    //             props.onChange({
                    //                 ...dragShape
                    //             }, true)
                    //         }}></textarea>
                    //     </div>)
                    // }
                }
                if (a.attrType === 'whereStatusTableNew' && !(firstChildNode && firstChildNode.className === 'Text' && firstChildNode.attrs && firstChildNode.attrs.name === 'complexTextValue')) {
                    attrList.push(<table className="attrTable" key={unikey}>
                        <thead>
                            <tr>
                                <th colSpan="4">{t('auto.k0453')}</th>
                            </tr>
                            <tr>
                                <th>{t('auto.k0454')}</th>
                                <th>{t('auto.k0455')}</th>
                                <th>{t('auto.k0456')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {
                                formData.map((trone) => {
                                    let trunikey = unikey + trone.id;
                                    return (<tr key={trunikey}>
                                        <td><input type="text" name="conditionNum" style={{ width: '80%' }} defaultValue={trone.conditionNum} onChange={e => dispatch({ type: "patch", formData: { val: e.target.value, name: "conditionNum", id: trone.id } })} /></td>
                                        <td><input type="text" name="conditionText" style={{ width: '80%' }} defaultValue={trone.conditionText} onChange={e => dispatch({ type: "patch", formData: { val: e.target.value, name: "conditionText", id: trone.id } })} /></td>
                                        <td><input type="color" name="statusSelectColor" defaultValue={trone.statusSelectColor} onChange={e => dispatch({ type: "patch", formData: { val: e.target.value, name: "statusSelectColor", id: trone.id } })} /></td>
                                    </tr>)
                                })
                            }
                        </tbody>
                    </table>)
                }
                if (a.attrType === 'imagesStatusTableNew') {
                    attrList.push(<table className="attrTable" key={unikey}>
                        <thead>
                            <tr>
                                <th colSpan="4">{t('auto.k0457')}</th>
                            </tr>
                            <tr>
                                <th>{t('auto.k0454')}</th>
                                <th>{t('auto.k0458')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {
                                formData.map((trone) => {
                                    let trunikey = unikey + trone.id;
                                    return (<tr key={trunikey}>
                                        <td><input type="text" name="conditionNum" style={{ width: '80%' }} defaultValue={trone.conditionNum} onChange={e => dispatch({ type: "patch", formData: { val: e.target.value, name: "conditionNum", id: trone.id } })} /></td>
                                        <td><img src={trone.statusSelectColor} style={{ width: 32, height: 32 }}
                                            alt={a.conditionNum}
                                            onClick={() => { setshowImgBox(1); setimgUrlId(trone.id) }}
                                        /></td>
                                    </tr>)
                                })
                            }
                        </tbody>
                    </table>)
                }
                if (a.attrType === 'rotateTableNewNew') {
                    attrList.push(<table className="attrTable" key={unikey}>
                        <thead>
                            <tr>
                                <th colSpan="4">{t('auto.k0459')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {
                                formData.map((trone) => {
                                    let trunikey = unikey + trone.id;
                                    return (<tr key={trunikey}>
                                        <td>{t('auto.k0454')}</td>
                                        <td><input type="text" name="conditionNum" style={{ width: '90%' }} defaultValue={trone.conditionNum} onChange={e => dispatch({ type: "patch", formData: { val: e.target.value, name: "conditionNum", id: trone.id } })} /></td>
                                        <td><img src={trone.statusSelectColor} style={{ width: 32, height: 32 }}
                                            alt={a.conditionNum}
                                            onClick={() => { setshowGifImgBox(1); setimgUrlId(trone.id) }}
                                        /></td>
                                    </tr>)
                                })
                            }
                        </tbody>
                    </table>)
                }

                // Comment translated to English.
                if (a.attrType === 'showSelect') {// Comment translated to English.
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='1'>{t('auto.k0460')}</option>
                            <option value='2'>{t('auto.k0461')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'chartStyleSelect' || a.attrType === 'chartAnimationSelect' || a.attrType === 'chartBarStyleSelect') {
                    const chartStyleOptions = a.attrType === 'chartStyleSelect' ? [
                        { value: 'original', label: t('chart.styleOriginal') },
                        { value: 'neon', label: t('chart.styleNeon') },
                        { value: 'aurora', label: t('chart.styleAurora') },
                        { value: 'amber', label: t('chart.styleAmber') }
                    ] : (a.attrType === 'chartAnimationSelect' ? [
                        { value: 'off', label: t('chart.animationOff') },
                        { value: 'entrance', label: t('chart.animationEntrance') },
                        { value: 'pulse', label: t('chart.animationPulse') },
                        { value: 'flow', label: t('chart.animationFlow') }
                    ] : [
                        { value: 'original', label: t('chart.styleOriginal') },
                        { value: 'rounded', label: t('chart.barStyleRounded') },
                        { value: 'cylinder', label: t('chart.barStyleCylinder') },
                        { value: 'diamond', label: t('chart.barStyleDiamond') },
                        { value: 'hexagon', label: t('chart.barStyleHexagon') },
                        { value: 'prism', label: t('chart.barStylePrism') },
                        { value: 'trapezoid', label: t('chart.barStyleTrapezoid') },
                        { value: 'pyramid', label: t('chart.barStylePyramid') },
                        { value: 'battery', label: t('chart.barStyleBattery') },
                        { value: 'stereoGroup', label: t('chart.barStyleStereoGroup') }
                    ]);
                    const defaultChartSelectValue = a.attrType === 'chartStyleSelect'
                        ? 'original'
                        : (a.attrType === 'chartAnimationSelect' ? 'off' : 'original');
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode] || defaultChartSelectValue}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            {chartStyleOptions.map((option) => (
                                <option value={option.value} key={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                    </div>)
                }
                if (a.attrType === 'waterBallShapeSelect') {
                    const waterBallShapeOptions = [
                        { value: 'circle', label: t('chart.waterBallCircle') },
                        { value: 'rect', label: t('chart.waterBallRect') },
                        { value: 'roundedRect', label: t('chart.waterBallRoundedRect') },
                        { value: 'triangle', label: t('chart.waterBallTriangle') },
                        { value: 'diamond', label: t('chart.waterBallDiamond') },
                        { value: 'drop', label: t('chart.waterBallDrop') },
                        { value: 'arrow', label: t('chart.waterBallArrow') }
                    ];
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode] || 'circle'}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            {waterBallShapeOptions.map((option) => (
                                <option value={option.value} key={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                    </div>)
                }
                if (a.attrType === 'sortOrderSelect') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='desc'>{t('auto.k2004')}</option>
                            <option value='asc'>{t('auto.k2005')}</option>
                        </select>
                    </div>)
                }
                // \u6392\u5e8f\u67f1\u72b6\u56fe：\u663e\u793a\u524d N \u4e2a\u67f1\u4f53（0 = \u663e\u793a\u5168\u90e8）
                if (a.attrType === 'sortTopN') {
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <input
                            type="number"
                            min="0"
                            step="1"
                            placeholder={t('chart.topNPlaceholder')}
                            defaultValue={val.attrs[a.attrCode] == null ? 0 : val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere} />
                    </div>)
                }
                if (a.attrType === 'orientSelect') {// Comment translated to English.
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='vertical'>{t('auto.k0462')}</option>
                            <option value='horizontal'>{t('auto.k0463')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'alginSelect') {// Comment translated to English.
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='auto'>{t('auto.k0464')}</option>
                            <option value='left'>{t('auto.k0615')}</option>
                            <option value='right'>{t('auto.k0616')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'dataSelect') {// Comment translated to English.
                    const selectOptions = getDataSelectOptionsByAttrCode(a.attrCode);
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            value={val.attrs[a.attrCode] || ''}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            {selectOptions && selectOptions.map((va, n) => (
                                <option value={va.data} key={n}>{va.data}</option>
                            ))}
                        </select>
                    </div>)
                }
                if (a.attrType === 'showYesNoSelect') {// Comment translated to English.
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='1'>{t('auto.k0465')}</option>
                            <option value='2'>{t('auto.k0466')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'ropeDirection') {// Comment translated to English.
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='1'>{t('auto.k0467')}</option>
                            <option value='2'>{t('auto.k0468')}</option>
                        </select>
                    </div>)
                }
                if (a.attrType === 'dataShowPos') {// Comment translated to English.
                    attrList.push(<div className="attrBox" key={unikey}>
                        <label>{a.attrName}</label>
                        <select
                            defaultValue={val.attrs[a.attrCode]}
                            onChange={handleValChange}
                            data-attrcode={a.attrCode}
                            data-attrtype={a.attrType}
                            data-attrwhere={a.attrWhere}>
                            <option value='1'>{t('auto.k0469')}</option>
                            <option value='2'>{t('auto.k0470')}</option>
                            <option value='3'>{t('auto.k0471')}</option>
                            <option value='4'>{t('auto.k0472')}</option>
                        </select>
                    </div>)
                }
            })
        })
    }
    // Comment translated to English.
    attrList.push(<div className="attrTitle" key={shapeId + '0000'}>{t('auto.k0473')}</div>)
    attrList.push(
        <div className="attrBox" key={shapeId + '0001'}>
            <label>{t('auto.k0474')}</label>
            <textarea className="attrTextarea" autoComplete="off" id="defClickKey" placeholder="" readOnly="readonly" defaultValue={clickDesc} style={{ height: 75, width: 115 }}></textarea>
            <button className="attrBtn" onClick={() => {
                commandPasswordSaveRef.current += 1;
                commandPasswordBusyRef.current = false;
                setCommandPasswordSaving(false);
                setCommandPasswordDraft('');
                setCommandPasswordCleared(false);
                setCommandPasswordError('');
                setcommand(newcommand);
                setDetailConfig(normalizeDetailConfig(dragShape.clickEvnt && dragShape.clickEvnt[0] && dragShape.clickEvnt[0].dataDetails));
                const currentWeblink = normalizeWeblinkEvent(
                    dragShape.clickEvnt && dragShape.clickEvnt.length > 0 && dragShape.clickEvnt[0].hasOwnProperty('weblink')
                        ? dragShape.clickEvnt[0]
                        : null
                );
                setsavePagePid(currentWeblink.weblink || null);
                setPageSwitchMode(currentWeblink.openMode);
                setPageModalWidth(currentWeblink.modalWidth);
                setPageModalHeight(currentWeblink.modalHeight);
                setclickType(newclicktype);
                setshowClickBox(1);
            }}>{t('auto.k0475')}</button>
        </div>
    )
    attrList.push(
        <div className="attrBox" key={shapeId + '00010'}>
            <label>{t('auto.k0476')}</label>
            <select
                defaultValue={tipsVal}
                onChange={(e) => {
                    props.onChange({
                        ...dragShape,
                        tipsVal: e.target.value
                    })
                    // console.log(
                    //     {
                    //         ...dragShape,
                    //         tipsVal: e.target.value
                    //     }
                    // )
                    settipsVal(e.target.value);
                }}>
                <option value='1'>{t('auto.k0465')}</option>
                <option value='2'>{t('auto.k0466')}</option>
            </select>
        </div>
    )
    // Comment translated to English.
    attrList.push(
        <div className={`layui-layer${clickType === 'dataDetails' ? ' data-details-config-dialog' : ''}`} key={shapeId + '0002'} id="chooseClick" ref={(node) => { dialogRefs.current.chooseClick = node; }} style={getDialogStyle('chooseClick', showClickBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseClick', e)}>{t('auto.k0477')}</div>
            <div className="layui-layer-content">
                <div className="attrBox">
                    <label>{t('auto.k0478')}</label>
                    <Select
                        value={clickType}
                        onChange={onClickOptionChange}
                        options={[
                            {
                                value: 'order',
                                label: t('auto.k0423'),
                            },
                            {
                                value: 'link',
                                label: t('auto.k0401')
                            },
                            {
                                value: 'weblink',
                                label: t('auto.k0424')
                            },
                            {
                                value: 'backPage',
                                label: t('pageSwitch.backPage')
                            },
                            {
                                value: 'newlink',
                                label: t('auto.k0425')
                            },
                            {
                                value: 'videoChannel',
                                label: t('auto.k0426')
                            },
                            {
                                value: 'dataDetails',
                                label: t('dataDetails.title')
                            },
                            {
                                value: 'None',
                                label: t('auto.k0427')
                            },
                            // {
                            //     value: 'full',
                            // Comment translated to English.
                            // },
                            // {
                            //     value: 'exitfull',
                            // Comment translated to English.
                            // },
                        ]}
                    />
                </div >
                {showClickBox === 1 && clickType === 'dataDetails' && <>
                    <DataDetailsEditor value={detailConfig} onChange={setDetailConfig} sourceHost={dataSourceHost} />
                    {validateDetailConfig(detailConfig) && <div className="data-details-config-error" role="status">{t(validateDetailConfig(detailConfig))}</div>}
                </>}
                {clickType === 'order' && <><div className="attrBox">
                    <label>{t('auto.k0479')}</label>
                    <Select
                        mode="multiple"
                        style={{
                            width: '100%',
                        }}
                        placeholder={t('auto.k0512')}
                        value={command}
                        onChange={onCommandOptionChange}
                        onSearch={onCommandOptionSearch}
                        options={commandList}
                    />
                </div>
                <div className="attrBox">
                    <label htmlFor="command-password-setting">{t('commandPassword.set')}</label>
                    <div className="command-password-setting">
                        <input id="command-password-setting" type="password" autoComplete="new-password" maxLength={72}
                            value={commandPasswordDraft} disabled={commandPasswordSaving}
                            placeholder={t(hasCommandPassword(dragShape.commandPassword) && !commandPasswordCleared ? 'commandPassword.savedHint' : 'commandPassword.emptyHint')}
                            onChange={event => { setCommandPasswordDraft(event.target.value); setCommandPasswordError(''); }} />
                        <small>{t(commandPasswordCleared ? 'commandPassword.clearedHint' : hasCommandPassword(dragShape.commandPassword) ? 'commandPassword.savedHint' : 'commandPassword.emptyHint')}</small>
                        {(hasCommandPassword(dragShape.commandPassword) || commandPasswordDraft) && <button type="button" data-command-password-clear
                            disabled={commandPasswordSaving} onClick={() => { setCommandPasswordDraft(''); setCommandPasswordCleared(true); setCommandPasswordError(''); }}>{t('commandPassword.clear')}</button>}
                        {commandPasswordError && <div role="alert" className="command-password-error">{commandPasswordError}</div>}
                    </div>
                </div></>}
                {clickType === 'videoChannel' && <div className="attrBox">
                    <label>{t('auto.k0480')}</label>
                    {/* Comment translated to English. */}
                    <Select
                        mode="multiple"
                        style={{
                            width: '100%',
                        }}
                        placeholder={t('auto.k0512')}
                        value={Array.isArray(videoChannel) ? videoChannel : (videoChannel ? [videoChannel] : [])}
                        onChange={ondataVideoOptionChange}
                        onSearch={ondataVideoOptionSearch}
                        options={videoList}
                    />
                </div>}
                {(clickType === 'link') &&
                    <div className="attrBox">
                        <label>{t('auto.k0481')}</label>
                        <textarea className="attrTextarea" onChange={(e) => seteleLink(e.target.value)} defaultValue={eleLink}></textarea>
                    </div>
                }
                {(clickType === 'newlink') &&
                    <div className="attrBox">
                        <label>{t('auto.k0481')}</label>
                        <textarea className="attrTextarea" onChange={(e) => setneweleLink(e.target.value)} defaultValue={neweleLink}></textarea>
                    </div>
                }
                {clickType === 'weblink' && <>
                    <div className="attrBox" key='00325'>
                        <label>{t('auto.k0482')}</label>
                        <Select
                            value={savePagePname}
                            showSearch
                            placeholder={t('auto.k0513')}
                            optionFilterProp="children"
                            onChange={onLinkOptionChange}
                            onSearch={onlinkOptionSearch}
                            filterOption={filterOption}
                            options={savePagePidSel}
                        />
                    </div>
                    <div className="attrBox" key='00326'>
                        <label>{t('pageSwitch.openMode')}</label>
                        <Select
                            value={pageSwitchMode}
                            onChange={(value) => setPageSwitchMode(value)}
                            options={[
                                { value: PAGE_SWITCH_MODE_REPLACE, label: t('pageSwitch.modeReplace') },
                                { value: PAGE_SWITCH_MODE_MODAL, label: t('pageSwitch.modeModal') },
                                { value: PAGE_SWITCH_MODE_NEW_TAB, label: t('pageSwitch.modeNewTab') },
                            ]}
                        />
                    </div>
                    {pageSwitchMode === PAGE_SWITCH_MODE_MODAL && <>
                        <div className="attrBox" key='00327'>
                            <label>{t('pageSwitch.modalWidth')}</label>
                            <input
                                type="number"
                                min={MIN_MODAL_WIDTH}
                                max={MAX_MODAL_WIDTH}
                                value={pageModalWidth}
                                onChange={(e) => setPageModalWidth(e.target.value)}
                            />
                        </div>
                        <div className="attrBox" key='00328'>
                            <label>{t('pageSwitch.modalHeight')}</label>
                            <input
                                type="number"
                                min={MIN_MODAL_HEIGHT}
                                max={MAX_MODAL_HEIGHT}
                                value={pageModalHeight}
                                onChange={(e) => setPageModalHeight(e.target.value)}
                            />
                        </div>
                    </>}
                </>}
                {clickType === 'backPage' &&
                    <div className="attrBox" key='00329'>
                        <small style={{ color: '#99b6df', lineHeight: 1.5 }}>{t('pageSwitch.backPageHint')}</small>
                    </div>
                }
            </div>
            <span className="layui-layer-setwin" onClick={() => {
                commandPasswordSaveRef.current += 1;
                commandPasswordBusyRef.current = false;
                setCommandPasswordSaving(false);
                setCommandPasswordDraft('');
                setshowClickBox(0);
            }}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" disabled={commandPasswordSaving || (clickType === 'dataDetails' && Boolean(validateDetailConfig(detailConfig)))} onClick={async () => {
                    if (commandPasswordBusyRef.current) return;
                    let commandPassword = null;
                    if (clickType === 'order') {
                        commandPasswordBusyRef.current = true;
                        const request = ++commandPasswordSaveRef.current;
                        setCommandPasswordSaving(true); setCommandPasswordError('');
                        try { commandPassword = await prepareCommandPassword(commandPasswordDraft, dragShape.commandPassword, commandPasswordCleared); }
                        catch (error) {
                            if (request === commandPasswordSaveRef.current) setCommandPasswordError(t(error.message === 'commandPassword.tooLong' ? error.message : 'commandPassword.saveFailed'));
                            return;
                        } finally {
                            if (request === commandPasswordSaveRef.current) { commandPasswordBusyRef.current = false; setCommandPasswordSaving(false); }
                        }
                        if (request !== commandPasswordSaveRef.current) return;
                    }
                    let desc = [];
                    if (clickType === 'dataDetails') {
                        if (validateDetailConfig(detailConfig)) return;
                        desc.push({ dataDetails: normalizeDetailConfig(detailConfig) });
                    }
                    if (clickType === 'order') {
                        command.forEach(element => {
                            desc.push({
                                devkey: element.split('/')[0],
                                command: element.split('/')[1],
                                devname: element.split('/')[2],
                                desc: element.split('/')[3],
                                src: element.split('/')[4]
                            })
                        });
                    }
                    if (clickType === 'link') {
                        desc.push({
                            link: eleLink
                        })
                    }
                    if (clickType === 'weblink') {
                        desc.push(buildWeblinkEventEntry({
                            weblink: savePagePid,
                            openMode: pageSwitchMode,
                            modalWidth: pageModalWidth,
                            modalHeight: pageModalHeight,
                        }))
                    }
                    if (clickType === 'backPage') {
                        desc.push({
                            backPage: true
                        })
                    }
                    if (clickType === 'newlink') {
                        desc.push({
                            newlink: neweleLink
                        })
                    }
                    if (clickType === 'videoChannel') {
                        const channels = Array.isArray(videoChannel) ? videoChannel : (videoChannel ? [videoChannel] : []);
                        channels.forEach(element => {
                            desc.push({
                                videoChannel: element
                            })
                        })
                    }
                    const baseShape = latestDragShapeRef.current || dragShape;
                    if (clickType === 'None') {
                        props.onChange({
                            ...baseShape,
                            commandPassword: null,
                            clickEvnt: ''
                        }, true);
                        setclickDesc('');
                    } else {
                        props.onChange({
                            ...baseShape,
                            commandPassword: clickType === 'order' ? commandPassword : null,
                            clickEvnt: desc
                        }, true)
                        setclickDesc(JSON.stringify(desc))
                    }
                    setCommandPasswordDraft('');
                    setshowClickBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    )
    // Comment translated to English.
    if (monitorsDevice(shapeAttr) && firstChildNode.className !== 'thermalMap') {
        attrList.push(<div className="attrTitle" key={shapeId + '-connection'}>{t('connection.title')}</div>);
        attrList.push(<ConnectionSettings key={shapeId + '-connection-settings'} shape={dragShape} change={props.onChange} />);
    }
    attrList.push(<div className="attrTitle" key={shapeId + '000'}>{t('auto.k0484')}</div>)
    attrList.push(<div className="attrBox" key={shapeId + '001'}>
        <label>{t('auto.k0485')}</label>
        <GeometryInput type="number" value={x} onChange={(e) => {
            const nextNum = parseFloat(e.target.value);
            if (!Number.isFinite(nextNum)) return;
            props.onChange({
                ...dragShape,
                x: nextNum
            })
        }} />
    </div>)
    attrList.push(<div className="attrBox" key={shapeId + '002'}>
        <label>{t('auto.k0486')}</label>
        <GeometryInput type="number" value={y} onChange={(e) => {
            const nextNum = parseFloat(e.target.value);
            if (!Number.isFinite(nextNum)) return;
            props.onChange({
                ...dragShape,
                y: nextNum
            })
        }} />
    </div>)
    attrList.push(<div className="attrBox" key={shapeId + '003'}>
        <label>{t('auto.k0487')}</label>
        <GeometryInput value={scaleX} onChange={(e) => {
            const nextNum = parseFloat(e.target.value);
            if (!Number.isFinite(nextNum) || nextNum === 0) return;
            props.onChange({
                ...dragShape,
                scaleX: nextNum
            })
        }} />
    </div>)
    attrList.push(<div className="attrBox" key={shapeId + '004'}>
        <label>{t('auto.k0488')}</label>
        <GeometryInput value={scaleY} onChange={(e) => {
            const nextNum = parseFloat(e.target.value);
            if (!Number.isFinite(nextNum) || nextNum === 0) return;
            props.onChange({
                ...dragShape,
                scaleY: nextNum
            })
        }} />
    </div>)
    attrList.push(<div className="attrBox" key={shapeId + '005'}>
        <label>{t('auto.k0489')}</label>
        <GeometryInput value={rotation} onChange={(e) => {
            // Rotate around the element's own visual center.
            // Konva rotates around (x, y) i.e. the group's top-left, so changing rotation alone
            // makes the element swing around its top-left corner. We compensate by also adjusting
            // x/y so the visual center stays put before/after the rotation change.
            const newRot = parseFloat(e.target.value) || 0;
            const oldRot = parseFloat(dragShape.rotation) || 0;
            const grpAttrs = (dragShape.moduleJson && dragShape.moduleJson.children && dragShape.moduleJson.children[0] && dragShape.moduleJson.children[0].attrs) || {};
            // Pick the unrotated bbox dims (mirrors Home.js getShapeRenderMetrics fallback path).
            let w = dragShape.width || (dragShape.moduleJson && dragShape.moduleJson.width) || grpAttrs.width || 0;
            let h = dragShape.height || (dragShape.moduleJson && dragShape.moduleJson.height) || grpAttrs.height || 0;
            const groupName = grpAttrs.name;
            if (groupName === 'rectBackground'
                && dragShape.moduleJson && dragShape.moduleJson.children
                && dragShape.moduleJson.children[3] && dragShape.moduleJson.children[3].attrs) {
                const rectAttrs = dragShape.moduleJson.children[3].attrs;
                w = rectAttrs.width || w;
                h = rectAttrs.height || h;
            }
            const sx = dragShape.scaleX || 1;
            const sy = dragShape.scaleY || 1;
            const aw = (Number(w) || 0) * sx;
            const ah = (Number(h) || 0) * sy;
            const rad0 = oldRot * Math.PI / 180;
            const rad1 = newRot * Math.PI / 180;
            const cos0 = Math.cos(rad0), sin0 = Math.sin(rad0);
            const cos1 = Math.cos(rad1), sin1 = Math.sin(rad1);
            // dx/dy keeps the visual center invariant: (cx, cy) = old (x,y) + R0(w/2, h/2) = new (x,y) + R1(w/2, h/2)
            const dx = (aw / 2) * (cos0 - cos1) - (ah / 2) * (sin0 - sin1);
            const dy = (aw / 2) * (sin0 - sin1) + (ah / 2) * (cos0 - cos1);
            props.onChange({
                ...dragShape,
                rotation: newRot,
                x: (Number(dragShape.x) || 0) + dx,
                y: (Number(dragShape.y) || 0) + dy,
            })
        }} />
    </div>)
    // Comment translated to English.
    attrList.push(
        <div className="layui-layer" key={shapeId + '0005'} id="chooseDev" ref={(node) => { dialogRefs.current.chooseDev = node; }} style={getDialogStyle('chooseDev', showDevBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseDev', e)}>{t('auto.k0490')}</div>
            <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0491')}</label>
                    <Select
                        showSearch
                        placeholder={t('auto.k0513')}
                        optionFilterProp="children"
                        value={paramDevId}
                        onChange={ondataDevOptionChange}
                        onSearch={ondataDevOptionSearch}
                        filterOption={filterOption}
                        options={devList}
                    />
                </div>
            </div>
            <span className="layui-layer-setwin" onClick={() => setshowDevBox(0)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    if (!paramDevId || !String(paramDevId).includes('&')) {
                        setshowDevBox(0);
                        return;
                    }
                    const parts = String(paramDevId).split('&');
                    const detailParts = String(parts[1] || '').split('/');
                    let desc = {
                        key: parts[0],
                        type: detailParts[0] || '',
                        src: detailParts[1] || '',
                        sourceHost: dataSourceHost,
                    };
                    setparamData(JSON.stringify(desc));
                    shapeAttr.attrs.dataKey = [desc];
                    props.onChange({
                        ...dragShape
                    }, true);
                    setshowDevBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    )
    // Comment translated to English.
    attrList.push(
        <div className="layui-layer" key={shapeId + '0003'} id="chooseParam" ref={(node) => { dialogRefs.current.chooseParam = node; }} style={getDialogStyle('chooseParam', showParamBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseParam', e)}>{t('auto.k0492')}</div>
            <ul className="layui-nav">
                {ShowParaIndex === 0 &&
                    <>
                        <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowParaIndex(0)}>{t('auto.k0493')}</li>
                        <li className="layui-nav-item" onClick={() => setShowParaIndex(1)}>{t('auto.k0494')}</li>
                    </>
                }
                {ShowParaIndex === 1 &&
                    <>
                        <li className="layui-nav-item" onClick={() => setShowParaIndex(0)}>{t('auto.k0493')}</li>
                        <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowParaIndex(1)}>{t('auto.k0495')}</li>
                    </>
                }
            </ul>
            {ShowParaIndex === 0 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0491')}</label>
                    <Select
                        showSearch
                        placeholder={t('auto.k0513')}
                        optionFilterProp="children"
                        value={paramDevId}
                        onChange={ondataDevOptionChange}
                        onSearch={ondataDevOptionSearch}
                        filterOption={filterOption}
                        options={devList}
                    />
                </div>
                <div>
                    <label>{t('auto.k0496')}</label>
                    <Select
                        showSearch
                        value={param}
                        placeholder={t('auto.k0513')}
                        optionFilterProp="children"
                        onChange={onParamOptionChange}
                        onSearch={onParamOptionSearch}
                        filterOption={filterOption}
                        options={paramList}
                    />
                </div>
            </div>
            }
            {ShowParaIndex === 1 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0497')}</label>
                    <Select
                        showSearch
                        value={cusparam}
                        placeholder={t('auto.k0513')}
                        optionFilterProp="children"
                        onChange={onCusParamOptionChange}
                        onSearch={onCusParamOptionSearch}
                        filterOption={filterOption}
                        options={cusparamList}
                    />
                </div>
            </div>
            }
            <span className="layui-layer-setwin" onClick={() => { setshowParamBox(0); setWetBindingRow(null); }}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    let desc;
                    if ((ShowParaIndex === 0 && (!paramDevId || !param)) || (ShowParaIndex !== 0 && !cusparam)) return;
                    if (ShowParaIndex === 0) {
                        desc = {
                            key: paramDevId.split('&')[0],
                            name: param.split('~')[0],
                            type: param.split('~')[1].split('%')[0],
                            cmdtype: param.split('~')[1].split('%')[1].split('|')[0],
                            src: param.split('|')[1],
                            sourceHost: dataSourceHost
                        }
                    } else {
                        desc = {
                            parkey: cusparam,
                            sourceHost: dataSourceHost
                        }
                    }
                    setparamData(JSON.stringify(desc));
                    if (wetBindingRow !== null) {
                        initializeWetRows(shapeAttr);
                        shapeAttr.attrs.dataKey = shapeAttr.attrs.dataKey.filter(item => item.rowId !== wetBindingRow);
                        shapeAttr.attrs.dataKey.push({ ...desc, rowId: wetBindingRow });
                        setWetBindingRow(null);
                    } else {
                        shapeAttr.attrs.dataKey = [desc];
                    }
                    props.onChange({
                        ...dragShape
                    }, true)
                    setshowParamBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    )
    // Comment translated to English.
    const filteredParamsOptions = showParamsBox === 1
        ? (paramsDevFilter
            ? paramsList.filter((opt) => opt && String(opt.devId || '') === String(paramsDevFilter))
            : paramsList)
        : [];
    const paramsDevFilterOptions = showParamsBox === 1
        ? devList.map((d) => ({
            value: splitToken(String(d.value || ''), '&', 0),
            label: d.label,
        }))
        : [];
    attrList.push(
        <div className="layui-layer" key={shapeId + '0006'} id="chooseParams" ref={(node) => { dialogRefs.current.chooseParams = node; }} style={getDialogStyle('chooseParams', showParamsBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseParams', e)}>{t('auto.k0498')}</div>
            <ul className="layui-nav">
                {ShowParasIndex === 0 &&
                    <>
                        <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowParasIndex(0)}>{t('auto.k0499')}</li>
                        <li className="layui-nav-item" onClick={() => setShowParasIndex(1)}>{t('auto.k0500')}</li>
                    </>
                }
                {ShowParasIndex === 1 &&
                    <>
                        <li className="layui-nav-item" onClick={() => setShowParasIndex(0)}>{t('auto.k0499')}</li>
                        <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowParasIndex(1)}>{t('auto.k0501')}</li>
                    </>
                }
            </ul>
            {showParamsBox === 1 && ShowParasIndex === 0 && <div className="layui-layer-content">
                <div style={{ marginBottom: 8 }}>
                    <label>{t('auto.k0491')}</label>
                    <Select
                        showSearch
                        allowClear
                        style={{ width: '100%' }}
                        placeholder={t('auto.k0513')}
                        value={paramsDevFilter || undefined}
                        onChange={(val) => setParamsDevFilter(val ? String(val) : '')}
                        filterOption={filterOption}
                        options={paramsDevFilterOptions}
                    />
                </div>
                <div>
                    <label>{t('auto.k0496')}</label>
                    <Select
                        mode="multiple"
                        showSearch
                        style={{
                            width: '100%',
                        }}
                        placeholder={t('auto.k0512')}
                        value={Array.isArray(params) ? params : []}
                        onChange={onParamsOptionChange}
                        onSearch={onParamsOptionSearch}
                        filterOption={filterOption}
                        options={filteredParamsOptions}
                    />
                </div>
            </div>
            }
            {showParamsBox === 1 && ShowParasIndex === 1 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0497')}</label>
                    <Select
                        mode="multiple"
                        showSearch
                        style={{
                            width: '100%',
                        }}
                        placeholder={t('auto.k0512')}
                        value={Array.isArray(cusparams) ? cusparams : []}
                        onChange={onCusParamsOptionChange}
                        onSearch={onCusParamsOptionSearch}
                        filterOption={filterOption}
                        options={cusparamsList}
                    />
                </div>
            </div>
            }
            <span className="layui-layer-setwin" onClick={() => setshowParamsBox(0)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    let desc = [];
                    if (ShowParasIndex === 0) {
                        params.forEach(element => {
                            console.log(element)
                            // \u5b89\u5168\u89e3\u6790：\u9632\u6b62\u8bbe\u5907\u540d/\u70b9\u4f4d\u540d\u4e2d\u5305\u542b\u5206\u9694\u7b26\u5bfc\u81f4\u5d29\u6e83
                            try {
                                if (!element || typeof element !== 'string') return;

                                // \u6309\u6700\u540e\u4e00\u4e2a | \u5206\u5272 src
                                const lastPipeIndex = element.lastIndexOf('|');
                                if (lastPipeIndex === -1) return;
                                const src = element.substring(lastPipeIndex + 1);
                                const beforeSrc = element.substring(0, lastPipeIndex);

                                // \u6309\u7b2c\u4e00\u4e2a & \u5206\u5272 devkey
                                const firstAmpIndex = beforeSrc.indexOf('&');
                                if (firstAmpIndex === -1) return;
                                const devkey = beforeSrc.substring(0, firstAmpIndex);
                                const afterDevkey = beforeSrc.substring(firstAmpIndex + 1);

                                // \u6309\u6700\u540e\u4e00\u4e2a ~ \u5206\u5272 type \u548c cmdtype（\u56e0\u4e3a name \u53ef\u80fd\u5305\u542b /）
                                const lastTildeIndex = afterDevkey.lastIndexOf('~');
                                if (lastTildeIndex === -1) return;
                                const beforeType = afterDevkey.substring(0, lastTildeIndex);
                                const afterType = afterDevkey.substring(lastTildeIndex + 1);

                                // \u6309\u7b2c\u4e00\u4e2a / \u5206\u5272 dev \u548c name（\u5047\u8bbe dev \u4e0d\u542b /，name \u53ef\u80fd\u542b /）
                                const firstSlashIndex = beforeType.indexOf('/');
                                if (firstSlashIndex === -1) return;
                                const dev = beforeType.substring(0, firstSlashIndex);
                                const name = beforeType.substring(firstSlashIndex + 1);

                                // \u6309\u7b2c\u4e00\u4e2a % \u5206\u5272 type \u548c cmdtype
                                const firstPercentIndex = afterType.indexOf('%');
                                if (firstPercentIndex === -1) return;
                                const type = afterType.substring(0, firstPercentIndex);
                                const cmdtype = afterType.substring(firstPercentIndex + 1);

                                desc.push({ devkey, dev, name, type, cmdtype, src, sourceHost: dataSourceHost });
                            } catch (err) {
                                console.error('\u89e3\u6790\u53c2\u6570\u5931\u8d25:', element, err);
                            }
                        });
                    } else {
                        cusparams.forEach(element => {
                            // \u5b89\u5168\u89e3\u6790：\u6309\u7b2c\u4e00\u4e2a & \u5206\u5272，\u5141\u8bb8 name \u5305\u542b &
                            try {
                                if (!element || typeof element !== 'string') return;
                                const firstAmpIndex = element.indexOf('&');
                                if (firstAmpIndex === -1) return;
                                const paramskey = element.substring(0, firstAmpIndex);
                                const name = element.substring(firstAmpIndex + 1);
                                desc.push({ paramskey, name, sourceHost: dataSourceHost });
                            } catch (err) {
                                console.error('\u89e3\u6790\u81ea\u5b9a\u4e49\u53c2\u6570\u5931\u8d25:', element, err);
                            }
                        });
                    }

                    setparamData(JSON.stringify(desc));
                    shapeAttr.attrs.dataKey = desc;
                    props.onChange({
                        ...dragShape
                    }, true)
                    setshowParamsBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    )
    // Comment translated to English.
    attrList.push(
        <div className="layui-layer" key={shapeId + '0008'} id="choosePage" ref={(node) => { dialogRefs.current.choosePage = node; }} style={getDialogStyle('choosePage', showPagesBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('choosePage', e)}>{t('auto.k0502')}</div>
            <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0503')}</label>
                    <Select
                        mode="multiple"
                        style={{
                            width: '100%',
                        }}
                        placeholder={t('auto.k0512')}
                        defaultValue={pages}
                        onChange={onPagesOptionChange}
                        onSearch={onPagesOptionSearch}
                        options={pagesList}
                    />
                </div>
            </div>
            <span className="layui-layer-setwin" onClick={() => setshowPagesBox(0)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    let desc = [];
                    pages.forEach(element => {
                        // \u5b89\u5168\u89e3\u6790：\u6309\u7b2c\u4e00\u4e2a - \u5206\u5272，\u5141\u8bb8 name \u5305\u542b -
                        try {
                            if (!element || typeof element !== 'string') return;
                            const firstDashIndex = element.indexOf('-');
                            if (firstDashIndex === -1) return;
                            const pagekey = element.substring(0, firstDashIndex);
                            const name = element.substring(firstDashIndex + 1);
                            desc.push({ pagekey, name });
                        } catch (err) {
                            console.error('\u89e3\u6790\u9875\u9762\u5931\u8d25:', element, err);
                        }
                    });
                    setparamData(JSON.stringify(desc));
                    shapeAttr.attrs.dataKey = desc;
                    props.onChange({
                        ...dragShape
                    }, true)
                    setshowPagesBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    )
    // Comment translated to English.
    attrList.push(
        <div className="layui-layer" key={shapeId + '0009'} id="chooseEvents" ref={(node) => { dialogRefs.current.chooseEvents = node; }} style={getDialogStyle('chooseEvents', showEventsBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseEvents', e)}>{t('auto.k0504')}</div>
            <ul className="layui-nav">
                {ShowEventIndex === 0 &&
                    <>
                        <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowEventIndex(0)}>{t('auto.k0505')}</li>
                        <li className="layui-nav-item" onClick={() => setShowEventIndex(1)}>{t('auto.k0506')}</li>
                    </>
                }
                {ShowEventIndex === 1 &&
                    <>
                        <li className="layui-nav-item" onClick={() => setShowEventIndex(0)}>{t('auto.k0505')}</li>
                        <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowEventIndex(1)}>{t('auto.k0506')}</li>
                    </>
                }
            </ul>
            {ShowEventIndex === 0 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0491')}</label>
                    <Select
                        mode="multiple"
                        style={{
                            width: '100%',
                        }}
                        placeholder={t('auto.k0512')}
                        defaultValue={devevents}
                        onChange={onDevEventsOptionChange}
                        onSearch={onDevEventsOptionSearch}
                        options={devList}
                    />
                </div>
            </div>
            }
            {ShowEventIndex === 1 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0507')}</label>
                    <Select
                        mode="multiple"
                        style={{
                            width: '100%',
                        }}
                        placeholder={t('auto.k0512')}
                        defaultValue={events}
                        onChange={onEventsOptionChange}
                        onSearch={onEventsOptionSearch}
                        options={eventsList}
                    />
                </div>
            </div>
            }
            <span className="layui-layer-setwin" onClick={() => setshowEventsBox(0)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    let desc = [];
                    if (ShowEventIndex === 0) {
                        devevents.forEach(element => {
                            // \u5b89\u5168\u89e3\u6790：deveventskey & type / src
                            try {
                                if (!element || typeof element !== 'string') return;
                                const firstAmpIndex = element.indexOf('&');
                                if (firstAmpIndex === -1) return;
                                const deveventskey = element.substring(0, firstAmpIndex);
                                const afterAmp = element.substring(firstAmpIndex + 1);

                                const firstSlashIndex = afterAmp.indexOf('/');
                                if (firstSlashIndex === -1) return;
                                const type = afterAmp.substring(0, firstSlashIndex);
                                const src = afterAmp.substring(firstSlashIndex + 1);

                                desc.push({ deveventskey, type, src });
                            } catch (err) {
                                console.error('\u89e3\u6790\u8bbe\u5907\u4e8b\u4ef6\u5931\u8d25:', element, err);
                            }
                        })
                    } else {
                        events.forEach(element => {
                            // \u5b89\u5168\u89e3\u6790：eventsdevname & eventskey / name ~ eventsdevkey % src
                            // \u683c\u5f0f：eventsdevname & eventskey / name ~ ? % eventsdevkey % src
                            try {
                                if (!element || typeof element !== 'string') return;

                                // \u6309\u6700\u540e\u4e00\u4e2a % \u5206\u5272 src
                                const lastPercentIndex = element.lastIndexOf('%');
                                if (lastPercentIndex === -1) return;
                                const src = element.substring(lastPercentIndex + 1);
                                const beforeSrc = element.substring(0, lastPercentIndex);

                                // Split eventsdevkey by the last ~ delimiter before %src
                                const lastTildeIndex = beforeSrc.lastIndexOf('~');
                                if (lastTildeIndex === -1) return;
                                const eventsdevkey = beforeSrc.substring(lastTildeIndex + 1);
                                const beforeEventsdevkey = beforeSrc.substring(0, lastTildeIndex);

                                // Split eventsdevname by the first & delimiter
                                const firstAmpIndex = beforeEventsdevkey.indexOf('&');
                                if (firstAmpIndex === -1) return;
                                const eventsdevname = beforeEventsdevkey.substring(0, firstAmpIndex);
                                const afterAmp = beforeEventsdevkey.substring(firstAmpIndex + 1);

                                // Split eventskey and AlarmName by the first / delimiter
                                const firstSlashIndex = afterAmp.indexOf('/');
                                if (firstSlashIndex === -1) return;
                                const eventskey = afterAmp.substring(0, firstSlashIndex);
                                const name = afterAmp.substring(firstSlashIndex + 1);

                                desc.push({ eventsdevname, eventskey, name, eventsdevkey, src });
                            } catch (err) {
                                console.error('\u89e3\u6790\u4e8b\u4ef6\u5931\u8d25:', element, err);
                            }
                        });
                    }
                    // console.log(desc)
                    setparamData(JSON.stringify(desc));
                    shapeAttr.attrs.dataKey = desc;
                    props.onChange({
                        ...dragShape
                    }, true)
                    setshowEventsBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    )
    // Comment translated to English.
    attrList.push(
        <div className="layui-layer" key={shapeId + '0004'} id="chooseImg" ref={(node) => { dialogRefs.current.chooseImg = node; }} style={getDialogStyle('chooseImg', showImgBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseImg', e)}>{t('auto.k0508')}</div>
            <ul className="layui-nav">
                {ShowImagesIndex === 0 &&
                    <>
                        <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowImagesIndex(0)}>{t('auto.k0509')}</li>
                        <li className="layui-nav-item" onClick={() => setShowImagesIndex(1)}>{t('auto.k0510')}</li>
                    </>
                }
                {ShowImagesIndex === 1 &&
                    <>
                        <li className="layui-nav-item" onClick={() => setShowImagesIndex(0)}>{t('auto.k0509')}</li>
                        <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowImagesIndex(1)}>{t('auto.k0510')}</li>
                    </>
                }

            </ul>
            {ShowImagesIndex === 0 && <div className="layui-layer-content selImgBoxWrap" onMouseLeave={() => { setHoverPreviewImg(null); setHoverPreviewKey(''); }}>
                <div className="selImgBox">
                    {
                        MyImages.map((imgs, n) => {
                            let unikey = shapeId + '0004' + n;
                            return (<img
                                src={imgs.img}
                                key={unikey}
                                data-attrcode="image"
                                data-attrwhere="myImage"
                                onMouseEnter={() => { setHoverPreviewImg(imgs.img); setHoverPreviewKey(unikey); }}
                                onClick={(e) => setimgChange(imgs.img, e)}
                                alt={imgs.img}
                                style={hoverPreviewKey === unikey ? { border: '2px solid red' } : undefined}
                            />)
                        })
                    }
                </div>
                <div className="selImgPreview">
                    {hoverPreviewImg ? <img src={hoverPreviewImg} alt="preview" /> : <span>{t('chart.imagePreviewHint')}</span>}
                </div>
            </div>}
            {ShowImagesIndex === 1 && <div className="layui-layer-content selImgBoxWrap" onMouseLeave={() => setHoverPreviewImg(null)}>
                <div className="selImgBox">
                    {
                        DefImages.map((imgs, n) => {
                            let unikey = shapeId + '0004' + n;
                            return (<img
                                src={imgs.img}
                                key={unikey}
                                data-attrcode="image"
                                data-attrwhere="myImage"
                                onMouseEnter={() => setHoverPreviewImg(imgs.img)}
                                onClick={(e) => setimgChange(imgs.img, e)}
                                alt={imgs.img}
                            />)
                        })
                    }
                </div>
                <div className="selImgPreview">
                    {hoverPreviewImg ? <img src={hoverPreviewImg} alt="preview" /> : <span>{t('chart.imagePreviewHint')}</span>}
                </div>
            </div>}
            <span className="layui-layer-setwin" onClick={() => { setshowImgBox(0); setimgUrlId(0); }}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    setshowImgBox(0);
                    setimgUrlId(0);
                    sethandleImgWhere('');
                    sethandleImgCode('');
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    )
    // Comment translated to English.
    attrList.push(
        <div className="layui-layer" key={shapeId + '0007'} id="chooseGifImg" ref={(node) => { dialogRefs.current.chooseGifImg = node; }} style={getDialogStyle('chooseGifImg', showGifImgBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseGifImg', e)}>{t('auto.k0511')}</div>
            <div className="layui-layer-content selImgBoxWrap" onMouseLeave={() => setHoverPreviewImg(null)}>
                <div className="selImgBox">
                    {
                        MyImages.map((imgs, n) => {
                            let unikey = shapeId + '0007' + n;
                            return (<img
                                src={imgs.img}
                                key={unikey}
                                data-attrcode="image"
                                data-attrwhere="myImage"
                                onMouseEnter={() => setHoverPreviewImg(imgs.img)}
                                onClick={(e) => dispatch({ type: "patch", formData: { val: imgs.img, name: "statusSelectColor", id: imgUrlId } })}
                                alt={imgs.img}
                            />)
                        })
                    }
                </div>
                <div className="selImgPreview">
                    {hoverPreviewImg ? <img src={hoverPreviewImg} alt="preview" /> : <span>{t('chart.imagePreview')}</span>}
                </div>
            </div>
            <span className="layui-layer-setwin" onClick={() => { setshowGifImgBox(0); setimgUrlId(0); }}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    setshowGifImgBox(0);
                    setimgUrlId(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    )

    const dataGroupIndex = isDataTextShape(dragShape) ? shapeAttr.attrs.moduleAttr.findIndex(group =>
        group.attrGroupContent.some(control => control.attrCode === 'dataKey' && control.attrType === 'hardwareInputNew')) : -1;
    const appearanceGroupIndex = isTextBoxShape(dragShape) && Array.isArray(shapeAttr.attrs.moduleAttr)
        ? shapeAttr.attrs.moduleAttr.findIndex(group => Array.isArray(group.attrGroupContent) &&
            group.attrGroupContent.some(control => control.attrCode === 'fontSize' && control.attrWhere === 'description')) : -1;
    const firstSectionKeys = [dataGroupIndex, appearanceGroupIndex].filter(index => index >= 0).map(index => `${shapeId}-${index}`);
    return <AttributeSections firstSectionKeys={firstSectionKeys}>{attrList}</AttributeSections>;
})
export default ElementAttr;

