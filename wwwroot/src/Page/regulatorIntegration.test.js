import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ElementAttr from './ElementAttr';
import components from './Data/BasicComponents.json';
import { getPaletteIcon } from './paletteIcons';
import httpsend from '../Assets/httpsend';
import { t, localizeDeep } from '../i18n';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('antd', () => ({ Button: ({ children }) => <button>{children}</button>, Select: () => null }));

test.each(['temperature', 'humidity'])('persists independent %s configuration through the actual inspector and palette', async kind => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    const definition = components.find(item => item.moduleJson.children[0].attrs.name === kind + 'Regulator');
    expect(getPaletteIcon(definition)).toBe(`Images/icon/palette/${kind}-regulator.svg`);
    let shape = { ...localizeDeep(JSON.parse(JSON.stringify(definition))), id: kind, x: 50, y: 60, scaleX: 1, scaleY: 1 };
    expect(shape.moduleName).toBe(t(`regulator.${kind}Title`));
    expect(shape.moduleJson.attrs.regulator.tiers.every(tier => tier.command === '')).toBe(true);
    const host = document.createElement('div');document.body.appendChild(host);const root = createRoot(host);
    const update = jest.fn(next => { shape = JSON.parse(JSON.stringify(next)); render(); });
    const render = () => root.render(<ElementAttr dragShape={shape} onChange={update} />);
    const field = name => host.querySelector(`[aria-label="${t('regulator.' + name)}"]`);
    try {
        await act(async () => render());
        expect(field('showState').checked).toBe(true);
        act(() => Simulate.change(field('showState'), { target: { checked: false } }));
        const title = field('title');title.focus();
        act(() => Simulate.change(title, { target: { value: 'Independent title' } }));
        expect(field('title')).toBe(title);
        expect(document.activeElement).toBe(title);
        expect(update.mock.calls.every(call => call.length === 1)).toBe(true);
        await act(async () => root.render(null));
        await act(async () => render());
        expect(field('showState').checked).toBe(false);
        expect(field('title').value).toBe('Independent title');
        expect(shape.moduleJson.children[0].attrs.kind).toBe(kind);
        expect(shape.moduleJson.attrs.regulator.kind).toBe(kind);
    } finally { act(() => root.unmount());host.remove(); }
});
