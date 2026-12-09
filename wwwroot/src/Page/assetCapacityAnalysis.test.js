import { buildAssetAnalysisRows, assetGroupMatches, normalizeEquipmentCapacity } from './assetCapacityAnalysis';

test('retains separate model IDs and uses the same IDs to select the report detail', () => {
    const list = [{ ModelId: '1', BrandModel: 'Model X' }, { ModelId: '2', BrandModel: 'Model X' }, { BrandModel: 'Model X' }];
    const now = new Date(2026, 10, 19).getTime();
    const rows = buildAssetAnalysisRows('assetModel', list, now);
    expect(rows.map(row => row.key).sort()).toEqual(['1', '2', 'unclassified']);
    expect(list.filter(row => assetGroupMatches('assetModel', row, now, new Set(['2'])))).toEqual([list[1]]);
});

test('uses calendar days for warranty thresholds and retains unknown dates', () => {
    const now = new Date(2026, 10, 19, 13).getTime();
    const records = ['2026-11-18', '2026-11-19', '2026-12-19', '2026-12-20', '2027-12-01', '2026-02-30', '']
        .map(WeiBaoEndTime => ({ WeiBaoEndTime }));
    expect(Object.fromEntries(buildAssetAnalysisRows('assetWarranty', records, now).map(row => [row.key, row.value])))
        .toEqual({ expired: 1, dueMonth: 2, dueQuarter: 1, later: 1, unknownDate: 2 });
});

test('converts watts to kW and preserves the deficit without assuming unknown inputs are zero', () => {
    const raw = { RatedPower: '1000', UsedPower: '900', PreUsedPower: '300', RatedWeight: 50, UsedWeight: 20, PreUsedWeight: 5 };
    expect(normalizeEquipmentCapacity('cabinetPower', raw)).toEqual({ total: 1, occupied: 0.9, reserved: 0.3, remaining: -0.2, rate: 120 });
    expect(normalizeEquipmentCapacity('cabinetWeight', raw)).toEqual({ total: 50, occupied: 20, reserved: 5, remaining: 25, rate: 50 });
    expect(normalizeEquipmentCapacity('cabinetPower', { ...raw, PreUsedPower: '' })).toBeNull();
});
