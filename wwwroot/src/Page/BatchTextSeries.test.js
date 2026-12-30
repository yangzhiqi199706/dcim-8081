import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { t } from '../i18n';
import Basic from './Data/BasicComponents.json';
import { isTextBoxShape } from './textBoxModel';
import { isDataTextShape } from './dataTextInfoCard';
import BatchTextSeries from './BatchTextSeries';

const plain = Basic.find(s => isTextBoxShape(s) && !isDataTextShape(s));
const value = s => s.moduleJson.children[0].attrs.text;
const shape = (id, x, y, text) => {
    const moduleJson = JSON.parse(JSON.stringify(plain.moduleJson));
    moduleJson.children[0].attrs.text = text;
    return { id, x, y, moduleJson, groupId: 'rack', scaleX: 2, clickEvnt: [{ backPage: true }] };
};
const grid = () => [shape('br', 100, 60, 'D'), shape('tr', 100, 0, 'B'),
    shape('bl', 0, 60, 'C'), shape('tl', 0, 0, 'P2-009 A')];
let root, div, patch;
const get = selector => div.querySelector(selector);
const apply = () => get('.inspector-accent-button');
const change = (selector, text) => act(() => {
    const input = get(selector);
    input.value = text;
    Simulate.change(input);
});
const mount = shapes => {
    act(() => root.render(<BatchTextSeries shapes={shapes} onPatch={patch} />));
    const section = get('details');
    if (!section) return;
    expect(section.open).toBeFalsy();
    act(() => {
        section.open = true;
        section.dispatchEvent(new Event('toggle'));
    });
};
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    div = document.createElement('div');
    root = createRoot(div);
    patch = jest.fn();
});
afterEach(() => {
    act(() => root.unmount());
    delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('previews the last number in row order, then changes only text in one patch', () => {
    const items = grid();
    const before = JSON.stringify(items);
    mount(items);
    expect(get('input').value).toBe('P2-009 A');
    expect(get('.vi-series-preview').textContent).toContain('B→P2-010 A');
    expect(patch).not.toHaveBeenCalled();
    act(() => Simulate.click(apply()));
    expect(patch).toHaveBeenCalledTimes(1);
    const [edit, original] = patch.mock.calls[0];
    expect(original).toBe(items);
    const next = items.map(edit);
    expect(next.map(value)).toEqual(['P2-012 A', 'P2-010 A', 'P2-011 A', 'P2-009 A']);
    expect(next[3]).toBe(items[3]);
    expect(next[0]).toEqual(shape('br', 100, 60, 'P2-012 A'));
    expect(JSON.stringify(items)).toBe(before);
    expect(edit({ ...items[0], x: 120 }).x).toBe(120);
});

test('manual seed preserves zeros and columns run top to bottom', () => {
    const items = grid();
    mount(items);
    change('input', 'UPS-01');
    change('select', 'columns');
    act(() => Simulate.click(apply()));
    expect(items.map(patch.mock.calls[0][0]).map(value)).toEqual(['UPS-04', 'UPS-03', 'UPS-02', 'UPS-01']);
});

test('small alignment offsets stay in the same row or column', () => {
    const items = grid();
    items[0].y = 57;
    items[1].y = -2;
    items[2].x = -3;
    mount(items);
    change('input', 'Rack01');
    act(() => Simulate.click(apply()));
    expect(items.map(patch.mock.calls[0][0]).map(value)).toEqual(['Rack04','Rack02','Rack03','Rack01']);
    change('select', 'columns');
    act(() => Simulate.click(apply()));
    expect(items.map(patch.mock.calls[1][0]).map(value)).toEqual(['Rack04','Rack03','Rack02','Rack01']);
});

test('multi-line paste switches mode and accepts a final spreadsheet line ending', () => {
    const items = grid();
    mount(items);
    act(() => Simulate.paste(get('input'), { clipboardData: { getData: () => 'UPS\r\nPDU\r\nA\r\nB\r\n' } }));
    expect(get('textarea')).toBeTruthy();
    expect(patch).not.toHaveBeenCalled();
    act(() => Simulate.click(apply()));
    expect(items.map(patch.mock.calls[0][0]).map(value)).toEqual(['B', 'PDU', 'A', 'UPS']);
});

test('blocks invalid seeds, wrong row counts, empty cells, multiple columns and no-op edits', () => {
    mount(grid());
    for (const seed of ['UPS', 'UPS-9007199254740991']) {
        change('input', seed);
        expect(apply()).toBeNull();
    }
    act(() => Simulate.click(get('.inspector-segments button:last-child')));
    for (const column of ['A\nB', 'A\nB\nC\nD\nE', 'A\n\nC\nD', 'A\tB\nC\nD\nE', 'A\nB\nC\n\n', 'A\n"B\nC"\nD']) {
        change('textarea', column);
        expect(get('[role=status]')).toBeTruthy();
        expect(apply()).toBeNull();
    }
    change('textarea', 'P2-009 A\nB\nC\nD');
    expect(apply().disabled).toBe(true);
    expect(apply().textContent).toBe(t('textSeries.unchanged'));
    expect(patch).not.toHaveBeenCalled();
});

test('only unbound static text selections qualify', () => {
    const [a,b] = grid();
    const bound = shape('bound', 0, 0, 'B');
    bound.moduleJson.attrs.dataKey = [{ key: '1', name: 'Power' }];
    const status = Basic.find(s => s.moduleJson.children[0].attrs.name === 'complexTextValue');
    for (const other of [bound, status, Basic.find(isDataTextShape), { ...b, draggable: false }]) {
        mount([a, other]);
        expect(get('details')).toBeNull();
    }
    mount([a]);
    expect(get('details')).toBeNull();
});
