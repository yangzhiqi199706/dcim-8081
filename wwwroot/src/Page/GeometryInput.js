import React, { useLayoutEffect, useState } from 'react';

const formatGeometry = value => Number.isFinite(Number(value)) ? Number(value).toFixed(2) : '0.00';

export default function GeometryInput({ value, onChange, onBlur, ...props }) {
    const [draft, setDraft] = useState(() => formatGeometry(value));
    useLayoutEffect(() => {
        // Keep an in-progress numeric draft when its own edit is committed.
        // External canvas geometry still replaces an older draft before paint.
        setDraft(current => current.trim() !== '' && Number(current) === Number(value)
            ? current : formatGeometry(value));
    }, [value]);
    return <input {...props} value={draft} onChange={event => {
        setDraft(event.target.value);
        if (onChange) onChange(event);
    }} onBlur={event => {
        setDraft(formatGeometry(value));
        if (onBlur) onBlur(event);
    }} />;
}
