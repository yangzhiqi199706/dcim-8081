import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';

export const normalizeInspectorValue = (v) => (v === undefined || v === null ? '' : String(v).trim());

export const resolveCommandCategory = (typeRaw) => {
    const typeText = normalizeInspectorValue(typeRaw).toUpperCase();
    const prefix = typeText.charAt(0);

    // CommandType prefix categories: A=analog(data), B=state, C=alarm.
    if (prefix === 'A') return 'datadata';
    if (prefix === 'B') return 'statedata';
    if (prefix === 'C') return 'alarmdata';
    return '';
};

export const buildParaDataSelect = (rows = []) => {
    const placeholder = { data: t('auto.k0512') };
    const all = [];
    const datadata = [];
    const statedata = [];
    const alarmdata = [];

    const seenAll = new Set();
    const seenData = new Set();
    const seenState = new Set();
    const seenAlarm = new Set();

    const pushUnique = (arr, seen, text) => {
        if (!text || seen.has(text)) return;
        seen.add(text);
        arr.push({ data: text });
    };

    rows.forEach((row) => {
        const desc = normalizeInspectorValue(
            row && (row.CommandDesc || row.commandDesc || row.CommandName || row.commandName || row.Desc || row.desc)
        );
        if (!desc) return;

        pushUnique(all, seenAll, desc);
        const cmdType = row && (row.CommandType || row.commandType || row.CmdType || row.cmdType || row.Type || row.type);
        const category = resolveCommandCategory(cmdType, desc);

        if (category === 'datadata') pushUnique(datadata, seenData, desc);
        if (category === 'statedata') pushUnique(statedata, seenState, desc);
        if (category === 'alarmdata') pushUnique(alarmdata, seenAlarm, desc);
    });

    return {
        all: [placeholder].concat(all),
        // Keep category lists strict without falling back to all.
        datadata: [placeholder].concat(datadata),
        statedata: [placeholder].concat(statedata),
        alarmdata: [placeholder].concat(alarmdata)
    };
};

export function useDraggableInspectorDialogs() {
    const [dialogPositions, setDialogPositions] = useState({});
    const dialogRefs = useRef({});
    const draggingDialogIdRef = useRef('');
    const dragOffsetRef = useRef({ x: 0, y: 0 });

    const handleDialogMouseMove = useCallback((e) => {
        const dialogId = draggingDialogIdRef.current;
        if (!dialogId) return;
        const dialog = dialogRefs.current[dialogId];
        if (!dialog) return;

        const rect = dialog.getBoundingClientRect();
        const canvasBody = document.querySelector('.canvasBody');
        const boundaryRect = canvasBody ? canvasBody.getBoundingClientRect() : {
            left: 0,
            top: 0,
            right: window.innerWidth,
            bottom: window.innerHeight,
            width: window.innerWidth,
            height: window.innerHeight
        };
        const dialogWidth = Math.min(rect.width, boundaryRect.width || rect.width);
        const dialogHeight = Math.min(rect.height, boundaryRect.height || rect.height);
        const minLeft = boundaryRect.left;
        const maxLeft = Math.max(minLeft, boundaryRect.right - dialogWidth);
        const minTop = boundaryRect.top;
        const maxTop = Math.max(minTop, boundaryRect.bottom - dialogHeight);
        const nextLeft = Math.min(Math.max(e.clientX - dragOffsetRef.current.x, minLeft), maxLeft);
        const nextTop = Math.min(Math.max(e.clientY - dragOffsetRef.current.y, minTop), maxTop);

        setDialogPositions((prev) => ({
            ...prev,
            [dialogId]: { left: nextLeft, top: nextTop }
        }));
    }, []);

    const handleDialogMouseUp = useCallback(() => {
        draggingDialogIdRef.current = '';
        window.removeEventListener('mousemove', handleDialogMouseMove);
        window.removeEventListener('mouseup', handleDialogMouseUp);
    }, [handleDialogMouseMove]);

    const handleDialogMouseDown = useCallback((dialogId, e) => {
        if (e.button !== 0) return;
        const dialog = dialogRefs.current[dialogId];
        if (!dialog) return;

        const rect = dialog.getBoundingClientRect();
        draggingDialogIdRef.current = dialogId;
        dragOffsetRef.current = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };

        window.addEventListener('mousemove', handleDialogMouseMove);
        window.addEventListener('mouseup', handleDialogMouseUp);
    }, [handleDialogMouseMove, handleDialogMouseUp]);

    const getDialogStyle = useCallback((dialogId, visible) => {
        if (!visible) return { display: 'none' };
        const position = dialogPositions[dialogId];
        if (!position) return { display: 'block' };
        return {
            display: 'block',
            left: position.left,
            top: position.top,
            transform: 'none'
        };
    }, [dialogPositions]);

    useEffect(() => () => {
        window.removeEventListener('mousemove', handleDialogMouseMove);
        window.removeEventListener('mouseup', handleDialogMouseUp);
    }, [handleDialogMouseMove, handleDialogMouseUp]);

    return {
        dialogRefs,
        handleDialogMouseDown,
        getDialogStyle,
    };
}
