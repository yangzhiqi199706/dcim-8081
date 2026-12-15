import {
    __resetFrameActivityForTests,
    isFrameActive,
    setDisplayFrameActive,
    setLocalOverlayPaused,
    subscribeFrameActivity,
} from './frameActivity';
import { DISPLAY_ACTIVE_MESSAGE_TYPE } from './pageCarousel';

describe('frameActivity shared hibernation bus', () => {
    afterEach(() => {
        __resetFrameActivityForTests();
    });

    test('combines display-page-active and local overlay pause state and notifies subscribers', () => {
        const events = [];
        const unsubscribe = subscribeFrameActivity((active) => events.push(active));

        expect(isFrameActive()).toBe(true);

        setDisplayFrameActive(false);
        expect(isFrameActive()).toBe(false);
        expect(events).toEqual([false]);

        setDisplayFrameActive(true);
        expect(isFrameActive()).toBe(true);
        expect(events).toEqual([false, true]);

        setLocalOverlayPaused(true);
        expect(isFrameActive()).toBe(false);
        expect(events).toEqual([false, true, false]);

        setLocalOverlayPaused(false);
        expect(isFrameActive()).toBe(true);
        expect(events).toEqual([false, true, false, true]);

        unsubscribe();
    });

    test('reacts to same-origin display-page-active window messages', () => {
        const events = [];
        const unsubscribe = subscribeFrameActivity((active) => events.push(active));

        window.dispatchEvent(new MessageEvent('message', {
            origin: window.location.origin,
            data: { type: DISPLAY_ACTIVE_MESSAGE_TYPE, active: false },
        }));
        expect(isFrameActive()).toBe(false);

        window.dispatchEvent(new MessageEvent('message', {
            origin: window.location.origin,
            data: { type: DISPLAY_ACTIVE_MESSAGE_TYPE, active: true },
        }));
        expect(isFrameActive()).toBe(true);
        expect(events).toEqual([false, true]);

        unsubscribe();
    });
});
