import React, { useLayoutEffect, useRef, useState } from 'react';
import { resolveI18nToken, t } from '../i18n';
import { isDataTextShape } from './dataTextInfoCard';
import { isTextBoxShape } from './textBoxModel';
import './BatchTextSeries.css';

const label = key => t('textSeries.' + key);
const read = shape => {
    const value = resolveI18nToken(shape.moduleJson.children[0].attrs.text);
    return value == null ? '' : String(value);
};

function staticLabel(shape) {
    if (!shape || shape.draggable === false || !isTextBoxShape(shape) || isDataTextShape(shape)) return false;
    const attrs = shape.moduleJson.attrs || {};
    const bound = ['dataKey', 'eventKey', 'dataParamsKey', 'dataDevKey', 'where'].some(key =>
        Array.isArray(attrs[key]) ? attrs[key].length : attrs[key]);
    if (bound) return false;
    // Older data text presets may declare a different dataKey input type.
    const groups = attrs.moduleAttr || [];
    return Array.isArray(groups) && groups.every(group => group && Array.isArray(group.attrGroupContent)
        && group.attrGroupContent.every(control => control && control.attrCode !== 'dataKey'));
}

function labels(seed, column, count) {
    if (column !== null) {
        if (column.includes('\t')) return { error: label('oneColumn') };
        // Excel appends one line ending after the last cell. Preserve other empty rows.
        const lines = column ? column.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n') : [];
        if (lines.some(line => line.startsWith('"') && !line.endsWith('"'))) return { error: label('multiLine') };
        const blank = lines.findIndex(line => !line.trim());
        if (blank >= 0) return { error: label('blank').replace('{n}', blank + 1) };
        if (lines.length !== count) return { error: label('mismatch').replace('{n}', count).replace('{m}', lines.length) };
        return { lines };
    }
    const match = seed.match(/(\d+)(\D*)$/);
    if (!match) return { error: label('needNumber') };
    const start = Number(match[1]);
    if (!Number.isSafeInteger(start + (count - 1))) return { error: label('tooLarge') };
    const prefix = seed.slice(0, match.index);
    return { lines: Array.from({ length: count }, (_, i) =>
        prefix + String(start + i).padStart(match[1].length, '0') + match[2]) };
}

// Use the first coordinate in each band so small offsets never cascade across rows.
function readingOrder(shapes, rows) {
    const primary = rows ? 'y' : 'x', secondary = rows ? 'x' : 'y';
    const coord = (s, axis) => Number(s[axis]) || 0;
    const sorted = shapes.slice().sort((a,b) => coord(a,primary) - coord(b,primary));
    const result = [];
    for (let i = 0; i < sorted.length;) {
        let end = i + 1;
        while (end < sorted.length && coord(sorted[end],primary) - coord(sorted[i],primary) <= 6) end++;
        result.push(...sorted.slice(i,end).sort((a,b) => coord(a,secondary) - coord(b,secondary)));
        i = end;
    }
    return result;
}

function SeriesForm({ shapes, onPatch }) {
    const [order, setOrder] = useState('rows');
    const [paste, setPaste] = useState(false);
    const [column, setColumn] = useState('');
    const [start, setStart] = useState(null);
    const input = useRef(null);
    useLayoutEffect(() => {
        const field = input.current;
        if (!field) return;
        field.focus({ preventScroll: true });
        const section = field.closest('details');
        if (section && section.scrollIntoView) section.scrollIntoView({ block: 'nearest' });
    }, [paste]);
    const ordered = readingOrder(shapes, order === 'rows');
    const first = read(ordered[0]);
    const seed = start !== null ? start : /[\r\n]/.test(first) ? '' : /\d/.test(first) ? first : first + '01';
    const { lines, error } = labels(seed, paste ? column : null, shapes.length);
    const changes = new Map();
    const preview = lines && ordered.map((shape, i) => {
        const old = read(shape);
        if (old !== lines[i]) changes.set(shape.id, lines[i]);
        return <div key={shape.id} title={'#' + shape.id + ' (' + shape.x + ', ' + shape.y + ')'}>
            <span>{i + 1}</span><span>{old || t('bulk.empty')}</span><span>→</span><strong>{lines[i]}</strong>
        </div>;
    });
    const apply = () => {
        if (!changes.size) return;
        onPatch(shape => {
            if (!changes.has(shape.id) || !staticLabel(shape)) return shape;
            const child = shape.moduleJson.children[0];
            return { ...shape, moduleJson: { ...shape.moduleJson,
                children: [{ ...child, attrs: { ...child.attrs, text: changes.get(shape.id) } }] } };
        }, shapes);
    };
    return <div className="inspector-section-body">
        <div className="inspector-segments">
            <button type="button" aria-pressed={!paste} onClick={() => setPaste(false)}>{label('series')}</button>
            <button type="button" aria-pressed={paste} onClick={() => setPaste(true)}>{label('paste')}</button>
        </div>
        <select aria-label={label('order')} value={order} onChange={e => setOrder(e.target.value)}>
            <option value="rows">{label('rows')}</option>
            <option value="columns">{label('columns')}</option>
        </select>
        {paste ? <textarea ref={input} aria-label={label('input')} placeholder={label('input')} rows="4"
            value={column} onChange={e => setColumn(e.target.value)} /> : <>
            <input ref={input} aria-label={label('start')} placeholder={label('example')} value={seed} onChange={e => setStart(e.target.value)}
                onFocus={e => e.target.select()} onPaste={e => {
                    const value = e.clipboardData.getData('text/plain');
                    if (!/[\r\n\t]/.test(value)) return;
                    e.preventDefault();
                    setColumn(value);
                    setPaste(true);
                }} />
            <span>{label('hint')}</span>
        </>}
        {error ? <span role="status">{error}</span> : <>
            <span>{label('preview')}</span>
            <div className="vi-series-preview">{preview}</div>
            <button type="button" className="inspector-accent-button" disabled={!changes.size} onClick={apply}>
                {changes.size ? label('apply').replace('{n}', changes.size) : label('unchanged')}
            </button>
        </>}
    </div>;
}

export default function BatchTextSeries({ shapes, onPatch }) {
    const [open, setOpen] = useState(false);
    if (shapes.length < 2 || !shapes.every(staticLabel)) return null;
    return <details className="inspector-section vi-text-series" onToggle={e => setOpen(e.currentTarget.open)}>
        <summary>{label('title')}<span className="inspector-chevron" aria-hidden="true" /></summary>
        {open && <SeriesForm shapes={shapes} onPatch={onPatch} />}
    </details>;
}
