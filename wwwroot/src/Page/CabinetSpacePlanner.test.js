import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import CabinetSpacePlanner from './CabinetSpacePlanner';
import {summarizeCabinetSlots} from './cabinetAssets';
import {t} from '../i18n';

jest.mock('../Assets/httpsend', () => ({getData: jest.fn()}));

let host, root, props;
const text = key => t('cabinetAssets.' + key);
const button = label => Array.from(host.querySelectorAll('button')).find(el => el.textContent === text(label));
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
    props = {enabled: true, onLocate: jest.fn(), onRack: jest.fn(), summary: summarizeCabinetSlots(
        Array.from({length: 8}, (_, i) => ({CabinetId: '7', ULocation: i + 1, AssetsId: null, UStatus: i === 3 ? '1' : null})), 8, '7')};
});
afterEach(() => {act(() => root.unmount()); host.remove();});
const render = () => act(() => root.render(<CabinetSpacePlanner {...props}/>));
const height = value => act(() => Simulate.change(host.querySelector('input'), {target: {value}}));

test('plans contiguous free spans, labels overlapping starts as alternatives and never reserves them', () => {
    render(); height('2');
    expect(Array.from(host.querySelectorAll('[data-space-start]')).map(node => node.dataset.spaceStart)).toEqual(['1', '2', '5', '6', '7']);
    expect(host.textContent).toContain(text('spaceAlternatives'));
    act(() => Simulate.click(host.querySelector('[data-space-start="5"]')));
    expect(props.onLocate).toHaveBeenLastCalledWith({start: 5, end: 6});
    expect(props.onRack).not.toHaveBeenCalled();
    expect(host.querySelector('[data-space-start="5"]').getAttribute('aria-pressed')).toBe('true');
    act(() => Simulate.click(button('spaceRack')));
    expect(props.onRack).toHaveBeenCalledWith(5);
});

test('rejects invalid heights and clears a previously selected range when the height changes', () => {
    render(); act(() => Simulate.click(host.querySelector('[data-space-start="1"]')));
    for (const input of ['', '0', '-1', '1.5', '9', 'abc']) {
        height(input);
        expect(host.querySelectorAll('[data-space-start]')).toHaveLength(0);
        expect(button('spaceRack').disabled).toBe(true);
        expect(host.textContent).toContain(text('spaceHeightInvalid'));
    }
    expect(props.onLocate).toHaveBeenLastCalledWith(null);
    height('8'); expect(host.textContent).toContain(text('spaceNoFit'));
});

test('disabled or invalid snapshots show no actionable recommendations and clear selection', () => {
    render(); act(() => Simulate.click(host.querySelector('[data-space-start="1"]')));
    props = {...props, enabled: false}; render();
    expect(host.querySelectorAll('[data-space-start]')).toHaveLength(0);
    expect(host.querySelector('input').disabled).toBe(true);
    expect(button('spaceRack').disabled).toBe(true);
    expect(props.onLocate).toHaveBeenLastCalledWith(null);
    props = {...props, enabled: true, summary: {...props.summary, valid: false}}; render();
    expect(host.querySelectorAll('[data-space-start]')).toHaveLength(0);
    expect(host.textContent).toContain(text('operationRefreshHint'));
});
