import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Html } from 'react-konva-utils';
import { Shape } from 'react-konva';
import { t } from '../i18n';
import { defaultSections, jointFractions, parseSections, pointOnRope, projectJoint } from './locatingRope';
import { buildRopePath, createRope, paintRope, snapRopePoint } from './leakRope';
import { editRoute, segmentLayout } from './ropeRoute';

function stagePoint(stage, event) {
    const box = stage.getContent().getBoundingClientRect();
    return {
        x: (event.clientX - box.left) * stage.width() / box.width,
        y: (event.clientY - box.top) * stage.height() / box.height,
    };
}

function localPoint(node, event, clamp = false) {
    const stage = node.getStage();
    const { x, y } = stagePoint(stage, event);
    return node.getAbsoluteTransform().copy().invert().point({
        x: clamp ? Math.max(0, Math.min(stage.width(), x)) : x,
        y: clamp ? Math.max(0, Math.min(stage.height(), y)) : y,
    });
}

function routeFrame(node) {
    const stage = node.getStage();
    return {
        matrix: node.getAbsoluteTransform().getMatrix().slice(),
        width: stage.width(), height: stage.height(),
    };
}

function JointHandles({ nodeRef, path, cfg, onDraft, onCommit }) {
    const drag = useRef(null);
    const layout = parseSections(cfg.sections);
    const joints = jointFractions(cfg, layout);
    if (path.length < 2 || !joints.length) return null;

    const start = (event, index, p) => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        const point = localPoint(nodeRef.current, event);
        drag.current = {
            index, id: event.pointerId, initial: joints, next: joints,
            dx: point.x - p.x, dy: point.y - p.y,
        };
    };
    const move = event => {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        const point = localPoint(nodeRef.current, event);
        point.x -= active.dx;
        point.y -= active.dy;
        const next = active.initial.slice();
        next[active.index] = projectJoint(path, point, next, active.index, cfg.reverse,
            Math.max(22, cfg.thickness * 2.5));
        active.next = next;
        onDraft(next);
    };
    const end = (event, commit) => {
        const active = drag.current;
        if (!active || (event.pointerId != null && active.id !== event.pointerId)) return;
        drag.current = null;
        onDraft(null);
        if (commit && Math.abs(active.next[active.index] - active.initial[active.index]) > 1e-7) {
            onCommit(active.next);
        }
    };
    return <Html divProps={{ style: { pointerEvents: 'none', zIndex: 1000 } }}>
        {joints.map((fraction, index) => {
            const p = pointOnRope(path, fraction, cfg.reverse);
            const label = t('rope.joint') + ' ' + (index + 1) + ' / ' + Number(layout.ends[index].toFixed(3)) + ' m';
            return <button key={index} type="button" className="ropeJoint" title={label} aria-label={label}
                style={{ left: p.x, top: p.y }}
                onPointerDown={event => start(event, index, p)} onPointerMove={move}
                onPointerUp={event => end(event, true)}
                onPointerCancel={event => end(event, false)} onLostPointerCapture={event => end(event, false)}
                onKeyDown={event => {
                    if (event.key === 'Escape') {
                        event.stopPropagation();
                        end(event, false);
                    }
                }}>{index + 1}</button>;
        })}
    </Html>;
}

function RouteHandles({ nodeRef, cfg, points, draft, onDraft, onCommit }) {
    const drag = useRef(null);
    const cancel = () => {
        drag.current = null;
        onDraft(null);
    };
    useEffect(() => {
        const key = event => {
            if (drag.current && event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                drag.current = null;
                onDraft(null);
            }
        };
        window.addEventListener('keydown', key, true);
        return () => window.removeEventListener('keydown', key, true);
    }, [onDraft]);
    const commit = change => {
        if (change) onCommit(change);
    };
    const remove = index => {
        if (!drag.current) commit(editRoute(cfg, points, 'remove', index));
    };
    const start = (event, index, kind, p, grip) => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        if (kind === 'segment') {
            const node = nodeRef.current;
            drag.current = {
                index, kind, id: event.pointerId, origin: stagePoint(node.getStage(), event),
                frame: routeFrame(node),
            };
            return;
        }
        const q = localPoint(nodeRef.current, event);
        drag.current = {
            index, kind, id: event.pointerId, origin: p,
            dx: grip[0] - q.x, dy: grip[1] - q.y,
            edit: kind === 'insert' ? editRoute(cfg, points, kind, index, p) : null,
        };
    };
    const move = event => {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        const { index, kind, origin } = active;
        if (kind === 'segment') {
            const cursor = stagePoint(nodeRef.current.getStage(), event);
            active.edit = editRoute(cfg, points, kind, index,
                [cursor.x - origin.x, cursor.y - origin.y], active.frame);
            onDraft(active.edit);
            return;
        }
        const q = localPoint(nodeRef.current, event, true);
        const ref = index > 0 ? points[index - 1] : points[1];
        const point = snapRopePoint([{ x: ref[0], y: ref[1] }],
            { x: q.x + active.dx, y: q.y + active.dy }, event.shiftKey);
        const same = Math.hypot(point.x - origin[0], point.y - origin[1]) < .01;
        active.edit = same && kind === 'move' ? null : editRoute(cfg, points, kind, index, [point.x, point.y]);
        onDraft(active.edit);
    };
    const end = event => {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        cancel();
        commit(active.edit);
    };
    const abort = event => {
        if (drag.current && drag.current.id === event.pointerId) cancel();
    };
    const pointerEvents = {
        onPointerMove: move, onPointerUp: end, onPointerCancel: abort, onLostPointerCapture: abort,
    };
    const active = drag.current;
    const movingSegment = active && active.kind === 'segment' && draft;
    const route = movingSegment ? draft.points : points;
    const frame = nodeRef.current ? routeFrame(nodeRef.current) : undefined;
    const segments = route.map((p, i) => i > 0 && segmentLayout(route[i - 1], p, cfg.thickness, frame));
    const segment = ({ length, size, angle, cursor }, i) => {
        const from = route[i - 1];
        return <span key={'segment' + i} tabIndex={-1} title={t('rope.dragSegment') + ' ' + i}
            className={'ropeSegment' + (length < 30 ? ' isShort' : '') + (movingSegment && active.index === i ? ' isDragging' : '')}
            style={{ left: from[0], top: from[1] - size / 2, width: length, height: size,
                transform: 'rotate(' + angle + 'rad)', cursor }}
            onPointerDown={event => start(event, i, 'segment')} {...pointerEvents} />;
    };
    const handle = (kind, i, base, grip = base) => {
        const insert = kind === 'insert';
        const endpoint = !insert && (i === 0 || i === points.length - 1);
        const moving = active && active.kind === kind && active.index === i;
        const p = draft && moving ? draft.points[i] : grip;
        const title = t(insert ? 'rope.insert' : endpoint ? 'rope.endpoint' : 'rope.vertex') + ' ' + (insert ? i : i + 1);
        return <button type="button" key={kind + i} title={title} aria-label={title}
            className={'ropeVertex ' + (insert ? 'isInsert' : endpoint ? 'isEndpoint' : 'isBend')}
            style={{ left: p[0], top: p[1], visibility: insert && draft && !moving ? 'hidden' : 'visible' }}
            onPointerDown={event => start(event, i, kind, base, grip)} {...pointerEvents}
            onContextMenu={event => {
                event.preventDefault();
                if (!insert && !endpoint) remove(i);
            }}
            onClick={event => {
                if (event.detail === 0 && insert && !active) commit(editRoute(cfg, points, 'insert', i, base));
            }}
            onKeyDown={event => {
                if (event.key === 'Delete' || event.key === 'Backspace') {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!insert && !endpoint) remove(i);
                }
            }}>{insert ? '+' : null}</button>;
    };
    return <Html divProps={{ style: { pointerEvents: 'none', zIndex: 1000 } }}>
        {segments.map((s, i) => s && segment(s, i))}
        {segments.map((s, i) => s && handle('insert', i, s.mid, s.insert))}
        {route.map((p, i) => handle('move', i, p))}
    </Html>;
}

export function LeakRopeView({ moduleJson, preview, onJointChange, onEditRoute, onRouteChange }) {
    const nodeRef = useRef(null);
    const [draft, setDraft] = useState(null);
    const [routeDraft, setRouteDraft] = useState(null);
    const editing = !preview && !!onRouteChange;
    useEffect(() => {
        setDraft(null);
        setRouteDraft(null);
    }, [editing]);
    const child = moduleJson.children[0].attrs;
    const attrs = moduleJson.attrs;
    const base = attrs.leakRope;
    if (!base || !Array.isArray(base.points) || base.points.length < 2) return null;
    const editable = !editing && !preview && onJointChange && base.sections !== undefined;
    const edit = editing && routeDraft;
    const joints = edit ? edit.joints : editable && draft;
    const cfg = joints ? { ...base, joints } : base;
    const savedPoints = cfg.points.map(([x, y]) => [x * child.width, y * child.height]);
    const points = edit ? edit.points : savedPoints;
    const state = child.connection ? 'unknown' : attrs.ropeState || (preview ? 'unknown' : 'normal');
    const locator = cfg.sections === undefined ? null : { cfg, wet: state === 'wet', location: attrs.ropeLocation };
    return <React.Fragment>
        <Shape ref={nodeRef} width={child.width} height={child.height}
            onDblClick={onEditRoute} onDblTap={onEditRoute}
            stroke="#000" strokeWidth={1} hitStrokeWidth={Math.max(12, cfg.thickness)}
            sceneFunc={ctx => paintRope(ctx._context, points, cfg.thickness, cfg.spiral, state, locator)}
            hitFunc={(ctx, shape) => {
                ctx.beginPath();
                points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
                ctx.strokeShape(shape);
            }} />
        {editing && <RouteHandles nodeRef={nodeRef} cfg={base} points={savedPoints}
            draft={routeDraft} onDraft={setRouteDraft} onCommit={onRouteChange} />}
        {editable && <JointHandles nodeRef={nodeRef} path={buildRopePath(points, cfg.thickness)}
            cfg={cfg} onDraft={setDraft} onCommit={onJointChange} />}
    </React.Fragment>;
}

export function RopePen({ locating, stage, width, height, displayWidth, displayHeight, onDone }) {
    const [points, setPoints] = useState([]);
    const [cursor, setCursor] = useState(null);
    const canvas = useRef(null);
    const finish = () => {
        const shape = createRope(points, String(Date.now()), locating);
        if (shape) onDone(shape);
    };
    useEffect(() => {
        const key = e => {
            if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable=true]')) return;
            if (e.key === 'Escape') onDone(null);
            else if (e.key === 'Enter') finish();
            else if (e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z')) {
                setPoints(list => list.slice(0, -1));
                setCursor(null);
            } else return;
            e.preventDefault();
            e.stopImmediatePropagation();
        };
        window.addEventListener('keydown', key, true);
        return () => window.removeEventListener('keydown', key, true);
    });
    useEffect(() => {
        const ctx = canvas.current.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        const path = cursor ? points.concat(cursor) : points;
        paintRope(ctx, path.map(p => [p.x, p.y]), 8, true, 'normal', locating ? { cfg: { sections: defaultSections } } : null);
        points.forEach(p => {
            ctx.fillStyle = '#0c2436';
            ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
            ctx.fillStyle = '#fff';
            ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
        });
    }, [points, cursor, width, height, locating]);
    const position = e => {
        const box = canvas.current.getBoundingClientRect();
        return snapRopePoint(points, {
            x: Math.round((e.clientX - box.left) * width / box.width),
            y: Math.round((e.clientY - box.top) * height / box.height),
        }, e.shiftKey);
    };
    return <React.Fragment>
        {createPortal(<canvas ref={canvas} width={width} height={height}
            style={{ position: 'absolute', top: 0, left: 0, zIndex: 999999, cursor: 'crosshair',
                width: displayWidth, height: displayHeight }}
            onMouseMove={e => setCursor(position(e))}
            onMouseLeave={() => setCursor(null)}
            onClick={e => {
                if (e.detail > 1) return;
                const p = position(e), last = points[points.length - 1];
                if (!last || p.x !== last.x || p.y !== last.y) setPoints(points.concat(p));
                setCursor(null);
            }}
            onDoubleClick={finish}
            onContextMenu={e => { e.preventDefault(); finish(); }}
        />, stage.container())}
        <div className="vi-brush">
            <strong>{t(locating ? 'rope.locating' : 'rope.title')}</strong>{t('rope.hint')}
            <button disabled={points.length < 2} onClick={finish}>{t('rope.finish')}</button>
            <button onClick={() => onDone(null)}>Esc</button>
        </div>
    </React.Fragment>;
}
