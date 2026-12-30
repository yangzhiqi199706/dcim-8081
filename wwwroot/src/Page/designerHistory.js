const clone = value => JSON.parse(JSON.stringify(value));

// History owns snapshots. Only detached copies may be returned to the mutable editor.
export function createDesignerHistory(limit = 100) {
    let steps = [{ shapes: [], stage: {} }];
    let cursor = 0;
    let lastMove = '';
    function push(snapshot, background = steps[cursor].stage.backgroundImage, stage = {}) {
        const nextStage = { ...steps[cursor].stage, ...stage, backgroundImage: background };
        steps.length = cursor + 1;
        steps.push({ shapes: snapshot, stage: nextStage });
        if (steps.length > limit + 1) steps.shift();
        cursor = steps.length - 1;
        lastMove = '';
    }
    return {
        push,
        background: () => steps[cursor].stage.backgroundImage,
        stage: () => ({ ...steps[cursor].stage }),
        reset(initial = [], background = null, stage = {}) {
            steps = [{ shapes: initial, stage: { ...stage, backgroundImage: background } }];
            cursor = 0;
            lastMove = '';
        },
        move(shapes, key, repeat) {
            const prior = steps[cursor].shapes;
            if (prior.length !== shapes.length || prior.some((shape, i) => shape.id !== shapes[i].id)) {
                push(clone(shapes));
                return;
            }
            const next = prior.map((shape, i) => {
                const { x, y } = shapes[i];
                return shape.x === x && shape.y === y ? shape : { ...shape, x, y };
            });
            if (repeat && key && lastMove === key && cursor > 0) {
                steps[cursor].shapes = next;
            }
            else push(next);
            lastMove = key;
        },
        step(direction) {
            const index = cursor + direction;
            if (index < 0 || index >= steps.length) return null;
            cursor = index;
            lastMove = '';
            return clone(steps[cursor].shapes);
        }
    };
}
