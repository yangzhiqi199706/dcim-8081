import { popupAppearanceProps, popupPalette } from './popupAppearance';

test('legacy and invalid colors use the existing popup theme without custom styles', () => {
    [undefined, null, '', '#fff', 'red', '#123456;background:red', {}, 123].forEach(value => {
        expect(popupAppearanceProps(value)).toEqual({ className: '', style: undefined });
    });
});

test('custom palettes keep exact backgrounds and choose readable text for light and dark cards', () => {
    expect(popupPalette('#f5eddb')).toMatchObject({ background: '#f5eddb', text: '#000000', scheme: 'light' });
    expect(popupPalette('#245640')).toMatchObject({ background: '#245640', text: '#ffffff', scheme: 'dark' });
    expect(popupAppearanceProps('#ABCDEF').style['--popup-background']).toBe('#ABCDEF');
    expect(popupAppearanceProps('#245640').style['--popup-text']).toBe('#ffffff');
});
