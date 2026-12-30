import { armingTemplate } from './armingControl';
import React, { useEffect, useRef, useState } from 'react';
import { nav } from './ItemNav';
import BasicComponents from './Data/BasicComponents';
import ScreenTemplate from './Data/ScreenTemplate';
import httpsend from '../Assets/httpsend';
import { resolveExportDownloadUrl } from '../config/endpoints';
import { localizeDeep, t } from '../i18n';
import { CloseCircleOutlined, FileExclamationOutlined, FileOutlined, FileProtectOutlined } from '@ant-design/icons';
import { StarFilled, StarOutlined } from '@ant-design/icons';
import { Button, Cascader, message, Tree, Upload } from 'antd';
import Close from '@mui/icons-material/Close';
import PaletteComponentRow from './PaletteComponentRow';
import './paletteSearch.css';
import {
    createPaletteItem,
    filterPaletteItems,
    readPaletteFavorites,
    togglePaletteFavorite,
    writePaletteFavorites,
} from './paletteLibrary';
import {
    filterComponentGroups,
    findMatchingPaletteTarget,
    getCategoryPaletteItems,
    isAssetPaletteComponent,
    isBasicPaletteComponent,
    isChartPaletteComponent,
    isComponentPaletteNavId,
    isDoorPaletteComponent,
    isIndustrialPaletteComponent,
    isMonitoringPaletteComponent,
    isWaterBallComponent,
} from './paletteCategories';

export {
    isAssetPaletteComponent,
    isBasicPaletteComponent,
    isChartPaletteComponent,
    isDoorPaletteComponent,
    isIndustrialPaletteComponent,
    isMonitoringPaletteComponent,
    isWaterBallComponent,
};

export const getImageAssetName = (imageUrl) => {
    const pathValue = String(imageUrl || '').split(/[?#]/)[0].replace(/\\/g, '/');
    const fileName = pathValue.split('/').pop() || '';
    try {
        return decodeURIComponent(fileName).replace(/\.[a-z0-9]{1,10}$/i, '').trim();
    } catch (error) {
        return fileName.replace(/\.[a-z0-9]{1,10}$/i, '').trim();
    }
};

function ItemBox(props) {
    const [selectedNav, setSelectedNav] = useState(0);
    const [selectedData, setSelectedData] = useState([]);
    const [paletteQuery, setPaletteQuery] = useState('');
    const palettePanel = useRef(null);
    const paletteInput = useRef(null);
    const [highlightedFavoriteId, setHighlightedFavoriteId] = useState('');
    const [paletteFavorites, setPaletteFavorites] = useState(() => readPaletteFavorites());
    const paletteListRef = useRef(null);
    const lastSyncedShapeIdRef = useRef('');
    const [pagedata, setpagedata] = useState([]);
    const [savePagePidSel, setsavePagePidSel] = useState();

    const [showDelbtn, setshowDelbtn] = useState(0);
    const [showTplDelbtn, setshowTplDelbtn] = useState(0);
    const [hoverPreviewImg, setHoverPreviewImg] = useState('');
    const [hoverPreviewPos, setHoverPreviewPos] = useState({ x: 0, y: 0 });

    const [editPageId, seteditPageId] = useState();
    const [editPageName, seteditPageName] = useState();
    const [editPagePidName, seteditPagePidName] = useState();
    const [editPageIndex, seteditPageIndex] = useState();
    const [editPageType, seteditPageType] = useState();
    const [editPagePid, seteditPagePid] = useState();
    const [editPageLink, seteditPageLink] = useState();
    const [editPageTop, seteditPageTop] = useState('-1');
    const [editPageTxt, seteditPageTxt] = useState();

    const [isdelModalOpen, setIsdelModalOpen] = useState(false);
    const [showeditPageBox, setshoweditPageBox] = useState(false);

    const showingComponentCategory = isComponentPaletteNavId(selectedNav);
    const localizedBasicComponents = React.useMemo(() => localizeDeep(BasicComponents), []);
    const localizedScreenTemplates = React.useMemo(() => localizeDeep(ScreenTemplate), []);
    const componentGroups = React.useMemo(() => showingComponentCategory
        ? nav.filter(entry => isComponentPaletteNavId(entry.id)).map(({ id, title }) => ({
            id, title, items: getCategoryPaletteItems(id, localizedBasicComponents, localizedScreenTemplates),
        })) : [], [showingComponentCategory, localizedBasicComponents, localizedScreenTemplates]);
    const visibleGroups = React.useMemo(() => filterComponentGroups(componentGroups, selectedNav, paletteQuery),
        [componentGroups, selectedNav, paletteQuery]);
    const visiblePaletteData = React.useMemo(() => showingComponentCategory ? [] : filterPaletteItems(selectedData, paletteQuery),
        [showingComponentCategory, selectedData, paletteQuery]);
    const searchLabel = t(showingComponentCategory ? 'paletteSearch.placeholder' : 'itemBox.searchPlaceholder');
    const updateSearch = value => {
        setPaletteQuery(value);
        if (showingComponentCategory) palettePanel.current.scrollTop = 0;
    };
    const exportablePages = pagedata
        .filter((page) => page && page.PageTxt && String(page.PageType) === '1')
        .map((page) => ({
            pageName: page.PageName,
            pageTxt: page.PageTxt,
            pageIndex: page.PageIndex,
        }));
    const imgDataRequestIdRef = useRef(0);

    useEffect(() => {
        writePaletteFavorites(paletteFavorites);
    }, [paletteFavorites]);

    useEffect(() => {
        if (selectedNav === 8) setSelectedData(paletteFavorites);
    }, [paletteFavorites, selectedNav]);

    // Auto-jump left component palette to the matching category and component when a canvas element is selected.
    const selectedShape = props.selectedShape || null;
    const selectedShapeId = selectedShape && selectedShape.id ? String(selectedShape.id) : '';
    useEffect(() => {
        if (!selectedShapeId) {
            lastSyncedShapeIdRef.current = '';
            setHighlightedFavoriteId('');
            return;
        }
        if (lastSyncedShapeIdRef.current === selectedShapeId) {
            return;
        }
        lastSyncedShapeIdRef.current = selectedShapeId;
        const match = findMatchingPaletteTarget(selectedShape, localizedBasicComponents, localizedScreenTemplates);
        if (!match) {
            setHighlightedFavoriteId('');
            return;
        }
        imgDataRequestIdRef.current += 1;
        setSelectedNav(match.navId);
        setPaletteQuery('');
        setHoverPreviewImg('');
        setHighlightedFavoriteId(match.favoriteId || '');
    }, [selectedShapeId, selectedShape, localizedBasicComponents, localizedScreenTemplates]);

    useEffect(() => {
        if (!highlightedFavoriteId || !showingComponentCategory) return undefined;
        const rafId = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
            ? window.requestAnimationFrame(() => {
                const container = paletteListRef.current;
                if (!container) return;
                const rows = container.querySelectorAll('[data-palette-id]');
                for (let i = 0; i < rows.length; i += 1) {
                    if (rows[i].getAttribute('data-palette-id') === highlightedFavoriteId) {
                        if (typeof rows[i].scrollIntoView === 'function') {
                            rows[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                        }
                        break;
                    }
                }
            })
            : null;
        return () => {
            if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
                window.cancelAnimationFrame(rafId);
            }
        };
    }, [highlightedFavoriteId, selectedNav, showingComponentCategory, selectedShapeId]);

    const setPaletteData = (items, source) => {
        setSelectedData((Array.isArray(items) ? items : []).map((item) => createPaletteItem(item, source)));
    };

    const isPaletteFavorite = (item) => paletteFavorites.some((favorite) => favorite && favorite.favoriteId === item.favoriteId);

    const toggleFavorite = (item) => {
        setPaletteFavorites((current) => togglePaletteFavorite(current, item));
    };

    const removeFavorite = (favoriteId) => {
        if (!favoriteId) return;
        setPaletteFavorites((current) => current.filter((favorite) => favorite.favoriteId !== favoriteId));
    };

    const normalizePageTxt = (val) => String(val || '')
        .replace(/\\/g, '/')
        .split('/')
        .pop()
        .replace(/\.txt$/i, '')
        .trim();

    const duplicateMsgHints = ['\u5df2\u5b58\u5728', 'already exists', 'duplicate', '\u91cd\u590d'];
    const isDuplicateCreateError = (res) => {
        if (!res || res.code === 100) return false;
        const msg = String((res.msg || '')).toLowerCase();
        return duplicateMsgHints.some((hint) => msg.includes(hint.toLowerCase()));
    };

    const collectExistingPages = (items, collector) => {
        if (!Array.isArray(items)) return;
        items.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            collector(item);
            if (Array.isArray(item.children) && item.children.length > 0) {
                collectExistingPages(item.children, collector);
            }
        });
    };

    const parseDragModuleFromAlt = (altText) => {
        if (typeof altText !== 'string' || !altText.trim()) return null;
        try {
            return JSON.parse(altText);
        } catch (e) {
            return null;
        }
    };

    useEffect(() => {
        if (selectedNav === 0) getImgData('page');
    }, []);

    useEffect(() => {
        if (props.isChanged !== '0' && selectedNav === 0) getImgData('page');
    }, [props.isChanged]);

    useEffect(() => {
        if (showeditPageBox && editPageId) {
            setTimeout(async function () {
                let res = await httpsend.getData('GetDmpageListKey', { ComboBox: '1' });
                let options = [{
                    value: '0',
                    label: t('itemBox.topLevelPage')
                }];

                if (res && Array.isArray(res.data)) {
                    res.data.forEach((el) => {
                        const firstChildren = Array.isArray(el.children) ? el.children : [];
                        let firstop = {
                            value: el.id,
                            label: el.PageName
                        };

                        if (firstChildren.length !== 0) {
                            firstop.children = [];
                            firstChildren.forEach((y) => {
                                const secondChildren = Array.isArray(y.children) ? y.children : [];
                                let secop = {
                                    value: y.id,
                                    label: y.PageName
                                };
                                if (secondChildren.length !== 0) {
                                    secop.children = [];
                                    secondChildren.forEach((m) => {
                                        let throp = {
                                            value: m.id,
                                            label: m.PageName
                                        };
                                        secop.children.push(throp);
                                    });
                                }
                                firstop.children.push(secop);
                            });
                        }
                        options.push(firstop);
                    });
                }

                setsavePagePidSel(options);

                if (editPageId) {
                    let conres = await httpsend.getData('GetDmpageDetailKey', { id: editPageId });
                    if (conres && conres.data) {
                        seteditPageName(conres.data.PageName || '');
                        seteditPageIndex(parseInt(conres.data.PageIndex, 10) || 0);
                        seteditPageType(String(conres.data.PageType || ''));
                        seteditPagePid(conres.data.pid);
                        if (String(conres.data.PageType) === '3') {
                            seteditPageLink(conres.data.PageTxt || '');
                        }
                        seteditPageTop(conres.data.PageTop !== undefined && conres.data.PageTop !== null ? conres.data.PageTop.toString() : '-1');
                    }
                }
            });
        }
    }, [showeditPageBox, editPageId]);

    const changeSelectedNav = (id) => {
        imgDataRequestIdRef.current += 1;
        setHoverPreviewImg('');
        setSelectedNav(id);
        setPaletteQuery('');
        if (isComponentPaletteNavId(id)) {
            palettePanel.current.scrollTop = 0;
            return;
        }
        switch (id) {
            case 4:
                getImgData('tpl');
                break;
            case 5:
                getImgData('system');
                break;
            case 6:
                getImgData('upload');
                break;
            case 7:
                getImgData('master-control');
                break;
            case 0:
                getImgData('page');
                break;
            case 8:
                setSelectedData(paletteFavorites);
                break;
            default:
                break;
        }
    };

    const previewPaletteImage = (event, item) => {
        const rect = event.currentTarget.getBoundingClientRect();
        setHoverPreviewImg(item.iconBase64);
        setHoverPreviewPos({
            x: Math.max(8, Math.min(rect.right + 16, window.innerWidth - 240)),
            y: Math.max(8, Math.min(rect.top, window.innerHeight - 240)),
        });
    };

    const getImgData = async (type) => {
        const reqId = ++imgDataRequestIdRef.current;
        let imgData = [];
        let pageDataLocal = [];

        if (type === 'page') {
            let res = await httpsend.getData('GetDmpageListKey', { ComboBox: 'all' });
            if (reqId !== imgDataRequestIdRef.current) return;
            if (res && Array.isArray(res.data)) {
                res.data.forEach((element) => {
                    const pageType = element && element.PageType !== undefined && element.PageType !== null ? element.PageType.toString() : '';
                    const pageTop = element && element.PageTop !== undefined && element.PageTop !== null ? element.PageTop.toString() : '';
                    const pageIndex = element && element.PageIndex !== undefined && element.PageIndex !== null ? element.PageIndex.toString() : '';
                    const elementChildren = Array.isArray(element.children) ? element.children : [];
                    let zuP = pageType === '1' ? <FileProtectOutlined /> : (pageType === '2' ? <FileOutlined /> : <FileExclamationOutlined />);
                    let indexP = pageTop === '1' ? t('itemBox.homeTag') : '';
                    let pagei = pageIndex.length === 1 ? `00${pageIndex}` : (pageIndex.length === 2 ? `0${pageIndex}` : pageIndex);

                    let dataone = {
                        ...element,
                        key: `${element.id}-${element.PageType}`,
                        title: `${indexP}[${pagei}]${element.PageName}`,
                        icon: zuP,
                        parantTree: '0',
                        children: [],
                        iconBase64: 'Images/icon/page.png',
                        moduleJson: 'page',
                    };

                    pageDataLocal.push(dataone);

                    if (elementChildren.length !== 0) {
                        elementChildren.forEach((ele) => {
                            const pageType1 = ele && ele.PageType !== undefined && ele.PageType !== null ? ele.PageType.toString() : '';
                            const pageTop1 = ele && ele.PageTop !== undefined && ele.PageTop !== null ? ele.PageTop.toString() : '';
                            const pageIndex1 = ele && ele.PageIndex !== undefined && ele.PageIndex !== null ? ele.PageIndex.toString() : '';
                            const secondChildren = Array.isArray(ele.children) ? ele.children : [];
                            let zuP1 = pageType1 === '1' ? <FileProtectOutlined /> : (pageType1 === '2' ? <FileOutlined /> : <FileExclamationOutlined />);
                            let indexP1 = pageTop1 === '1' ? t('itemBox.homeTag') : '';
                            let pagei1 = pageIndex1.length === 1 ? `00${pageIndex1}` : (pageIndex1.length === 2 ? `0${pageIndex1}` : pageIndex1);

                            let datasec = {
                                ...ele,
                                key: `${ele.id}-${ele.PageType}`,
                                title: `${indexP1}[${pagei1}]${ele.PageName}`,
                                icon: zuP1,
                                parantTree: element && element.id !== undefined && element.id !== null ? element.id.toString() : '',
                                children: [],
                                iconBase64: 'Images/icon/page.png',
                                moduleJson: 'page'
                            };

                            pageDataLocal.push(datasec);

                            if (secondChildren.length !== 0) {
                                secondChildren.forEach((el) => {
                                    const pageType2 = el && el.PageType !== undefined && el.PageType !== null ? el.PageType.toString() : '';
                                    const pageTop2 = el && el.PageTop !== undefined && el.PageTop !== null ? el.PageTop.toString() : '';
                                    const pageIndex2 = el && el.PageIndex !== undefined && el.PageIndex !== null ? el.PageIndex.toString() : '';
                                    let zuP2 = pageType2 === '1' ? <FileProtectOutlined /> : (pageType2 === '2' ? <FileOutlined /> : <FileExclamationOutlined />);
                                    let indexP2 = pageTop2 === '1' ? t('itemBox.homeTag') : '';
                                    let pagei2 = pageIndex2.length === 1 ? `00${pageIndex2}` : (pageIndex2.length === 2 ? `0${pageIndex2}` : pageIndex2);

                                    let datathr = {
                                        ...el,
                                        key: `${el.id}-${el.PageType}`,
                                        title: `${indexP2}[${pagei2}]${el.PageName}`,
                                        icon: zuP2,
                                        parantTree: `${element.id}-${ele.id}`,
                                        children: [],
                                        iconBase64: 'Images/icon/page.png',
                                        moduleJson: 'page',
                                    };

                                    datasec.children.push(datathr);
                                    pageDataLocal.push(datathr);
                                });
                            }

                            dataone.children.push(datasec);
                        });
                    }

                    imgData.push(dataone);
                });
            }

            setSelectedData(imgData);
            setpagedata(pageDataLocal);
            return;
        }

        let res = await httpsend.getDataLocal('imgData', { action: type });
        if (reqId !== imgDataRequestIdRef.current) return;
            if (res) {
                if (type === 'tpl' || type === 'master-control') {
                    imgData = Array.isArray(res.data) ? localizeDeep(res.data) : [];
                } else {
                if (!Array.isArray(res.data)) {
                    setPaletteData(imgData, type);
                    return;
                    }
                    res.data.forEach((element) => {
                        let imgOne = {
                            moduleName: getImageAssetName(element.imgUrl) || t('itemBox.image'),
                            iconBase64: element.imgUrl,
                        moduleJson: {
                            attrs: {
                                moduleAttr: [
                                    {
                                        attrGroupName: t('itemBox.appearance'),
                                        attrGroupContent: [
                                            {
                                                attrName: t('itemBox.imageWidth'),
                                                attrCode: 'width',
                                                attrType: 'number',
                                                attrWhere: 'myImage'
                                            },
                                            {
                                                attrName: t('itemBox.imageHeight'),
                                                attrCode: 'height',
                                                attrType: 'number',
                                                attrWhere: 'myImage'
                                            }
                                        ]
                                    }
                                ]
                            },
                            children: [
                                {
                                    attrs: {
                                        name: 'myImage',
                                        image: element.imgUrl,
                                        width: 50,
                                        height: 50
                                    },
                                    className: 'Image'
                                }
                            ],
                            width: 50,
                            height: 50
                        }
                    };
                    imgData.push(imgOne);
                });
            }
        }

        if (type === 'tpl') imgData = [armingTemplate(), ...imgData];
        setPaletteData(imgData, type);
    };

    const toBase64DataUrl = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('file read failed'));
        reader.readAsDataURL(file);
    });

    const uploadprops = {
        name: 'file',
        showUploadList: false,
        customRequest: async ({ file, onSuccess, onError }) => {
            try {
                const fileData = await toBase64DataUrl(file);
                const res = await httpsend.getDataLocal('upload', {
                    fileName: file.name,
                    fileData,
                });
                if (res && res.code === 100) {
                    onSuccess(res);
                    return;
                }
                onError(new Error((res && res.msg) || t('itemBox.uploadFailed')));
            } catch (error) {
                onError(error);
            }
        },
        beforeUpload: (file) => {
            const isImage = file.type === 'image/png'
                || file.type === 'image/jpg'
                || file.type === 'image/gif'
                || file.type === 'image/jpeg'
                || file.type === 'image/svg+xml'
                || file.type === 'image/svg'
                || file.type === 'image/bmp'
                || file.type === 'image/webp';
            if (!isImage) {
                message.error(`${file.name} ${t('itemBox.notImageFile')}`);
            }
            const isLt20M = file.size / 1024 / 1024 < 20;
            if (!isLt20M) {
                message.error(t('itemBox.imageTooLarge'));
            }
            return isImage && isLt20M;
        },
        onChange(info) {
            if (info.file.status === 'done') {
                if (info.file.response && info.file.response.code === 100) {
                    message.success(t('itemBox.uploadSuccess'));
                    getImgData('upload');
                } else {
                    message.error(info.file.response.msg);
                }
            } else if (info.file.status === 'error') {
                message.error(`${info.file.name} ${t('itemBox.uploadFailed')}`);
            }
        },
    };

    const delThisImg = async (txt, type, favoriteId) => {
        let delinfo = {};
        if (type === 'img') {
            delinfo = { action: 'del', img: txt };
        }
        if (type === 'tpl') {
            const protectedTplNames = [
                'UPS',
                '\u84c4\u7535\u6c60\u7ec4',
                '\u73af\u5883\u76d1\u63a7',
                '\u7cbe\u5bc6\u7a7a\u8c03',
                '\u914d\u7535\u67dc-\u8fdb\u7ebf',
                '\u914d\u7535\u67dc-\u652f\u8def',
                '\u666e\u901a\u7a7a\u8c03',
                '\u5fae\u6a21\u5757',
                t('templates.batteryGroup'),
                t('templates.environmentMonitor'),
                t('templates.precisionAc'),
                t('templates.powerCabinetInlet'),
                t('templates.powerCabinetBranch'),
                t('templates.normalAc'),
                t('templates.microModule'),
                t('arming.name'),
            ];
            if (protectedTplNames.includes(txt)) {
                message.error(t('itemBox.defaultTemplateNotDeletable'));
                return false;
            }
            delinfo = { action: 'deltpl', name: txt };
        }
        if (type === 'master-control') {
            delinfo = { action: 'delmastercontrol', name: txt };
        }

        let res = await httpsend.getDataLocal('imgData', delinfo);
        if (res && (res.code === undefined || res.code === 100)) {
            message.success(t('itemBox.deleteSuccess'));
            removeFavorite(favoriteId);
            if (type === 'img') getImgData('upload');
            if (type === 'tpl') getImgData('tpl');
            if (type === 'master-control') getImgData('master-control');
        }
        return true;
    };

    const onTreeSelect = (val) => {
        if (val[0]) {
            if (pagedata.length !== 0) {
                let thisPage = pagedata.findIndex((v) => String(v.id) === String(val[0].split('-')[0]));
                if (thisPage > -1) {
                    seteditPageId(pagedata[thisPage].id);
                    seteditPageName(pagedata[thisPage].PageName);
                    seteditPagePidName(pagedata[thisPage].parantTree.indexOf('-') > -1 ? pagedata[thisPage].parantTree.split('-') : [pagedata[thisPage].parantTree]);
                    seteditPageTxt(pagedata[thisPage].PageTxt);
                    seteditPageIndex(pagedata[thisPage].PageIndex);
                    seteditPageLink(pagedata[thisPage].PageLink);
                    seteditPageType(pagedata[thisPage].PageType);
                    props.onChangeDragUrl(
                        pagedata[thisPage].iconBase64,
                        JSON.parse(JSON.stringify(pagedata[thisPage].moduleJson)),
                        `${pagedata[thisPage].PageTxt}&${pagedata[thisPage].PageIndex}&${pagedata[thisPage].PageName}&${pagedata[thisPage].id}&${pagedata[thisPage].PageType}`
                    );
                }
            }
        } else {
            seteditPageId(false);
            seteditPageName('');
            seteditPagePidName('');
            seteditPageTxt('');
            seteditPageIndex('');
            seteditPageLink('');
        }
    };

    const uploadPageprops = {
        name: 'file',
        showUploadList: false,
        customRequest: async ({ file, onSuccess, onError }) => {
            try {
                const fileData = await toBase64DataUrl(file);
                const res = await httpsend.getDataLocal('exportImport', {
                    fileName: file.name,
                    fileData,
                });
                if (res && res.code === 100) {
                    onSuccess(res);
                    return;
                }
                onError(new Error((res && res.msg) || t('itemBox.importFailed')));
            } catch (error) {
                onError(error);
            }
        },
        onChange: async (info) => {
            if (info.file.status === 'done') {
                if (info.file.response && info.file.response.code === 100) {
                    const importData = info.file.response.data;
                    const duplicateByTxt = !!(importData && importData.duplicateByTxt);
                    if (duplicateByTxt) {
                        message.warning(t('itemBox.duplicatePageSkipped'));
                        getImgData('page');
                        return;
                    }
                    const fallbackName = String(info.file.name || '').replace(/^.*[\\/]/, '');
                    const uploadedFileStem = fallbackName.replace(/\.[^/.]+$/, '');
                    const rawImportedTxt = typeof importData === 'string'
                        ? importData
                        : ((importData && importData.pageTxt) ? importData.pageTxt : fallbackName);
                    const importedTxtName = String(rawImportedTxt || fallbackName)
                        .replace(/\\/g, '/')
                        .split('/')
                        .pop();
                    const importedTxtStem = importedTxtName.replace(/\.txt$/i, '');
                    const pageNameFromPackage = uploadedFileStem
                        .replace(/\[[^\]]*]/g, '')
                        .replace(/\uFF3B[^\uFF3D]*\uFF3D/g, '')
                        .trim();
                    const importedPageName = pageNameFromPackage || importedTxtStem || `import_${Date.now()}`;
                    const packageIndexMatches = [...uploadedFileStem.matchAll(/\[([^\]]+)\]|\uFF3B([^\uFF3D]+)\uFF3D/g)];
                    let packagePageIndex = '';
                    packageIndexMatches.some((match) => {
                        const rawIndex = String(match[1] || match[2] || '').trim();
                        if (!rawIndex) return false;
                        const parsedIndex = parseInt(rawIndex, 10);
                        if (Number.isNaN(parsedIndex)) return false;
                        packagePageIndex = String(parsedIndex);
                        return true;
                    });

                    const pageListRes = await httpsend.getData('GetDmpageListKey', { ComboBox: 'all' });
                    let maxIndex = 0;
                    const collectMaxIndex = (items) => {
                        if (!Array.isArray(items)) return;
                        items.forEach((item) => {
                            const pageIndex = parseInt(item.PageIndex, 10);
                            if (!Number.isNaN(pageIndex) && pageIndex > maxIndex) {
                                maxIndex = pageIndex;
                            }
                            if (Array.isArray(item.children) && item.children.length > 0) {
                                collectMaxIndex(item.children);
                            }
                        });
                    };
                    if (pageListRes && pageListRes.code === 100) {
                        collectMaxIndex(pageListRes.data);
                    }

                    let duplicateByPageMeta = false;
                    if (pageListRes && pageListRes.code === 100) {
                        const targetName = String(importedPageName || '').trim().toLowerCase();
                        const targetTxt = normalizePageTxt(importedTxtStem || importedTxtName).toLowerCase();
                        collectExistingPages(pageListRes.data, (item) => {
                            if (duplicateByPageMeta) return;
                            const itemName = String(item.PageName || '').trim().toLowerCase();
                            const itemTxt = normalizePageTxt(item.PageTxt).toLowerCase();
                            if ((targetName && itemName && itemName === targetName) || (targetTxt && itemTxt && itemTxt === targetTxt)) {
                                duplicateByPageMeta = true;
                            }
                        });
                    }
                    if (duplicateByPageMeta) {
                        await httpsend.getDataLocal('imgData', { action: 'delpage', name: importedTxtStem || importedTxtName });
                        message.warning(t('itemBox.duplicatePageSkipped'));
                        getImgData('page');
                        return;
                    }

                    const createRes = await httpsend.getData('CreateDmpageKey', {
                        PageType: '1',
                        PageName: importedPageName,
                        pid: '0',
                        PageIndex: packagePageIndex || String(maxIndex + 1),
                        ProId: 0,
                        PageTop: -1,
                        PageTxt: importedTxtStem || importedTxtName,
                    });

                    if (createRes && createRes.code === 100) {
                        message.success(t('itemBox.importSuccess'));
                        getImgData('page');
                    } else if (isDuplicateCreateError(createRes)) {
                        await httpsend.getDataLocal('imgData', { action: 'delpage', name: importedTxtStem || importedTxtName });
                        message.warning(t('itemBox.duplicatePageSkipped'));
                        getImgData('page');
                    } else {
                        await httpsend.getDataLocal('imgData', { action: 'delpage', name: importedTxtStem || importedTxtName });
                        message.error((createRes && createRes.msg) || t('itemBox.importFailed'));
                    }
                } else {
                    message.error(info.file.response.msg);
                }
            } else if (info.file.status === 'error') {
                const reason = (info.file && info.file.error && info.file.error.message)
                    ? info.file.error.message
                    : `${info.file.name} ${t('itemBox.importFailed')}`;
                message.error(reason);
            }
        }
    };

    const exportPage = async () => {
        if (!editPageTxt) {
            message.warning(t('auto.k0512'));
            return;
        }

        let conres = await httpsend.getDataLocal('export', {
            pageName: editPageName,
            pageTxt: editPageTxt,
            pageIndex: editPageIndex
        });
        if (conres && conres.code && conres.code === 100) {
            const fileUrl = typeof conres.data === 'string'
                ? conres.data
                : (conres.data && conres.data.fileUrl) ? conres.data.fileUrl : '';
            if (!fileUrl) {
                message.error(t('http.requestFailed'));
                return;
            }

            const lowerUrl = fileUrl.toLowerCase();
            const fileExt = lowerUrl.endsWith('.zip') ? '.zip' : (lowerUrl.endsWith('.txt') ? '.txt' : '');
            if (fileExt !== '.zip') {
                message.warning(t('itemBox.exportNotZipWarning'));
            }
            downloadExportFile(fileUrl, `${editPageName}[${editPageIndex}]${fileExt}`);
        } else if (conres) {
            message.error(conres.msg);
        }
    };

    const downloadExportFile = (fileUrl, fileName) => {
        const a = document.createElement('a');
        a.style.display = 'none';
        const resolvedUrl = resolveExportDownloadUrl(fileUrl);
        if (!resolvedUrl) return;
        a.href = resolvedUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    const exportAllPages = async () => {
        if (exportablePages.length === 0) {
            message.warning(t('itemBox.noPagesToExport'));
            return;
        }

        const conres = await httpsend.getDataLocal('exportAll', { pages: exportablePages });
        if (conres && conres.code === 100) {
            const exportData = conres.data || {};
            const fileUrl = exportData.fileUrl;
            if (!fileUrl) {
                message.error(t('http.requestFailed'));
                return;
            }

            downloadExportFile(fileUrl, 'pages.zip');
            const skippedCount = Array.isArray(exportData.skippedPages) ? exportData.skippedPages.length : 0;
            if (skippedCount > 0) {
                message.warning(t('itemBox.exportAllPartial') + skippedCount);
            } else {
                message.success(t('itemBox.exportAllSuccess'));
            }
        } else if (conres) {
            message.error(conres.msg);
        }
    };

    return (
        <>
        <div className="left">
            <ul>
                {nav.map(({ id, icon, title }) => (
                    <li key={id} className={selectedNav === id ? 'check' : ''}>
                        <button type="button" aria-pressed={selectedNav === id} onClick={() => changeSelectedNav(id)}>
                            {icon}
                            <span>{title}</span>
                        </button>
                    </li>
                ))}
            </ul>
            <div ref={palettePanel}>
                {selectedNav !== 0 && (
                    <div className={`paletteSearchToolbar ${showingComponentCategory ? 'paletteAllSearch' : ''} ${selectedNav === 4 || selectedNav === 6 || selectedNav === 7 ? 'paletteSearchToolbar-withActions' : ''}`}>
                        <input
                            ref={paletteInput}
                            type="search"
                            data-palette-search
                            value={paletteQuery}
                            onChange={event => updateSearch(event.target.value)}
                            onKeyDown={event => {
                                if (showingComponentCategory && event.key === 'Escape' && !event.nativeEvent.isComposing) {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    updateSearch('');
                                }
                            }}
                            placeholder={searchLabel}
                            aria-label={searchLabel}
                        />
                        {showingComponentCategory && paletteQuery && <button type="button" className="paletteClearSearch"
                            title={t('paletteSearch.clear')} aria-label={t('paletteSearch.clear')}
                            onClick={() => { updateSearch(''); paletteInput.current.focus(); }}><CloseCircleOutlined /></button>}
                    </div>
                )}
                {selectedNav === 6 && (
                    <>
                        <div className="galleryToolbar uploadBtn">
                            <div className="galleryToolbarLeft">
                                <Upload {...uploadprops}>
                                    <Button type="primary">{t('common.upload')}</Button>
                                </Upload>
                            </div>
                            <div className="galleryToolbarRight">
                                <Button className="delBtn" type="primary" danger onClick={() => { setHoverPreviewImg(''); setshowDelbtn(1); }} style={showDelbtn === 0 ? { display: 'block' } : { display: 'none' }}>{t('common.delete')}</Button>
                                <Button className="delBtn" danger onClick={() => setshowDelbtn(0)} style={showDelbtn === 1 ? { display: 'block' } : { display: 'none' }}>{t('common.done')}</Button>
                            </div>
                        </div>
                        <div className="paletteComponentList galleryListOnly" role="list" style={{ marginTop: '4px' }}>
                            {visiblePaletteData.map(v => <PaletteComponentRow key={v.favoriteId} item={v}
                                favorite={isPaletteFavorite(v)} onFavorite={toggleFavorite} onDrag={props.onChangeDragUrl}
                                onPreview={previewPaletteImage} onPreviewEnd={() => setHoverPreviewImg('')}
                                removing={showDelbtn === 1} onRemove={item => delThisImg(item.iconBase64, 'img', item.favoriteId)} />)}
                        </div>
                    </>
                )}

                {(selectedNav === 4 || selectedNav === 7) && (
                    <>
                        <div className="uploadBtn">
                            <Button className="delBtn" type="primary" danger onClick={() => setshowTplDelbtn(1)} style={showTplDelbtn === 0 ? { display: 'block' } : { display: 'none' }}>{t('common.delete')}</Button>
                            <Button className="delBtn" danger onClick={() => setshowTplDelbtn(0)} style={showTplDelbtn === 1 ? { display: 'block' } : { display: 'none' }}>{t('common.done')}</Button>
                        </div>
                        <div className={selectedNav === 4 ? 'paletteComponentList' : undefined} role={selectedNav === 4 ? 'list' : undefined} style={{ marginTop: '4px' }}>
                            {visiblePaletteData.map((v) => (
                                selectedNav === 4 ? <PaletteComponentRow key={v.favoriteId} item={v}
                                    favorite={isPaletteFavorite(v)} onFavorite={toggleFavorite} onDrag={props.onChangeDragUrl}
                                    removing={showTplDelbtn === 1} onRemove={item => delThisImg(item.moduleName, 'tpl', item.favoriteId)} /> :
                                <div className="itmeOne" key={v.favoriteId}>
                                    <CloseCircleOutlined className="delOne" style={showTplDelbtn === 1 ? { display: 'block' } : { display: 'none' }} onClick={() => delThisImg(v.moduleName, selectedNav === 7 ? 'master-control' : 'tpl', v.favoriteId)} />
                                    <button
                                        type="button"
                                        className={`paletteFavoriteButton ${isPaletteFavorite(v) ? 'active' : ''} ${showTplDelbtn === 1 ? 'hidden' : ''}`}
                                        data-palette-favorite={v.favoriteId}
                                        title={t(isPaletteFavorite(v) ? 'itemBox.removeFavorite' : 'itemBox.addFavorite')}
                                        aria-label={t(isPaletteFavorite(v) ? 'itemBox.removeFavorite' : 'itemBox.addFavorite')}
                                        onClick={() => toggleFavorite(v)}
                                    >
                                        {isPaletteFavorite(v) ? <StarFilled /> : <StarOutlined />}
                                    </button>
                                    <img
                                        src="Images/icon/tpl.png"
                                        alt={JSON.stringify(v.moduleJson)}
                                        className="galleryThumb"
                                        onDragStart={(e) => {
                                            const moduleJson = parseDragModuleFromAlt(e.target.alt);
                                            if (moduleJson) props.onChangeDragUrl(e.target.src, moduleJson);
                                        }}
                                    />
                                    <div title={v.moduleName}>{v.moduleName}</div>
                                </div>
                            ))}
                        </div>
                    </>
                )}

                {selectedNav === 0 && (
                    <>
                        <div className="uploadBtn pageActionToolbar">
                            <Upload {...uploadPageprops}>
                                <Button type="primary">{t('common.import')}</Button>
                            </Upload>
                            <Button type="primary" disabled={exportablePages.length === 0} onClick={exportAllPages}>{t('itemBox.exportAll')}</Button>
                            {(editPageId && editPageTxt && String(editPageType) === '1') && <Button type="primary" onClick={exportPage}>{t('common.export')}</Button>}
                            {editPageId && <Button type="primary" onClick={() => setshoweditPageBox(true)}>{t('common.settings')}</Button>}
                            {editPageId && <Button className="delBtn" type="primary" danger onClick={() => setIsdelModalOpen(true)}>{t('common.delete')}</Button>}
                        </div>
                        <div style={{ marginTop: '84px' }}>
                            {selectedData.length > 0 && (
                                <Tree
                                    className="pageTree"
                                    showLine
                                    showIcon
                                    onSelect={onTreeSelect}
                                    treeData={selectedData}
                                />
                            )}
                        </div>
                    </>
                )}

                {selectedNav === 5 && (
                    <div className="paletteComponentList defaultGalleryList" role="list">
                        {visiblePaletteData.map(v => <PaletteComponentRow key={v.favoriteId} item={v}
                            favorite={isPaletteFavorite(v)} onFavorite={toggleFavorite} onDrag={props.onChangeDragUrl}
                            onPreview={previewPaletteImage} onPreviewEnd={() => setHoverPreviewImg('')} />)}
                    </div>
                )}

                {visibleGroups.map(group => <div key={group.id} className="paletteComponentList" role="list" aria-label={group.title}>
                    {paletteQuery.trim() && <div className="paletteSearchGroup" role="presentation">
                        <span>{group.title}</span><span>{group.items.length}</span>
                    </div>}
                    {group.items.map(v => <PaletteComponentRow key={v.favoriteId} item={v}
                        favorite={isPaletteFavorite(v)} onFavorite={toggleFavorite} onDrag={props.onChangeDragUrl} />)}
                </div>)}
                {selectedNav === 8 && <div className="paletteComponentList" role="list">
                    {visiblePaletteData.map(v => <PaletteComponentRow key={v.favoriteId} item={v}
                        highlighted={Boolean(highlightedFavoriteId && v.favoriteId === highlightedFavoriteId)}
                        favorite={isPaletteFavorite(v)} onFavorite={toggleFavorite} onDrag={props.onChangeDragUrl} />)}
                </div>}
                {selectedNav !== 0 && paletteQuery && !visibleGroups.length && !visiblePaletteData.length &&
                    <div className="paletteEmptyState" role="status">{t('itemBox.noSearchResults')}</div>}
                {(selectedNav === 5 || selectedNav === 6) && hoverPreviewImg && <div className="galleryHoverPreview" style={{ left: hoverPreviewPos.x, top: hoverPreviewPos.y }}>
                    <img src={hoverPreviewImg} alt="" className="galleryPreviewImg" />
                </div>}
            </div>
        </div>

        {/* \u5220\u9664\u786e\u8ba4\u5f39\u7a97 - \u79fb\u5230 .left \u5916\u9762\u907f\u514d\u88ab\u5bb9\u5668\u88c1\u526a */}
        <div className="layui-layer" style={isdelModalOpen ? { display: 'block' } : { display: 'none' }}>
            <div className="layui-layer-title">{t('common.reminder')}</div>
            <div className="layui-layer-content">{t('itemBox.deleteConfirmPrefix')}<span style={{ color: '#1E9FFF', fontSize: 18 }}>{editPageName}</span>{t('itemBox.deleteConfirmSuffix')}</div>
            <span className="layui-layer-setwin" onClick={() => setIsdelModalOpen(false)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button
                    type="primary"
                    onClick={async () => {
                        let res = await httpsend.getData('DelDmpageKey', {
                            id: editPageId
                        });
                        if (res) {
                            if (res.code === 100) {
                                if (String(editPageType) === '1' && editPageTxt) {
                                    let txtres = await httpsend.getDataLocal('imgData', { action: 'delpage', name: editPageTxt });
                                    if (txtres && txtres.code === 100) {
                                        message.success(t('itemBox.deleteSuccess'));
                                    } else {
                                        message.warning(t('itemBox.removePageFileFailed'));
                                    }
                                } else {
                                    message.success(t('itemBox.deleteSuccess'));
                                }
                                const deletedPageInfo = {
                                    id: editPageId,
                                    txt: editPageTxt,
                                    name: editPageName,
                                    type: editPageType,
                                };
                                seteditPageId(false);
                                seteditPageName('');
                                seteditPageTxt('');
                                seteditPageType('');
                                seteditPageLink('');
                                if (typeof props.onPageDeleted === 'function') {
                                    props.onPageDeleted(deletedPageInfo);
                                }
                                getImgData('page');
                            } else {
                                message.error(t('itemBox.deleteFailed'));
                            }
                        }
                        setIsdelModalOpen(false);
                    }}
                >
                    {t('common.confirm')}
                </Button>
            </div>
        </div>

        {/* \u7f16\u8f91\u9875\u9762\u5f39\u7a97 - \u79fb\u5230 .left \u5916\u9762\u907f\u514d\u88ab\u5bb9\u5668\u88c1\u526a */}
        <div className="layui-layer" id="editPage" style={showeditPageBox ? { display: 'block' } : { display: 'none' }} key={editPageId}>
            <div className="layui-layer-title">{t('itemBox.editPage')}</div>
            <div className="layui-layer-content">
                <div>
                    <label>{t('itemBox.pageName')}</label>
                    <input style={{ width: '167px' }} type="text" onChange={(e) => seteditPageName(e.target.value)} value={editPageName || ''} />
                </div>
                <div>
                    <label>{t('itemBox.parentPage')}</label>
                    <Cascader options={savePagePidSel} defaultValue={editPagePidName} onChange={(val) => seteditPagePid(Array.isArray(val) && val.length ? val[val.length - 1] : '0')} style={{ width: '167px' }} changeOnSelect />
                </div>
                <div>
                    <label>{t('itemBox.pageOrder')}</label>
                    <input style={{ width: '167px' }} type="number" onChange={(e) => seteditPageIndex(e.target.value)} value={editPageIndex !== undefined && editPageIndex !== null ? editPageIndex : ''} />
                </div>
                {String(editPageType) === '3' && (
                    <div>
                        <label>{t('itemBox.jumpUrl')}</label>
                        <input style={{ width: '167px' }} type="text" onChange={(e) => seteditPageLink(e.target.value)} value={editPageLink || ''} />
                    </div>
                )}
                <div>
                    <label>{t('itemBox.homepageDisplay')}</label>
                    <select style={{ width: '167px' }} value={editPageTop || '-1'} onChange={(e) => seteditPageTop(e.target.value)}>
                        <option value="1">{t('common.yes')}</option>
                        <option value="-1">{t('common.no')}</option>
                    </select>
                </div>
            </div>
            <span className="layui-layer-setwin" onClick={() => setshoweditPageBox(false)}>
                <Close />
            </span>
            <div className="layui-layer-btn">
                <Button
                    type="primary"
                    onClick={async () => {
                        let params = {
                            id: editPageId,
                            PageName: editPageName,
                            PageIndex: editPageIndex,
                            pid: editPagePid,
                            PageTop: editPageTop
                        };
                        if (String(editPageType) === '3') {
                            params.PageTxt = editPageLink;
                        }
                        let res = await httpsend.getData('ChangeDmpageKey', params);
                        if (res && res.code === 100) {
                            message.success(t('itemBox.updateSuccess'));
                            getImgData('page');
                        } else {
                            message.error(t('itemBox.updateFailed'));
                        }
                        setshoweditPageBox(false);
                        seteditPageTop('-1');
                    }}
                >
                    {t('common.confirm')}
                </Button>
            </div>
        </div>
        </>
    );
}

export default ItemBox;
