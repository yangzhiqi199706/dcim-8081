import { normalizeDataSourceHost } from '../../Assets/dataSource';
import { integer, list, stamp, text } from './values';

export function sameSource(first, second) {
    try { return normalizeDataSourceHost(first) === normalizeDataSourceHost(second); }
    catch (e) { return false; }
}

// Do not infer a start time from a row's last modification.
export function eventTime(row) {
    const embedded = text(row.TextMessage).split(',')[4] || '';
    const created = text(row.create_time || row.CreateTime);
    const date = embedded.trim().match(/^(\d{1,2})\u6708(\d{1,2})\u65e5\s*(\d\d:\d\d:\d\d)$/);
    if (date && /^\d{4}-/.test(created)) {
        const year = Number(created.slice(0, 4));
        const parsed = stamp([year, date[1].padStart(2,'0'), date[2].padStart(2,'0')].join('-') + ' ' + date[3]);
        if (parsed && new Date(parsed).getMonth() === Number(date[1]) - 1 &&
            Math.abs(parsed - stamp(created)) < 86400000) return parsed;
        return null;
    }
    return stamp(row.EventTime || row.StartTime || created || row.AlarmTime);
}

export function normalizeRule(value) {
    const v = value || {};
    const ids = text(v.slaves).split(/[\s,\uff0c]+/).filter(Boolean);
    const names = text(v.otherNames).split(/[\r\n]+/).map(text).filter(Boolean);
    return {
        name: text(v.name), master: text(v.master), mainName: text(v.mainName),
        ids: new Set(ids), names: new Set(names),
        window: integer(v.window, 15, 1, 3600), advice: text(v.advice)
    };
}
export const validRule = r => r.master && r.mainName && r.ids.size && r.names.size;
const signature = (id, name) => JSON.stringify([text(id), text(name)]);
function site(row, device = {}, singleSite) {
    const server = [row.ServerCode, row.serverCode, row.ServerId, row.ServerID].map(text).find(Boolean);
    const station = [row.SiteId, row.SiteID, row.siteId, row.SiteCode].map(text).find(Boolean);
    if (device.ambiguousSite || (server && device.serverCode && server !== device.serverCode) ||
        (station && device.siteId && station !== device.siteId)) return '';
    const identity = [server || device.serverCode || '', station || device.siteId || ''];
    return singleSite === true || identity.some(Boolean) ? JSON.stringify(identity) : '';
}

export function buildAlarmGroups(rows, display, config, host, severeFirst, catalog) {
    const locked = !sameSource(config.sourceHost, host);
    const rules = locked ? [] : list(config.rules).map(normalizeRule).filter(validRule);
    const devices = new Map(list(catalog && catalog.devices).map(d => [text(d.id),d]));
    const items = rows.map((raw, index) => ({
        raw, info: display[index], index, children: [], time: eventTime(raw),
        site: site(raw, devices.get(display[index].deviceId), config.singleSite),
        level: Number(display[index].level) || 0, highest: display[index], rule: null
    }));
    const masters = new Map(), attached = new Set();
    const isCandidate = item => item.site && item.time && item.info.deviceId && item.info.name &&
        text(item.raw.AlarmStatus) !== '0' &&
        sameSource(item.raw.__sourceHost == null ? (item.raw.sourceHost || host) : item.raw.__sourceHost, host);
    const ruleIndex = new Map();
    rules.forEach(rule => {
        const key = signature(rule.master, rule.mainName);
        if (!ruleIndex.has(key)) ruleIndex.set(key, []);
        ruleIndex.get(key).push(rule);
    });
    const targets = new Map();
    items.forEach(item => {
        if (!isCandidate(item)) return;
        const matches = ruleIndex.get(signature(item.info.deviceId, item.info.name));
        if (!matches) return;
        masters.set(item, true);
        matches.forEach(rule => {
            rule.ids.forEach(id => {
                if (!targets.has(id)) targets.set(id, []);
                targets.get(id).push({ item, rule });
            });
        });
    });
    items.forEach(child => {
        if (masters.has(child) || !isCandidate(child)) return;
        const possible = (targets.get(child.info.deviceId) || []).filter(({ item, rule }) =>
            item.site === child.site && child.time >= item.time && child.time - item.time <= rule.window * 1000 &&
            rule.names.has(text(child.info.name)));
        // A child matching two parents or two rules is not safe to collapse.
        if (possible.length !== 1) return;
        const { item, rule } = possible[0];
        item.children.push({ ...child, rule });
        attached.add(child);
        if (child.level > item.level) {
            item.level = child.level;
            item.highest = child.info;
        }
    });
    const groups = items.filter(item => !attached.has(item));
    let count = 0;
    groups.forEach(group => {
        if (!group.children.length) return;
        count += 1;
        group.children.sort((a,b) => a.time - b.time || a.index - b.index);
    });
    if (severeFirst) groups.sort((a,b) => Math.max(3,b.level) - Math.max(3,a.level) || a.index - b.index);
    return { groups, locked, count, valid: rules.length, unverified: !!rules.length && items.some(item => !item.site) };
}
