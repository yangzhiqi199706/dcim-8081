import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { localizeDeep, t } from '../i18n';
import Basic from './Data/BasicComponents.json';
import BatchSceneSettings from './BatchSceneSettings';

const make = (name, id) => {
    const source = Basic.find(item => item.moduleJson.children[0].attrs.name === name);
    return { id, draggable: true, moduleJson: localizeDeep(JSON.parse(JSON.stringify(source.moduleJson))) };
};
const pair = name => [make(name, 'A'), make(name, 'B')];
const settings = shape => shape.moduleJson.attrs;
const micro = shape => settings(shape).microModule3D;
let root, node, shapes, changes;
const render = () => root.render(<BatchSceneSettings shapes={shapes} onPatch={update => {
    shapes = shapes.map(update);
    changes++;
    render();
}} />);
const mount = items => {
    shapes = items;
    act(render);
};
const field = key => node.querySelector('[data-scene-field="' + key + '"]');
const set = (key, value) => {
    const element = field(key);
    expect(element).not.toBeNull();
    act(() => {
        element.value = String(value);
        if (element.tagName === 'SELECT' || element.type === 'color') Simulate.change(element);
        else Simulate.blur(element);
    });
};

beforeEach(() => {
    changes = 0;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    node = document.createElement('div');
    document.body.appendChild(node);
    root = createRoot(node);
});
afterEach(() => {
    act(() => root.unmount());
    node.remove();
    delete global.IS_REACT_ACT_ENVIRONMENT;
    localStorage.removeItem('app_locale');
});

test('both map types show mixed values, edit display and preserve every outline and binding', () => {
    for (const name of ['thermalMap', 'thermalFree']) {
        const original = pair(name);
        settings(original[1]).temperatureMap.opacity = 14;
        settings(original[1]).dataKey = [{ u: 0.25, v: 0.3, plane: 0, name: 'T' }];
        settings(original[0]).temperatureMap.areas = [{ left: 0, top: 0, right: 1, bottom: 1, zone: 1 }];
        mount(original);
        expect(field('opacity').placeholder).toBe(t('designer.batchAttributes.mixedValue'));
        const count = changes;
        set('opacity', '');
        set('opacity', 111);
        expect(changes).toBe(count);
        set('opacity', 44);
        expect(changes).toBe(count + 1);
        set('plane', 1);
        set('mode', 'measured');
        set('emphasizeHeat', true);
        set('labels', false);
        set('cellWidth', 20);
        shapes.forEach((item, i) => {
            const map = settings(item).temperatureMap;
            expect(map).toMatchObject({ opacity: 44, plane: 1, mode: 'measured', emphasizeHeat: true, labels: false, cols: 36 });
            expect(settings(item).dataKey).toBe(settings(original[i]).dataKey);
            expect(map.areas).toBe(settings(original[i]).temperatureMap.areas);
            expect(map.freeform).toBe(settings(original[i]).temperatureMap.freeform);
        });
        expect(settings(original[1]).temperatureMap.opacity).toBe(14);
    }
});

test('reject a change on all maps if one would merge two sensors in a cell', () => {
    const items = pair('thermalMap');
    settings(items[1]).dataKey = [{ u: 0.2, v: 0.3, plane: 0, name: 'T1' }, { u: 0.8, v: 0.3, plane: 0, name: 'T2' }];
    mount(items);
    set('cols', 1);
    expect(changes).toBe(0);
    expect(node.querySelector('[role=alert]').textContent).toContain('B');
    set('cols', 8);
    expect(changes).toBe(1);
    expect(node.querySelector('[role=alert]')).toBeNull();
    set('freeform', true);
    shapes.forEach(s => expect(s.moduleJson.children[0].attrs.name).toBe('thermalFree'));
});

test('an existing irregular outline and hole are not replaced or converted into a rectangle', () => {
    const items = pair('thermalFree');
    const ring = (a, b) => [{ u: a, v: a }, { u: a, v: b }, { u: b, v: b }, { u: b, v: a }];
    const outline = { rings: [ring(0, 1), ring(0.4, 0.6)], aspect: 2 };
    settings(items[0]).temperatureMap.outline = outline;
    settings(items[0]).dataKey = [{ u: 0.16, v: 0.15, plane: 0, name: 'T1' }];
    mount(items);
    expect(field('freeform')).toBeNull();
    set('radius', 9);
    expect(changes).toBe(1);
    expect(settings(shapes[0]).temperatureMap.outline).toBe(outline);
    expect(settings(shapes[1]).temperatureMap.outline).toBeUndefined();
});

test('Blender labels do not copy the model or clear a room binding when switching data mode', () => {
    const items = pair('blenderRoom');
    settings(items[1]).blenderRoom.source = 'live';
    settings(items[1]).dataKey = [{ roomUid: 'room-B', key: '01' }];
    mount(items);
    set('source', 'demo');
    expect(changes).toBe(0);
    set('title', 'Hall');
    set('summary', false);
    set('tags', 'points');
    set('background', 'clear');
    expect(changes).toBe(4);
    shapes.forEach((shape, i) => {
        expect(settings(shape).dataKey).toBe(settings(items[i]).dataKey);
        expect(settings(shape).blenderRoom).toEqual({ ...settings(items[i]).blenderRoom,
            title: 'Hall', summary: false, tags: 'points', background: 'clear' });
        expect(settings(shape).blenderRoom.model).toBe(settings(items[i]).blenderRoom.model);
    });
});

test('micro-module camera, alarms, cockpit and doors leave the per-scene identifiers intact', () => {
    const items = pair('microModule3D');
    items.forEach(s => {
        const c = micro(s);
        c.rows.A[0].uid = 'rack-' + s.id;
        c.alarmLightStrip = { enabled: true, areaIds: [s.id] };
        c.assetOverlay = { enabled: true, topBindings: [{ deviceId: s.id }], other: [s.id] };
        c.thermalOverlay = { sensors: [{ deviceId: s.id }] };
        c.ends.front.left.telemetryBinding = { deviceId: s.id };
    });
    micro(items[1]).view.zoom = 2;
    mount(items);
    expect(field('view.zoom').placeholder).toBe(t('designer.batchAttributes.mixedValue'));
    set('view.zoom', 8);
    expect(changes).toBe(0);
    set('view.zoom', 1.25);
    expect(node.querySelector('[role=alert]')).toBeNull();
    expect(changes).toBe(1);
    set('appearance.background', 'darkBlue');
    set('alarmLightStrip.minLevel', 3);
    set('thermalOverlay.enabled', true);
    set('assetOverlay.preset', 'hybrid');
    set('assetOverlay.slots.leftMid', 'dcim:customTelemetry');
    set('assetOverlay.slotConfigs.leftMid.title', 'Power');
    set('videoMonitor.title', 'Cameras');
    set('ends.front.left.kind', 'none');
    set('ends.rear.logo.enabled', true);
    set('ends.rear.logo.text', 'Room');
    expect(changes).toBe(11);
    shapes.forEach((s, i) => {
        const c = micro(s), base = micro(items[i]);
        expect(c.view.zoom).toBe(1.25);
        expect(c.appearance.background).toBe('darkBlue');
        expect(c.rows).toBe(base.rows);
        expect(c.thermalOverlay.sensors).toBe(base.thermalOverlay.sensors);
        expect(c.alarmLightStrip).toMatchObject({ minLevel: 3, areaIds: [s.id] });
        expect(c.assetOverlay.topBindings).toBe(base.assetOverlay.topBindings);
        expect(c.assetOverlay.slotConfigs.leftMid.title).toBe('Power');
        expect(c.assetOverlay.other).toEqual([s.id]);
        expect(c.ends.front.left.telemetryBinding).toEqual({ deviceId: s.id });
        expect(c.ends.rear.logo.text).toBe('Room');
    });
});

test('module-wide layout changes validate each distinct screen before applying', () => {
    const items = pair('microModule3D');
    micro(items[0]).ends.front.header.widthMm = 700;
    mount(items);
    set('aisleWidthMm', 950);
    expect(changes).toBe(0);
    expect(node.querySelector('[role=alert]').textContent).toContain('B');
    set('aisleWidthMm', 1300);
    expect(changes).toBe(1);
    expect(micro(shapes[0]).ends.front.header.widthMm).toBe(700);
    expect(micro(shapes[1]).ends.front.header.widthMm).toBe(1160);
});

test('command control previews only changed targets and preserves commands on approval or cancel', () => {
    const items = pair('microModule3D');
    const locked = { ...make('microModule3D', 'locked'), draggable: false };
    items[1].moduleJson.attrs.microModule3D.commandControl = {
        enabled: true, commands: [{ id: 'fan-1' }], requireConfirm: true,
    };
    const prompt = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    try {
        mount(items.concat(locked));
        set('commandControl.enabled', true);
        expect(changes).toBe(0);
        expect(prompt.mock.calls[0][0]).toContain('#A');
        expect(prompt.mock.calls[0][0]).not.toContain('#B');
        set('commandControl.enabled', true);
        set('commandControl.requireConfirm', false);
        expect(changes).toBe(2);
        expect(micro(shapes[1]).commandControl.commands).toBe(micro(items[1]).commandControl.commands);
        expect(micro(shapes[1]).commandControl.requireConfirm).toBe(false);
        expect(shapes[2]).toBe(locked);
    } finally {
        prompt.mockRestore();
    }
});

test('all labels resolve in both locales and mixed class or newer scene schema is not edited', () => {
    for (const locale of ['zh-CN', 'en-US']) {
        localStorage.setItem('app_locale', locale);
        for (const name of ['microModule3D', 'blenderRoom', 'thermalMap', 'thermalFree']) {
            mount(pair(name));
            expect(node.textContent).not.toMatch(/(bulkScene|microModule3D|blenderRoom|designer\.batchAttributes|thermal)\./);
        }
    }
    mount([make('thermalMap', 'a'), make('blenderRoom', 'b')]);
    expect(node.children.length).toBe(0);
    const list = pair('microModule3D');
    micro(list[1]).schemaVersion = 2;
    mount(list);
    expect(field('view.zoom')).toBeNull();
    expect(node.querySelector('[role=alert]')).not.toBeNull();
});
