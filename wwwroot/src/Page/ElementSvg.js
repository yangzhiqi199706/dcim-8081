import React, { memo, useState, useEffect } from 'react';
import Close from '@mui/icons-material/Close';
import { Button } from 'antd';
import { t } from '../i18n';
import httpsend from '../Assets/httpsend';
import { normalizeImageAssetSrc } from '../Assets/imageSource';
import { PropertySection } from './PropertySection';
import {
    DEFAULT_CANVAS_TECH_BG,
    isTechCanvasBackground,
    parseCanvasTechBackground,
    serializeCanvasTechBackground,
} from './industrialWidgets';

const ElementSvg = memo((props) => {
    const isTech = value => isTechCanvasBackground(value);
    const isColor = value => typeof value === 'string' && !isTech(value) && value.indexOf('#') > -1;
    const [showImgBox, setshowImgBox] = useState(0);
    const [imgColor, setimgColor] = useState(isColor(props.imgUrl) ? props.imgUrl : '#ffffff');
    const [imgUrl, setimgUrl] = useState(props.imgUrl && !isColor(props.imgUrl) && !isTech(props.imgUrl) ? props.imgUrl : null);
    const [techBg, setTechBg] = useState(() => parseCanvasTechBackground(props.imgUrl) || { ...DEFAULT_CANVAS_TECH_BG });
    const [techModeActive, setTechModeActive] = useState(() => isTech(props.imgUrl));
    const [imageFailed, setImageFailed] = useState(false);
    const [MyImages, setMyImages] = useState([]);

    useEffect(() => {
        let active = true;
        httpsend.getDataLocal('imgData', { action: 'upload' }).then(res => {
            if (active) setMyImages(res && Array.isArray(res.data) ? res.data.map(item => ({ img: item.imgUrl })) : []);
        }).catch(() => { if (active) setMyImages([]); });
        return () => { active = false; };
    }, []);

    useEffect(() => {
        const activeTech = isTech(props.imgUrl);
        setTechModeActive(activeTech);
        if (activeTech) {
            setTechBg(parseCanvasTechBackground(props.imgUrl) || { ...DEFAULT_CANVAS_TECH_BG });
            setimgUrl(null);
        } else {
            setimgUrl(props.imgUrl && !isColor(props.imgUrl) ? props.imgUrl : null);
            if (isColor(props.imgUrl)) setimgColor(props.imgUrl);
        }
    }, [props.imgUrl]);
    useEffect(() => { setImageFailed(false); }, [imgUrl]);

    const useColor = color => {
        setTechModeActive(false);
        setimgColor(color);
        setimgUrl(null);
        props.onChange(color);
    };
    const useTechBg = (nextPatch) => {
        const merged = { ...techBg, ...(nextPatch || {}) };
        setTechBg(merged);
        setTechModeActive(true);
        setimgUrl(null);
        props.onChange(serializeCanvasTechBackground(merged));
    };
    const setimgChange = img => {
        setTechModeActive(false);
        setimgColor('#ffffff');
        setimgUrl(img);
        setImageFailed(false);
        props.onChange(img);
    };
    let imageName = imgUrl ? String(imgUrl).split('/').pop().split('?')[0] : '';
    try { imageName = decodeURIComponent(imageName); } catch (error) { /* Keep the original file name. */ }

    return <>
        <div className="inspector-page-heading"><h2>{t('inspector.canvasSettings')}</h2></div>
        <PropertySection title={t('auto.k0195')}>
            <div className="inspector-segments" role="group" aria-label={t('auto.k0195')}>
                <button type="button" data-background-mode="image" aria-pressed={Boolean(imgUrl)}
                    onClick={() => setshowImgBox(1)}>{t('inspector.backgroundImage')}</button>
                <button type="button" data-background-mode="color" aria-pressed={!imgUrl && !techModeActive}
                    onClick={() => useColor(imgColor)}>{t('inspector.solidBackground')}</button>
                <button type="button" data-background-mode="tech" aria-pressed={techModeActive}
                    onClick={() => useTechBg()}>{t('canvasTechBg.techGrid')}</button>
            </div>
            {techModeActive && (
                <div className="iw-editor-card" style={{ marginTop: 8 }}>
                    <div className="attrBox">
                        <label>{t('canvasTechBg.gradientMode')}</label>
                        <select value={techBg.mode} onChange={(e) => useTechBg({ mode: e.target.value })}>
                            <option value="radial">{t('canvasTechBg.radial')}</option>
                            <option value="linear">{t('canvasTechBg.linear')}</option>
                        </select>
                    </div>
                    <div className="attrBox">
                        <label>{t('canvasTechBg.startColor')}</label>
                        <input type="color" value={techBg.startColor} onChange={(e) => useTechBg({ startColor: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('canvasTechBg.endColor')}</label>
                        <input type="color" value={techBg.endColor} onChange={(e) => useTechBg({ endColor: e.target.value })} />
                    </div>
                    <div className="attrBox">
                        <label>{t('canvasTechBg.gridEnabled')}</label>
                        <select value={techBg.gridEnabled ? '2' : '1'} onChange={(e) => useTechBg({ gridEnabled: e.target.value === '2' })}>
                            <option value="2">{t('auto.k0461')}</option>
                            <option value="1">{t('auto.k0460')}</option>
                        </select>
                    </div>
                    {techBg.gridEnabled && <>
                        <div className="attrBox">
                            <label>{t('canvasTechBg.gridSize')}</label>
                            <input type="number" min="16" max="200" value={techBg.gridSize} onChange={(e) => useTechBg({ gridSize: Number(e.target.value) })} />
                        </div>
                        <div className="attrBox">
                            <label>{t('canvasTechBg.gridColor')}</label>
                            <input type="color" value={techBg.gridColor} onChange={(e) => useTechBg({ gridColor: e.target.value })} />
                        </div>
                    </>}
                </div>
            )}
            <button type="button" className="inspector-background-preview" aria-label={t('inspector.chooseImage')}
                onClick={() => setshowImgBox(1)}>
                {imgUrl && !imageFailed ? <img src={normalizeImageAssetSrc(imgUrl)} alt={imageName} onError={() => setImageFailed(true)} />
                    : <span><span className="inspector-image-placeholder" aria-hidden="true">▧</span>
                        {t(imageFailed ? 'inspector.imageFailed' : 'inspector.noImage')}</span>}
            </button>
            <div className="inspector-background-actions">
                <span title={imgUrl || ''}>{imageName || t('inspector.noImage')}</span>
                <div>
                    <button type="button" className="inspector-accent-button" onClick={() => setshowImgBox(1)}>
                        {t(imgUrl ? 'inspector.replaceImage' : 'inspector.chooseImage')}</button>
                    {imgUrl && <button type="button" data-background-remove onClick={() => useColor(imgColor)}>{t('inspector.removeImage')}</button>}
                </div>
            </div>
            <label className="inspector-color-field"><span>{t('auto.k0196')}</span><div>
                <input type="color" value={imgColor} aria-label={t('auto.k0196')} onChange={event => useColor(event.target.value)} />
                <span>{imgColor.toUpperCase()}</span>
            </div></label>
        </PropertySection>
        <PropertySection title={t('auto.k0197')}>
            <div className="attrBox"><label>{t('auto.k0198')}</label>
                <select aria-label={t('auto.k0198')} value={props.alarmCatch || '1'} onChange={event => props.onSelChange(event.target.value)}>
                    <option value="1">{t('auto.k0199')}</option><option value="2">{t('auto.k0200')}</option>
                </select>
            </div>
        </PropertySection>
        <div className="layui-layer inspector-image-dialog" id="chooseImg" role="dialog" aria-label={t('auto.k0201')}
            style={{ display: showImgBox === 1 ? 'block' : 'none' }} onKeyDown={event => { if (event.key === 'Escape') setshowImgBox(0); }}>
            <div className="layui-layer-title">{t('auto.k0201')}</div>
            <div className="layui-layer-content inspector-image-gallery">
                {MyImages.map((imgs, index) => <button key={index} type="button" title={imgs.img}
                    className={imgUrl === imgs.img ? 'selected' : ''} onClick={() => setimgChange(imgs.img)}>
                    <img src={normalizeImageAssetSrc(imgs.img)} alt={imgs.img} />
                </button>)}
                {MyImages.length === 0 && <div className="inspector-empty">{t('inspector.noAvailableImages')}</div>}
            </div>
            <button type="button" className="layui-layer-setwin" aria-label={t('common.close')} title={t('common.close')}
                onClick={() => setshowImgBox(0)}><Close /></button>
            <div className="layui-layer-btn"><Button type="primary" onClick={() => setshowImgBox(0)}>{t('auto.k0202')}</Button></div>
        </div>
    </>;
});
export default ElementSvg;
