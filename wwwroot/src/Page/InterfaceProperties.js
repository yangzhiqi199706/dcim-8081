import React, { useState } from 'react';
import { SearchOutlined, GroupOutlined } from '@ant-design/icons';
import { t } from '../i18n';
import { getPaletteIcon } from './paletteIcons';

export default function InterfaceProperties({ structure, selectedId, selectedIds, onHover, onSelect }) {
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const query = search.trim().toLocaleLowerCase();
    const matches = item => `${item.label} ${item.id}`.toLocaleLowerCase().includes(query);
    const singles = filter === 'grouped' ? [] : structure.singles.filter(matches);
    const groups = filter === 'ungrouped' ? [] : structure.groups.map(group => ({ ...group, visibleMembers: group.members.filter(matches) }))
        .filter(group => group.visibleMembers.length > 0);
    const total = structure.singles.length + structure.groups.reduce((count, group) => count + group.members.length, 0);
    const visible = singles.length + groups.reduce((count, group) => count + group.visibleMembers.length, 0);
    const isSelected = id => selectedId === id || selectedIds.includes(id);
    const renderItem = (item, grouped) => <button type="button" key={item.id}
        className={`inspector-element ${isSelected(item.id) ? 'selected' : ''}`} aria-pressed={isSelected(item.id)}
        title={`${item.label}\nID: ${item.id}`} onMouseEnter={() => onHover([item.id])} onMouseLeave={() => onHover([])}
        onFocus={() => onHover([item.id])} onBlur={() => onHover([])} onClick={() => onSelect(item.id, grouped)}>
        <span className="inspector-element-icon" aria-hidden="true"><img src={getPaletteIcon(item.shape || {})} alt="" /></span>
        <span className="inspector-element-copy"><strong>{item.label}</strong><small>ID: {item.id}</small></span>
    </button>;
    return <div className="interfaceAttrs inspector-elements">
        <div className="inspector-page-heading"><h2>{t('inspector.pageElements')}</h2><span className="inspector-count">{total}</span></div>
        <label className="inspector-search"><SearchOutlined aria-hidden="true" /><input type="search" value={search}
            aria-label={t('inspector.search')} placeholder={t('inspector.search')} onChange={event => setSearch(event.target.value)} /></label>
        <div className="inspector-segments" role="group" aria-label={t('inspector.filter')}>
            {['all', 'ungrouped', 'grouped'].map(value => <button type="button" key={value} aria-pressed={filter === value}
                onClick={() => setFilter(value)}>{t('inspector.' + value)}</button>)}
        </div>
        {filter !== 'grouped' && <div className="inspector-list-heading">{t('designer.ungroupedElements')}<span>{singles.length}</span></div>}
        {singles.map(item => renderItem(item, false))}
        {filter !== 'ungrouped' && <div className="inspector-list-heading">{t('designer.groupedElements')}<span>{groups.length}</span></div>}
        {groups.map(group => <div key={group.groupId} className="inspector-element-group">
            <button type="button" className={`inspector-group-heading ${group.members.every(item => isSelected(item.id)) ? 'selected' : ''}`}
                title={group.label} onMouseEnter={() => onHover(group.members.map(item => item.id))} onMouseLeave={() => onHover([])}
                onClick={() => onSelect(group.members[0].id, true)}>
                <GroupOutlined aria-hidden="true" /><strong>{group.label}</strong><small>{group.members.length} {t('designer.elementsSuffix')}</small>
            </button>
            {group.visibleMembers.map(item => renderItem(item, true))}
        </div>)}
        {visible === 0 && <div className="inspector-empty" role="status">{t(total === 0 ? 'inspector.noElements' : 'inspector.noMatches')}</div>}
        <div className="inspector-list-footer">{t('inspector.elementCount').replace('{count}', String(total))}</div>
    </div>;
}
