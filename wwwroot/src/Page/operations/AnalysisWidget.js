import React from 'react';
import { Field, o } from './shared';
import FaultTimeline, { TimelineEditor } from './FaultTimeline';
import EnergyRanking, { EnergyEditor } from './EnergyRanking';

export function AnalysisEditor({ shape, host, onChange }) {
    const module = shape.moduleJson;
    const kind = module.children[0].className;
    const current = module.attrs[kind] || {};
    const save = next => onChange({ ...shape, moduleJson: { ...module, attrs: { ...module.attrs, [kind]: next } } });
    const Editor = kind === 'faultTimeline' ? TimelineEditor : EnergyEditor;
    return <>
        <div className="attrTitle">{o(kind)}</div>
        <div className="ops-fields">
            <Field label="title"><input value={current.title || ''} onChange={e => save({ ...current, title: e.target.value })} /></Field>
        </div>
        <Editor config={current} host={host} onChange={save} />
    </>;
}

export default function AnalysisWidget({ kind, module, attrs, designMode = false }) {
    const View = kind === 'faultTimeline' ? FaultTimeline : EnergyRanking;
    return <View config={module.attrs[kind]} width={attrs.width} height={attrs.height} designMode={designMode} />;
}
