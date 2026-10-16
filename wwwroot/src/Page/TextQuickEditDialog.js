import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { resolveI18nToken, t } from '../i18n';
import { readTextBox } from './textBoxModel';
import './TextQuickEditDialog.css';

// Hosted by Html inside the component group so canvas zoom, rotation and scroll stay aligned.
export default function TextInlineEditor({ initialValue, shape, dimensions, dataText, onConfirm, onCancel }) {
    const [value, setValue] = useState(initialValue);
    const inputRef = useRef(null), wrapperRef = useRef(null);
    const finished = useRef(false), composing = useRef(false), pending = useRef(false);
    const callbacks = useRef({ onConfirm, onCancel });
    callbacks.current = { onConfirm, onCancel };
    const attrs = shape && shape.moduleJson.children[0].attrs;
    const box = shape ? readTextBox(shape) : null;
    const configured = shape && shape.moduleJson.attrs && shape.moduleJson.attrs.textBox;
    const width = box ? (configured ? box.width : (dimensions && dimensions.width) || box.width) : 120;
    const height = box ? (configured ? box.height : (dimensions && dimensions.height) || box.height) : 38;
    const commit = () => {
        if (finished.current) return;
        if (composing.current) { pending.current = true; return; }
        finished.current = true;
        callbacks.current.onConfirm(inputRef.current ? inputRef.current.value : initialValue);
    };
    useLayoutEffect(() => {
        if (!inputRef.current) return;
        inputRef.current.focus();
        inputRef.current.select();
    }, []);
    useLayoutEffect(() => {
        const input = inputRef.current;
        if (!input || !box) return;
        input.style.height = '0px';
        input.style.height = Math.max(1, Math.min(input.scrollHeight,
            height - box.paddingTop - box.paddingBottom)) + 'px';
    }, [value, height, box && box.paddingTop, box && box.paddingBottom]);
    useEffect(() => {
        const outside = event => { if (wrapperRef.current && !wrapperRef.current.contains(event.target)) commit(); };
        document.addEventListener('pointerdown', outside, true);
        return () => document.removeEventListener('pointerdown', outside, true);
    }, []);
    if (!attrs || !box) return null;
    const fontSize = Number(attrs.fontSize) || 18;
    return <div ref={wrapperRef} className="text-inline-editor" style={{ width, height,
        padding: `${box.paddingTop}px ${box.paddingRight}px ${box.paddingBottom}px ${box.paddingLeft}px`,
        borderRadius: Math.min(box.cornerRadius, width / 2, height / 2),
        justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[box.verticalAlign],
        opacity: attrs.opacity === undefined ? 1 : attrs.opacity }}
        onPointerDown={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()}
        onDoubleClick={event => event.stopPropagation()} onContextMenu={event => event.stopPropagation()}>
        <textarea ref={inputRef} value={value} aria-label={t(dataText ? 'textQuickEdit.description' : 'textQuickEdit.content')}
            title={t('textQuickEdit.hint')} spellCheck={false} wrap={box.overflow === 'wrap' ? 'soft' : 'off'}
            style={{ fontSize, fontFamily: resolveI18nToken(attrs.fontFamily) || 'Arial',
                fontWeight: /bold/.test(attrs.fontStyle || '') ? 'bold' : 'normal',
                fontStyle: /italic/.test(attrs.fontStyle || '') ? 'italic' : 'normal',
                color: attrs.fill || '#000000', lineHeight: Number(attrs.lineHeight) || 1,
                letterSpacing: Number(attrs.letterSpacing) || 0, textDecoration: attrs.textDecoration,
                textAlign: box.align }}
            onChange={event => setValue(event.target.value)} onBlur={commit}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; if (pending.current) commit(); }}
            onKeyDown={event => {
                event.stopPropagation();
                if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === 'Escape') {
                    event.preventDefault(); finished.current = true; callbacks.current.onCancel();
                } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault(); commit();
                }
            }} />
    </div>;
}
