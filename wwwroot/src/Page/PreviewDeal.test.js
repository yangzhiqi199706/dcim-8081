import PreviewDeal, { createProtocolNormalizer } from './PreviewDeal';
import { t } from '../i18n';

describe('createProtocolNormalizer', () => {
    test('reuses the normalized protocol list for the same response object', () => {
        const normalize = jest.fn(PreviewDeal.normalizeProtocol);
        const getNormalizedProtocol = createProtocolNormalizer(normalize);
        const response = { data: [{ ProtocolCode: 'P', comType: '1', keyName: 'run', keyDesc: ['1=on'] }] };

        const first = getNormalizedProtocol(response);
        const second = getNormalizedProtocol(response);

        expect(second).toBe(first);
        expect(normalize).toHaveBeenCalledTimes(1);
    });

    test('normalizes again when a replacement protocol response arrives', () => {
        const normalize = jest.fn(PreviewDeal.normalizeProtocol);
        const getNormalizedProtocol = createProtocolNormalizer(normalize);

        getNormalizedProtocol({ data: [] });
        getNormalizedProtocol({ data: [] });

        expect(normalize).toHaveBeenCalledTimes(2);
    });
});

describe('PreviewDeal', () => {
    test('skips invalid rows and unused history, keeping raw and formatted readings separate', () => {
        const read = jest.fn(() => '{"status":1}');
        const row = { DevID: 9, CommandType: '3', get LastReceiveData() { return read(); } };
        const history = { get data() { throw new Error('Unused history accessed'); } };
        const snmp = { data: [{ DevID: '9', OIDName: 'status', DataList: '0=off/1=on' }] };
        const reader = PreviewDeal.PreviewDeal([], { data: [] }, { data: [null, row] }, history, null, snmp,
            null, null, null, { readerOnly: true });
        const binding = { key: 9, name: 'status' };
        expect(read).toHaveBeenCalledTimes(1);
        expect(String(reader.readFromField(binding, 'rawCollectData'))).toBe('1');
        expect(reader.readFromField(binding, 'collectData')).toBe('on');
        expect(row.collectData).toBeUndefined();
    });

    test('formats only requested history once for multiple curves without changing the source', () => {
        const date = new Date(Date.now() - 86400000);
        const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
            .map(n => String(n).padStart(2, '0')).join('-');
        const row = { DevID: 7, CommandType: '0', create_time: day + ' 12:00:00', Data: '{"a":27,"b":32}' };
        const unused = { DevID: 8, get Data() { throw new Error('Unexpected device'); } };
        const chart = {
            attrs: {
                dataKey: [{ devkey: ' 7 ', name: 'a' }, { devkey: 7, name: 'b' }],
                moduleAttr: [{ attrGroupName: t('auto.k0601'), attrGroupContent: [{ attrCode: 'dataParamsKey' }] }]
            },
            children: [{ className: 'Echart', attrs: { cat: 'line', dataType: 'day' } }]
        };
        const result = PreviewDeal.PreviewDeal([{ id: 'history', moduleJson: chart }],
            { data: [] }, { data: [] }, { data: [null, unused, row] });
        const series = result[0].moduleJson.children[0].attrs.data;
        expect(series.map(line => line.data[6])).toEqual(['27.00', '32.00']);
        expect(row.collectData).toBeUndefined();
    });

    test('returns a realtime text binding in the same call', () => {
        const source = {
            id: 'live-text',
            moduleJson: {
                attrs: {
                    dataKey: [{ key: '1', name: 'temperature' }],
                    moduleAttr: [{
                        attrGroupName: t('auto.k0601'),
                        attrGroupContent: [{ attrCode: 'dataKey' }]
                    }]
                },
                children: [{
                    className: 'Text',
                    attrs: { text: 'placeholder' }
                }]
            }
        };
        const realtime = {
            data: [{
                DevID: '1',
                CommandType: 'A1',
                ProtocolCode: '1004',
                LastReceiveData: "{'temperature':'27.3(C)'}"
            }]
        };

        const result = PreviewDeal.PreviewDeal([source], { data: [] }, realtime);

        expect(result).toHaveLength(1);
        expect(result[0].moduleJson.children[0].attrs.text).toBe('27.3');
    });

});
