// Older remote servers may not support a list of device IDs. Only narrow a
// main-site request when every alarm consumer on the page is accounted for.
export function previewAlarmScope(shapes, group) {
    if (!group || group.sourceHost || !group.realtimeDeviceIds.length) return {};
    const ids = new Set(group.realtimeDeviceIds.map(String));
    if (ids.size > 500 || Array.from(ids).some(id => !/^[1-9]\d*$/.test(id))) return {};
    for (const shape of shapes) {
        const module = shape.moduleJson;
        const child = module && module.children && module.children[0];
        if (!child || !child.attrs || !module.attrs) return {};
        if (child.className === 'alarmList' || child.className === 'alarmSummaryBar' || child.attrs.cat === 'alarmpie' || child.attrs.name === 'ipImage') return {};
        const bindings = module.attrs.dataKey;
        if (!Array.isArray(bindings) || !bindings.length) return {};
        for (const binding of bindings) {
            if (!binding || binding.eventskey || binding.eventsdevkey || binding.deveventskey) return {};
            if (binding.sourceHost || binding.parkey || binding.paramskey) continue;
            if (!ids.has(String(binding.key || binding.devkey))) return {};
        }
    }
    return { DevId: Array.from(ids).join(',') };
}
