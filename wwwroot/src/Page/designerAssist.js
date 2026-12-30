import { bindingToken, nestedBindings } from './bindingInventory';
import { captureTextStyle, applyTextStyleToSelection } from './textStyleClipboard';

export function searchFields(shape) {
    const values = [shape.id, shape.name, shape.groupId];
    const visit = obj => {
        if (!obj || typeof obj !== 'object') return;
        Object.entries(obj).forEach(([key, value]) => {
            if (value && typeof value === 'object') visit(value);
            else if (/^(text|title|name|label|className|kind|dev|deviceName|devName|devkey|key|deviceId|sourceHost|alias|seriesName|templatePoint|bindTemplatePoint|cmdtype|unit|eventName|src)$/i.test(key)
                && value != null && !String(value).startsWith('data:')) values.push(value);
        });
    };
    visit(shape.moduleJson);
    return Array.from(new Set(values.filter(v => v != null && v !== '').map(String)));
}

export function paint(source, targets) {
    const style = captureTextStyle(source);
    const child = source.moduleJson.children[0];
    const fields = ['fill','stroke','strokeWidth','dash','opacity','cornerRadius','shadowColor','shadowBlur',
        'shadowOffsetX','shadowOffsetY','shadowOpacity','fontFamily','fontSize','fontStyle','textDecoration','align','verticalAlign'];
    return targets.map(target => {
        if (target.draggable === false || target.id === source.id || !target.moduleJson) return target;
        if (style) return applyTextStyleToSelection([target], [target.id], style)[0];
        const first = (target.moduleJson.children || [])[0];
        if (!first || first.className !== child.className || !child.attrs || !first.attrs) return target;
        const attrs = { ...first.attrs };
        fields.forEach(key => {
            if (child.attrs[key] !== undefined) attrs[key] = child.attrs[key];
        });
        if (JSON.stringify(attrs) === JSON.stringify(first.attrs)) return target;
        const children = [{ ...first, attrs }, ...target.moduleJson.children.slice(1)];
        return { ...target, moduleJson: { ...target.moduleJson, children } };
    });
}

export function gridPlan(box, width, height, cols, rows, gapX, gapY) {
    if (!box) return { error: 'bounds' };
    if (![cols, rows, gapX, gapY].every(Number.isInteger) || cols < 1 || rows < 1 ||
        cols * rows < 2 || cols * rows > 100 || gapX < 0 || gapY < 0) return { error: 'limits' };
    const stepX = box.width + gapX;
    const stepY = box.height + gapY;
    const right = box.x + stepX * cols - gapX;
    const bottom = box.y + stepY * rows - gapY;
    if (!(box.width > 0 && box.height > 0 && box.x >= -0.5 && box.y >= -0.5 && right <= width + 0.5 && bottom <= height + 0.5))
        return { error: 'bounds' };
    return { cells: Array.from({length: cols * rows}, (_, i) => ({
        dx: i % cols * stepX, dy: Math.floor(i / cols) * stepY
    })) };
}

function copyAt(shape, cell, id, index, binding, increment) {
    const copy = JSON.parse(JSON.stringify(shape));
    copy.id = id;
    copy.groupId = null;
    copy.x = Number(shape.x || 0) + cell.dx;
    copy.y = Number(shape.y || 0) + cell.dy;
    const attrs = copy.moduleJson.children[0].attrs;
    if (increment && typeof attrs.text === 'string') {
        attrs.text = attrs.text.replace(/\d+(?!.*\d)/, n => String(Number(n) + index + 1).padStart(n.length, '0'));
    }
    if (binding) copy.moduleJson.attrs.dataKey = [binding];
    return copy;
}

export function createCopies(source, cells, ids, bindings, increment) {
    return cells.slice(1).map((cell, index) =>
        copyAt(source, cell, ids[index], index, bindings && bindings[index], increment));
}

export function arrayBounds(rects) {
    if (!rects.length || rects.some(r => !r || !(r.width > 0 && r.height > 0))) return null;
    const x = Math.min(...rects.map(r => r.x));
    const y = Math.min(...rects.map(r => r.y));
    return {
        x, y,
        width: Math.max(...rects.map(r => r.x + r.width)) - x,
        height: Math.max(...rects.map(r => r.y + r.height)) - y
    };
}

export function canNumber(shape) {
    const child = shape.moduleJson.children[0];
    const attrs = shape.moduleJson.attrs || {};
    return child.className === 'Text' && !(attrs.dataKey && attrs.dataKey.length)
        && typeof child.attrs.text === 'string' && /\d/.test(child.attrs.text);
}

export function supportsGroupArray(shape) {
    const mod = shape.moduleJson;
    const child = mod.children[0];
    return !(shape.clickEvnt || []).length && !(mod.clickEvnt || []).length && !shape.commandPassword
        && !['cabinetAssets', 'doorRemoteControl', 'setpointRegulator', 'microModule3D', 'blenderRoom'].includes(child.className);
}

// Auto-match only when every bound member can be verified against one device.
export function arrayPoints(sources) {
    const points = [];
    for (const shape of sources) {
        const mod = shape.moduleJson;
        const attrs = mod.attrs || {};
        const child = mod.children[0];
        if (!supportsGroupArray(shape) || nestedBindings(shape).length || attrs.alarmListFilter ||
            ['eventKey', 'dataParamsKey', 'dataDevKey'].some(k => attrs[k] && attrs[k].length)) return [];
        const list = attrs.dataKey || [];
        if (!list.length) continue;
        if (list.length !== 1 || child.className !== 'Text' || child.attrs.name !== 'description') return [];
        const b = list[0];
        if (!b || !b.key || !b.name || b.parkey || b.paramskey ||
            (points.length && bindingToken(points[0].binding) !== bindingToken(b))) return [];
        points.push({ id: shape.id, binding: b });
    }
    return points;
}

export function matchArrayPoints(points, candidates, makeBinding) {
    const mapped = new Map();
    for (const { id, binding } of points) {
        const hits = candidates.filter(p => p.name === binding.name &&
            (!binding.cmdtype || String(p.cmdtype) === String(binding.cmdtype)));
        if (hits.length !== 1) return null;
        mapped.set(id, { ...binding, ...makeBinding(hits[0]) });
    }
    return mapped;
}

export function createArrayCopies(sources, cells, prefix, bindings, increment) {
    const copies = [];
    cells.slice(1).forEach((cell, index) => {
        const groups = new Map();
        sources.forEach(shape => {
            const id = prefix + copies.length;
            const copy = copyAt(shape, cell, id, index, bindings && bindings[index].get(shape.id), increment && canNumber(shape));
            if (shape.groupId && sources.length > 1) {
                if (!groups.has(shape.groupId)) groups.set(shape.groupId, 'group_' + id);
                copy.groupId = groups.get(shape.groupId);
            }
            copies.push(copy);
        });
    });
    return copies;
}

// Preserve spreadsheet order. Reject ambiguous names, repeated IDs and the original device.
export function resolveDeviceColumn(text, devices, original) {
    const names = new Map();
    const ids = new Map();
    devices.forEach(d => {
        const id = String(d.id);
        const name = String(d.DeviceName || '').trim();
        ids.set(id, id);
        if (name) names.set(name, names.has(name) ? null : id);
    });
    const rows = text.trim().split(/\r?\n/);
    const seen = new Set([String(original)]);
    const selected = [];
    for (let i = 0; i < rows.length; i++) {
        const value = rows[i].trim();
        const byName = names.get(value);
        const byId = ids.get(value);
        const id = byId || byName;
        if (!id || seen.has(id) || (byId && names.has(value) && byName !== byId)) {
            return { errorLine: i + 1 };
        }
        seen.add(id);
        selected.push(id);
    }
    return { selected };
}
