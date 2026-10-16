import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import DataTextInfoCardDialog from './DataTextInfoCardDialog';
import httpsend from '../Assets/httpsend';

jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));
jest.mock('antd', () => ({ Modal: ({ children }) => <section>{children}</section> }));
jest.mock('./DataDetailsHistoryDialog', () => ({ __esModule: true, default: ({ target, backgroundColor }) => <section className="resolved-history" data-background={backgroundColor}>{JSON.stringify(target)}</section> }));
let root, container;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks(); localStorage.clear();
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

test.each(['device', 'custom'])('loads names and units for legacy %s bindings before opening history', async kind => {
    const custom = kind === 'custom';
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [custom ? { id: '9', ParamName: 'Total current', Unit: 'A' } : { id: '7', DeviceName: 'UPS' }] });
    const target = { kind, name: 'Fallback', sourceHost: '192.168.0.22:8086', ...(custom ? { paramId: '9' } : { deviceId: '7' }) };
    await act(async () => root.render(<DataTextInfoCardDialog target={target} backgroundColor="#f5eddb" onClose={() => {}} />));
    expect(container.querySelector('.resolved-history').getAttribute('data-background')).toBe('#f5eddb');
    const resolved = JSON.parse(container.querySelector('.resolved-history').textContent);
    expect(resolved).toMatchObject(custom ? { paramId: '9', name: 'Total current', unit: 'A' } : { deviceId: '7', deviceName: 'UPS' });
    expect(httpsend.getDataFrom).toHaveBeenCalledWith(target.sourceHost, custom ? 'GetParamListKey' : 'GetDeviceListKey', { ComboBox: 'all' });
    expect(target.name).toBe('Fallback');
});

test('still opens the bound history target if optional metadata is unavailable', async () => {
    httpsend.getDataFrom.mockRejectedValue(new Error('Unavailable'));
    const target = { kind: 'device', deviceId: '7', name: 'Current', cmdtype: 'A1', sourceHost: '' };
    await act(async () => root.render(<DataTextInfoCardDialog target={target} onClose={() => {}} />));
    expect(JSON.parse(container.querySelector('.resolved-history').textContent)).toEqual(target);
});
