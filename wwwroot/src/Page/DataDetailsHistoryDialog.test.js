import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import * as echarts from 'echarts';
import DataDetailsHistoryDialog from './DataDetailsHistoryDialog';
import { loadDetailHistory } from './dataDetailsHistory';
import { t } from '../i18n';
import { downloadCsv } from './dataDetailsExport';

jest.mock('./dataDetailsExport', () => ({ ...jest.requireActual('./dataDetailsExport'), downloadCsv: jest.fn() }));

jest.mock('./dataDetailsHistory', () => ({ ...jest.requireActual('./dataDetailsHistory'), loadDetailHistory: jest.fn() }));
jest.mock('../Assets/httpsend', () => ({ getDataFrom: jest.fn() }));
jest.mock('antd', () => ({ Modal: ({ children, title, onCancel }) => <section role="dialog"><h2>{title}</h2><button onClick={onCancel}>Close</button>{children}</section> }));
jest.mock('echarts', () => ({ init: jest.fn() }));
let root, container, chart;
const target = { kind: 'device', deviceId: '1', name: 'Current', unit: 'A', deviceName: 'UPS', cmdtype: 'A1', sourceHost: '' };
const result = { samples: [{ time: Date.now() - 60000, value: 0 }, { time: Date.now(), value: 2 }], unit: 'A', stats: { count: 2, min: 0, max: 2, mean: 1, latest: 2 }, skipped: 0, limited: false };
beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    chart = { setOption: jest.fn(), resize: jest.fn(), dispose: jest.fn() }; echarts.init.mockReturnValue(chart);
    loadDetailHistory.mockResolvedValue(result);
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

test('applies shared display precision to history samples, statistics and export', async () => {
    await act(async () => root.render(<DataDetailsHistoryDialog target={target} backgroundColor="#f5eddb" view={{ decimals: 2, fontSize: 20, size: 'large' }} onClose={() => {}} />));
    expect(container.querySelector('.data-details-history-stats').textContent).toContain('0.00');
    expect(container.querySelector('.data-details-history-panel').style.fontSize).toBe('20px');
    act(() => Simulate.click(container.querySelector('.data-details-history-samples-toggle')));
    expect(container.querySelector('tbody').textContent).toContain('0.00');
    act(() => Simulate.click(container.querySelector('.data-details-history-export')));
    expect(downloadCsv.mock.calls[0][1]).toContain(',0.00,A,');
    const option = chart.setOption.mock.calls[0][0];
    expect(option.tooltip.textStyle.fontSize).toBe(20);
    expect(option.tooltip.valueFormatter(0)).toBe('0.00');
    expect(option.series[0].data[0][1]).toBe(0);
    expect(option.xAxis.axisLabel.color).toBe('#182332');
    expect(option.color).toEqual(['#005173']);
});

test('exports all queried samples across pages including gaps and prevents export during refresh', async () => {
    const samples = Array.from({ length: 145 }, (_, index) => ({ time: Date.now() - index * 1000, value: index === 42 ? null : index }));
    loadDetailHistory.mockResolvedValueOnce({ ...result, samples });
    await act(async () => root.render(<DataDetailsHistoryDialog target={target} onClose={() => {}} />));
    act(() => Simulate.click(container.querySelector('.data-details-history-samples-toggle')));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(100);
    act(() => Simulate.click(container.querySelector('.data-details-history-export')));
    expect(downloadCsv.mock.calls[0][1].split('\r\n')).toHaveLength(147);
    expect(downloadCsv.mock.calls[0][1]).toContain(',UPS,,A,');
    const exportedAt = downloadCsv.mock.calls[0][1].split('\r\n')[1].split(',').pop();
    expect(downloadCsv.mock.calls[0][0]).toBe(`history-Current-${exportedAt.replace(/[- :]/g, '')}.csv`);
    loadDetailHistory.mockImplementationOnce(() => new Promise(() => {}));
    await act(async () => Simulate.click(container.querySelector('.data-details-history-refresh')));
    expect(container.querySelector('.data-details-history-export').disabled).toBe(true);
});

test('shows historical statistics and accessible samples, switches preset ranges and disposes the chart', async () => {
    await act(async () => root.render(<DataDetailsHistoryDialog target={target} onClose={() => {}} />));
    expect(container.textContent).toContain('Current');
    expect(container.querySelector('.data-details-history-stats').textContent).toContain(t('dataDetails.history.mean'));
    const initialRange = loadDetailHistory.mock.calls[0][1];
    expect(initialRange.end - initialRange.start).toBe(86400000);
    await act(async () => Simulate.click(container.querySelector('[data-range="1h"]')));
    const range = loadDetailHistory.mock.calls[1][1]; expect(range.end - range.start).toBe(3600000);
    act(() => Simulate.click(container.querySelector('.data-details-history-samples-toggle')));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(chart.setOption.mock.calls[0][0].tooltip.renderMode).toBe('richText');
    act(() => root.render(null));
    expect(chart.dispose).toHaveBeenCalled();
});

test('validates a reversed custom range without querying and retries after failures', async () => {
    loadDetailHistory.mockRejectedValueOnce(new Error('dataDetails.history.loadFailed')).mockResolvedValue(result);
    await act(async () => root.render(<DataDetailsHistoryDialog target={target} onClose={() => {}} />));
    expect(container.querySelector('[role="alert"]').textContent).toBe(t('dataDetails.history.loadFailed'));
    await act(async () => Simulate.click(container.querySelector('.data-details-history-refresh')));
    expect(loadDetailHistory).toHaveBeenCalledTimes(2);
    act(() => Simulate.click(container.querySelector('[data-range="custom"]')));
    act(() => Simulate.input(container.querySelector('input[name="historyStart"]'), { target: { value: '2026-10-10T12:00' } }));
    act(() => Simulate.input(container.querySelector('input[name="historyEnd"]'), { target: { value: '2026-10-09T12:00' } }));
    await act(async () => Simulate.submit(container.querySelector('form')));
    expect(loadDetailHistory).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="alert"]').textContent).toBe(t('dataDetails.history.invalidRange'));
});

test('ignores obsolete range responses and cancels paging when the modal closes', async () => {
    let finish;
    loadDetailHistory.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue(result);
    await act(async () => root.render(<DataDetailsHistoryDialog target={target} onClose={() => {}} />));
    const active = loadDetailHistory.mock.calls[0][3]; expect(active()).toBe(true);
    await act(async () => Simulate.click(container.querySelector('[data-range="7d"]')));
    expect(active()).toBe(false);
    await act(async () => finish({ ...result, stats: { ...result.stats, latest: 999 } }));
    expect(container.querySelector('.data-details-history-stats').textContent).not.toContain('999');
    const current = loadDetailHistory.mock.calls[1][3];
    act(() => root.render(null)); expect(current()).toBe(false);
});

test('labels daily history and shows omitted values and query limits instead of a misleading complete chart', async () => {
    loadDetailHistory.mockResolvedValue({ ...result, limited: true, skipped: 3 });
    await act(async () => root.render(<DataDetailsHistoryDialog target={{ kind: 'custom', paramId: '9', name: '<img src=x>' }} onClose={() => {}} />));
    expect(container.textContent).toContain(t('dataDetails.history.dailyHint'));
    expect(container.textContent).toContain(t('dataDetails.history.limited'));
    expect(container.querySelector('img')).toBeNull();
});
