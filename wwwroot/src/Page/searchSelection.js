// A later drag or cut can expand a selection to every member of a group.
// Include a group only when the entire group can be selected safely.
export function getSafeMatches(images, matchedIds) {
    const matches = new Set(matchedIds);
    const counts = new Map();
    const groupsToSkip = new Set();
    const candidates = [];
    let locked = 0;
    images.forEach(shape => {
        if (!shape || shape.id == null) return;
        const id = String(shape.id);
        counts.set(id, (counts.get(id) || 0) + 1);
    });
    images.forEach(shape => {
        if (!shape) return;
        const { id, groupId, moduleJson } = shape;
        const child = moduleJson && moduleJson.children && moduleJson.children[0];
        const matched = id != null && String(id).trim() && matches.has(id) && counts.get(String(id)) === 1;
        if (matched && shape.draggable === false) locked++;
        if (!matched || shape.draggable === false || !child || !child.className || !child.attrs) {
            if (groupId) groupsToSkip.add(groupId);
            return;
        }
        candidates.push(shape);
    });
    const ids = candidates.filter(shape => !groupsToSkip.has(shape.groupId)).map(shape => shape.id);
    return { ids, locked, partial: candidates.length - ids.length };
}
