import { isTextBoxShape, readTextBox, updateTextBox } from './textBoxModel';

const CLIPBOARD_KEY = 'page_designer_text_style_v1';
const BOX_FIELDS = ['padding', 'align', 'verticalAlign', 'overflow', 'backgroundColor', 'cornerRadius',
    'borderEnabled', 'borderColor', 'borderWidth', 'borderStyle', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'];
const TEXT_DEFAULTS = { fontSize: 18, fontFamily: 'Arial', fontStyle: 'normal', fill: '#000000',
    lineHeight: 1, textDecoration: '', letterSpacing: 0, opacity: 1 };
const pick = (value, fields) => fields.reduce((result, field) => ({ ...result, [field]: value[field] }), {});
const inRange = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const normalizeStyle = style => {
    if (!style || style.type !== 'text-box-style' || style.version !== 1 || !style.text || !style.box) return null;
    const text = pick(style.text, Object.keys(TEXT_DEFAULTS));
    if (!inRange(text.fontSize, 1, 1000) || !inRange(text.lineHeight, 0.01, 100)
        || !inRange(text.letterSpacing, -1000, 1000) || !inRange(text.opacity, 0, 1)
        || ['fontFamily', 'fontStyle', 'fill', 'textDecoration'].some(field => typeof text[field] !== 'string' || text[field].length > 256)) return null;
    const rawBox = pick(style.box, BOX_FIELDS);
    ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].forEach(field => {
        if (rawBox[field] === undefined) rawBox[field] = rawBox.padding;
    });
    const box = pick(readTextBox({ moduleJson: { attrs: { textBox: rawBox }, children: [{ attrs: rawBox }] } }), BOX_FIELDS);
    if (BOX_FIELDS.some(field => rawBox[field] !== box[field]) || box.padding > 1000 || box.borderWidth > 100) return null;
    return { type: 'text-box-style', version: 1, text, box };
};

export const captureTextStyle = shape => {
    if (!isTextBoxShape(shape)) return null;
    const attrs = shape.moduleJson.children[0].attrs;
    const text = Object.keys(TEXT_DEFAULTS).reduce((result, field) => ({ ...result,
        [field]: attrs[field] === undefined ? TEXT_DEFAULTS[field] : attrs[field] }), {});
    return normalizeStyle({ type: 'text-box-style', version: 1, text, box: pick(readTextBox(shape), BOX_FIELDS) });
};

export const applyTextStyleToSelection = (shapes, ids, clipboard) => {
    const style = normalizeStyle(clipboard);
    if (!style || !Array.isArray(shapes)) return shapes;
    const selected = new Set(Array.isArray(ids) ? ids : []);
    return shapes.map(shape => {
        if (!selected.has(shape.id) || shape.draggable === false || !isTextBoxShape(shape)) return shape;
        const next = updateTextBox(shape, style.box);
        next.moduleJson.children[0].attrs = { ...next.moduleJson.children[0].attrs, ...style.text };
        return JSON.stringify(next.moduleJson) === JSON.stringify(shape.moduleJson) ? shape : next;
    });
};

export const readTextStyleClipboard = storage => {
    try { return normalizeStyle(JSON.parse((storage || window.sessionStorage).getItem(CLIPBOARD_KEY))); }
    catch (error) { return null; }
};

export const writeTextStyleClipboard = (clipboard, storage) => {
    const style = normalizeStyle(clipboard);
    if (!style) return false;
    try { (storage || window.sessionStorage).setItem(CLIPBOARD_KEY, JSON.stringify(style)); return true; }
    catch (error) { return false; }
};
