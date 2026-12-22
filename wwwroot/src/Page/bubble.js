export const bubbleDefaults = {
    skin: 'classic', fontSize: 12, bold: false, fill: '#03dffb', alarmFill: '#ff2626',
    background: '#062b54', border: '#18649a', opacityPercent: 100,
    alarmBackground: '#d92736', alarmBorder: '#ff7373', alarmOpacityPercent: 100,
    borderWidth: 1, radius: 4, tail: 'bottom', tailSize: 5, pulse: false, period: 1.5
};

export const bubbleStyle = attrs => ({
    ...bubbleDefaults, alarmFill: attrs.skin === 'custom' ? '#ffffff' : bubbleDefaults.alarmFill, ...attrs
});

export const isBubble = shape => {
    const m = shape && shape.moduleJson;
    return !!(m && m.children && m.children[0] && m.children[0].className === 'paoHtml');
};

export function updateBubble(shape, patch) {
    if (!isBubble(shape)) return shape;
    const m = shape.moduleJson;
    const [child, ...rest] = m.children;
    const attrs = { ...child.attrs, ...patch };

    return { ...shape, moduleJson: { ...m, children: [{ ...child, attrs }, ...rest] } };
}

export const clean = value => {
    const s = value == null ? '' : String(value).trim();
    return /^(undefined|null)$/i.test(s) ? '' : s;
};

export const eventLabel = binding => {
    const device = clean(binding.eventsdevname || binding.deviceName);
    const name = clean(binding.name);
    const id = clean(binding.eventsdevkey || binding.deveventskey);
    return [device || (id && '#' + id), name || (binding.eventskey && '#' + binding.eventskey)].filter(Boolean).join(' / ');
};

export const bindingId = b => JSON.stringify([clean(b.deveventskey || b.eventsdevkey), clean(b.eventskey), clean(b.src)]);

export function bubbleOptions(devices, events, useSlave, host) {
    const src = (v, fallback) => useSlave && v.SlaveID && v.ServerIP ? v.ServerIP + '@' + v.SlaveID : fallback;
    devices = devices.filter(d => d && typeof d === 'object');
    events = events.filter(e => e && typeof e === 'object');
    const byId = new Map();
    devices.forEach(d => {
        const id = clean(d.id);
        if (!byId.has(id)) byId.set(id, []);
        byId.get(id).push(d);
    });
    const device = devices.filter(d => clean(d.id)).map(d => ({
        deveventskey: clean(d.id), deviceName: clean(d.DeviceName), type: clean(d.LinkMode) || '1',
        src: src(d, '1'), sourceHost: host
    }));
    const event = events.map(e => {
        const id = clean(e.DevId) || clean(e.DevID);
        const group = byId.get(id) || [];
        const d = group.length === 1 ? group[0] : group.find(row => src(row, '') && src(row, '') === src(e, ''));
        return {
            eventsdevname: clean(e.DeviceName) || clean(e.DevName) || clean(d && d.DeviceName) || (id && '#' + id),
            eventskey: clean(e.id), eventsdevkey: id, name: clean(e.AlarmName),
            src: src(e, d ? src(d, '') : ''), sourceHost: host
        };
    }).filter(b => b.eventskey && b.eventsdevkey);
    return { device, event };
}

// PreviewApp already splits responses by sourceHost. Also check slave identities when supplied.
export function bubbleAlarm(bindings, alarms, metricName) {
    if (!Array.isArray(bindings) || !Array.isArray(alarms)) return false;
    return bindings.some(b => b && alarms.some(a => {
        if (!a) return false;
        const event = clean(b.eventskey);
        const device = clean(event ? b.eventsdevkey : b.deveventskey);
        const reported = clean(a.DevId) || clean(a.DevID);
        if (!device || device !== reported) return false;
        const src = clean(b.src);
        if (src.includes('@') && a.SlaveID && src.split('@').pop() !== clean(a.SlaveID)) return false;
        if (src.includes('@') && a.ServerIP && src.split('@')[0] !== clean(a.ServerIP)) return false;
        if (!event) return !!clean(b.deveventskey);
        const actual = clean(a.NotifyModeID);
        // The alarm service uses 0 for alarms without a linked event.
        if (actual && actual !== '0') return actual === event;
        const name = clean(b.name);
        return !!name && (clean(a.AlarmName) || metricName(a.TextMessage, a.TypeName)) === name;
    }));
}
