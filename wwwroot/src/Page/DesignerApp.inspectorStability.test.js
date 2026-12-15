import fs from 'fs';
import path from 'path';

// Execute the production commit handler with its canvas and React state boundaries.
const source = fs.readFileSync(path.join(__dirname, 'DesignerApp.js'), 'utf8');
const start = source.indexOf('const handleShapeChange = ');
const end = source.indexOf('const handleBatchHostBindingChange = ', start);
const handlerSource = source.slice(start, end);

function setup({ selectedIds = [], multiDrag, followerIds = [] } = {}) {
    const shape = { id: 'alarm-1', x: 20, y: 30, moduleJson: { width: 378, height: 330 } };
    const context = {
        images: [shape], imagesRef: { current: [shape] }, history: [],
        pendingDragFollowerIdsRef: { current: new Set(followerIds) },
        multiDragRef: { current: multiDrag || { active: false, pendingPositions: null } },
        selectedIdsRef: { current: selectedIds }, selectedIdRef: { current: shape.id },
        setImages: jest.fn(), setChart: jest.fn(), selectShapes: jest.fn(),
        setSelectedId: jest.fn(), setDragShape: jest.fn(), commitMultiDragPositions: jest.fn(),
        setTimeout: jest.fn(),
    };
    const commit = new Function(...Object.keys(context), `${handlerSource}; return handleShapeChange;`)(...Object.values(context));
    return { context, commit, next: { ...shape, x: 120, y: 130 } };
}

test('single drag commits the inspector selection synchronously without an empty frame or deferred reselection', () => {
    const { context, commit, next } = setup();
    commit(next, next.id);
    expect(context.setDragShape).not.toHaveBeenCalledWith(null);
    expect(context.setSelectedId).not.toHaveBeenCalledWith(null);
    expect(context.setDragShape).toHaveBeenLastCalledWith(next);
    expect(context.setSelectedId).toHaveBeenLastCalledWith(next.id);
    expect(context.selectedIdRef.current).toBe(next.id);
    expect(context.setTimeout).not.toHaveBeenCalled();
    expect(context.imagesRef.current[0]).toEqual(next);
    expect(context.history).toHaveLength(1);
});

test('consecutive drag commits leave no delayed callback that can overwrite a newer selection', () => {
    const { context, commit, next } = setup();
    commit(next, next.id);
    const latest = { ...next, x: 210, y: 260 };
    commit(latest, latest.id);
    expect(context.setDragShape).toHaveBeenLastCalledWith(latest);
    expect(context.setTimeout).not.toHaveBeenCalled();
    expect(context.history).toHaveLength(2);
});

test('property edits update the mounted inspector immediately too', () => {
    const { context, commit, next } = setup();
    commit(next);
    expect(context.setDragShape).toHaveBeenLastCalledWith(next);
    expect(context.setTimeout).not.toHaveBeenCalled();
});

test('explicit property refresh still resets inspector-local editor state', () => {
    const { context, commit, next } = setup();
    commit(next, true);
    expect(context.setDragShape).toHaveBeenCalledWith(null);
    expect(context.setTimeout).toHaveBeenCalledTimes(1);
    context.setTimeout.mock.calls[0][0]();
    expect(context.setDragShape).toHaveBeenLastCalledWith(next);
    expect(context.selectedIdRef.current).toBe(next.id);
});

test('group drag still commits once through the existing multi drag path', () => {
    const positions = { 'alarm-1': { x: 120, y: 130 }, 'alarm-2': { x: 230, y: 130 } };
    const { context, commit, next } = setup({ selectedIds: ['alarm-1', 'alarm-2'], multiDrag: { active: true, pendingPositions: positions } });
    commit(next, next.id);
    expect(context.commitMultiDragPositions).toHaveBeenCalledTimes(1);
    expect(context.commitMultiDragPositions).toHaveBeenCalledWith(positions);
    expect(context.setDragShape).not.toHaveBeenCalled();
    expect(context.history).toHaveLength(0);
});

test('follower drag callbacks still leave selection and history untouched', () => {
    const { context, commit, next } = setup({ followerIds: ['alarm-1'] });
    commit(next, next.id);
    expect(context.setDragShape).not.toHaveBeenCalled();
    expect(context.history).toHaveLength(0);
    expect(context.pendingDragFollowerIdsRef.current.has(next.id)).toBe(false);
});
