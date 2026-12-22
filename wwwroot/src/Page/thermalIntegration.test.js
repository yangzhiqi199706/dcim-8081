import components from './Data/BasicComponents.json';
import PreviewDeal from './PreviewDeal';
import { createPreparedPreviewModel, selectPreviewSources } from './previewIncrementalRender';
import { getPaletteIcon } from './paletteIcons';

for (const name of ['thermalMap', 'thermalFree']) {
    test(name + ' keeps bindings across JSON and reads only matching realtime commands', () => {
        const item = components.find(entry => entry.moduleJson.children.some(child =>
            child.className === 'thermalMap' && child.attrs.name === name));
        const freeform = name === 'thermalFree';
        expect(getPaletteIcon(item)).toContain(freeform ? 'thermal-free.svg' : 'thermal-map.svg');
        const source = JSON.parse(JSON.stringify({ id: name, moduleJson: item.moduleJson }));
        const attrs = source.moduleJson.attrs;
        expect(Boolean(attrs.temperatureMap.freeform)).toBe(freeform);
        attrs.dataKey = [{ devkey: '84', commandId: '9', cmdtype: '1', name: 'Temp', unit: 'auto', plane: 0, u: 0.5, v: 0.5 }];
        const model = createPreparedPreviewModel([source]);
        expect(selectPreviewSources(model, ['alarm'])).toEqual([]);
        const selected = selectPreviewSources(model, ['realtime']);
        expect(selected).toEqual([source]);
        const row = { DevID: 84, id: 9, CommandType: 1, LastReceiveData: '{"Temp":"26(C)"}', LastReceiveTime: new Date().toISOString() };
        const read = rows => PreviewDeal.PreviewDeal(selected, { data: [] }, { data: rows })[0].moduleJson.attrs.thermalSamples[0];
        expect(read([row]).value).toBe(26);
        expect(read([{ ...row, id: 10 }]).reason).toBeTruthy();
        expect(attrs.thermalSamples).toBeUndefined();
    });
}
