import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import useTextQuickEdit from './useTextQuickEdit';
import basic from './Data/BasicComponents.json';
import { updateTextBox } from './textBoxModel';

jest.mock('./TextQuickEditDialog', () => () => null);

function mount(index = 0) {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const shape = updateTextBox({ ...JSON.parse(JSON.stringify(basic[index])), id: 'quick-edit', draggable: true }, { borderEnabled: true });
    const imagesRef = { current: [shape] }, simulationEnabledRef = { current: false };
    const onChange = jest.fn(), onSelect = jest.fn();
    let editor;
    function Harness() { editor = useTextQuickEdit({ imagesRef, simulationEnabledRef, onChange, onSelect }); return editor.editor; }
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Harness />));
    return { imagesRef, simulationEnabledRef, onChange, onSelect, get editor() { return editor; }, unmount: () => act(() => root.unmount()) };
}

test.each([0, 1])('commits text once while retaining the latest binding, geometry and text box for kind %s', index => {
    const h = mount(index);
    try {
        act(() => h.editor.open('quick-edit', 'text'));
        expect(h.onSelect).toHaveBeenCalledWith('quick-edit');
        const latest = JSON.parse(JSON.stringify(h.imagesRef.current[0]));
        latest.x = 270;
        latest.moduleJson.attrs.dataKey = [{ key: 'new-binding', name: 'Temperature' }];
        h.imagesRef.current = [latest];
        act(() => h.editor.editor.props.onConfirm('First line\nSecond line'));
        expect(h.onChange).toHaveBeenCalledTimes(1);
        const result = h.onChange.mock.calls[0][0];
        expect(result.moduleJson.children[0].attrs.text).toBe('First line\nSecond line');
        const expected = JSON.parse(JSON.stringify(latest));
        expected.moduleJson.children[0].attrs.text = 'First line\nSecond line';
        expect(result).toEqual(expected);
        expect(latest.moduleJson.children[0].attrs.text).not.toBe('First line\nSecond line');
        expect(h.editor.editor).toBeNull();
    } finally { h.unmount(); }
});

test('cancel and unchanged confirmation do not commit; an empty description is allowed', () => {
    const h = mount(1);
    try {
        act(() => h.editor.open('quick-edit', 'text'));
        const value = h.editor.editor.props.initialValue;
        act(() => h.editor.editor.props.onCancel());
        expect(h.onChange).not.toHaveBeenCalled();
        act(() => h.editor.open('quick-edit', 'text'));
        act(() => h.editor.editor.props.onConfirm(value));
        expect(h.onChange).not.toHaveBeenCalled();
        act(() => h.editor.open('quick-edit', 'text'));
        act(() => h.editor.editor.props.onConfirm(''));
        expect(h.onChange.mock.calls[0][0].moduleJson.children[0].attrs.text).toBe('');
    } finally { h.unmount(); }
});

test('binding requests target data text only, can be consumed once, and never mutate text', () => {
    const h = mount(1);
    try {
        act(() => h.editor.open('missing', 'binding'));
        expect(h.editor.bindingRequest).toBeNull();
        act(() => h.editor.open('quick-edit', 'binding'));
        const first = h.editor.bindingRequest;
        expect(first.id).toBe('quick-edit');
        expect(h.editor.editor).toBeNull();
        act(() => h.editor.consumeBindingRequest(first));
        expect(h.editor.bindingRequest).toBeNull();
        act(() => h.editor.open('quick-edit', 'binding'));
        expect(h.editor.bindingRequest.serial).toBeGreaterThan(first.serial);
        act(() => h.editor.consumeBindingRequest(first));
        expect(h.editor.bindingRequest).not.toBeNull();
        expect(h.onChange).not.toHaveBeenCalled();
    } finally { h.unmount(); }
});

test.each(['deleted', 'locked', 'simulation'])('ignores a stale text edit when the target becomes %s', reason => {
    const h = mount();
    try {
        act(() => h.editor.open('quick-edit', 'text'));
        const confirm = h.editor.editor.props.onConfirm;
        if (reason === 'deleted') h.imagesRef.current = [];
        if (reason === 'locked') h.imagesRef.current[0].draggable = false;
        if (reason === 'simulation') h.simulationEnabledRef.current = true;
        act(() => confirm('Changed'));
        expect(h.onChange).not.toHaveBeenCalled();
        act(() => h.editor.open('quick-edit', 'text'));
        expect(h.editor.editor).toBeNull();
    } finally { h.unmount(); }
});

test('does not send ordinary text to the binding picker', () => {
    const h = mount();
    try {
        act(() => h.editor.open('quick-edit', 'binding'));
        expect(h.editor.bindingRequest).toBeNull();
        expect(h.onSelect).not.toHaveBeenCalled();
    } finally { h.unmount(); }
});
