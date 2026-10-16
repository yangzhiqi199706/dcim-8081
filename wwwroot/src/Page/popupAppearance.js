import './PopupAppearance.css';

export const normalizePopupColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : '';

export const popupPalette = value => {
    const background = normalizePopupColor(value);
    if (!background) return null;
    const rgb = [1, 3, 5].map(offset => parseInt(background.slice(offset, offset + 2), 16));
    const linear = rgb.map(channel => channel / 255).map(channel => channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
    const light = linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722 > .179;
    const blend = (target, amount) => '#' + rgb.map(channel => Math.round(channel + (target - channel) * amount).toString(16).padStart(2, '0')).join('');
    return { background, surface: blend(light ? 255 : 0, .08), header: blend(light ? 255 : 0, .16), border: blend(light ? 0 : 255, .3),
        text: light ? '#000000' : '#ffffff', muted: light ? '#182332' : '#e1eaf5',
        accent: light ? '#005173' : '#6ee7ff', success: light ? '#005223' : '#6dffb0',
        danger: light ? '#87001c' : '#ffb4bc', warning: light ? '#603000' : '#ffe1a3',
        scheme: light ? 'light' : 'dark' };
};

export const popupAppearanceProps = value => {
    const palette = popupPalette(value);
    return palette ? { className: 'popup-custom-background', style: Object.fromEntries(Object.entries(palette).map(([key, color]) => ['--popup-' + key, color])) } : { className: '', style: undefined };
};
