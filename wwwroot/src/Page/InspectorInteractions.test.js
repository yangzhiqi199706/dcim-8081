import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ElementSvg from './ElementSvg';
import WetRowsEditor from './WetRowsEditor';
import templates from './Data/ScreenTemplate.json';
import { initializeWetRows } from './wetRows';
import { t } from '../i18n';
import httpsend from '../Assets/httpsend';

jest.mock('../Assets/httpsend', () => ({ getDataLocal: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('antd', () => ({ Button: ({ children, ...props }) => <button {...props}>{children}</button> }));

let container, root;
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    httpsend.getDataLocal.mockResolvedValue({ data: [] });
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

test('reflects external background changes, handles broken thumbnails, and removes images using the existing color value', async () => {
    const onChange = jest.fn();
    const render = (imgUrl) => root.render(<ElementSvg imgUrl={imgUrl} alarmCatch="2" onChange={onChange} onSelChange={() => {}} />);
    await act(async () => render('Images/uploads/room.png'));
    const preview = container.querySelector('.inspector-background-preview img');
    expect(preview).not.toBeNull();
    act(() => Simulate.error(preview));
    expect(container.textContent).toContain(t('inspector.imageFailed'));
    act(() => Simulate.click(container.querySelector('[data-background-remove]')));
    expect(onChange).toHaveBeenLastCalledWith('#ffffff');
    await act(async () => render('#062247'));
    expect(container.querySelector('input[type="color"]').value).toBe('#062247');
    expect(container.querySelector('[data-background-mode="color"]').getAttribute('aria-pressed')).toBe('true');
});

test('shows truthful row binding states and unbinds only the target row without changing defaults', async () => {
    let current = JSON.parse(JSON.stringify(templates[0].moduleJson)); initializeWetRows(current);
    const rows = current.children[0].attrs.rows;
    current.attrs.dataKey = [{ rowId: rows[0].id, key: '7', name: 'Room temperature', sourceHost: '192.168.0.22' }];
    const onBind = jest.fn();
    const render = () => root.render(<WetRowsEditor moduleJson={current} onChange={next => { current = next; render(); }} onBind={onBind} />);
    await act(async () => render());
    const cards = container.querySelectorAll('.wet-row-editor');
    expect(cards[0].querySelector('.inspector-binding-state').textContent).toContain('Room temperature');
    expect(cards[1].querySelector('.inspector-binding-state').textContent).toContain(t('inspector.unbound'));
    const defaults = JSON.stringify(current.children[0].attrs.rows);
    act(() => Simulate.click(cards[0].querySelectorAll('.wet-row-actions button')[1]));
    expect(current.attrs.dataKey).toEqual([]);
    expect(JSON.stringify(current.children[0].attrs.rows)).toBe(defaults);
    act(() => Simulate.click(cards[1].querySelector('.wet-row-actions button')));
    expect(onBind).toHaveBeenLastCalledWith(rows[1].id);
});
