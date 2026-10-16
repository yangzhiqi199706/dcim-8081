const positive = (value, fallback) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
const nonNegative = (value, fallback) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : fallback;
const choice = (value, options, fallback) => options.includes(value) ? value : fallback;
const color = (value, fallback) => value === 'transparent' || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) ? value : fallback;

export const isTextBoxShape = shape => {
    const children = shape && shape.moduleJson && shape.moduleJson.children;
    return Boolean(Array.isArray(children) && children.length === 1 && children[0].className === 'Text'
        && children[0].attrs && children[0].attrs.name === 'description');
};

export const readTextBox = shape => {
    const module = shape.moduleJson;
    const attrs = module.children[0].attrs;
    const box = (module.attrs && module.attrs.textBox) || {};
    const padding = nonNegative(attrs.padding, 0);
    return {
        width: positive(attrs.width, positive(module.width, 120)),
        height: positive(attrs.height, positive(module.height, 38)),
        padding,
        paddingTop: nonNegative(box.paddingTop, padding),
        paddingRight: nonNegative(box.paddingRight, padding),
        paddingBottom: nonNegative(box.paddingBottom, padding),
        paddingLeft: nonNegative(box.paddingLeft, padding),
        align: choice(attrs.align, ['left', 'center', 'right'], 'left'),
        verticalAlign: choice(attrs.verticalAlign, ['top', 'middle', 'bottom'], 'top'),
        overflow: choice(box.overflow, ['wrap', 'clip', 'ellipsis'], attrs.ellipsis ? 'ellipsis' : attrs.wrap === 'none' ? 'clip' : 'wrap'),
        backgroundColor: color(box.backgroundColor, 'transparent'),
        cornerRadius: Math.min(5000, nonNegative(box.cornerRadius, 0)),
        borderEnabled: box.borderEnabled === true,
        borderColor: color(box.borderColor, 'transparent'),
        borderWidth: positive(box.borderWidth, 1),
        borderStyle: choice(box.borderStyle, ['solid', 'dashed', 'dotted'], 'solid'),
    };
};

export const updateTextBox = (shape, patch) => {
    if (!isTextBoxShape(shape)) return shape;
    const previous = readTextBox(shape);
    const next = { ...previous, ...patch };
    const width = Math.min(10000, positive(next.width, previous.width));
    const height = Math.min(10000, positive(next.height, previous.height));
    const attrs = { ...shape.moduleJson.children[0].attrs, width, height,
        padding: Math.min(1000, nonNegative(next.padding, previous.padding)),
        align: choice(next.align, ['left', 'center', 'right'], previous.align),
        verticalAlign: choice(next.verticalAlign, ['top', 'middle', 'bottom'], previous.verticalAlign) };
    const textBox = { ...(shape.moduleJson.attrs && shape.moduleJson.attrs.textBox),
        overflow: choice(next.overflow, ['wrap', 'clip', 'ellipsis'], previous.overflow),
        backgroundColor: color(next.backgroundColor, previous.backgroundColor),
        cornerRadius: Math.min(5000, nonNegative(next.cornerRadius, previous.cornerRadius)),
        borderEnabled: next.borderEnabled === true,
        borderColor: color(next.borderColor, previous.borderColor),
        borderWidth: Math.min(100, positive(next.borderWidth, previous.borderWidth)),
        borderStyle: choice(next.borderStyle, ['solid', 'dashed', 'dotted'], previous.borderStyle) };
    ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].forEach(field => {
        const value = Object.prototype.hasOwnProperty.call(patch, field) ? patch[field]
            : Object.prototype.hasOwnProperty.call(patch, 'padding') ? attrs.padding : previous[field];
        textBox[field] = Math.min(1000, nonNegative(value, previous[field]));
    });
    return { ...shape, moduleJson: { ...shape.moduleJson, width, height,
        attrs: { ...shape.moduleJson.attrs, textBox },
        children: [{ ...shape.moduleJson.children[0], attrs }] } };
};

// Bake positive resize scales into box dimensions, keeping the chosen font size.
export const resizeTextBox = shape => {
    if (!isTextBoxShape(shape) || !shape.moduleJson.attrs || !shape.moduleJson.attrs.textBox
        || Number(shape.scaleX) <= 0 || Number(shape.scaleY) <= 0) return shape;
    const box = readTextBox(shape);
    return { ...updateTextBox(shape, { width: box.width * positive(shape.scaleX, 1), height: box.height * positive(shape.scaleY, 1) }), scaleX: 1, scaleY: 1 };
};
