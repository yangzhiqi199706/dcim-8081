// Structured option encoders, metadata maps, and collision-safe resolvers for ElementAttr bindings.

export const createInspectorBindingMaps = () => ({
    device: new Map(),
    singleParam: new Map(),
    multiParam: new Map(),
    customMultiParam: new Map(),
    order: new Map(),
    page: new Map(),
    event: new Map(),
});

const toStr = (val) => (val === undefined || val === null ? '' : String(val));

const registerUniqueOptionValue = (map, baseValue, meta, isSameMeta) => {
    const candidate = toStr(baseValue);
    if (!map.has(candidate)) {
        map.set(candidate, meta);
        return candidate;
    }
    const existing = map.get(candidate);
    if (isSameMeta && isSameMeta(existing, meta)) {
        return candidate;
    }
    let idx = 2;
    while (map.has(`${candidate}@@${idx}`)) {
        const current = map.get(`${candidate}@@${idx}`);
        if (isSameMeta && isSameMeta(current, meta)) {
            return `${candidate}@@${idx}`;
        }
        idx += 1;
    }
    const uniqueKey = `${candidate}@@${idx}`;
    map.set(uniqueKey, meta);
    return uniqueKey;
};

export const encodeDeviceOptionValue = ({ key, type, src }) => (
    `${toStr(key)}&${toStr(type)}/${toStr(src)}`
);

export const encodeSingleParamOptionValue = ({ name, type, cmdtype, src }) => (
    `${toStr(name)}~${toStr(type)}%${toStr(cmdtype)}|${toStr(src)}`
);

export const encodeMultiParamOptionValue = ({ devkey, dev, name, type, cmdtype, src }) => (
    `${toStr(devkey)}&${toStr(dev)}/${toStr(name)}~${toStr(type)}%${toStr(cmdtype)}|${toStr(src)}`
);

export const encodeCustomMultiParamOptionValue = ({ paramskey, name }) => (
    `${toStr(paramskey)}&${toStr(name)}`
);

export const encodeOrderOptionValue = ({ devkey, command, devname, desc, src }) => (
    `${toStr(devkey)}/${toStr(command)}/${toStr(devname)}/${toStr(desc)}/${toStr(src)}`
);

export const encodePageOptionValue = ({ pagekey, name }) => (
    `${toStr(pagekey)}-${toStr(name)}`
);

export const encodeEventOptionValue = ({ eventsdevname, eventskey, name, eventsdevkey, src }) => (
    `${toStr(eventsdevname)}&${toStr(eventskey)}/${toStr(name)}~${toStr(eventsdevkey)}%${toStr(src)}`
);

export const registerDeviceOption = (maps, meta, extra = {}) => {
    const clean = {
        key: toStr(meta.key),
        type: toStr(meta.type),
        src: toStr(meta.src),
        label: toStr(meta.label),
    };
    const baseValue = encodeDeviceOptionValue(clean);
    const value = maps && maps.device
        ? registerUniqueOptionValue(
            maps.device,
            baseValue,
            clean,
            (a, b) => a.key === b.key && a.type === b.type && a.src === b.src
        )
        : baseValue;
    return {
        value,
        label: clean.label,
        meta: clean,
        ...extra,
    };
};

export const registerSingleParamOption = (maps, meta) => {
    const clean = {
        key: toStr(meta.key),
        name: toStr(meta.name),
        type: toStr(meta.type),
        cmdtype: toStr(meta.cmdtype),
        src: toStr(meta.src),
    };
    const baseValue = encodeSingleParamOptionValue(clean);
    const value = maps && maps.singleParam
        ? registerUniqueOptionValue(
            maps.singleParam,
            baseValue,
            clean,
            (a, b) => a.name === b.name && a.type === b.type && a.cmdtype === b.cmdtype && a.src === b.src
        )
        : baseValue;
    return {
        value,
        label: clean.name,
        meta: clean,
    };
};

export const registerMultiParamOption = (maps, meta) => {
    const clean = {
        devkey: toStr(meta.devkey),
        dev: toStr(meta.dev),
        name: toStr(meta.name),
        type: toStr(meta.type),
        cmdtype: toStr(meta.cmdtype),
        src: toStr(meta.src),
    };
    const baseValue = encodeMultiParamOptionValue(clean);
    const value = maps && maps.multiParam
        ? registerUniqueOptionValue(
            maps.multiParam,
            baseValue,
            clean,
            (a, b) => (
                a.devkey === b.devkey
                && a.dev === b.dev
                && a.name === b.name
                && a.type === b.type
                && a.cmdtype === b.cmdtype
                && a.src === b.src
            )
        )
        : baseValue;
    return {
        devId: clean.devkey,
        label: `${clean.dev}/${clean.name}`,
        value,
        meta: clean,
    };
};

export const registerCustomMultiParamOption = (maps, meta) => {
    const clean = {
        paramskey: toStr(meta.paramskey),
        name: toStr(meta.name),
    };
    const baseValue = encodeCustomMultiParamOptionValue(clean);
    const value = maps && maps.customMultiParam
        ? registerUniqueOptionValue(
            maps.customMultiParam,
            baseValue,
            clean,
            (a, b) => a.paramskey === b.paramskey && a.name === b.name
        )
        : baseValue;
    return {
        label: clean.name,
        value,
        meta: clean,
    };
};

export const registerOrderOption = (maps, meta) => {
    const clean = {
        devkey: toStr(meta.devkey),
        command: toStr(meta.command),
        devname: toStr(meta.devname),
        desc: toStr(meta.desc),
        src: toStr(meta.src),
    };
    const baseValue = encodeOrderOptionValue(clean);
    const value = maps && maps.order
        ? registerUniqueOptionValue(
            maps.order,
            baseValue,
            clean,
            (a, b) => (
                a.devkey === b.devkey
                && a.command === b.command
                && a.devname === b.devname
                && a.desc === b.desc
                && a.src === b.src
            )
        )
        : baseValue;
    return {
        value,
        label: `${clean.devname}/${clean.desc}`,
        meta: clean,
    };
};

export const registerPageOption = (maps, meta) => {
    const clean = {
        pagekey: toStr(meta.pagekey),
        name: toStr(meta.name),
    };
    const baseValue = encodePageOptionValue(clean);
    const value = maps && maps.page
        ? registerUniqueOptionValue(
            maps.page,
            baseValue,
            clean,
            (a, b) => a.pagekey === b.pagekey && a.name === b.name
        )
        : baseValue;
    return {
        value,
        label: clean.name,
        meta: clean,
    };
};

export const registerEventOption = (maps, meta) => {
    const clean = {
        eventsdevname: toStr(meta.eventsdevname),
        eventskey: toStr(meta.eventskey),
        name: toStr(meta.name),
        eventsdevkey: toStr(meta.eventsdevkey),
        src: toStr(meta.src),
    };
    const baseValue = encodeEventOptionValue(clean);
    const value = maps && maps.event
        ? registerUniqueOptionValue(
            maps.event,
            baseValue,
            clean,
            (a, b) => (
                a.eventsdevname === b.eventsdevname
                && a.eventskey === b.eventskey
                && a.name === b.name
                && a.eventsdevkey === b.eventsdevkey
                && a.src === b.src
            )
        )
        : baseValue;
    return {
        label: `${clean.eventsdevname}/${clean.name}`,
        value,
        meta: clean,
    };
};

export const seedInspectorBindingMapsFromShape = (maps, dragShape) => {
    if (!maps || !dragShape || typeof dragShape !== 'object') return;
    const shapeAttr = dragShape.moduleJson && typeof dragShape.moduleJson === 'object'
        ? dragShape.moduleJson
        : {};
    const safeDataKeys = Array.isArray(shapeAttr.attrs && shapeAttr.attrs.dataKey)
        ? shapeAttr.attrs.dataKey.filter((item) => item && typeof item === 'object')
        : [];
    safeDataKeys.forEach((entry) => {
        if (Object.prototype.hasOwnProperty.call(entry, 'key')) {
            const devVal = encodeDeviceOptionValue(entry);
            if (!maps.device.has(devVal)) {
                maps.device.set(devVal, {
                    key: toStr(entry.key),
                    type: toStr(entry.type),
                    src: toStr(entry.src),
                    label: toStr(entry.devName || entry.dev || entry.key),
                });
            }
            if (Object.prototype.hasOwnProperty.call(entry, 'name')) {
                const paramVal = encodeSingleParamOptionValue(entry);
                if (!maps.singleParam.has(paramVal)) {
                    maps.singleParam.set(paramVal, {
                        key: toStr(entry.key),
                        name: toStr(entry.name),
                        type: toStr(entry.type),
                        cmdtype: toStr(entry.cmdtype),
                        src: toStr(entry.src),
                    });
                }
            }
        }
        if (Object.prototype.hasOwnProperty.call(entry, 'devkey')) {
            const multiVal = encodeMultiParamOptionValue(entry);
            if (!maps.multiParam.has(multiVal)) {
                maps.multiParam.set(multiVal, {
                    devkey: toStr(entry.devkey),
                    dev: toStr(entry.dev),
                    name: toStr(entry.name),
                    type: toStr(entry.type),
                    cmdtype: toStr(entry.cmdtype),
                    src: toStr(entry.src),
                });
            }
        }
        if (Object.prototype.hasOwnProperty.call(entry, 'paramskey')) {
            const cusVal = encodeCustomMultiParamOptionValue(entry);
            if (!maps.customMultiParam.has(cusVal)) {
                maps.customMultiParam.set(cusVal, {
                    paramskey: toStr(entry.paramskey),
                    name: toStr(entry.name),
                });
            }
        }
        if (Object.prototype.hasOwnProperty.call(entry, 'pagekey')) {
            const pageVal = encodePageOptionValue(entry);
            if (!maps.page.has(pageVal)) {
                maps.page.set(pageVal, {
                    pagekey: toStr(entry.pagekey),
                    name: toStr(entry.name),
                });
            }
        }
        if (Object.prototype.hasOwnProperty.call(entry, 'eventskey')) {
            const eventVal = encodeEventOptionValue(entry);
            if (!maps.event.has(eventVal)) {
                maps.event.set(eventVal, {
                    eventsdevname: toStr(entry.eventsdevname),
                    eventskey: toStr(entry.eventskey),
                    name: toStr(entry.name),
                    eventsdevkey: toStr(entry.eventsdevkey),
                    src: toStr(entry.src),
                });
            }
        }
        if (Object.prototype.hasOwnProperty.call(entry, 'deveventskey')) {
            const devEvVal = encodeDeviceOptionValue({
                key: entry.deveventskey,
                type: entry.type,
                src: entry.src,
            });
            if (!maps.device.has(devEvVal)) {
                maps.device.set(devEvVal, {
                    key: toStr(entry.deveventskey),
                    type: toStr(entry.type),
                    src: toStr(entry.src),
                    label: toStr(entry.deveventskey),
                });
            }
        }
    });

    const clickEvnt = Array.isArray(dragShape.clickEvnt) ? dragShape.clickEvnt : [];
    clickEvnt.forEach((entry) => {
        if (entry && typeof entry === 'object' && Object.prototype.hasOwnProperty.call(entry, 'devkey')) {
            const orderVal = encodeOrderOptionValue(entry);
            if (!maps.order.has(orderVal)) {
                maps.order.set(orderVal, {
                    devkey: toStr(entry.devkey),
                    command: toStr(entry.command),
                    devname: toStr(entry.devname),
                    desc: toStr(entry.desc),
                    src: toStr(entry.src),
                });
            }
        }
    });
};

export const resolveDeviceBindingFromOption = (optionValue, maps, sourceHost = '') => {
    const raw = toStr(optionValue);
    if (!raw) return null;
    const hit = maps && maps.device ? maps.device.get(raw) : null;
    if (hit) {
        return {
            key: hit.key,
            type: hit.type,
            src: hit.src,
            sourceHost,
        };
    }
    const ampIdx = raw.indexOf('&');
    if (ampIdx === -1) return null;
    const key = raw.slice(0, ampIdx);
    const rest = raw.slice(ampIdx + 1);
    const slashIdx = rest.indexOf('/');
    return {
        key,
        type: slashIdx === -1 ? rest : rest.slice(0, slashIdx),
        src: slashIdx === -1 ? '' : rest.slice(slashIdx + 1),
        sourceHost,
    };
};

export const resolveSingleParamBindingFromOption = (devOptionValue, paramOptionValue, maps, sourceHost = '') => {
    const devRaw = toStr(devOptionValue);
    const paramRaw = toStr(paramOptionValue);
    if (!devRaw || !paramRaw) return null;
    const devMeta = resolveDeviceBindingFromOption(devRaw, maps, sourceHost);
    const devKey = devMeta ? devMeta.key : devRaw.split('&')[0];
    const hit = maps && maps.singleParam ? maps.singleParam.get(paramRaw) : null;
    if (hit) {
        return {
            key: devKey,
            name: hit.name,
            type: hit.type || (devMeta ? devMeta.type : ''),
            cmdtype: hit.cmdtype,
            src: hit.src || (devMeta ? devMeta.src : ''),
            sourceHost,
        };
    }
    const lastPipe = paramRaw.lastIndexOf('|');
    if (lastPipe === -1) return null;
    const src = paramRaw.slice(lastPipe + 1);
    const beforeSrc = paramRaw.slice(0, lastPipe);
    const lastTilde = beforeSrc.lastIndexOf('~');
    if (lastTilde === -1) return null;
    const name = beforeSrc.slice(0, lastTilde);
    const typeAndCmd = beforeSrc.slice(lastTilde + 1);
    const pctIdx = typeAndCmd.indexOf('%');
    if (pctIdx === -1) return null;
    return {
        key: devKey,
        name,
        type: typeAndCmd.slice(0, pctIdx),
        cmdtype: typeAndCmd.slice(pctIdx + 1),
        src,
        sourceHost,
    };
};

export const resolveMultiParamBindingFromOption = (optionValue, maps, sourceHost = '') => {
    const raw = toStr(optionValue);
    if (!raw) return null;
    const hit = maps && maps.multiParam ? maps.multiParam.get(raw) : null;
    if (hit) {
        return {
            devkey: hit.devkey,
            dev: hit.dev,
            name: hit.name,
            type: hit.type,
            cmdtype: hit.cmdtype,
            src: hit.src,
            sourceHost,
        };
    }
    const lastPipeIndex = raw.lastIndexOf('|');
    if (lastPipeIndex === -1) return null;
    const src = raw.substring(lastPipeIndex + 1);
    const beforeSrc = raw.substring(0, lastPipeIndex);
    const firstAmpIndex = beforeSrc.indexOf('&');
    if (firstAmpIndex === -1) return null;
    const devkey = beforeSrc.substring(0, firstAmpIndex);
    const afterDevkey = beforeSrc.substring(firstAmpIndex + 1);
    const lastTildeIndex = afterDevkey.lastIndexOf('~');
    if (lastTildeIndex === -1) return null;
    const beforeType = afterDevkey.substring(0, lastTildeIndex);
    const afterType = afterDevkey.substring(lastTildeIndex + 1);
    const firstSlashIndex = beforeType.indexOf('/');
    if (firstSlashIndex === -1) return null;
    const dev = beforeType.substring(0, firstSlashIndex);
    const name = beforeType.substring(firstSlashIndex + 1);
    const firstPercentIndex = afterType.indexOf('%');
    if (firstPercentIndex === -1) return null;
    const type = afterType.substring(0, firstPercentIndex);
    const cmdtype = afterType.substring(firstPercentIndex + 1);
    return { devkey, dev, name, type, cmdtype, src, sourceHost };
};

export const resolveCustomMultiParamBindingFromOption = (optionValue, maps, sourceHost = '') => {
    const raw = toStr(optionValue);
    if (!raw) return null;
    const hit = maps && maps.customMultiParam ? maps.customMultiParam.get(raw) : null;
    if (hit) {
        return {
            paramskey: hit.paramskey,
            name: hit.name,
            sourceHost,
        };
    }
    const firstAmpIndex = raw.indexOf('&');
    if (firstAmpIndex === -1) return null;
    return {
        paramskey: raw.substring(0, firstAmpIndex),
        name: raw.substring(firstAmpIndex + 1),
        sourceHost,
    };
};

export const resolveOrderBindingFromOption = (optionValue, maps) => {
    const raw = toStr(optionValue);
    if (!raw) return null;
    const hit = maps && maps.order ? maps.order.get(raw) : null;
    if (hit) {
        return {
            devkey: hit.devkey,
            command: hit.command,
            devname: hit.devname,
            desc: hit.desc,
            src: hit.src,
        };
    }
    const parts = raw.split('/');
    if (parts.length < 5) return null;
    return {
        devkey: parts[0],
        command: parts[1],
        devname: parts[2],
        desc: parts.slice(3, parts.length - 1).join('/'),
        src: parts[parts.length - 1],
    };
};

export const resolvePageBindingFromOption = (optionValue, maps) => {
    const raw = toStr(optionValue);
    if (!raw) return null;
    const hit = maps && maps.page ? maps.page.get(raw) : null;
    if (hit) {
        return {
            pagekey: hit.pagekey,
            name: hit.name,
        };
    }
    const firstDashIndex = raw.indexOf('-');
    if (firstDashIndex === -1) return null;
    return {
        pagekey: raw.substring(0, firstDashIndex),
        name: raw.substring(firstDashIndex + 1),
    };
};

export const resolveDevEventBindingFromOption = (optionValue, maps) => {
    const resolved = resolveDeviceBindingFromOption(optionValue, maps);
    if (!resolved) return null;
    return {
        deveventskey: resolved.key,
        type: resolved.type,
        src: resolved.src,
    };
};

export const resolveEventBindingFromOption = (optionValue, maps) => {
    const raw = toStr(optionValue);
    if (!raw) return null;
    const hit = maps && maps.event ? maps.event.get(raw) : null;
    if (hit) {
        return {
            eventsdevname: hit.eventsdevname,
            eventskey: hit.eventskey,
            name: hit.name,
            eventsdevkey: hit.eventsdevkey,
            src: hit.src,
        };
    }
    const lastPercentIndex = raw.lastIndexOf('%');
    if (lastPercentIndex === -1) return null;
    const src = raw.substring(lastPercentIndex + 1);
    const beforeSrc = raw.substring(0, lastPercentIndex);
    const lastTildeIndex = beforeSrc.lastIndexOf('~');
    if (lastTildeIndex === -1) return null;
    const eventsdevkey = beforeSrc.substring(lastTildeIndex + 1);
    const beforeEventsdevkey = beforeSrc.substring(0, lastTildeIndex);
    const firstAmpIndex = beforeEventsdevkey.indexOf('&');
    if (firstAmpIndex === -1) return null;
    const eventsdevname = beforeEventsdevkey.substring(0, firstAmpIndex);
    const afterAmp = beforeEventsdevkey.substring(firstAmpIndex + 1);
    const firstSlashIndex = afterAmp.indexOf('/');
    if (firstSlashIndex === -1) return null;
    return {
        eventsdevname,
        eventskey: afterAmp.substring(0, firstSlashIndex),
        name: afterAmp.substring(firstSlashIndex + 1),
        eventsdevkey,
        src,
    };
};
