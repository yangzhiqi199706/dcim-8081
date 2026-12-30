import React, { useState } from 'react';
import { t } from '../i18n';
import { tr } from '../i18n/dictionaries/thermal';
import { PropertySection } from './PropertySection';
import { config, planes, validate } from './thermal/model';
import { configOf } from './BlenderRoom/model';
import {
    BACKGROUND_MODES, ROW_MODES, ROTATE_DIRECTIONS, SIDE_SCREEN_KINDS, HEADER_SCREEN_KINDS,
    COCKPIT_TOP_KINDS, COCKPIT_ALL_SLOT_VALUES, COCKPIT_SLOT_KEYS, COCKPIT_PRESETS,
    createScreenSlotForKind, normalizeAssetOverlayConfig, normalizeEndLogoConfig, isUnknownHigherSchemaVersion,
} from './MicroModule3D/model';
import { LIGHT_STRIP_NORMAL_COLORS, normalizeThermalOverlayConfig } from './MicroModule3D/telemetry';
import { validateMicroModule3DConfig } from './MicroModule3D/validate';

const label = key => t('bulkScene.' + key);
const room = key => t('blenderRoom.' + key);
const micro = key => t('microModule3D.' + key);
const cls = shape => {
    const children = shape && shape.moduleJson && shape.moduleJson.children;
    return children && children[0] && children[0].className;
};
const settings = shape => shape.moduleJson.attrs || {};
const options = (values, fn) => values.map((v, i) => [v, fn(v, i)]);
const choose = (path, title, choices) => ({ path, title, choices });
const toggle = (path, title) => choose(path, title, [[true, label('yes')], [false, label('no')]]);
const number = (path, title, min, max, step = 1) => ({ path, title, min, max, step, type: 'number' });
const text = (path, title, maxLength) => ({ path, title, maxLength, type: 'text' });
const get = (data, path) => path.split('.').reduce((item, part) => item == null ? undefined : item[part], data);

// Paths are declared below. Clone only the edited branch, including any custom fields already stored in it.
function set(data, path, value) {
    const [field, ...rest] = path.split('.');
    return { ...data, [field]: rest.length ? set(data && data[field], rest.join('.'), value) : value };
}

function readSettings(shape) {
    const attrs = settings(shape);
    if (cls(shape) === 'blenderRoom') return configOf(attrs);
    if (cls(shape) === 'thermalMap') {
        const c = config(attrs.temperatureMap);
        const size = shape.moduleJson.children[0].attrs;
        return { ...c, freeform: !!c.freeform, cellWidth: Math.round(size.width * Math.abs(shape.scaleX || 1) / c.cols) };
    }
    const c = attrs.microModule3D;
    const overlay = normalizeAssetOverlayConfig(c.assetOverlay);
    const ends = {};
    ['front', 'rear'].forEach(side => {
        const end = (c.ends && c.ends[side]) || {};
        ends[side] = { ...end, logo: normalizeEndLogoConfig(end.logo) };
    });
    return {
        ...c, ends, thermalOverlay: normalizeThermalOverlayConfig(c.thermalOverlay),
        assetOverlay: { ...overlay, topKind: overlay.showTop ? overlay.topKind : 'none' },
        alarmLightStrip: { enabled: false, normalColor: LIGHT_STRIP_NORMAL_COLORS[0], minLevel: 1,
            pulseAnimation: true, ...c.alarmLightStrip },
        commandControl: { enabled: false, title: '', requireConfirm: true, ...c.commandControl },
        videoMonitor: { enabled: false, title: '', ...c.videoMonitor },
    };
}

function temperatureFields(values) {
    const hotFloor = Math.max(...values.map(c => c.opacity));
    const min = Math.max(...values.map(c => c.min));
    const max = Math.min(...values.map(c => c.max));
    const baseMax = Math.min(...values.map(c => Math.floor(c.min + (c.max - c.min) * 0.2)));
    return [[t(values[0].freeform ? 'thermal.free' : 'thermal.title'), [
        choose('plane', tr('layer'), planes.map((title, index) => [index, title])),
        choose('mode', tr('display'), [['cloud', tr('continuous_map')], ['measured', tr('measured_cells_only')]]),
        !values.some(c => c.outline) && toggle('freeform', t('thermal.free')),
        number('cols', tr('columns'), 1, 240), number('rows', tr('rows'), 1, 160),
        number('cellWidth', tr('cell_width_px'), 1, 8192),
        number('min', tr('min_c'), -200, max - 1), number('max', tr('max_c'), min + 1, 1000),
        toggle('vivid', tr('vivid_colors')), number('opacity', tr('opacity'), 0, 100),
        toggle('emphasizeHeat', tr('highlight_hot_areas_over_background')),
        number('heatOpacity', tr('hot_area_opacity'), hotFloor, 100),
        choose('aisleMode', tr('aisle_simulation'), [
            ['auto', tr('auto_detect_rack_rows')], ['outer', tr('enable_outer_aisles')], ['off', tr('off')],
        ]),
        number('aisleBase', tr('baseline_c'), min, baseMax),
        number('aisleReach', tr('spread_in_cells'), 1, 100),
        number('radius', tr('radius_in_cells'), 1, 100), number('ttl', tr('timeout_s'), 10, 86400),
        toggle('labels', tr('show_readings')), toggle('legend', tr('legend_and_layer_switch')),
    ]]];
}

function roomFields() {
    return [[room('title'), [
        text('title', room('heading'), 48),
        choose('source', room('source'), options(['live', 'demo'], room)),
        choose('tags', room('labels'), options(['alerts', 'points', 'off'], room)),
        toggle('summary', room('summary')),
        choose('background', room('clear'), [['clear', label('yes')], ['night', label('no')]]),
    ]]];
}

function endFields(values, side) {
    const prefix = 'ends.' + side + '.';
    const logo = prefix + 'logo.';
    const fields = [
        toggle(logo + 'enabled', micro('endLogoEnable')),
        choose(logo + 'mode', label('logoMode'), [
            ['text', micro('endLogoModeText')], ['image', micro('endLogoModeImage')],
        ]),
        text(logo + 'text', micro('endLogoModeText'), 60),
        text(logo + 'imageUrl', label('logoPath')),
        { path: logo + 'color', title: micro('endLogoColor'), type: 'color' },
        number(logo + 'widthMm', micro('endLogoWidth'), 120, 1200),
        number(logo + 'heightMm', micro('endLogoHeight'), 60, 500),
    ];
    ['left', 'right', 'header'].forEach(slot => {
        const head = slot === 'header';
        const path = prefix + slot;
        const title = micro(head ? 'slotHeader' : slot === 'left' ? 'slotLeft' : 'slotRight');
        const kinds = head ? HEADER_SCREEN_KINDS : SIDE_SCREEN_KINDS;
        fields.push(choose(path + '.kind', title, options(kinds, k => micro('screen_' + k))));
        if (!values.every(c => get(c, path + '.kind') && get(c, path + '.kind') !== 'none')) return;
        if (head) fields.push(text(path + '.text', micro('headerText')));
        ['widthMm', 'heightMm', 'offsetXMm', 'offsetYMm'].forEach((key, i) => {
            const name = i < 2 ? (i ? 'screenHeightMm' : 'screenWidthMm') : key;
            fields.push(number(path + '.' + key, title + ' · ' + micro(name), i < 2 ? 1 : undefined));
        });
    });
    return [micro(side === 'front' ? 'frontEndLabel' : 'rearEndLabel'), fields];
}

function cockpitFields(values) {
    const fields = [
        toggle('assetOverlay.enabled', micro('assetOverlayEnable')),
        toggle('assetOverlay.defaultHidden', micro('assetOverlayDefaultHidden')),
        choose('assetOverlay.preset', micro('cockpitPresetsLabel'),
            options(Object.keys(COCKPIT_PRESETS), k => micro('cockpitPreset' + k[0].toUpperCase() + k.slice(1)))),
        choose('assetOverlay.topKind', micro('cockpitTopSlot'), options(COCKPIT_TOP_KINDS, k => micro('topKind_' + k))),
        toggle('assetOverlay.showLeft', micro('assetOverlayShowLeft')),
        toggle('assetOverlay.showRight', micro('assetOverlayShowRight')),
    ];
    const choices = options(COCKPIT_ALL_SLOT_VALUES, k => micro('slot_' + k.replace(':', '_')));
    COCKPIT_SLOT_KEYS.forEach(k => {
        const title = micro('pos_' + k);
        fields.push(choose('assetOverlay.slots.' + k, title, choices));
        if (values.every(c => c.assetOverlay.slots[k] === 'dcim:customTelemetry')) {
            fields.push(text('assetOverlay.slotConfigs.' + k + '.title', title + ' · ' + label('customTitle'), 48));
        }
    });
    return [micro('tabAssetOverlay'), fields];
}

function microFields(values) {
    const floor = Math.max(...values.map(c => c.thermalOverlay.minTempC)) + 2;
    const ceiling = Math.min(...values.map(c => c.thermalOverlay.maxTempC)) - 2;
    const colors = ['lightStripColorTechBlue', 'lightStripColorRunGreen', 'lightStripColorIceCyan'];
    return [
        [micro('tabGlobal'), [
            text('name', micro('moduleName')),
            choose('rowMode', micro('rowMode'), options(ROW_MODES, k => micro('rowMode_' + k))),
            number('aisleWidthMm', micro('aisleWidthMm'), 1),
            toggle('appearance.roof', micro('showRoof')), toggle('appearance.trays', micro('showTrays')),
            toggle('appearance.labels', micro('showLabels')),
            choose('appearance.background', micro('backgroundMode'), options(BACKGROUND_MODES, k => micro('bg_' + k))),
        ]],
        [micro('cameraSection'), [
            number('view.azimuthDeg', micro('azimuthDeg'), -180, 180, 'any'),
            number('view.elevationDeg', micro('elevationDeg'), 5, 85, 'any'),
            number('view.zoom', micro('zoomLevel'), 0.5, 3, 'any'),
            toggle('view.autoRotate', micro('autoRotateSwitch')),
            choose('view.direction', micro('rotateDirection'), options(ROTATE_DIRECTIONS, k => micro('dir_' + k))),
            number('view.speedDegPerSec', micro('rotateSpeed'), 1, 30, 'any'),
            number('view.resumeDelayMs', micro('resumeDelayMs'), 0, 60000),
        ]],
        [micro('lightStripSection'), [
            toggle('alarmLightStrip.enabled', micro('lightStripEnable')),
            choose('alarmLightStrip.minLevel', micro('lightStripMinLevel'), options([1, 2, 3, 4, 5], k => micro('alarmLevel_' + k))),
            choose('alarmLightStrip.normalColor', micro('lightStripNormalColor'),
                options(LIGHT_STRIP_NORMAL_COLORS, (_, i) => micro(colors[i]))),
            toggle('alarmLightStrip.pulseAnimation', micro('lightStripPulseToggle')),
        ]],
        [micro('tabThermal'), [
            toggle('thermalOverlay.enabled', micro('thermalEnableDefault')),
            toggle('thermalOverlay.showHeatmap', micro('thermalShowHeatmap')),
            toggle('thermalOverlay.showAirflow', micro('thermalShowAirflow')),
            number('thermalOverlay.minTempC', micro('thermalMinTemp'), 0, Math.min(45, ceiling), 0.1),
            number('thermalOverlay.maxTempC', micro('thermalMaxTemp'), floor, 60, 0.1),
        ]],
        cockpitFields(values),
        [micro('tabCommandControl'), [
            toggle('commandControl.enabled', micro('commandControlEnable')),
            toggle('commandControl.requireConfirm', micro('commandControlRequireConfirm')),
            text('commandControl.title', micro('commandControlTitleLabel'), 80),
        ]],
        [micro('tabVideoMonitor'), [
            toggle('videoMonitor.enabled', micro('videoMonitorEnable')),
            text('videoMonitor.title', micro('videoMonitorTitleLabel'), 80),
        ]],
        endFields(values, 'front'), endFields(values, 'rear'),
    ];
}

function updateScene(shape, path, value) {
    const attrs = settings(shape);
    const mod = shape.moduleJson;
    const write = (field, data, children = mod.children) => ({
        ...shape, moduleJson: { ...mod, attrs: { ...attrs, [field]: data }, children },
    });
    if (cls(shape) === 'blenderRoom') {
        if (path === 'source' && value === 'demo') {
            if (configOf(attrs).model.kind !== 'sample') throw new Error(label('nonSample'));
            if (attrs.dataKey && attrs.dataKey.length) throw new Error(label('keepBindings'));
        }
        return write('blenderRoom', { ...attrs.blenderRoom, [path]: value });
    }
    if (cls(shape) === 'thermalMap') {
        const c = attrs.temperatureMap;
        let children = mod.children;
        let changes = { [path]: value };
        if (path === 'cellWidth') {
            const size = children[0].attrs;
            const sy = Math.abs(shape.scaleY || 1);
            const w = Math.round(size.width * Math.abs(shape.scaleX || 1));
            const legend = config(c).legend && size.width >= 148 && size.height >= 64;
            const h = Math.max(1, Math.round(size.height * sy) - (legend ? 26 * sy : 0));
            const grid = config({ cols: Math.round(w / value), rows: Math.round(h / value) });
            changes = { cols: grid.cols, rows: grid.rows };
        }
        if (path === 'freeform') {
            if (c && c.outline) throw new Error(label('invalid'));
            children = children.map((child, i) => i ? child : {
                ...child, attrs: { ...child.attrs, name: value ? 'thermalFree' : 'thermalMap' },
            });
        }
        const next = { ...c, ...changes };
        const error = validate(attrs.dataKey || [], config(next));
        if (error) throw new Error(error);
        return write('temperatureMap', next, children);
    }
    const c = attrs.microModule3D;
    let next = set(c, path, value);
    if (path === 'assetOverlay.preset') {
        const preset = COCKPIT_PRESETS[value];
        next = { ...c, assetOverlay: { ...c.assetOverlay, ...preset, enabled: true, slots: { ...preset.slots } } };
    } else if (path === 'assetOverlay.topKind') {
        next.assetOverlay.showTop = value !== 'none';
    } else if (path.startsWith('ends.') && path.endsWith('.kind')) {
        const key = path.slice(0, -5);
        const slot = get(c, key);
        if (slot && slot.kind === value) return shape;
        const defaults = createScreenSlotForKind(key.split('.')[2], value, {
            moduleName: c.name, aisleWidthMm: c.aisleWidthMm, previousSlot: slot,
        });
        // Apply the selected screen size but preserve the individual device link and position.
        const screen = { ...defaults, ...slot, kind: value };
        if (defaults.widthMm) {
            screen.widthMm = defaults.widthMm;
            screen.heightMm = defaults.heightMm;
        }
        next = set(c, key, screen);
    }
    const check = validateMicroModule3DConfig(next);
    if (check.readOnly || !check.valid) throw new Error(check.errors[0] && check.errors[0].message);
    return write('microModule3D', next);
}

function Field({ field, values, submit }) {
    const { title, path, type, choices, min, max, step, maxLength } = field;
    const first = get(values[0], path);
    const mixed = values.some(v => get(v, path) !== first);
    const preset = path === 'assetOverlay.preset';
    const placeholder = t('designer.batchAttributes.mixedValue');
    const display = mixed || first == null ? '' : String(first);
    const hiddenImage = path.endsWith('.imageUrl') && display.startsWith('data:');
    const clear = type === 'text' && (mixed || hiddenImage) && path !== 'name' && !path.endsWith('.header.text');
    const controlProps = { 'aria-label': title, 'data-scene-field': path };
    const blur = e => {
        const input = e.currentTarget;
        const value = input.value;
        const reset = hiddenImage ? '' : display;
        if (value === reset || (type === 'number' && value === '')) {
            input.value = reset;
            return;
        }
        if (!submit(field, type === 'number' ? Number(value) : value)) input.value = reset;
    };
    const stacked = title.length > 10;
    return <div className="attrBox" style={stacked ? { gridTemplateColumns: 'minmax(0, 1fr)', gap: 3 } : undefined}>
        <label title={title}>{title}</label>
        {choices ? <select {...controlProps} value={display} onChange={e => {
            const item = choices.find(([v]) => String(v) === e.target.value);
            if (item) submit(field, item[0]);
        }}>
            {!display && <option value="" disabled>{preset ? micro('cockpitPresetsLabel') : placeholder}</option>}
            {choices.map(([v, name]) => <option key={String(v)} value={String(v)}>{name}</option>)}
        </select> : <input {...controlProps} type={type} key={hiddenImage ? 'inline' : display}
            min={min} max={max} step={step} maxLength={maxLength}
            defaultValue={hiddenImage ? '' : type === 'color' && mixed ? first : display}
            placeholder={mixed ? placeholder : hiddenImage ? micro('endLogoModeImage') : ''}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            onBlur={type === 'color' ? undefined : blur}
            onChange={type === 'color' ? e => submit(field, e.target.value) : undefined}
        />}
        {clear && <button type="button" style={{ gridColumn: stacked ? 1 : 2 }}
            aria-label={micro('endLogoClearBtn') + ' ' + title} onClick={() => submit(field, '')}>
            {micro('endLogoClearBtn')}
        </button>}
        {mixed && type === 'color' && <small style={{ gridColumn: stacked ? 1 : 2 }}>{placeholder}</small>}
    </div>;
}

function Settings({ shapes, onPatch, fields }) {
    const [error, setError] = useState('');
    const values = shapes.map(readSettings);
    const submit = (field, value) => {
        const { path, type, min, max, step } = field;
        if (path.endsWith('.imageUrl') && value && /^(?:\/\/|[a-z][a-z0-9+.-]*:)|\\/i.test(value.trim())) {
            setError(label('localImage'));
            return false;
        }
        if (type === 'number' && (!Number.isFinite(value) || value < min || value > max ||
            (step === 1 && !Number.isInteger(value)) || (step === 0.1 && !Number.isInteger(value * 10)))) {
            setError(label('invalid'));
            return false;
        }
        // Reject the entire edit before publishing if any selected scene cannot take it.
        const affected = shapes.filter((s, i) => get(values[i], path) !== value);
        const prepared = new Map();
        for (const shape of affected) {
            try {
                prepared.set(shape, updateScene(shape, path, value));
            } catch (err) {
                setError(label('stopped').replace('{id}', shape.id) + ' ' + (err.message || ''));
                return false;
            }
        }
        setError('');
        if (!affected.length) return true;
        if (['commandControl.enabled', 'commandControl.requireConfirm'].includes(path)) {
            const targets = affected.slice(0, 10).map(s => settings(s).microModule3D.name + ' · #' + s.id);
            if (affected.length > targets.length) targets.push('…');
            if (!window.confirm([
                label('confirm').replace('{count}', String(affected.length)),
                field.title + ' → ' + label(value ? 'yes' : 'no'), ...targets,
            ].join('\n'))) return false;
        }
        const ids = new Set(affected.map(s => s.id));
        onPatch(shape => !ids.has(shape.id) || shape.draggable === false || cls(shape) !== cls(shapes[0])
            ? shape : prepared.get(shape) || updateScene(shape, path, value));
        return true;
    };
    return <>
        <div style={{ color: 'var(--inspector-muted)', fontSize: 12, lineHeight: 1.6, margin: '8px 0' }}>
            {label(cls(shapes[0]) === 'thermalMap' ? 'mapHint' : 'sameModel')}
        </div>
        {error && <div role="alert" style={{ position: 'sticky', top: 0, zIndex: 2, padding: 8,
            background: 'var(--designer-surface)', color: '#fca5a5' }}>{error}</div>}
        {fields(values).map(([title, group]) => <PropertySection title={title} key={title}>
            {group.filter(Boolean).map(f => <Field key={f.path} field={f} values={values} submit={submit} />)}
        </PropertySection>)}
    </>;
}

const sceneEditors = { thermalMap: temperatureFields, blenderRoom: roomFields, microModule3D: microFields };

export default function BatchSceneSettings({ shapes: selection, onPatch }) {
    const shapes = (selection || []).filter(s => s && s.draggable !== false);
    if (!shapes.length) return null;
    const kind = cls(shapes[0]);
    const fields = sceneEditors[kind];
    if (!Object.prototype.hasOwnProperty.call(sceneEditors, kind) || !shapes.every(s => cls(s) === kind)) return null;
    if (kind === 'microModule3D') {
        const invalid = shapes.find(s => !settings(s).microModule3D || isUnknownHigherSchemaVersion(settings(s).microModule3D));
        if (invalid) return <div role="alert">{label('stopped').replace('{id}', invalid.id)}</div>;
    }
    return <Settings key={JSON.stringify(shapes.map(s => s.id))} shapes={shapes} fields={fields} onPatch={onPatch} />;
}
