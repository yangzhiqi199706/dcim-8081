import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ElementAttr from './ElementAttr';
import basic from './Data/BasicComponents.json';
import httpsend from '../Assets/httpsend';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('antd', () => ({ message: { error: jest.fn() }, Button: ({ children }) => <button>{children}</button>, Select: () => <div />, Switch: () => null }));

test('clearing a sorted bar chart limit restores all bars without changing the template', async () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    const template = basic.find(item => item.moduleJson.children.some(child =>
        child.className === 'Echart' && child.attrs.cat === 'bar' && child.attrs.sortEnable === '2'));
    const shape = { ...JSON.parse(JSON.stringify(template)), id: 'sorted-bars' };
    shape.moduleJson.children[0].attrs.sortTopN = 5;
    const container = document.createElement('div');
    const root = createRoot(container);
    const onChange = jest.fn();
    try {
        await act(async () => root.render(<ElementAttr dragShape={shape} onChange={onChange} />));
        const input = container.querySelector('input[data-attrcode="sortTopN"]');
        expect(input.value).toBe('5');
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '');
            input.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise(resolve => setTimeout(resolve, 150));
        });
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange.mock.calls[0][0].moduleJson.children[0].attrs.sortTopN).toBe(0);
        expect(shape.moduleJson.children[0].attrs.sortTopN).toBe(5);
    } finally { act(() => root.unmount()); }
});

test('opens the existing binding picker once for the requested data text without mutating its binding', async () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataVideo.mockResolvedValue(null);
    const shape = { ...JSON.parse(JSON.stringify(basic[1])), id: 'data-text' }, original = JSON.stringify(shape);
    const container = document.createElement('div'), root = createRoot(container), handled = jest.fn(), onChange = jest.fn();
    const request = { id: shape.id, serial: 1 };
    const render = bindingEditRequest => root.render(<ElementAttr dragShape={shape} bindingEditRequest={bindingEditRequest}
        onBindingEditHandled={handled} onChange={onChange} />);
    try {
        await act(async () => render(null));
        expect(container.querySelector('#chooseParam').style.display).toBe('none');
        await act(async () => render({ id: 'other', serial: 1 }));
        expect(container.querySelector('#chooseParam').style.display).toBe('none');
        await act(async () => render(request));
        expect(container.querySelector('#chooseParam').style.display).not.toBe('none');
        expect(handled).toHaveBeenCalledWith(request);
        expect(handled).toHaveBeenCalledTimes(1);
        expect(onChange).not.toHaveBeenCalled();
        expect(JSON.stringify(shape)).toBe(original);
    } finally { act(() => root.unmount()); }
});
