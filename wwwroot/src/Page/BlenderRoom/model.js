export const CLASS = 'blenderRoom';
export const SAMPLE = 'DC01.glb';
export const INLINE_LIMIT = 2 * 1024 * 1024;
export const SITE_LIMIT = 32 * 1024 * 1024;
export const POINT_LIMIT = 8;
export const DEFAULTS = {
    version: 1, source: 'demo', title: '', tags: 'alerts', summary: true, background: 'night',
    model: { kind: 'sample', name: SAMPLE }
};
export const clean = v => v == null ? '' : String(v).trim();
export const list = a => Array.isArray(a) ? a : [];
export const isRoom = shape => list(shape && shape.moduleJson && shape.moduleJson.children)
    .some(c => c && c.className === CLASS);
export const roomState = shape => {
    const attrs = shape.moduleJson.attrs || {};
    return { blenderRoom: attrs.blenderRoom, dataKey: list(attrs.dataKey) };
};
export const configOf = attrs => {
    const raw = attrs && attrs.blenderRoom;
    const config = { ...DEFAULTS, ...raw };
    if (!raw || !raw.model || !['sample', 'site', 'inline'].includes(raw.model.kind)) {
        config.model = { kind: 'invalid' };
    }
    if (config.source !== 'demo' || config.model.kind !== 'sample') config.source = 'live';
    return config;
};
export const bindingKey = b => JSON.stringify([clean(b.cmdtype), clean(b.name)]);
export const bindingsByObject = rows => {
    const map = new Map();
    list(rows).forEach(b => {
        if (!b || !clean(b.roomUid) || !clean(b.key)) return;
        const uid = clean(b.roomUid);
        if (!map.has(uid)) map.set(uid, []);
        map.get(uid).push(b);
    });
    return map;
};
export function replaceBinding(rows, uid, choice, metrics = [], sourceHost = '') {
    const rest = list(rows).filter(row => row && row.roomUid !== uid);
    if (!choice || !clean(choice.id)) return rest;
    const points = metrics.length ? metrics.slice(0, POINT_LIMIT) : [{}];
    return rest.concat(points.map(pt => ({
        roomUid: uid,
        sourceHost,
        key: clean(choice.id),
        src: clean(choice.src) || '1',
        devName: clean(choice.name) || clean(choice.id),
        type: clean(choice.linkMode) || '1',
        name: clean(pt.name),
        cmdtype: clean(pt.cmdtype),
        roomUnit: clean(pt.roomUnit)
    })));
}
export function resizeRoom(shape) {
    if (!isRoom(shape)) return shape;
    const mod = shape.moduleJson;
    const child = mod.children.find(c => c && c.className === CLASS);
    const next = (key, scale, min, max) => {
        const size = Number(child.attrs[key]) * Number(shape[scale] === undefined ? 1 : shape[scale]);
        return Math.min(max, Math.max(min, Math.round(size * 1000) / 1000));
    };
    const width = next('width', 'scaleX', 260, 6000);
    const height = next('height', 'scaleY', 180, 4000);
    if (!Number.isFinite(width) || !Number.isFinite(height)) return shape;
    return { ...shape, width, height, scaleX: 1, scaleY: 1,
        moduleJson: { ...mod, width, height,
            children: mod.children.map(c => c === child ? { ...c, attrs: { ...c.attrs, width, height } } : c) }
    };
}

// Keep model URLs under the current VIBuilder site. No external textures,
// executable URLs or remote loaders are required to open a saved page.
export function sitePath(name) {
    const parts = clean(name).split('/');
    if (parts.some(p => !p || p === '.' || p === '..' || /[\\<>:"|?*#%]/.test(p)
        || Array.from(p).some(ch => ch.charCodeAt(0) < 32))
        || !/\.glb$/i.test(name)) throw new Error('badPath');
    return 'Images/room3d/' + parts.map(encodeURIComponent).join('/');
}
// The management platform may open a root-level preview shell even when
// the assets themselves are installed under /VIBuilder/.
export function assetPath(name, pathname, publicUrl) {
    const relative = sitePath(name);
    const prefix = clean(publicUrl).replace(/\/+$/, '');
    if (/^\/preview\.html?$/i.test(pathname) && /^\/(?!\/)/.test(prefix)) {
        return prefix + '/' + relative;
    }
    return relative;
}
export function bytesFromString(encoded) {
    if (typeof encoded !== 'string' || encoded.length > 4 * Math.ceil(INLINE_LIMIT / 3)) throw new Error('tooLarge');
    const str = atob(encoded);
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i += 1) bytes[i] = str.charCodeAt(i);
    return bytes.buffer;
}
export function inlineFromBytes(buffer, name) {
    if (buffer.byteLength > INLINE_LIMIT) throw new Error('tooLarge');
    inspectGlb(buffer);
    const a = new Uint8Array(buffer);
    let text = '';
    for (let i = 0; i < a.length; i += 16384) text += String.fromCharCode(...a.subarray(i, i + 16384));
    return { kind: 'inline', name: clean(name).slice(0, 128), bytes: btoa(text) };
}
export function nodeId(node) {
    const id = node.extras && node.extras.dcimId;
    if (clean(id)) return clean(id);
    const match = /^DCIM_(.+)$/i.exec(clean(node.name));
    return match ? clean(match[1]) : '';
}
export function inspectGlb(buffer) {
    if (!buffer || buffer.byteLength < 20 || buffer.byteLength > SITE_LIMIT) throw new Error('invalidGlb');
    const dv = new DataView(buffer);
    const at = n => dv.getUint32(n, true);
    const size = at(12);
    if (at(0) !== 0x46546c67 || at(4) !== 2 || at(8) !== buffer.byteLength
        || at(16) !== 0x4e4f534a || size + 20 > buffer.byteLength) throw new Error('invalidGlb');
    let doc;
    try {
        doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
    } catch (err) {
        throw new Error('invalidGlb');
    }
    if (!doc || !doc.asset || doc.asset.version !== '2.0') throw new Error('invalidGlb');
    if (list(doc.images).concat(list(doc.buffers)).some(img => img && img.uri != null)) throw new Error('external');
    if (list(doc.extensionsRequired).some(x => /draco|meshopt|basisu/i.test(x))) throw new Error('compression');
    const nodes = list(doc.nodes);
    const roots = list(doc.scenes)[doc.scene || 0];
    const ids = new Set();
    const manifest = [];
    const seen = new Set();
    const walk = (idx, parent, depth) => {
        if (!nodes[idx] || seen.has(idx) || depth > 128) throw new Error('invalidGlb');
        seen.add(idx);
        const node = nodes[idx];
        const uid = nodeId(node);
        if (uid) {
            if (ids.has(uid)) throw new Error('duplicate');
            if (parent) throw new Error('nested');
            if (uid.length > 128) throw new Error('invalidGlb');
            ids.add(uid);
            manifest.push({ uid, type: clean(node.extras && node.extras.dcimType) || 'device', index: idx });
        }
        list(node.children).forEach(n => walk(n, parent || uid, depth + 1));
    };
    list(roots && roots.nodes).forEach(n => walk(n, '', 0));
    if (!manifest.length) throw new Error('noNodes');
    return manifest.sort((a, b) => a.uid.localeCompare(b.uid, undefined, { numeric: true }));
}
export async function loadModel(model, signal, bundled) {
    let bytes;
    if (model.kind === 'inline') bytes = bytesFromString(model.bytes);
    else if (model.kind === 'sample' && bundled) bytes = bytesFromString(bundled);
    else if (model.kind === 'site' || model.kind === 'sample') {
        const path = assetPath(model.kind === 'sample' ? SAMPLE : model.name, window.location.pathname, process.env.PUBLIC_URL);
        const res = await fetch(path, { signal, mode: 'same-origin', redirect: 'error' });
        if (!res.ok) throw new Error('fetchFailed');
        if (Number(res.headers.get('content-length')) > SITE_LIMIT) throw new Error('siteTooLarge');
        bytes = await res.arrayBuffer();
        if (bytes.byteLength > SITE_LIMIT) throw new Error('siteTooLarge');
    } else throw new Error('invalidGlb');
    return { bytes, manifest: inspectGlb(bytes) };
}
export function validateRoom(shape) {
    if (!isRoom(shape)) return '';
    const attrs = roomState(shape);
    const cfg = configOf(attrs);
    if (cfg.version !== 1 || cfg.model.kind === 'invalid') return 'invalid-data-binding';
    if (cfg.source === 'demo') return 'room-demo';
    if (!attrs.dataKey.length) return 'room-unbound';
    const byObject = bindingsByObject(attrs.dataKey);
    if (attrs.dataKey.some(b => !b || !clean(b.roomUid) || !clean(b.key))) return 'invalid-data-binding';
    for (const bindings of byObject.values()) {
        if (bindings.length > POINT_LIMIT || new Set(bindings.map(bindingKey)).size !== bindings.length
            || new Set(bindings.map(b => JSON.stringify([b.sourceHost || '', clean(b.key)]))).size !== 1) {
            return 'invalid-data-binding';
        }
    }
    return '';
}
