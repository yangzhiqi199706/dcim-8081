import {validatePageElements} from './pageValidation';
const cabinet = (id, config) => ({id, x: 0, y: 0, width: 70, height: 96, moduleJson: {attrs: {cabinetAssets: config}, children: [{className: 'cabinetAssets', attrs: {width: 70, height: 96}}]}});
const check = rows => validatePageElements(rows).filter(f => f.code.includes('cabinet'));

test('finds unbound and malformed bindings without blocking intentional templates', () => {
    const findings = check([cabinet('empty'), cabinet('blank', {cabinetId: ''}), cabinet('bad', {cabinetId: 'abc'}), cabinet('ok', {cabinetId: 7})]);
    expect(findings.map(f => [f.elementId, f.code])).toEqual([['empty', 'missing-cabinet-binding'], ['blank', 'missing-cabinet-binding'], ['bad', 'invalid-cabinet-binding']]);
    expect(findings.every(f => f.severity === 'warning')).toBe(true);
});

test('reports all duplicate members at original indices and keeps independent cabinets clear', () => {
    const rows = [null, cabinet('first', {cabinetId: '7'}), {}, cabinet('second', {cabinetId: 7}), cabinet('other', {cabinetId: '8'})];
    const before = JSON.stringify(rows);
    expect(check(rows).map(f => [f.elementId, f.index, f.code])).toEqual([['first', 1, 'duplicate-cabinet-binding'], ['second', 3, 'duplicate-cabinet-binding']]);
    expect(JSON.stringify(rows)).toBe(before);
});

test('explicit invalid display settings are visible instead of silently treated as verified defaults', () => {
    const bad = [{thresholds: [90, 70, 50]}, {colors: ['red']}, {refreshSeconds: 5}, {appearance: 'unknown'}, {compact: 'true'}];
    const findings = check(bad.map((patch, i) => cabinet('bad-' + i, {cabinetId: String(i + 1), ...patch})));
    expect(findings).toHaveLength(5);
    expect(findings.every(f => f.code === 'invalid-cabinet-config' && f.severity === 'warning')).toBe(true);
    expect(check([cabinet('legacy', {cabinetId: '7'})])).toEqual([]);
    expect(check([cabinet('legacy-scale', { cabinetId: '7', thresholds: [50, 70, 90],
        colors: ['#22c55e', '#facc15', '#f59e0b', '#ef4444'] })])).toEqual([]);
});

test('ignores cabinet-like attributes on other components and handles malformed cabinet configuration', () => {
    const other = cabinet('text', {cabinetId: ''}); other.moduleJson.children = [{className: 'Text', attrs: {}}];
    expect(check([other])).toEqual([]);
    expect(check([cabinet('broken', 'broken')]).map(f => f.code)).toContain('invalid-cabinet-config');
});
