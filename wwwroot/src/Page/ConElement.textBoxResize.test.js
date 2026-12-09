import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ConElement from './ConElement';
import basic from './Data/BasicComponents.json';
import { updateTextBox, readTextBox } from './textBoxModel';

let mockNode, mockHandlers;
jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('use-image', () => () => [null]);
jest.mock('./WetHtml2', () => () => null);
jest.mock('react-konva-utils', () => ({ Html: ({ children }) => <div>{children}</div> }));
jest.mock('./TextBox', () => ({ shape, attrs }) => <div data-box={JSON.stringify({
    width: shape.moduleJson.children[0].attrs.width, height: shape.moduleJson.children[0].attrs.height, fontSize: attrs.fontSize,
})} />);
jest.mock('react-konva', () => {
    const React = jest.requireActual('react');
    return {
        Group: React.forwardRef((props, ref) => {
            mockHandlers = props;
            React.useImperativeHandle(ref, () => mockNode);
            return <section>{props.children}</section>;
        }),
        Transformer: React.forwardRef((props, ref) => {
            React.useImperativeHandle(ref, () => ({ nodes() {}, forceUpdate() {}, getLayer: () => ({ batchDraw() {} }) }));
            return null;
        }),
        Image: () => null, Rect: () => null,
    };
});

function mount({ index = 0, configured = true, locked = false, simulation = false, otherComponent = false } = {}) {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    let shape = { ...JSON.parse(JSON.stringify(basic[index])), id: 'resize-text', x: 20, y: 30, draggable: !locked };
    if (configured) shape = updateTextBox(shape, { width: 300, height: 120, borderEnabled: true, borderColor: '#315f9e', align: 'right', verticalAlign: 'bottom' });
    if (otherComponent) shape.moduleJson.children[0].className = 'Image';
    const scale = { x: 1, y: 1 };
    mockNode = {
        scaleX: value => value === undefined ? scale.x : (scale.x = value),
        scaleY: value => value === undefined ? scale.y : (scale.y = value),
        x: () => 20, y: () => 30, rotation: () => 0, skewX: () => 0, skewY: () => 0,
        width: () => 300, height: () => 120,
    };
    const container = document.createElement('div'), root = createRoot(container), onChange = jest.fn();
    act(() => root.render(<ConElement shapeProps={shape} id={shape.id} isSelected onSelect={() => {}}
        onChange={onChange} toolType={null} isSimulationMode={simulation} />));
    return { shape, container, onChange, scale, unmount: () => act(() => root.unmount()) };
}

test.each([0, 1])('resizes text box %s during pointer movement with a constant rendered font and a single final commit', index => {
    const { shape, container, onChange, scale, unmount } = mount({ index });
    const fontSize = shape.moduleJson.children[0].attrs.fontSize;
    const original = JSON.stringify(shape);
    try {
        expect(typeof mockHandlers.onTransform).toBe('function');
        for (const [sx, sy, width, height] of [[1.2, 1.25, 360, 150], [0.5, 0.8, 180, 120], [1.5, 1, 270, 120]]) {
            scale.x = sx; scale.y = sy;
            act(() => mockHandlers.onTransform({ target: mockNode }));
            const box = JSON.parse(container.querySelector('[data-box]').dataset.box);
            expect(box).toEqual({ width, height, fontSize });
            expect(scale).toEqual({ x: 1, y: 1 });
            expect(onChange).not.toHaveBeenCalled();
        }
        act(() => mockHandlers.onTransformEnd({ target: mockNode }));
        expect(onChange).toHaveBeenCalledTimes(1);
        const saved = onChange.mock.calls[0][0];
        expect(readTextBox(saved)).toMatchObject({ width: 270, height: 120, borderColor: '#315f9e', align: 'right', verticalAlign: 'bottom' });
        expect(saved).toMatchObject({ x: 20, y: 30, scaleX: 1, scaleY: 1 });
        expect(saved.moduleJson.children[0].attrs.fontSize).toBe(fontSize);
        expect(JSON.stringify(shape)).toBe(original);
        expect(saved.moduleJson.attrs.dataKey).toEqual(shape.moduleJson.attrs.dataKey);
    } finally { unmount(); }
});

test.each([{ configured: false, otherComponent: true }, { locked: true }, { simulation: true }])('does not rewrite transforms outside editable configured boxes: %j', options => {
    const { onChange, scale, unmount } = mount(options);
    try {
        expect(typeof mockHandlers.onTransform).toBe('function');
        scale.x = 1.4; scale.y = 1.2;
        act(() => mockHandlers.onTransform({ target: mockNode }));
        expect(scale).toEqual({ x: 1.4, y: 1.2 });
        expect(onChange).not.toHaveBeenCalled();
    } finally { unmount(); }
});
