import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import TextQuickEditDialog from './TextQuickEditDialog';
import basic from './Data/BasicComponents.json';

jest.mock('antd', () => ({
    Modal: ({ children, title }) => <section role="dialog" aria-label={title}>{children}</section>,
    Button: ({ children, htmlType = 'button', onClick }) => <button type={htmlType} onClick={onClick}>{children}</button>,
}));

test('supports multiline input and confirmation without sending editing shortcuts to the canvas', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'); document.body.appendChild(container);
    const root = createRoot(container), onConfirm = jest.fn(), onCancel = jest.fn(), canvasKey = jest.fn();
    document.addEventListener('keydown', canvasKey);
    try {
        act(() => root.render(<TextQuickEditDialog initialValue="Initial text" shape={basic[1]} dataText onConfirm={onConfirm} onCancel={onCancel} />));
        const input = container.querySelector('textarea');
        expect(input.value).toBe('Initial text');
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Line 1\nLine 2');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })));
        act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
        expect(onConfirm).not.toHaveBeenCalled();
        act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })));
        expect(onConfirm).toHaveBeenLastCalledWith('Line 1\nLine 2');
        act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(canvasKey).not.toHaveBeenCalled();
        expect(container.querySelector('form')).toBeNull();
        expect(onConfirm).toHaveBeenLastCalledWith('Line 1\nLine 2');
    } finally {
        document.removeEventListener('keydown', canvasKey);
        act(() => root.unmount()); container.remove();
    }
});
