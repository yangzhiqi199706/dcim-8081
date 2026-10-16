import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ElementAttr from './ElementAttr';
import PreviewElement from './PreviewElement';
import { t } from '../i18n';
import httpsend from '../Assets/httpsend';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('react-konva', () => ({ Group: jest.requireActual('react').forwardRef(({ children, onClick }, ref) => <button ref={ref} className="qa-konva-group" onClick={onClick}>{children}</button>), Rect: () => null }));
jest.mock('react-konva-utils', () => ({ Html: ({ children }) => <div>{children}</div> }));
jest.mock('./DataDetailsDialog', () => ({ __esModule: true, default: ({ config, backgroundColor, onClose }) => <div role="dialog" data-background={backgroundColor}><span>{config.devices[0].name}</span><button onClick={onClose}>Close detail</button></div> }));
jest.mock('./PreviewImage', () => () => null);
jest.mock('./PreviewGif', () => () => null);
jest.mock('antd', () => ({
    message: { error: jest.fn() },
    Button: ({ children, onClick, disabled }) => <button onClick={onClick} disabled={disabled}>{children}</button>,
    Select: ({ options = [], mode, value, defaultValue, onChange }) => <select multiple={mode === 'multiple'} value={value == null ? undefined : value} defaultValue={defaultValue == null ? undefined : defaultValue}
        onChange={event => onChange(mode === 'multiple' ? Array.from(event.target.selectedOptions).map(option => option.value) : event.target.value)}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>,
}));

let container, root;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks(); localStorage.clear();
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [{ id: '1', DeviceName: 'UPS', DeviceLastData: '{"Current":0}' }] });
    httpsend.getDataVideo.mockResolvedValue(null);
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

const shape = () => ({ id: 'button', x: 0, y: 0, draggable: true, moduleJson: { attrs: { moduleAttr: [] }, children: [] } });
const bindingButton = () => Array.from(container.querySelectorAll('button')).find(button => button.textContent === t('auto.k0475'));

test('saves a multi-device event and reopens its configuration after serialization', async () => {
    let current = shape();
    const onChange = jest.fn(next => { current = JSON.parse(JSON.stringify(next)); root.render(<ElementAttr dragShape={current} onChange={onChange} />); });
    await act(async () => root.render(<ElementAttr dragShape={current} onChange={onChange} />));
    await act(async () => Simulate.click(bindingButton()));
    const eventType = container.querySelector('#chooseClick select');
    await act(async () => Simulate.change(eventType, { target: { value: 'dataDetails' } }));
    const deviceSelect = container.querySelector('.data-details-device-select select');
    const option = deviceSelect.options[0]; option.selected = true;
    act(() => Simulate.change(deviceSelect));
    act(() => Simulate.click(container.querySelector('#chooseClick .layui-layer-btn button')));
    expect(current.clickEvnt[0].dataDetails.devices).toEqual([{ id: '1', name: 'UPS', sourceHost: '' }]);
    await act(async () => Simulate.click(bindingButton()));
    expect(container.querySelector('#chooseClick select').value).toBe('dataDetails');
    expect(container.querySelector('.data-details-device-select select').selectedOptions[0].textContent).toBe('UPS');
    // Cancelled draft selections must not change the saved event.
    option.selected = false;
    act(() => Simulate.change(container.querySelector('.data-details-device-select select'), { target: { selectedOptions: [] } }));
    act(() => Simulate.click(container.querySelector('#chooseClick .layui-layer-setwin')));
    expect(current.clickEvnt[0].dataDetails.devices).toHaveLength(1);
    await act(async () => Simulate.click(bindingButton()));
    expect(container.querySelector('.data-details-device-select select').selectedOptions).toHaveLength(1);
});

test('a preview button opens details before entering the device command path', async () => {
    const current = { ...shape(), clickEvnt: [{ dataDetails: { mode: 'devices', devices: [{ id: '1', name: 'UPS' }] } }] };
    current.moduleJson.attrs.popupBackgroundColor = '#245640';
    await act(async () => root.render(<PreviewElement shapeProps={current} id="button" wscale={.5} wheight={650} wwidth={1100} />));
    act(() => Simulate.click(container.querySelector('.qa-konva-group')));
    expect(container.querySelector('[role="dialog"]').textContent).toContain('UPS');
    expect(container.querySelector('[role="dialog"]').getAttribute('data-background')).toBe('#245640');
    expect(httpsend.getData).not.toHaveBeenCalled();
    act(() => Simulate.click(container.querySelector('[role="dialog"] button')));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
});
