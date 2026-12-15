import fs from 'fs';
import path from 'path';
import { computePreviewStageDimensions } from './previewViewport';

describe('preview application runtime', () => {
    const source = fs.readFileSync(path.join(__dirname, 'PreviewApp.js'), 'utf8');

    test('keeps static rendering ahead of the gated incremental data batch', () => {
        expect(source).toContain("from './previewDataBatch'");
        expect(source).toContain("from './previewIncrementalRender'");
        expect(source).toContain('const previewRefreshChannels = createPreviewRefreshChannels();');
        expect(source).toContain('const loadPreviewData = (runner, options) => runner(async () => {');
        expect(source).toContain('handlepredata(effectivePreviewJson);');
        expect(source).toContain('}, PREVIEW_REALTIME_INTERVAL_MS);');
        expect(source).toContain('}, 600000);');
        expect(source).toContain('}, 3600000);');
        expect(source).toContain('<PreviewElement');
        expect(source).not.toContain('ItemBox');
    });

    test('loads a titled page through its local page-file reader', () => {
        expect(source).toContain('async function gettxtdata(pageTitle)');
        expect(source).toContain("getDataLocal('imgData', { action: 'page', name: pageTitle })");
    });

    test('renders every dynamic chart on the initial preview commit and preserves queued chart ids', () => {
        expect(source).toContain('createInitialPreviewRenderState');
        expect(source).toContain('getPreviewChartRenderIds');
        expect(source).toContain('mergePreviewChartRenderIds');
        expect(source).toContain('let pendingPreviewChartIds = [];');
        expect(source).toContain('pendingPreviewChartIds = mergePreviewChartRenderIds(pendingPreviewChartIds, changedChartIds);');
        expect(source).toContain('const initialPreviewState = createInitialPreviewRenderState(preparedPreviewModel);');
        expect(source).toContain('schedulePreviewChartRender(initialPreviewState.chartIds);');
        expect(source).toContain('schedulePreviewChartRender(getPreviewChartRenderIds(');
    });

    test('fills taller F11 fullscreen viewports vertically without squashing shorter non-F11 viewports', () => {
        // Non-F11 browser window inside DCIM shell (e.g. 1705x880): preserves uniform scale without vertical squashing.
        const normalDims = computePreviewStageDimensions(1920, 1080, 1705, 880);
        expect(normalDims.width).toBe(1705);
        expect(normalDims.scalex).toBeCloseTo(1705 / 1920, 6);
        expect(normalDims.scaley).toBeCloseTo(1705 / 1920, 6);
        expect(normalDims.height).toBeCloseTo(1080 * (1705 / 1920), 4);

        // F11 fullscreen inside DCIM shell (e.g. 1705x1012): stretches height & scaley to fill the entire iframe height with zero bottom whitespace.
        const f11Dims = computePreviewStageDimensions(1920, 1080, 1705, 1012);
        expect(f11Dims.width).toBe(1705);
        expect(f11Dims.height).toBe(1012);
        expect(f11Dims.scalex).toBeCloseTo(1705 / 1920, 6);
        expect(f11Dims.scaley).toBeCloseTo(1012 / 1080, 6);

        // Native 16:9 1920x1080 fullscreen remains 1:1.
        expect(computePreviewStageDimensions(1920, 1080, 1920, 1080)).toEqual({
            width: 1920,
            height: 1080,
            scalex: 1,
            scaley: 1,
        });
    });
});
