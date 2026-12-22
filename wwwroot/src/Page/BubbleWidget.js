import React, { useEffect, useState } from 'react';
import { bubbleStyle } from './bubble';
import './bubble.css';

function silhouette(w, h, tail, size, radius) {
    const s = Math.min(size, w / 4, h / 4);
    const l = tail === 'left' ? s : 0, r = tail === 'right' ? w - s : w;
    const t = tail === 'top' ? s : 0, b = tail === 'bottom' ? h - s : h;
    const q = Math.max(0, Math.min(radius, (r - l) / 2 - s, (b - t) / 2 - s));
    const x = w / 2, y = h / 2;
    return [
        'M', l+q, t, tail === 'top' ? `H${x-s} L${x} 0 L${x+s} ${t}` : '',
        'H', r-q, 'Q', r,t,r,t+q, tail === 'right' ? `V${y-s} L${w} ${y} L${r} ${y+s}` : '',
        'V', b-q, 'Q', r,b,r-q,b, tail === 'bottom' ? `H${x+s} L${x} ${h} L${x-s} ${b}` : '',
        'H', l+q, 'Q', l,b,l,b-q, tail === 'left' ? `V${y+s} L0 ${y} L${l} ${y-s}` : '',
        'V', t+q, 'Q', l,t,l+q,t, 'Z'
    ].join(' ');
}

export default function BubbleWidget({ attrs, editing, id }) {
    const [simulate, setSimulate] = useState(false);
    useEffect(() => {
        if (!editing) return;
        const receive = e => { if (e.detail.id === id) setSimulate(e.detail.alarm); };
        window.addEventListener('vi-bubble-preview', receive);
        return () => window.removeEventListener('vi-bubble-preview', receive);
    }, [editing, id]);
    const a = bubbleStyle(attrs);
    const alarm = editing ? simulate : a.bubbleAlarm;
    const style = {
        width: a.width, height: a.height, fontSize: a.fontSize, fontWeight: a.bold ? 700 : undefined,
        color: alarm ? a.alarmFill : a.fill, animationDuration: a.period + 's'
    };
    const pulse = alarm && a.pulse ? ' vi-bubble-pulse' : '';
    if (a.skin !== 'custom') {
        return <div className={'tipstxt' + pulse} style={{ ...style, lineHeight: Math.max(1, a.height - 2) + 'px' }}>{a.text}</div>;
    }
    const w = Math.max(1, Number(a.width)), h = Math.max(1, Number(a.height));
    const s = Math.min(a.tailSize, w / 4, h / 4);
    const inset = a.borderWidth / 2;
    const padding = ['top','right','bottom','left'].map(edge => (edge === a.tail ? s : 0) + 'px').join(' ');
    return <div className={'vi-bubble' + pulse} style={{ ...style, padding }}>
        <svg width={w} height={h} aria-hidden="true">
            <path transform={`translate(${inset} ${inset})`} d={silhouette(Math.max(1,w-2*inset),Math.max(1,h-2*inset),a.tail,s,a.radius)}
                fill={alarm ? a.alarmBackground : a.background} fillOpacity={(alarm ? a.alarmOpacityPercent : a.opacityPercent)/100}
                stroke={alarm ? a.alarmBorder : a.border} strokeWidth={a.borderWidth} strokeLinejoin="round" />
        </svg>
        <span>{a.text}</span>
    </div>;
}
