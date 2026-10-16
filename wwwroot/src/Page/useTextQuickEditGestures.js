import { useRef } from 'react';
import { isTextBoxShape } from './textBoxModel';
import { isDataTextShape } from './dataTextInfoCard';

export default function useTextQuickEditGestures(shape, enabled, onEdit) {
    const lastClick = useRef(null), press = useRef(null), consumed = useRef(false);
    const editable = enabled && isTextBoxShape(shape);
    const dataText = isDataTextShape(shape);
    const reset = () => { lastClick.current = null; press.current = null; };
    return {
        reset,
        onMouseDown(event) {
            consumed.current = false;
            const native = event.evt;
            press.current = editable && native ? { button: native.button, x: native.clientX, y: native.clientY } : null;
        },
        onMouseUp(event) {
            const native = event.evt, start = press.current;
            press.current = null;
            if (!editable || !onEdit || !native || !start || start.button !== native.button
                || ![0, 2].includes(native.button) || Math.hypot(native.clientX - start.x, native.clientY - start.y) > 5) {
                lastClick.current = null;
                return;
            }
            const current = { button: native.button, ctrl: !!native.ctrlKey, x: native.clientX, y: native.clientY, time: native.timeStamp };
            const previous = lastClick.current;
            lastClick.current = current;
            if (!previous || previous.button !== current.button || previous.ctrl !== current.ctrl || current.time - previous.time > 400
                || current.time < previous.time || Math.hypot(current.x - previous.x, current.y - previous.y) > 5) return;
            const action = current.button === 0 ? (dataText && !current.ctrl ? 'binding' : 'text') : null;
            lastClick.current = null;
            if (action) {
                consumed.current = true;
                event.cancelBubble = true;
                native.preventDefault();
                onEdit(shape.id, action);
            }
        },
        consumeClick(event) {
            if (consumed.current || (editable && dataText && event.evt && event.evt.button === 2)) {
                consumed.current = false;
                event.cancelBubble = true;
                return true;
            }
            return false;
        },
        onContextMenu(event) {
            if (editable && dataText) {
                event.evt.preventDefault();
                event.cancelBubble = true;
            }
        },
    };
}
