import { bubbleAlarm, bubbleOptions, eventLabel, bubbleStyle, updateBubble } from './bubble';
import { applyCommonAttributeToSelection } from './ElementAttr';
import { splitPreviewShapeByDataSource, mergePreviewShapesByDataSource } from '../Assets/dataSource';
import PreviewDeal, { getAlarmMetricName } from './PreviewDeal';
import templates from './Data/ScreenTemplate.json';

jest.mock('../Assets/httpsend', () => ({ getData: jest.fn(), getDataFrom: jest.fn(), getDataLocal: jest.fn(), getDataVideo: jest.fn() }));
jest.mock('@mui/icons-material/Close', () => () => null);
jest.mock('@mui/icons-material/Lock', () => () => null);
jest.mock('@mui/icons-material/PermMedia', () => () => null);
jest.mock('antd', () => ({ message: { error: jest.fn() }, Button: ({ children }) => <button>{children}</button>, Select: () => <div /> }));

const binding = { eventskey: '1512', eventsdevkey: '84', eventsdevname: 'undefined', name: 'Smoke' };
const row = { DevId: 84, NotifyModeID: 1512, TextMessage: 'a,b,Smoke' };
const active = (b, a) => bubbleAlarm([b], [a], getAlarmMetricName);
const shape = id => {
    const template = templates.find(item => item.moduleJson.children[0].className === 'paoHtml');
    const s = JSON.parse(JSON.stringify(template));
    s.id = id;
    s.moduleJson.attrs.dataKey = [{ ...binding }];
    s.moduleJson.children[0].attrs.text = id;
    return s;
};

test('repairs missing names and keeps punctuation in event labels', () => {
    const event = { DevId: 84, id: 1512, AlarmName: 'A / B&10%~', DeviceName: 'undefined' };
    const options = bubbleOptions([{ id: 84, DeviceName: 'D&1' }], [event], false, 'remote');
    expect(options.event[0].sourceHost).toBe('remote');
    expect(eventLabel(options.event[0])).toBe('D&1 / A / B&10%~');
    expect(eventLabel(binding)).toBe('#84 / Smoke');
    expect(eventLabel(bubbleOptions([], [event], false, '').event[0])).not.toContain('undefined');
});

test('supports device and event IDs as strings or numbers', () => {
    expect(active(binding, { ...row, TextMessage: '' })).toBe(true);
    expect(active(binding, { ...row, NotifyModeID: '1512' })).toBe(true);
    expect(active({ deveventskey: '84' }, row)).toBe(true);
    expect(active({ deveventskey: '85' }, row)).toBe(false);
});

test('rejects conflicting IDs even with matching text and rejects other slaves', () => {
    expect(active(binding, { ...row, NotifyModeID: 99 })).toBe(false);
    expect(active(binding, { ...row, DevId: 85, NotifyModeID: '1512' })).toBe(false);
    expect(active({ ...binding, src: 'site@1' }, { ...row, SlaveID: 2 })).toBe(false);
    expect(active(binding, { ...row, NotifyModeID: undefined })).toBe(true);
    expect(active(binding, { ...row, NotifyModeID: '0', TextMessage:'a,b,SmokeAlarm', TypeName:'Alarm' })).toBe(true);
    expect(active(binding, { ...row, NotifyModeID: 0, DevId:85 })).toBe(false);
    expect(active(binding, { ...row, NotifyModeID: '0', TextMessage:'a,b,Offline' })).toBe(false);
    expect(active(binding, { ...row, NotifyModeID: undefined, TextMessage: '' })).toBe(false);
});

test('updates only preview copies and clears after all matching alarms recover', () => {
    const s = shape('a');
    s.moduleJson.attrs.dataKey.push({ ...binding, eventskey:'22' });
    const render = data => PreviewDeal.PreviewDeal([s], { data: [] }, { data: [] }, null, null, null, null, { data })[0].moduleJson.children[0].attrs;
    expect(render([row]).bubbleAlarm).toBe(true);
    expect(render([{ ...row, NotifyModeID:22 }]).bubbleAlarm).toBe(true);
    expect(render([]).bubbleAlarm).toBe(false);
    expect(s.moduleJson.children[0].attrs.bubbleAlarm).toBeUndefined();
    expect(render([]).fill).toBe(s.moduleJson.children[0].attrs.fill);
});

test('keeps an alarm reported by the second data source', () => {
    const s = shape('a');
    s.moduleJson.attrs.dataKey.push({ ...binding, sourceHost:'192.168.0.9' });
    const parts = splitPreviewShapeByDataSource(s);
    parts[1].moduleJson.children[0].attrs.bubbleAlarm = true;
    const result = mergePreviewShapesByDataSource(parts)[0].moduleJson;
    expect(result.children[0].attrs.bubbleAlarm).toBe(true);
    expect(result.attrs.dataKey).toHaveLength(2);
});

test('legacy, custom and batch edits preserve names, bindings and unselected shapes', () => {
    const list = ['a','b','c'].map(shape);
    expect(bubbleStyle(list[0].moduleJson.children[0].attrs).skin).toBe('classic');
    const next = applyCommonAttributeToSelection(list, ['a','b'], { attrType:'bubbleStyle' }, { skin:'custom', fontSize:20 });
    expect(next[2]).toBe(list[2]);
    next.slice(0,2).forEach((s,i) => {
        expect(s.moduleJson.children[0].attrs).toMatchObject({ text:list[i].id, fontSize:20 });
        expect(s.moduleJson.attrs.dataKey).toEqual([binding]);
        expect(bubbleStyle(s.moduleJson.children[0].attrs).alarmFill).toBe('#ffffff');
    });
    expect(updateBubble(list[0], { fill:'#abc123' }).moduleJson.children[0].attrs.fill).toBe('#abc123');
});
