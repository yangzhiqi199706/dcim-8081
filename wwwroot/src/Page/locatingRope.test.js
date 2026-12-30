import { buildRopePath, createRope } from './leakRope';
import { editSections, jointFractions, parseSections, pointOnRope, projectJoint, resolveLocation, reverseRoute } from './locatingRope';
import PreviewDeal from './PreviewDeal';
import { applyConnection } from './deviceConnection';

const cfg = { sections: '5,10,5', calibrated: true, meterScale: 1 };
test('accepts mixed lengths and rejects invalid spans', () => {
    expect(parseSections('5\uFF0C10, 5')).toEqual({ ends: [5,15,20], total:20 });
    ['', '0,2', '1,,3', '-1,2', 'oops'].forEach(v => expect(parseSections(v)).toBeNull());
});
test('boundaries belong to the preceding segment and raw units convert once', () => {
    expect(resolveLocation(cfg, 0).section).toBe(1);
    expect(resolveLocation(cfg, 5).section).toBe(1);
    expect(resolveLocation(cfg, 20).fraction).toBe(1);
    expect(resolveLocation({ ...cfg, meterScale:.01 }, '1250')).toEqual({ section:2, distance:12.5, fraction:.625 });
    expect(resolveLocation({ ...cfg, calibrated:false }, 12)).toBeNull();
    [null, '', ' ', '---', -1, 20.1].forEach(v => expect(resolveLocation(cfg,v)).toBeNull());
});
const shape = createRope([{ x:0, y:0 }, { x:200, y:0 }], 'loc', true);
const attrs = shape.moduleJson.attrs;
Object.assign(attrs.leakRope, cfg);
attrs.dataKey = ['distance','status'].map(name => ({ name, key:'9', ropeRole:name }));
const preview = (data, alarms = [], context = {}) => PreviewDeal.PreviewDeal(
    [shape], { data:[] }, { data:[{ DevID:9, CommandType:'3', LastReceiveData:JSON.stringify(data) }] },
    null, null, { data:[] }, null, { data:alarms }, undefined, context
)[0].moduleJson.attrs;
test('raw status gates the distance and loss of distance preserves the alert', () => {
    expect(preview({ status:1, distance:12.5 })).toMatchObject({ ropeState:'wet', ropeLocation:{ section:2, distance:12.5 } });
    expect(preview({ status:1, distance:999 })).toMatchObject({ ropeState:'wet', ropeLocation:null });
    expect(preview({ status:0, distance:1 })).toMatchObject({ ropeState:'normal', ropeLocation:null });
    expect(preview({ status:2, distance:3 })).toMatchObject({ ropeState:'broken', ropeLocation:null });
    expect(preview({ distance:1 }).ropeState).toBe('unknown');
});
test('legacy alarm mode checks both the device and metric and rejects disabled feeds', () => {
    attrs.leakRope.alarmMode = true;
    const alarms = [{ DevId:9, TextMessage:'room,device,distance' }];
    expect(preview({ distance:16 }, alarms).ropeLocation.section).toBe(3);
    expect(preview({ distance:16 }, [{ ...alarms[0], DevId:8 }]).ropeState).toBe('normal');
    expect(preview({ distance:16 }, alarms, { alarmUnavailable:true }).ropeState).toBe('unknown');
    attrs.leakRope.alarmMode = false;
});
test('offline distance and offline status are distinct', () => {
    const m = JSON.parse(JSON.stringify(shape.moduleJson));
    m.attrs.dataKey[0].key = '10';
    const snapshot = { offline:new Set(['10']), states:new Map([['9',true]]), commands:new Map([['9',[{}]]]), blocked:new Set() };
    expect(applyConnection(m, snapshot)).toBe(false);
    expect(m.attrs.distanceUnavailable).toBe(true);
    snapshot.offline.add('9');
    expect(applyConnection(m, snapshot)).toBe(true);
});

describe('joint calibration', () => {
    const line = buildRopePath([[0, 0], [400, 0]], 8);
    const manual = { ...cfg, sections: '5,15', joints: [.5] };
    test('uses per-section interpolation on equal drawing spans and different real lengths', () => {
        expect(resolveLocation(manual, 0)).toEqual({ distance: 0, section: 1, fraction: 0 });
        expect(resolveLocation(manual, 2.5).fraction).toBeCloseTo(.25);
        expect(resolveLocation(manual, 5)).toEqual({ distance: 5, section: 1, fraction: .5 });
        expect(resolveLocation(manual, 10).fraction).toBeCloseTo(2 / 3);
        expect(resolveLocation(manual, 12.5).fraction).toBeCloseTo(.75);
        expect(resolveLocation(manual, 20)).toEqual({ distance: 20, section: 2, fraction: 1 });
        expect(resolveLocation(manual, 20.01)).toBeNull();
    });

    test('joint positions stay put while editing lengths, including temporary blanks', () => {
        const first = { ...cfg, ...editSections(cfg, '5,,5') };
        expect(first.calibrated).toBe(false);
        const next = { ...first, ...editSections(first, '5,15,5') };
        expect(jointFractions(next)).toEqual([.25, .75]);
        expect(resolveLocation(next, 5)).toBeNull();
        expect(resolveLocation({ ...next, calibrated: true }, 5).fraction).toBe(.25);
        const changedCount = { ...next, ...editSections(next, '1,2,3,4') };
        expect(jointFractions(changedCount)).toEqual([.1, .3, .6]);
        expect(jointFractions({ ...cfg, sections: '20' })).toEqual([]);
    });

    test('drag projection clamps to the cable, cannot pass neighbours or reach endpoints', () => {
        const joints = [.2, .5, .85];
        expect(projectJoint(line, { x: 120, y: 100 }, joints, 1, false)).toBeCloseTo(.3);
        expect(projectJoint(line, { x: 120, y: 100 }, joints, 1, true)).toBeCloseTo(.7);
        expect(projectJoint(line, { x: 999, y: 0 }, joints, 1, false)).toBeLessThan(.85);
        expect(projectJoint(line, { x: -10, y: 0 }, joints, 1, false)).toBeGreaterThan(.2);
        expect(projectJoint(line, { x: 0, y: 0 }, joints, 0, false)).toBeGreaterThan(0);
        expect(projectJoint(line, { x: 400, y: 0 }, joints, 2, false)).toBeLessThan(1);
    });

    test('closely spaced joints retain room to move without changing their order', () => {
        const tiny = buildRopePath([[0, 0], [48, 0]], 8);
        const joints = [.25, .5, .75];
        const forward = projectJoint(tiny, { x: 48, y: 0 }, joints, 1, false);
        const backward = projectJoint(tiny, { x: 0, y: 0 }, joints, 1, false);
        expect(forward).toBeGreaterThan(.5);
        expect(forward).toBeLessThan(.75);
        expect(backward).toBeLessThan(.5);
        expect(backward).toBeGreaterThan(.25);
    });

    test('rejects unsafe manual calibration while accepting legacy and reset layouts', () => {
        for (const joints of [[0, .5], [.7, .3], [.5, .5], [.5, 1], [.5], [NaN, .7]]) {
            expect(resolveLocation({ ...cfg, joints }, 8)).toBeNull();
        }
        expect(resolveLocation({ ...cfg, joints: null }, 8).fraction).toBeCloseTo(.4);
        expect(resolveLocation(cfg, 8).fraction).toBeCloseTo(.4);
    });

    test('drawn bends, projected pointer, and alarm marker use the same arc length', () => {
        const path = buildRopePath([[0,0],[200,0],[200,200],[0,200]], 12);
        for (const reversed of [false, true]) {
            for (const ratio of [.12, .33, .57, .67, .86]) {
                const point = pointOnRope(path, ratio, reversed);
                const v = projectJoint(path, point, [.4], 0, reversed);
                expect(v).toBeCloseTo(ratio);
                const loc = resolveLocation({ ...manual, joints: [v] }, 5);
                expect(pointOnRope(path, loc.fraction, reversed).x).toBeCloseTo(point.x);
                expect(pointOnRope(path, loc.fraction, reversed).y).toBeCloseTo(point.y);
            }
        }
    });

    test('reversing preserves each physical joint, length, and location from the other end', () => {
        const old = { ...cfg, sections: '2,8,10', joints: [.3, .5] };
        const rev = { ...old, ...reverseRoute(old) };
        expect(rev.sections).toBe('10,8,2');
        expect(rev.joints).toEqual([.5, .7]);
        for (const distance of [0, 1, 2, 4, 10, 14, 20]) {
            const forward = resolveLocation(old, distance);
            const backward = resolveLocation(rev, 20 - distance);
            expect(pointOnRope(line, backward.fraction, true).x).toBeCloseTo(pointOnRope(line, forward.fraction).x);
        }
    });

    test('round-trips calibrated geometry through page JSON and the raw reading pipeline', () => {
        const copy = JSON.parse(JSON.stringify(shape));
        const settings = copy.moduleJson.attrs.leakRope;
        Object.assign(settings, { ...cfg, joints: [.3, .6], meterScale: .01 });
        const saved = JSON.parse(JSON.stringify(copy));
        const live = PreviewDeal.PreviewDeal([saved], { data: [] }, { data: [
            { DevID:9, CommandType:'3', LastReceiveData:'{"status":1,"distance":1250}' }
        ] }, null, null, { data: [] })[0].moduleJson.attrs;
        expect(live.ropeLocation.section).toBe(2);
        expect(live.ropeLocation.fraction).toBeCloseTo(.525);
        expect(live.leakRope.joints).toEqual([.3, .6]);
    });
});
