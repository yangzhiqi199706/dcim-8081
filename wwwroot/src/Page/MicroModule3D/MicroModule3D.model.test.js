import {
    applyEndPreset,
    changeDeviceType,
    createDefaultMicroModule3DConfig,
    createNewDeviceForRow,
    deepClone,
    parseMicroModule3DSource,
    rekeyMicroModule3DConfig,
    repairStoredCorruptedPath,
    resizeMicroModule3DShape,
    sanitizeDraftForCommit,
    swapEndSideScreens,
} from './model';
import { computeMicroModuleLayout } from './layout';
import {
    copyEndConfigToOpposite,
    validateMicroModule3DConfig,
    validateMicroModule3DPageElements,
} from './validate';

describe('MicroModule3D V1 model, layout, and samples 01-12 validation', () => {
    test('Sample 01: default dual-row layout produces exact coordinates, counts, and neighbors', () => {
        const cfg = createDefaultMicroModule3DConfig();
        const report = validateMicroModule3DConfig(cfg);
        expect(report.valid).toBe(true);
        expect(report.readOnly).toBe(false);
        expect(report.errors).toHaveLength(0);
        expect(report.warnings).toHaveLength(0);

        const layout = computeMicroModuleLayout(cfg);
        expect(layout.lengthAMm).toBe(4500);
        expect(layout.lengthBMm).toBe(4500);
        expect(layout.stats.it).toBe(12);
        expect(layout.stats.cooling).toBe(2);
        expect(layout.stats.power).toBe(2);
        expect(layout.stats.totalDevices).toBe(16);
        expect(layout.visibility.frontDoor).toBe(true);
        expect(layout.visibility.rearDoor).toBe(true);
        expect(layout.visibility.roof).toBe(true);

        // Spec section 12 benchmark coordinates:
        // A03 center = (-2100, 1050, 1190), B-AC center = (-2550, 1050, -1190)
        const a03 = layout.allByUid['d-a03'];
        const bAc = layout.allByUid['d-b-ac'];
        expect(a03.centerMm).toEqual({ x: -2100, y: 1050, z: 1190 });
        expect(bAc.centerMm).toEqual({ x: -2550, y: 1050, z: -1190 });
        expect(layout.neighborsByUid['d-b-ac'].rear).toBe('B03');
        expect(layout.neighborsByUid['d-b-ac'].front).toBe('B04');
        expect(layout.neighborsByUid['d-a-pdu'].rear).toBeNull();
        expect(layout.neighborsByUid['d-a-pdu'].front).toBe('A01');
    });

    test('Sample 02: single-row mode centers Row A at Z=0, hides doors/roof, and preserves Row B & ends', () => {
        const cfg = createDefaultMicroModule3DConfig();
        cfg.rowMode = 'single';
        const report = validateMicroModule3DConfig(cfg);
        expect(report.valid).toBe(true);

        const layout = computeMicroModuleLayout(cfg);
        expect(layout.allByUid['d-a03'].centerMm.z).toBe(0);
        expect(layout.visibility.frontDoor).toBe(false);
        expect(layout.visibility.rearDoor).toBe(false);
        expect(layout.visibility.roof).toBe(false);
        expect(layout.stats.totalDevices).toBe(8);
        expect(cfg.rows.B).toHaveLength(8);
        expect(cfg.ends.front.left.kind).toBe('smallLandscape');
    });

    test('Samples 03 & 04: unequal row length emits rear gap warning & hides rear door; blank panel restores flush rear door without inflating device count', () => {
        const cfg = createDefaultMicroModule3DConfig();
        const extraAc = createNewDeviceForRow(cfg, 'A', 'cooling', 300);
        cfg.rows.A.push(extraAc);

        // Sample 03: Row A = 4800 mm, Row B = 4500 mm -> 300 mm rear gap on Row B
        const gapReport = validateMicroModule3DConfig(cfg);
        expect(gapReport.valid).toBe(true);
        expect(gapReport.warnings.map((w) => w.code)).toContain('row-length-mismatch');
        const gapLayout = gapReport.layout;
        expect(gapLayout.lengthAMm).toBe(4800);
        expect(gapLayout.lengthBMm).toBe(4500);
        expect(gapLayout.gap).toEqual({
            hasGap: true,
            gapMm: 300,
            shortRow: 'B',
            end: 'rear',
            rangeX: [-4800, -4500],
        });
        expect(gapLayout.visibility.rearDoor).toBe(false);
        expect(gapLayout.overlapLengthMm).toBe(4500);

        // Sample 04: Prepend 300 mm blanking panel at start (rear) of Row B
        const blankPanel = createNewDeviceForRow(cfg, 'B', 'blank', 300);
        cfg.rows.B.unshift(blankPanel);
        const flushReport = validateMicroModule3DConfig(cfg);
        expect(flushReport.valid).toBe(true);
        expect(flushReport.warnings).toHaveLength(0);
        expect(flushReport.layout.lengthBMm).toBe(4800);
        expect(flushReport.layout.visibility.rearDoor).toBe(true);
        // 16 original + 1 extra cooling = 17 actual devices (blank panel excluded from device count & neighbors)
        expect(flushReport.layout.stats.totalDevices).toBe(17);
        expect(flushReport.layout.stats.blank).toBe(1);
        expect(flushReport.layout.neighborsByUid['d-b01'].rear).toBeNull();
        expect(flushReport.layout.neighborsByUid['d-b01'].front).toBe('B02');
    });

    test('Sample 05: relocating B-AC between B01 and B02 preserves uid/code and updates neighbors immediately', () => {
        const cfg = createDefaultMicroModule3DConfig();
        const bAcIndex = cfg.rows.B.findIndex((d) => d.uid === 'd-b-ac');
        const [moved] = cfg.rows.B.splice(bAcIndex, 1);
        cfg.rows.B.splice(1, 0, moved);

        const layout = computeMicroModuleLayout(cfg);
        expect(layout.allByUid['d-b-ac'].code).toBe('B-AC');
        expect(layout.neighborsByUid['d-b-ac'].rear).toBe('B01');
        expect(layout.neighborsByUid['d-b-ac'].front).toBe('B02');
    });

    test('Sample 06: presets, left/right swap without touching header, header off, and unmirrored cross-end copy', () => {
        const cfg = createDefaultMicroModule3DConfig();
        const swappedFront = swapEndSideScreens(cfg.ends.front);
        expect(swappedFront.left.kind).toBe('largePortrait');
        expect(swappedFront.right.kind).toBe('smallLandscape');
        expect(swappedFront.header.kind).toBe('strip');

        cfg.ends.front = {
            ...swappedFront,
            header: { kind: 'none' },
        };
        expect(validateMicroModule3DConfig(cfg).valid).toBe(true);

        // Copy front -> rear without mirroring (left->left, right->right, header->header)
        const copied = copyEndConfigToOpposite(cfg, 'front');
        expect(copied.ok).toBe(true);
        expect(copied.nextConfig.ends.rear.left.kind).toBe('largePortrait');
        expect(copied.nextConfig.ends.rear.right.kind).toBe('smallLandscape');
        expect(copied.nextConfig.ends.rear.header.kind).toBe('none');

        // Presets only affect intended slots
        const headerOnly = applyEndPreset(cfg.ends.front, 'headerOnly', {
            moduleName: cfg.name,
            aisleWidthMm: cfg.aisleWidthMm,
        });
        expect(headerOnly.left.kind).toBe('none');
        expect(headerOnly.right.kind).toBe('none');
        expect(headerOnly.header.kind).toBe('strip');
    });

    test('Sample 07: duplicate device code after trim and case folding is rejected', () => {
        const cfg = createDefaultMicroModule3DConfig();
        cfg.rows.B[0].code = '  a01 ';
        const report = validateMicroModule3DConfig(cfg);
        expect(report.valid).toBe(false);
        expect(report.errors.some((e) => e.code === 'duplicate-device-code')).toBe(true);
    });

    test('Sample 08: screen exceeding mounting panel envelope (2*|offset| + size > panel) is rejected and cross-end copy preserves target on overflow', () => {
        const cfg = createDefaultMicroModule3DConfig();
        // Available side panel is 1100 x 2100. 2 * 300 + 640 = 1240 > 1100 -> overflow!
        cfg.ends.front.left.offsetXMm = 300;
        const report = validateMicroModule3DConfig(cfg);
        expect(report.valid).toBe(false);
        expect(report.errors.some((e) => e.code === 'screen-out-of-bounds')).toBe(true);

        // Test cross-end copy rejection when rear panel is shallower than front panel
        const fitFrontCfg = createDefaultMicroModule3DConfig();
        fitFrontCfg.ends.front.right = {
            kind: 'largeLandscape',
            widthMm: 920,
            heightMm: 520,
            offsetXMm: 0,
            offsetYMm: 0,
        };
        // Make Row A rear-most cabinet depth 800 mm -> rear.right panelWidthMm = 800 < 920
        fitFrontCfg.rows.A[0].depthMm = 800;
        const copyRes = copyEndConfigToOpposite(fitFrontCfg, 'front');
        expect(copyRes.ok).toBe(false);
        expect(copyRes.nextConfig.ends.rear.right.kind).toBe('none');
    });

    test('Samples 09, 10, 11, 12: zero width, unknown higher schemaVersion, empty active row, and non-IT with uCapacity', () => {
        // Sample 09: zero width
        const zeroWidthCfg = createDefaultMicroModule3DConfig();
        zeroWidthCfg.rows.A[2].widthMm = 0;
        const r09 = validateMicroModule3DConfig(zeroWidthCfg);
        expect(r09.valid).toBe(false);
        expect(r09.errors.some((e) => e.code === 'invalid-device-dimension')).toBe(true);

        // Sample 10: higher unknown schemaVersion preserved read-only verbatim
        const futureRaw = {
            schemaVersion: 9,
            name: 'Future Module',
            futurePayload: { quantumCooling: true },
        };
        const parsed10 = parseMicroModule3DSource(futureRaw);
        expect(parsed10.readOnly).toBe(true);
        expect(parsed10.unknownVersion).toBe(9);
        expect(sanitizeDraftForCommit(parsed10.draft)).toEqual(futureRaw);
        const r10 = validateMicroModule3DConfig(futureRaw);
        expect(r10.readOnly).toBe(true);
        expect(r10.unknownVersion).toBe(9);

        // Sample 11: empty active row
        const emptyRowCfg = createDefaultMicroModule3DConfig();
        emptyRowCfg.rows.B = [];
        const r11 = validateMicroModule3DConfig(emptyRowCfg);
        expect(r11.valid).toBe(false);
        expect(r11.errors.some((e) => e.code === 'empty-active-row')).toBe(true);

        // Sample 12: non-IT device carrying uCapacity
        const badUCfg = createDefaultMicroModule3DConfig();
        badUCfg.rows.A[3].uCapacity = 42; // A-AC is cooling
        const r12 = validateMicroModule3DConfig(badUCfg);
        expect(r12.valid).toBe(false);
        expect(r12.errors.some((e) => e.code === 'unexpected-u-capacity')).toBe(true);

        // Switching type in editor strips uCapacity cleanly while preserving uid & code
        const fixedCooling = changeDeviceType(badUCfg.rows.A[3], 'cooling');
        expect(fixedCooling.uid).toBe('d-a-ac');
        expect(fixedCooling.code).toBe('A-AC');
        expect(Object.prototype.hasOwnProperty.call(fixedCooling, 'uCapacity')).toBe(false);
    });

    test('UID rekeying, shape resize folding, and page preflight validation', () => {
        const original = createDefaultMicroModule3DConfig();
        const cloned = rekeyMicroModule3DConfig(original);
        expect(cloned.rows.A.map((d) => d.code)).toEqual(original.rows.A.map((d) => d.code));
        expect(cloned.rows.A[0].uid).not.toBe(original.rows.A[0].uid);

        const shape = {
            id: 'mm-1',
            x: 100,
            y: 80,
            width: 960,
            height: 540,
            scaleX: 1.25,
            scaleY: 0.8,
            moduleJson: {
                width: 960,
                height: 540,
                attrs: { dataKey: [], moduleAttr: [], microModule3D: deepClone(original) },
                children: [{ className: 'microModule3D', attrs: { name: 'microModule3D', width: 960, height: 540 } }],
            },
        };
        const resized = resizeMicroModule3DShape(shape);
        expect(resized.scaleX).toBe(1);
        expect(resized.scaleY).toBe(1);
        expect(resized.width).toBe(1200);
        expect(resized.height).toBe(432);
        expect(resized.moduleJson.width).toBe(1200);
        expect(resized.moduleJson.children[0].attrs.width).toBe(1200);

        const findingsOk = validateMicroModule3DPageElements([resized]);
        expect(findingsOk).toEqual([]);
    });

    test('P1-03: uneven end-cabinet height constrains screen mounting, emits enclosure height-gap warning, and rejects overflowing cross-end copy', () => {
        const cfg = createDefaultMicroModule3DConfig();
        // Lower front-right B-PDU (rows.B[7]) to 1800 mm while others remain 2100 mm
        cfg.rows.B[cfg.rows.B.length - 1].heightMm = 1800;
        // Front right portrait screen is 1450 mm tall; shift up by 200 mm -> requires 1450 + 2*200 = 1850 mm > 1800 mm
        cfg.ends.front.right.offsetYMm = 200;

        const layout = computeMicroModuleLayout(cfg);
        expect(layout.endSurfaces.front.right.heightMm).toBe(1800);
        expect(layout.endSurfaces.front.right.topGapMm).toBe(300);
        expect(layout.heightGaps).toHaveLength(1);
        expect(layout.heightGaps[0]).toMatchObject({
            code: 'B-PDU',
            rowKey: 'B',
            actualHeightMm: 1800,
            targetHeightMm: 2100,
            gapMm: 300,
            isFrontEnd: true,
            frontSlotKey: 'right',
        });

        const report = validateMicroModule3DConfig(cfg);
        expect(report.valid).toBe(false);
        expect(report.errors.some((e) => e.code === 'screen-out-of-bounds' && e.path === 'ends.front.right')).toBe(true);
        expect(report.warnings.some((w) => w.code === 'height-enclosure-gap')).toBe(true);

        // Cross-end copy reproduction: front B-PDU at 2100 mm (offsetYMm=200 fits 1850 <= 2100),
        // rear right A-PDU (rows.A[0]) lowered to 1800 mm -> copying front to rear MUST fail and preserve rear
        const copyCfg = createDefaultMicroModule3DConfig();
        copyCfg.ends.front.right.offsetYMm = 200;
        copyCfg.rows.A[0].heightMm = 1800;
        expect(validateMicroModule3DConfig(copyCfg).valid).toBe(true);

        const copyRes = copyEndConfigToOpposite(copyCfg, 'front');
        expect(copyRes.ok).toBe(false);
        expect(copyRes.conflicts.some((c) => c.code === 'screen-out-of-bounds' && c.path === 'ends.rear.right')).toBe(true);
        expect(copyRes.nextConfig.ends.rear.right.kind).toBe('none');

        // Page-level preflight emits micromodule3d-height-gap warning when screens fit but end-cabinet height gap exists
        const shapeWithGap = {
            id: 'mm-gap-1',
            x: 100,
            y: 80,
            width: 960,
            height: 540,
            moduleJson: {
                width: 960,
                height: 540,
                attrs: { microModule3D: copyCfg },
                children: [{ className: 'microModule3D', attrs: { name: 'microModule3D' } }],
            },
        };
        const pageFindings = validateMicroModule3DPageElements([shapeWithGap]);
        expect(pageFindings.some((f) => f.code === 'micromodule3d-height-gap' && f.severity === 'warning')).toBe(true);
    });

    test('P1-04: parseMicroModule3DSource only fills default 16 devices on new creation and preserves missing/corrupted stored fields', () => {
        // New creation (null / undefined) -> mode: created with 16 sample devices
        const created = parseMicroModule3DSource(null);
        expect(created.mode).toBe('created');
        expect(created.draft.rows.A).toHaveLength(8);
        expect(created.draft.rows.B).toHaveLength(8);

        // Stored config with deleted rows.B -> NEVER backfills 8 sample devices
        const missingRowB = createDefaultMicroModule3DConfig();
        delete missingRowB.rows.B;
        const parsedMissing = parseMicroModule3DSource(missingRowB);
        expect(parsedMissing.mode).toBe('stored');
        expect(parsedMissing.draft.rows.B).toEqual([]);
        expect(parsedMissing.rawSnapshot.rows.B).toBeUndefined();
        const reportMissing = validateMicroModule3DConfig(parsedMissing.draft);
        expect(reportMissing.valid).toBe(false);
        expect(reportMissing.errors.map((e) => e.code)).toEqual(
            expect.arrayContaining(['invalid-row-data', 'empty-active-row'])
        );

        // Stored config with string rows.B -> NEVER backfills 8 sample devices
        const stringRowB = createDefaultMicroModule3DConfig();
        stringRowB.rows.B = 'corrupted-row-string';
        const parsedString = parseMicroModule3DSource(stringRowB);
        expect(parsedString.draft.rows.B).toEqual([]);
        expect(parsedString.rawSnapshot.rows.B).toBe('corrupted-row-string');
        const reportString = validateMicroModule3DConfig(parsedString.draft);
        expect(reportString.valid).toBe(false);
        expect(reportString.errors.some((e) => e.code === 'invalid-row-data' && e.path === 'rows.B')).toBe(true);

        // Explicit repair clears structural corruption flag while keeping rows.B empty until user adds real devices
        const repairedDraft = repairStoredCorruptedPath(parsedString.draft, 'rows.B');
        expect(repairedDraft.__corrupted).toBeUndefined();
        expect(repairedDraft.rows.B).toEqual([]);
        const reportAfterRepair = validateMicroModule3DConfig(repairedDraft);
        expect(reportAfterRepair.valid).toBe(false);
        expect(reportAfterRepair.errors.map((e) => e.code)).toEqual(['empty-active-row']);
    });
});
