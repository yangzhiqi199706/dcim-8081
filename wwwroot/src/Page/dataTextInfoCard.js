import { normalizeDataSourceHost } from '../Assets/dataSource';
import { t } from '../i18n';

const text = value => value == null ? '' : String(value).trim();
export const isDataTextShape = shape => {
    const module = shape && shape.moduleJson;
    const children = module && module.children;
    const groups = module && module.attrs && module.attrs.moduleAttr;
    return Boolean(Array.isArray(children) && children.length === 1 && children[0].className === 'Text'
        && children[0].attrs && children[0].attrs.name === 'description' && Array.isArray(groups)
        && groups.some(group => group && Array.isArray(group.attrGroupContent) && group.attrGroupContent.some(control => control && control.attrCode === 'dataKey' && control.attrType === 'hardwareInputNew')));
};

export const ensureDataTextInfoCardControl = shape => {
    const groups = shape && shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.moduleAttr;
    if (!isDataTextShape(shape) || groups.some(group => group && Array.isArray(group.attrGroupContent) && group.attrGroupContent.some(control => control && control.attrCode === 'infoCardEnabled'))) return groups;
    return groups.map(group => {
        if (!group) return group;
        const controls = Array.isArray(group.attrGroupContent) ? group.attrGroupContent.slice() : [];
        const index = controls.findIndex(control => control && control.attrCode === 'dataKey' && control.attrType === 'hardwareInputNew');
        if (index >= 0) controls.splice(index + 1, 0, { attrName: t('dataText.infoCard'), attrCode: 'infoCardEnabled', attrType: 'infoCardSwitch', attrWhere: 'this' });
        return { ...group, attrGroupContent: controls };
    });
};

export const getDataTextHistoryTarget = (shape, sourceHostOverride = '') => {
    if (!isDataTextShape(shape)) return null;
    const attrs = shape.moduleJson.attrs;
    if (attrs.infoCardEnabled !== true && attrs.infoCardEnabled !== '2') return null;
    const binding = Array.isArray(attrs.dataKey) && attrs.dataKey[0];
    if (!binding || typeof binding !== 'object') return null;
    let sourceHost;
    try { sourceHost = normalizeDataSourceHost(sourceHostOverride || binding.sourceHost || ''); } catch (error) { return null; }
    if (text(binding.parkey)) return { kind: 'custom', paramId: text(binding.parkey), name: text(binding.name) || `${t('dataDetails.customParameter')} ${text(binding.parkey)}`, unit: text(binding.unit), sourceHost };
    if (!text(binding.key) || !text(binding.name)) return null;
    return { kind: 'device', deviceId: text(binding.key), deviceName: text(binding.deviceName) || text(binding.key),
        name: text(binding.name), cmdtype: text(binding.cmdtype), unit: text(binding.unit), sourceHost };
};
