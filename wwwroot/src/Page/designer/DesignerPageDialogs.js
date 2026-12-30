import React from 'react';
import Close from '@mui/icons-material/Close';
import { Button, Cascader, Select, message } from 'antd';
import httpsend from '../../Assets/httpsend';
import { t } from '../../i18n';
import { chosenReplacements } from '../bindingInventory';
import { replaceDeviceAcrossShapes } from '../dataEnhancements';
import setChart from '../SetChart';
import { normalizeStageSize } from './designerGeometryAndSnap';

export default function DesignerPageDialogs({
    showsaveTplBox,
    setshowsaveTplBox,
    saveTplName,
    setsaveTplName,
    savePage,
    showsavePageBox,
    setshowsavePageBox,
    savePageType,
    setsavePageType,
    stageWidth,
    setstageWidth,
    safeStageWidth,
    stageHeight,
    setstageHeight,
    safeStageHeight,
    savePageName,
    setsavePageName,
    savePagePidSel,
    savePagePid,
    setsavePagePid,
    savePageIndex,
    setsavePageIndex,
    savePageLink,
    setsavePageLink,
    onCreatedNewPage,
    isModalOpen,
    setIsModalOpen,
    editModalOpen,
    seteditModalOpen,
    newPage,
    onConfirmSaveCurrentPage,
    isOutOpen,
    setIsOutOpen,
    loginOut,
    resetBox,
    setresetBox,
    resetScopeIdsRef,
    pagedevList,
    deviceChoices,
    setDeviceChoices,
    batchScopeIsCurrent,
    clearBatchDialogs,
    selectedIdRef,
    setDragShape,
    imagesRef,
    setImages,
    pushHistorySnapshot,
    textReplaceBox,
    setTextReplaceBox,
    textReplaceFind,
    setTextReplaceFind,
    textReplaceTo,
    setTextReplaceTo,
    applyTextReplace,
}) {
    return (
        <>
            <div className="layui-layer" id="saveTpl" style={showsaveTplBox === 1 ? { display: 'block' } : { display: 'none' }}>
                <div className="layui-layer-title">{t('auto.k0396')}</div>
                <div className="layui-layer-content">
                    <div>
                        <label>{t('auto.k0397')}</label>
                        <input style={{ width: '167px' }} type="text" onChange={(e) => setsaveTplName(e.target.value)} value={saveTplName} />
                    </div>
                </div>
                <span className="layui-layer-setwin" onClick={() => setshowsaveTplBox(0)}>
                    <Close />
                </span>
                <div className="layui-layer-btn">
                    <Button type="primary" onClick={async () => {
                        const savejson = await savePage('tpl');
                        if (!savejson) return;
                        const res = await httpsend.getDataLocal('saveTpl', { name: saveTplName, tplcon: savejson });
                        if (res && res.code === 100) {
                            message.success(t('auto.k0443'));
                        } else {
                            message.error((res && res.msg) || t('auto.k0444'));
                            return;
                        }
                        setsaveTplName('');
                        setshowsaveTplBox(0);
                    }}>{t('auto.k0202')}</Button>
                </div>
            </div>

            <div className="layui-layer" id="savePage" style={showsavePageBox === 1 ? { display: 'block' } : { display: 'none' }} key={showsavePageBox}>
                <div className="layui-layer-title">{t('auto.k0398')}</div>
                <div className="layui-layer-content">
                    <div>
                        <label>{t('auto.k0399')}</label>
                        <select onChange={(e) => setsavePageType(e.target.value)} defaultValue={savePageType} style={{ width: '167px' }}>
                            <option value="">{t('auto.k0229')}</option>
                            <option value="1">{t('auto.k0400')}</option>
                            <option value="2">{t('auto.k0401')}</option>
                            <option value="3">{t('auto.k0402')}</option>
                        </select>
                    </div>
                    {savePageType === '1' && <div>
                        <label>{t('auto.k0403')}</label>
                        <input style={{ width: '76px' }} type="text" onChange={(e) => setstageWidth(normalizeStageSize(e.target.value, safeStageWidth))} defaultValue={stageWidth} />
                        <span> * </span>
                        <input style={{ width: '76px' }} type="text" onChange={(e) => setstageHeight(normalizeStageSize(e.target.value, safeStageHeight))} defaultValue={stageHeight} />
                    </div>}
                    <div>
                        <label>{t('auto.k0404')}</label>
                        <input style={{ width: '167px' }} type="text" onChange={(e) => setsavePageName(e.target.value)} defaultValue={savePageName} />
                    </div>
                    <div>
                        <label>{t('auto.k0405')}</label>
                        <Cascader options={savePagePidSel} onChange={(val) => setsavePagePid(Array.isArray(val) && val.length ? val[val.length - 1] : undefined)} changeOnSelect style={{ width: '167px' }} />
                    </div>
                    <div>
                        <label>{t('auto.k0406')}</label>
                        <input style={{ width: '167px' }} type="number" onChange={(e) => setsavePageIndex(e.target.value)} defaultValue={savePageIndex} />
                    </div>
                    {savePageType === '3' && <div>
                        <label>{t('auto.k0407')}</label>
                        <input style={{ width: '167px' }} type="text" onChange={(e) => setsavePageLink(e.target.value)} defaultValue={savePageLink} />
                    </div>}
                </div>
                <span className="layui-layer-setwin" onClick={() => setshowsavePageBox(0)}>
                    <Close />
                </span>
                <div className="layui-layer-btn">
                    <Button type="primary" onClick={async () => {
                        if (!savePageType) {
                            message.error(t('auto.k0408'));
                            return;
                        }
                        if (!savePageName) {
                            message.error(t('auto.k0409'));
                            return;
                        }
                        if (!savePagePid) {
                            message.error(t('auto.k0410'));
                            return;
                        }
                        if (!savePageIndex) {
                            message.error(t('auto.k0411'));
                            return;
                        }
                        if (savePageType === '3' && !savePageLink) {
                            message.error(t('auto.k0412'));
                            return;
                        }
                        const savefilename = (new Date().getTime()).toString();
                        const res = await httpsend.getData('CreateDmpageKey', {
                            PageType: savePageType,
                            PageName: savePageName,
                            pid: savePagePid,
                            PageIndex: savePageIndex,
                            ProId: 0,
                            PageTop: -1,
                            PageTxt: savePageType === '3' ? savePageLink : savefilename,
                        });
                        if (res && res.code === 100 && res.data) {
                            await onCreatedNewPage(res.data, savefilename);
                        } else {
                            message.error(t('auto.k0445'));
                        }
                        setshowsavePageBox(0);
                    }}>{t('auto.k0202')}</Button>
                </div>
            </div>

            <div className="layui-layer" style={isModalOpen ? { display: 'block' } : { display: 'none' }}>
                <div className="layui-layer-title">{t('auto.k0218')}</div>
                {!editModalOpen && <div className="layui-layer-content">{t('auto.k0414')}<span style={{ color: '#148cf1', fontSize: 18 }}>{'《' + (savePageName || '') + '》'}</span>{t('auto.k0415')}</div>}
                {editModalOpen && <div className="layui-layer-content">{t('auto.k0416')}<span style={{ color: '#148cf1', fontSize: 18 }}>{'《' + (savePageName || '') + '》'}</span>{t('auto.k0417')}</div>}
                <span className="layui-layer-setwin" onClick={() => {
                    if (editModalOpen) {
                        newPage();
                    }
                    setIsModalOpen(false);
                    seteditModalOpen(false);
                }}>
                    <Close />
                </span>
                <div className="layui-layer-btn">
                    <Button type="primary" onClick={onConfirmSaveCurrentPage}>{t('auto.k0202')}</Button>
                </div>
            </div>

            <div className="layui-layer" style={isOutOpen ? { display: 'block' } : { display: 'none' }}>
                <div className="layui-layer-title">{t('auto.k0218')}</div>
                <div className="layui-layer-content">{t('auto.k0418')}</div>
                <span className="layui-layer-setwin" onClick={() => setIsOutOpen(false)}>
                    <Close />
                </span>
                <div className="layui-layer-btn">
                    <Button type="primary" onClick={async () => {
                        setIsOutOpen(false);
                        loginOut();
                    }}>{t('auto.k0202')}</Button>
                </div>
            </div>

            <div className="layui-layer" style={resetBox ? { display: 'block' } : { display: 'none' }}>
                <div className="layui-layer-title">{t('auto.k0419')}</div>
                <div className="layui-layer-content">
                    {resetBox && <div className="vi-bulk-explain" role="status">
                        {t(resetScopeIdsRef.current ? 'bulk.listedScope' : 'bulk.anyScope')}
                        {' · '}{t('bulkHost.replacements').replace('{count}', String(
                            pagedevList.reduce((sum,row)=>sum+(deviceChoices[row.token] && deviceChoices[row.token]!==row.id ? row.count : 0),0)))}
                    </div>}
                    {pagedevList.length > 0 && pagedevList.map((el) => {
                        return (<div key={el.token} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <label>{t('auto.k0420')}</label>
                            <input value={el.label} title={el.label} readOnly style={{ width: '38%' }} />
                            <label>{t('auto.k0421')}</label>
                            <Select showSearch allowClear optionFilterProp="label" style={{ flex: 1, minWidth: 0 }}
                                placeholder={t(el.pinned ? 'assist.pinned' : el.options.length ? 'auto.k0230' : 'assist.noSnapshot')} options={el.options} disabled={!el.options.length}
                                value={deviceChoices[el.token]}
                                onChange={value => setDeviceChoices(prev => ({ ...prev, [el.token]: value }))} />
                        </div>);
                    })}
                    {pagedevList.length === 0 && <span>{t('auto.k0422')}</span>}
                </div>
                <span className="layui-layer-setwin" onClick={() => {
                    resetScopeIdsRef.current = null;
                    setresetBox(false);
                }}>
                    <Close />
                </span>
                <div className="layui-layer-btn">
                    <Button type="primary" onClick={async () => {
                        if (!batchScopeIsCurrent(resetScopeIdsRef.current)) { clearBatchDialogs(); return; }
                        if (pagedevList.length !== 0) {
                            const scopeIds = resetScopeIdsRef.current;
                            const replacements = chosenReplacements(pagedevList, deviceChoices);
                            const replacedResult = replaceDeviceAcrossShapes(imagesRef.current, replacements, scopeIds);
                            if (!replacedResult.updatedCount) { setresetBox(false); resetScopeIdsRef.current = null; return; }
                            const newimags = replacedResult.shapes;
                            setDragShape(newimags.find(s=>s.id===selectedIdRef.current) || null);
                            setImages(newimags);
                            imagesRef.current = newimags;
                            setChart(JSON.parse(JSON.stringify(imagesRef.current)), null, null);
                            pushHistorySnapshot(imagesRef.current);
                        }
                        resetScopeIdsRef.current = null;
                        setresetBox(false);
                    }}>{t('auto.k0202')}</Button>
                </div>
            </div>

            <div className="layui-layer" style={textReplaceBox ? { display: 'block' } : { display: 'none' }}>
                <div className="layui-layer-title">{t('textReplace.triggerLabel')}</div>
                <div className="layui-layer-content">
                    <div style={{ marginBottom: '10px' }}>
                        <label style={{ display: 'inline-block', width: '80px' }}>{t('textReplace.find')}</label>
                        <input
                            type="text"
                            value={textReplaceFind}
                            onChange={(e) => setTextReplaceFind(e.target.value)}
                            style={{ width: 'calc(100% - 90px)' }}
                            autoFocus
                        />
                    </div>
                    <div>
                        <label style={{ display: 'inline-block', width: '80px' }}>{t('textReplace.replaceTo')}</label>
                        <input
                            type="text"
                            value={textReplaceTo}
                            onChange={(e) => setTextReplaceTo(e.target.value)}
                            style={{ width: 'calc(100% - 90px)' }}
                        />
                    </div>
                </div>
                <span className="layui-layer-setwin" onClick={() => setTextReplaceBox(false)}>
                    <Close />
                </span>
                <div className="layui-layer-btn">
                    <Button type="primary" onClick={() => {
                        if (!textReplaceFind) {
                            message.warning(t('textReplace.mustHaveFind'));
                            return;
                        }
                        const changed = applyTextReplace(textReplaceFind, textReplaceTo);
                        if (changed === 0) {
                            message.warning(t('textReplace.nothingMatched'));
                            return;
                        }
                        message.success(t('textReplace.replacedCount').replace('{count}', String(changed)));
                        setTextReplaceBox(false);
                    }}>{t('auto.k0202')}</Button>
                    <Button onClick={() => setTextReplaceBox(false)}>{t('textReplace.cancel')}</Button>
                </div>
            </div>
        </>
    );
}
