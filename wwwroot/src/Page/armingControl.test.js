jest.mock('../Assets/httpsend', () => ({ getDataLocal: jest.fn() }));

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import httpsend from '../Assets/httpsend';
import { armingTemplate, isArming, armingUrl } from './armingControl';
import { ArmingAppearance, armingStyle } from './ArmingAppearance';

test('upload uses the configured local API and preserves the arming button identity', async () => {
    const element = document.createElement('div');
    const root = createRoot(element);
    const shape = { id: 'button-a', moduleJson: armingTemplate().moduleJson };
    const onChange = jest.fn();
    const original = window.FileReader;
    const prior = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    window.FileReader = class {
        readAsDataURL() {
            this.result = 'data:image/png;base64,YQ==';
            this.onload();
        }
    };
    try {
        httpsend.getDataLocal.mockResolvedValueOnce({ code: 100, data: { imgUrl: 'Images/uploads/button.png' } });
        act(() => { root.render(<ArmingAppearance shape={shape} onChange={onChange} />); });
        await act(async () => {
            Simulate.change(element.querySelector('input[type="file"]'), {
                target: { files: [{ name: 'button.png', size: 1 }] }
            });
        });
        expect(httpsend.getDataLocal).toHaveBeenCalledWith('upload', expect.objectContaining({
            fileName: 'button.png', fileData: 'data:image/png;base64,YQ=='
        }));
        expect(onChange).toHaveBeenCalledTimes(1);
        const next = onChange.mock.calls[0][0];
        expect(next.id).toBe(shape.id);
        expect(isArming(next)).toBe(true);
        expect(armingStyle.readAppearance(next).backgroundImage).toBe('/VIBuilder/Images/uploads/button.png');
    } finally {
        act(() => { root.unmount(); });
        window.FileReader = original;
        global.IS_REACT_ACT_ENVIRONMENT = prior;
    }
});

test('a new or cloned button uses its own identity, including legacy links', () => {
    const a = { id: '8_4', moduleJson: armingTemplate().moduleJson };
    expect(isArming(a)).toBe(true);
    expect(isArming({ ...a, id: 'new', clickEvnt: [{ link: '/arming-groups.html' }] })).toBe(true);
    expect(isArming({ clickEvnt: [{ link: '/arming-control.html?controlId=9' }] })).toBe(true);
    expect(armingUrl(a.id, true)).toBe('/arming-control.html?editor=1&controlId=8_4');
    expect(armingUrl('new')).toBe('/arming-control.html?controlId=new');
    const normal = { id: 1, clickEvnt: [{ link: '/normal.html' }] };
    expect(isArming(normal)).toBe(false);
    expect(armingStyle.updateAppearance(normal, {})).toBe(normal);
});

test('scale, padding and image changes preserve event configuration', () => {
    const item = { id: 'a', moduleJson: armingTemplate().moduleJson, x: 51, y: 52, scaleX: .5, scaleY: 2,
        clickEvnt: [{link: '/arming-control.html?controlId=a'}], dataKey: [17] };
    const changed = armingStyle.updateAppearance(item, { width: 250, height: 64, paddingTop: 1,
        paddingRight: 2, paddingBottom: 3, paddingLeft: 4, text: 'Lab', fontSize: 18, align: 'left',
        backgroundImage: 'Images/uploads/test.png', backgroundColor: '#123456', borderColor: '#234567' });
    expect(changed).toMatchObject({ id: 'a', x: 51, y: 52, scaleX: .5, scaleY: 2,
        clickEvnt: item.clickEvnt, dataKey: [17] });
    expect(changed.moduleJson.children[0].attrs).toMatchObject({
        width: 500, height: 32, image: '/VIBuilder/Images/uploads/test.png' });
    expect(armingStyle.readAppearance(changed)).toMatchObject({ text: 'Lab', width: 250, height: 64,
        paddingTop: 1, paddingRight: 2, paddingBottom: 3, paddingLeft: 4, fontSize: 18, align: 'left' });
    expect(item.moduleJson.children).toHaveLength(2);
    const removed = armingStyle.updateAppearance(changed, { backgroundImage: '', padding: 8 });
    expect(removed.moduleJson.children[0].attrs).toMatchObject({ fill: '#123456', stroke: '#234567' });
    expect(armingStyle.readAppearance(removed)).toMatchObject({
        paddingTop: 8, paddingRight: 8, paddingBottom: 8, paddingLeft: 8 });
    expect(() => armingStyle.imageUrl('file:///tmp/test')).toThrow();
});
