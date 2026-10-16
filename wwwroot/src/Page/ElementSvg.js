import React, { memo, useState, useEffect } from 'react';
import Close from '@mui/icons-material/Close';
import { Button } from 'antd';
import { t } from '../i18n';
import httpsend from '../Assets/httpsend';
import { normalizeImageAssetSrc } from '../Assets/imageSource';
import { PropertySection } from './PropertySection';

const ElementSvg = memo((props) => {
    const isColor = value => typeof value === 'string' && value.indexOf('#') > -1;
    const [showImgBox, setshowImgBox] = useState(0);
    const [imgColor, setimgColor] = useState(isColor(props.imgUrl) ? props.imgUrl : '#ffffff');
    const [imgUrl, setimgUrl] = useState(props.imgUrl && !isColor(props.imgUrl) ? props.imgUrl : null);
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
        setimgUrl(props.imgUrl && !isColor(props.imgUrl) ? props.imgUrl : null);
        if (isColor(props.imgUrl)) setimgColor(props.imgUrl);
    }, [props.imgUrl]);
    useEffect(() => { setImageFailed(false); }, [imgUrl]);

    const useColor = color => {
        setimgColor(color);
        setimgUrl(null);
        props.onChange(color);
    };
    const setimgChange = img => {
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
                <button type="button" data-background-mode="color" aria-pressed={!imgUrl}
                    onClick={() => useColor(imgColor)}>{t('inspector.solidBackground')}</button>
            </div>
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
