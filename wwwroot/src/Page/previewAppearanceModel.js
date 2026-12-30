// A display-only adapter. Never replace the model used for bindings, events or editing.
const known = color => String(color || '').trim().toUpperCase();
const txt={
 '#EFF7FF':'#142C4A','#A0BDE4':'#405879','#8DA9CD':'#506685',
 '#EEF6FF':'#172F52','#ADC9EE':'#405F86','#AEC8EB':'#456287',
 '#D1E4FF':'#284669','#D8ECFF':'#35587D','#99A9BF':'#687C95',
 '#50DDFF':'#145AC7','#34E5A2':'#047656','#FF485B':'#C3213A','#97A4B8':'#576B82'
};
// Legacy text-only states used bright pastels designed for a navy substrate.
// Never recolor lamp glyphs, assigned badge dots or live alarm rules.
const legacyText={'#43E4BC':'#036E5D','#A2B9D9':'#445F84','#87A5CA':'#466085'};
const signalGlyph=/^[\u25cf\u25cb\u25c9\u25ce\u25a0\u25c6\u2b24\u2022]+$/;
const header={
 '#08143B':'#E9F2FF','#0E2460':'#ECF5FF','#163982':'#DAEBFF',
 '#1A4596':'#E8F3FF','#102C6D':'#F7FBFF','#0B1F52':'#E4EFFF',
 '#2858B0':'#8AB2EA','#3586E8':'#548DE2','#8DF0FF':'#386DD6',
 '#C8F8FF':'#649BEE','#53C7FF':'#84B6FF','#47DCFF':'#296ADD'
};
// The older full-stage SVG includes labels, separators and a decorative grid.
// Recolor its known base palette, never embedded equipment photos or signal gradients.
const backdrop = { ...header, ...txt,
 '#0B2049':'#F6FAFF','#091D43':'#FAFCFF','#122E59':'#E8F1FB','#102C59':'#EAF3FD',
 '#091C41':'#FFFFFF','#0A1B40':'#F8FBFF','#15376A':'#DDEBFE','#122C59':'#E4EFFC',
 '#0B1E43':'#FFFFFF','#0A1936':'#F0F5FC','#1B355B':'#D8E8FA','#C6D9F2':'#36516E',
 '#235186':'#A1BCDE','#204675':'#C7D9F2','#213C63':'#C1D5EF','#214477':'#B4CEEE',
 '#1D3D6B':'#B9CFE8','#265284':'#BFCEDE','#748EB2':'#436188','#FFC267':'#915004',
 '#0A1C41':'#FFFFFF','#050E2B':'#EBF2FB','#0A1A3F':'#E3EFFB','#0A1D42':'#FFFFFF',
 '#09193F':'#F4F8FF','#102B58':'#E3EDFA','#0B3555':'#EDF5FF','#10295B':'#E1EDFE',
 '#123571':'#EAF4FF','#112B56':'#DDEAFB','#214779':'#B7CCE7','#27558B':'#A6C0DF',
 '#BDD5EC':'#304F73','#34E5A2':'#34E5A2','#FF485B':'#FF485B'
};
const nightText={'#192232':'#F0F6FF','#3F516B':'#D5E4F8','#697789':'#C1D3E9','#8894A5':'#B6CCE7','#087ECC':'#67CBFF','#3E5069':'#D8EBFF'};
const nightPanel={'#FFF':'#10274B','#E9EDF4':'#274471','#D5E9FF':'#15376A','#FFFFFF':'#10274B','#F5F7FA':'#132E59','#D7DFE8':'#325782','#E9EEF5':'#223F6A','#D4DCE6':'#365276'};
Object.assign(nightText,{'#536989':'#D2E2FF'});
Object.assign(nightPanel,{'#EDF3FC':'#214572','#F7F9FD':'#152F54','#F1F4FA':'#254365'});
const painted = new WeakMap();
const photoCopies = new WeakMap();
const sceneCopies = new WeakMap();
const darkCopies = new WeakMap();
const chartLabelFields = ['titleColor', 'iconColor', 'dataColor', 'xColor', 'yColor', 'markFontColor'];
const dayChartLabels = new Set(['#D7E7F4', '#DDECF9', '#F3FBFF', '#C1D7E7', '#E6F2FF', '#BDD4EC', '#FFFFFF', '#FFF', '#999999']);
const nightChartLabels = new Set(['#000000', '#000', '#192232', '#3F516B', '#233F66', '#365276']);
const stockKpiColors = new Set(['#50DDFF', '#EAF7FF', '#E4FFF7', '#EEF5FF', '#FFF5E0', '#FFE8EC']);

function useDayKpiColor(card, attrs) {
    const color = known(card.valueColor);
    if (!color) return true;
    if (!stockKpiColors.has(color)) return false;
    // A live rule or an offline notice may deliberately reuse a stock color.
    const matches = rule => rule && known(rule.statusSelectColor || rule.color) === color;
    return !matches(attrs.connectionStyle)
        && !(Array.isArray(attrs.where) && attrs.where.some(matches))
        && !(Array.isArray(card.thresholds) && card.thresholds.some(matches));
}

// Theme only stock captions. Keep series, thresholds and user-defined colors intact.
function paintChartNode(node, dark) {
    const attrs = node.attrs;
    if (attrs.cat === 'waterBall') return node;
    const palette = dark ? nightChartLabels : dayChartLabels;
    const patch = {};
    chartLabelFields.forEach(field => {
        if (palette.has(known(attrs[field]))) patch[field] = dark ? '#D7E7F4' : '#233F66';
    });
    if (!dark && known(attrs.splitColor) === '#617587') patch.splitColor = '#B6C8DE';
    return Object.keys(patch).length ? { ...node, attrs: { ...attrs, ...patch } } : node;
}
const panels = {
    '#122F63': ['#E6F1FF', '#B7CFEE'],
    '#10295A': ['#E6F1FF', '#B7CFEE'],
    '#0A1B42': ['#FFFFFF', '#CDDBF0'],
    '#0B1F44': ['#F4F8FF', '#D8E3F4'],
    '#50DDFF': ['#226ADA', '#226ADA'],
    '#102957': ['#FFFFFF', '#B9D0ED'],
    '#105084': ['#1C63D5', '#1C63D5']
};

function svgPanel(url, kind) {
    if (!url || typeof url !== 'string' || !url.startsWith('data:image/svg+xml;base64,')) return url;
    try {
        const svg = atob(url.split(',')[1]);
        if (kind === 'backdrop' || kind === 'nightPanel') {
            if (kind === 'backdrop' && !(/<radialGradient\s+id="bg"/.test(svg) && /#050E2B/i.test(svg))) return url;
            const palette = kind === 'backdrop' ? backdrop : nightPanel;
            const result = svg.replace(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g, name => palette[known(name)] || name);
            return svg === result ? url : 'data:image/svg+xml;base64,' + btoa(result);
        }
        // Preserve indicator gradients, including the overlay for disconnected devices.
        const themed = kind === '\u9875\u7709\u80cc\u666f'
            ? svg.replace(/#[0-9a-fA-F]{6}/g, name => header[known(name)] || name)
            : svg.replace(/<rect\b[^>]*>/gi, r => r
                .replace(/fill="(#(?:0B1F44|0A1C41|0B2049|091D43|122E59|102C59))"/ig, (_, code) => 'fill="' + (backdrop[known(code)] || '#F4F8FF') + '"')
                .replace('fill="#00714d" fill-opacity=".24" stroke="#20ed9c" stroke-opacity=".38"', 'fill="#DDF6ED" stroke="#B6E6D6"')
                .replace('fill="#445973" fill-opacity=".24" stroke="#9bacc1" stroke-opacity=".38"', 'fill="#E6EBF2" stroke="#C8D2E1"'));
        return themed === svg ? url : 'data:image/svg+xml;base64,' + btoa(themed);
    } catch (_) { return url; }
}

export function paintPreview(raw, light, dark = false, photo = false, sceneNight = false) {
    if (!raw || !raw.moduleJson) return raw;
    if (!light && !dark) {
        const attrs = raw.moduleJson.attrs;
        const micro = attrs && attrs.microModule3D;
        if (!sceneNight || !micro || !micro.appearance || micro.appearance.background !== 'light') return raw;
        if (!sceneCopies.has(raw)) {
            const config = { ...micro, appearance:{ ...micro.appearance, background:'darkBlue' } };
            sceneCopies.set(raw, { ...raw, moduleJson:{ ...raw.moduleJson, attrs:{ ...attrs, microModule3D:config } } });
        }
        return sceneCopies.get(raw);
    }
    const cache = dark ? darkCopies : photo ? photoCopies : painted;
    if (cache.has(raw)) return cache.get(raw);
    const mod = raw.moduleJson;
    if (!Array.isArray(mod.children) || !mod.attrs) return raw;
    const button = mod.children.find(c => c.attrs && c.attrs.name === 'buttonRect');
    const kind = mod.moduleName;
    const children = mod.children.map(node => {
        const a = node.attrs;
        if (!a) return node;
        if (!photo && (node.className === 'Echart' || node.className === 'pueHtml')) return paintChartNode(node, dark);
        const color = known(a.fill);
        const stateText = node.className === 'Text' && a.name === 'complexTextValue';
        if (stateText && signalGlyph.test(String(a.text || '').trim())) return node;
        let next;
        if (dark) {
            if (node.className === 'Text' && nightText[color]) next = { ...a, fill:nightText[color] };
            if (node.className === 'Text' && a.name === 'complexTextValue' && color === '#108B59' &&
                !mod.attrs.statusBadgeRuntime && !(mod.attrs.statusBadge && mod.attrs.statusBadge.enabled)) {
                next = { ...a, fill:'#50E6AB' };
            }
            if (node.className === 'Rect' && nightPanel[color] && !(mod.attrs.where || []).length && !(mod.attrs.dataKey || []).length) {
                next = { ...a, fill:nightPanel[color], stroke:'#365276' };
            }
            if (node.className === 'Image' && ['\u5706\u89d2\u5e95\u677f','\u673a\u623f\u5e95\u56fe'].includes(kind)) {
                const image = svgPanel(a.image, 'nightPanel');
                if (image !== a.image) next = { ...a, image };
            }
        } else if (node.className === 'Image' && kind === '\u56fe\u7247' && a.width >= 1000 && a.height >= 500) {
            const image = svgPanel(a.image, 'backdrop');
            if (image !== a.image) next = { ...a, image };
        } else if (stateText && ['#FF485B','#FF647D','#FF7282'].includes(color)) {
            // Preserve the exact configured alarm paint. The thin edge only aids
            // legibility on light panels, and never replaces a custom outline.
            if (!a.stroke) next = { ...a, stroke:'#AE233D', strokeWidth:0.8, fillAfterStrokeEnabled:true };
        } else if (node.className === 'Text' && (txt[color] || (stateText && legacyText[color]))) {
            let fill = txt[color] || legacyText[color];
            if (button && a.name === 'buttonText' && panels[known(button.attrs.fill)]) {
                fill = known(button.attrs.fill) === '#105084' ? '#FFFFFF' : '#24528B';
            }
            next = { ...a, fill };
            if (photo && !button && a.name === 'description' && !a.stroke) {
                next = { ...next, stroke:'#F6FAFF', strokeWidth:2.5, fillAfterStrokeEnabled:true };
            }
        } else if (node.className === 'Rect' && panels[color] && !(mod.attrs.dataKey || []).length && !(mod.attrs.where || []).length) {
            const [fill, stroke] = panels[color];
            next = { ...a, fill, stroke };
        } else if (node.className === 'Image' &&
            ['\u9875\u7709\u80cc\u666f','\u901a\u4fe1\u4e2d\u65ad\u6307\u793a','\u7acb\u4f53\u72b6\u6001\u706f'].includes(kind)) {
            const image = svgPanel(a.image, kind);
            if (image !== a.image) next = { ...a, image };
        }
        return next ? { ...node, attrs:next } : node;
    });
    const { kpiCard, dataMatrix } = mod.attrs;
    const attrs = { ...mod.attrs };
    if (light) {
        const badgeBases = {'#0A253D':'#E0F6EC','#192B46':'#E7EDF4','#0B2247':'#EEF3FA'};
        ['statusBadge','statusBadgeRuntime'].forEach(name => {
            const badge = attrs[name];
            const bgColor = badge && badgeBases[known(badge.bgColor)];
            if (bgColor) {
                const text = mod.children.find(child => child.attrs && child.attrs.name === 'complexTextValue');
                const fallback = text && text.attrs.fill;
                attrs[name] = { ...badge, bgColor };
                if (fallback && !badge.dotColor) attrs[name].dotColor = fallback;
            }
        });
    }
    const micro = attrs.microModule3D;
    if (micro && micro.appearance && ['light','darkBlue'].includes(micro.appearance.background)) {
        const background = light ? 'light' : 'darkBlue';
        if (micro.appearance.background !== background) {
            attrs.microModule3D = { ...micro, appearance:{ ...micro.appearance, background } };
        }
    }
    if (light && kpiCard && useDayKpiColor(kpiCard, attrs)) {
        attrs.kpiCard = { ...kpiCard, valueColor:'#145ECA' };
    }
    if (light && dataMatrix && Array.isArray(dataMatrix.rows)) {
        attrs.dataMatrix = { ...dataMatrix, headerBg:'#E7F0FF', headerColor:'#264F88',
            bgColor:'#FFFFFF', stripeColor:'#F5F8FD', borderColor:'#D4E0F2',
            textColor:'#155BBD', labelColor:'#233F66',
            rows:dataMatrix.rows.map(row => !Array.isArray(row.cells) ? row : ({
                ...row, cells:row.cells.map(cell => {
                    const color = cell && ({'#50DDFF':'#095EB8','#C8E7FF':'#224D84'})[known(cell.color)];
                    return color ? { ...cell, color } : cell;
                })
            }))
        };
    }
    const out = { ...raw, moduleJson:{ ...mod, attrs, children } };
    cache.set(raw, out);
    return out;
}

export function previewPalette(background, hasScene, policy, system) {
    const requested = policy === 'follow' ? system : policy;
    const original = { light:false, background, reason:'' };
    if (requested === 'original') return original;
    const nativeLight = ['#F2F5F9','#F5F7FA','#FFFFFF'].includes(known(background));
    if (requested === 'night') {
        return nativeLight ? { ...original, dark:true, background:'#081635' } : original;
    }
    if (nativeLight) return { light:true, background, reason:'' };
    if (typeof background === 'string' && /^(?:data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]|[^<>\s]+\.(?:png|jpe?g|webp|gif|svg)(?:[?#].*)?$)/i.test(background.trim())) {
        return { light:true, background, reason:'photo', photo:true };
    }
    if (hasScene && !background) return { light:true, background:'#EEF4FC', reason:'' };
    if (typeof background === 'string' && background.startsWith('techbg:')) {
        try {
            const config = JSON.parse(background.slice(7));
            if (config && typeof config === 'object' && !Array.isArray(config)) {
                const bg = { ...config, startColor:'#F4F8FF', midColor:'#EEF4FC',
                    endColor:'#E2ECF9', gridColor:'#5489CA', gridOpacity:0.042, crosshairEnabled:false };
                return { light:true, background:'techbg:' + JSON.stringify(bg), reason:'' };
            }
        } catch (_) { /* Leave unreadable user backgrounds alone. */ }
    }
    if (['#050C28','#040B38','#0B1948','#0A1B42','#08143B','#050D27'].includes(known(background))) {
        return { light:true, background:'#EEF4FC', reason:'' };
    }
    return { ...original, reason:'image' };
}
