import * as echarts from 'echarts';
import { buildDepthPie } from './depthPie';

describe('extruded pie series', () => {
    let chart;
    const getContext = HTMLCanvasElement.prototype.getContext;
    beforeEach(() => {
        HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: text.length * 7 }) });
        chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 440, height: 258 });
    });
    afterEach(() => {
        chart.dispose();
        HTMLCanvasElement.prototype.getContext = getContext;
    });

    const render = (values, overrides = {}, mode = 'off') => {
        const data = values.map((value, i) => ({ name: 'Item ' + i, value }));
        const source = {
            legend: { show: true, bottom: 0 },
            series: [{ type: 'pie', data, label: { show: true, fontSize: 14 } }]
        };
        const original = JSON.stringify(source);
        const option = buildDepthPie(source, { iconSwitch: '2', ...overrides }, null, mode);
        chart.setOption(option, { notMerge: true });
        expect(JSON.stringify(source)).toBe(original);
        expect(chart.renderToSVGString()).not.toMatch(/NaN|Infinity/);
        return option;
    };
    const item = i => chart.getModel().getSeriesByIndex(i).getData().getItemGraphicEl(0);
    const face = (i, name) => item(i).childAt(0).children().find(child => child.name === name);

    test('preserves proportions, depth in pixels and transparent center on resize', () => {
        render([43, 27, 18, 12], { centerBlankSwitch: '2', centerBlankDiameter: 108, pieDepth: 35 });
        const first = face(0, 'surface').shape;
        expect(first.r0).toBe(54);
        expect(first.endAngle - first.startAngle).toBeCloseTo(0.43 * 2 * Math.PI);
        expect(face(0, 'inner-wall')).toBeTruthy();
        expect(face(0, 'outer-wall').style.fill.colorStops.length).toBeGreaterThan(3);
        expect(face(0, 'base').y * item(0).childAt(0).scaleY).toBeCloseTo(35);
        const radius = first.r;
        chart.resize({ width: 260, height: 175 });
        expect(face(0, 'surface').shape.r).toBeLessThan(radius);
        expect(face(0, 'base').y * item(0).childAt(0).scaleY).toBeCloseTo(35);
    });

    test('reflows visible wedges when a legend item is toggled and escapes the tooltip', () => {
        const option = render([1, 3], { valueUnit: 'kW <A>' });
        const tooltip = () => option.tooltip.formatter({ seriesIndex: 1 });
        expect(tooltip()).toContain('3kW &lt;A&gt;');
        expect(tooltip()).toContain('75%');
        chart.dispatchAction({ type: 'legendUnSelect', name: 'Item 0' });
        expect(tooltip()).toContain('100%');
        expect(chart.renderToSVGString()).toContain('100%');
        chart.dispatchAction({ type: 'legendSelect', name: 'Item 0' });
        expect(tooltip()).toContain('75%');
    });

    test('rose radii expose a cut face and a bounded extrusion', () => {
        render([43, 27, 18, 12], { roseSwitch: '2', pieDepth: 999 });
        expect(face(0, 'surface').shape.r).toBeGreaterThan(face(1, 'surface').shape.r);
        expect(face(0, 'radial-wall')).toBeTruthy();
        expect(face(0, 'base').y * item(0).childAt(0).scaleY).toBeCloseTo(60);
    });

    test('does not create equal wedges for empty, missing or non-positive readings', () => {
        expect(render([]).graphic).toHaveLength(1);
        expect(render([null, -1, 0, 'bad']).graphic).toHaveLength(1);
        expect(item(2)).toBeFalsy();
        const option = render([0, '12', null]);
        expect(option.graphic).toHaveLength(0);
        expect(item(0)).toBeFalsy();
        expect(item(2)).toBeFalsy();
        expect(chart.renderToSVGString()).toContain('100%');
    });

    test.each(['entrance', 'flow', 'pulse'])('renders %s with one interactive series per slice', mode => {
        const option = render([11, 12, 13], {}, mode);
        expect(option.animation).toBe(true);
        expect(option.series).toHaveLength(3);
        expect(face(0, 'surface')).toBeTruthy();
    });
});
