import {
    createInspectorBindingMaps,
    encodeDeviceOptionValue,
    encodeMultiParamOptionValue,
    encodeOrderOptionValue,
    encodeSingleParamOptionValue,
    registerCustomMultiParamOption,
    registerDeviceOption,
    registerEventOption,
    registerMultiParamOption,
    registerOrderOption,
    registerPageOption,
    registerSingleParamOption,
    resolveCustomMultiParamBindingFromOption,
    resolveDevEventBindingFromOption,
    resolveDeviceBindingFromOption,
    resolveEventBindingFromOption,
    resolveMultiParamBindingFromOption,
    resolveOrderBindingFromOption,
    resolvePageBindingFromOption,
    resolveSingleParamBindingFromOption,
    seedInspectorBindingMapsFromShape,
} from './inspectorBindingOptions';

describe('inspectorBindingOptions delimiter-collision protection', () => {
    test('preserves slashes in device name, command label, and src for order click events', () => {
        const maps = createInspectorBindingMaps();
        const opt = registerOrderOption(maps, {
            devkey: '42',
            command: 'CMD_CLOSE/1',
            devname: '1#UPS/Bus-A',
            desc: 'Breaker Close / Manual Start',
            src: '192.168.1.20@1/slot2',
        });

        expect(resolveOrderBindingFromOption(opt.value, maps)).toEqual({
            devkey: '42',
            command: 'CMD_CLOSE/1',
            devname: '1#UPS/Bus-A',
            desc: 'Breaker Close / Manual Start',
            src: '192.168.1.20@1/slot2',
        });
    });

    test('preserves ~, %, |, &, and / in single-point and multi-point telemetry bindings', () => {
        const maps = createInspectorBindingMaps();
        const devOpt = registerDeviceOption(maps, {
            key: '18',
            type: '2',
            src: '10.0.0.8@3/A&B',
            label: 'AC-1/North & South',
        });
        const singleOpt = registerSingleParamOption(maps, {
            key: '18',
            name: 'Return~Supply Temp(%)|Zone-A',
            type: '2',
            cmdtype: 'A1',
            src: '10.0.0.8@3/A&B',
        });

        expect(resolveDeviceBindingFromOption(devOpt.value, maps, '192.168.0.60:8086')).toEqual({
            key: '18',
            type: '2',
            src: '10.0.0.8@3/A&B',
            sourceHost: '192.168.0.60:8086',
        });

        expect(resolveSingleParamBindingFromOption(devOpt.value, singleOpt.value, maps, '192.168.0.60:8086')).toEqual({
            key: '18',
            name: 'Return~Supply Temp(%)|Zone-A',
            type: '2',
            cmdtype: 'A1',
            src: '10.0.0.8@3/A&B',
            sourceHost: '192.168.0.60:8086',
        });

        const multiOpt = registerMultiParamOption(maps, {
            devkey: '18',
            dev: 'AC-1/North & South',
            name: 'Return~Supply Temp(%)|Zone-A',
            type: '2',
            cmdtype: 'A1',
            src: '10.0.0.8@3/A&B',
        });

        expect(resolveMultiParamBindingFromOption(multiOpt.value, maps, '')).toEqual({
            devkey: '18',
            dev: 'AC-1/North & South',
            name: 'Return~Supply Temp(%)|Zone-A',
            type: '2',
            cmdtype: 'A1',
            src: '10.0.0.8@3/A&B',
            sourceHost: '',
        });
    });

    test('preserves delimiters in custom params, pages, and alarm event options', () => {
        const maps = createInspectorBindingMaps();
        const cusOpt = registerCustomMultiParamOption(maps, {
            paramskey: '99',
            name: 'ITPower & TotalPower Ratio',
        });
        expect(resolveCustomMultiParamBindingFromOption(cusOpt.value, maps, '')).toEqual({
            paramskey: '99',
            name: 'ITPower & TotalPower Ratio',
            sourceHost: '',
        });

        const pageOpt = registerPageOption(maps, {
            pagekey: '301',
            name: 'Floor-2 - Room-A - UPS',
        });
        expect(resolvePageBindingFromOption(pageOpt.value, maps)).toEqual({
            pagekey: '301',
            name: 'Floor-2 - Room-A - UPS',
        });

        const devOpt = registerDeviceOption(maps, {
            key: '77',
            type: '3',
            src: '10.1.1.1/2&3',
            label: 'PDU-A',
        });
        expect(resolveDevEventBindingFromOption(devOpt.value, maps)).toEqual({
            deveventskey: '77',
            type: '3',
            src: '10.1.1.1/2&3',
        });

        const evOpt = registerEventOption(maps, {
            eventsdevname: 'UPS-1/A&B',
            eventskey: '501',
            name: 'Bus~Overload(%) / Phase-A',
            eventsdevkey: '12',
            src: '10.0.0.2%1',
        });
        expect(resolveEventBindingFromOption(evOpt.value, maps)).toEqual({
            eventsdevname: 'UPS-1/A&B',
            eventskey: '501',
            name: 'Bus~Overload(%) / Phase-A',
            eventsdevkey: '12',
            src: '10.0.0.2%1',
        });
    });

    test('seeds structured binding maps from existing shape before async option lists resolve', () => {
        const maps = createInspectorBindingMaps();
        const savedOrder = {
            devkey: '9',
            command: 'SWITCH/ON',
            devname: 'PDU/Row-A',
            desc: 'Outlet-1/On',
            src: '192.168.0.10@1',
        };
        const savedMulti = {
            devkey: '9',
            dev: 'PDU/Row-A',
            name: 'Load~Rate(%)|Total',
            type: '1',
            cmdtype: 'A1',
            src: '192.168.0.10@1',
        };
        seedInspectorBindingMapsFromShape(maps, {
            clickEvnt: [savedOrder],
            moduleJson: {
                attrs: {
                    dataKey: [savedMulti],
                },
            },
        });

        expect(resolveOrderBindingFromOption(encodeOrderOptionValue(savedOrder), maps)).toEqual(savedOrder);
        expect(resolveMultiParamBindingFromOption(encodeMultiParamOptionValue(savedMulti), maps, '')).toEqual({
            ...savedMulti,
            sourceHost: '',
        });

        const singleMaps = createInspectorBindingMaps();
        const savedSingle = {
            key: '5',
            name: 'Temp~Top|1',
            type: '1',
            cmdtype: 'A1',
            src: '1',
        };
        seedInspectorBindingMapsFromShape(singleMaps, {
            moduleJson: {
                attrs: { dataKey: [savedSingle] },
            },
        });
        expect(resolveSingleParamBindingFromOption(
            encodeDeviceOptionValue(savedSingle),
            encodeSingleParamOptionValue(savedSingle),
            singleMaps,
            ''
        )).toEqual({ ...savedSingle, sourceHost: '' });
    });
});
