import PreviewDeal from './PreviewDeal';
import basic from './Data/BasicComponents.json';
import { t, localizeDeep } from '../i18n';

const now = Date.parse('2026-10-15T12:00:00Z');
const makeShape = custom => {
    const shape = { ...localizeDeep(JSON.parse(JSON.stringify(basic[1]))), id: 'data-text' };
    shape.moduleJson.attrs.dataKey = [custom ? { parkey: '17' } : { key: '7', name: 'Value', cmdtype: 'A1' }];
    shape.moduleJson.children[0].attrs.text = 'Last normal value';
    return shape;
};
const record = (value = 12) => ({ DevID: '7', CommandType: 'A1', LastReceiveTime: now / 1000,
    LastReceiveData: JSON.stringify({ Value: value }) });
const render = (shape, data, context = {}, params = []) => PreviewDeal.PreviewDeal([shape], { data: [] }, { data }, null,
    { data: params }, null, null, null, [], { now, ...context })[0];
const text = shape => shape.moduleJson.children[0].attrs.text;

test.each([null, '', '   '])('replaces empty data %s before normal-state mappings can turn it into zero', value => {
    const shape = makeShape();
    shape.moduleJson.attrs.where = [{ conditionNum: 0, conditionText: 'Normal', statusSelectColor: '#00ff00' }];
    expect(text(render(shape, [record(value)]))).toBe('--');
    expect(text(render(shape, []))).toBe('--');
});

test.each([0, false])('keeps valid falsy values %s', value => {
    expect(text(render(makeShape(), [record(value)]))).toBe(String(value));
});

test('uses the bound command, shows explicit offline status instead of cached values, and recovers', () => {
    const shape = makeShape(), data = [record(25)];
    expect(text(render(shape, [{ ...record(900), CommandType: 'B2' }, ...data]))).toBe('25');
    expect(text(render(shape, data, { deviceStatus: { data: [{ id: '7', DeviceStatus: '0' }] } }))).toBe(t('dataTextFallback.defaultOffline'));
    expect(text(render(shape, data, { sourceState: 'offline' }))).toBe(t('dataTextFallback.defaultOffline'));
    expect(text(render(shape, data, { sourceState: 'timeout' }))).toBe(t('dataTextFallback.defaultTimeout'));
    expect(text(render(shape, data, { deviceStatus: { data: [{ id: '7', DeviceStatus: '1' }] } }))).toBe('25');
});

test('expires old samples and supports persisted custom messages and expiry threshold', () => {
    const shape = makeShape();
    shape.moduleJson.attrs.dataTextFallback = { emptyText: 'No value', offlineText: 'Disconnected', timeoutText: 'Expired', timeoutSeconds: 30 };
    expect(text(render(shape, []))).toBe('No value');
    expect(text(render(shape, [record()], { sourceState: 'offline' }))).toBe('Disconnected');
    expect(text(render(shape, [{ ...record(), LastReceiveTime: (now - 31000) / 1000 }]))).toBe('Expired');
    expect(text(render(shape, [{ ...record(), LastReceiveTime: (now - 29000) / 1000 }]))).toBe('12');
    expect(text(render(shape, [{ ...record(), LastReceiveTime: undefined }]))).toBe('12');
});

test('supports custom parameters, string/numeric IDs and does not change the saved description or binding', () => {
    const shape = makeShape(true), original = JSON.stringify(shape);
    expect(text(render(shape, [], {}, [{ id: 17, Result: null }]))).toBe('--');
    expect(text(render(shape, [], {}, [{ id: 17, Result: 0 }]))).toBe(0);
    expect(text(render(shape, [], { paramSourceState: 'timeout' }, [{ id: '17', Result: 15 }]))).toBe(t('dataTextFallback.defaultTimeout'));
    expect(JSON.stringify(shape)).toBe(original);
});

test('keeps unbound descriptions and an explicit disabled setting compatible', () => {
    const unbound = makeShape(); unbound.moduleJson.attrs.dataKey = [];
    expect(text(render(unbound, []))).toBe('Last normal value');
    const disabled = makeShape(); disabled.moduleJson.attrs.dataTextFallback = { enabled: false };
    expect(text(render(disabled, []))).toBe('Last normal value');
});
