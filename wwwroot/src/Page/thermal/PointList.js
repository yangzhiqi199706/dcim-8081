import { tr } from '../../i18n/dictionaries/thermal.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { remaining } from './bindings.js';

const rackSide = name => {
  if (/\u673a\u67dc\u524d|rack front/i.test(name)) return tr('rack_front');
  if (/\u673a\u67dc\u540e|rack rear/i.test(name)) return tr('rack_rear');
  return '';
};

export default function PointList({
  entries, device, used, all, selected, choose, loading, refresh, query, setQuery, clearSelection,
  collapsed, snapshotTime,
}) {
  const [side, setSide] = useState('');
  const finalMatch = useRef(null);
  const free = useMemo(() => remaining(entries, used, all), [entries, used, all]);
  const results = useMemo(() => remaining(free, used, true, query)
    .filter(e => !side || rackSide(e.binding.name) === side), [free, used, query, side]);
  const total = entries.filter(e => all || e.temperature).length;
  const hasSides = entries.some(e => rackSide(e.binding.name));
  function pick(entry) {
    finalMatch.current = query && results.length === 1 ? { query, key: entry.key } : null;
    choose(entry);
  }
  useEffect(() => {
    if (finalMatch.current && used.has(finalMatch.current.key)) {
      if (finalMatch.current.query === query) setQuery('');
      finalMatch.current = null;
    }
  }, [used, query, setQuery]);
  const nothing = !device ? tr('select_a_device_to_see')
    : !total ? (all ? tr('no_parameters_found_refresh_the') : tr('no_temperature_parameters_expand_other'))
    : !free.length ? tr('all_bound_on_this_layer')
    : side && !query ? side + tr('no_available_items_change_filters')
    : tr('no_matches_adjust_your_search');
  if (collapsed) return <button type="button" onClick={clearSelection}>{tr('change_starting_parameter')}</button>;
  return (
    <div className="tm-choices">
      <div className="tm-list-heading">
        <strong title={snapshotTime ? tr('list_read_at') + ' ' + new Date(snapshotTime).toLocaleTimeString() : ''}>
          {all ? tr('all_parameters') : tr('temperature_parameters')}
        </strong>
        {device && !loading && <span>{tr('available')} {free.length} / {total}</span>}
        <button type="button" onClick={refresh} disabled={loading}>{tr('refresh_list')}</button>
      </div>
      {free.length > 0 && (
        <>
          <input type="search" aria-label={tr('search_parameters')} placeholder={tr('search_e_g_rack_front')}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.repeat && results.length === 1) {
                e.preventDefault();
                pick(results[0]);
              }
            }}
            value={query} onChange={(e) => { setQuery(e.target.value); clearSelection(); }} />
          {hasSides && (
            <div className="tm-row tm-tabs tm-sides">
              {['', tr('rack_front'), tr('rack_rear')].map(s => (
                <button type="button" key={s} aria-pressed={side === s}
                  onClick={() => { setSide(s); clearSelection(); }}>{s || tr('all')}</button>
              ))}
            </div>
          )}
        </>
      )}
      {results.length ? (
        <div className="tm-parameters" role="group" aria-label={tr('available_parameters')} key={query + '|' + side}>
          {results.map(entry => {
            const { binding: b, key, source, raw } = entry;
            return (
              <button type="button" className="tm-option" aria-pressed={key === selected}
                key={key} title={b.name + ' · ' + source + ' · ' + (raw || tr('no_value'))}
                onClick={() => pick(entry)}>
                <span className="tm-option-name">{b.name}</span>
                <span className="tm-option-value">{raw.replace(/\(℃\)$/, '℃') || '—'}</span>
                {entry.duplicate && <small>{source}</small>}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="tm-hint">{loading ? tr('loading_devices_and_parameters') : nothing}</div>
      )}
    </div>
  );
}
