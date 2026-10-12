import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ElementAttr from './ElementAttr';
import basicComponents from './Data/BasicComponents.json';
import httpsend from '../Assets/httpsend';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('antd', () => ({ message: { error: jest.fn() }, Button: ({ children }) => <button>{children}</button>, Select: () => <div /> }));

test('shows the switch on old data text and persists on/off through serialization without changing its binding', async () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataVideo.mockResolvedValue(null);
    const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
    let current = { ...JSON.parse(JSON.stringify(basicComponents[1])), id: 'data-text', x: 0, y: 0, draggable: true };
    current.moduleJson.attrs.dataKey = [{ key: '7', name: 'Current', cmdtype: 'A1', sourceHost: '' }];
    delete current.moduleJson.attrs.infoCardEnabled;
    current.moduleJson.attrs.moduleAttr.forEach(group => { group.attrGroupContent = group.attrGroupContent.filter(item => item.attrCode !== 'infoCardEnabled'); });
    const binding = JSON.stringify(current.moduleJson.attrs.dataKey);
    const update = next => { current = JSON.parse(JSON.stringify(next)); root.render(<ElementAttr dragShape={current} onChange={update} />); };
    try {
        await act(async () => root.render(<ElementAttr dragShape={current} onChange={update} />));
        expect(container.querySelector('[role="switch"]').getAttribute('aria-checked')).toBe('false');
        act(() => Simulate.click(container.querySelector('[role="switch"]')));
        expect(current.moduleJson.attrs.infoCardEnabled).toBe(true);
        expect(container.querySelector('[role="switch"]').getAttribute('aria-checked')).toBe('true');
        act(() => Simulate.click(container.querySelector('[role="switch"]')));
        expect(current.moduleJson.attrs.infoCardEnabled).toBe(false);
        expect(JSON.stringify(current.moduleJson.attrs.dataKey)).toBe(binding);
    } finally { act(() => root.unmount()); container.remove(); }
});
