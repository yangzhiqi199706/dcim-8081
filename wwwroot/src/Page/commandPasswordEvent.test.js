import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import bcrypt from 'bcryptjs';
import ElementAttr from './ElementAttr';
import PreviewElement from './PreviewElement';
import { t } from '../i18n';
import httpsend from '../Assets/httpsend';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('react-konva', () => ({ Group: jest.requireActual('react').forwardRef(({ children, onClick, onTap }, ref) => <div ref={ref} className="qa-command-component" onClick={onClick}>
    <button className="qa-tap" onClick={event => { event.stopPropagation(); onTap(event); }}>Tap</button>{children}</div>), Rect: () => null }));
jest.mock('react-konva-utils', () => ({ Html: ({ children }) => <div>{children}</div> }));
jest.mock('./PreviewImage', () => () => null);
jest.mock('./PreviewGif', () => () => null);
jest.mock('./DataTextInfoCardDialog', () => ({ __esModule: true, default: () => null }), { virtual: true });
jest.mock('antd', () => ({
    message: { error: jest.fn(), success: jest.fn() },
    Button: ({ children, onClick, disabled, htmlType }) => <button type={htmlType} onClick={onClick} disabled={disabled}>{children}</button>,
    Modal: ({ open, title, children, onCancel, onOk, okText, cancelText, confirmLoading }) => open ? <section role="dialog" aria-label={title}>
        {children}<button className="qa-password-cancel" onClick={onCancel}>{cancelText}</button>
        <button className="qa-password-submit" disabled={confirmLoading} onClick={onOk}>{okText}</button></section> : null,
    Select: ({ options = [], mode, value, defaultValue, onChange }) => <select multiple={mode === 'multiple'} value={value == null ? undefined : value} defaultValue={defaultValue == null ? undefined : defaultValue}
        onChange={event => onChange(mode === 'multiple' ? Array.from(event.target.selectedOptions).map(option => option.value) : event.target.value)}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>,
}));

const credential = { algorithm: 'bcrypt', hash: bcrypt.hashSync('control-code', 10) };
const command = { devkey: '7', command: 'A1', devname: 'UPS', desc: 'Start', src: '' };
const shape = (extra = {}) => ({ id: 'command-button', x: 0, y: 0, draggable: true, tipsVal: '2', clickEvnt: [command],
    moduleJson: { attrs: { moduleAttr: [] }, children: [] }, ...extra });
let root, container;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks(); localStorage.clear();
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataVideo.mockResolvedValue(null);
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const renderPreview = (current, useSlaveId = false) => root.render(<PreviewElement shapeProps={current} id={current.id} wheight={650} wwidth={1100} wscale={1} useSlaveId={useSlaveId} />);
const activate = async () => act(async () => Simulate.click(container.querySelector('.qa-command-component')));
const submitPassword = async value => {
    const input = container.querySelector('[role="dialog"] input[type="password"]');
    act(() => Simulate.change(input, { target: { value } }));
    await act(async () => { Simulate.click(container.querySelector('.qa-password-submit')); await new Promise(resolve => setTimeout(resolve, 300)); });
};
const sentCommands = () => httpsend.getData.mock.calls.filter(([route]) => route === 'CreateDeviceCommandSendKey');

test('command lookups use the current session and never forward it to a slave or audit record', async () => {
    localStorage.setItem('wl', 'designer-session');
    localStorage.setItem('token', 'platform-session');
    await act(async () => renderPreview(shape(), true));
    for (const token of ['platform-session', 'designer-session']) {
        httpsend.getData.mockClear()
            .mockResolvedValueOnce({ code: 100, data: { SlaveID: '17', ServerCode: 'remote' } })
            .mockResolvedValueOnce({ code: 100, data: [{ ServerCode: 'remote', ServerIP: 'slave.test' }] });
        httpsend.getDataFrom.mockClear();
        await activate();
        expect(httpsend.getData.mock.calls).toEqual([
            ['GetDeviceDetailKey', { id: '7', token }],
            ['GetServerListKey', { ComboBox: 'all', token }],
            ['CreateDeviceCommandSendKey', { DevID: '7', Command: 'A1', SendState: '1', RecvData: expect.any(String) }],
        ]);
        expect(httpsend.getDataFrom.mock.calls).toEqual([
            ['slave.test', 'CreateDeviceCommandSendKey', { DevID: '17', Command: 'A1' }, { timeout: 15000 }],
        ]);
        localStorage.removeItem('token');
    }
});

test('a rejected device lookup stops the whole batch and permits a new attempt after login', async () => {
    await act(async () => renderPreview(shape({ clickEvnt: [command, { ...command, devkey: '8' }] })));
    for (const failure of [null, { code: 400, data: [] }]) {
        httpsend.getData.mockClear().mockResolvedValueOnce(failure);
        await activate();
        expect(httpsend.getData.mock.calls).toEqual([['GetDeviceDetailKey', { id: '7', token: '' }]]);
        expect(httpsend.getDataFrom).not.toHaveBeenCalled();
    }
    localStorage.setItem('wl', 'new-session');
    httpsend.getData.mockClear();
    await activate();
    expect(httpsend.getData).toHaveBeenCalledWith('GetDeviceDetailKey', { id: '7', token: 'new-session' });
    expect(sentCommands().map(([, payload]) => payload.DevID)).toEqual(['7', '8']);
    sentCommands().forEach(([, payload]) => expect(payload).not.toHaveProperty('token'));
});

test('a rejected server lookup cannot dispatch to a slave or write a success record', async () => {
    localStorage.setItem('token', 'expired-session');
    httpsend.getData
        .mockResolvedValueOnce({ code: 100, data: { SlaveID: '17', ServerCode: 'remote' } })
        .mockResolvedValueOnce({ code: 400, data: [{ ServerCode: 'remote', ServerIP: 'slave.test' }] });
    await act(async () => renderPreview(shape(), true));
    await activate();
    expect(httpsend.getData).toHaveBeenCalledTimes(2);
    expect(httpsend.getDataFrom).not.toHaveBeenCalled();
    expect(sentCommands()).toHaveLength(0);
});

test('protected clicks and taps require a fresh password, reject mistakes, and do not send on cancel', async () => {
    await act(async () => renderPreview(shape({ commandPassword: credential })));
    await activate();
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
    expect(httpsend.getData).not.toHaveBeenCalled();
    await submitPassword('wrong-code');
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(sentCommands()).toHaveLength(0);
    act(() => Simulate.click(container.querySelector('.qa-password-cancel')));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(sentCommands()).toHaveLength(0);
    await act(async () => Simulate.click(container.querySelector('.qa-tap')));
    expect(container.querySelector('input[type="password"]').value).toBe('');
    await submitPassword('control-code');
    expect(sentCommands()).toHaveLength(1);
    await activate();
    expect(container.querySelector('input[type="password"]').value).toBe('');
    expect(sentCommands()).toHaveLength(1);
});

test('password validation precedes the existing command confirmation and guards the entire command batch', async () => {
    const current = shape({ commandPassword: credential, tipsVal: '1', clickEvnt: [command, { ...command, devkey: '8' }] });
    await act(async () => renderPreview(current));
    await activate(); await submitPassword('control-code');
    expect(sentCommands()).toHaveLength(0);
    const confirmation = container.querySelector('.layui-layer-btn button');
    expect(confirmation).not.toBeNull();
    await act(async () => { Simulate.click(confirmation); Simulate.click(confirmation); });
    expect(sentCommands().map(([, payload]) => payload.DevID)).toEqual(['7', '8']);
    expect(sentCommands().every(([, payload]) => !JSON.stringify(payload).includes('control-code'))).toBe(true);
});

test('legacy buttons without a password keep direct sending and optional confirmation', async () => {
    await act(async () => renderPreview(shape()));
    await activate();
    expect(sentCommands()).toHaveLength(1);
    expect(container.querySelector('input[type="password"]')).toBeNull();
    await act(async () => renderPreview(shape({ tipsVal: '1' })));
    await activate();
    expect(sentCommands()).toHaveLength(1);
    await act(async () => Simulate.click(container.querySelector('.layui-layer-btn button')));
    expect(sentCommands()).toHaveLength(2);
});

test('invalid saved password data fails closed and changing the event cancels a pending challenge', async () => {
    await act(async () => renderPreview(shape({ commandPassword: { algorithm: 'bcrypt', hash: 'invalid' } })));
    await activate(); await submitPassword('control-code');
    expect(sentCommands()).toHaveLength(0);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    await act(async () => renderPreview(shape({ clickEvnt: [{ newlink: 'about:blank' }] })));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(sentCommands()).toHaveLength(0);
});

test('binding editor saves a digest, preserves it when reopened blank, discards canceled edits, and clears it explicitly', async () => {
    let current = shape();
    const render = () => root.render(<ElementAttr dragShape={current} onChange={next => { current = JSON.parse(JSON.stringify(next)); render(); }} />);
    const open = async () => act(async () => Simulate.click(Array.from(container.querySelectorAll('button')).find(button => button.textContent === t('auto.k0475'))));
    const save = async () => act(async () => {
        Simulate.click(container.querySelector('#chooseClick .layui-layer-btn button'));
        await new Promise(resolve => setTimeout(resolve, 300));
    });
    await act(async () => render()); await open();
    let input = container.querySelector('#chooseClick input[type="password"]');
    expect(input).not.toBeNull();
    act(() => Simulate.change(input, { target: { value: 'control-code' } }));
    await save();
    const saved = current.commandPassword;
    expect(saved.algorithm).toBe('bcrypt');
    expect(await bcrypt.compare('control-code', saved.hash)).toBe(true);
    expect(JSON.stringify(current)).not.toContain('control-code');
    await open();
    expect(container.querySelector('#chooseClick input[type="password"]').value).toBe('');
    await save(); expect(current.commandPassword).toEqual(saved);
    await open();
    act(() => Simulate.change(container.querySelector('#chooseClick input[type="password"]'), { target: { value: 'discard-me' } }));
    act(() => Simulate.click(container.querySelector('#chooseClick .layui-layer-setwin')));
    await open();
    expect(container.querySelector('#chooseClick input[type="password"]').value).toBe('');
    expect(current.commandPassword).toEqual(saved);
    act(() => Simulate.click(container.querySelector('[data-command-password-clear]')));
    await save(); expect(current.commandPassword).toBeNull();
});

test('canceling while password verification runs never sends a late command', async () => {
    let resolveCheck;
    const compare = jest.spyOn(bcrypt, 'compare').mockImplementation(() => new Promise(resolve => { resolveCheck = resolve; }));
    try {
        await act(async () => renderPreview(shape({ commandPassword: credential })));
        await activate();
        act(() => Simulate.change(container.querySelector('input[type="password"]'), { target: { value: 'control-code' } }));
        act(() => { Simulate.click(container.querySelector('.qa-password-submit')); Simulate.click(container.querySelector('.qa-password-submit')); });
        expect(compare).toHaveBeenCalledTimes(1);
        act(() => Simulate.click(container.querySelector('.qa-password-cancel')));
        await act(async () => resolveCheck(true));
        expect(sentCommands()).toHaveLength(0);
        expect(container.querySelector('[role="dialog"]')).toBeNull();
    } finally { compare.mockRestore(); }
});

test('only command events show password settings and blank new passwords preserve old behavior', async () => {
    let current = shape();
    const render = () => root.render(<ElementAttr dragShape={current} onChange={next => { current = JSON.parse(JSON.stringify(next)); render(); }} />);
    const open = async () => act(async () => Simulate.click(Array.from(container.querySelectorAll('button')).find(button => button.textContent === t('auto.k0475'))));
    await act(async () => render()); await open();
    await act(async () => { Simulate.click(container.querySelector('#chooseClick .layui-layer-btn button')); });
    expect(current.commandPassword).toBeNull();
    await open();
    act(() => Simulate.change(container.querySelector('#chooseClick select'), { target: { value: 'None' } }));
    expect(container.querySelector('#chooseClick input[type="password"]')).toBeNull();
});

test('replacing the command while verification runs invalidates the earlier authorization', async () => {
    let resolveCheck;
    const compare = jest.spyOn(bcrypt, 'compare').mockImplementation(() => new Promise(resolve => { resolveCheck = resolve; }));
    try {
        await act(async () => renderPreview(shape({ commandPassword: credential })));
        await activate();
        act(() => Simulate.change(container.querySelector('input[type="password"]'), { target: { value: 'control-code' } }));
        act(() => Simulate.click(container.querySelector('.qa-password-submit')));
        await act(async () => renderPreview(shape({ commandPassword: credential, clickEvnt: [{ ...command, command: 'A2' }] })));
        await act(async () => resolveCheck(true));
        expect(sentCommands()).toHaveLength(0);
    } finally { compare.mockRestore(); }
});

test('closing the binding editor while hashing discards the pending password save', async () => {
    let resolveHash;
    const hash = jest.spyOn(bcrypt, 'hash').mockImplementation(() => new Promise(resolve => { resolveHash = resolve; }));
    const onChange = jest.fn();
    try {
        await act(async () => root.render(<ElementAttr dragShape={shape()} onChange={onChange} />));
        await act(async () => Simulate.click(Array.from(container.querySelectorAll('button')).find(button => button.textContent === t('auto.k0475'))));
        act(() => Simulate.change(container.querySelector('#chooseClick input[type="password"]'), { target: { value: 'control-code' } }));
        act(() => Simulate.click(container.querySelector('#chooseClick .layui-layer-btn button')));
        act(() => Simulate.click(container.querySelector('#chooseClick .layui-layer-setwin')));
        await act(async () => resolveHash(credential.hash));
        expect(onChange).not.toHaveBeenCalled();
    } finally { hash.mockRestore(); }
});
