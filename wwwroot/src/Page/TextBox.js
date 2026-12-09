import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Group, Rect, Text } from 'react-konva';
import { Html } from 'react-konva-utils';
import { readTextBox } from './textBoxModel';

function FullTextTooltip({ text, point }) {
    const ref = useRef(null);
    const [position, setPosition] = useState(point);
    useLayoutEffect(() => {
        const bounds = ref.current.getBoundingClientRect();
        setPosition({ x: Math.max(8, Math.min(point.x + 12, window.innerWidth - bounds.width - 8)),
            y: Math.max(8, Math.min(point.y + 16, window.innerHeight - bounds.height - 8)) });
    }, [point, text]);
    // Html hosts a DOM root, so the portal stays outside the canvas and its transforms.
    return createPortal(<div ref={ref} role="tooltip" className="text-box-tooltip" style={{
        position: 'fixed', left: position.x, top: position.y, zIndex: 10000, pointerEvents: 'none',
        maxWidth: 'min(480px, calc(100vw - 16px))', padding: '8px 12px', borderRadius: 6,
        background: '#172536', color: '#f5f8fc', border: '1px solid #64798e',
        boxShadow: '0 4px 16px rgba(0,0,0,0.3)', font: '14px/1.5 Arial, sans-serif',
        whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'left',
    }}>{text}</div>, document.body);
}

// Keep the persisted single Text child intact for bindings and history cards.
export default function TextBox({ shape, attrs, isFirefox = false, isEditing = false, renderAsHtmlOverlay = false, htmlZIndex = 10, onOverlayClick }) {
    const box = readTextBox(shape);
    const availableWidth = Math.max(0, box.width - box.paddingLeft - box.paddingRight);
    const availableHeight = Math.max(0, box.height - box.paddingTop - box.paddingBottom);
    const uniformPadding = [box.paddingTop, box.paddingRight, box.paddingBottom, box.paddingLeft].every(value => value === box.padding);
    const contentBounds = uniformPadding ? { width: box.width, height: box.height, padding: box.padding }
        : { x: box.paddingLeft, y: box.paddingTop, width: Math.max(1, availableWidth), height: Math.max(1, availableHeight), padding: 0 };
    const textRef = useRef(null);
    const [lines, setLines] = useState([]);
    const [truncated, setTruncated] = useState(false);
    const [hover, setHover] = useState(null);
    const text = attrs.text == null ? '' : String(attrs.text);
    const fontSize = attrs.fontSize || 18, lineHeight = attrs.lineHeight || 1;
    const letterSpacing = attrs.letterSpacing || 0;
    const wrap = box.overflow === 'wrap' ? (attrs.wrap === 'char' ? 'char' : 'word') : 'none';
    const ellipsis = box.overflow === 'ellipsis';
    const radius = Math.min(box.cornerRadius, box.width / 2, box.height / 2);
    const strokeWidth = box.borderEnabled ? Math.min(box.borderWidth, box.width / 2, box.height / 2) : 0;
    const inset = strokeWidth / 2;
    const dash = box.borderStyle === 'dashed' ? [strokeWidth * 4, strokeWidth * 2]
        : box.borderStyle === 'dotted' ? [strokeWidth, strokeWidth * 2] : [];
    const { x = 0, y = 0, rotation, scaleX, scaleY, skewX, skewY, ...textAttrs } = attrs;
    useLayoutEffect(() => {
        const node = textRef.current;
        if (!node) return;
        const sourceLines = text.split('\n');
        setTruncated(ellipsis && text.length > 0 && (sourceLines.length * fontSize * lineHeight > availableHeight
            || sourceLines.some(line => node.measureSize(line).width + letterSpacing * line.length > availableWidth)));
        if (isFirefox) {
            const next = node.textArr.map(line => line.text);
            setLines(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
        }
    }, [text, fontSize, lineHeight, letterSpacing, attrs.fontFamily, attrs.fontStyle, box.width, box.height,
        box.padding, box.paddingTop, box.paddingRight, box.paddingBottom, box.paddingLeft, wrap, ellipsis, isFirefox]);
    useEffect(() => {
        if (!hover) return undefined;
        const dismiss = () => setHover(null);
        const keydown = event => { if (event.key === 'Escape') dismiss(); };
        window.addEventListener('scroll', dismiss, true);
        window.addEventListener('blur', dismiss);
        window.addEventListener('keydown', keydown);
        return () => {
            window.removeEventListener('scroll', dismiss, true);
            window.removeEventListener('blur', dismiss);
            window.removeEventListener('keydown', keydown);
        };
    }, [hover]);
    const dismiss = () => setHover(null);
    const clipText = context => {
        context.beginPath();
        context.moveTo(radius, 0);
        context.arcTo(box.width, 0, box.width, box.height, radius);
        context.arcTo(box.width, box.height, 0, box.height, radius);
        context.arcTo(0, box.height, 0, 0, radius);
        context.arcTo(0, 0, box.width, 0, radius);
        context.closePath();
    };
    const useHtmlOverlay = Boolean(isFirefox || renderAsHtmlOverlay);
    const borderCss = box.borderEnabled && strokeWidth > 0
        ? `${strokeWidth}px ${box.borderStyle || 'solid'} ${box.borderColor || 'transparent'}`
        : 'none';
    const overlayStyle = {
        width: box.width,
        height: box.height,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[box.verticalAlign] || 'flex-start',
        padding: uniformPadding ? box.padding : `${box.paddingTop}px ${box.paddingRight}px ${box.paddingBottom}px ${box.paddingLeft}px`,
        borderRadius: radius,
        backgroundColor: renderAsHtmlOverlay ? (box.backgroundColor || 'transparent') : 'transparent',
        border: renderAsHtmlOverlay ? borderCss : 'none',
        overflow: 'hidden',
        opacity: attrs.opacity !== undefined ? attrs.opacity : 1,
    };
    const overlayTextStyle = {
        flexShrink: 0,
        width: '100%',
        fontFamily: attrs.fontFamily || 'Arial',
        fontSize,
        lineHeight,
        letterSpacing,
        fontWeight: /bold/i.test(attrs.fontStyle || '') ? 'bold' : 'normal',
        fontStyle: /italic/i.test(attrs.fontStyle || '') ? 'italic' : 'normal',
        color: attrs.fill || '#000000',
        textDecoration: attrs.textDecoration,
        textAlign: box.align,
        whiteSpace: isFirefox ? 'pre' : (wrap === 'none' ? 'pre' : 'pre-wrap'),
        wordBreak: wrap === 'char' ? 'break-all' : 'break-word',
        textOverflow: ellipsis ? 'ellipsis' : 'clip',
        overflow: 'hidden',
    };
    return <Group name="text-box" x={x} y={y} rotation={rotation} scaleX={scaleX} scaleY={scaleY} skewX={skewX} skewY={skewY}
        onMouseEnter={event => {
            if (!isEditing && truncated && !event.evt.buttons) setHover({ x: event.evt.clientX, y: event.evt.clientY });
        }} onMouseLeave={dismiss} onMouseDown={dismiss} onTouchStart={dismiss}>
        <Rect name="text-box-border" x={inset} y={inset} width={box.width - strokeWidth} height={box.height - strokeWidth}
            fill={box.backgroundColor} cornerRadius={Math.max(0, radius - inset)} stroke={box.borderColor} strokeEnabled={box.borderEnabled} strokeWidth={strokeWidth}
            dash={dash} opacity={renderAsHtmlOverlay ? 0 : attrs.opacity} />
        <Group name="text-box-content" clipFunc={clipText} visible={!isEditing}>
            <Text ref={textRef} {...textAttrs} {...contentBounds}
                align={box.align} verticalAlign={box.verticalAlign} wrap={wrap} ellipsis={ellipsis} text={text}
                visible={!useHtmlOverlay && availableWidth > 0 && availableHeight > 0} />
        </Group>
        {useHtmlOverlay && <Html divProps={{
            style: {
                pointerEvents: onOverlayClick ? 'auto' : 'none',
                cursor: onOverlayClick ? 'pointer' : undefined,
                zIndex: htmlZIndex,
                visibility: isEditing ? 'hidden' : 'visible',
            },
        }}>
            <div className="text-box-fallback" style={overlayStyle} onClick={onOverlayClick || undefined}>
                <div style={overlayTextStyle}>
                    {availableWidth > 0 && availableHeight > 0 ? (isFirefox ? lines.join('\n') : text) : ''}
                </div>
            </div>
        </Html>}
        {hover && truncated && !isEditing && <Html transform={false} divProps={{ style: { pointerEvents: 'none', position: 'absolute', zIndex: 10000 } }}>
            <FullTextTooltip text={text} point={hover} />
        </Html>}
    </Group>;
}
