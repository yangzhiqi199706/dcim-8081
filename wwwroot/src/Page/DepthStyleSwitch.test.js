import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { localizeDeep, t } from '../i18n';
import Basic from './Data/BasicComponents.json';
import ElementAttr from './ElementAttr';

jest.mock('../Assets/httpsend', () => ({
    getData: async () => ({ data: [] }), getDataLocal: async () => ({ data: [] }),
    getDataFrom: async () => ({ data: [] }), getDataVideo: async () => ({ data: [] }),
    mainURL: () => '/', viewURL: () => '/'
}));

let root, container, shape;
const attrs = () => shape.moduleJson.children[0].attrs;
const field = name => container.querySelector('[data-attrcode="' + name + '"]');
const toggle = () => field('depthStyle');
const checked = () => toggle().getAttribute('aria-checked');
const click = () => act(() => Simulate.click(toggle()));
const render = () => root.render(<ElementAttr dragShape={shape} onChange={next => {
    shape = JSON.parse(JSON.stringify(next));
    render();
}} />);
const mount = async cat => {
    const preset = Basic.find(item => item.moduleJson.children[0].attrs.cat === cat);
    shape = { ...localizeDeep(JSON.parse(JSON.stringify(preset))), id: 'chart-' + cat };
    shape.moduleJson.attrs.dataKey = [{ name: 'power', key: 'M1' }];
    attrs().chartStyle = 'neon';
    attrs().chartAnimation = 'pulse';
    if (cat === 'pie') attrs().pieDepth = 37;
    await act(async () => render());
};

const savedShadow = global.ShadowRoot;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    if (!global.ShadowRoot) global.ShadowRoot = class {};
    container = document.createElement('div');
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    global.ShadowRoot = savedShadow;
    delete global.IS_REACT_ACT_ENVIRONMENT;
});

test.each(['pie', 'gauge', 'waterBall'])('%s can switch off and back on without losing its settings', async cat => {
    await mount(cat);
    expect(toggle().getAttribute('role')).toBe('switch');
    expect(toggle().getAttribute('aria-label')).toBe(t('chart.depthStyle'));
    expect(checked()).toBe('true');
    click();
    expect(checked()).toBe('false');
    expect(attrs().depthStyle).toBe('flat');
    expect(field('pieDepth')).toBeNull();
    click();
    expect(checked()).toBe('true');
    expect(attrs()).toMatchObject({ depthStyle: '3d', chartStyle: 'neon', chartAnimation: 'pulse' });
    if (cat === 'pie') expect(field('pieDepth').value).toBe('37');
    expect(shape.moduleJson.attrs.dataKey).toEqual([{ name: 'power', key: 'M1' }]);
});

test('the bar switch tracks the shape selector and remembers the last shape on both sides', async () => {
    await mount('bar');
    const select = value => act(() => {
        const picker = field('chartBarStyle');
        picker.value = value;
        Simulate.change(picker);
    });
    expect(checked()).toBe('true');
    click();
    expect(field('chartBarStyle').value).toBe('original');
    expect(checked()).toBe('false');
    select('rounded');
    click();
    expect(field('chartBarStyle').value).toBe('gradientCylinder');
    expect(field('cylinderColor').value).toBe('#3986ff');
    expect(field('cylinderTrackValue').value).toBe('0');
    select('prism');
    click();
    expect(field('chartBarStyle').value).toBe('rounded');
    click();
    expect(field('chartBarStyle').value).toBe('prism');
    select('original');
    expect(checked()).toBe('false');
    select('stereoGroup');
    expect(checked()).toBe('true');
    expect(attrs().chartStyle).toBe('neon');
});

test('unrelated line charts have no depth switch', async () => {
    await mount('line');
    expect(toggle()).toBeNull();
});
