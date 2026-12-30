import * as THREE from 'three';
import { objectColor } from './samples';

const V = THREE.Vector3;
const ISO = new V(.425, .735, 1).normalize();
const TOP = new V(0, 1, .0002).normalize();
const front = new V(.24, .48, 1).normalize();
const mats = node => !node.material ? [] : Array.isArray(node.material) ? node.material : [node.material];
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

function release(root) {
    const resources = new Set();
    root.traverse(o => {
        if (o.geometry) resources.add(o.geometry);
        mats(o).forEach(m => {
            resources.add(m);
            Object.values(m).forEach(v => { if (v && v.isTexture) resources.add(v); });
        });
    });
    resources.forEach(resource => resource.dispose());
}
function shadowMap() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.shadowBlur = 13;
    ctx.shadowColor = '#020b1f';
    ctx.fillStyle = '#020b1f';
    ctx.fillRect(19, 19, 90, 90);
    return new THREE.CanvasTexture(c);
}
const overlay = (dimensions, centre) => {
    const geo = new THREE.BoxGeometry(dimensions.x, dimensions.y, dimensions.z);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ transparent: true, depthWrite: false, opacity: .96 }));
    const glow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: .16 }));
    const group = new THREE.Group();
    group.add(edge, glow);
    group.position.copy(centre);
    group.visible = false;
    group.paint = (color, selected, alarm) => {
        group.visible = !!color;
        if (!color) return;
        const c = new THREE.Color(color).convertSRGBToLinear();
        edge.material.color.copy(c);
        glow.material.color.copy(c);
        glow.material.opacity = selected ? .28 : alarm ? .32 : .16;
        edge.material.depthTest = !selected;
        edge.renderOrder = selected ? 5 : 1;
    };
    return group;
};

// The canvas never owns polling. It only renders on a camera / status / size change.
export function createStage(host, asset, hooks) {
    const { GLTFLoader } = require('three/examples/jsm/loaders/GLTFLoader');
    const { OrbitControls } = require('three/examples/jsm/controls/OrbitControls');
    let closed = false;
    let renderer, controls, camera, bounds, center, radius, animation, pendingFrame;
    let width = 0, height = 0, picked = '', focusShift = 0;
    const scene = new THREE.Scene();
    const records = new Map();
    const hits = [];
    const uidByMesh = new Map();
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(url => {
        if (!url.startsWith('blob:')) throw new Error('external');
        return url;
    });
    const cancelMotion = () => { cancelAnimationFrame(animation); animation = 0; };
    const frame = () => {
        pendingFrame = 0;
        if (closed || !renderer || !width || !height) return;
        renderer.render(scene, camera);
        const positions = [];
        records.forEach(({ anchor }, uid) => {
            const p = anchor.clone().project(camera);
            positions.push({ uid, x: (.5 + p.x / 2) * width, y: (.5 - p.y / 2) * height,
                visible: Math.abs(p.x) <= 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1 });
        });
        hooks.project(positions);
    };
    const render = () => {
        if (!pendingFrame && !closed) pendingFrame = requestAnimationFrame(frame);
    };
    function fit(dir) {
        const right = new V().crossVectors(new V(0, 1, 0), dir).normalize();
        const up = new V().crossVectors(dir, right);
        const size = bounds.getSize(new V());
        const ext = v => Math.abs(v.x) * size.x + Math.abs(v.y) * size.y + Math.abs(v.z) * size.z;
        return Math.min(width / ext(right), height / ext(up)) * .95;
    }
    function setView(target, dir, zoom, instant = false) {
        cancelMotion();
        const oldPos = camera.position.clone();
        const oldTarget = controls.target.clone();
        const oldZoom = camera.zoom;
        const position = target.clone().addScaledVector(dir, radius * 3.1);
        const start = performance.now();
        function step(now) {
            if (closed) return;
            const f = instant ? 1 : clamp((now - start) / 440, 0, 1);
            const u = f * f * (3 - 2 * f);
            controls.target.lerpVectors(oldTarget, target, u);
            camera.position.lerpVectors(oldPos, position, u);
            camera.zoom = oldZoom * (1 - u) + zoom * u;
            camera.updateProjectionMatrix();
            controls.update();
            render();
            if (f < 1) animation = requestAnimationFrame(step);
        }
        step(start);
    }
    const home = (top = false, instant = false) => {
        if (!controls) return;
        const dir = top ? TOP : ISO;
        setView(center, dir, fit(dir), instant);
    };
    function focus(uid, shift = 0, instant = false) {
        if (!controls || !records.has(uid)) return;
        const record = records.get(uid);
        const minScale = fit(ISO);
        const available = Math.max(width - shift, width * .46);
        const size = record.size;
        const aim = Math.min(available / Math.max(size.x, size.z), height / Math.max(size.y, size.z));
        const zoom = clamp(aim * .57, minScale * 1.28, Math.min(minScale * 3.1, controls.maxZoom));
        const right = new V().crossVectors(new V(0, 1, 0), front).normalize();
        const target = record.center.clone().addScaledVector(right, shift * .5 / zoom);
        focusShift = shift;
        setView(target, front, zoom, instant);
    }
    function resize() {
        if (!renderer || !controls) return;
        const w = host.clientWidth, h = host.clientHeight;
        if (!w || !h || (w === width && h === height)) return;
        width = w; height = h;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3100000 / (w * h))));
        renderer.setSize(w, h, false);
        Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 });
        controls.minZoom = fit(ISO) * .5;
        controls.maxZoom = fit(ISO) * 10;
        if (picked) focus(picked, focusShift, true);
        else home(false, true);
    }
    const pick = event => {
        const rect = renderer.domElement.getBoundingClientRect();
        const pointer = new THREE.Vector2(
            2 * (event.clientX - rect.left) / rect.width - 1,
            1 - 2 * (event.clientY - rect.top) / rect.height);
        const ray = new THREE.Raycaster();
        ray.setFromCamera(pointer, camera);
        const first = ray.intersectObjects(hits, false)[0];
        return first && uidByMesh.get(first.object);
    };
    let down = null;
    function onDown(e) {
        down = e.isPrimary !== false && e.button === 0 ? [e.clientX, e.clientY] : null;
    }
    function onUp(e) {
        if (!down) return;
        if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) <= 5) {
            const uid = pick(e);
            if (uid) hooks.select(uid);
        }
        down = null;
    }
    function onHover(e) {
        if (down || e.pointerType === 'touch') return;
        const uid = pick(e);
        renderer.domElement.style.cursor = uid ? 'pointer' : 'grab';
        renderer.domElement.title = uid || '';
    }
    const lost = e => { e.preventDefault(); if (!closed) hooks.fallback(); };
    const obs = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    function attach(gltf) {
        if (closed) { release(gltf.scene); return; }
        scene.add(gltf.scene);
        gltf.scene.updateMatrixWorld(true);
        bounds = new THREE.Box3().setFromObject(gltf.scene);
        const size = bounds.getSize(new V());
        center = bounds.getCenter(new V());
        radius = size.length();
        if (!Number.isFinite(radius) || radius < 1e-6) throw new Error('invalidGlb');
        const nodes = new Map();
        gltf.scene.traverse(o => {
            const ref = gltf.parser.associations.get(o);
            if (ref && ref.type === 'nodes') nodes.set(ref.index, o);
            if (o.isLight) o.visible = false;
        });
        const shadow = shadowMap();
        asset.manifest.forEach(({ uid, index }) => {
            const root = nodes.get(index);
            if (!root) throw new Error('emptyNode');
            const box = new THREE.Box3().setFromObject(root);
            if (box.isEmpty()) throw new Error('emptyNode');
            const c = box.getCenter(new V());
            const s = box.getSize(new V());
            const anchor = new V(c.x, box.max.y + radius * .002, c.z);
            const mark = overlay(s.clone().addScalar(radius * .0025), c);
            scene.add(mark);
            root.traverse(o => {
                if (o.isMesh) { hits.push(o); uidByMesh.set(o, uid); }
            });
            if (box.min.y - bounds.min.y < radius * .06) {
                const plane = new THREE.Mesh(
                    new THREE.PlaneGeometry(s.x * 1.77, s.z * 1.67),
                    new THREE.MeshBasicMaterial({ map: shadow, transparent: true, opacity: .53, depthWrite: false }));
                plane.rotation.x = -Math.PI / 2;
                plane.position.set(c.x, box.min.y + radius * .0006, c.z);
                scene.add(plane);
            }
            records.set(uid, { center: c, size: s, anchor, mark });
        });
        camera = new THREE.OrthographicCamera(-1, 1, 1, -1, radius / 1000, radius * 12);
        camera.position.copy(center).addScaledVector(ISO, radius * 3);
        scene.add(new THREE.HemisphereLight(0xeaf7ff, 0x8193b0, .81));
        const key = new THREE.DirectionalLight(0xffffff, 1.19);
        key.position.set(4, 9, 6);
        const fill = new THREE.DirectionalLight(0xbadfff, .64);
        fill.position.set(-6, 5, -4);
        scene.add(key, fill);
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
        } catch (err) { hooks.fallback(); return; }
        renderer.outputEncoding = THREE.sRGBEncoding;
        const canvas = renderer.domElement;
        host.appendChild(canvas);
        if (hooks.interactive) {
            canvas.addEventListener('pointerdown', onDown);
            canvas.addEventListener('pointerup', onUp);
            canvas.addEventListener('pointermove', onHover);
        }
        canvas.addEventListener('webglcontextlost', lost);
        controls = new OrbitControls(camera, canvas);
        controls.enabled = !!hooks.interactive;
        controls.target.copy(center);
        controls.minPolarAngle = .0001;
        controls.maxPolarAngle = Math.PI * .49;
        controls.zoomSpeed = 1.15;
        controls.rotateSpeed = .7;
        controls.addEventListener('change', render);
        controls.addEventListener('start', cancelMotion);
        if (obs) obs.observe(host);
        window.addEventListener('resize', resize);
        resize();
        hooks.ready();
    }
    new Promise((resolve, reject) => new GLTFLoader(manager).parse(asset.bytes, '', resolve, reject))
        .then(attach).catch(error => { if (!closed) hooks.fail(error); });
    return {
        home, focus, render,
        zoom(by) {
            if (!controls) return;
            cancelMotion();
            camera.zoom = clamp(camera.zoom * by, controls.minZoom, controls.maxZoom);
            camera.updateProjectionMatrix();
            render();
        },
        paint(items, selected) {
            picked = selected || '';
            items.forEach(item => {
                const record = records.get(item.uid);
                if (!record) return;
                const active = item.uid === picked;
                const abnormal = ['alarm', 'offline'].includes(item.status);
                record.mark.paint(active ? '#2ddbff' : abnormal ? objectColor(item) : '', active, item.status === 'alarm');
            });
            render();
        },
        dispose() {
            closed = true;
            cancelMotion();
            cancelAnimationFrame(pendingFrame);
            if (obs) obs.disconnect();
            window.removeEventListener('resize', resize);
            if (controls) controls.dispose();
            if (renderer) {
                const canvas = renderer.domElement;
                canvas.removeEventListener('webglcontextlost', lost);
                canvas.removeEventListener('pointerdown', onDown);
                canvas.removeEventListener('pointerup', onUp);
                canvas.removeEventListener('pointermove', onHover);
                canvas.remove();
                renderer.dispose();
                renderer.forceContextLoss();
            }
            release(scene);
        }
    };
}
