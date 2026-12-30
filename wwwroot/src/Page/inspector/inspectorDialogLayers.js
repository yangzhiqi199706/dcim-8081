import React from 'react';
import Close from '@mui/icons-material/Close';
import { Button, Select } from 'antd';
import { t } from '../../i18n';
import GeometryInput from '../GeometryInput';
import DataDetailsEditor from '../DataDetailsEditor';
import { normalizeDetailConfig, validateDetailConfig } from '../dataDetails';
import { hasCommandPassword, prepareCommandPassword } from '../commandPassword';
import {
    MAX_MODAL_HEIGHT,
    MAX_MODAL_WIDTH,
    MIN_MODAL_HEIGHT,
    MIN_MODAL_WIDTH,
    PAGE_SWITCH_MODE_MODAL,
    PAGE_SWITCH_MODE_NEW_TAB,
    PAGE_SWITCH_MODE_REPLACE,
    buildWeblinkEventEntry,
} from '../pageNavigation';
import { ConnectionSettings } from '../ConnectionNotice';
import { monitorsDevice } from '../deviceConnection';
import { initializeWetRows } from '../wetRows';
import {
    resolveCustomMultiParamBindingFromOption,
    resolveDevEventBindingFromOption,
    resolveDeviceBindingFromOption,
    resolveEventBindingFromOption,
    resolveMultiParamBindingFromOption,
    resolveOrderBindingFromOption,
    resolvePageBindingFromOption,
    resolveSingleParamBindingFromOption,
} from '../inspectorBindingOptions';

export function buildGeometryAndConnectionItems({
    batchDraft,
    dragShape,
    shapeId,
    shapeAttr,
    firstChildNode,
    x,
    y,
    scaleX,
    scaleY,
    rotation,
    onChange,
}) {
    const items = [];
    if (monitorsDevice(shapeAttr) && (!firstChildNode || firstChildNode.className !== 'thermalMap')) {
        items.push(<div className="attrTitle" key={shapeId + '-connection'}>{t('connection.title')}</div>);
        items.push(<ConnectionSettings key={shapeId + '-connection-settings'} shape={dragShape} change={onChange} />);
    }
    if (batchDraft) return items;
    items.push(<div className="attrTitle" key={shapeId + '000'}>{t('auto.k0484')}</div>);
    items.push(<div className="attrBox" key={shapeId + '001'}>
        <label>{t('auto.k0485')}</label>
        <GeometryInput type="number" value={x} onChange={(e) => {
            const nextNum = parseFloat(e.target.value);
            if (!Number.isFinite(nextNum)) return;
            onChange({
                ...dragShape,
                x: nextNum
            });
        }} />
    </div>);
    items.push(<div className="attrBox" key={shapeId + '002'}>
        <label>{t('auto.k0486')}</label>
        <GeometryInput type="number" value={y} onChange={(e) => {
            const nextNum = parseFloat(e.target.value);
            if (!Number.isFinite(nextNum)) return;
            onChange({
                ...dragShape,
                y: nextNum
            });
        }} />
    </div>);
    items.push(<div className="attrBox" key={shapeId + '003'}>
        <label>{t('auto.k0487')}</label>
        <GeometryInput value={scaleX} onChange={(e) => {
            const nextNum = parseFloat(e.target.value);
            if (!Number.isFinite(nextNum) || nextNum === 0) return;
            onChange({
                ...dragShape,
                scaleX: nextNum
            });
        }} />
    </div>);
    items.push(<div className="attrBox" key={shapeId + '004'}>
        <label>{t('auto.k0488')}</label>
        <GeometryInput value={scaleY} onChange={(e) => {
            const nextNum = parseFloat(e.target.value);
            if (!Number.isFinite(nextNum) || nextNum === 0) return;
            onChange({
                ...dragShape,
                scaleY: nextNum
            });
        }} />
    </div>);
    items.push(<div className="attrBox" key={shapeId + '005'}>
        <label>{t('auto.k0489')}</label>
        <GeometryInput value={rotation} onChange={(e) => {
            // Rotate around the element's own visual center so changing rotation keeps (cx, cy) invariant.
            const newRot = parseFloat(e.target.value) || 0;
            const oldRot = parseFloat(dragShape.rotation) || 0;
            const grpAttrs = (dragShape.moduleJson && dragShape.moduleJson.children && dragShape.moduleJson.children[0] && dragShape.moduleJson.children[0].attrs) || {};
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
            const cos0 = Math.cos(rad0);
            const sin0 = Math.sin(rad0);
            const cos1 = Math.cos(rad1);
            const sin1 = Math.sin(rad1);
            const dx = (aw / 2) * (cos0 - cos1) - (ah / 2) * (sin0 - sin1);
            const dy = (aw / 2) * (sin0 - sin1) + (ah / 2) * (cos0 - cos1);
            onChange({
                ...dragShape,
                rotation: newRot,
                x: (Number(dragShape.x) || 0) + dx,
                y: (Number(dragShape.y) || 0) + dy,
            });
        }} />
    </div>);
    return items;
}

export function buildClickActionDialogLayer(ctx) {
    const {
        shapeId,
        dragShape,
        latestDragShapeRef,
        bindingMapsRef,
        dialogRefs,
        getDialogStyle,
        handleDialogMouseDown,
        showClickBox,
        setshowClickBox,
        clickType,
        onClickOptionChange,
        detailConfig,
        setDetailConfig,
        sourceHost,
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
        filterOption,
        pageSwitchMode,
        setPageSwitchMode,
        pageModalWidth,
        setPageModalWidth,
        pageModalHeight,
        setPageModalHeight,
        setclickDesc,
        onChange,
    } = ctx;

    return (
        <div className={`layui-layer${clickType === 'dataDetails' ? ' data-details-config-dialog' : ''}`} key={shapeId + '0002'} id="chooseClick" ref={(node) => { dialogRefs.current.chooseClick = node; }} style={getDialogStyle('chooseClick', showClickBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseClick', e)}>{t('auto.k0477')}</div>
            <div className="layui-layer-content">
                <div className="attrBox">
                    <label>{t('auto.k0478')}</label>
                    <Select
                        value={clickType}
                        onChange={onClickOptionChange}
                        options={[
                            { value: 'order', label: t('auto.k0423') },
                            { value: 'link', label: t('auto.k0401') },
                            { value: 'weblink', label: t('auto.k0424') },
                            { value: 'backPage', label: t('pageSwitch.backPage') },
                            { value: 'newlink', label: t('auto.k0425') },
                            { value: 'videoChannel', label: t('auto.k0426') },
                            { value: 'dataDetails', label: t('dataDetails.title') },
                            { value: 'None', label: t('auto.k0427') },
                        ]}
                    />
                </div>
                {showClickBox === 1 && clickType === 'dataDetails' && <>
                    <DataDetailsEditor value={detailConfig} onChange={setDetailConfig} sourceHost={sourceHost} />
                    {validateDetailConfig(detailConfig) && <div className="data-details-config-error" role="status">{t(validateDetailConfig(detailConfig))}</div>}
                </>}
                {clickType === 'order' && <><div className="attrBox">
                    <label>{t('auto.k0479')}</label>
                    <Select
                        mode="multiple"
                        style={{ width: '100%' }}
                        placeholder={t('auto.k0512')}
                        value={command}
                        onChange={onCommandOptionChange}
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
                    <Select
                        mode="multiple"
                        style={{ width: '100%' }}
                        placeholder={t('auto.k0512')}
                        value={Array.isArray(videoChannel) ? videoChannel : (videoChannel ? [videoChannel] : [])}
                        onChange={ondataVideoOptionChange}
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
                    <div className="attrBox" key="00325">
                        <label>{t('auto.k0482')}</label>
                        <Select
                            value={savePagePname}
                            showSearch
                            placeholder={t('auto.k0513')}
                            optionFilterProp="children"
                            onChange={onLinkOptionChange}
                            filterOption={filterOption}
                            options={savePagePidSel}
                        />
                    </div>
                    <div className="attrBox" key="00326">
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
                        <div className="attrBox" key="00327">
                            <label>{t('pageSwitch.modalWidth')}</label>
                            <input
                                type="number"
                                min={MIN_MODAL_WIDTH}
                                max={MAX_MODAL_WIDTH}
                                value={pageModalWidth}
                                onChange={(e) => setPageModalWidth(e.target.value)}
                            />
                        </div>
                        <div className="attrBox" key="00328">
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
                    <div className="attrBox" key="00329">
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
                        setCommandPasswordSaving(true);
                        setCommandPasswordError('');
                        try {
                            commandPassword = await prepareCommandPassword(commandPasswordDraft, dragShape.commandPassword, commandPasswordCleared);
                        } catch (error) {
                            if (request === commandPasswordSaveRef.current) {
                                setCommandPasswordError(t(error.message === 'commandPassword.tooLong' ? error.message : 'commandPassword.saveFailed'));
                            }
                            return;
                        } finally {
                            if (request === commandPasswordSaveRef.current) {
                                commandPasswordBusyRef.current = false;
                                setCommandPasswordSaving(false);
                            }
                        }
                        if (request !== commandPasswordSaveRef.current) return;
                    }
                    const desc = [];
                    if (clickType === 'dataDetails') {
                        if (validateDetailConfig(detailConfig)) return;
                        desc.push({ dataDetails: normalizeDetailConfig(detailConfig) });
                    }
                    if (clickType === 'order') {
                        command.forEach(element => {
                            const resolvedOrder = resolveOrderBindingFromOption(element, bindingMapsRef.current);
                            if (resolvedOrder) {
                                desc.push(resolvedOrder);
                            }
                        });
                    }
                    if (clickType === 'link') {
                        desc.push({ link: eleLink });
                    }
                    if (clickType === 'weblink') {
                        desc.push(buildWeblinkEventEntry({
                            weblink: savePagePid,
                            openMode: pageSwitchMode,
                            modalWidth: pageModalWidth,
                            modalHeight: pageModalHeight,
                        }));
                    }
                    if (clickType === 'backPage') {
                        desc.push({ backPage: true });
                    }
                    if (clickType === 'newlink') {
                        desc.push({ newlink: neweleLink });
                    }
                    if (clickType === 'videoChannel') {
                        const channels = Array.isArray(videoChannel) ? videoChannel : (videoChannel ? [videoChannel] : []);
                        channels.forEach(element => {
                            desc.push({ videoChannel: element });
                        });
                    }
                    const baseShape = latestDragShapeRef.current || dragShape;
                    if (clickType === 'None') {
                        onChange({
                            ...baseShape,
                            commandPassword: null,
                            clickEvnt: ''
                        }, true);
                        setclickDesc('');
                    } else {
                        onChange({
                            ...baseShape,
                            commandPassword: clickType === 'order' ? commandPassword : null,
                            clickEvnt: desc
                        }, true);
                        setclickDesc(JSON.stringify(desc));
                    }
                    setCommandPasswordDraft('');
                    setshowClickBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>
    );
}

export function buildBindingAndImageDialogLayers(ctx) {
    const {
        shapeId,
        dragShape,
        shapeAttr,
        bindingMapsRef,
        dialogRefs,
        getDialogStyle,
        handleDialogMouseDown,
        sourceHost,
        filterOption,
        splitToken,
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
        onChange,
    } = ctx;

    const filteredParamsOptions = showParamsBox === 1
        ? (paramsDevFilter
            ? paramsList.filter((opt) => opt && String(opt.devId || '') === String(paramsDevFilter))
            : paramsList)
        : [];
    const paramsDevFilterOptions = showParamsBox === 1
        ? devList.map((d) => ({
            value: (d && d.meta && d.meta.key) ? String(d.meta.key) : splitToken(String((d && d.value) || ''), '&', 0),
            label: d.label,
        }))
        : [];

    return [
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
                    const desc = resolveDeviceBindingFromOption(paramDevId, bindingMapsRef.current, sourceHost);
                    if (!desc || !desc.key) {
                        setshowDevBox(0);
                        return;
                    }
                    setparamData(JSON.stringify(desc));
                    shapeAttr.attrs.dataKey = [desc];
                    onChange({ ...dragShape }, true);
                    setshowDevBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>,

        <div className="layui-layer" key={shapeId + '0003'} id="chooseParam" ref={(node) => { dialogRefs.current.chooseParam = node; }} style={getDialogStyle('chooseParam', showParamBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseParam', e)}>{t('auto.k0492')}</div>
            <ul className="layui-nav">
                {ShowParaIndex === 0 && <>
                    <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowParaIndex(0)}>{t('auto.k0493')}</li>
                    <li className="layui-nav-item" onClick={() => setShowParaIndex(1)}>{t('auto.k0494')}</li>
                </>}
                {ShowParaIndex === 1 && <>
                    <li className="layui-nav-item" onClick={() => setShowParaIndex(0)}>{t('auto.k0493')}</li>
                    <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowParaIndex(1)}>{t('auto.k0495')}</li>
                </>}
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
                        filterOption={filterOption}
                        options={paramList}
                    />
                </div>
            </div>}
            {ShowParaIndex === 1 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0497')}</label>
                    <Select
                        showSearch
                        value={cusparam}
                        placeholder={t('auto.k0513')}
                        optionFilterProp="children"
                        onChange={onCusParamOptionChange}
                        filterOption={filterOption}
                        options={cusparamList}
                    />
                </div>
            </div>}
            <span className="layui-layer-setwin" onClick={() => { setshowParamBox(0); setWetBindingRow(null); }}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    let desc;
                    if ((ShowParaIndex === 0 && (!paramDevId || !param)) || (ShowParaIndex !== 0 && !cusparam)) return;
                    if (ShowParaIndex === 0) {
                        desc = resolveSingleParamBindingFromOption(paramDevId, param, bindingMapsRef.current, sourceHost);
                        if (!desc) return;
                    } else {
                        desc = {
                            parkey: cusparam,
                            sourceHost
                        };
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
                    onChange({ ...dragShape }, true);
                    setshowParamBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>,

        <div className="layui-layer" key={shapeId + '0006'} id="chooseParams" ref={(node) => { dialogRefs.current.chooseParams = node; }} style={getDialogStyle('chooseParams', showParamsBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseParams', e)}>{t('auto.k0498')}</div>
            <ul className="layui-nav">
                {ShowParasIndex === 0 && <>
                    <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowParasIndex(0)}>{t('auto.k0499')}</li>
                    <li className="layui-nav-item" onClick={() => setShowParasIndex(1)}>{t('auto.k0500')}</li>
                </>}
                {ShowParasIndex === 1 && <>
                    <li className="layui-nav-item" onClick={() => setShowParasIndex(0)}>{t('auto.k0499')}</li>
                    <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowParasIndex(1)}>{t('auto.k0501')}</li>
                </>}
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
                        style={{ width: '100%' }}
                        placeholder={t('auto.k0512')}
                        value={Array.isArray(params) ? params : []}
                        onChange={onParamsOptionChange}
                        filterOption={filterOption}
                        options={filteredParamsOptions}
                    />
                </div>
            </div>}
            {showParamsBox === 1 && ShowParasIndex === 1 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0497')}</label>
                    <Select
                        mode="multiple"
                        showSearch
                        style={{ width: '100%' }}
                        placeholder={t('auto.k0512')}
                        value={Array.isArray(cusparams) ? cusparams : []}
                        onChange={onCusParamsOptionChange}
                        filterOption={filterOption}
                        options={cusparamsList}
                    />
                </div>
            </div>}
            <span className="layui-layer-setwin" onClick={() => setshowParamsBox(0)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    const desc = [];
                    if (ShowParasIndex === 0) {
                        params.forEach(element => {
                            try {
                                const resolved = resolveMultiParamBindingFromOption(element, bindingMapsRef.current, sourceHost);
                                if (resolved) desc.push(resolved);
                            } catch (err) {
                                console.error('Failed to resolve device parameter binding:', element, err);
                            }
                        });
                    } else {
                        cusparams.forEach(element => {
                            try {
                                const resolved = resolveCustomMultiParamBindingFromOption(element, bindingMapsRef.current, sourceHost);
                                if (resolved) desc.push(resolved);
                            } catch (err) {
                                console.error('Failed to resolve custom parameter binding:', element, err);
                            }
                        });
                    }
                    setparamData(JSON.stringify(desc));
                    shapeAttr.attrs.dataKey = desc;
                    onChange({ ...dragShape }, true);
                    setshowParamsBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>,

        <div className="layui-layer" key={shapeId + '0008'} id="choosePage" ref={(node) => { dialogRefs.current.choosePage = node; }} style={getDialogStyle('choosePage', showPagesBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('choosePage', e)}>{t('auto.k0502')}</div>
            <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0503')}</label>
                    <Select
                        mode="multiple"
                        style={{ width: '100%' }}
                        placeholder={t('auto.k0512')}
                        defaultValue={pages}
                        onChange={onPagesOptionChange}
                        options={pagesList}
                    />
                </div>
            </div>
            <span className="layui-layer-setwin" onClick={() => setshowPagesBox(0)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    const desc = [];
                    pages.forEach(element => {
                        try {
                            const resolved = resolvePageBindingFromOption(element, bindingMapsRef.current);
                            if (resolved) desc.push(resolved);
                        } catch (err) {
                            console.error('Failed to resolve page binding:', element, err);
                        }
                    });
                    setparamData(JSON.stringify(desc));
                    shapeAttr.attrs.dataKey = desc;
                    onChange({ ...dragShape }, true);
                    setshowPagesBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>,

        <div className="layui-layer" key={shapeId + '0009'} id="chooseEvents" ref={(node) => { dialogRefs.current.chooseEvents = node; }} style={getDialogStyle('chooseEvents', showEventsBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseEvents', e)}>{t('auto.k0504')}</div>
            <ul className="layui-nav">
                {ShowEventIndex === 0 && <>
                    <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowEventIndex(0)}>{t('auto.k0505')}</li>
                    <li className="layui-nav-item" onClick={() => setShowEventIndex(1)}>{t('auto.k0506')}</li>
                </>}
                {ShowEventIndex === 1 && <>
                    <li className="layui-nav-item" onClick={() => setShowEventIndex(0)}>{t('auto.k0505')}</li>
                    <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowEventIndex(1)}>{t('auto.k0506')}</li>
                </>}
            </ul>
            {ShowEventIndex === 0 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0491')}</label>
                    <Select
                        mode="multiple"
                        style={{ width: '100%' }}
                        placeholder={t('auto.k0512')}
                        defaultValue={devevents}
                        onChange={onDevEventsOptionChange}
                        options={devList}
                    />
                </div>
            </div>}
            {ShowEventIndex === 1 && <div className="layui-layer-content">
                <div>
                    <label>{t('auto.k0507')}</label>
                    <Select
                        mode="multiple"
                        style={{ width: '100%' }}
                        placeholder={t('auto.k0512')}
                        defaultValue={events}
                        onChange={onEventsOptionChange}
                        options={eventsList}
                    />
                </div>
            </div>}
            <span className="layui-layer-setwin" onClick={() => setshowEventsBox(0)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button type="primary" onClick={async () => {
                    const desc = [];
                    if (ShowEventIndex === 0) {
                        devevents.forEach(element => {
                            try {
                                const resolved = resolveDevEventBindingFromOption(element, bindingMapsRef.current);
                                if (resolved) desc.push(resolved);
                            } catch (err) {
                                console.error('Failed to resolve device event binding:', element, err);
                            }
                        });
                    } else {
                        events.forEach(element => {
                            try {
                                const resolved = resolveEventBindingFromOption(element, bindingMapsRef.current);
                                if (resolved) desc.push(resolved);
                            } catch (err) {
                                console.error('Failed to resolve alarm event binding:', element, err);
                            }
                        });
                    }
                    setparamData(JSON.stringify(desc));
                    shapeAttr.attrs.dataKey = desc;
                    onChange({ ...dragShape }, true);
                    setshowEventsBox(0);
                }}>{t('auto.k0483')}</Button>
            </div>
        </div>,

        <div className="layui-layer" key={shapeId + '0004'} id="chooseImg" ref={(node) => { dialogRefs.current.chooseImg = node; }} style={getDialogStyle('chooseImg', showImgBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseImg', e)}>{t('auto.k0508')}</div>
            <ul className="layui-nav">
                {ShowImagesIndex === 0 && <>
                    <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowImagesIndex(0)}>{t('auto.k0509')}</li>
                    <li className="layui-nav-item" onClick={() => setShowImagesIndex(1)}>{t('auto.k0510')}</li>
                </>}
                {ShowImagesIndex === 1 && <>
                    <li className="layui-nav-item" onClick={() => setShowImagesIndex(0)}>{t('auto.k0509')}</li>
                    <li className="layui-nav-item layui-nav-itemcheck" onClick={() => setShowImagesIndex(1)}>{t('auto.k0510')}</li>
                </>}
            </ul>
            {ShowImagesIndex === 0 && <div className="layui-layer-content selImgBoxWrap" onMouseLeave={() => { setHoverPreviewImg(null); setHoverPreviewKey(''); }}>
                <div className="selImgBox">
                    {MyImages.map((imgs, n) => {
                        const unikey = shapeId + '0004' + n;
                        return (<img
                            src={imgs.img}
                            key={unikey}
                            data-attrcode="image"
                            data-attrwhere="myImage"
                            onMouseEnter={() => { setHoverPreviewImg(imgs.img); setHoverPreviewKey(unikey); }}
                            onClick={(e) => setimgChange(imgs.img, e)}
                            alt={imgs.img}
                            style={hoverPreviewKey === unikey ? { border: '2px solid red' } : undefined}
                        />);
                    })}
                </div>
                <div className="selImgPreview">
                    {hoverPreviewImg ? <img src={hoverPreviewImg} alt="preview" /> : <span>{t('chart.imagePreviewHint')}</span>}
                </div>
            </div>}
            {ShowImagesIndex === 1 && <div className="layui-layer-content selImgBoxWrap" onMouseLeave={() => setHoverPreviewImg(null)}>
                <div className="selImgBox">
                    {DefImages.map((imgs, n) => {
                        const unikey = shapeId + '0004' + n;
                        return (<img
                            src={imgs.img}
                            key={unikey}
                            data-attrcode="image"
                            data-attrwhere="myImage"
                            onMouseEnter={() => setHoverPreviewImg(imgs.img)}
                            onClick={(e) => setimgChange(imgs.img, e)}
                            alt={imgs.img}
                        />);
                    })}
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
        </div>,

        <div className="layui-layer" key={shapeId + '0007'} id="chooseGifImg" ref={(node) => { dialogRefs.current.chooseGifImg = node; }} style={getDialogStyle('chooseGifImg', showGifImgBox === 1)}>
            <div className="layui-layer-title" onMouseDown={(e) => handleDialogMouseDown('chooseGifImg', e)}>{t('auto.k0511')}</div>
            <div className="layui-layer-content selImgBoxWrap" onMouseLeave={() => setHoverPreviewImg(null)}>
                <div className="selImgBox">
                    {MyImages.map((imgs, n) => {
                        const unikey = shapeId + '0007' + n;
                        return (<img
                            src={imgs.img}
                            key={unikey}
                            data-attrcode="image"
                            data-attrwhere="myImage"
                            onMouseEnter={() => setHoverPreviewImg(imgs.img)}
                            onClick={() => dispatch({ type: 'patch', formData: { val: imgs.img, name: 'statusSelectColor', id: imgUrlId } })}
                            alt={imgs.img}
                        />);
                    })}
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
        </div>,
    ];
}
