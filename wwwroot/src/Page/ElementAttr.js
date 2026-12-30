import { isArming, armingUrl } from './armingControl';
import { ArmingAppearance } from './ArmingAppearance';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Lock from '@mui/icons-material/Lock';
import PermMedia from '@mui/icons-material/PermMedia';
import debounce from 'lodash.debounce';
import httpsend from '../Assets/httpsend';
import { createLatestDataSourceRequestGuard, normalizeDataSourceHost } from '../Assets/dataSource';
import { resolveI18nToken, t } from '../i18n';
import './CommandPassword.css';
import { AttributeSections, PropertySection } from './PropertySection';
import { ensureDataTextInfoCardControl, isDataTextShape } from './dataTextInfoCard';
import { BubbleStyle } from './BubbleEditor';
import { isBubble, updateBubble } from './bubble';
import { isTextBoxShape } from './textBoxModel';
import { normalizeDetailConfig } from './dataDetails';
import { isBackPageEvent, normalizeWeblinkEvent } from './pageNavigation';
import { fetchMicroModuleVideoChannels } from './MicroModule3D/telemetry';
import {
    createInspectorBindingMaps,
    encodeCustomMultiParamOptionValue,
    encodeDeviceOptionValue,
    encodeEventOptionValue,
    encodeMultiParamOptionValue,
    encodeOrderOptionValue,
    encodePageOptionValue,
    encodeSingleParamOptionValue,
    registerCustomMultiParamOption,
    registerDeviceOption,
    registerEventOption,
    registerMultiParamOption,
    registerOrderOption,
    registerPageOption,
    registerSingleParamOption,
    resolveDeviceBindingFromOption,
    resolvePageBindingFromOption,
    seedInspectorBindingMapsFromShape,
} from './inspectorBindingOptions';
import DepthStyleSwitch from './DepthStyleSwitch';
import { barStylePatch, chartFieldPatch, ensureChartAttributeControls, isDepthBarStyle } from './chartAttributeControls';
import { componentType } from './batchScope';
import { applyBatchGeometry, isBatchGeometryCode, repairAssetKpiLabels } from './batchGeometry';
import {
    BatchAttributes,
    isBatchCommonAttributeEditable,
    applyCommonAttributeToSelection,
    applyHostBindingToSelection,
    getBatchCommonAttributeGroups,
    getBatchHostBindingState,
    getBatchHostDataSourceState,
    isHostBindingEditable,
    parseHostBindingOption,
} from './inspector/batchInspectorAttributes';
import {
    buildParaDataSelect,
    useDraggableInspectorDialogs,
} from './inspector/useDraggableInspectorDialogs';
import { buildSpecializedWidgetInspectorItems } from './inspector/specializedWidgetItems';
import { appendStandardModuleAttrField } from './inspector/moduleAttrFieldItems';
import {
    buildBindingAndImageDialogLayers,
    buildClickActionDialogLayer,
    buildGeometryAndConnectionItems,
} from './inspector/inspectorDialogLayers';

export {
    applyCommonAttributeToSelection,
    applyHostBindingToSelection,
    getBatchCommonAttributeGroups,
    getBatchHostBindingState,
    getBatchHostDataSourceState,
    isHostBindingEditable,
    parseHostBindingOption,
};

const ElementAttr = memo((props) => {
    const useSlaveId = props.useSlaveId === true;
    const splitToken = (text, delimiter, index) => {
        if (typeof text !== 'string') return '';
        const parts = text.split(delimiter);
        return parts[index] !== undefined ? parts[index] : '';
    };

    if (props.MultiSelect) {
        const selection = Array.isArray(props.selectedShapes) ? props.selectedShapes : [];
        const scope = JSON.stringify([props.globalDataSourceHost, props.pageToken,
            selection.map(s=>s && [s.id,s.draggable !== false,componentType(s)])]);
        return <BatchAttributes key={scope} {...props} Editor={ElementAttr} selectedShapes={selection} />;
    }

    const dragShape = props.dragShape ? repairAssetKpiLabels(JSON.parse(JSON.stringify(props.dragShape))) : null;
    if (!dragShape || (dragShape && !dragShape.moduleJson)) {
        return [<div className="attrLocked" key="123456">
            <PermMedia fontSize="large" color="disabled" />
            <div>{t('auto.k0424')}</div>
        </div>];
    }

    if (dragShape.draggable === false) {
        return [<div className="attrLocked" key={dragShape.id}>
            <Lock fontSize="large" color="disabled" />
            <div>{t('auto.k0425')}</div>
        </div>];
    }

    const shapeId = dragShape.id;
    const shapeAttr = dragShape.moduleJson;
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
        newparamDevId = encodeDeviceOptionValue(firstDataKey);
        if (Object.prototype.hasOwnProperty.call(firstDataKey, 'name')) {
            newparam = encodeSingleParamOptionValue(firstDataKey);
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

    const newparams = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'devkey')) {
        safeDataKeys.forEach(element => {
            newparams.push(encodeMultiParamOptionValue(element));
        });
    }
    const newcusparams = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'paramskey')) {
        safeDataKeys.forEach(element => {
            newcusparams.push(encodeCustomMultiParamOptionValue(element));
        });
    }
    const newpages = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'pagekey')) {
        safeDataKeys.forEach(element => {
            newpages.push(encodePageOptionValue(element));
        });
    }
    const newevents = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'eventskey')) {
        safeDataKeys.forEach(element => {
            newevents.push(encodeEventOptionValue(element));
        });
    }
    const newdevevents = [];
    if (firstDataKey && Object.prototype.hasOwnProperty.call(firstDataKey, 'deveventskey')) {
        safeDataKeys.forEach(element => {
            newdevevents.push(encodeDeviceOptionValue({
                key: element.deveventskey,
                type: element.type,
                src: element.src,
            }));
        });
    }
    const newcommand = [];
    let newclicktype = 'order';
    if (dragShape.clickEvnt && dragShape.clickEvnt.length > 0) {
        if (dragShape.clickEvnt[0].hasOwnProperty('devkey')) {
            dragShape.clickEvnt.forEach(element => {
                newcommand.push(encodeOrderOptionValue(element));
            });
            newclicktype = 'order';
        }
        if (dragShape.clickEvnt[0].hasOwnProperty('weblink')) newclicktype = 'weblink';
        if (dragShape.clickEvnt[0].hasOwnProperty('link')) newclicktype = 'link';
        if (dragShape.clickEvnt[0].hasOwnProperty('newlink')) newclicktype = 'newlink';
        if (dragShape.clickEvnt[0].hasOwnProperty('videoChannel')) newclicktype = 'videoChannel';
        if (dragShape.clickEvnt[0].hasOwnProperty('dataDetails')) newclicktype = 'dataDetails';
        if (isBackPageEvent(dragShape.clickEvnt[0])) newclicktype = 'backPage';
    }

    const bindingMapsRef = useRef(null);
    if (!bindingMapsRef.current) {
        bindingMapsRef.current = createInspectorBindingMaps();
    }
    seedInspectorBindingMapsFromShape(bindingMapsRef.current, dragShape);

    const x = dragShape.x;
    const y = dragShape.y;
    const scaleX = dragShape.scaleX || 1;
    const scaleY = dragShape.scaleY || 1;
    const rotation = dragShape.rotation;

    const attrList = [];
    const [devList, setdevList] = useState([]);
    const [paramDevId, setparamDevId] = useState(newparamDevId);
    const [commandList, setcommandList] = useState([]);
    const [videoList, setvideoList] = useState([]);
    const [command, setcommand] = useState(newcommand);
    const [commandPasswordDraft, setCommandPasswordDraft] = useState('');
    const [commandPasswordCleared, setCommandPasswordCleared] = useState(false);
    const [commandPasswordSaving, setCommandPasswordSaving] = useState(false);
    const [commandPasswordError, setCommandPasswordError] = useState('');
    const commandPasswordSaveRef = useRef(0);
    const commandPasswordBusyRef = useRef(false);
    useEffect(() => () => { commandPasswordSaveRef.current += 1; }, []);
    const latestDragShapeRef = useRef(dragShape);
    latestDragShapeRef.current = dragShape;
    const [clickDesc, setclickDesc] = useState(dragShape.clickEvnt ? JSON.stringify(dragShape.clickEvnt) : null);
    const [tipsVal, settipsVal] = useState(dragShape.tipsVal ? dragShape.tipsVal : 1);

    const [paramsList, setparamsList] = useState([]);
    const [paramsDevFilter, setParamsDevFilter] = useState('');
    const [params, setparams] = useState(newparams);
    const [paramList, setparamList] = useState([]);
    const [param, setparam] = useState(newparam);
    const [cusparamList, setcusparamList] = useState([]);
    const [cusparam, setcusparam] = useState(firstDataKey ? firstDataKey.parkey : null);
    const [cusparams, setcusparams] = useState(newcusparams);
    const [cusparamsList, setcusparamsList] = useState([]);
    const [ShowParaIndex, setShowParaIndex] = useState(0);
    const [ShowParasIndex, setShowParasIndex] = useState(0);
    const [pagesList, setpagesList] = useState([]);
    const [pages, setpages] = useState(newpages);
    const [eventsList, seteventsList] = useState([]);
    const [ShowEventIndex, setShowEventIndex] = useState(0);
    const [events, setevents] = useState(newevents);
    const [devevents, setdevevents] = useState(newdevevents);

    const [paramData, setparamData] = useState((shapeAttr.attrs.dataKey && shapeAttr.attrs.dataKey.length > 0) ? JSON.stringify(shapeAttr.attrs.dataKey) : null);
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

    const [showDevBox, setshowDevBox] = useState(0);
    const [showParamBox, setshowParamBox] = useState(0);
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
    const [showParamsBox, setshowParamsBox] = useState(0);
    const [showPagesBox, setshowPagesBox] = useState(0);
    const [showEventsBox, setshowEventsBox] = useState(0);
    const dataSourceRequestGuardRef = useRef(createLatestDataSourceRequestGuard());

    useEffect(() => {
        dataSourceRequestGuardRef.current.invalidate();
    }, [shapeId, initialDataSourceHost, globalDataSourceHost]);

    useEffect(() => () => {
        dataSourceRequestGuardRef.current.invalidate();
    }, []);

    const [showImgBox, setshowImgBox] = useState(0);
    const [showGifImgBox, setshowGifImgBox] = useState(0);
    const [showClickBox, setshowClickBox] = useState(0);
    const [imgUrl, setimgUrl] = useState((shapeAttr.children.length > 0 && shapeAttr.children[0].className === 'Image') ? shapeAttr.children[0].attrs.image : null);
    const [imgalarmUrl, setimgalarmUrl] = useState((shapeAttr.children.length > 0 && shapeAttr.children[0].className === 'Image') ? shapeAttr.children[0].attrs.alarmImage : null);
    const [imgUrlId, setimgUrlId] = useState(0);
    const [MyImages, setMyImages] = useState([]);
    const [DefImages, setDefImages] = useState([]);
    const [ShowImagesIndex, setShowImagesIndex] = useState(0);
    const [hoverPreviewImg, setHoverPreviewImg] = useState(null);
    const [hoverPreviewKey, setHoverPreviewKey] = useState('');

    const {
        dialogRefs,
        handleDialogMouseDown,
        getDialogStyle,
    } = useDraggableInspectorDialogs();

    const [dataSelect, setdataSelect] = useState({
        all: [],
        datadata: [],
        statedata: [],
        alarmdata: []
    });

    const getDeviceSrc = (val, fallback = '1') => {
        if (!useSlaveId) return fallback;
        if (!val || !val.SlaveID) return fallback;
        return val.ServerIP + '@' + val.SlaveID;
    };

    const getDataKeyFirst = () => {
        if (!shapeAttr.attrs.dataKey || shapeAttr.attrs.dataKey.length === 0) return null;
        return shapeAttr.attrs.dataKey[0] || null;
    };

    const getDataSelectOptionsByAttrCode = (attrCode) => {
        if (attrCode === 'datadata') return dataSelect.datadata || [];
        if (attrCode === 'statedata') return dataSelect.statedata || [];
        if (attrCode === 'alarmdata') return dataSelect.alarmdata || [];
        return dataSelect.all || [];
    };

    const [clickType, setclickType] = useState(newclicktype);
    const [detailConfig, setDetailConfig] = useState(() => normalizeDetailConfig(dragShape.clickEvnt && dragShape.clickEvnt[0] && dragShape.clickEvnt[0].dataDetails));
    const [eleLink, seteleLink] = useState((dragShape.clickEvnt && dragShape.clickEvnt.length > 0 && dragShape.clickEvnt[0].hasOwnProperty('link')) ? dragShape.clickEvnt[0].link : null);
    const [neweleLink, setneweleLink] = useState((dragShape.clickEvnt && dragShape.clickEvnt.length > 0 && dragShape.clickEvnt[0].hasOwnProperty('newlink')) ? dragShape.clickEvnt[0].newlink : null);
    const initialWeblinkConfig = normalizeWeblinkEvent(
        dragShape.clickEvnt && dragShape.clickEvnt.length > 0 && dragShape.clickEvnt[0].hasOwnProperty('weblink')
            ? dragShape.clickEvnt[0]
            : null
    );
    const [savePagePidSel, setsavePagePidSel] = useState();
    const [savePagePid, setsavePagePid] = useState(initialWeblinkConfig.weblink || null);
    const [savePagePname, setsavePagePname] = useState();
    const [pageSwitchMode, setPageSwitchMode] = useState(initialWeblinkConfig.openMode);
    const [pageModalWidth, setPageModalWidth] = useState(initialWeblinkConfig.modalWidth);
    const [pageModalHeight, setPageModalHeight] = useState(initialWeblinkConfig.modalHeight);
    const [videoChannel, setvideoChannel] = useState(
        Array.isArray(dragShape.clickEvnt)
            ? dragShape.clickEvnt.map((item) => item && item.videoChannel).filter(Boolean)
            : []
    );

    const paraClassName = shapeAttr.children && shapeAttr.children[0] ? shapeAttr.children[0].className : '';
    const dataKeyFirst = getDataKeyFirst();
    const paraDevKey = dataKeyFirst ? (dataKeyFirst.key || dataKeyFirst.devkey || '') : '';

    useEffect(() => {
        async function getdataSelect() {
            const request = dataSourceRequestGuardRef.current.begin('commandSelect');
            if (paraClassName !== 'paraHtml' || !paraDevKey) {
                setdataSelect(buildParaDataSelect([]));
                return;
            }
            const res = await httpsend.getDataFrom(dataSourceHost, 'GetDeviceCommandListKey', {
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

    useEffect(() => {
        if (showImgBox === 1 || showGifImgBox === 1) {
            getImgData('system');
            getImgData('upload');
        }
    }, [showImgBox, showGifImgBox]);

    useEffect(() => {
        if (showEventsBox === 1) {
            geteventData();
        } else if (!props.batchDraft) {
            getevData();
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showEventsBox, useSlaveId, props.batchDraft]);

    const geteventData = async () => {
        const res = await httpsend.getData('GetEventListKey', { ComboBox: 'all' });
        if (res && Array.isArray(res.data)) {
            const eventsArr = [];
            res.data.forEach((val) => {
                eventsArr.push(registerEventOption(bindingMapsRef.current, {
                    eventsdevname: val.DeviceName,
                    eventskey: val.id,
                    name: val.AlarmName,
                    eventsdevkey: val.DevId,
                    src: getDeviceSrc(val, ''),
                }));
            });
            seteventsList(eventsArr);
        }
    };

    const getImgData = async (type) => {
        try {
            const res = await httpsend.getDataLocal('imgData', { action: type });
            const imgData = [];
            if (res && Array.isArray(res.data)) {
                res.data.forEach(element => {
                    if (!element || typeof element.imgUrl !== 'string') return;
                    imgData.push({ img: element.imgUrl, isani: element.imgUrl.endsWith('.gif') });
                });
            }
            if (type === 'upload') setMyImages(imgData);
            if (type === 'system') setDefImages(imgData);
        } catch (err) {
            if (type === 'upload') setMyImages([]);
            if (type === 'system') setDefImages([]);
        }
    };

    const getParamData = async () => {
        const request = dataSourceRequestGuardRef.current.begin('params');
        const res = await httpsend.getDataFrom(dataSourceHost, 'GetParamListKey', {
            ComboBox: 'all'
        });
        if (!dataSourceRequestGuardRef.current.isCurrent(request)) return;
        const parData = [];
        const parsData = [];
        if (res && Array.isArray(res.data)) {
            res.data.forEach(element => {
                parData.push({
                    label: element.ParamName,
                    value: element.id
                });
                parsData.push(registerCustomMultiParamOption(bindingMapsRef.current, {
                    paramskey: element.id,
                    name: element.ParamName,
                }));
            });
        }
        setcusparamList(parData);
        setcusparamsList(parsData);
    };

    const dealParamArr = (val, revData, paramsArr, revDataType = '') => {
        const rawStr = typeof revData === 'string' ? revData : '';
        if (!rawStr) return true;
        let jsonarr = null;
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
        const devSrc = getDeviceSrc(val, '1');
        Object.keys(jsonarr).forEach((key) => {
            paramsArr.push(registerMultiParamOption(bindingMapsRef.current, {
                devkey: val.id,
                dev: devLabel,
                name: key,
                type: val.LinkMode,
                cmdtype: revDataType,
                src: devSrc,
            }));
        });
        return true;
    };

    const getevData = async () => {
        const request = dataSourceRequestGuardRef.current.begin('devices');
        const res = await httpsend.getDataFrom(dataSourceHost, 'GetDeviceListKey', {
            ComboBox: 'all'
        });
        if (!dataSourceRequestGuardRef.current.isCurrent(request)) return;
        const nextDevList = [];
        if (res && Array.isArray(res.data)) {
            const paramsArr = [];
            const commandArr = [];
            const selectedDevMeta = paramDevId
                ? resolveDeviceBindingFromOption(paramDevId, bindingMapsRef.current, dataSourceHost)
                : null;
            const selectedDevKey = selectedDevMeta ? String(selectedDevMeta.key) : splitToken(String(paramDevId || ''), '&', 0);
            res.data.forEach((val) => {
                const commandData = Array.isArray(val.CommandData) ? val.CommandData : [];
                const lastDataArr = Array.isArray(val.DeviceLastDataArr) ? val.DeviceLastDataArr : [];
                const devSrc = getDeviceSrc(val, '1');
                nextDevList.push(registerDeviceOption(
                    bindingMapsRef.current,
                    {
                        key: val.id,
                        type: val.LinkMode,
                        src: devSrc,
                        label: val.DeviceName,
                    },
                    { param: val.DeviceLastDataArr }
                ));
                if (commandData.length !== 0) {
                    commandData.forEach((cmdItem) => {
                        commandArr.push(registerOrderOption(bindingMapsRef.current, {
                            devkey: val.id,
                            command: cmdItem.value,
                            devname: val.DeviceName,
                            desc: cmdItem.label,
                            src: devSrc,
                        }));
                    });
                }

                if (!val.DeviceLastData) return true;
                if (lastDataArr.length > 0) {
                    lastDataArr.forEach((item) => {
                        if (item) dealParamArr(val, item.data, paramsArr, item.cmdType);
                    });
                } else {
                    dealParamArr(val, val.DeviceLastData, paramsArr);
                }

                if (paramDevId && String(val.id) === selectedDevKey) {
                    const paramArr = [];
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
                            Object.keys(jsonarr2).forEach((keys) => {
                                paramArr.push(registerSingleParamOption(bindingMapsRef.current, {
                                    key: val.id,
                                    name: keys,
                                    type: val.LinkMode,
                                    cmdtype: item.cmdType,
                                    src: devSrc,
                                }));
                            });
                        }
                        return true;
                    });
                    setparamList(paramArr);
                }
                return true;
            });
            const dedupMap = new Map();
            paramsArr.forEach((opt) => {
                if (opt && opt.value && !dedupMap.has(opt.value)) {
                    dedupMap.set(opt.value, opt);
                }
            });
            setparamsList(Array.from(dedupMap.values()));
            setdevList(nextDevList);
            setcommandList(commandArr);
        }
    };

    const getPageListData = async () => {
        let res = null;
        try {
            res = await httpsend.getData('GetDmpageListKey', { ComboBox: '1' });
        } catch (err) {
            setsavePagePidSel([]);
            setpagesList([]);
            return;
        }
        const options = [];
        let pname = '';
        if (res && Array.isArray(res.data)) {
            res.data.forEach((el) => {
                if (savePagePid !== null && savePagePid !== undefined && String(savePagePid) === String(el.id)) pname = el.PageName;
                const firstChildren = Array.isArray(el.children) ? el.children : [];
                const firstop = registerPageOption(bindingMapsRef.current, {
                    pagekey: el.id,
                    name: el.PageName,
                });
                if (firstChildren.length !== 0) {
                    firstChildren.forEach((childEl) => {
                        if (savePagePid !== null && savePagePid !== undefined && String(savePagePid) === String(childEl.id)) pname = childEl.PageName;
                        const secondChildren = Array.isArray(childEl.children) ? childEl.children : [];
                        const secop = registerPageOption(bindingMapsRef.current, {
                            pagekey: childEl.id,
                            name: childEl.PageName,
                        });
                        if (secondChildren.length !== 0) {
                            secondChildren.forEach((grandChildEl) => {
                                if (savePagePid !== null && savePagePid !== undefined && String(savePagePid) === String(grandChildEl.id)) pname = grandChildEl.PageName;
                                const throp = registerPageOption(bindingMapsRef.current, {
                                    pagekey: grandChildEl.id,
                                    name: grandChildEl.PageName,
                                });
                                options.push(throp);
                            });
                        }
                        options.push(secop);
                    });
                }
                options.push(firstop);
            });
        }
        setsavePagePidSel(options);
        setsavePagePname(pname);
        setpagesList(options);
    };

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
            setdevList([]);
            setparamsList([]);
            setcommandList([]);
            setpagesList([]);
            setvideoList([]);
            setcusparamList([]);
            setsavePagePidSel([]);
            setcusparamsList([]);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showDevBox, showParamBox, showParamsBox, showClickBox, showPagesBox, showEventsBox, useSlaveId, dataSourceHost, clickType]);

    const formData = Array.isArray(shapeAttr.attrs.where) ? shapeAttr.attrs.where : [];
    const dispatch = ({formData: edit}) => {
        const where = formData.map(row => row.id === edit.id ? { ...row,[edit.name]:edit.val } : row);
        props.onChange({ ...dragShape,moduleJson:{ ...shapeAttr,attrs:{ ...shapeAttr.attrs,where } } });
    };

    const changeRef = useRef(props.onChange);
    changeRef.current = props.onChange;
    const applyValChange = useCallback(e => {
        const dragShape = latestDragShapeRef.current;
        if (!dragShape || !dragShape.moduleJson) return;
        const shapeAttr = dragShape.moduleJson;
        const { attrcode:code, attrtype:type, attrwhere:where } = e.target.dataset;
        const raw = type === 'sortTopN' && !String(e.target.value).trim() ? '0' : e.target.value;
        if (isBatchGeometryCode(code)) {
            const updated = applyBatchGeometry(dragShape,code,raw);
            if (updated !== dragShape) changeRef.current(updated);
            return;
        }
        const numeric = type === 'number' || type === 'sortTopN';
        if (numeric && (!String(raw).trim() || !Number.isFinite(Number(raw)))) return;
        const children = shapeAttr.children.map(original => {
            const child = { ...original, attrs: { ...original.attrs } };
            if (child.attrs.name !== where) return original;
            if (code === 'chartBarStyle') Object.assign(child.attrs, barStylePatch(child.attrs, raw));
            else Object.assign(child.attrs, chartFieldPatch(child.attrs, code, numeric ? Number(raw) : raw));
            return child;
        });
        changeRef.current({ ...dragShape, moduleJson: { ...shapeAttr, children } });
    }, []);
    const deferValChange = useMemo(() => debounce(applyValChange, 100), [applyValChange, shapeId]);
    useEffect(() => () => deferValChange.cancel(), [deferValChange]);
    const handleValChange = event => {
        // Consecutive chart style and theme selections must each reach the canvas.
        if (props.batchDraft || (event.target.tagName === 'SELECT' && event.target.dataset.attrwhere === 'Echart'
            && ['bar', 'pie', 'gauge', 'waterBall'].includes(shapeAttr.children[0].attrs.cat))) {
            deferValChange.flush();
            applyValChange(event);
        } else {
            deferValChange({ target: { dataset: { ...event.target.dataset }, value: event.target.value } });
        }
    };

    const ondataDevOptionChange = (value) => {
        setparamList([]);
        setparam(null);
        setparamDevId(value);
        const resolvedDev = resolveDeviceBindingFromOption(value, bindingMapsRef.current, dataSourceHost);
        const valueDevId = resolvedDev ? resolvedDev.key : splitToken(value, '&', 0);
        const valueType = resolvedDev ? resolvedDev.type : splitToken(splitToken(value, '&', 1), '/', 0);
        const valueSrc = resolvedDev ? resolvedDev.src : splitToken(value, '/', 1);
        if (devList.length > 0) {
            devList.forEach(val => {
                if (val.value === value && Array.isArray(val.param)) {
                    const paramArr = [];
                    val.param.forEach((item) => {
                        try {
                            const rawData = item && typeof item.data === 'string' ? item.data : '';
                            if (!rawData) return true;
                            let jsonarr = {};
                            try {
                                jsonarr = JSON.parse(rawData);
                            } catch (parseErr) {
                                jsonarr = JSON.parse(rawData.replace(/'/g, '"'));
                            }
                            Object.keys(jsonarr).forEach((keys) => {
                                paramArr.push(registerSingleParamOption(bindingMapsRef.current, {
                                    key: valueDevId,
                                    name: keys,
                                    type: valueType,
                                    cmdtype: item.cmdType,
                                    src: valueSrc,
                                }));
                            });
                        } catch (e) {
                            if (e instanceof SyntaxError) {
                                console.log(t('auto.k0515') + valueDevId + t('auto.k0516') + item.data);
                            }
                        }
                        setparamList(paramArr);
                        return true;
                    });
                }
            });
        }
    };

    const onCommandOptionChange = (value) => { setcommand(value); };
    const onParamOptionChange = (value) => { setparam(value); };
    const onCusParamOptionChange = (value) => { setcusparam(value); };
    const onParamsOptionChange = (value) => { setparams(value); };
    const onCusParamsOptionChange = (value) => { setcusparams(value); };
    const onPagesOptionChange = (value) => { setpages(value); };
    const onDevEventsOptionChange = (value) => { setdevevents(value); };
    const onEventsOptionChange = (value) => { setevents(value); };
    const onLinkOptionChange = (value) => {
        const resolved = resolvePageBindingFromOption(value, bindingMapsRef.current);
        if (resolved) {
            setsavePagePid(resolved.pagekey);
            setsavePagePname(resolved.name);
            return;
        }
        setsavePagePid(String(value || ''));
        setsavePagePname('');
    };
    const ondataVideoOptionChange = (value) => { setvideoChannel(value); };
    const filterOption = (input, option) => String((option && option.label) || '').toLowerCase().includes(String(input || '').toLowerCase());
    const onClickOptionChange = (value) => {
        commandPasswordSaveRef.current += 1;
        commandPasswordBusyRef.current = false;
        setCommandPasswordSaving(false);
        setCommandPasswordError('');
        setclickType(value);
    };

    const [handleImgWhere, sethandleImgWhere] = useState('myImage');
    const [handleImgCode, sethandleImgCode] = useState('image');
    function setimgChange(img) {
        if (handleImgCode === 'alarmImage') {
            setimgalarmUrl(img);
        } else {
            setimgUrl(img);
        }
        const findAttr = dragShape.moduleJson.children.find((v) => v.attrs.name === handleImgWhere);
        if (findAttr) {
            findAttr.attrs[handleImgCode] = img;
            props.onChange({ ...dragShape });
        } else {
            dispatch({ type: 'patch', formData: { val: img, name: 'statusSelectColor', id: imgUrlId } });
        }
    }

    const hoverSensor = shapeAttr.children.find(child => child.className === 'wetHtml' && child.attrs.hoverOnly);
    const firstChildNode = shapeAttr.children && shapeAttr.children[0] ? shapeAttr.children[0] : null;

    attrList.push(...buildSpecializedWidgetInspectorItems({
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
        onOpenWetParamBind: (rowId) => {
            setWetBindingRow(rowId);
            setparam(null);
            setcusparam(null);
            setshowParamBox(1);
        },
    }));

    if (shapeAttr.attrs.moduleAttr) {
        shapeAttr.attrs.moduleAttr.forEach((ats, groupIndex) => {
            const tleunikey = shapeId + '-' + groupIndex;
            attrList.push(<div className="attrTitle" key={tleunikey}>{resolveI18nToken(ats.attrGroupName)}</div>);
            if (!props.batchDraft && isBubble(dragShape) && ats.attrGroupContent.some(item => item.attrCode === 'width')) {
                attrList.push(<BubbleStyle key={shapeId + '-style'} shapes={[dragShape]}
                    apply={patch => props.onChange(updateBubble(dragShape, patch))} />);
            }
            ats.attrGroupContent.forEach((rawAttr, z) => {
                const a = rawAttr && typeof rawAttr.attrName === 'string' && rawAttr.attrName.startsWith('__i18n__.')
                    ? { ...rawAttr, attrName: resolveI18nToken(rawAttr.attrName) }
                    : rawAttr;
                // Quick controls already handle common fields, including compound geometry.
                if (props.batchDraft && (isBatchGeometryCode(a.attrCode) || isBatchCommonAttributeEditable(dragShape,a))) return;
                const val = Array.isArray(shapeAttr.children)
                    ? shapeAttr.children.find((v) => v && v.attrs && v.attrs.name === a.attrWhere)
                    : null;
                if (a.attrWhere !== 'this' && a.attrType !== 'infoCardSwitch' && (!val || !val.attrs)) {
                    return;
                }
                const unikey = shapeId + '-' + groupIndex + '-' + z;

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
                        { value: 'gradientCylinder', label: t('chart.barStyleGradientCylinder') },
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
                            {...(a.attrType === 'chartBarStyleSelect'
                                ? { value: val.attrs.chartBarStyle || 'original' }
                                : { defaultValue: val.attrs[a.attrCode] || defaultChartSelectValue })}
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
                    </div>);
                }
                if (a.attrType === 'chartBarStyleSelect' && val.attrs.chartBarStyle === 'gradientCylinder') {
                    attrList.push(<div className="attrBox" key={unikey + '-color'}>
                        <label>{t('chart.cylinderColor')}</label>
                        <input type="color" defaultValue={val.attrs.cylinderColor || '#3986ff'}
                            onChange={handleValChange} data-attrcode="cylinderColor" data-attrtype="color" data-attrwhere="Echart" />
                    </div>);
                    if (val.attrs.barbackgroundSwitch === '2') {
                        attrList.push(<div className="attrBox" key={unikey + '-track'}>
                            <label>{t('chart.cylinderTrackValue')}</label>
                            <input type="number" min="0" step="any" defaultValue={val.attrs.cylinderTrackValue || 0}
                                onChange={handleValChange} data-attrcode="cylinderTrackValue" data-attrtype="number" data-attrwhere="Echart" />
                        </div>);
                    }
                }
                if (a.attrType === 'chartAnimationSelect' && ['bar', 'pie', 'gauge', 'waterBall'].includes(val.attrs.cat)) {
                    const isBar = val.attrs.cat === 'bar';
                    const enabled = isBar ? isDepthBarStyle(val.attrs.chartBarStyle) : val.attrs.depthStyle === '3d';
                    attrList.push(<DepthStyleSwitch key={unikey + '-depth'} enabled={enabled}
                        onChange={checked => {
                            deferValChange.flush();
                            if (isBar) Object.assign(val.attrs, barStylePatch(val.attrs));
                            else val.attrs.depthStyle = checked ? '3d' : 'flat';
                            props.onChange({ ...dragShape });
                        }} />);
                    if (enabled && val.attrs.cat === 'pie') {
                        attrList.push(<div className="attrBox" key={unikey + '-thickness'}>
                            <label>{t('chart.pieDepth')}</label>
                            <input type="number" min="4" max="60" step="1" aria-label={t('chart.pieDepth')}
                                data-attrcode="pieDepth" data-attrtype="number" data-attrwhere="Echart"
                                defaultValue={val.attrs.pieDepth || 22}
                                onChange={event => {
                                    if (event.target.value && event.target.validity.valid) handleValChange(event);
                                }}
                                onBlur={event => {
                                    const input = event.target;
                                    input.value = Math.max(4, Math.min(60, Math.round(Number(input.value || 22))));
                                    deferValChange.cancel();
                                    if (Number(input.value) !== val.attrs.pieDepth) applyValChange(event);
                                }} />
                        </div>);
                    }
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
                    </div>);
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
                            <option value="desc">{t('auto.k2004')}</option>
                            <option value="asc">{t('auto.k2005')}</option>
                        </select>
                    </div>);
                }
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
                    </div>);
                }

                appendStandardModuleAttrField(attrList, {
                    a,
                    val,
                    unikey,
                    dragShape,
                    shapeAttr,
                    firstChildNode,
                    hoverSensor,
                    scaleX,
                    scaleY,
                    imgUrl,
                    imgalarmUrl,
                    paramData,
                    formData,
                    dataSourceHost,
                    useSlaveId,
                    handleValChange,
                    getDataSelectOptionsByAttrCode,
                    dispatch,
                    onChange: props.onChange,
                    setshowImgBox,
                    setshowGifImgBox,
                    sethandleImgWhere,
                    sethandleImgCode,
                    setimgUrlId,
                    setshowDevBox,
                    setshowParamBox,
                    setshowParamsBox,
                    setshowPagesBox,
                    setshowEventsBox,
                });
            });
        });
    }

    attrList.push(<div className="attrTitle" key={shapeId + '0000'}>{t('auto.k0473')}</div>);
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
    );
    attrList.push(
        <div className="attrBox" key={shapeId + '00010'}>
            <label>{t('auto.k0476')}</label>
            <select
                defaultValue={tipsVal}
                onChange={(e) => {
                    props.onChange({
                        ...dragShape,
                        tipsVal: e.target.value
                    });
                    settipsVal(e.target.value);
                }}>
                <option value="1">{t('auto.k0465')}</option>
                <option value="2">{t('auto.k0466')}</option>
            </select>
        </div>
    );

    const dialogContext = {
        shapeId,
        dragShape,
        shapeAttr,
        latestDragShapeRef,
        bindingMapsRef,
        dialogRefs,
        getDialogStyle,
        handleDialogMouseDown,
        sourceHost: dataSourceHost,
        filterOption,
        splitToken,
        showClickBox,
        setshowClickBox,
        clickType,
        onClickOptionChange,
        detailConfig,
        setDetailConfig,
        command,
        onCommandOptionChange,
        commandList,
        commandPasswordDraft,
        setCommandPasswordDraft,
        commandPasswordCleared,
        setCommandPasswordCleared,
        commandPasswordSaving,
        setCommandPasswordSaving,
        commandPasswordError,
        setCommandPasswordError,
        commandPasswordSaveRef,
        commandPasswordBusyRef,
        videoChannel,
        ondataVideoOptionChange,
        videoList,
        eleLink,
        seteleLink,
        neweleLink,
        setneweleLink,
        savePagePid,
        savePagePname,
        savePagePidSel,
        onLinkOptionChange,
        pageSwitchMode,
        setPageSwitchMode,
        pageModalWidth,
        setPageModalWidth,
        pageModalHeight,
        setPageModalHeight,
        setclickDesc,
        showDevBox,
        setshowDevBox,
        paramDevId,
        ondataDevOptionChange,
        devList,
        showParamBox,
        setshowParamBox,
        ShowParaIndex,
        setShowParaIndex,
        param,
        onParamOptionChange,
        paramList,
        cusparam,
        onCusParamOptionChange,
        cusparamList,
        wetBindingRow,
        setWetBindingRow,
        showParamsBox,
        setshowParamsBox,
        ShowParasIndex,
        setShowParasIndex,
        paramsDevFilter,
        setParamsDevFilter,
        paramsList,
        params,
        onParamsOptionChange,
        cusparams,
        onCusParamsOptionChange,
        cusparamsList,
        showPagesBox,
        setshowPagesBox,
        pages,
        onPagesOptionChange,
        pagesList,
        showEventsBox,
        setshowEventsBox,
        ShowEventIndex,
        setShowEventIndex,
        devevents,
        onDevEventsOptionChange,
        events,
        onEventsOptionChange,
        eventsList,
        showImgBox,
        setshowImgBox,
        ShowImagesIndex,
        setShowImagesIndex,
        MyImages,
        DefImages,
        hoverPreviewImg,
        setHoverPreviewImg,
        hoverPreviewKey,
        setHoverPreviewKey,
        setimgChange,
        setimgUrlId,
        imgUrlId,
        sethandleImgWhere,
        sethandleImgCode,
        showGifImgBox,
        setshowGifImgBox,
        dispatch,
        setparamData,
        onChange: props.onChange,
    };

    attrList.push(buildClickActionDialogLayer(dialogContext));
    attrList.push(...buildGeometryAndConnectionItems({
        batchDraft: props.batchDraft,
        dragShape,
        shapeId,
        shapeAttr,
        firstChildNode,
        x,
        y,
        scaleX,
        scaleY,
        rotation,
        onChange: props.onChange,
    }));
    attrList.push(...buildBindingAndImageDialogLayers(dialogContext));

    const dataGroupIndex = isDataTextShape(dragShape) ? shapeAttr.attrs.moduleAttr.findIndex(group =>
        group.attrGroupContent.some(control => control.attrCode === 'dataKey' && control.attrType === 'hardwareInputNew')) : -1;
    const appearanceGroupIndex = isTextBoxShape(dragShape) && Array.isArray(shapeAttr.attrs.moduleAttr)
        ? shapeAttr.attrs.moduleAttr.findIndex(group => Array.isArray(group.attrGroupContent) &&
            group.attrGroupContent.some(control => control.attrCode === 'fontSize' && control.attrWhere === 'description')) : -1;
    if (isArming(dragShape)) {
        return <>
            <PropertySection title={t('auto.k0473')}>
                <iframe key={shapeId} title={t('arming.name')} src={armingUrl(shapeId, true)}
                    style={{ width: '100%', height: 440, border: 0, display: 'block' }} />
            </PropertySection>
            <PropertySection title={t('arming.appearance')}>
                <ArmingAppearance key={shapeId} shape={dragShape} onChange={props.onChange} />
            </PropertySection>
        </>;
    }
    const firstSectionKeys = [dataGroupIndex, appearanceGroupIndex].filter(index => index >= 0).map(index => `${shapeId}-${index}`);
    return <AttributeSections firstSectionKeys={firstSectionKeys}>{attrList}</AttributeSections>;
});

export default ElementAttr;
