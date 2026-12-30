import { previewContainer, computePreviewStageDimensions } from './previewViewport';

const shell = { read() {}, subscribe() {}, bindPreview() {} };
const framed = tab => ({
    parent: { DcimAppearance:shell }, top:{}, frameElement:{
        matches: selector => selector === 'iframe.x-iframe' || tab,
    },
});

test('a framed shell registers with the nearest same-origin host', () => {
    expect(previewContainer(framed(true))).toEqual({owner:shell, fit:true, embedded:true});
    expect(previewContainer(framed(false))).toEqual({owner:shell, fit:true, embedded:false});
    expect(previewContainer({parent:{}, top:{DcimAppearance:shell}})).toEqual({owner:shell, fit:false, embedded:false});
});

test('standalone and cross-origin views do not assume that the parent has a theme picker', () => {
    const root = {};
    root.parent = root;
    const outside = { owner:null, fit:false, embedded:false };
    expect(previewContainer(root)).toEqual(outside);
    expect(previewContainer({parent:{get DcimAppearance() {throw new Error('origin');}}})).toEqual(outside);
});

test.each([[1348,654], [1358,644], [1366,768], [1200,920], [768,1024], [1920,1080]])(
    'keeps the entire stage and bottom navigation inside %i x %i', (w, h) => {
        const box = computePreviewStageDimensions(1920,1054,w,h,true);
        expect(box.width).toBeLessThanOrEqual(w);
        expect(box.height).toBeLessThanOrEqual(h);
        expect(box.scalex).toBe(box.scaley);
        expect(box.height / box.width).toBeCloseTo(1054 / 1920, 9);
        expect(Math.max(box.width / w, box.height / h)).toBeCloseTo(1, 9);
    }
);

test('leaves standalone preview dimensions and hidden-tab defaults intact', () => {
    expect(computePreviewStageDimensions(1920,1080,960,640)).toMatchObject({width:960,height:640});
    expect(computePreviewStageDimensions(1920,1080,0,0,true)).toMatchObject({width:1920,height:1080});
});
