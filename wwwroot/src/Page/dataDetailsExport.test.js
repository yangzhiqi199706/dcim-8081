import { createCsv, createDetailsCsv, createHistoryCsv, downloadCsv, exportFilename } from './dataDetailsExport';
import { t } from '../i18n';
import { formatHistoryRequestTime } from './dataDetailsHistory';

test('exports selected visible columns and fixed precision without losing metadata or executing negative numbers as formulas', () => {
    const csv = createDetailsCsv([{ name: '=Name', deviceName: 'UPS', value: '-1.2', unit: 'A', status: 'normal', updatedAt: 1000 }],
        { view: { columns: ['name', 'value'], decimals: 3 }, exportedAt: 2000 });
    const header = csv.split('\r\n')[0];
    expect(header).not.toContain(t('dataDetails.unit'));
    expect(header).not.toContain(t('dataDetails.status'));
    expect(header).not.toContain(t('dataDetails.dataUpdatedAt'));
    expect(header).toContain(t('dataDetails.deviceName'));
    expect(header).toContain(t('dataDetails.export.source'));
    expect(csv).toContain("'=Name,UPS,-1.200,");
    const history = createHistoryCsv({ name: 'Current' }, { unit: 'A', samples: [{ time: 1000, value: 0 }, { time: 2000, value: null }] }, { decimals: 2 });
    expect(history).toContain(',0.00,A,');
    expect(history).toContain(',,A,');
});

test('keeps sample timestamps and adds one action timestamp to every detail and history record', () => {
    const exportedAt = new Date(2026, 9, 11, 13, 5, 30).getTime();
    const sampledAt = exportedAt - 3600000;
    const csvRows = csv => csv.replace(/^\ufeff/, '').trimEnd().split('\r\n').map(line => line.split(','));
    const details = csvRows(createDetailsCsv([
        { name: 'Current', value: 0, status: 'normal', updatedAt: sampledAt },
        { name: 'Load', value: 10, status: 'normal', updatedAt: null },
    ], { exportedAt }));
    expect(details[0][details[0].length - 1]).toBe(t('dataDetails.export.exportedAt'));
    expect(details[1][4]).toBe(formatHistoryRequestTime(sampledAt));
    expect(details[2][4]).toBe('');
    details.slice(1).forEach(row => expect(row[row.length - 1]).toBe('2026-10-11 13:05:30'));
    const history = csvRows(createHistoryCsv({ name: 'Current' }, { unit: 'A', samples: [{ time: sampledAt, value: 0 }, { time: sampledAt + 1000, value: null }] }, { exportedAt }));
    expect(history[0][history[0].length - 1]).toBe(t('dataDetails.export.exportedAt'));
    expect(history[1][4]).toBe(formatHistoryRequestTime(sampledAt));
    expect(history[2][2]).toBe('');
    history.slice(1).forEach(row => expect(row[row.length - 1]).toBe('2026-10-11 13:05:30'));
    expect(exportFilename('history', 'Current', new Date(exportedAt))).toBe('history-Current-20261011130530.csv');
});

test('uses BOM and RFC CSV quoting while protecting textual formula input', () => {
    const csv = createCsv(['Name', 'Value'], [['a,"b"\nline', '=HYPERLINK("x")'], ['  @SUM(1)', -2.5], ['\tcmd', 0], ['-12', null]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"a,""b""\nline","\'=HYPERLINK(""x"")"');
    expect(csv).toContain("'  @SUM(1),-2.5\r\n");
    expect(csv).toContain("'\tcmd,0\r\n");
    expect(csv).toContain("'-12,\r\n");
});
test('exports detail rows in supplied order with numeric zero, negative values and stale labels', () => {
    const csv = createDetailsCsv([
        { name: 'Current', deviceName: 'UPS', value: '-2.50', unit: 'A', status: 'alarm', updatedAt: 1000, history: { kind: 'device', sourceHost: '192.168.0.22', deviceId: '1', cmdtype: 'A1' } },
        { name: '=formula', value: '0', status: 'noData', updatedAt: null, history: { kind: 'custom', paramId: '2' } },
    ], { now: 100000, staleAfterMs: 5000 });
    expect(csv).toContain('UPS,-2.5,A');
    expect(csv).toContain("'=formula");
    expect(csv).toContain(',0,,');
    expect(csv).toContain('192.168.0.22:8086');
    expect(csv).toContain('A1');
    expect(csv.split('\r\n')).toHaveLength(4);
});
test('exports all queried history samples including gaps rather than only the visible page', () => {
    const samples = Array.from({ length: 145 }, (_, index) => ({ time: 1000 + index * 1000, value: index === 42 ? null : index }));
    const csv = createHistoryCsv({ name: 'Current', deviceName: 'UPS', sourceHost: '192.168.0.22', cmdtype: 'A1' }, { samples, unit: 'A' });
    expect(csv.split('\r\n')).toHaveLength(147);
    expect(csv).toContain(',144,A,');
    expect(csv).toContain(',UPS,,A,');
    expect(csv).not.toContain(',UPS,0,A,1970-01-01 00:00:43');
});
test('downloads a CSV with delayed URL cleanup and sanitizes filenames', () => {
    jest.useFakeTimers();
    global.URL.createObjectURL = jest.fn(() => 'blob:test'); global.URL.revokeObjectURL = jest.fn();
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
        expect(this.download).toBe('data.csv'); expect(this.href).toBe('blob:test');
    });
    downloadCsv('data.csv', '\ufeffa\r\n');
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(global.URL.revokeObjectURL).not.toHaveBeenCalled();
    jest.runOnlyPendingTimers(); expect(global.URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    expect(exportFilename('detail', '../UPS:A?', new Date('2026-10-11T00:00:00Z'))).not.toMatch(/[\\/:*?"<>|]/);
    click.mockRestore(); jest.useRealTimers();
});
