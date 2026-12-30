import * as echarts from 'echarts';
import { applyChartVisualStyle, buildBarAxisOption } from './SetChart';
import BasicComponents from './Data/BasicComponents.json';

const cylinder = { cat: 'bar', chartBarStyle: 'cylinder' };
const options = (info, series) => applyChartVisualStyle({
    grid: { left: 40, right: 20, bottom: 35, top: 40 },
    legend: { data: series.map(item => item.name) },
    ...buildBarAxisOption(info, ['A', 'B', 'C', 'D', 'E']),
    series
}, info);

test('new bar templates use cylinders, saved flat bars keep their original option', () => {
    const templates = BasicComponents.map(item => item.moduleJson.children[0].attrs).filter(attrs => attrs.cat === 'bar');
    expect(templates).toHaveLength(3);
    templates.forEach(attrs => expect(attrs).toMatchObject({ chartBarStyle: 'gradientCylinder', dataSwitch: '2', barbackgroundSwitch: '2' }));
    const option = { series: [{ type: 'bar', data: [3] }] };
    expect(applyChartVisualStyle(option, { cat: 'bar' })).toBe(option);
    expect(applyChartVisualStyle(option, { cat: 'bar', chartBarStyle: 'original' })).toBe(option);
});

test('an all-zero cylinder chart is distinct from a disconnected chart', () => {
    const themed = { ...cylinder, chartStyle: 'neon' };
    const hints = data => options(themed, [{ name: 'UPS', type: 'bar', data }])
        .graphic.filter(item => item.type === 'text');
    expect(hints([0, { value: 0 }, null])).toHaveLength(0);
    expect(hints([null, null])).toHaveLength(1);
});

describe('cylinders in ECharts', () => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    let chart;
    beforeEach(() => {
        HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: text.length * 7 }) });
        chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 480, height: 320 });
    });
    afterEach(() => {
        chart.dispose();
        HTMLCanvasElement.prototype.getContext = getContext;
    });
    const item = (series, index) => chart.getModel().getSeriesByIndex(series).getData().getItemGraphicEl(index);

    test.each(['vertical', 'horizontal'])('keeps signed values, threshold colors and missing slots in %s bars', barDirection => {
        const data = [{ value: 120, itemStyle: { color: '#fe3264' } }, null, 0, -40, 0.25];
        const option = options({ ...cylinder, barDirection, chartStyle: 'aurora' }, [
            { type: 'bar', name: 'UPS', data, label: { show: true, formatter: '{c}kW' } }
        ]);
        expect(option.series).toHaveLength(1);
        expect(option.series[0].data).toEqual(data);
        chart.setOption(option);
        const svg = chart.renderToSVGString();
        expect(svg).not.toMatch(/NaN|Infinity|nullkW/);
        expect(svg).toContain('120kW');
        expect(svg).toContain('-40kW');
        expect(item(0, 0).childAt(0).childAt(0).style.fill.colorStops).toContainEqual({ offset: 0.54, color: 'rgba(254,50,100,1)' });
        expect(item(0, 1)).toBeFalsy();
        expect(item(0, 2).childCount()).toBe(1);
        expect(item(0, 2).childAt(0).type).toBe('text');
        expect(item(0, 3).childAt(0).scaleY).toBe(-1);
        const tiny = item(0, 4).childAt(0);
        const cap = tiny.children().find(child => child.type === 'ellipse');
        expect(cap.shape.ry).toBeGreaterThan(0);
        expect(cap.shape.ry * 2).toBeLessThanOrEqual(tiny.getBoundingRect().height);
        if (barDirection === 'horizontal') {
            expect(option.grid.right).toBeGreaterThan(42);
            expect(item(0, 3).childAt(1).x).toBeLessThan(0);
        } else {
            expect(item(0, 3).childAt(1).y).toBeGreaterThan(0);
        }
    });

    test.each(['vertical', 'horizontal'])('gradient cylinders have a separate track and configurable paint in %s', barDirection => {
        const info = { ...cylinder, barDirection, chartBarStyle: 'gradientCylinder', cylinderColor: '#00cc77',
            barbackgroundSwitch: '2', cylinderTrackValue: 8 };
        const option = options(info, [{ name: 'Cells', type: 'bar', data: [6, 4, null, 0, { value: 7, itemStyle: { color: '#ff0000' } }] }]);
        chart.setOption(option);
        expect(chart.renderToSVGString()).not.toMatch(/NaN|Infinity/);
        const cap = group => group.childAt(1).shape.cy;
        const point = item(0, 0);
        expect(cap(point.childAt(0))).toBeCloseTo(cap(item(0, 1).childAt(0)));
        expect(cap(point.childAt(1)) / cap(point.childAt(0))).toBeCloseTo(0.75);
        const body = i => item(0, i).childAt(1).childAt(0).style.fill;
        expect(body(0).colorStops[0].color).toBe('rgba(0,204,119,1)');
        expect(body(4).colorStops[0].color).toBe('rgba(255,0,0,1)');
        expect(item(0, 2)).toBeFalsy();
        expect(item(0, 3).childCount()).toBe(1);
    });

    test('automatic tracks cover the highest reading and stay equal', () => {
        const info = { cat: 'bar', chartBarStyle: 'gradientCylinder', barbackgroundSwitch: '2', valueAxisMax: 100 };
        chart.setOption(options(info, [{ type: 'bar', name: 'Cells', data: [40, 98] }]));
        const height = (i, j) => -item(0, i).childAt(j).childAt(1).shape.cy;
        expect(height(0, 0)).toBeCloseTo(height(1, 0));
        expect(height(1, 0)).toBeGreaterThanOrEqual(height(1, 1));
    });

    test('reflows grouped bars on legend toggle without extra tooltip series', () => {
        const option = options(cylinder, ['A', 'B'].map(name => ({ type: 'bar', name, data: [50, 80] })));
        chart.setOption(option);
        const left = item(0, 0).x;
        const right = item(1, 0).x;
        expect(right - left).toBeGreaterThan(item(0, 0).getBoundingRect().width);
        chart.dispatchAction({ type: 'legendUnSelect', name: 'B' });
        expect(item(0, 0).x).toBeCloseTo((left + right) / 2);
        expect(chart.getOption().series).toHaveLength(2);
    });

    test.each(['entrance', 'pulse', 'flow'])('%s draws only one cylinder per point', chartAnimation => {
        const option = options({ ...cylinder, chartAnimation }, [{ name: 'Load', type: 'bar', data: [3, 4] }]);
        expect(option.series).toHaveLength(1);
        chart.setOption(option);
        expect(chart.renderToSVGString()).not.toMatch(/NaN|Infinity/);
        expect(item(0, 0).childCount()).toBe(1);
        expect(item(0, 0).childAt(0).children().filter(child => child.type === 'ellipse')).toHaveLength(1);
    });
});
