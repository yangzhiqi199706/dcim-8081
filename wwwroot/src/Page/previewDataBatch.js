export const createEmptyPreviewResponse = () => ({ data: [] });

const assetComponents = new Set(['cabinetAssets', 'assetCapacityChart']);
const decorativeShapes = new Set(['Rect', 'Line', 'Transformer']);
// A page made solely of sample bars already has its data at initial render.
export const isSampleBarOnlyPreview = shapes => {
    let hasBar = false;
    return Array.isArray(shapes) && shapes.every(shape => {
        const attrs = shape && shape.attrs;
        if (!attrs || attrs.dataKey) return false;
        const group = attrs.moduleJson;
        if (!group) return shape.className === 'Rect' && attrs.id === 'canvasBackground';
        if (shape.className !== 'Group' || !group.attrs || !Array.isArray(group.attrs.dataKey)
            || group.attrs.dataKey.length || !Array.isArray(group.children) || group.children.length !== 1) return false;
        const child = group.children[0];
        if (!child || child.className !== 'Echart' || !child.attrs || child.attrs.cat !== 'bar'
            || child.attrs.previewSampleWhenUnbound === false || !Array.isArray(child.attrs.data)) return false;
        hasBar = true;
        return true;
    }) && hasBar;
};

export const isAssetOnlyPreview = shapes => {
    let hasAssets = false;
    return Array.isArray(shapes) && shapes.every(shape => {
        if (!shape || !shape.attrs) return false;
        const module = shape.attrs.moduleJson;
        if (!module) return decorativeShapes.has(shape.className) && !shape.attrs.dataKey;
        if (shape.className !== 'Group' || !Array.isArray(module.children) || module.children.length !== 1 ||
            (module.attrs && module.attrs.dataKey && module.attrs.dataKey.length !== 0)) return false;
        const child = module.children[0];
        if (!child) return false;
        if (assetComponents.has(child.className)) {
            hasAssets = true;
            return true;
        }
        return child.className === 'Rect' || (child.className === 'Text' && child.attrs && child.attrs.name === 'description');
    }) && hasAssets;
};

const resolveFallback = (fallback) => {
    if (typeof fallback === 'function') {
        return fallback();
    }
    return fallback || createEmptyPreviewResponse();
};

const runTaskWithStatus = (task) => {
    let request;
    try {
        request = task.run();
    } catch (error) {
        return Promise.resolve({
            key: task.key,
            value: resolveFallback(task.fallback),
            failed: true
        });
    }

    return Promise.resolve(request)
        .then(value => ({
            key: task.key,
            value: value || resolveFallback(task.fallback),
            failed: false
        }))
        .catch(() => ({
            key: task.key,
            value: resolveFallback(task.fallback),
            failed: true
        }));
};

export const runPreviewDataBatchWithStatus = (tasks) => {
    const enabledTasks = (Array.isArray(tasks) ? tasks : [])
        .filter(task => task && task.key && typeof task.run === 'function');

    return Promise.all(enabledTasks.map(runTaskWithStatus))
        .then(entries => entries.reduce((result, entry) => {
            result.values[entry.key] = entry.value;
            if (entry.failed) result.failedKeys.push(entry.key);
            return result;
        }, { values: {}, failedKeys: [] }));
};

export const runPreviewDataBatch = (tasks) => runPreviewDataBatchWithStatus(tasks)
    .then(result => result.values);

export const mergeSuccessfulPreviewData = (previous, batchResult) => {
    const values = batchResult && batchResult.values ? batchResult.values : {};
    const failedKeys = new Set(batchResult && Array.isArray(batchResult.failedKeys)
        ? batchResult.failedKeys
        : []);

    return Object.keys(values).reduce((result, key) => {
        if (!failedKeys.has(key)) result[key] = values[key];
        return result;
    }, { ...(previous || {}) });
};

export const createNonOverlappingRunner = () => {
    let inFlight = false;

    return async (run) => {
        if (inFlight) {
            return { started: false };
        }

        inFlight = true;
        try {
            return {
                started: true,
                value: await run()
            };
        } finally {
            inFlight = false;
        }
    };
};

// Periodic live polling skips busy ticks. Rare history refreshes must survive a collision.
export const createQueuedRefresh = () => {
    let running = null;
    let queued = null;
    return run => {
        if (running) {
            queued = run;
            return running;
        }
        const drain = async () => {
            let task = run;
            let result;
            try {
                do {
                    try {
                        result = await task();
                    } catch (error) {
                        if (!queued) throw error;
                    }
                    task = queued;
                    queued = null;
                } while (task);
                return { started: true, value: result };
            } finally {
                running = null;
            }
        };
        running = Promise.resolve().then(drain);
        return running;
    };
};

export const createPreviewRefreshChannels = () => ({
    realtime: createNonOverlappingRunner(),
    alarm: createNonOverlappingRunner(),
    param: createNonOverlappingRunner(),
    snmp: createNonOverlappingRunner(),
    background: createQueuedRefresh(),
    historyParam: createQueuedRefresh()
});

export function updateSourceBatch(state, result, host) {
    const failedKeys = new Set(result.failedKeys);
    Object.keys(result.values).forEach(key => {
        const response = result.values[key];
        if (response && (response.failedSourceHosts || []).includes(host)) failedKeys.add(key);
    });
    const batch = { values: result.values, failedKeys: Array.from(failedKeys) };
    state.data = mergeSuccessfulPreviewData(state.data, batch);
    Object.keys(result.values).forEach(key => {
        state.ready.add(key);
        if (failedKeys.has(key)) state.failed.add(key);
        else state.failed.delete(key);
    });
    return { values: state.data, failedKeys: Array.from(state.failed) };
}

export const createSourceState = () => ({
    channels: createPreviewRefreshChannels(), ready: new Set(), failed: new Set(), data: {}
});
