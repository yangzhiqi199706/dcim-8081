import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import BasicComponents from '../Data/BasicComponents.json';
import { localizeDeep, t } from '../../i18n';
import { ASSET_COMPONENTS_NAV_ID, getCategoryPaletteItems } from '../paletteCategories';
import { getPaletteIcon } from '../paletteIcons';
import { isHtmlOverlayShape } from '../layerOrder';
import { validatePageElements } from '../pageValidation';
import {
    createViewportGestureController,
    resolveLocalNormalizedPoint,
    shouldAutoRotateRun,
} from './controls';
import { createDefaultMicroModule3DConfig } from './model';
import MicroModule3DViewport, { MicroModule3DCanvasPreview } from './Viewport';
import MicroModule3DEditorModal from './Editor';
import MicroModule3DInspectorSummary from './InspectorSummary';

describe('MicroModule3D integration, controls, fallback UI, and editor transactions', () => {
    let container = null;
    let root = null;

    beforeEach(() => {
        global.IS_REACT_ACT_ENVIRONMENT = true;
        window.__DISABLE_MICROMODULE_WEBGL__ = true;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            if (root) root.unmount();
        });
        if (container && container.parentNode) {
            container.parentNode.removeChild(container);
        }
        delete window.__DISABLE_MICROMODULE_WEBGL__;
    });

    test('registers microModule3D in BasicComponents, asset palette, local SVG icon, layerOrder, and pageValidation', () => {
        const localized = localizeDeep(BasicComponents);
        const assetItems = getCategoryPaletteItems(ASSET_COMPONENTS_NAV_ID, localized, []);
        const entry = assetItems.find(
            (item) => item.moduleJson && item.moduleJson.children[0].className === 'microModule3D'
        );
        expect(entry).toBeTruthy();
        expect(entry.moduleName).toBe(t('microModule3D.title'));
        expect(entry.moduleJson.width).toBe(960);
        expect(entry.moduleJson.height).toBe(540);
        expect(entry.moduleJson.attrs.dataKey).toEqual([]);

        const iconRelPath = getPaletteIcon(entry);
        expect(iconRelPath).toBe('Images/icon/palette/micro-module-3d.svg');
        const iconAbsPath = path.join(__dirname, '..', '..', '..', 'public', iconRelPath);
        expect(fs.existsSync(iconAbsPath)).toBe(true);

        const shape = {
            id: 'mm-shape-1',
            x: 120,
            y: 100,
            width: 960,
            height: 540,
            moduleJson: entry.moduleJson,
        };
        expect(isHtmlOverlayShape(shape)).toBe(true);
        expect(validatePageElements([shape], { stageWidth: 1920, stageHeight: 1080 })).toEqual([]);
    });

    test('pointer gesture controller distinguishes drag vs tap, blocks pinch synthetic tap, and solves rotated affine points', () => {
        const events = [];
        const ctrl = createViewportGestureController({
            onInteractionStart: () => events.push('start'),
            onOrbitDelta: (dx, dy) => events.push(['orbit', dx, dy]),
            onZoomFactor: (f) => events.push(['zoom', Number(f.toFixed(2))]),
            onTapPoint: (x, y) => events.push(['tap', x, y]),
            onInteractionEnd: () => events.push('end'),
        });

        // 1. Sub-threshold movement (< 5px) -> emits tap
        ctrl.handlePointerDown({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 });
        ctrl.handlePointerMove({ pointerId: 1, clientX: 102, clientY: 101 });
        ctrl.handlePointerUp({ pointerId: 1, clientX: 102, clientY: 101 });
        expect(events).toContainEqual(['tap', 102, 101]);

        // 2. Drag (> 5px) -> orbits and MUST NOT emit tap
        events.length = 0;
        ctrl.handlePointerDown({ pointerId: 2, pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 });
        ctrl.handlePointerMove({ pointerId: 2, clientX: 120, clientY: 110 });
        ctrl.handlePointerUp({ pointerId: 2, clientX: 120, clientY: 110 });
        expect(events.some((e) => Array.isArray(e) && e[0] === 'orbit')).toBe(true);
        expect(events.some((e) => Array.isArray(e) && e[0] === 'tap')).toBe(false);

        // 3. Two-finger pinch -> zooms and MUST NOT emit tap
        events.length = 0;
        ctrl.handlePointerDown({ pointerId: 10, pointerType: 'touch', clientX: 100, clientY: 100 });
        ctrl.handlePointerDown({ pointerId: 11, pointerType: 'touch', clientX: 200, clientY: 100 });
        ctrl.handlePointerMove({ pointerId: 11, clientX: 250, clientY: 100 });
        ctrl.handlePointerUp({ pointerId: 11, clientX: 250, clientY: 100 });
        ctrl.handlePointerUp({ pointerId: 10, clientX: 100, clientY: 100 });
        expect(events.some((e) => Array.isArray(e) && e[0] === 'zoom')).toBe(true);
        expect(events.some((e) => Array.isArray(e) && e[0] === 'tap')).toBe(false);

        // 4. 90-degree rotated container affine corner inversion:
        // P00=(200, 100), P10=(200, 300) [width 200 down +Y], P01=(100, 100) [height 100 left -X]
        const norm = resolveLocalNormalizedPoint(150, 150, {
            p00: { left: 200, top: 100 },
            p10: { left: 200, top: 300 },
            p01: { left: 100, top: 100 },
        });
        expect(norm.inside).toBe(true);
        expect(norm.u).toBeCloseTo(0.25, 3);
        expect(norm.v).toBeCloseTo(0.5, 3);

        // 5. Auto-rotate predicate requires all 7 conditions
        const baseCond = {
            userAutoRotateEnabled: true,
            frameActive: true,
            viewportValid: true,
            viewMode: 'orbit',
            isPointerInteracting: false,
            hasOpenDetailCard: false,
            idleReady: true,
        };
        expect(shouldAutoRotateRun(baseCond)).toBe(true);
        expect(shouldAutoRotateRun({ ...baseCond, hasOpenDetailCard: true })).toBe(false);
        expect(shouldAutoRotateRun({ ...baseCond, viewMode: 'inside' })).toBe(false);
        expect(shouldAutoRotateRun({ ...baseCond, frameActive: false })).toBe(false);
    });

    test('Viewport 2D fallback renders devices, opens single detail card with IT-only U capacity, and closes on Escape', () => {
        const cfg = createDefaultMicroModule3DConfig();
        act(() => {
            root.render(
                <>
                    <MicroModule3DCanvasPreview config={cfg} width={960} height={540} />
                    <MicroModule3DInspectorSummary config={cfg} canOpenEditor />
                    <MicroModule3DViewport config={cfg} width={800} height={480} />
                </>
            );
        });

        // Fallback banner is shown when WebGL is disabled
        expect(container.textContent).toContain(t('microModule3D.fallbackTitle'));

        // Click A03 -> detail card opens with 42 U
        const a03Btn = container.querySelector('button[data-code="A03"]');
        expect(a03Btn).toBeTruthy();
        act(() => {
            a03Btn.click();
        });
        const card = container.querySelector('.mm3d-detail-card');
        expect(card).toBeTruthy();
        expect(card.textContent).toContain('A03');
        expect(card.textContent).toContain('42 U');

        // Click A-AC -> single detail card switches, NO U capacity shown
        const aAcBtn = container.querySelector('button[data-code="A-AC"]');
        act(() => {
            aAcBtn.click();
        });
        const cardsAfterSwitch = container.querySelectorAll('.mm3d-detail-card');
        expect(cardsAfterSwitch).toHaveLength(1);
        expect(cardsAfterSwitch[0].textContent).toContain('A-AC');
        expect(cardsAfterSwitch[0].textContent).not.toContain('42 U');

        // Escape closes detail card
        const vp = container.querySelector('[data-testid="micromodule3d-viewport"]');
        act(() => {
            vp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });
        expect(container.querySelector('.mm3d-detail-card')).toBeNull();
    });

    test('Editor modal supports no-op Apply, local undo/redo, error blocking, and single atomic commit', () => {
        const initialCfg = createDefaultMicroModule3DConfig();
        const commits = [];
        let closed = false;

        const session = {
            shapeId: 'mm-1',
            pageToken: 'page-1',
            initialConfig: initialCfg,
            initialSignature: JSON.stringify(initialCfg),
        };

        // Mount closed first, then transition to open (verifies React hook invariance across open=false -> open=true)
        act(() => {
            root.render(
                <MicroModule3DEditorModal
                    open={false}
                    session={null}
                    onClose={() => { closed = true; }}
                    onApply={(cfg) => {
                        commits.push(cfg);
                        return { conflict: false };
                    }}
                />
            );
        });
        expect(container.querySelector('[data-testid="micromodule3d-editor-modal"]')).toBeNull();

        act(() => {
            root.render(
                <MicroModule3DEditorModal
                    open
                    session={session}
                    onClose={() => { closed = true; }}
                    onApply={(cfg) => {
                        commits.push(cfg);
                        return { conflict: false };
                    }}
                />
            );
        });

        // 1. Immediate Apply without edits performs zero commits (no-op Apply)
        const findBtnByText = (label) => Array.from(container.querySelectorAll('button'))
            .find((b) => b.textContent.trim() === label);

        act(() => {
            findBtnByText(t('microModule3D.apply')).click();
        });
        expect(commits).toHaveLength(0);
        expect(closed).toBe(true);

        // Re-render open editor, add a cooling unit, undo, redo, then test duplicate code block & fix
        closed = false;
        act(() => {
            root.render(
                <MicroModule3DEditorModal
                    open
                    session={{ ...session }}
                    onClose={() => { closed = true; }}
                    onApply={(cfg) => {
                        commits.push(cfg);
                        return { conflict: false };
                    }}
                />
            );
        });

        const addAcButtons = Array.from(container.querySelectorAll('button'))
            .filter((b) => b.textContent.trim() === t('microModule3D.addCooling'));
        act(() => {
            addAcButtons[0].click();
        });

        // Local undo reverts Row A back to 8 items, redo restores 9 items
        act(() => {
            findBtnByText(t('microModule3D.undo')).click();
        });
        expect(container.querySelectorAll('[data-row-strip="A"] [data-strip-uid]')).toHaveLength(8);

        act(() => {
            findBtnByText(t('microModule3D.redo')).click();
        });
        expect(container.querySelectorAll('[data-row-strip="A"] [data-strip-uid]')).toHaveLength(9);

        // Introduce duplicate code -> Apply must be blocked
        const codeInput = container.querySelector(`input[aria-label="${t('microModule3D.deviceCode')}"]`);
        act(() => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
            setter.call(codeInput, 'A01');
            codeInput.dispatchEvent(new Event('input', { bubbles: true }));
        });
        act(() => {
            findBtnByText(t('microModule3D.apply')).click();
        });
        expect(commits).toHaveLength(0);
        expect(closed).toBe(false);

        // Fix code to unique A-AC-NEW -> Apply commits exactly once
        act(() => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
            setter.call(codeInput, 'A-AC-NEW');
            codeInput.dispatchEvent(new Event('input', { bubbles: true }));
        });
        act(() => {
            findBtnByText(t('microModule3D.apply')).click();
        });
        expect(commits).toHaveLength(1);
        expect(commits[0].rows.A).toHaveLength(9);
        expect(closed).toBe(true);
    });
});
