import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import TextBox from './TextBox';
import TextBoxEditor from './TextBoxEditor';
import basic from './Data/BasicComponents.json';
import { readTextBox, updateTextBox, resizeTextBox } from './textBoxModel';
import { captureTextStyle, applyTextStyleToSelection } from './textStyleClipboard';
import { t, setLocale, getLocale } from '../i18n';

jest.mock('react-konva', () => {
    const React = jest.requireActual('react');
    return { Group: ({ children }) => <section>{children}</section>, Rect: () => null,
        Text: React.forwardRef((props, ref) => {
            React.useImperativeHandle(ref, () => ({ measureSize: value => ({ width: value.length * 9 }), textArr: [{ text: props.text }] }));
            return <div data-text={JSON.stringify(props)} />;
        }) };
});
jest.mock('react-konva-utils', () => ({ Html: ({ children }) => <div>{children}</div> }));
const shape = index => ({ ...JSON.parse(JSON.stringify(basic[index])), id: String(index) });

test('labels every independent padding control in both supported locales', () => {
    const previous = getLocale();
    try {
        for (const locale of ['zh-CN', 'en-US']) {
            setLocale(locale);
            for (const field of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']) {
                const key = 'textBox.' + field;
                expect(t(key)).not.toBe(key);
                expect(t(key).trim()).not.toBe('');
            }
        }
    } finally { setLocale(previous); }
});

test.each([0, 1])('keeps legacy uniform padding, independent sides, resize and copied styles for kind %s', index => {
    const old = shape(index), original = JSON.stringify(old);
    expect(readTextBox(old)).toMatchObject({ paddingTop: 10, paddingRight: 10, paddingBottom: 10, paddingLeft: 10 });
    const next = updateTextBox(old, { width: 260, height: 110, paddingTop: 5, paddingRight: 15, paddingBottom: 25, paddingLeft: 35 });
    const expected = { paddingTop: 5, paddingRight: 15, paddingBottom: 25, paddingLeft: 35 };
    expect(readTextBox(JSON.parse(JSON.stringify(next)))).toMatchObject(expected);
    expect(readTextBox(updateTextBox(next, { borderEnabled: true }))).toMatchObject(expected);
    expect(readTextBox(resizeTextBox({ ...next, scaleX: 2, scaleY: 2 }))).toMatchObject(expected);
    expect(readTextBox(updateTextBox(next, { paddingLeft: -3, paddingTop: NaN }))).toMatchObject(expected);
    expect(readTextBox(updateTextBox(next, { padding: 7 }))).toMatchObject({ paddingTop: 7, paddingRight: 7, paddingBottom: 7, paddingLeft: 7 });
    const [pasted] = applyTextStyleToSelection([shape(1)], ['1'], captureTextStyle(next));
    expect(readTextBox(pasted)).toMatchObject(expected);
    expect(JSON.stringify(old)).toBe(original);
});

test.each([false, true])('uses the asymmetric content area in canvas and Firefox fallback: %s', isFirefox => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'), root = createRoot(container);
    const value = updateTextBox(shape(0), { width: 260, height: 110, paddingTop: 5, paddingRight: 15, paddingBottom: 25, paddingLeft: 35,
        align: 'right', verticalAlign: 'bottom' });
    try {
        act(() => root.render(<TextBox shape={value} attrs={{ ...value.moduleJson.children[0].attrs, text: 'Text' }} isFirefox={isFirefox} />));
        expect(JSON.parse(container.querySelector('[data-text]').dataset.text)).toMatchObject({ x: 35, y: 5, width: 210, height: 80, padding: 0,
            fontSize: 18, align: 'right', verticalAlign: 'bottom' });
        if (isFirefox) {
            const fallback = container.querySelector('.text-box-fallback');
            expect(fallback.style.padding).toBe('5px 15px 25px 35px');
            expect(fallback.firstChild.style.textAlign).toBe('right');
        }
    } finally { act(() => root.unmount()); }
});

test('edits the four padding inputs independently for a borderless data text', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div'), root = createRoot(container);
    let current = updateTextBox(shape(1), { borderEnabled: false });
    const render = () => root.render(<TextBoxEditor shape={current} onChange={next => { current = next; render(); }} />);
    try {
        act(render);
        for (const [field, value] of [['paddingTop', 1], ['paddingRight', 2], ['paddingBottom', 3], ['paddingLeft', 4]]) {
            const input = container.querySelector('[aria-label="' + t('textBox.' + field) + '"]');
            expect(input).not.toBeNull();
            act(() => Simulate.change(input, { target: { value: String(value) } }));
            act(() => Simulate.blur(input));
        }
        expect(readTextBox(current)).toMatchObject({ paddingTop: 1, paddingRight: 2, paddingBottom: 3, paddingLeft: 4, borderEnabled: false });
    } finally { act(() => root.unmount()); }
});
