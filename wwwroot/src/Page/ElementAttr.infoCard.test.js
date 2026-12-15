import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ElementAttr from './ElementAttr';
import basicComponents from './Data/BasicComponents.json';
import httpsend from '../Assets/httpsend';
import templates from './Data/ScreenTemplate.json';
import { t, localizeDeep } from '../i18n';
import fs from 'fs';
import path from 'path';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('antd', () => ({ message: { error: jest.fn() }, Button: ({ children }) => <button>{children}</button>, Select: () => <div /> }));

test.each([0, 1])('edits transparent borders and prioritizes the data binding card for text kind %s', async index => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataVideo.mockResolvedValue(null);
    const container = document.createElement('div'); const root = createRoot(container);
    let current = { ...localizeDeep(JSON.parse(JSON.stringify(basicComponents[index]))), id: 'transparent-box' };
    const render = () => root.render(<ElementAttr dragShape={current} onChange={next => { current = JSON.parse(JSON.stringify(next)); render(); }} />);
    const field = name => container.querySelector('[aria-label="' + t('textBox.' + name) + '"]');
    try {
        await act(async () => render());
        if (index === 1) {
            const sections = [...container.querySelectorAll('details > summary')].map(node => node.textContent);
            expect(sections[0]).toBe(current.moduleJson.attrs.moduleAttr[0].attrGroupName);
            expect(sections[1]).toBe(current.moduleJson.attrs.moduleAttr[1].attrGroupName);
            expect(sections[2]).toBe(t('inspector.data'));
        } else {
            const sections = [...container.querySelectorAll('details > summary')].map(node => node.textContent);
            expect(sections[0]).toBe(current.moduleJson.attrs.moduleAttr[1].attrGroupName);
            expect(sections[1]).toBe(t('inspector.data'));
        }
        expect(field('borderTransparent')).not.toBeNull();
        expect(field('borderTransparent').checked).toBe(true);
        act(() => Simulate.change(field('borderEnabled'), { target: { checked: true } }));
        expect(current.moduleJson.attrs.textBox.borderColor).toBe('transparent');
        act(() => Simulate.change(field('borderColor'), { target: { value: '#315f9e' } }));
        expect(field('borderTransparent').checked).toBe(false);
        act(() => Simulate.change(field('borderTransparent'), { target: { checked: true } }));
        expect(current.moduleJson.attrs.textBox.borderColor).toBe('transparent');
        await act(async () => root.render(null)); await act(async () => render());
        expect(field('borderTransparent').checked).toBe(true);
        act(() => Simulate.change(field('borderTransparent'), { target: { checked: false } }));
        expect(current.moduleJson.attrs.textBox.borderColor).toMatch(/^#[0-9a-f]{6}$/i);
        act(() => Simulate.change(field('borderColor'), { target: { value: '#e4f3f7' } }));
        expect(current.moduleJson.attrs.textBox.borderColor).toBe('#e4f3f7');
    } finally { act(() => root.unmount()); }
});

test.each([0, 1])('edits legacy text box geometry, border and alignment without refreshing the mounted inspector for %s', async index => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataVideo.mockResolvedValue(null);
    const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
    let current = { ...JSON.parse(JSON.stringify(basicComponents[index])), id: 'legacy-box' };
    const update = jest.fn(next => { current = JSON.parse(JSON.stringify(next)); render(); });
    const render = () => root.render(<ElementAttr dragShape={current} onChange={update} />);
    const field = name => container.querySelector('[aria-label="' + t('textBox.' + name) + '"]');
    try {
        await act(async () => render());
        const color = field('borderColor'); color.focus();
        for (const value of ['#315f9e', '#e4f3f7']) {
            act(() => Simulate.change(color, { target: { value } }));
            expect(field('borderColor')).toBe(color);
            expect(document.activeElement).toBe(color);
        }
        for (const [name, value] of [['width', '280'], ['height', '120'], ['padding', '12'], ['borderWidth', '3'], ['borderStyle', 'dotted'], ['align', 'right'], ['verticalAlign', 'bottom']])
            act(() => Simulate.change(field(name), { target: { value } }));
        act(() => Simulate.change(field('borderEnabled'), { target: { checked: true } }));
        expect(current.moduleJson).toMatchObject({ width: 280, height: 120, attrs: { textBox: { borderEnabled: true, borderColor: '#e4f3f7', borderWidth: 3, borderStyle: 'dotted' } } });
        expect(current.moduleJson.children[0].attrs).toMatchObject({ padding: 12, align: 'right', verticalAlign: 'bottom', width: 280, height: 120 });
        expect(update.mock.calls.every(call => call.length === 1)).toBe(true);
        await act(async () => root.render(null)); await act(async () => render());
        expect(field('borderColor').value).toBe('#e4f3f7');
        expect(field('align').value).toBe('right');
    } finally { act(() => root.unmount()); container.remove(); }
});

test.each(['alarm', 'text', 'button'])('keeps the native color input mounted during consecutive %s popup color edits', async kind => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    httpsend.getData.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataFrom.mockResolvedValue({ code: 100, data: [] });
    httpsend.getDataVideo.mockResolvedValue(null);
    const source = fs.readFileSync(path.join(__dirname, 'DesignerApp.js'), 'utf8');
    const start = source.indexOf('const handleShapeChange = ');
    const handler = source.slice(start, source.indexOf('const handleBatchHostBindingChange = ', start));
    const template = kind === 'alarm' ? templates.find(item => item.moduleJson.children[0].className === 'alarmList') : basicComponents[kind === 'text' ? 1 : 0];
    const initial = { ...JSON.parse(JSON.stringify(template)), id: 'drag-color-' + kind };
    if (kind === 'button') initial.clickEvnt = [{ dataDetails: { mode: 'devices', devices: [{ id: '7', name: 'UPS' }] } }];
    const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
    const context = {
        images: [initial], imagesRef: { current: [initial] }, history: [],
        pendingDragFollowerIdsRef: { current: new Set() },
        multiDragRef: { current: { active: false } },
        selectedIdsRef: { current: [] }, selectedIdRef: { current: initial.id },
        setImages: jest.fn(), setChart: jest.fn(), selectShapes: jest.fn(),
        setSelectedId: jest.fn(), commitMultiDragPositions: jest.fn(), setTimeout: jest.fn(),
    };
    function InspectorHarness() {
        const [selected, setSelected] = React.useState(initial);
        context.setDragShape = setSelected;
        const commit = new Function(...Object.keys(context), `${handler}; return handleShapeChange;`)(...Object.values(context));
        return selected && <ElementAttr dragShape={selected} onChange={commit} />;
    }
    try {
        await act(async () => root.render(<InspectorHarness />));
        const input = container.querySelector('#popup-background-color');
        input.focus();
        for (const value of ['#315f9e', '#4b80bb', '#e4f3f7']) {
            act(() => Simulate.change(input, { target: { value } }));
            expect(container.querySelector('#popup-background-color')).toBe(input);
            expect(document.activeElement).toBe(input);
            expect(input.value).toBe(value);
            expect(context.imagesRef.current[0].moduleJson.attrs.popupBackgroundColor).toBe(value);
        }
        expect(context.selectedIdRef.current).toBe(initial.id);
        expect(context.setTimeout).not.toHaveBeenCalled();
    } finally { act(() => root.unmount()); container.remove(); }
});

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

test.each(['alarm', 'text', 'button'])('persists and resets popup background for %s without changing data bindings or click actions', async kind => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
    const template = kind === 'alarm' ? templates.find(item => item.moduleJson.children[0].className === 'alarmList') : basicComponents[kind === 'text' ? 1 : 0];
    let current = { ...JSON.parse(JSON.stringify(template)), id: 'popup-' + kind };
    if (kind === 'button') current.clickEvnt = [{ dataDetails: { mode: 'devices', devices: [{ id: '7', name: 'UPS' }] } }];
    const children = JSON.stringify(current.moduleJson.children), actions = JSON.stringify(current.clickEvnt);
    const render = () => root.render(<ElementAttr dragShape={current} onChange={next => { current = JSON.parse(JSON.stringify(next)); render(); }} />);
    try {
        await act(async () => render());
        const input = () => container.querySelector('[aria-label="' + t('popupAppearance.backgroundColor') + '"]');
        expect(input()).not.toBeNull();
        act(() => Simulate.change(input(), { target: { value: '#f5eddb' } }));
        expect(current.moduleJson.attrs.popupBackgroundColor).toBe('#f5eddb');
        await act(async () => root.render(null)); await act(async () => render());
        expect(input().value).toBe('#f5eddb');
        expect(JSON.stringify(current.moduleJson.children)).toBe(children);
        expect(JSON.stringify(current.clickEvnt)).toBe(actions);
        act(() => Simulate.click(container.querySelector('.popup-appearance-reset')));
        expect(current.moduleJson.attrs.popupBackgroundColor).toBe('');
    } finally { act(() => root.unmount()); container.remove(); }
});
