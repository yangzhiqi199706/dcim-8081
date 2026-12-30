import { isDataTextShape } from './dataTextInfoCard';
import { readTextBox, isTextBoxShape } from './textBoxModel';
import { applyBatchGeometry, getBatchGeometry } from './batchGeometry';
import { normalizeDataFormatConfig } from './dataEnhancements';
import { normalizeAlarmListTools } from './alarmListQuery';
import { normalizeAlarmListPlayback } from './alarmListPlayback';
import { normalizeAlarmListScope } from './alarmListScope';
import { normalizeCabinetConfig } from './cabinetAssets';
import { normalizeAssetChartConfig } from './assetCapacityCharts';
import { normalizeCarouselConfig } from './pageCarousel';
import { normalizeAttendance, normalizeDoorRemoteConfig, normalizeDoorStatusConfig, normalizeDoorStatsConfig } from './doorAttendance';
import { normalizeRegulatorConfig } from './setpointRegulator';
import { batteryConfig } from './operations/battery';
import { timelineConfig } from './operations/timeline';
import { energyConfig } from './operations/energy';
import { powerLinkConfig, powerNodeConfig } from './operations/powerConfig';
import { editSections, parseSections, reverseRoute } from './locatingRope';
import { initializeWetRows } from './wetRows';
import {
    normalizeRectStyle, normalizeFlowLineConfig, normalizeDataMatrixConfig, normalizeSignalGridConfig,
    normalizeKpiCardConfig, normalizeProgressBarConfig, normalizeHeaderBarConfig, normalizePanelCardConfig,
    normalizeCellArrayConfig, normalizeDeviceCardConfig, normalizeTopoNodeConfig, normalizeTabPanelConfig,
} from './industrialWidgets';

const defaults = {
    faultTimeline: timelineConfig, energyRanking: energyConfig,
    dataFormat: normalizeDataFormatConfig, rectStyle: normalizeRectStyle,
    flowLine: normalizeFlowLineConfig, dataMatrix: normalizeDataMatrixConfig,
    signalGrid: normalizeSignalGridConfig, kpiCard: normalizeKpiCardConfig,
    progressBar: normalizeProgressBarConfig, headerBar: normalizeHeaderBarConfig,
    panelCard: normalizePanelCardConfig, cellArray: normalizeCellArrayConfig,
    deviceCard: normalizeDeviceCardConfig, topoNode: normalizeTopoNodeConfig, tabPanel: normalizeTabPanelConfig,
    doorAttendance: normalizeAttendance, doorRemoteControl: normalizeDoorRemoteConfig,
    doorStatusCard: normalizeDoorStatusConfig, doorStatsChart: normalizeDoorStatsConfig,
    cabinetAssets: normalizeCabinetConfig, pageCarousel: normalizeCarouselConfig,
    alarmListTools: normalizeAlarmListTools, alarmListFilter: normalizeAlarmListScope,
    alarmListPlayback: normalizeAlarmListPlayback,
};
const same = (a,b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const safe = key => !['__proto__','constructor','prototype'].includes(key);
export const pathKey = path => JSON.stringify(path);
const read = (source, path) => path.reduce((v,k) => v == null ? undefined : v[k], source);
const first = s => s && s.moduleJson && s.moduleJson.children && s.moduleJson.children[0];
const isWet = s => first(s).className === 'wetHtml' && first(s).attrs.hoverOnly;
export const editableSelection = shapes => (Array.isArray(shapes) ? shapes : []).filter(s => s && s.draggable !== false && first(s) && first(s).attrs);

export function batchKind(shape) {
    const c = first(shape);
    if (!c || !c.className || !c.attrs) return null;
    const a = c.attrs, m = shape.moduleJson.attrs || {};
    switch (c.className) {
        case 'Text': return isDataTextShape(shape) ? 'dataText' : 'Text:' + a.name;
        case 'Image': return 'Image:' + a.name + ':' + (Array.isArray(m.moduleAttr) && m.moduleAttr.some(g =>
            g && Array.isArray(g.attrGroupContent) && g.attrGroupContent.some(x => x && x.attrCode === 'dataKey')));
        case 'Rect': return 'Rect:' + a.name;
        case 'Echart': return 'chart:' + a.cat;
        case 'leakRope': return m.leakRope && m.leakRope.sections !== undefined ? 'locatingRope' : 'leakRope';
        case 'wetHtml': return isWet(shape) ? 'wetRows' : 'wetHtml';
        case 'thermalMap': return m.temperatureMap && m.temperatureMap.freeform ? 'freeMap' : 'thermalMap';
        case 'assetCapacityChart':
        case 'setpointRegulator': return c.className + ':' + a.kind;
        default: return c.className;
    }
}

export const sameBatchSnapshot = (a,b) => a===b || (!!a && !!b && a.id===b.id && a.draggable===b.draggable &&
    ['width','height','scaleX','scaleY','rotation','tipsVal','clickEvnt','commandPassword','moduleJson'].every(k=>same(a[k],b[k])));

export const matchingSelection = shapes => !!shapes.length && !!batchKind(shapes[0])
    && shapes.every(s => batchKind(s) === batchKind(shapes[0]));

// Compare the effective values read by each editor. Expanding defaults for comparison
// prevents the first edit to an old preset from copying dozens of default fields.
function view(shape) {
    const child = first(shape), type = child.className, attrs = shape.moduleJson.attrs || {};
    const config = { ...attrs };
    ['moduleAttr','microModule3D','temperatureMap','blenderRoom','room3D'].forEach(k => delete config[k]);
    const data = { ...child.attrs };
    const size = getBatchGeometry(shape);
    if (size) Object.assign(data, size);
    const expand = name => { config[name] = defaults[name](attrs[name]); };
    if (Object.prototype.hasOwnProperty.call(defaults, type)) expand(type);
    if (type === 'cellArray') config.cellArray.comparison = batteryConfig(config.cellArray.comparison || {});
    if (type === 'topoNode') config.powerNode = powerNodeConfig(attrs.powerNode, shape.id);
    if (type === 'flowLine') config.powerLink = powerLinkConfig(attrs.powerLink);
    if (type === 'Rect' && data.name === 'myShape') expand('rectStyle');
    if (type === 'alarmList') ['alarmListTools','alarmListFilter','alarmListPlayback'].forEach(expand);
    if (type === 'assetKpiStrip') config.assetKpiStrip = {
        serverId:'', areaId:'', column:'', refreshSeconds:30,...attrs.assetKpiStrip
    };
    if (type === 'assetCapacityChart') config.assetCapacityChart = normalizeAssetChartConfig(data.kind, attrs.assetCapacityChart);
    if (type === 'setpointRegulator') config.regulator = normalizeRegulatorConfig(attrs.regulator, data.kind);
    if (type === 'Echart') {
        data.chartStyle = data.chartStyle || 'original';
        data.chartAnimation = data.chartAnimation || 'off';
        if (data.cat === 'bar') data.chartBarStyle = data.chartBarStyle || 'original';
    }
    if (isDataTextShape(shape)) expand('dataFormat');
    if (isTextBoxShape(shape)) {
        const { width, height, padding, align, verticalAlign, ...box } = readTextBox(shape);
        Object.assign(data, { padding, align, verticalAlign });
        config.textBox = box;
    }
    if (isWet(shape)) {
        const sensor = { attrs: { ...attrs }, children: [{attrs:data}] };
        initializeWetRows(sensor);
        config.dataKey = sensor.attrs.dataKey || [];
    }
    if (!config.dataKey) config.dataKey = [];
    return { config, data, tipsVal: String(shape.tipsVal || '1'),
        clickEvnt: shape.clickEvnt || '', commandPassword: shape.commandPassword || null };
}

const privateKey = key => /^(password|passwordCredential|commandPassword)$/i.test(key);
const bindingKey = key => /^(device|devices|.*dataKey|.*Binding|controls|command|commandId|clickEvnt|areas|areaIds|deviceIds|ids|brands|pages|sourceHost)$/i.test(key);
const atomic = key => bindingKey(key) || privateKey(key);
const skips = ['id','uid','rowId','moduleAttr','className'];
const isTopBinding = path => path.length === 2 && path[1] === 'dataKey';
const order = xs => xs.map(x => x && x.id);
// Rule ids identify editor rows locally. They are not part of the rule's meaning.
export function ruleContent(rows) {
    return Array.isArray(rows) ? rows.map(row => object(row)
        ? Object.keys(row).filter(k => k !== 'id').sort().map(k => [k,row[k]])
        : row) : [];
}

function replaceRuleRows(rows, previous) {
    const ids = new Set();
    return rows.map((row,i) => {
        if (!object(row)) return row;
        const local = previous[i] && previous[i].id;
        let id = local == null ? row.id : local;
        if (id == null) return row;
        while (ids.has(String(id))) id = String(id) + '_' + i;
        ids.add(String(id));
        return { ...row,id };
    });
}
const issue = () => { throw new Error('bulk.invalid'); };
const doorLists = ['doorAttendance','doorStatusCard','doorStatsChart'];
const isMembership = (group,key) => (doorLists.includes(group) && key === 'brands') ||
    (group === 'doorRemoteControl' && key === 'controls') || (group === 'energyRanking' && key === 'ids');

// Align existing rows before calculating leaf edits. Removing the first row must
// not copy the reference's second signal or command into the target's first row.
function rowIndices(left, right, field) {
    if (left.concat(right).every(item => item.id != null)) {
        const ids = order(left);
        return order(right).map(id => ids.indexOf(id));
    }
    if (field !== 'tiers' && left.length === right.length) return right.map((_,i)=>i);
    const available = new Set(left.map((_,i)=>i));
    const indices = right.map(item => {
        const index = left.findIndex((old,i) => available.has(i) &&
            (field === 'tiers' ? old.value === item.value : same(old,item)));
        if (index >= 0) available.delete(index);
        return index;
    });
    // A changed setpoint can move past other tiers. Preserve the old row at its
    // new position, keeping each component's own command and label attached.
    if (field === 'tiers') {
        indices.forEach((index,i) => {
            if (index !== -1) return;
            const next = right[i];
            const candidates = Array.from(available).filter(j => left[j].label === next.label &&
                left[j].command === next.command && left[j].commandId === next.commandId);
            if (candidates.length === 1) {
                indices[i] = candidates[0];
                available.delete(candidates[0]);
            }
        });
    }
    const remaining = Array.from(available);
    return indices.map(i => i < 0 && remaining.length ? remaining.shift() : i);
}

const changeset = (before, after, wet, comparing) => {
    const edits = [];
    const record = (path, value, op = 'set') => edits.push({ path, value, op, key: pathKey(path) });
    function walk(a,b,path) {
        if (same(a,b)) return;
        const field = path[path.length - 1];
        if (field === 'clickEvnt' || privateKey(field)) {
            if (!comparing && !(field === 'commandPassword' && !b && !a)) record(path,b);
            return;
        }
        if (isTopBinding(path) && wet) {
            if (!comparing) record(path,b,'rows');
            return;
        }
        if (isTopBinding(path) && before.config.leakRope && before.config.leakRope.sections !== undefined) {
            if (!comparing) ['status','distance'].forEach(role => {
                const matches = binding => binding && binding.ropeRole === role;
                const value = b.find(matches);
                if (!same(a.find(matches),value)) record(path.concat(role),value,'role');
            });
            return;
        }
        if (isTopBinding(path) && Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.concat(b).every(object)) {
            // Chart aliases are per series. A reorder moves the target's own series.
            const identity = ({alias,seriesName,...binding}) => JSON.stringify(binding);
            const keys = a.map(identity);
            const indices = b.map(item => {
                const index = keys.indexOf(identity(item));
                if (index>=0) keys[index]=null;
                return index;
            });
            if (indices.every(i=>i>=0) && new Set(indices).size === a.length) {
                if (indices.some((n,i)=>n!==i) && !comparing) record(path,indices,'move');
                b.forEach((item,i) => ['alias','seriesName'].forEach(k =>
                    walk(a[indices[i]][k],item[k],path.concat(i,k))));
                return;
            }
        }
        if (path.length === 3 && isMembership(path[1],field)) {
            if (!comparing) {
                const added = b.filter(id=>!a.includes(id));
                const removed = a.filter(id=>!b.includes(id));
                if (added.length || removed.length) record(path,{added,removed},'membership');
            }
            return;
        }
        if (field === 'devices' && doorLists.includes(path[1])) {
            const brands = after.config[path[1]].brands;
            if (same(a.filter(device=>brands.includes(device.brand)),b)) return;
        }
        if (atomic(field) && !(field === 'pages' && path[1] === 'pageCarousel')) {
            if (!comparing) record(path,b);
            return;
        }
        if (Array.isArray(a) || Array.isArray(b)) {
            const left = a || [], right = b || [];
            if (Array.isArray(left) && Array.isArray(right) && left.length === right.length
                && ['colors','capacityColors','thresholds','capacityThresholds'].includes(field)
                && left.concat(right).every(item=>!object(item))) {
                right.forEach((item,i)=>walk(left[i],item,path.concat(i)));
                return;
            }
            if (!Array.isArray(left) || !Array.isArray(right) || !right.concat(left).every(object)) {
                if (!comparing) record(path,b);
                return;
            }
            const indices = rowIndices(left,right,field);
            if (left.length !== right.length || indices.some((i,j)=>i!==j)) {
                if (comparing) return;
                record(path,indices,'layout');
            }
            right.forEach((item,i) => { if (indices[i]>=0) walk(left[indices[i]],item,path.concat(i)); });
            return;
        }
        if (object(a) || object(b)) {
            if (b === null || (b === undefined && a !== undefined)) {
                if (!comparing) record(path,b);
                return;
            }
            const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
            keys.forEach(k => {
                if (!safe(k) || skips.includes(k) || (path[0] === 'data' && path.length === 1 &&
                    ['cat','kind','name','points','hoverOnly'].includes(k))) return;
                if ((path[1] === 'powerNode' && k === 'code') || (path[1] === 'powerLink' && k === 'confirmed')) return;
                if (path[1] === 'leakRope' && k === 'points') return;
                if (path[1] === 'leakRope' && k === 'joints') {
                    if (!comparing && b.joints === null && a.joints && a.sections === b.sections
                        && a.reverse === b.reverse) record(path.concat(k),null);
                    return;
                }
                walk(a ? a[k] : undefined, b ? b[k] : undefined, path.concat(k));
            });
            return;
        }
        if (!comparing || (b !== undefined && b !== null)) record(path,b);
    }
    walk(before,after,[]);
    return edits;
};

// Never re-use a reference element's row identifiers or route calibration.
function wetBindings(current, original, draft, rows) {
    const byId = (list,id) => list.find(b => b.rowId === id);
    const ids = draft.data.rows.map(row => row.id);
    const result = current.config.dataKey.filter(b => !b.rowId || rows.some(row=>row.id===b.rowId));
    ids.forEach((id,index) => {
        const value = byId(draft.config.dataKey,id);
        if (same(byId(original.config.dataKey,id),value)) return;
        if (!rows[index]) issue();
        const rowId = rows[index].id;
        const prev = result.findIndex(b=>b.rowId===rowId);
        if (prev >= 0) result.splice(prev,1);
        if (value) result.push({ ...value, rowId });
    });
    return result;
}

const validNumbers = value => typeof value === 'number' ? Number.isFinite(value)
    : !value || typeof value !== 'object' || Object.values(value).every(validNumbers);

// Materialize only the edited path, using this target's defaults for absent array rows.
function assign(raw, effective, path, value) {
    if (!path.length) return copy(value);
    const [key,...tail] = path;
    if (typeof key === 'number') {
        if (!Array.isArray(effective) || key >= effective.length) issue();
        const list = effective.map((v,i)=>Array.isArray(raw) && raw[i]!=null ? raw[i] : v);
        if (tail.length && !list[key] && !effective[key]) issue();
        list[key] = assign(list[key] || effective[key],effective[key],tail,value);
        return list;
    }
    if (!safe(key)) issue();
    const parent = { ...(raw || {}) };
    if (!tail.length && value === undefined) delete parent[key];
    else parent[key] = assign(parent[key], effective && effective[key], tail, value);
    return parent;
}

function transform(target, base, draft, edits, wet) {
    const current = view(target);
    let effective = current;
    const mod = target.moduleJson, child = first(target);
    let raw = { config:mod.attrs || {}, data:child.attrs }, next = target;
    const has = name => edits.some(e=>e.path.includes(name));
    const write = (path,value) => {
        if (!validNumbers(value)) issue();
        raw = assign(raw,effective,path,value);
        effective = assign(effective,effective,path,value);
    };
    const rope = current.config.leakRope;
    if (rope && rope.sections !== undefined && (has('reverse') || has('sections') || has('calibrated'))) {
        const wanted = draft.config.leakRope;
        let cfg = rope;
        const flip = has('reverse') && !!cfg.reverse !== !!wanted.reverse;
        if (flip) cfg = { ...cfg, ...reverseRoute(cfg) };
        const reference = has('reverse') ? reverseRoute(base.config.leakRope) : base.config.leakRope;
        if (has('sections') && reference.sections !== wanted.sections) {
            if (!parseSections(wanted.sections)) issue();
            cfg = { ...cfg, ...editSections(cfg,wanted.sections) };
        }
        if (has('calibrated')) cfg = { ...cfg, calibrated:wanted.calibrated };
        if (cfg.calibrated && !parseSections(cfg.sections)) issue();
        write(['config','leakRope'],cfg);
    }
    for (const {path,value,op} of edits) {
        if (path[1] === 'leakRope' && ['reverse','sections','calibrated'].includes(path[2])) continue;
        if (op === 'rows') continue;
        if (op === 'membership') {
            const previous = read(current,path);
            const wanted = Array.from(new Set(previous.filter(id=>!value.removed.includes(id)).concat(value.added)));
            if (path[2] === 'controls' && !wanted.length) throw new Error('bulk.lastAction');
            if (path[2] === 'ids' && wanted.length > 20) throw new Error('bulk.tooManyMeters');
            if (!same(previous,wanted)) write(path,wanted);
            continue;
        }
        if (op === 'role') {
            const role = path[2];
            const keys = effective.config.dataKey.filter(b => b && b.ropeRole !== role);
            if (value) keys.push(value);
            write(['config','dataKey'],keys);
            continue;
        }
        for (const [index,key] of path.entries()) {
            if (typeof key !== 'number') continue;
            const prefix = path.slice(0,index);
            const src = read(draft,prefix);
            const dst = read(effective,prefix);
            if (!Array.isArray(src) || !Array.isArray(dst) || src.length !== dst.length) issue();
        }
        if (op === 'layout' || op === 'move') {
            const old = read(base,path) || [], existing = read(effective,path) || [], desired = read(draft,path);
            if (old.length !== existing.length) issue();
            const stored = read(raw,path);
            const local = existing.map((v,i)=>stored && stored[i]!=null ? stored[i] : v);
            const result = value.map((i,j) => i < 0 ? desired[j] : local[i]);
            if (path[2] === 'pages' && new Set(result.map(item=>String(item.id))).size !== result.length)
                throw new Error('bulk.duplicatePage');
            write(path,result);
        } else if (op==='replace' && Array.isArray(value) && ['where','markLines','barThresholds','thresholds'].includes(path[path.length-1])) {
            const previous = read(current,path) || [];
            if (!same(ruleContent(previous),ruleContent(value))) write(path,replaceRuleRows(value,previous));
        } else write(path,value);
    }
    if (wet && (has('dataKey') || has('rows'))) {
        if (!raw.data.rows) write(['data','rows'],effective.data.rows);
        write(['config','dataKey'],wetBindings(current,base,draft,effective.data.rows));
    }
    if (has('clickEvnt')) {
        const command = Array.isArray(draft.clickEvnt) && draft.clickEvnt.some(item=>item.command);
        if (!command) {
            if (current.commandPassword != null) raw.commandPassword = null;
            else delete raw.commandPassword;
        } else if (!has('commandPassword') && current.commandPassword != null) raw.commandPassword = current.commandPassword;
    }
    // Scope selectors clear dependent IDs even when the reference was already unbound.
    for (const name of ['cabinetAssets','assetCapacityChart','assetKpiStrip']) {
        if (!has(name)) continue;
        const scope = ['serverId','areaId','column'];
        if (name==='cabinetAssets') scope.push('cabinetId','cabinetName');
        if (name==='assetCapacityChart') scope.push('cabinetIds','includeAllCabinets');
        if (scope.some(has)) scope.forEach(k=>write(['config',name,k],draft.config[name][k]));
    }
    if (has('alarmListFilter') && ['areas','areaIds','deviceIds','sourceHost'].some(has)) {
        write(['config','alarmListFilter'],draft.config.alarmListFilter);
    }
    if (has('brands')) doorLists.forEach(name => {
        if (!has(name)) return;
        const {devices,brands} = effective.config[name];
        const kept = devices.filter(device=>brands.includes(device.brand));
        if (kept.length !== devices.length) write(['config',name,'devices'],kept);
    });
    if (has('powerLink')) write(['config','powerLink','confirmed'],false);
    if (has('powerNode') && has('role') && effective.config.powerNode.role === 'breaker' &&
        effective.config.powerNode.feedback.kind === 'byVoltage') {
        write(['config','powerNode','feedback'],{ binding:effective.config.powerNode.feedback.binding,kind:'byCode' });
    }
    if (has('modeBinding') && has('comparison')) {
        write(['config','cellArray','comparison','modeCode'], draft.config.cellArray.comparison.modeCode);
    }
    if (has('regulator') && (has('deviceId') || has('sourceHost'))) {
        const cfg = draft.config.regulator;
        for (const key of ['deviceId','deviceName','sourceHost','valueBinding','stateBinding','tiers']) {
            write(['config','regulator',key],cfg[key]);
        }
    }
    if (has('regulator') && ['command','commandId','valueBinding','stateBinding'].some(has)
        && !has('deviceId') && !has('sourceHost')
        && (current.config.regulator.deviceId !== draft.config.regulator.deviceId
            || current.config.regulator.sourceHost !== draft.config.regulator.sourceHost)) issue();
    if (has('regulator') && has('tiers')) {
        const tiers = effective.config.regulator.tiers;
        if (new Set(tiers.map(t=>t.value)).size !== tiers.length) issue();
        if (tiers.some((t,i)=>i>0 && tiers[i-1].value>t.value))
            write(['config','regulator','tiers'],tiers.slice().sort((a,b)=>a.value-b.value));
    }
    if (has('doorRemoteControl') && effective.config.doorRemoteControl.requirePassword
        && !effective.config.doorRemoteControl.passwordCredential) issue();
    // A changed stop may violate the other component's neighbouring thresholds.
    if (has('thresholds') && (has('cabinetAssets') || has('assetCapacityChart'))) {
        const cfg = effective.config.cabinetAssets || effective.config.assetCapacityChart;
        if (cfg.thresholds.some((n,i,all)=>!Number.isFinite(n) || n<=0 || n>=100 || (i>0 && n<=all[i-1]))) issue();
    }
    const { data,config,...top } = raw;
    const children = [{...child,attrs:data},...mod.children.slice(1)];
    next = { ...target,...top,moduleJson:{...mod,attrs:config,children} };
    for (const key of ['width','height']) {
        if (edits.some(e=>e.path[0]==='data' && e.path[1]===key)) {
            const size = applyBatchGeometry({ ...next, moduleJson:{ ...next.moduleJson,
                children:[{ ...first(next),attrs:{...first(next).attrs,[key]:child.attrs[key]} },...children.slice(1)] } },key,data[key]);
            next = size;
        }
    }
    return same(next,target) ? target : next;
}

export function differingFields(shapes) {
    try { return compareViews(shapes); } catch (e) { return []; }
}

function compareViews(shapes) {
    const ref = view(shapes[0]);
    const fields = new Map();
    shapes.slice(1).forEach(s => {
        changeset(view(s),ref,isWet(s),true).forEach(edit=>{
            const {path}=edit;
            if (path.length > 1 && ((path[0] === 'data' && ['width','height','rowNum','colNum','cellWidth','cellHeight'].includes(path[1]))
                || (path[1]==='leakRope' && ['reverse','sections','calibrated'].includes(path[2]))
                || (path[1]==='pageCarousel' && path[2]==='pages' && path[4]!=='duration')
                || path.some(key=>/password|credential|command|binding|device|host|dataKey|secret|token|url|image|calibrated|requireConfirm|serverId|areaId|cabinetId|column$|cabinetName|includeAllCabinets/i.test(key)))) return;
            fields.set(edit.key,edit);
        });
    });
    return Array.from(fields.values());
}

export function planBatchEdit(shapes, draftShape, forced = []) {
    if (!matchingSelection(shapes) || shapes.some(s => s.draggable === false) || !draftShape
        || batchKind(draftShape) !== batchKind(shapes[0]) || shapes[0].id !== draftShape.id)
        return {error:'bulk.stale', changes:[],targets:[]};
    let base, draft, changes;
    const wet = isWet(shapes[0]);
    try {
        base = view(shapes[0]);
        draft = view(draftShape);
        changes = changeset(base,draft,wet,false);
    } catch (error) {
        return {error:'bulk.invalid',changes:[],targets:[]};
    }
    forced.forEach(entry=>{
        if (entry.replace) {
            changes = changes.filter(change=>!entry.path.every((k,i)=>change.path[i]===k));
            changes.push({ ...entry,value:read(draft,entry.path),op:'replace' });
        } else if (!changes.some(c=>c.key===entry.key)) changes.push(entry);
    });
    if (!changes.length) return {changes, targets:[]};
    try {
        const targets = [];
        const patches = new Map();
        shapes.forEach(s=>{
            const next = transform(s,base,draft,changes,wet);
            if (next !== s) {
                targets.push(s);
                patches.set(s.id,{original:s,edited:next});
            }
        });
        return {
            targets, changes,
            sensitive: changes.some(e=>e.op!=='set' || e.path.some(k=>atomic(k) || /command|control|password|device|regulator|confirm|sourcehost|serverId|areaId|cabinetId|column$|includeAllCabinets|powerNode|powerLink/i.test(k))),
            apply: s => {
                const entry = patches.get(s.id);
                if (!entry || s.draggable === false) return s;
                const {original,edited} = entry;
                const result = { ...s, moduleJson:edited.moduleJson };
                for (const key of ['commandPassword','clickEvnt','tipsVal','width','height','scaleX','scaleY']) {
                    if (Object.prototype.hasOwnProperty.call(edited,key) && !same(edited[key],original[key])) result[key] = edited[key];
                }
                return result;
            }
        };
    } catch (e) {
        const error = ['bulk.lastAction','bulk.tooManyMeters','bulk.duplicatePage'].includes(e.message)
            ? e.message : 'bulk.invalid';
        return {error,changes,targets:[]};
    }
}
