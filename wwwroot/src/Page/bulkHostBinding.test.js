import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import httpsend from '../Assets/httpsend';
import { inventory } from './bindingInventory';
import { collectTemplateBindTargets, applyBatchDeviceBinding, replaceDeviceAcrossShapes } from './dataEnhancements';
import { createParameterReplacementContext, isParameterReplacementSelectionCurrent,
    replaceSelectedParameterBindings, replaceSelectedParameterBindingMappings } from './parameterReplacement';
import { applyHostBindingToSelection, getBatchHostBindingState, getBatchHostDataSourceState,
    planHostBinding } from './bulkHostBinding';
import BatchHostAttributes from './BatchHostAttributes';
import BatchBindDialog from './BatchBindDialog';
import { loadPickerDevices, loadPickerDevicePoints } from './PointBindPicker';

jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));
jest.mock('./PointBindPicker', () => ({ loadPickerDevices: jest.fn(), loadPickerDevicePoints: jest.fn() }));
jest.mock('antd', () => {
    const React = require('react');
    return {
        ConfigProvider: ({ children }) => <div>{children}</div>,
        Checkbox: ({ children }) => <div>{children}</div>,
        message: { success: jest.fn() },
        Select: ({ disabled, onChange, options, value }) => <select disabled={disabled}
            value={value || ''} onChange={e => onChange(e.target.value)}>
            <option value="">-</option>
            {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>,
        Button: ({ children, onClick, disabled }) => <button disabled={disabled} onClick={onClick}>{children}</button>,
    };
});

const current = { key: '12', type: 'A', src: '1' };
const target = { key: '24', type: 'B', src: '2' };
const row = id => ({ ...current, rowId: id, name: 'Point-' + id, cmdtype: 'read' });
const sensor = (id, dataKey = [row('t'), row('h')]) => ({
    id,
    moduleJson: {
        attrs: { moduleAttr: [{ attrGroupContent: [{ attrType: 'hardwareInputNew', attrCode: 'dataDevKey' }] }], dataKey },
        children: [{ className: 'wetHtml', attrs: { hoverOnly: true, rows: [{ id: 't' }, { id: 'h' }] } }],
    },
});
const locked = shape => ({ ...shape, draggable: false });
const bindings = shape => shape.moduleJson.attrs.dataKey;

test('changes every protocol row but keeps row IDs, point names, commands, custom parameters and the explicit row layout', () => {
    const a = sensor('a');
    const pinned = { ...row('p'), commandId: '8' };
    const custom = { rowId: 'q', parkey: 'custom', sourceHost: 'remote' };
    const b = sensor('b', [row('t'), pinned, custom]);
    const shapes = [a, b, sensor('other'), locked(sensor('c')), sensor('d', [])];
    const result = planHostBinding(shapes, ['a', 'b', 'c', 'd'], target);
    expect(result).toMatchObject({ changed: 2, points: 3 });
    expect(bindings(result.shapes[0])).toEqual([{ ...row('t'), ...target }, { ...row('h'), ...target }]);
    expect(bindings(result.shapes[1])).toEqual([{ ...row('t'), ...target }, pinned, custom]);
    expect(result.shapes[0].moduleJson.children).toBe(a.moduleJson.children);
    [2, 3, 4].forEach(i => expect(result.shapes[i]).toBe(shapes[i]));
    expect(bindings(a)).toEqual([row('t'), row('h')]);
    expect(applyHostBindingToSelection(result.shapes, ['a', 'b'], target)).toBe(result.shapes);
});

test('checks all rows for mixed stations and invalid addresses and excludes locked shapes', () => {
    const a = sensor('a', [row('t'), { ...row('h'), sourceHost: 'remote' }]);
    const b = sensor('b');
    expect(getBatchHostBindingState([a]).mixed).toBe(true);
    expect(getBatchHostDataSourceState([a]).mixed).toBe(true);
    expect(getBatchHostDataSourceState([locked(a), b])).toEqual({ mixed: false, sourceHost: '' });
    expect(applyHostBindingToSelection([a], ['a'], target)[0]).toBe(a);
    const malformed = sensor('x', [{ ...row('t'), sourceHost: 'bad host' }]);
    expect(getBatchHostDataSourceState([malformed]).invalid).toBe(true);
    expect(applyHostBindingToSelection([malformed], ['x'], target)[0]).toBe(malformed);
});

test('locked components are still checked for health but excluded from binding, replacement and template previews', () => {
    const template = id => ({ id, moduleJson: { attrs: { dataKey: [row('t')], bindTemplatePoint: 'Point-t' } } });
    const shapes = [template('a'), locked(template('b'))];
    const points = [{ name: 'Point-t' }];
    expect(inventory(shapes)[0].count).toBe(2);
    expect(inventory(shapes, ['a', 'b'], { editableOnly: true })[0].count).toBe(1);
    expect(collectTemplateBindTargets(shapes)).toHaveLength(1);
    const result = applyBatchDeviceBinding(shapes, { id: '24' }, points);
    expect(result.matchedCount).toBe(1);
    expect(result.shapes[1]).toBe(shapes[1]);
    const change = [{ oldId: '12', newId: '24' }];
    const changed = replaceDeviceAcrossShapes(shapes, change);
    expect(changed.updatedCount).toBe(1);
    expect(changed.shapes[1]).toBe(shapes[1]);
    expect(replaceDeviceAcrossShapes(shapes, change, []).updatedCount).toBe(0);
    expect(applyBatchDeviceBinding(shapes, { id: '24' }, points, { scopeIds: [] }).matchedCount).toBe(0);
});

test('a legacy template point cannot collapse an explicit row list or rewrite a command binding', () => {
    const wet = sensor('a');
    wet.moduleJson.attrs.bindTemplatePoint = 'Point-t';
    const pinned = { id: 'b', moduleJson: { attrs: {
        dataKey: [{ ...current, commandId: '16', name: 'Point-t' }], bindTemplatePoint: 'Point-t',
    } } };
    const result = applyBatchDeviceBinding([wet, pinned], { id: '24' }, [{ name: 'Point-t' }]);
    expect(collectTemplateBindTargets([wet, pinned])).toEqual([]);
    expect(result.matchedCount).toBe(0);
    expect(result.shapes[0]).toBe(wet);
    expect(result.shapes[1]).toBe(pinned);
});

test('parameter replacement skips locked members at preview and commit', () => {
    const shapes = [sensor('a', [row('t')]), sensor('b', [row('t')]), locked(sensor('c', [row('h')]))];
    const ids = ['a', 'b', 'c'];
    const context = createParameterReplacementContext(shapes, ids);
    expect(isParameterReplacementSelectionCurrent(context, ids)).toBe(true);
    expect(context.originalOptions).toHaveLength(1);
    expect(createParameterReplacementContext(shapes, ['a', 'c']).valid).toBe(false);
    const now = [shapes[0], locked(shapes[1]), shapes[2]];
    const replacement = { name: 'Updated' };
    const mapping = [{ originalName: 'Point-t', replacement }];
    const single = replaceSelectedParameterBindings(now, context, 'Point-t', replacement);
    const batch = replaceSelectedParameterBindingMappings(now, context, mapping);
    [single, batch].forEach(result => {
        expect(result.changedCount).toBe(1);
        expect(result.shapes[1]).toBe(now[1]);
        expect(result.shapes[2]).toBe(now[2]);
    });
});

test('a pending source response and an unconfirmed choice never follow a new selection', async () => {
    const pending = [];
    httpsend.getDataFrom.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const div = document.createElement('div');
    const root = createRoot(div);
    const apply = jest.fn();
    const render = (id, host) => act(() => root.render(<BatchHostAttributes selectedShapes={[sensor(id), sensor('fixed')]}
        globalDataSourceHost={host} onBatchHostBindingChange={apply} />));
    const resolve = (i, id) => act(async () => pending[i]({ data: [{ id, LinkMode: 'A' }] }));
    const choose = () => act(() => {
        const select = div.querySelector('select');
        select.selectedIndex = 1;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const prior = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    try {
        render('a', 'first');
        render('a', 'second');
        await resolve(1, 20);
        await resolve(0, 10);
        expect(div.querySelector('option + option').textContent).toContain('#20');
        choose();
        expect(apply).not.toHaveBeenCalled();
        expect(div.querySelector('button').disabled).toBe(false);
        render('b', 'second');
        expect(div.querySelector('button').disabled).toBe(true);
        await resolve(2, 30);
        expect(div.querySelector('button').disabled).toBe(true);
        choose();
        act(() => div.querySelector('button').click());
        expect(apply).toHaveBeenCalledWith(expect.objectContaining({ key: '30', sourceHost: 'second:8086' }), ['b', 'fixed']);
    } finally {
        act(() => root.unmount());
        global.IS_REACT_ACT_ENVIRONMENT = prior;
    }
});

test('template and replacement dialogs show the unlocked scope and discard choices when the scope changes', async () => {
    const template = id => ({ id, moduleJson: { attrs: { dataKey: [row('t')], bindTemplatePoint: 'Point-t' } } });
    const shapes = [template('a'), locked(template('b')), template('c')];
    const div = document.createElement('div');
    const root = createRoot(div);
    const apply = jest.fn();
    loadPickerDevices.mockResolvedValue([{ id: 24, DeviceName: 'Target' }]);
    loadPickerDevicePoints.mockResolvedValue([{ name: 'Point-t' }]);
    const render = scopeIds => act(async () => {
        root.render(<BatchBindDialog open shapes={shapes} scopeIds={scopeIds} onApply={apply} onClose={() => {}} />);
    });
    const choose = () => act(async () => {
        const select = div.querySelector('select');
        select.selectedIndex = 1;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const confirm = () => div.querySelector('.iw-batch-modal-footer button:last-child');
    const prior = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    try {
        await render(['a', 'b']);
        expect(div.querySelector('.iw-batch-summary').textContent.match(/\d+/g)).toEqual(['1', '1']);
        await choose();
        expect(confirm().disabled).toBe(false);
        await render(['c', 'b']);
        expect(confirm().disabled).toBe(true);
        await choose();
        act(() => confirm().click());
        expect(apply.mock.calls[0][0][0]).toBe(shapes[0]);
        expect(apply.mock.calls[0][0][1]).toBe(shapes[1]);
        expect(bindings(apply.mock.calls[0][0][2])[0].key).toBe('24');
        await act(async () => { div.querySelector('.iw-batch-tab:last-child').click(); });
        expect(confirm().disabled).toBe(true);
        await choose();
        act(() => confirm().click());
        expect(apply.mock.calls[1][0][0]).toBe(shapes[0]);
        expect(apply.mock.calls[1][0][1]).toBe(shapes[1]);
        expect(bindings(apply.mock.calls[1][0][2])[0]).toMatchObject({ key: '24', rowId: 't' });
    } finally {
        act(() => root.unmount());
        global.IS_REACT_ACT_ENVIRONMENT = prior;
    }
});
