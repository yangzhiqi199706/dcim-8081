import React, { useRef, useState } from 'react';
import { resolveI18nToken } from '../i18n';
import { isTextBoxShape } from './textBoxModel';
import { isDataTextShape } from './dataTextInfoCard';
import TextQuickEditDialog from './TextQuickEditDialog';

const textValue = shape => {
    const value = resolveI18nToken(shape.moduleJson.children[0].attrs.text);
    return value == null ? '' : String(value);
};

export default function useTextQuickEdit({ imagesRef, simulationEnabledRef, onSelect, onChange }) {
    const [editing, setEditing] = useState(null);
    const [bindingRequest, setBindingRequest] = useState(null);
    const serial = useRef(0);
    const findEditable = id => {
        const shape = imagesRef.current.find(item => item.id === id);
        return shape && shape.draggable !== false && !simulationEnabledRef.current && isTextBoxShape(shape) ? shape : null;
    };
    const open = (id, action, dimensions) => {
        const shape = findEditable(id);
        if (!shape || !['text', 'binding'].includes(action) || (action === 'binding' && !isDataTextShape(shape))) return;
        onSelect(id);
        const request = { id, serial: ++serial.current };
        if (action === 'binding') {
            setEditing(null);
            setBindingRequest(request);
        } else {
            setBindingRequest(null);
            setEditing({ ...request, initialValue: textValue(shape), dataText: isDataTextShape(shape), dimensions });
        }
    };
    const confirm = value => {
        const shape = editing && findEditable(editing.id);
        setEditing(null);
        if (!shape || value === textValue(shape)) return;
        // Merge only the text into the current shape so an open editor cannot restore stale bindings or geometry.
        const child = shape.moduleJson.children[0];
        onChange({ ...shape, moduleJson: { ...shape.moduleJson,
            children: [{ ...child, attrs: { ...child.attrs, text: value } }] } }, shape.id);
    };
    return {
        open,
        editingId: editing ? editing.id : null,
        bindingRequest,
        consumeBindingRequest: request => setBindingRequest(current => current && current.serial === request.serial ? null : current),
        editor: editing ? <TextQuickEditDialog key={editing.serial} initialValue={editing.initialValue} dataText={editing.dataText}
            shape={findEditable(editing.id)} dimensions={editing.dimensions}
            onConfirm={confirm} onCancel={() => setEditing(null)} /> : null,
    };
}
