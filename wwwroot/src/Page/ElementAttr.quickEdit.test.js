import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ElementAttr from './ElementAttr';
import basic from './Data/BasicComponents.json';
import httpsend from '../Assets/httpsend';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('antd', () => ({ message: { error: jest.fn() }, Button: ({ children }) => <button>{children}</button>, Select: () => <div /> }));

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
