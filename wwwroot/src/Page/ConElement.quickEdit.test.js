import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ConElement from './ConElement';
import basic from './Data/BasicComponents.json';
import { updateTextBox } from './textBoxModel';

let mockHandlers;
jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('use-image', () => () => [null]);
jest.mock('./WetHtml2', () => () => null);
jest.mock('./TextBox', () => () => <div />);
jest.mock('react-konva-utils', () => ({ Html: ({ children }) => <div>{children}</div> }));
jest.mock('react-konva', () => {
    const React = jest.requireActual('react');
    return {
        Group: React.forwardRef((props, ref) => {
            mockHandlers = props;
            React.useImperativeHandle(ref, () => ({}));
            return <section>{props.children}</section>;
        }),
        Transformer: React.forwardRef((props, ref) => {
            React.useImperativeHandle(ref, () => ({ nodes() {}, forceUpdate() {}, getLayer: () => ({ batchDraw() {} }) }));
            return null;
        }), Image: () => null, Rect: () => null,
    };
});

function mount(index, border, options = {}) {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: 'Firefox' });
    let shape = { ...JSON.parse(JSON.stringify(basic[index])), id: 'quick-text', draggable: !options.locked };
    if (border !== undefined) shape = updateTextBox(shape, { borderEnabled: border });
    const root = createRoot(document.createElement('div')), onTextQuickEdit = jest.fn();
    act(() => root.render(<ConElement id={shape.id} shapeProps={shape} isSelected={false} onSelect={() => {}}
        onChange={() => {}} toolType={null} isSimulationMode={!!options.simulation} onTextQuickEdit={onTextQuickEdit} />));
    let time = 1000;
    const click = (button, move = 0, ctrlKey = false) => {
        const event = { evt: { button, ctrlKey, clientX: 50, clientY: 50, timeStamp: time, preventDefault: jest.fn() } };
        act(() => mockHandlers.onMouseDown(event));
        act(() => mockHandlers.onMouseUp({ ...event, evt: { ...event.evt, clientX: 50 + move } }));
        time += 100;
    };
    return { shape, onTextQuickEdit, click, unmount: () => {
        act(() => root.unmount());
        if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent);
        else delete window.navigator.userAgent;
    } };
}

test.each([undefined, false, true])('supports both text kinds with border state %s without changing the shape on a single click', border => {
    for (const index of [0, 1]) {
        const { shape, onTextQuickEdit, click, unmount } = mount(index, border);
        const original = JSON.stringify(shape);
        try {
            expect(typeof mockHandlers.onMouseUp).toBe('function');
            click(0); expect(onTextQuickEdit).not.toHaveBeenCalled();
            click(0); expect(onTextQuickEdit).toHaveBeenLastCalledWith(shape.id, index ? 'binding' : 'text');
            onTextQuickEdit.mockClear();
            click(2); expect(onTextQuickEdit).not.toHaveBeenCalled();
            click(2);
            expect(onTextQuickEdit).not.toHaveBeenCalled();
            click(0, 0, true); click(0, 0, true);
            expect(onTextQuickEdit).toHaveBeenLastCalledWith(shape.id, 'text');
            expect(JSON.stringify(shape)).toBe(original);
        } finally { unmount(); }
    }
});

test.each([{ locked: true }, { simulation: true }])('blocks edits when unavailable: %j', options => {
    const { onTextQuickEdit, click, unmount } = mount(1, true, options);
    try {
        expect(typeof mockHandlers.onMouseUp).toBe('function');
        click(0); click(0); click(2); click(2);
        expect(onTextQuickEdit).not.toHaveBeenCalled();
    } finally { unmount(); }
});

test('does not treat mixed mouse buttons or pointer drags as a double click and suppresses the data text context menu', () => {
    const { onTextQuickEdit, click, unmount } = mount(1, false);
    try {
        expect(typeof mockHandlers.onMouseUp).toBe('function');
        click(0); click(2); click(0); click(2);
        expect(onTextQuickEdit).not.toHaveBeenCalled();
        click(0, 30); click(0, 30);
        expect(onTextQuickEdit).not.toHaveBeenCalled();
        const event = { evt: { preventDefault: jest.fn() } };
        act(() => mockHandlers.onContextMenu(event));
        expect(event.evt.preventDefault).toHaveBeenCalled();
    } finally { unmount(); }
});

test('does not combine clicks with different Ctrl states', () => {
    const { onTextQuickEdit, click, unmount } = mount(1, true);
    try {
        click(0, 0, false); click(0, 0, true);
        expect(onTextQuickEdit).not.toHaveBeenCalled();
    } finally { unmount(); }
});
