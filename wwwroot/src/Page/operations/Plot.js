import React, { useState } from 'react';
import { compact, plottedSample } from './values';
import { formatHistoryRequestTime } from '../dataDetailsHistory';
import { o } from './shared';

const colors = ['#62e5d7', '#ffb453', '#7fb5ff', '#ff8caf'];
export default function Plot({ lines, unit, range, cursor, onCursor, marks = [], step = false, compactView = false }) {
    const [hover, setHover] = useState(null);
    let low = Infinity, high = -Infinity, latest = 0;
    lines.forEach(line => line.samples.forEach(({ value, time }) => {
        latest = Math.max(latest, time);
        if (Number.isFinite(value)) { low = Math.min(low, value); high = Math.max(high, value); }
    }));
    if (!Number.isFinite(low)) return <div className="ops-message">{o('noSamples')}</div>;
    if (low === high) { low -= 0.5; high += 0.5; }
    const span = Math.max(1, range.end - range.start);
    const x = time => 83 + (time - range.start) * 646 / span;
    const y = value => 146 - 128 * (value - low) / (high - low);
    const current = cursor || hover || latest;
    const move = event => {
        const box = event.currentTarget.getBoundingClientRect();
        const matrix = event.currentTarget.getScreenCTM && event.currentTarget.getScreenCTM();
        const point = matrix && matrix.a ? (event.clientX - matrix.e) / matrix.a : (event.clientX - box.left) * 750 / box.width;
        const pos = Math.max(0, Math.min(1, (point - 83) / 646));
        (onCursor || setHover)(Math.round(range.start + pos * span));
    };
    const font = compactView ? 23 : 15;
    return <div>
        <svg viewBox="0 0 750 182" className="ops-plot" role="img" aria-label={lines.map(l => l.name).join(' / ')}
            onPointerMove={move} onPointerDown={move}>
            {[low, (low + high) / 2, high].map(v => <g key={v}>
                <path stroke="#294765" d={'M83 ' + y(v) + 'h646'} />
                <text fontSize={font} fill="#abc9e6" x="75" textAnchor="end" y={y(v) + 5}>{compact(v)}</text>
            </g>)}
            {marks.map((m, i) => <path key={i} d={'M' + x(m.time) + ' 15V146'} stroke={m.color || '#ef8294'} strokeDasharray="4 3" opacity=".7" />)}
            {lines.map(({ samples }, idx) => {
                let last = null;
                const coords = samples.map(p => {
                    if (!Number.isFinite(p.value)) { last = null; return ''; }
                    const px = x(p.time).toFixed(1), py = y(p.value).toFixed(1);
                    const point = !last || p.gap ? 'M' + px + ' ' + py + 'h.2' :
                        step ? 'H' + px + 'V' + py : 'L' + px + ' ' + py;
                    last = p;
                    return point;
                }).join('');
                return <path key={idx} d={coords} stroke={colors[idx % colors.length]} strokeWidth="2.4"
                    strokeLinecap="round" fill="none" strokeDasharray={idx === 1 ? '5 4' : undefined} />;
            })}
            <path stroke="#9ec2d8" d={'M' + x(current) + ' 12V146'} opacity=".8" />
            {[range.start, range.end].map((time, i) => <text key={i} fontSize={font} x={x(time)} y="173" fill="#9ab8d5"
                textAnchor={i ? 'end' : 'start'}>{formatHistoryRequestTime(time).slice(compactView ? 11 : 5)}</text>)}
        </svg>
        <div className="ops-legend">{!compactView && <small>{formatHistoryRequestTime(current)}</small>}
            {lines.map(({ name, samples }, i) => {
                const p = plottedSample(samples, current, step);
                return <b key={i} style={{ color: colors[i % colors.length] }}>
                    {name}　{compact(p && p.value)} {unit} {p && <small>({formatHistoryRequestTime(p.time).slice(11)}
                        {step && p.raw ? ' · ' + o('before') + ' ' + p.raw : ''})</small>}
                </b>;
            })}
        </div>
    </div>;
}
