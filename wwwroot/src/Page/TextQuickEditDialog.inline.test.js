import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import TextQuickEditDialog from './TextQuickEditDialog';
import basic from './Data/BasicComponents.json';
import { updateTextBox } from './textBoxModel';

jest.mock('antd', () => ({
    Modal: ({ children }) => <section role="dialog">{children}</section>,
    Button: ({ children, htmlType, ...props }) => <button type={htmlType || 'button'} {...props}>{children}</button>,
}));

function mount() {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'); document.body.appendChild(container);
    const root = createRoot(container), onConfirm = jest.fn(), onCancel = jest.fn();
    const shape = updateTextBox(JSON.parse(JSON.stringify(basic[1])), { width: 240, height: 90, padding: 8,
        align: 'right', verticalAlign: 'bottom', backgroundColor: 'transparent', cornerRadius: 12 });
    act(() => root.render(<TextQuickEditDialog initialValue="Initial text" shape={shape} dataText onConfirm={onConfirm} onCancel={onCancel} />));
    return { container, input: container.querySelector('textarea'), onConfirm, onCancel,
        unmount: () => { act(() => root.unmount()); container.remove(); } };
}

test('edits inline with current appearance, focuses text and confirms once on an outside click', () => {
    const h = mount();
    try {
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        expect(h.input).toBe(document.activeElement);
        expect(h.input.selectionEnd).toBe(h.input.value.length);
        expect(h.container.querySelector('.text-inline-editor').style.width).toBe('240px');
        expect(h.container.querySelector('.text-inline-editor').style.justifyContent).toBe('flex-end');
        expect(h.input.style.textAlign).toBe('right');
        act(() => Simulate.change(h.input, { target: { value: 'Line 1\nLine 2' } }));
        act(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
        act(() => Simulate.blur(h.input));
        expect(h.onConfirm).toHaveBeenCalledTimes(1);
        expect(h.onConfirm).toHaveBeenCalledWith('Line 1\nLine 2');
    } finally { h.unmount(); }
});

test('keeps typing shortcuts away from the canvas and cancels without committing on Escape', () => {
    const h = mount(), canvasKey = jest.fn();
    document.addEventListener('keydown', canvasKey);
    try {
        act(() => h.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })));
        act(() => h.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
        expect(h.onConfirm).not.toHaveBeenCalled();
        act(() => h.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        act(() => Simulate.blur(h.input));
        expect(h.onCancel).toHaveBeenCalledTimes(1);
        expect(h.onConfirm).not.toHaveBeenCalled();
        expect(canvasKey).not.toHaveBeenCalled();
    } finally { document.removeEventListener('keydown', canvasKey); h.unmount(); }
});

test('allows IME composition and Ctrl+Enter commits only after composition ends', () => {
    const h = mount();
    try {
        act(() => Simulate.compositionStart(h.input));
        act(() => h.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })));
        expect(h.onConfirm).not.toHaveBeenCalled();
        act(() => Simulate.compositionEnd(h.input));
        act(() => h.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })));
        expect(h.onConfirm).toHaveBeenCalledWith('Initial text');
    } finally { h.unmount(); }
});
