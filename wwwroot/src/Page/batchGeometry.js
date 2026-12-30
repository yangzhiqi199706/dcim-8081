import { t } from '../i18n';
import { resizeRoom } from './BlenderRoom/model';
import { resizeCabinetAssetsShape } from './cabinetAssets';
import { resizeMicroModule3DShape } from './MicroModule3D/model';
import { resizeCarouselShape } from './pageCarousel';

const gridFields = ['rowNum', 'colNum', 'cellWidth', 'cellHeight'];
const isSize = code => code === 'width' || code === 'height';
export const isBatchGeometryCode = code => isSize(code) || gridFields.includes(code);
const positive = value => Number.isFinite(Number(value)) && Number(value) > 0;
const bakedScale = ['cabinetAssets', 'microModule3D', 'blenderRoom', 'thermalMap'];

// Prefer the rendered child to stale clipboard dimensions in older pages.
function readGeometry(shape, includeBakedScale) {
    const mod = shape && shape.moduleJson;
    const child = mod && Array.isArray(mod.children) && mod.children[0];
    if (!child || !child.attrs) return null;
    const dimension = (axis, scale) => {
        const fallback = child.className === 'Text' ? (axis === 'width' ? 120 : 38) : null;
        const size = [child.attrs[axis], mod[axis], shape[axis], fallback].find(positive);
        const factor = includeBakedScale && bakedScale.includes(child.className) && positive(scale) ? Number(scale) : 1;
        return Number(size) * factor;
    };
    const width = dimension('width', shape.scaleX);
    const height = dimension('height', shape.scaleY);
    return positive(width) && positive(height) ? { width, height } : null;
}

export const getBatchGeometry = shape => readGeometry(shape, true);

// Konva applies scale, then skew, then rotation to the offset-adjusted center.
export function applyBatchRotation(shape, degrees) {
    const size = readGeometry(shape, false);
    const angle = Number(degrees);
    if (!size || shape.draggable === false || !Number.isFinite(angle) || degrees == null || !String(degrees).trim()) return shape;
    const previous = Number(shape.rotation) || 0;
    if (previous === angle) return shape;
    const sx = (size.width / 2 - (Number(shape.offsetX) || 0)) * (Number(shape.scaleX) || 1);
    const sy = (size.height / 2 - (Number(shape.offsetY) || 0)) * (Number(shape.scaleY) || 1);
    const cx = sx + sy * (Number(shape.skewX) || 0);
    const cy = sy + sx * (Number(shape.skewY) || 0);
    const before = previous * Math.PI / 180;
    const after = angle * Math.PI / 180;
    const dc = Math.cos(before) - Math.cos(after);
    const ds = Math.sin(before) - Math.sin(after);
    const x = (Number(shape.x) || 0) + cx * dc - cy * ds;
    const y = (Number(shape.y) || 0) + cx * ds + cy * dc;
    return Number.isFinite(x) && Number.isFinite(y) ? { ...shape, rotation: angle, x, y } : shape;
}

// Older exports may contain the erroneous translated JSX snippets or raw tokens.
const invalidKpiLabel = value => /^\s*onClick\s*=\s*\{|auto\.k032[456]$/.test(String(value));
export function repairAssetKpiLabels(shape) {
    const mod = shape && shape.moduleJson;
    const attrs = mod && mod.attrs;
    if (!attrs || !Array.isArray(attrs.moduleAttr) || !Array.isArray(mod.children)
        || !mod.children.some(c => c && c.className === 'assetKpiStrip')) return shape;
    let changed = false;
    const moduleAttr = attrs.moduleAttr.map(group => {
        if (!group || !Array.isArray(group.attrGroupContent)) return group;
        let modified = false;
        const attrGroupContent = group.attrGroupContent.map(attr => {
            if (!attr || !isSize(attr.attrCode) || attr.attrWhere !== 'assetKpiStrip' || !invalidKpiLabel(attr.attrName)) return attr;
            modified = true;
            return { ...attr, attrName: t('bulk.' + attr.attrCode) };
        });
        const title = invalidKpiLabel(group.attrGroupName) ? t('itemBox.appearance') : group.attrGroupName;
        if (!modified && title === group.attrGroupName) return group;
        changed = true;
        return { ...group, attrGroupName: title, attrGroupContent };
    });
    return changed ? { ...shape, moduleJson: { ...mod, attrs: { ...attrs, moduleAttr } } } : shape;
}

function patchChild(child, patch) {
    if (Object.keys(patch).every(key => child.attrs[key] === patch[key])) return child;
    return { ...child, attrs: { ...child.attrs, ...patch } };
}

function withSize(shape, dimensions, children) {
    const mod = shape.moduleJson;
    if (children.every((c, i) => c === mod.children[i]) &&
        Object.keys(dimensions).every(k => mod[k] === dimensions[k] && shape[k] === dimensions[k])) return shape;
    return { ...shape, ...dimensions, moduleJson: { ...mod, ...dimensions, children } };
}

// Keep the two Konva polylines continuous along the perimeter.
function gridPoints(count, step, span, vertical) {
    const points = [];
    for (let i = 0; i <= count; i++) {
        const from = i % 2 ? span : 0;
        const to = i % 2 ? 0 : span;
        const offset = i * step;
        if (vertical) points.push(offset, from, offset, to);
        else points.push(from, offset, to, offset);
    }
    return points;
}

function resizeGrid(shape, code, value) {
    const children = shape.moduleJson.children;
    const lines = children.filter(c => c && c.attrs && c.attrs.name === 'line');
    if (lines.length !== 2) return shape;
    const grid = {};
    gridFields.forEach(key => { grid[key] = key === code ? value : Number(lines[0].attrs[key]); });
    const { rowNum, colNum } = grid;
    // Bound point allocation before accepting keyboard input or imported counts.
    if (![rowNum, colNum].every(n => Number.isInteger(n) && n > 0 && n <= 10000)) return shape;
    if (code === 'width') grid.cellWidth = value / colNum;
    if (code === 'height') grid.cellHeight = value / rowNum;
    const { cellWidth, cellHeight } = grid;
    const size = { width: colNum * cellWidth, height: rowNum * cellHeight };
    if (!positive(size.width) || !positive(size.height)) return shape;
    const horizontal = gridPoints(rowNum, cellHeight, size.width, false);
    const vertical = gridPoints(colNum, cellWidth, size.height, true);
    return withSize(shape, size, children.map(child => {
        if (child === lines[0]) return patchChild(child, { ...grid, points: horizontal });
        if (child === lines[1]) return patchChild(child, { points: vertical });
        if (child && child.attrs && ['rectBackground', 'rectBorder'].includes(child.attrs.name)) {
            return patchChild(child, size);
        }
        return child;
    }));
}

export function applyBatchGeometry(shape, code, value) {
    if (!shape || shape.draggable === false || !isBatchGeometryCode(code) || !positive(value)) return shape;
    const current = getBatchGeometry(shape);
    if (!current) return shape;
    const children = shape.moduleJson.children;
    const child = children[0];
    const target = Number(value);
    if (child.attrs.name === 'rectBackground') return resizeGrid(shape, code, target);
    if (!isSize(code)) return shape;
    const size = { ...current, [code]: target };
    switch (child.className) {
        case 'cabinetAssets':
            return resizeCabinetAssetsShape(shape, size.width, size.height);
        case 'microModule3D':
            return resizeMicroModule3DShape(shape, size.width, size.height);
        case 'blenderRoom':
            return resizeRoom({ ...shape, scaleX: size.width / child.attrs.width, scaleY: size.height / child.attrs.height });
        case 'pageCarousel':
            return resizeCarouselShape(shape, size.width, size.height);
        case 'thermalMap':
            size.width = Math.min(8192, Math.max(160, Math.round(size.width)));
            size.height = Math.min(8192, Math.max(80, Math.round(size.height)));
            return withSize({ ...shape, scaleX: 1, scaleY: 1 }, size, children.map(c => c === child ? patchChild(c, size) : c));
        case 'Text':
            // An untouched, unspecified axis must keep Konva's automatic sizing.
            size[code] = Math.min(10000, Math.max(1, target));
            return withSize(shape, size, children.map(c => c === child ? patchChild(c, { [code]: size[code] }) : c));
        default:
            return withSize(shape, size, children.map(c => {
                const label = child.attrs.name === 'buttonRect' && c && c.attrs && c.attrs.name === 'buttonText';
                return c === child || label ? patchChild(c, size) : c;
            }));
    }
}
