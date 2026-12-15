import { parseDisplayActiveMessage } from './pageCarousel';

let displayActive = true;
let overlayPaused = false;
let listenersAttached = false;
const subscribers = new Set();

const computeActive = () => {
    const docHidden = typeof document !== 'undefined' && Boolean(document.hidden);
    return !docHidden && displayActive && !overlayPaused;
};

let lastEffectiveActive = computeActive();

const notifyIfChanged = () => {
    const nextActive = computeActive();
    if (nextActive === lastEffectiveActive) return;
    lastEffectiveActive = nextActive;
    subscribers.forEach((listener) => {
        try {
            listener(nextActive);
        } catch (error) {
            // Isolate subscriber failures.
        }
    });
};

const handleVisibilityChange = () => {
    notifyIfChanged();
};

const handleWindowMessage = (event) => {
    if (!event) return;
    const activeState = parseDisplayActiveMessage(event.data);
    if (activeState === null) return;
    const sameOrigin = typeof window !== 'undefined' && event.origin === window.location.origin;
    const fromParent = typeof window !== 'undefined' && event.source === window.parent;
    if (!sameOrigin && !fromParent) return;
    if (displayActive !== activeState) {
        displayActive = activeState;
        notifyIfChanged();
    }
};

const ensureListenersAttached = () => {
    if (listenersAttached) return;
    listenersAttached = true;
    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
        window.addEventListener('message', handleWindowMessage);
    }
    lastEffectiveActive = computeActive();
};

const detachListenersIfUnused = () => {
    if (!listenersAttached || subscribers.size > 0) return;
    listenersAttached = false;
    if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
        window.removeEventListener('message', handleWindowMessage);
    }
};

export const isFrameActive = () => computeActive();

export const isDisplayFrameActive = () => displayActive;

export const setDisplayFrameActive = (active) => {
    displayActive = active !== false;
    notifyIfChanged();
};

export const setLocalOverlayPaused = (paused) => {
    overlayPaused = Boolean(paused);
    notifyIfChanged();
};

export const subscribeFrameActivity = (listener) => {
    if (typeof listener !== 'function') return () => {};
    ensureListenersAttached();
    subscribers.add(listener);
    return () => {
        subscribers.delete(listener);
        detachListenersIfUnused();
    };
};

export const __resetFrameActivityForTests = () => {
    subscribers.clear();
    detachListenersIfUnused();
    displayActive = true;
    overlayPaused = false;
    lastEffectiveActive = computeActive();
};
