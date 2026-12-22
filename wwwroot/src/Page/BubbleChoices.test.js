import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { BubbleBindings } from './BubbleEditor';
import http from '../Assets/httpsend';
import { t } from '../i18n';

jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));

test('binds new events, filters, toggles, confirms and cancels without changing the original', async () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const events = Array.from({ length: 3767 }, (_, i) => ({ DevId: 45, id: i + 1, AlarmName: 'Probe ' + (i+1) }));
    http.getDataFrom.mockImplementation(async (_, key) => ({ code: 100, data:
        key === 'GetDeviceListKey' ? [{ id:45, DeviceName:'DI' }] : [null, ...events] }));
    const host = document.createElement('div');
    const root = createRoot(host);
    const save = jest.fn();
    const click = async el => { await act(async () => { Simulate.click(el); }); };
    const action = key => click([...host.querySelectorAll('button')].find(b => b.textContent === t('bubble.' + key)));
    const original = [];
    try {
        await act(async () => { root.render(<BubbleBindings value={original} save={save} host="" />); });
        await action('choose');
        await action('event');
        const row = () => host.querySelector('.vi-event-options button');
        expect(host.querySelectorAll('.vi-event-options button')).toHaveLength(30);
        await click(row());
        await click(host.querySelector('.vi-event-pages button:last-child'));
        await click(row());
        const input = host.querySelector('input');
        await act(async () => { Simulate.change(input, { target:{ value:'DI 1512' } }); });
        await click(row());
        expect(host.querySelectorAll('.vi-event-picked button')).toHaveLength(3);
        await click(host.querySelector('.vi-event-picked button'));
        await action('apply');
        expect(save.mock.calls[0][0].map(b => b.eventskey)).toEqual(['31','1512']);
        expect(original).toHaveLength(0);
        await action('choose');
        await click(row());
        await action('cancel');
        expect(save).toHaveBeenCalledTimes(1);
    } finally {
        act(() => root.unmount());
        delete global.IS_REACT_ACT_ENVIRONMENT;
    }
});
