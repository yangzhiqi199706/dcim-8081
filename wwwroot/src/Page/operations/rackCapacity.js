import { normalizeEquipmentCapacity } from '../assetCapacityAnalysis';
import { selectChartCabinets } from '../assetCapacityCharts';
import { recommendCabinetPositions } from '../cabinetRacking';
import { numeric, text } from './values';

export const batchSize = 20;
export const snapshotTtl = 5 * 60000;
export function parseNeeds(input) {
    const height = numeric(input.height), weight = numeric(input.weight);
    const power = numeric(input.power), cooling = numeric(input.cooling);
    if (!Number.isInteger(height) || height <= 0 || height > 1000 ||
        weight == null || weight < 0 || power == null || power < 0 ||
        (text(input.cooling) && (cooling == null || cooling < 0))) return null;
    return { height, weight, power, cooling };
}

export function scopedCabinets(catalog, scope) {
    const selected = selectChartCabinets(catalog,scope);
    const included = new Set(selected.map(c=>c.id));
    const missing = (scope.cabinetIds || []).filter(id=>!included.has(id))
        .map(id=>({ id, name:'#'+id, missing:true }));
    return selected.concat(missing);
}

// At most two cabinets (six HTTP requests) in progress. Stop scheduling when the user leaves.
export async function readRackBatch(cabinets, read, active) {
    if (cabinets.length > batchSize) throw new Error('scope');
    let next = 0, stopped = false;
    const result = [];
    const worker = async () => {
        while (!stopped && active() && next < cabinets.length) {
            const index = next++;
            const cabinet = cabinets[index];
            let snapshot = null;
            if (!cabinet.missing) {
                try {
                    const data = await read(cabinet.id, true);
                    if (data && data.cabinet && text(data.cabinet.id) === cabinet.id &&
                        (!cabinet.serverId || !text(data.cabinet.ServerCode) || text(data.cabinet.ServerCode) === cabinet.serverId) &&
                        (!cabinet.areaId || !text(data.cabinet.AreaId) || text(data.cabinet.AreaId) === cabinet.areaId)) snapshot = data;
                } catch (error) {
                    if (error && /authRequired|operationChanged|paused/.test(error.message)) { stopped = true; throw error; }
                }
            }
            result[index] = { cabinet, snapshot };
        }
    };
    await Promise.all([worker(),worker()]);
    if (!active()) throw new Error('cancelled');
    return result;
}

export function checkCabinet({ cabinet, snapshot }, needs, checks = {}) {
    const rejected = [], unknown = [];
    const result = { cabinet, rejected, unknown, status:'rackPending', positions:[] };
    if (!snapshot) {
        unknown.push(cabinet.missing ? 'rackMissing' : 'rackNoData');
        return result;
    }
    const { summary, capacityMetrics } = snapshot;
    const power = normalizeEquipmentCapacity('cabinetPower',capacityMetrics);
    const weight = normalizeEquipmentCapacity('cabinetWeight',capacityMetrics);
    const positions = summary && summary.valid ? recommendCabinetPositions(summary,needs.height) : [];
    if (!summary || !summary.valid) unknown.push('rackSlotError');
    else if (!positions.length) rejected.push('rackSpace');
    if (!power) unknown.push('rackPowerMissing');
    else if (power.remaining < needs.power) rejected.push('rackPowerShort');
    if (!weight) unknown.push('rackMassMissing');
    else if (weight.remaining < needs.weight) rejected.push('rackMassShort');
    const measured = numeric(checks.measured);
    const cooling = numeric(checks.cooling);
    if (measured == null || measured < 0) unknown.push('rackLiveMissing');
    else if (power && measured + power.reserved + needs.power > power.total + 1e-9) rejected.push('rackLiveShort');
    if (needs.cooling == null || cooling == null || cooling < 0) unknown.push('rackCoolMissing');
    else if (cooling < needs.cooling) rejected.push('rackCoolShort');
    if (checks.feed === 'no') rejected.push('rackFeedShort');
    else if (checks.feed !== 'yes') unknown.push('rackFeedMissing');
    const status = rejected.length ? 'rackRejected' : unknown.length ? 'rackPending' : 'rackPass';
    return { ...result, status, positions, summary, power, weight, checkedAt:snapshot.checkedAt };
}
