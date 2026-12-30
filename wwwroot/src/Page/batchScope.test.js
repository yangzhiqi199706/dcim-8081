import basic from './Data/BasicComponents.json';
import templates from './Data/ScreenTemplate.json';
import { COMPONENT_PALETTE_NAV_IDS, getCategoryPaletteItems } from './paletteCategories';
import { batchTargets, componentTypeName, groupByComponentType } from './batchScope';
import { createRope } from './leakRope';
import { setLocale } from '../i18n';

const presets = COMPONENT_PALETTE_NAV_IDS.reduce((all, id) =>
    all.concat(getCategoryPaletteItems(id, basic, templates)), []);

test('all visible presets and both rope tools have distinct resolved labels in both locales', () => {
    const shapes = presets.concat([false, true].map(flag => createRope([{x:2,y:4},{x:130,y:45}],'rope',flag)));
    expect(groupByComponentType(shapes).size).toBe(shapes.length);
    try {
        for (const locale of ['zh-CN','en-US']) {
            setLocale(locale);
            const labels = shapes.map(componentTypeName);
            expect(labels.every(name => name && !name.includes('i18n__'))).toBe(true);
            expect(new Set(labels).size).toBe(shapes.length);
        }
    } finally {
        setLocale('zh-CN');
    }
});

test('scanning a page for peers tolerates incomplete image metadata', () => {
    const child = {className:'Image',attrs:{name:'myImage'}};
    const label = moduleAttr => componentTypeName({moduleJson:{attrs:{moduleAttr},children:[child]}});
    expect(label([null,{attrGroupContent:[null]}])).toBe(label([]));
    expect(label({})).toBe(label([]));
});

test('a filtered patch requires both the original canvas selection and valid editable targets', () => {
    const a = {...presets[0],id:'a',groupId:'g'};
    const b = {...presets[1],id:'b',groupId:'g'};
    const c = {...a,id:'c',draggable:false};
    const d = {...b,id:'d'};
    const all = [a,b,c,d], selected = ['b','c','a'], panel = [a,b,c];
    const resolve = (ids,originals) => batchTargets(all,selected,panel,ids,originals);
    expect(resolve(['a'],[a])).toEqual([a]);
    expect(resolve(['a','b'])).toEqual([a,b]);
    for (const bad of [[],['a','c'],['b','a'],['a','a'],['d']]) expect(resolve(bad)).toBeNull();
    expect(resolve(['a'],[{...a,clickEvnt:['changed']}])).toBeNull();
    expect(batchTargets(all,['a','b','d'],panel,['a'])).toBeNull();
    expect(batchTargets([a,b,{...c,draggable:true},d],selected,panel,['a'])).toBeNull();
    expect(batchTargets([{...b,id:'a'},b,c,d],selected,panel,['a'])).toBeNull();
});
