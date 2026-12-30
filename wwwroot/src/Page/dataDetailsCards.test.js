import { buildSmartCardModel, computeMetricBar, isSignalRow } from './dataDetailsCards';
import { detailFavoriteKey } from './dataDetailsFavorites';

const makeRow = (name, value, unit = '', status = 'normal', deviceName = 'AMC16Z') => ({
    id: `${deviceName}:${name}`,
    name,
    value: String(value),
    unit,
    status,
    deviceName,
    updatedAt: Date.now(),
    history: { kind: 'device', deviceId: deviceName, name, cmdtype: '01', unit },
});

test('groups Chinese PDU cabinet feeders into composite entity cards and preserves power quality telemetry separately', () => {
    // Unicode escapes keep test source free of literal CJK characters.
    const cabA1 = 'IT\u673a\u67dcA1';
    const cabB2 = 'IT\u673a\u67dcB2';
    const rows = [
        makeRow(`${cabA1}\u7535\u6d41`, '14.5', 'A'),
        makeRow(`${cabA1}\u8d1f\u8f7d\u7387`, '45.3', '%'),
        makeRow(`${cabA1}\u6709\u529f\u529f\u7387`, '3.13', 'kW'),
        makeRow(`${cabA1}\u7535\u538b`, '220.4', 'V'),
        makeRow(`${cabA1}\u6709\u529f\u7535\u80fd`, '3345.6', 'kWh'),
        makeRow(`${cabA1}\u5f00\u5173\u72b6\u6001`, '\u5408\u95f8'),
        makeRow(`${cabB2}\u7535\u6d41`, '29.4', 'A', 'alarm'),
        makeRow(`${cabB2}\u8d1f\u8f7d\u7387`, '91.9', '%', 'alarm'),
        makeRow(`${cabB2}\u6709\u529f\u529f\u7387`, '6.34', 'kW'),
        makeRow(`${cabB2}\u5f00\u5173\u72b6\u6001`, '\u5408\u95f8'),
        makeRow('B\u9762\u4e3b\u96f6\u5730\u7535\u538b', '2.45', 'V'),
        makeRow('B\u4e3b\u6f0f\u7535\u6d41', '0.18', 'A'),
        makeRow('B\u9762\u5907\u8def\u9632\u96f7\u5668\u6545\u969c', '\u5f02\u5e38', '', 'alarm'),
    ];

    const model = buildSmartCardModel(rows, { alarmFirst: true });
    expect(model.entityCards).toHaveLength(2);
    // Alarm entity pins first when alarmFirst is true.
    expect(model.entityCards[0].entityName).toBe(cabB2);
    expect(model.entityCards[0].hasAlarm).toBe(true);
    expect(model.entityCards[0].primaryItem.row.value).toBe('29.4');
    expect(model.entityCards[0].loadItem.row.value).toBe('91.9');
    expect(model.entityCards[0].bar).toEqual({ percent: 91.9, tone: 'danger' });

    expect(model.entityCards[1].entityName).toBe(cabA1);
    expect(model.entityCards[1].subItems).toHaveLength(3);
    expect(model.entityCards[1].bar).toEqual({ percent: 45.3, tone: 'good' });

    // Power quality points stay intact as telemetry micro-cards rather than entity cards.
    expect(model.metricCards.map(item => item.row.name)).toEqual([
        'B\u9762\u4e3b\u96f6\u5730\u7535\u538b',
        'B\u4e3b\u6f0f\u7535\u6d41',
    ]);
    expect(model.metricCards[0].bar.tone).toBe('warn');
    expect(model.signalRows).toHaveLength(1);
    expect(model.signalRows[0].tone).toBe('danger');
    expect(model.summary.peakLoad.numericValue).toBe(91.9);
});

test('groups three-phase electrical parameters into aligned A/B/C matrices with companion frequency/PF badges', () => {
    const prefix = 'A\u9762\u4e3b\u8def';
    const rows = [
        makeRow(`${prefix}A\u76f8\u7535\u538b`, '220.4', 'V'),
        makeRow(`${prefix}B\u76f8\u7535\u538b`, '220.8', 'V'),
        makeRow(`${prefix}C\u76f8\u7535\u538b`, '220.1', 'V'),
        makeRow(`${prefix}AB\u7ebf\u7535\u538b`, '381.8', 'V'),
        makeRow(`${prefix}BC\u7ebf\u7535\u538b`, '382.4', 'V'),
        makeRow(`${prefix}CA\u7ebf\u7535\u538b`, '381.2', 'V'),
        makeRow(`${prefix}\u9891\u7387`, '50.00', 'Hz'),
        makeRow(`${prefix}\u603b\u529f\u7387\u56e0\u6570`, '0.98', ''),
    ];

    const model = buildSmartCardModel(rows);
    expect(model.threePhaseTables).toHaveLength(1);
    expect(model.threePhaseTables[0].title).toBe(prefix);
    expect(model.threePhaseTables[0].rows).toHaveLength(2);
    expect(model.threePhaseTables[0].rows[0].phases.map(cell => cell.value)).toEqual(['220.4', '220.8', '220.1']);
    expect(model.threePhaseTables[0].rows[1].phases.map(cell => cell.value)).toEqual(['381.8', '382.4', '381.2']);
    expect(model.threePhaseTables[0].badges).toHaveLength(2);
    expect(model.metricCards).toHaveLength(0);
});

test('isolates entities across devices in parameter-group mode and pins favorited entity cards', () => {
    const rows = [
        makeRow('Module 1 Current', '12.5', 'A', 'normal', 'UPS-A'),
        makeRow('Module 1 Load', '42', '%', 'normal', 'UPS-A'),
        makeRow('Module 1 Current', '18.2', 'A', 'normal', 'UPS-B'),
        makeRow('Module 1 Load', '76', '%', 'normal', 'UPS-B'),
    ];
    const favs = new Set([detailFavoriteKey(rows[2].history)]);
    const model = buildSmartCardModel(rows, { favoriteKeys: favs, favoritesFirst: true });

    expect(model.multipleDevices).toBe(true);
    expect(model.entityCards).toHaveLength(2);
    expect(model.entityCards[0].deviceName).toBe('UPS-B');
    expect(model.entityCards[0].hasFavorite).toBe(true);
    expect(model.entityCards[0].bar.tone).toBe('warn');
});

test('classifies discrete 0/1 alarm flags as signals while preserving numeric metrics with bars', () => {
    expect(isSignalRow(makeRow('Comm Fault', '1', ''))).toBe(true);
    expect(isSignalRow(makeRow('Cabinet Temp', '24.5', 'C'))).toBe(false);
    expect(computeMetricBar(makeRow('Current Unbalance', '18.6', '%'))).toEqual({ percent: 18.6, tone: 'warn' });
    expect(computeMetricBar(makeRow('Power Factor', '0.96', ''))).toEqual({ percent: 96, tone: 'info' });
});

test('treats 100% battery remaining capacity, initial capacity, and health (SOH/SOC) as normal instead of overload', () => {
    const cell19 = '19\u53f7\u7535\u6c60';
    const rows = [
        makeRow(`${cell19}\u7535\u538b`, '13.6', 'V', 'normal', 'BMS-40'),
        makeRow(`${cell19}\u5185\u963b`, '3.3', 'm\u03a9', 'normal', 'BMS-40'),
        makeRow(`${cell19}\u5065\u5eb7\u5ea6`, '100.0', '%', 'normal', 'BMS-40'),
        makeRow(`${cell19}\u6781\u67f1\u6e29\u5ea6`, '24.2', '\u2103', 'normal', 'BMS-40'),
        makeRow(`${cell19}\u5269\u4f59\u5bb9\u91cf`, '100.0', '%', 'normal', 'BMS-40'),
        makeRow(`${cell19}\u521d\u59cb\u5bb9\u91cf`, '100', '%', 'normal', 'BMS-40'),
        makeRow('\u6309\u6700\u4f4e\u7535\u6c60\u5bb9\u91cf\u6574\u7ec4\u5269\u4f59\u5bb9\u91cf', '100', '%', 'normal', 'BMS-40'),
        makeRow('\u51b7\u51bb\u6c34\u9600\u5f00\u5ea6', '100', '%', 'normal', 'BMS-40'),
    ];

    const model = buildSmartCardModel(rows);
    expect(model.entityCards).toHaveLength(1);
    const card = model.entityCards[0];
    expect(card.entityName).toBe(cell19);
    expect(card.items).toHaveLength(6);
    expect(card.bar).toEqual({ percent: 100, tone: 'good' });
    expect(card.badgeTone).toBe('good');
    expect(card.isHighLoad).toBe(false);
    expect(card.hasAlarm).toBe(false);

    // Pack capacity and valve opening at 100% must never trigger danger or appear as peakLoad.
    expect(model.summary.peakLoad).toBeNull();
    const packSocCard = model.metricCards.find(item => item.row.name.includes('\u5269\u4f59\u5bb9\u91cf'));
    expect(packSocCard.bar).toEqual({ percent: 100, tone: 'good' });
    const valveCard = model.metricCards.find(item => item.row.name.includes('\u5f00\u5ea6'));
    expect(valveCard.bar).toEqual({ percent: 100, tone: 'info' });

    // Real DCIM live alarm on battery health/capacity still renders danger.
    expect(computeMetricBar(makeRow(`${cell19}\u5269\u4f59\u5bb9\u91cf`, '100.0', '%', 'alarm', 'BMS-40'))).toEqual({
        percent: 100,
        tone: 'danger',
    });
    expect(computeMetricBar(makeRow(`${cell19}\u5065\u5eb7\u5ea6`, '100.0', '%', 'alarm', 'BMS-40'))).toEqual({
        percent: 100,
        tone: 'danger',
    });
});

test('respects protocol DataType (Enum vs Analog) when splitting signals vs metrics and keeps analog fan rpm out of status pills', () => {
    const fan1Prefix = '\u7a7a\u8c03\u5ba4\u5185\u98ce\u673a1';
    const rows = [
        { ...makeRow('\u7a7a\u8c03\u7535\u6e90\u6a21\u57571\u8f93\u5165\u7c7b\u578b', '\u4ea4\u6d41', ''), isEnum: true, isAnalog: false, dataType: '\u679a\u4e3e' },
        { ...makeRow('\u7a7a\u8c03\u7fa4\u63a7\u8fd0\u884c\u72b6\u6001', '\u5236\u51b7\u4e14\u9664\u6e7f', ''), isEnum: true, isAnalog: false, dataType: '\u679a\u4e3e' },
        { ...makeRow('\u7a7a\u8c03\u672c\u7fa4\u7ec4\u5b9e\u9645\u8fd0\u884c\u673a\u7ec4\u6570\u76ee', '1', ''), isEnum: false, isAnalog: true, dataType: '\u6a21\u62df\u91cf' },
        { ...makeRow('\u56de\u98ce\u9ad8\u6e29\u544a\u8b66\u9608\u503c', '35.0', '\u2103'), isEnum: false, isAnalog: true, dataType: '\u6a21\u62df\u91cf' },
        { ...makeRow(`${fan1Prefix}\u8fd0\u884c\u72b6\u6001`, '2096.0', 'rpm'), isEnum: false, isAnalog: true, dataType: '\u6a21\u62df\u91cf' },
        { ...makeRow(`${fan1Prefix}\u7d2f\u8ba1\u8fd0\u884c\u65f6\u95f4`, '1280', 'h'), isEnum: false, isAnalog: true, dataType: '\u6a21\u62df\u91cf' },
    ];

    const model = buildSmartCardModel(rows);
    expect(model.signalRows.map(item => item.row.name)).toEqual([
        '\u7a7a\u8c03\u7535\u6e90\u6a21\u57571\u8f93\u5165\u7c7b\u578b',
        '\u7a7a\u8c03\u7fa4\u63a7\u8fd0\u884c\u72b6\u6001',
    ]);
    expect(model.metricCards.map(item => item.row.name)).toEqual([
        '\u7a7a\u8c03\u672c\u7fa4\u7ec4\u5b9e\u9645\u8fd0\u884c\u673a\u7ec4\u6570\u76ee',
        '\u56de\u98ce\u9ad8\u6e29\u544a\u8b66\u9608\u503c',
    ]);
    // Fan 1 entity card treats 2096.0 rpm as primary speed metric, NOT status pill!
    expect(model.entityCards).toHaveLength(1);
    expect(model.entityCards[0].statusItem).toBeUndefined();
    expect(model.entityCards[0].primaryItem.row.value).toBe('2096.0');
    expect(model.entityCards[0].primaryItem.row.unit).toBe('rpm');
});
