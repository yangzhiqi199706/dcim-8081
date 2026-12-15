import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import InspectorPanel from './InspectorPanel';

jest.mock('antd', () => ({ ConfigProvider: ({ children }) => children, theme: { darkAlgorithm: null } }));
jest.mock('@ant-design/icons', () => ({ ControlOutlined: () => null, LayoutOutlined: () => null, ProfileOutlined: () => null }));

test('fits below the actual header and keeps tab arrow keys from reaching canvas shortcuts', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
    const onTabChange = jest.fn(), onKeyDown = jest.fn();
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    let top = 118;
    HTMLElement.prototype.getBoundingClientRect = function () { return { ...originalRect.call(this), top }; };
    try {
        act(() => root.render(<main onKeyDown={onKeyDown}><header className="designerHeader" />
            <InspectorPanel tab={1} onTabChange={onTabChange}><input defaultValue="draft" /></InspectorPanel></main>));
        const panel = container.querySelector('aside');
        expect(panel.style.height).toBe(`${window.innerHeight - 118}px`);
        top = 150; act(() => window.dispatchEvent(new Event('resize')));
        expect(panel.style.height).toBe(`${window.innerHeight - 150}px`);
        act(() => Simulate.keyDown(container.querySelector('[role="tab"]'), { key: 'ArrowRight' }));
        expect(onTabChange).toHaveBeenLastCalledWith(2);
        expect(onKeyDown).not.toHaveBeenCalled();
    } finally { HTMLElement.prototype.getBoundingClientRect = originalRect; act(() => root.unmount()); container.remove(); }
});
