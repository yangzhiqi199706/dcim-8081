import React from 'react';
import { t } from '../../i18n';
import { BubbleBindings } from '../BubbleEditor';
import { isBubble } from '../bubble';

export function appendStandardModuleAttrField(attrList, {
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
    onChange,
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
}) {
    if (a.attrType === 'infoCardSwitch') {
        const enabled = shapeAttr.attrs.infoCardEnabled === true || shapeAttr.attrs.infoCardEnabled === '2';
        attrList.push(<div className="attrBox data-text-info-card-control" key={unikey}>
            <label>{t('dataText.infoCard')}</label>
            <button type="button" role="switch" aria-label={t('dataText.infoCard')} aria-checked={enabled}
                className="data-text-info-card-switch" onClick={() => onChange({
                    ...dragShape,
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
        </div>);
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
                <option value={t('auto.k0011')}>{t('auto.k0011')}</option>
                <option value={t('auto.k0231')}>{t('auto.k0231')}</option>
                <option value={t('auto.k0232')}>{t('auto.k0232')}</option>
                <option value={t('auto.k0233')}>{t('auto.k0233')}</option>
            </select>
        </div>);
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
                <option value="slide">{t('auto.k0430')}</option>
                <option value="fade">{t('auto.k0431')}</option>
                <option value="cube">{t('auto.k0432')}</option>
                <option value="coverflow">{t('auto.k0433')}</option>
                <option value="flip">{t('auto.k0434')}</option>
            </select>
        </div>);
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
                <option value="hour">{t('auto.k0435')}</option>
                <option value="day">{t('auto.k0436')}</option>
                <option value="month">{t('auto.k0437')}</option>
            </select>
        </div>);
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
                <option value="normal">{t('auto.k0438')}</option>
                <option value="bold">{t('auto.k0439')}</option>
                <option value="italic normal">{t('auto.k0440')}</option>
                <option value="italic bold">{t('auto.k0613')}</option>
            </select>
        </div>);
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
                <option value="center">{t('auto.k0614')}</option>
                <option value="left">{t('auto.k0615')}</option>
                <option value="right">{t('auto.k0616')}</option>
            </select>
        </div>);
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
                <option value="middle">{t('auto.k0617')}</option>
                <option value="top">{t('auto.k0618')}</option>
                <option value="bottom">{t('auto.k0619')}</option>
            </select>
        </div>);
    }
    if (a.attrType === 'number') {
        if (a.attrCode === 'width' || a.attrCode === 'height') {
            attrList.push(<div className="attrBox" key={unikey}>
                <label>{a.attrName}</label>
                <div style={{ display: 'inline-block' }}>
                    <input style={{ width: 'calc(50% - 9px)', display: 'inline-block' }}
                        type="number"
                        step="0.1"
                        defaultValue={val.attrs[a.attrCode]}
                        onChange={handleValChange}
                        data-attrcode={a.attrCode}
                        data-attrtype={a.attrType}
                        data-attrwhere={a.attrWhere} />
                    <span style={{ margin: '0 5px', display: 'inline-block' }}>*</span>
                    <input style={{ width: 'calc(50% - 9px)', display: 'inline-block' }} value={a.attrCode === 'width' ? parseFloat(scaleX).toFixed(2) : parseFloat(scaleY).toFixed(2)} disabled />
                    <div style={{ marginTop: '5px' }}>
                        <span style={{ marginRight: '5px', display: 'inline-block' }}>=</span>
                        <input style={{ width: 'calc(100% - 17px)', display: 'inline-block' }} value={a.attrCode === 'width' ? (val.attrs[a.attrCode] * parseFloat(scaleX).toFixed(2)).toFixed(2) : (val.attrs[a.attrCode] * parseFloat(scaleY).toFixed(2)).toFixed(2)} disabled />
                    </div>
                </div>
            </div>);
        } else {
            attrList.push(<div className="attrBox" key={unikey}>
                <label>{a.attrName}</label>
                <input
                    type="number"
                    step="0.1"
                    defaultValue={val.attrs[a.attrCode]}
                    onChange={handleValChange}
                    data-attrcode={a.attrCode}
                    data-attrtype={a.attrType}
                    data-attrwhere={a.attrWhere} />
            </div>);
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
        </div>);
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
        </div>);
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
                <option value="1">y/m/d h:m:s</option>
                <option value="2">y-m-d h:m:s</option>
                <option value="3">y/m/d</option>
                <option value="4">y-m-d</option>
                <option value="5">h:m:s</option>
            </select>
        </div>);
    }
    if (a.attrType === 'image') {
        const previewSrc = a.attrCode === 'alarmImage'
            ? (imgalarmUrl ? imgalarmUrl : val.attrs[a.attrCode])
            : (imgUrl ? imgUrl : val.attrs[a.attrCode]);
        attrList.push(<div className="attrBox" key={unikey}>
            <label>{a.attrName}</label>
            <img src={previewSrc}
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
        </div>);
    }
    if (a.attrType === 'hardwareInputNew') {
        if (a.attrCode === 'dataDevKey' && !hoverSensor) {
            attrList.push(<div className="attrBox" key={unikey}>
                <label>{a.attrName}</label>
                <textarea className="attrTextarea" autoComplete="off" id="defDevKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowDevBox(1)}>{t('auto.k0448')}</button>
            </div>);
        }
        if (a.attrCode === 'dataKey') {
            attrList.push(<div className="attrBox" key={unikey}>
                <label>{a.attrName}</label>
                <textarea className="attrTextarea" autoComplete="off" id="defDataKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowParamBox(1)}>{t('auto.k0449')}</button>
            </div>);
        }
        if (a.attrCode === 'dataParamsKey') {
            attrList.push(<div className="attrBox" key={unikey}>
                <label>{a.attrName}</label>
                <textarea className="attrTextarea" autoComplete="off" id="defDataParamsKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowParamsBox(1)}>{t('auto.k0450')}</button>
            </div>);
        }
        if (a.attrCode === 'pageKey') {
            attrList.push(<div className="attrBox" key={unikey}>
                <label>{a.attrName}</label>
                <textarea className="attrTextarea" autoComplete="off" id="defPageKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowPagesBox(1)}>{t('auto.k0451')}</button>
            </div>);
        }
        if (a.attrCode === 'eventKey' && isBubble(dragShape)) {
            attrList.push(<BubbleBindings key={unikey + dataSourceHost} value={shapeAttr.attrs.dataKey || []}
                host={dataSourceHost} useSlave={useSlaveId}
                save={dataKey => onChange({
                    ...dragShape,
                    moduleJson: {
                        ...shapeAttr,
                        attrs: { ...shapeAttr.attrs, dataKey }
                    }
                })} />);
        } else if (a.attrCode === 'eventKey') {
            attrList.push(<div className="attrBox" key={unikey}>
                <label>{a.attrName}</label>
                <textarea className="attrTextarea" autoComplete="off" id="defEventsKey" placeholder="" readOnly="readonly" value={paramData || ''}></textarea>
                <button className="attrBtn" data-attrwhere={a.attrWhere} onClick={() => setshowEventsBox(1)}>{t('auto.k0452')}</button>
            </div>);
        }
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
                {formData.map((trone) => {
                    const trunikey = unikey + trone.id;
                    return (<tr key={trunikey}>
                        <td><input type="text" name="conditionNum" style={{ width: '80%' }} defaultValue={trone.conditionNum} onChange={e => dispatch({ type: 'patch', formData: { val: e.target.value, name: 'conditionNum', id: trone.id } })} /></td>
                        <td><input type="text" name="conditionText" style={{ width: '80%' }} defaultValue={trone.conditionText} onChange={e => dispatch({ type: 'patch', formData: { val: e.target.value, name: 'conditionText', id: trone.id } })} /></td>
                        <td><input type="color" name="statusSelectColor" defaultValue={trone.statusSelectColor} onChange={e => dispatch({ type: 'patch', formData: { val: e.target.value, name: 'statusSelectColor', id: trone.id } })} /></td>
                    </tr>);
                })}
            </tbody>
        </table>);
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
                {formData.map((trone) => {
                    const trunikey = unikey + trone.id;
                    return (<tr key={trunikey}>
                        <td><input type="text" name="conditionNum" style={{ width: '80%' }} defaultValue={trone.conditionNum} onChange={e => dispatch({ type: 'patch', formData: { val: e.target.value, name: 'conditionNum', id: trone.id } })} /></td>
                        <td><img src={trone.statusSelectColor} style={{ width: 32, height: 32 }}
                            alt={a.conditionNum}
                            onClick={() => { sethandleImgWhere(''); setshowImgBox(1); setimgUrlId(trone.id); }}
                        /></td>
                    </tr>);
                })}
            </tbody>
        </table>);
    }
    if (a.attrType === 'rotateTableNewNew') {
        attrList.push(<table className="attrTable" key={unikey}>
            <thead>
                <tr>
                    <th colSpan="4">{t('auto.k0459')}</th>
                </tr>
            </thead>
            <tbody>
                {formData.map((trone) => {
                    const trunikey = unikey + trone.id;
                    return (<tr key={trunikey}>
                        <td>{t('auto.k0454')}</td>
                        <td><input type="text" name="conditionNum" style={{ width: '90%' }} defaultValue={trone.conditionNum} onChange={e => dispatch({ type: 'patch', formData: { val: e.target.value, name: 'conditionNum', id: trone.id } })} /></td>
                        <td><img src={trone.statusSelectColor} style={{ width: 32, height: 32 }}
                            alt={a.conditionNum}
                            onClick={() => { setshowGifImgBox(1); setimgUrlId(trone.id); }}
                        /></td>
                    </tr>);
                })}
            </tbody>
        </table>);
    }
    if (a.attrType === 'showSelect') {
        attrList.push(<div className="attrBox" key={unikey}>
            <label>{a.attrName}</label>
            <select
                defaultValue={val.attrs[a.attrCode]}
                onChange={handleValChange}
                data-attrcode={a.attrCode}
                data-attrtype={a.attrType}
                data-attrwhere={a.attrWhere}>
                <option value="1">{t('auto.k0460')}</option>
                <option value="2">{t('auto.k0461')}</option>
            </select>
        </div>);
    }
    if (a.attrType === 'orientSelect') {
        attrList.push(<div className="attrBox" key={unikey}>
            <label>{a.attrName}</label>
            <select
                defaultValue={val.attrs[a.attrCode]}
                onChange={handleValChange}
                data-attrcode={a.attrCode}
                data-attrtype={a.attrType}
                data-attrwhere={a.attrWhere}>
                <option value="vertical">{t('auto.k0462')}</option>
                <option value="horizontal">{t('auto.k0463')}</option>
            </select>
        </div>);
    }
    if (a.attrType === 'alginSelect') {
        attrList.push(<div className="attrBox" key={unikey}>
            <label>{a.attrName}</label>
            <select
                defaultValue={val.attrs[a.attrCode]}
                onChange={handleValChange}
                data-attrcode={a.attrCode}
                data-attrtype={a.attrType}
                data-attrwhere={a.attrWhere}>
                <option value="auto">{t('auto.k0464')}</option>
                <option value="left">{t('auto.k0615')}</option>
                <option value="right">{t('auto.k0616')}</option>
            </select>
        </div>);
    }
    if (a.attrType === 'dataSelect') {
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
        </div>);
    }
    if (a.attrType === 'showYesNoSelect') {
        attrList.push(<div className="attrBox" key={unikey}>
            <label>{a.attrName}</label>
            <select
                defaultValue={val.attrs[a.attrCode]}
                onChange={handleValChange}
                data-attrcode={a.attrCode}
                data-attrtype={a.attrType}
                data-attrwhere={a.attrWhere}>
                <option value="1">{t('auto.k0465')}</option>
                <option value="2">{t('auto.k0466')}</option>
            </select>
        </div>);
    }
    if (a.attrType === 'ropeDirection') {
        attrList.push(<div className="attrBox" key={unikey}>
            <label>{a.attrName}</label>
            <select
                defaultValue={val.attrs[a.attrCode]}
                onChange={handleValChange}
                data-attrcode={a.attrCode}
                data-attrtype={a.attrType}
                data-attrwhere={a.attrWhere}>
                <option value="1">{t('auto.k0467')}</option>
                <option value="2">{t('auto.k0468')}</option>
            </select>
        </div>);
    }
    if (a.attrType === 'dataShowPos') {
        attrList.push(<div className="attrBox" key={unikey}>
            <label>{a.attrName}</label>
            <select
                defaultValue={val.attrs[a.attrCode]}
                onChange={handleValChange}
                data-attrcode={a.attrCode}
                data-attrtype={a.attrType}
                data-attrwhere={a.attrWhere}>
                <option value="1">{t('auto.k0469')}</option>
                <option value="2">{t('auto.k0470')}</option>
                <option value="3">{t('auto.k0471')}</option>
                <option value="4">{t('auto.k0472')}</option>
            </select>
        </div>);
    }
}
