import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import TextBox from './TextBox';
import TextBoxEditor from './TextBoxEditor';
import basic from './Data/BasicComponents.json';
import { readTextBox, updateTextBox } from './textBoxModel';
import { t } from '../i18n';

let mockGroup;
jest.mock('react-konva', () => {
    const React = jest.requireActual('react');
    return {
        Group: props => {
            if (props.name === 'text-box') mockGroup = props;
            return <section data-clip-width={props.clipWidth}>{props.children}</section>;
        },
        Rect: props => <div data-border={JSON.stringify(props)} />,
        Text: React.forwardRef((props, ref) => {
            React.useImperativeHandle(ref, () => ({
                measureSize: value => ({ width: value.length * 10 }),
                textArr: [{ text: props.ellipsis ? 'Long...' : props.text, width: 70 }],
            }));
            return <div data-text={JSON.stringify(props)} />;
        }),
    };
});
jest.mock('react-konva-utils', () => ({ Html: ({ children }) => <div>{children}</div> }));

beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

test.each(['wrap', 'clip', 'ellipsis'])('renders %s overflow and a rounded fill with borders disabled', overflow => {
    const container = document.createElement('div'), root = createRoot(container);
    const shape = updateTextBox(JSON.parse(JSON.stringify(basic[0])), {
        width: 180, height: 80, padding: 8, overflow, backgroundColor: '#123456', cornerRadius: 100, borderEnabled: false,
    });
    try {
        act(() => root.render(<TextBox shape={shape} attrs={{ ...shape.moduleJson.children[0].attrs, text: 'Long text value' }} />));
        expect(JSON.parse(container.querySelector('[data-border]').dataset.border))
            .toMatchObject({ fill: '#123456', cornerRadius: 40, strokeEnabled: false });
        expect(JSON.parse(container.querySelector('[data-text]').dataset.text))
            .toMatchObject({ wrap: overflow === 'wrap' ? 'word' : 'none', ellipsis: overflow === 'ellipsis', fontSize: 18 });
    } finally { act(() => root.unmount()); }
});

test.each([false, true])('shows current full text only for truncated ellipsis and dismisses on leave or pointer down (Firefox %s)', isFirefox => {
    const container = document.createElement('div'), root = createRoot(container);
    let shape = updateTextBox(JSON.parse(JSON.stringify(basic[1])), { width: 100, height: 50, padding: 8, overflow: 'ellipsis' });
    const render = text => root.render(<TextBox shape={shape} attrs={{ ...shape.moduleJson.children[0].attrs, text }} isFirefox={isFirefox} />);
    const enter = () => act(() => mockGroup.onMouseEnter({ evt: { clientX: 40, clientY: 80, buttons: 0 } }));
    try {
        act(() => render('Long dynamic value <img src=x>'));
        enter();
        expect(document.querySelector('[role="tooltip"]').textContent).toBe('Long dynamic value <img src=x>');
        expect(document.querySelector('[role="tooltip"] img')).toBeNull();
        act(() => render('Updated dynamic value'));
        expect(document.querySelector('[role="tooltip"]').textContent).toBe('Updated dynamic value');
        act(() => mockGroup.onMouseDown());
        expect(document.querySelector('[role="tooltip"]')).toBeNull();
        enter();
        act(() => mockGroup.onMouseLeave());
        expect(document.querySelector('[role="tooltip"]')).toBeNull();
        act(() => render('Short'));
        enter();
        expect(document.querySelector('[role="tooltip"]')).toBeNull();
        act(() => render('One\nTwo\nThree\nFour'));
        enter();
        expect(document.querySelector('[role="tooltip"]').textContent).toBe('One\nTwo\nThree\nFour');
        shape = updateTextBox(shape, { overflow: 'clip' });
        act(() => render('A long clipped value'));
        enter();
        expect(document.querySelector('[role="tooltip"]')).toBeNull();
    } finally { act(() => root.unmount()); }
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
});

test.each([0, 1])('edits overflow, fill transparency and radius while preserving the mounted color picker for %s', index => {
    const container = document.createElement('div'); document.body.appendChild(container);
    const root = createRoot(container);
    let shape = JSON.parse(JSON.stringify(basic[index]));
    const render = () => root.render(<TextBoxEditor shape={shape} onChange={next => { shape = JSON.parse(JSON.stringify(next)); render(); }} />);
    const field = name => container.querySelector('[aria-label="' + t('textBox.' + name) + '"]');
    try {
        act(render);
        expect(field('overflow')).not.toBeNull();
        expect(field('backgroundTransparent').checked).toBe(true);
        for (const value of ['wrap', 'clip', 'ellipsis']) {
            act(() => Simulate.change(field('overflow'), { target: { value } }));
            expect(readTextBox(shape).overflow).toBe(value);
        }
        const color = field('backgroundColor'); color.focus();
        for (const value of ['#123456', '#abcdef']) {
            act(() => Simulate.change(color, { target: { value } }));
            expect(field('backgroundColor')).toBe(color);
            expect(document.activeElement).toBe(color);
            expect(readTextBox(shape).backgroundColor).toBe(value);
            expect(field('backgroundTransparent').checked).toBe(false);
        }
        act(() => Simulate.change(field('cornerRadius'), { target: { value: '16' } }));
        expect(readTextBox(shape).cornerRadius).toBe(16);
        act(() => Simulate.change(field('backgroundTransparent'), { target: { checked: true } }));
        expect(readTextBox(shape).backgroundColor).toBe('transparent');
        act(() => root.render(null)); act(render);
        expect(field('backgroundTransparent').checked).toBe(true);
        expect(field('cornerRadius').value).toBe('16.00');
        expect(field('overflow').value).toBe('ellipsis');
    } finally { act(() => root.unmount()); container.remove(); }
});
