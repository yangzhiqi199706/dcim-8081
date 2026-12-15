import fs from 'fs';
import path from 'path';

const source = fs.readFileSync(path.join(__dirname, 'DesignerApp.js'), 'utf8');
const start = source.indexOf('const onClickTap = async ');
const end = source.indexOf('const updateSelectionRect = ', start);
const handler = source.slice(start, end);

function setup({ locked = false, draggable = true, meta = false, selected = [] } = {}) {
    const shape = { id: 'text-1', draggable: locked ? false : draggable, moduleJson: { children: [] } };
    const stage = { attrs: {}, getStage: () => stage, id: () => '' };
    const component = { attrs: { ...shape, name: 'group' }, parent: stage, getParent: () => stage, getStage: () => stage, id: () => shape.id };
    const nested = { attrs: { name: 'text-box' }, parent: component, getParent: () => component, getStage: () => stage, id: () => '' };
    const target = { attrs: { name: 'text-box-border' }, parent: nested, getParent: () => nested, getStage: () => stage, id: () => '' };
    const state = { selected };
    const context = {
        selection: { current: { x1: 0, x2: 0, y1: 0, y2: 0 } },
        layerRef: { current: { draw: jest.fn() } }, transformRefids: { current: { nodes: () => [] } },
        images: [shape], imagesRef: { current: [shape] }, selectedId: null,
        selectedIdsRef: { current: selected }, message: { error: jest.fn() }, t: key => key,
        getUnlockedExpandedSelectionIds: jest.fn(id => [id]), checkDeselect: jest.fn(),
        selectShapes: jest.fn(value => { state.selected = typeof value === 'function' ? value(state.selected) : value; }),
    };
    const click = new Function(...Object.keys(context), `${handler}; return onClickTap;`)(...Object.values(context));
    return { context, click, state, shape, component, target, event: { target, evt: { ctrlKey: meta } } };
}

test('clicking a nested border on an unlocked component does not report it locked', async () => {
    const { click, event, context } = setup();
    await click(event);
    expect(context.message.error).not.toHaveBeenCalled();
    expect(context.getUnlockedExpandedSelectionIds).toHaveBeenCalledWith('text-1');
});

test('Ctrl-click on nested text adds and removes the owning component id', async () => {
    const first = setup({ meta: true });
    await first.click(first.event);
    expect(first.context.message.error).not.toHaveBeenCalled();
    expect(first.state.selected).toEqual(['text-1']);
    const second = setup({ meta: true, selected: ['text-1'] });
    await second.click(second.event);
    expect(second.state.selected).toEqual([]);
});

test('actually locked components remain protected and default draggable values are editable', async () => {
    const locked = setup({ locked: true });
    await locked.click(locked.event);
    expect(locked.context.message.error).toHaveBeenCalledWith('auto.k0361');
    expect(locked.context.selectShapes).not.toHaveBeenCalled();
    const normal = setup(); normal.event.target = normal.component;
    await normal.click(normal.event);
    expect(normal.context.message.error).not.toHaveBeenCalled();
    const legacy = setup({ draggable: undefined }); delete legacy.shape.draggable; delete legacy.component.attrs.draggable;
    await legacy.click(legacy.event);
    expect(legacy.context.message.error).not.toHaveBeenCalled();
});

test('clicks on transformer decorations leave component selection alone', async () => {
    const { click, event, target, context } = setup();
    target.parent = { attrs: {}, getParent: () => null };
    target.getParent = () => target.parent;
    await click(event);
    expect(context.message.error).not.toHaveBeenCalled();
    expect(context.selectShapes).not.toHaveBeenCalled();
});
