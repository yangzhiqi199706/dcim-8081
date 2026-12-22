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

export function createCopies(source, cells, ids, bindings, increment) {
    return cells.slice(1).map(({dx, dy}, index) => {
        const copy = JSON.parse(JSON.stringify(source));
        copy.id = ids[index];
        copy.groupId = null;
        copy.x = Number(source.x || 0) + dx;
        copy.y = Number(source.y || 0) + dy;
        const first = copy.moduleJson.children[0];
        if (increment && typeof first.attrs.text === 'string') {
            first.attrs.text = first.attrs.text.replace(/\d+(?!.*\d)/, n => String(Number(n) + index + 1).padStart(n.length, '0'));
        }
        if (bindings) copy.moduleJson.attrs.dataKey = [bindings[index]];
        return copy;
    });
}
