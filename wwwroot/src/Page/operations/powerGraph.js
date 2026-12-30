import { normalizeDataSourceHost } from '../../Assets/dataSource';
import { branches, powerLinkConfig, powerNodeConfig, powerSlots } from './powerConfig';
import { numeric, pointId, text } from './values';

const add = (index, key, value) => {
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(value);
};
const port = (code, name) => JSON.stringify([code, name]);

// A diagram and its default animation never establish an electrical state.
export function readProof(spec, sample, role) {
    const binding = spec && spec.binding;
    if (!pointId(binding) || !text(binding.name)) return { issue: 'noBinding' };
    if (!sample || sample.reason || !Number.isFinite(sample.time) || !text(sample.raw)) {
        return { issue: sample && sample.reason === 'ambiguous' ? 'ambiguous' : 'unreadable' };
    }
    let host;
    try { host = normalizeDataSourceHost(binding.sourceHost); }
    catch (error) { return { issue:'checkSource' }; }
    let on;
    if (spec.kind === 'byVoltage' && role !== 'breaker') {
        const high = numeric(spec.on), low = numeric(spec.off);
        const factor = { V: 1, mV: .001, kV: 1000 }[text(sample.unit || spec.unit)];
        if (!Number.isFinite(factor)) return { issue:'unitMismatch' };
        const raw = numeric(sample.raw);
        if (high > low && low !== null && low >= 0 && raw !== null && raw >= 0) {
            if (raw * factor >= high) on = true;
            if (raw * factor <= low) on = false;
        }
    } else if (spec.kind === 'byCode') {
        if (text(spec.on) && text(spec.off) && text(spec.on) !== text(spec.off)) {
            if (text(sample.raw) === text(spec.on)) on = true;
            if (text(sample.raw) === text(spec.off)) on = false;
        }
    }
    return typeof on === 'boolean' ? {
        on, host, time: sample.time, key: JSON.stringify([host, pointId(binding), text(binding.name)]),
        label: role === 'breaker' ? (on ? 'closedState' : 'openState') : (on ? 'powerOn' : 'powerOff')
    } : { issue:'invalidProof' };
}

function indexNetwork(shapes) {
    const nodes = [], links = [], byCode = new Map(), inputs = new Map(), outputs = new Map();
    const incoming = new Map(), outgoing = new Map();
    shapes.forEach(shape => {
        const module = shape && shape.moduleJson;
        const child = module && module.children && module.children[0];
        const attrs = module && module.attrs;
        if (!child || !attrs) return;
        if (child.className === 'topoNode' && attrs.powerNode && attrs.powerNode.enabled === true) {
            const node = {
                id: shape.id, ...powerNodeConfig(attrs.powerNode, shape.id),
                title: text(attrs.topoNode && attrs.topoNode.title), samples: attrs.powerSamples || {}, proofs: {}
            };
            powerSlots(node.role).forEach(key => {
                node.proofs[key] = readProof(node[key], node.samples[key], node.role);
            });
            nodes.push(node);
            add(byCode, node.code, node);
        }
        if (child.className === 'flowLine' && attrs.powerLink && attrs.powerLink.enabled === true) {
            const edge = { ...powerLinkConfig(attrs.powerLink), id: shape.id };
            links.push(edge);
            add(incoming, edge.to, edge);
            add(outgoing, edge.from, edge);
            add(inputs, port(edge.to, edge.toPort), edge);
            add(outputs, port(edge.from, edge.fromPort), edge);
        }
    });
    nodes.forEach(node => {
        if (!node.code) node.issue = 'noCode';
        else if (byCode.get(node.code).length > 1) node.issue = 'duplicateNode';
        else if (node.role === 'transfer') node.issue = 'unsupported';
        else if (node.role === 'supply' && incoming.has(node.code)) node.issue = 'multipleFeeds';
        else if (node.role === 'loadNode' && outgoing.has(node.code)) node.issue = 'multipleFeeds';
    });
    links.forEach(edge => {
        const from = byCode.get(edge.from) || [], to = byCode.get(edge.to) || [];
        if (!edge.confirmed) edge.issue = 'linkNotConfirmed';
        else if (!edge.branch || !edge.fromPort || !edge.toPort || !edge.from || !edge.to || !from.length || !to.length) edge.issue = 'invalidEndpoint';
        else if (from.length > 1 || to.length > 1) edge.issue = 'duplicateNode';
        else if (inputs.get(port(edge.to, edge.toPort)).length > 1 || outputs.get(port(edge.from, edge.fromPort)).length > 1) edge.issue = 'portConflict';
        else if (edge.from === edge.to) edge.issue = 'powerLoop';
    });
    return { nodes, links, byCode, incoming, outgoing };
}

function followInput(load, branch, graph) {
    const path = { branch, nodes:[], links:[], checks:[], issue:'' };
    let node = load;
    const visited = new Set();
    while (node) {
        if (visited.has(node.code) || visited.size >= 128) { path.issue = 'powerLoop'; break; }
        visited.add(node.code);
        path.nodes.unshift(node);
        if (node.issue) { path.issue = node.issue; break; }
        if (node.role !== 'junction') {
            const key = node === load ? branch : 'feedback';
            path.checks.unshift({ node, slot: key, ...node.proofs[key] });
        }
        if (node.role === 'supply') break;
        const incoming = graph.incoming.get(node.code) || [];
        const matches = node === load ? incoming.filter(e => e.branch === branch || !e.branch) : incoming;
        if (!matches.length) { path.issue = 'missingLink'; break; }
        if (matches.length !== 1) { path.issue = 'multipleFeeds'; break; }
        const edge = matches[0];
        path.links.unshift(edge);
        if (edge.issue || edge.branch !== branch) { path.issue = edge.issue || 'invalidEndpoint'; break; }
        node = graph.byCode.get(edge.from)[0];
    }
    if (path.issue) return path;
    const checks = path.checks;
    const failed = checks.find(c => c.issue);
    const end = checks[checks.length - 1];
    const times = checks.map(c => c.time);
    if (failed) path.issue = failed.issue;
    else if (new Set(checks.map(c => c.host)).size > 1) path.issue = 'checkSource';
    else if (new Set(checks.map(c => c.key)).size !== checks.length) path.issue = 'sharedPoint';
    else if (Math.max(...times) - Math.min(...times) > load.skew * 1000) path.issue = 'offBatch';
    else if (checks.slice(0,-1).every(c => c.on) !== end.on) path.issue = 'powerConflict';
    else path.on = end.on;
    return path;
}

function evaluate(load, graph) {
    const paths = branches.map(branch => followInput(load, branch, graph));
    const [a,b] = paths;
    const shared = a.nodes.some(n => n !== load && b.nodes.includes(n));
    let issue = a.issue || b.issue;
    if (!issue) {
        const records = a.checks.concat(b.checks);
        const times = records.map(c => c.time);
        if (new Set(records.map(c => c.host)).size > 1) issue = 'checkSource';
        else if (Math.max(...times) - Math.min(...times) > load.skew * 1000) issue = 'offBatch';
        else if (a.checks.some(first => b.checks.some(second => first.key === second.key &&
            (first.node !== second.node || first.node === load)))) issue = 'sharedPoint';
    }
    const label = issue ? 'unknown' : a.on ? (b.on ? 'bothOn' : 'onlyA') : b.on ? 'onlyB' : 'bothOff';
    return { load, paths, issue, label, shared };
}

export function buildPowerGraph(shapes) {
    const graph = indexNetwork(shapes);
    const loads = graph.nodes.filter(n => n.role === 'loadNode').map(n => evaluate(n, graph));
    const byMember = new Map(), byLine = new Map();
    loads.forEach(result => {
        const members = new Set();
        result.paths.forEach(path => {
            path.nodes.forEach(n => members.add(n.id));
            const unsafePair = ['checkSource','sharedPoint','offBatch'].includes(result.issue);
            // A breaker opening changes its downstream segments only.
            let conducting = true;
            path.links.forEach((edge,i) => {
                const upstream = path.nodes[i];
                if (upstream && upstream.proofs.feedback) conducting = conducting && upstream.proofs.feedback.on === true;
                add(byLine, edge.id, { issue:unsafePair ? result.issue : path.issue, on:conducting });
            });
        });
        members.forEach(id => add(byMember, id, result));
    });
    return { ...graph, loads, byMember, byLine };
}

export function traceView(graph, selection) {
    const selected = graph.nodes.find(n => n.id === selection);
    const results = selected ? graph.byMember.get(selected.id) || [] : [];
    const related = new Set();
    if (selected) related.add(selected.id);
    results.forEach(({ paths }) => paths.forEach(path => {
        path.nodes.concat(path.links).forEach(o => related.add(o.id));
    }));
    const markers = new Map();
    const highlight = id => ({ highlight: !!selected && related.has(id), dim: !!selected && !related.has(id) });
    graph.nodes.forEach(node => {
        const first = (graph.byMember.get(node.id) || [])[0];
        const proof = node.proofs.feedback;
        const label = node.issue ? 'unknown' : node.role === 'loadNode' && first ? first.label :
            node.role === 'junction' ? 'junction' : (proof && proof.label) || 'unknown';
        markers.set(node.id, { ...highlight(node.id), label, selected: node === selected, node: true });
    });
    graph.links.forEach(edge => {
        const paths = graph.byLine.get(edge.id) || [];
        const votes = new Set(paths.map(p => p.issue ? 'unknown' : p.on ? 'powerOn' : 'powerOff'));
        const label = votes.size === 1 ? Array.from(votes)[0] : 'unknown';
        markers.set(edge.id, { ...highlight(edge.id), label, branch: edge.branch });
    });
    return { selected, results, markers };
}
