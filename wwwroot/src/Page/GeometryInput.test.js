import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import GeometryInput from './GeometryInput';

test('keeps the input mounted and synchronizes geometry after editing then dragging', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onChange = jest.fn();
    const render = value => root.render(<GeometryInput type="number" value={value} onChange={onChange} />);
    try {
        act(() => render(20));
        const input = container.querySelector('input');
        input.value = '123';
        act(() => Simulate.change(input));
        expect(onChange).toHaveBeenCalledTimes(1);
        act(() => render(123));
        expect(input.value).toBe('123');
        act(() => render(245.5));
        expect(container.querySelector('input')).toBe(input);
        expect(input.value).toBe('245.50');
        expect(onChange).toHaveBeenCalledTimes(1);
    } finally { act(() => root.unmount()); container.remove(); }
});

test('preserves numeric drafts during editing and formats committed values on blur', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
        act(() => root.render(<GeometryInput value={1} onChange={() => {}} />));
        const input = container.querySelector('input');
        input.value = '2.';
        act(() => Simulate.change(input));
        act(() => root.render(<GeometryInput value={2} onChange={() => {}} />));
        expect(input.value).toBe('2.');
        act(() => Simulate.blur(input));
        expect(input.value).toBe('2.00');
    } finally { act(() => root.unmount()); container.remove(); }
});
