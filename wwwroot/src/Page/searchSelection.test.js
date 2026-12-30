import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { t } from '../i18n';
import DesignerAssistDialog from './DesignerAssistDialog';
import { getSafeMatches } from './searchSelection';

jest.mock('./PointBindPicker', () => ({}));
jest.mock('antd', () => {
    const React = require('react');
    return {
        theme: {},
        ConfigProvider: ({ children }) => children,
        Modal: ({ children }) => children,
        Input: React.forwardRef(({ value, onChange, onPressEnter }, ref) =>
            <input ref={ref} value={value} onChange={onChange} onKeyDown={e => e.key === 'Enter' && onPressEnter()} />),
        Button: ({ disabled, onClick, children }) => <button disabled={disabled} onClick={onClick}>{children}</button>
    };
});

const shape = (id, groupId, draggable = true) => ({
    id, groupId, draggable,
    moduleJson: { children: [{ className: 'leakRope', attrs: {} }] }
});

test('keeps canvas order and complete groups, counts skipped members rather than groups', () => {
    const images = [
        shape('b', 'ok'), shape('x', 'part'), shape('a'), shape('p', 'part'),
        shape('q', 'locked'), shape('c', 'ok'), shape('r', 'locked', false),
        shape('s', null, false), shape('other', 'part')
    ];
    expect(getSafeMatches(images, ['a', 'a', 'b', 'c', 'q', 'r', 'p', 'x', 's', 'missing']))
        .toEqual({ ids: ['b', 'a', 'c'], locked: 2, partial: 3 });
    expect(getSafeMatches(images, ['q'])).toEqual({ ids: [], locked: 0, partial: 1 });
});

test('skips missing, ambiguous and malformed nodes without exposing the rest of their groups', () => {
    const images = [
        null, shape(null), shape(' '), shape('duplicate', 'g'), shape('duplicate'),
        shape('valid', 'g'), { id: 'legacy', groupId: 'h' }, shape('member', 'h'), shape('z')
    ];
    expect(getSafeMatches(images, [null, ' ', 'duplicate', 'valid', 'member', 'legacy', 'z']))
        .toEqual({ ids: ['z'], locked: 0, partial: 2 });
    expect(getSafeMatches(images, [])).toEqual({ ids: [], locked: 0, partial: 0 });
});

test('search can select all eligible hits beyond the first 60 and still locate one hit', () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const div = document.createElement('div');
    const root = createRoot(div);
    const locate = jest.fn(), selectMatches = jest.fn();
    const targets = Array.from({ length: 65 }, (_, i) => shape('t' + i));
    const images = targets.concat([shape('locked', null, false), shape('part', 'g'), shape('other', 'g')]);
    images.forEach(s => { s.moduleName = s.id === 'other' ? 'Other' : 'West'; });
    const button = () => div.querySelector('.vi-search-summary button');
    try {
        act(() => root.render(<DesignerAssistDialog context={{ kind: 'search' }} images={images}
            label={() => 'Floor 2'} locate={locate} selectMatches={selectMatches} />));
        const input = div.querySelector('input');
        const type = value => { input.value = value; act(() => Simulate.change(input)); };
        type('   ');
        expect(button()).toBeNull();
        type('floor  WEST ' + t('rope.title'));
        expect(div.querySelectorAll('.vi-results strong')).toHaveLength(60);
        expect(button().textContent).toContain('65');
        const skipped = div.querySelector('.vi-search-skipped').textContent;
        expect(skipped).toContain(t('searchSelection.locked').replace('{n}', '1'));
        expect(skipped).toContain(t('searchSelection.partial').replace('{n}', '1'));
        act(() => Simulate.click(button()));
        expect(selectMatches).toHaveBeenCalledWith(targets.map(s => s.id));
        act(() => Simulate.keyDown(input, { key: 'Enter' }));
        expect(locate).toHaveBeenCalledWith('t0');
        act(() => Simulate.click(div.querySelectorAll('.vi-results button')[1]));
        expect(locate).toHaveBeenCalledWith('t1');
        type('locked');
        expect(button().disabled).toBe(true);
        type('nothing-matches');
        expect(button().disabled).toBe(true);
    } finally {
        act(() => root.unmount());
        delete global.IS_REACT_ACT_ENVIRONMENT;
    }
});
