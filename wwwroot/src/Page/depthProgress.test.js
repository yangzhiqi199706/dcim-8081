import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import IndustrialWidgetView from './IndustrialWidgetRenderer';
import { ProgressBarEditor } from './IndustrialWidgetEditors';
import { resolveIndustrialWidgetPreview } from './industrialWidgets';

jest.mock('./PointBindPicker', () => ({ PointBindControl: () => null }));

const shape = (config, height = 48) => ({
    id: 'test-progress', width: 260, height,
    moduleJson: {
        attrs: { progressBar: config, dataKey: [{ name: 'load' }] },
        children: [{ className: 'progressBar', attrs: {} }]
    }
});

let container, root;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

const render = props => {
    act(() => root.render(<IndustrialWidgetView className="progressBar" shapeProps={props} />));
    return container.querySelector('.iw-progress');
};

test('the editor can switch a legacy flat bar to depth without replacing its settings or binding', () => {
    const source = shape({ variant: 'segmented', segments: 15, label: 'UPS', warnThreshold: 60 });
    expect(render(source).querySelectorAll('.iw-progress-segment')).toHaveLength(15);
    const onChange = jest.fn();
    act(() => root.render(<ProgressBarEditor shape={source} onChange={onChange} />));
    const toggle = container.querySelector('[role="switch"][data-attrcode="depthStyle"]');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    act(() => Simulate.click(toggle));
    const updated = onChange.mock.calls[0][0];
    expect(updated.moduleJson.attrs).toMatchObject({
        dataKey: [{ name: 'load' }],
        progressBar: { depthStyle: '3d', variant: 'segmented', segments: 15, label: 'UPS', warnThreshold: 60 }
    });
    expect(source.moduleJson.attrs.progressBar.depthStyle).toBeUndefined();
    act(() => root.render(<ProgressBarEditor shape={updated} onChange={onChange} />));
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    act(() => Simulate.click(toggle));
    expect(onChange.mock.calls[1][0].moduleJson.attrs.progressBar).toMatchObject({
        depthStyle: 'flat', variant: 'segmented', segments: 15, label: 'UPS', warnThreshold: 60
    });
    expect(render(updated).querySelectorAll('.iw-depth-track > span')).toHaveLength(15);
});

test('live values preserve the depth style, thresholds and units without filling empty tracks', () => {
    const source = shape({ depthStyle: '3d', label: 'Load', unit: 'kW', min: 20, max: 120, warnThreshold: 75, dangerThreshold: 90 });
    const update = value => render(resolveIndustrialWidgetPreview(source, () => value));
    expect(update(20).querySelector('.is-lit')).toBeNull();
    const warn = update(75);
    expect(warn.querySelector('.iw-depth-track').style.color).toBe('rgb(247, 185, 85)');
    expect(parseFloat(warn.querySelector('.is-lit').style.width)).toBeCloseTo(55);
    const full = update(130);
    expect(full.querySelector('.iw-depth-track').style.color).toBe('rgb(247, 185, 85)');
    expect(full.querySelector('.is-lit').style.width).toBe('100%');
    expect(full.textContent).toContain('130.0 kW');
    const missing = update(null);
    expect(missing.querySelector('.is-lit')).toBeNull();
    expect(missing.textContent).toContain('--');
});

test('only the bound live alarm activates the danger color, even below the numeric warning', () => {
    const source = shape({ depthStyle: '3d', activeAlarm: true });
    source.moduleJson.attrs.dataKey = [{ key: '43', name: 'load' }];
    const color = alarms => render(resolveIndustrialWidgetPreview(source, () => 48, null, alarms))
        .querySelector('.iw-depth-track').style.color;
    expect(color([{ DevId: 44, AlarmName: 'load' }])).toBe('rgb(52, 229, 184)');
    expect(color([{ DevId: 43, AlarmName: 'load' }])).toBe('rgb(255, 92, 114)');
    expect(color([])).toBe('rgb(52, 229, 184)');
});

test.each(['horizontal', 'vertical'])('depth segments honor count, empty and full for %s bars', orientation => {
    const draw = value => render(shape({
        orientation, variant: 'segmented', depthStyle: '3d', value, segments: 10, showValue: false, label: 'UPS'
    }, 180));
    expect(draw(0).querySelectorAll('.is-lit')).toHaveLength(0);
    expect(draw(50).querySelectorAll('.is-lit')).toHaveLength(5);
    expect(draw(100).querySelectorAll('.is-lit')).toHaveLength(10);
    expect(container.textContent).toBe('UPS');
});

test('a vertical meter sizes by height and adapts to a short frame', () => {
    const config = { depthStyle: '3d', orientation: 'vertical', value: 62.5 };
    const compact = render(shape(config));
    expect(compact.classList.contains('is-compact')).toBe(true);
    expect(compact.querySelector('.is-lit').style.height).toBe('62.5%');
    expect(render(shape(config, 204)).classList.contains('is-compact')).toBe(false);
    expect(render(shape({ ...config, depthStyle: 'flat' })).querySelector('.iw-progress-vtrack')).toBeTruthy();
});
