import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import TextBox from './TextBox';
import basic from './Data/BasicComponents.json';
import { updateTextBox } from './textBoxModel';

jest.mock('react-konva', () => {
    const React = jest.requireActual('react');
    return { Group: ({ children }) => <section>{children}</section>,
        Rect: props => <div data-border={JSON.stringify(props)} />,
        Text: React.forwardRef((props, ref) => {
            React.useImperativeHandle(ref, () => ({ measureSize: value => ({ width: value.length * 9 }), textArr: props.text.split('\n').map(text => ({ text })) }));
            return <div data-text={JSON.stringify(props)} />;
        }) };
});
jest.mock('react-konva-utils', () => ({ Html: ({ children }) => <div>{children}</div> }));

test.each(['left', 'center', 'right'])('renders a separate inset border and all vertical alignments with horizontal %s', align => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'); const root = createRoot(container);
    try {
        for (const verticalAlign of ['top', 'middle', 'bottom']) {
            const shape = updateTextBox(JSON.parse(JSON.stringify(basic[1])), { width: 260, height: 110, padding: 6, align, verticalAlign,
                borderEnabled: true, borderColor: '#ff0000', borderWidth: 4, borderStyle: 'dashed' });
            act(() => root.render(<TextBox shape={shape} attrs={{ ...shape.moduleJson.children[0].attrs, text: '23.4 A' }} />));
            const border = JSON.parse(container.querySelector('[data-border]').dataset.border);
            const text = JSON.parse(container.querySelector('[data-text]').dataset.text);
            expect(border).toMatchObject({ x: 2, y: 2, width: 256, height: 106, stroke: '#ff0000', strokeWidth: 4, dash: [16, 8] });
            expect(text).toMatchObject({ width: 260, height: 110, padding: 6, text: '23.4 A', align, verticalAlign, fill: '#ffffff' });
            expect(text.stroke).toBeUndefined();
        }
    } finally { act(() => root.unmount()); }
});

test('Firefox fallback aligns multiline text inside the same fixed box and honors border hiding', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'); const root = createRoot(container);
    try {
        const shape = updateTextBox(JSON.parse(JSON.stringify(basic[0])), { width: 250, height: 100, align: 'right', verticalAlign: 'bottom', padding: 8, borderEnabled: false });
        act(() => root.render(<TextBox shape={shape} attrs={{ ...shape.moduleJson.children[0].attrs, text: 'First\nSecond' }} isFirefox />));
        const box = container.querySelector('.text-box-fallback');
        expect(box.style.height).toBe('100px');
        expect(box.style.justifyContent).toBe('flex-end');
        expect(box.style.padding).toBe('8px');
        expect(box.firstChild.style.textAlign).toBe('right');
        expect(box.textContent).toContain('First\nSecond');
        expect(JSON.parse(container.querySelector('[data-border]').dataset.border).strokeEnabled).toBe(false);
    } finally { act(() => root.unmount()); }
});
