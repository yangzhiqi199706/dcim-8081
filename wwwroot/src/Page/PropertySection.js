import React from 'react';
import { t } from '../i18n';

export function PropertySection({ title, children }) {
    return <details className="inspector-section" open>
        <summary>{title}<span className="inspector-chevron" aria-hidden="true" /></summary>
        <div className="inspector-section-body">{children}</div>
    </details>;
}

// Retain generated controls and keys, and keep dialogs outside collapsible groups.
export function AttributeSections({ children, firstSectionKeys = [] }) {
    const sections = [], dialogs = [];
    let current = null;
    React.Children.forEach(children, child => {
        if (!React.isValidElement(child)) return;
        const classNames = String(child.props.className || '').split(/\s+/);
        if (classNames.includes('layui-layer')) { dialogs.push(child); return; }
        if (classNames.includes('attrTitle')) {
            current = { key: child.key, title: child.props.children, content: [] };
            sections.push(current);
        } else {
            if (!current) { current = { key: 'data', title: t('inspector.data'), content: [] }; sections.push(current); }
            current.content.push(child);
        }
    });
    const ordered = firstSectionKeys.map(key => sections.find(section => section.key === key)).filter(Boolean);
    ordered.push(...sections.filter(section => !firstSectionKeys.includes(section.key)));
    return <>{ordered.filter(section => section.content.length > 0).map(section => (
        <PropertySection key={section.key} title={section.title}>{section.content}</PropertySection>
    ))}{dialogs}</>;
}
