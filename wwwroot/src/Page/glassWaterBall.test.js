import * as echarts from 'echarts';
import { buildWaterBallOption } from './SetChart';
import BasicComponents from './Data/BasicComponents.json';

test('only new gauge, pie and water ball templates opt into depth', () => {
    const templates = BasicComponents.map(item => item.moduleJson);
    const charts = templates.map(item => item.children[0]).filter(child => child.className === 'Echart');
    expect(charts.filter(child => child.attrs.depthStyle === '3d').map(child => child.attrs.cat).sort())
        .toEqual(['gauge', 'pie', 'waterBall']);
    expect(charts.find(child => child.attrs.cat === 'pie').attrs.pieDepth).toBe(22);
    const progress = templates.find(item => item.children[0].className === 'progressBar');
    expect(progress.attrs.progressBar.depthStyle).not.toBe('3d');
});

describe('glass water level', () => {
    const original = HTMLCanvasElement.prototype.getContext;
    let chart;
    beforeEach(() => {
        HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 8 }) });
        chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 200, height: 160 });
    });
    afterEach(() => {
        chart.dispose();
        HTMLCanvasElement.prototype.getContext = original;
    });
    const draw = attrs => {
        const option = buildWaterBallOption({ depthStyle: '3d', ...attrs });
        chart.setOption(option, { notMerge: true });
        expect(chart.renderToSVGString()).not.toMatch(/NaN|Infinity/);
        return chart.getModel().getSeriesByIndex(0).getData().getItemGraphicEl(0);
    };
    const liquid = root => root.childAt(0).childAt(2).childAt(0);
    test('replaces old waves at zero, full, and when switching to flat on the same chart', () => {
        const filled = draw({ data: [{ value: 1.86 }], waterBallFixedValue: 3 });
        expect(liquid(filled).childCount()).toBe(2);
        expect(chart.renderToSVGString()).toContain('62%');
        expect(liquid(draw({ value: -1 })).childCount()).toBe(0);
        expect(chart.renderToSVGString()).toContain('0%');
        expect(liquid(draw({ value: 125 })).childAt(0).name).toBe('water-full');
        expect(chart.renderToSVGString()).toContain('100%');
        expect(draw({ depthStyle: 'flat', data: [{ value: 37 }] })).toBeFalsy();
        expect(chart.renderToSVGString()).toContain('37%');
        expect(liquid(draw({ data: 37 })).childCount()).toBe(2);
    });
    test.each(['circle', 'roundedRect', 'rect', 'diamond', 'triangle', 'drop', 'arrow'])(
        'clips both layers to %s and retains the unit, subtitle and dynamic bounds', waterBallShape => {
            const root = draw({ waterBallShape, data: 18.6, valueUnit: 'm', subtitleText: 'Tank A', chartAnimation: 'flow' });
            const svg = chart.renderToSVGString();
            expect(svg).toContain('18.6m');
            expect(svg).toContain('Tank A');
            expect(svg).toContain('clipPath');
            expect(liquid(root).childAt(1).childAt(1).style.fill).toBeNull();
            const scale = root.childAt(0).scaleX;
            chart.resize({ width: 120, height: 100 });
            expect(chart.getModel().getSeriesByIndex(0).getData().getItemGraphicEl(0).childAt(0).scaleX).toBeLessThan(scale);
        }
    );
});
