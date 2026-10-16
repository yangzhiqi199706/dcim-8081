import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import InterfaceProperties from './InterfaceProperties';

jest.mock('@ant-design/icons', () => ({ SearchOutlined: () => null, GroupOutlined: () => null }));

test('filters by name and ID without changing grouping, selection callbacks or the total count', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const structure = {
        singles: [{ id: '101', label: 'Unbound text' }],
        groups: [{ groupId: 'rack', label: 'Rack group', members: [{ id: '202', label: 'UPS A' }, { id: '203', label: 'UPS B' }] }],
    };
    const original = JSON.stringify(structure);
    const onSelect = jest.fn(), onHover = jest.fn();
    const container = document.createElement('div'); const root = createRoot(container);
    act(() => root.render(<InterfaceProperties structure={structure} selectedId="203" selectedIds={['202', '203']}
        onSelect={onSelect} onHover={onHover} />));
    try {
        expect(container.querySelector('.inspector-count').textContent).toBe('3');
        act(() => Simulate.change(container.querySelector('input'), { target: { value: '203' } }));
        expect(container.querySelectorAll('.inspector-element')).toHaveLength(1);
        expect(container.querySelector('.inspector-element').getAttribute('aria-pressed')).toBe('true');
        act(() => Simulate.mouseEnter(container.querySelector('.inspector-group-heading')));
        expect(onHover).toHaveBeenLastCalledWith(['202', '203']);
        act(() => Simulate.click(container.querySelector('.inspector-group-heading')));
        expect(onSelect).toHaveBeenLastCalledWith('202', true);
        act(() => Simulate.click(container.querySelectorAll('.inspector-segments button')[1]));
        expect(container.querySelectorAll('.inspector-element')).toHaveLength(0);
        act(() => Simulate.change(container.querySelector('input'), { target: { value: 'unbound' } }));
        act(() => Simulate.click(container.querySelector('.inspector-element')));
        expect(onSelect).toHaveBeenLastCalledWith('101', false);
        expect(container.querySelector('.inspector-count').textContent).toBe('3');
        expect(JSON.stringify(structure)).toBe(original);
    } finally { act(() => root.unmount()); }
});
