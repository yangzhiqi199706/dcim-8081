import * as echarts from 'echarts';
import { buildDepthGauge } from './depthGauge';

const base = {
    min: -20, max: 80, valueUnit: 'C', progressSelect: '2',
    axisLine1: 0.4, axisLineColor1: '#27c7ff', axisLine2: 1, axisLineColor2: '#ff734d'
};
const build = (value, attrs = {}, preset = null, mode = 'off') => buildDepthGauge({
    series: [{ type: 'gauge', data: [{ value, name: 'Intake' }] }]
}, { ...base, ...attrs }, preset, mode);
const draw = option => option.series[0].renderItem({}, { getWidth: () => 360, getHeight: () => 250 }).children;
const hand = nodes => nodes.find(node => node.name === 'needle');
const labels = nodes => nodes.filter(node => node.type === 'text').map(node => node.style.text);

describe('metal dial', () => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    beforeAll(() => {
        HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: text.length * 7 }) });
    });
    afterAll(() => { HTMLCanvasElement.prototype.getContext = getContext; });

    test('fits the live bounds and displays the raw measurement, unit, title and scale', () => {
        const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 360, height: 250 });
        try {
            const option = build('30.50');
            chart.setOption(option);
            const svg = chart.renderToSVGString();
            expect(svg).toContain('30.50C');
            expect(svg).toContain('Intake');
            expect(svg).toContain('#ff734d');
            expect(svg).not.toMatch(/Infinity|NaN/);
            expect(labels(draw(option))).toEqual(expect.arrayContaining(['-20', '80']));
            chart.resize({ width: 132, height: 150 });
            expect(chart.renderToSVGString()).toContain('30.50C');
            const dial = chart.getModel().getSeriesByIndex(0).getData().getItemGraphicEl(0);
            expect(dial.x).toBe(66);
            expect(dial.y).toBe(75);
            expect(dial.getBoundingRect().width).toBeLessThanOrEqual(132);
        } finally {
            chart.dispose();
        }
    });

    test('clamps the needle independently of the reading and hides it on missing data', () => {
        expect(hand(draw(build(30))).rotation).toBeCloseTo(-Math.PI * 1.5);
        expect(hand(draw(build(-30))).rotation).toBeCloseTo(hand(draw(build(-20))).rotation);
        expect(hand(draw(build(99))).rotation).toBeCloseTo(hand(draw(build(80))).rotation);
        expect(labels(draw(build(99)))).toContain('99C');
        expect(labels(draw(build(0)))).toContain('0C');
        expect(labels(draw(build(null)))).toContain('--');
        expect(hand(draw(build('')))).toBeUndefined();
        expect(hand(draw(build(10, { min: 10, max: 10 })))).toBeUndefined();
    });

    test('honors progress controls, theme accents and user-defined scale segments independently', () => {
        const arcs = nodes => nodes.filter(node => node.type === 'arc').map(node => node.style.stroke);
        const palette = { colors: ['#1234aa'], axis: '#aaedff', label: '#faffff' };
        const bands = ['#27c7ff', '#ff734d'];
        expect(arcs(draw(build(60, { progressSelect: '1' }, palette)))).toEqual(bands);
        expect(arcs(draw(build(60, {}, palette)))).toEqual(expect.arrayContaining([...bands, '#1234aa']));
        const legacy = build(60, { progressSelect: undefined, progressSwitch: '2', progressColor: '#11ff33' });
        expect(arcs(draw(legacy))).toContain('#11ff33');
    });

    test.each(['off', 'entrance', 'pulse', 'flow'])('keeps the same final reading for %s mode', mode => {
        const option = build(0, {}, null, mode);
        expect(option.animation).toBe(mode !== 'off');
        expect(labels(draw(option))).toContain('0C');
        expect(draw(option).some(node => node.keyframeAnimation)).toBe(mode !== 'off');
    });
});
