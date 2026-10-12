import { ensureDataTextInfoCardControl, getDataTextHistoryTarget, isDataTextShape } from './dataTextInfoCard';

const shape = () => ({ moduleJson: { attrs: { moduleAttr: [{ attrGroupContent: [{ attrCode: 'dataKey', attrType: 'hardwareInputNew', attrWhere: 'this' }] }], dataKey: [{ key: '7', name: 'Current', cmdtype: 'A1', sourceHost: '192.168.0.22' }] }, children: [{ className: 'Text', attrs: { name: 'description' } }] } });

test('adds the information card control to old data text definitions without mutating or duplicating controls', () => {
    const current = shape();
    const original = JSON.parse(JSON.stringify(current));
    const controls = ensureDataTextInfoCardControl(current);
    expect(controls[0].attrGroupContent.some(item => item.attrCode === 'infoCardEnabled')).toBe(true);
    expect(ensureDataTextInfoCardControl({ ...current, moduleJson: { ...current.moduleJson, attrs: { ...current.moduleJson.attrs, moduleAttr: controls } } })[0].attrGroupContent.filter(item => item.attrCode === 'infoCardEnabled')).toHaveLength(1);
    expect(current).toEqual(original);
    const other = shape(); other.moduleJson.attrs.moduleAttr[0].attrGroupContent[0].attrCode = 'eventKey';
    expect(isDataTextShape(other)).toBe(false);
    expect(ensureDataTextInfoCardControl(other)).toBe(other.moduleJson.attrs.moduleAttr);
});

test('requires an enabled switch and a valid parameter binding', () => {
    const current = shape();
    expect(getDataTextHistoryTarget(current)).toBeNull();
    current.moduleJson.attrs.infoCardEnabled = true;
    expect(getDataTextHistoryTarget(current)).toMatchObject({ kind: 'device', deviceId: '7', name: 'Current', cmdtype: 'A1', sourceHost: '192.168.0.22:8086' });
    current.moduleJson.attrs.dataKey = [];
    expect(getDataTextHistoryTarget(current)).toBeNull();
    current.moduleJson.attrs.dataKey = [{ key: '7', name: 'Current', sourceHost: 'http://bad/path' }];
    expect(getDataTextHistoryTarget(current)).toBeNull();
});

test('preserves device and command identity while applying the active data source override', () => {
    const current = shape(); current.moduleJson.attrs.infoCardEnabled = true;
    expect(getDataTextHistoryTarget(current, '192.168.0.23')).toMatchObject({ deviceId: '7', cmdtype: 'A1', sourceHost: '192.168.0.23:8086' });
    expect(current.moduleJson.attrs.dataKey[0].sourceHost).toBe('192.168.0.22');
});

test('supports legacy custom parameter bindings containing only an id', () => {
    const current = shape(); current.moduleJson.attrs.infoCardEnabled = true;
    current.moduleJson.attrs.dataKey = [{ parkey: '9', sourceHost: '' }];
    const target = getDataTextHistoryTarget(current);
    expect(target).toMatchObject({ kind: 'custom', paramId: '9', sourceHost: '' });
    expect(target.name).toBeTruthy();
    current.moduleJson.children[0].attrs.name = 'complexTextValue';
    expect(getDataTextHistoryTarget(current)).toBeNull();
});
