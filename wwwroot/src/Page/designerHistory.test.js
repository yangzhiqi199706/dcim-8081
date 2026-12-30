import { createDesignerHistory } from './designerHistory';

const row = x => [{ id: 'a', x, y: 0, moduleJson: { text: 'test' } }];

test('moves coalesce only on key repeat and history is isolated from returned objects', () => {
    const history = createDesignerHistory();
    history.reset(row(0));
    history.move(row(1), 'a', false);
    history.move(row(2), 'a', true);
    history.move(row(3), 'a', false);
    const previous = history.step(-1);
    expect(previous[0].x).toBe(2);
    previous[0].moduleJson.text = 'changed';
    expect(history.step(-1)).toEqual(row(0));
    expect(history.step(1)).toEqual(row(2));
    history.push(row(10));
    expect(history.step(1)).toBeNull();
    history.reset();
    expect(history.step(-1)).toBeNull();
});

test('bounded history drops oldest states', () => {
    const history = createDesignerHistory(2);
    [1, 2, 3].forEach(x => history.push(row(x)));
    expect(history.step(-1)).toEqual(row(2));
    expect(history.step(-1)).toEqual(row(1));
    expect(history.step(-1)).toBeNull();
});

test('alarm matching, background and logical size follow undo and redo through a repeated move', () => {
    const history = createDesignerHistory();
    const initial = { width: 1366, height: 768, alarmCatch: '1' };
    history.reset(row(0), '#040B38', initial);
    history.push(row(0), '#040B38', { alarmCatch: '2' });
    history.push(row(0), 'Images/new.png', { width: 1920, height: 1080 });
    history.move(row(1), 'right', false);
    history.move(row(2), 'right', true);
    const resized = { width: 1920, height: 1080, alarmCatch: '2', backgroundImage: 'Images/new.png' };
    expect(history.step(-1)).toEqual(row(0));
    expect(history.stage()).toEqual(resized);
    history.step(-1);
    expect(history.stage()).toEqual({ ...initial, alarmCatch: '2', backgroundImage: '#040B38' });
    history.step(-1);
    expect(history.stage()).toEqual({ ...initial, backgroundImage: '#040B38' });
    history.step(1);
    expect(history.stage().alarmCatch).toBe('2');
    history.step(1);
    expect(history.step(1)).toEqual(row(2));
    expect(history.stage()).toEqual(resized);
});

test('stage metadata is isolated from callers and a new page clears redo and prior settings', () => {
    const history = createDesignerHistory();
    const stage = { width: 1600, height: 900, alarmCatch: '2' };
    history.reset([], 'old.png', stage);
    stage.alarmCatch = '1';
    const copy = history.stage();
    copy.width = 1;
    expect(history.stage()).toMatchObject({ width: 1600, alarmCatch: '2' });
    history.push([], 'new.png');
    history.step(-1);
    history.reset([], null, { width: 1280, height: 720, alarmCatch: '1' });
    expect(history.step(-1)).toBeNull();
    expect(history.step(1)).toBeNull();
    expect(history.stage()).toEqual({ width: 1280, height: 720, alarmCatch: '1', backgroundImage: null });
});
