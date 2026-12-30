import React, { useEffect, useMemo, useState } from 'react';
import { t } from '../i18n';
import { detailFavoriteKey } from './dataDetailsFavorites';
import { formatDetailValue } from './dataDetailsView';

const isAbnormalSignalText = value => {
    const raw = String(value == null ? '' : value).trim();
    return raw !== '' && raw !== '--';
};

export default function DataDetailsCardView({
    model,
    rowsCount,
    view,
    favoriteKeys,
    onToggleFavorite,
    onOpenHistory,
    loading,
    hasError,
    emptyKey,
    tabName,
    resetTick = 0,
    onSubFilterChange,
}) {
    const [sectionFilter, setSectionFilter] = useState('all');
    const [highLoadOnly, setHighLoadOnly] = useState(false);

    useEffect(() => {
        if (resetTick > 0) {
            setSectionFilter('all');
            setHighLoadOnly(false);
        }
    }, [resetTick]);

    useEffect(() => {
        if (typeof onSubFilterChange === 'function') {
            onSubFilterChange(highLoadOnly || sectionFilter !== 'all');
        }
    }, [highLoadOnly, sectionFilter, onSubFilterChange]);

    const filteredEntities = useMemo(() => {
        if (!highLoadOnly) return model.entityCards;
        return model.entityCards.filter(card => card.hasAlarm || card.isHighLoad || card.hasStale);
    }, [model.entityCards, highLoadOnly]);

    const filteredThreePhase = useMemo(() => {
        if (!highLoadOnly) return model.threePhaseTables;
        return model.threePhaseTables.filter(table => table.hasAlarm);
    }, [model.threePhaseTables, highLoadOnly]);

    const filteredMetrics = useMemo(() => {
        if (!highLoadOnly) return model.metricCards;
        return model.metricCards.filter(item =>
            item.row.status === 'alarm'
            || item.stale
            || (item.bar && (item.bar.tone === 'danger' || item.bar.tone === 'warn')));
    }, [model.metricCards, highLoadOnly]);

    const filteredSignals = useMemo(() => {
        if (!highLoadOnly) return model.signalRows;
        return model.signalRows.filter(item => item.row.status === 'alarm' || item.tone === 'danger' || item.stale);
    }, [model.signalRows, highLoadOnly]);

    const availableSections = useMemo(() => {
        const list = [];
        if (filteredEntities.length > 0) list.push({ key: 'entities', count: filteredEntities.length });
        if (filteredThreePhase.length > 0) list.push({ key: 'threePhase', count: filteredThreePhase.length });
        if (filteredMetrics.length > 0) list.push({ key: 'metrics', count: filteredMetrics.length });
        if (filteredSignals.length > 0) list.push({ key: 'signals', count: filteredSignals.length });
        return list;
    }, [filteredEntities.length, filteredThreePhase.length, filteredMetrics.length, filteredSignals.length]);

    const activeSection = sectionFilter === 'all' || availableSections.some(item => item.key === sectionFilter)
        ? sectionFilter : 'all';

    const showEntities = filteredEntities.length > 0 && (activeSection === 'all' || activeSection === 'entities');
    const showThreePhase = filteredThreePhase.length > 0 && (activeSection === 'all' || activeSection === 'threePhase');
    const showMetrics = filteredMetrics.length > 0 && (activeSection === 'all' || activeSection === 'metrics');
    const showSignals = filteredSignals.length > 0 && (activeSection === 'all' || activeSection === 'signals');
    const visibleCount = (showEntities ? filteredEntities.length : 0)
        + (showThreePhase ? filteredThreePhase.length : 0)
        + (showMetrics ? filteredMetrics.length : 0)
        + (showSignals ? filteredSignals.length : 0);

    const hasHighlightableItems = model.entityCards.length > 0 || model.metricCards.some(item => item.bar) || model.signalRows.length > 0;

    const renderFavoriteButton = row => {
        const key = detailFavoriteKey(row && row.history);
        const pressed = Boolean(key && favoriteKeys.has(key));
        const label = t(pressed ? 'dataDetails.favorites.remove' : 'dataDetails.favorites.add').replace('{name}', row.name);
        return <button
            type="button"
            className="data-details-favorite data-details-card-star"
            disabled={!key}
            aria-pressed={pressed}
            title={label}
            aria-label={label}
            onClick={() => onToggleFavorite(row.history)}
        >{pressed ? '★' : '☆'}</button>;
    };

    const renderValueTrigger = (row, className, displayValue) => {
        const formatted = displayValue !== undefined ? displayValue : formatDetailValue(row.value, view.decimals);
        if (!row.history) return <span className={className}>{formatted}</span>;
        return <button
            type="button"
            className={`data-details-history-open data-details-value-history ${className || ''}`.trim()}
            title={t('dataDetails.history.openValueFor').replace('{name}', row.name)}
            aria-label={t('dataDetails.history.openValueFor').replace('{name}', row.name)}
            onClick={() => onOpenHistory(row.history)}
        >{formatted}</button>;
    };

    const renderStatusLabel = row => {
        if (row.status === 'alarm') return t('dataDetails.statusLabels.alarm');
        if (row.status === 'noData') return t('dataDetails.statusLabels.noData');
        if (isAbnormalSignalText(row.value) && row.value !== '0' && row.value !== '1') return row.value;
        return t('dataDetails.statusLabels.' + (row.status || 'unknown'));
    };

    return <div className="data-details-cards-scroll data-details-table-scroll" role="tabpanel" aria-label={tabName || t('dataDetails.title')} aria-busy={loading}>
        {(availableSections.length > 1 || (hasHighlightableItems && rowsCount > 0)) && <div className="data-details-section-bar">
            {availableSections.length > 1 && <div className="data-details-section-pills" role="group" aria-label={t('dataDetails.sections.all')}>
                <button
                    type="button"
                    className={`data-details-section-pill${activeSection === 'all' ? ' is-active' : ''}`}
                    aria-pressed={activeSection === 'all'}
                    onClick={() => setSectionFilter('all')}
                >{t('dataDetails.sections.all')}<span>{rowsCount}</span></button>
                {availableSections.map(item => <button
                    type="button"
                    key={item.key}
                    className={`data-details-section-pill${activeSection === item.key ? ' is-active' : ''}`}
                    aria-pressed={activeSection === item.key}
                    onClick={() => setSectionFilter(item.key)}
                >{t('dataDetails.sections.' + item.key)}<span>{item.count}</span></button>)}
            </div>}
            {hasHighlightableItems && <button
                type="button"
                className={`data-details-highload-toggle${highLoadOnly ? ' is-active' : ''}`}
                aria-pressed={highLoadOnly}
                onClick={() => setHighLoadOnly(value => !value)}
            >{t('dataDetails.highLoadOnly')}</button>}
        </div>}

        <div className="data-details-cards-body">
            {showEntities && <section className="data-details-card-section" data-section="entities">
                {availableSections.length > 1 && <h3 className="data-details-section-title">
                    <span>{t('dataDetails.sections.entities')}</span>
                    <small>{filteredEntities.length}</small>
                </h3>}
                <div className="data-details-entity-grid">
                    {filteredEntities.map(card => {
                        const primaryRow = card.primaryItem.row;
                        const loadRow = card.loadItem ? card.loadItem.row : null;
                        const badgeText = card.hasAlarm
                            ? (card.alarmItem && card.alarmItem.metricLabel
                                ? `${card.alarmItem.metricLabel}${t('dataDetails.statusLabels.alarm')}`
                                : t('dataDetails.statusLabels.alarm'))
                            : card.statusItem
                                ? renderStatusLabel(card.statusItem.row)
                                : t('dataDetails.statusLabels.' + (primaryRow.status || 'normal'));
                        const badgeStatusClass = card.hasAlarm ? 'data-details-status-alarm'
                            : card.badgeTone === 'good' ? 'data-details-status-normal'
                                : card.badgeTone === 'warn' ? 'data-details-status-noData' : '';
                        const cardClasses = [
                            'data-details-entity-card',
                            card.hasAlarm ? 'is-alarm' : card.badgeTone === 'warn' ? 'is-warn' : '',
                            card.hasFavorite ? 'is-favorite' : '',
                        ].filter(Boolean).join(' ');

                        return <article key={card.key} className={cardClasses} data-entity-card={card.entityName}>
                            <header className="data-details-entity-head">
                                <div className="data-details-entity-title-wrap">
                                    <strong className="data-details-entity-name" title={card.entityName}>{card.entityName}</strong>
                                    {model.multipleDevices && card.deviceName && <span className="data-details-device-chip">{card.deviceName}</span>}
                                </div>
                                <div className="data-details-entity-actions">
                                    {renderFavoriteButton(primaryRow)}
                                    <span className={`data-details-pill tone-${card.badgeTone} ${badgeStatusClass}`.trim()}>
                                        <i aria-hidden="true" />
                                        {badgeText}
                                    </span>
                                </div>
                            </header>

                            <div className="data-details-entity-hero">
                                <div className="data-details-entity-primary">
                                    {renderValueTrigger(primaryRow, 'data-details-hero-num data-details-value')}
                                    {primaryRow.unit && <span className="data-details-hero-unit">{primaryRow.unit}</span>}
                                    {!loadRow && <span className="data-details-hero-label">{card.primaryItem.metricLabel}</span>}
                                </div>
                                {loadRow && <div className={`data-details-entity-load tone-${card.bar ? card.bar.tone : 'good'}`}>
                                    <span>{card.loadItem.metricLabel}</span>
                                    {renderValueTrigger(loadRow, 'data-details-load-num', `${formatDetailValue(loadRow.value, view.decimals)}${loadRow.unit || ''}`)}
                                </div>}
                            </div>

                            {card.bar && <div className="data-details-progress-track" aria-hidden="true">
                                <div className={`data-details-progress-fill tone-${card.bar.tone}`} style={{ width: `${Math.max(4, card.bar.percent)}%` }} />
                            </div>}

                            {card.subItems.length > 0 && <div className="data-details-entity-subs">
                                {card.subItems.map(item => <div key={item.row.id} className={`data-details-sub-metric${item.row.status === 'alarm' ? ' is-alarm' : ''}`}>
                                    <span className="data-details-sub-label" title={item.row.name}>{item.metricLabel}</span>
                                    <span className="data-details-sub-val">
                                        {renderValueTrigger(item.row, 'data-details-sub-num data-details-value')}
                                        {item.row.unit && <small>{item.row.unit}</small>}
                                    </span>
                                </div>)}
                            </div>}
                        </article>;
                    })}
                </div>
            </section>}

            {showThreePhase && <section className="data-details-card-section" data-section="threePhase">
                {availableSections.length > 1 && <h3 className="data-details-section-title">
                    <span>{t('dataDetails.sections.threePhase')}</span>
                    <small>{filteredThreePhase.length}</small>
                </h3>}
                <div className={`data-details-3p-grid${filteredThreePhase.length === 1 ? ' is-single' : ''}`}>
                    {filteredThreePhase.map(table => <article key={table.key} className={`data-details-3p-card${table.hasAlarm ? ' is-alarm' : ''}`}>
                        <header className="data-details-3p-head">
                            <div className="data-details-3p-title-wrap">
                                <strong>{table.title || t('dataDetails.threePhaseDefault')}</strong>
                                {model.multipleDevices && table.deviceName && <span className="data-details-device-chip">{table.deviceName}</span>}
                            </div>
                            {table.badges.length > 0 && <div className="data-details-3p-badges">
                                {table.badges.map(badge => <span key={badge.row.id} className="data-details-3p-badge">
                                    <span>{badge.label}</span>
                                    {renderValueTrigger(badge.row, 'data-details-3p-badge-val', `${formatDetailValue(badge.row.value, view.decimals)}${badge.row.unit ? ' ' + badge.row.unit : ''}`)}
                                </span>)}
                            </div>}
                        </header>
                        <div className="data-details-3p-table-wrap">
                            <table className="data-details-3p-table">
                                <thead>
                                    <tr>
                                        <th>{t('dataDetails.phaseCols.metric')}</th>
                                        <th>{t('dataDetails.phaseCols.a')}</th>
                                        <th>{t('dataDetails.phaseCols.b')}</th>
                                        <th>{t('dataDetails.phaseCols.c')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {table.rows.map(metric => <tr key={`${metric.isLine ? 'L' : 'P'}-${metric.label}`}>
                                        <td className="data-details-3p-label">{metric.label}</td>
                                        {metric.phases.map((cell, phaseIndex) => <td key={phaseIndex} className={`data-details-3p-cell${cell && cell.status === 'alarm' ? ' is-alarm' : ''}`}>
                                            {cell ? <span className="data-details-3p-val-wrap">
                                                {renderValueTrigger(cell, 'data-details-value')}
                                                {cell.unit && <small>{cell.unit}</small>}
                                            </span> : '—'}
                                        </td>)}
                                    </tr>)}
                                </tbody>
                            </table>
                        </div>
                    </article>)}
                </div>
            </section>}

            {showMetrics && <section className="data-details-card-section" data-section="metrics">
                {availableSections.length > 1 && <h3 className="data-details-section-title">
                    <span>{t('dataDetails.sections.metrics')}</span>
                    <small>{filteredMetrics.length}</small>
                </h3>}
                <div className="data-details-metric-grid">
                    {filteredMetrics.map(({ row, bar, stale }) => {
                        const isAlarm = row.status === 'alarm';
                        const isFav = favoriteKeys.has(detailFavoriteKey(row.history));
                        const tone = isAlarm ? 'danger' : bar ? bar.tone : stale ? 'warn' : 'info';
                        return <article key={row.id} className={`data-details-metric-card tone-${tone}${isAlarm ? ' is-alarm' : ''}${isFav ? ' is-favorite' : ''}`}>
                            <header className="data-details-metric-head">
                                <span className="data-details-metric-name" title={row.name}>
                                    {row.history ? <button type="button" className="data-details-history-open" onClick={() => onOpenHistory(row.history)}
                                        aria-label={t('dataDetails.history.openFor').replace('{name}', row.name)}>{row.name}</button> : row.name}
                                </span>
                                {renderFavoriteButton(row)}
                            </header>
                            <div className="data-details-metric-main">
                                {renderValueTrigger(row, `data-details-metric-num data-details-value tone-${tone}`)}
                                {row.unit && <span className="data-details-metric-unit">{row.unit}</span>}
                            </div>
                            {bar && <div className="data-details-progress-track" aria-hidden="true">
                                <div className={`data-details-progress-fill tone-${bar.tone}`} style={{ width: `${Math.max(4, bar.percent)}%` }} />
                            </div>}
                            {(isAlarm || stale || row.status === 'noData' || (model.multipleDevices && row.deviceName)) && <footer className="data-details-metric-foot">
                                {model.multipleDevices && row.deviceName && <span className="data-details-device-chip">{row.deviceName}</span>}
                                {isAlarm && <span className="data-details-status data-details-status-alarm"><i />{t('dataDetails.statusLabels.alarm')}</span>}
                                {!isAlarm && row.status === 'noData' && <span className="data-details-status data-details-status-noData"><i />{t('dataDetails.statusLabels.noData')}</span>}
                                {stale && <span className="data-details-status data-details-status-stale">{t('dataDetails.statusLabels.stale')}</span>}
                            </footer>}
                        </article>;
                    })}
                </div>
            </section>}

            {showSignals && <section className="data-details-card-section" data-section="signals">
                {availableSections.length > 1 && <h3 className="data-details-section-title">
                    <span>{t('dataDetails.sections.signals')}</span>
                    <small>{filteredSignals.length}</small>
                </h3>}
                <div className="data-details-signal-grid">
                    {filteredSignals.map(({ row, tone, stale }) => {
                        const isAlarm = row.status === 'alarm' || tone === 'danger';
                        const statusClass = row.status === 'alarm' ? 'data-details-status-alarm'
                            : row.status === 'normal' ? 'data-details-status-normal'
                                : row.status === 'noData' ? 'data-details-status-noData' : '';
                        return <div key={row.id} className={`data-details-signal-item tone-${tone}${isAlarm ? ' is-alarm' : ''}`}>
                            <div className="data-details-signal-left">
                                {renderFavoriteButton(row)}
                                <div className="data-details-signal-name-wrap">
                                    <span className="data-details-signal-name" title={row.name}>
                                        {row.history ? <button type="button" className="data-details-history-open" onClick={() => onOpenHistory(row.history)}
                                            aria-label={t('dataDetails.history.openFor').replace('{name}', row.name)}>{row.name}</button> : row.name}
                                    </span>
                                    {model.multipleDevices && row.deviceName && <span className="data-details-device-chip">{row.deviceName}</span>}
                                    {stale && <span className="data-details-status data-details-status-stale">{t('dataDetails.statusLabels.stale')}</span>}
                                </div>
                            </div>
                            <span className={`data-details-pill tone-${tone} ${statusClass}`.trim()}>
                                <i aria-hidden="true" />
                                {renderStatusLabel(row)}
                            </span>
                        </div>;
                    })}
                </div>
            </section>}

            {!hasError && visibleCount === 0 && <div className="data-details-empty" role="status">
                {t(loading ? 'dataDetails.loading' : highLoadOnly ? 'dataDetails.noMatches' : emptyKey)}
            </div>}
        </div>
    </div>;
}
