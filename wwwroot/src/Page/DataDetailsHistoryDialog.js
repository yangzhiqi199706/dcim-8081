import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from 'antd';
import httpsend from '../Assets/httpsend';
import { getLocale, t } from '../i18n';
import { createHistoryRange, formatHistoryRequestTime, loadDetailHistory, validateHistoryRange } from './dataDetailsHistory';
import DataDetailsHistoryChart from './DataDetailsHistoryChart';
import { createHistoryCsv, downloadCsv, exportFilename } from './dataDetailsExport';
import { normalizeDetailView, DETAIL_VIEW_SIZES, formatDetailValue } from './dataDetailsView';
import './DataDetails.css';
import { popupAppearanceProps } from './popupAppearance';

const request = (host, route, payload) => httpsend.getDataFrom(host, route, payload);
const formatTime = time => new Date(time).toLocaleString(getLocale(), { hour12: false });
const localInputTime = time => formatHistoryRequestTime(time).slice(0, 16).replace(' ', 'T');

export default function DataDetailsHistoryDialog({ target, view: displayView, onClose, backgroundColor }) {
    const appearance = popupAppearanceProps(backgroundColor);
    const view = normalizeDetailView(displayView);
    const size = DETAIL_VIEW_SIZES[view.size];
    const formatNumber = value => value == null ? '—' : view.decimals === 'auto' ? value.toLocaleString(getLocale(), { maximumFractionDigits: 3 }) : formatDetailValue(value, view.decimals);
    const targetKey = JSON.stringify(target);
    const parameter = useMemo(() => JSON.parse(targetKey), [targetKey]);
    const [preset, setPreset] = useState('24h');
    const [range, setRange] = useState(() => createHistoryRange('24h'));
    const [startInput, setStartInput] = useState(() => localInputTime(range.start));
    const [endInput, setEndInput] = useState(() => localInputTime(range.end));
    const [validation, setValidation] = useState('');
    const [reload, setReload] = useState(0);
    const [showSamples, setShowSamples] = useState(false);
    const [samplePage, setSamplePage] = useState(1);
    const [state, setState] = useState({ loading: true, error: '', data: null });
    const [exportState, setExportState] = useState(null);

    useEffect(() => {
        let active = true;
        setState({ loading: true, error: '', data: null });
        setSamplePage(1);
        setExportState(null);
        loadDetailHistory(parameter, range, request, () => active).then(data => {
            if (active) setState({ loading: false, error: '', data });
        }).catch(error => {
            if (active) setState({ loading: false, error: error && String(error.message).startsWith('dataDetails.history.') ? error.message : 'dataDetails.history.loadFailed', data: null });
        });
        return () => { active = false; };
    }, [parameter, range, reload]);

    const chooseRange = value => {
        setPreset(value); setValidation('');
        if (value !== 'custom') {
            const next = createHistoryRange(value);
            setRange(next); setStartInput(localInputTime(next.start)); setEndInput(localInputTime(next.end));
        }
    };
    const applyCustom = event => {
        event.preventDefault();
        const next = { start: Date.parse(startInput), end: Date.parse(endInput) };
        const error = validateHistoryRange(next);
        setValidation(error);
        if (!error) setRange(next);
    };
    const data = state.data;
    const pageCount = data ? Math.max(1, Math.ceil(data.samples.length / 100)) : 1;
    const exportHistory = () => {
        try {
            const exportedAt = new Date();
            downloadCsv(exportFilename('history', parameter.name, exportedAt), createHistoryCsv(parameter, data, { exportedAt: exportedAt.getTime(), decimals: view.decimals }));
            setExportState({ count: data.samples.length, failed: false });
        } catch (error) { setExportState({ failed: true }); }
    };

    return <Modal open centered title={t('dataDetails.history.title')} footer={null} onCancel={onClose} width={size.historyWidth}
        zIndex={2100} className={'data-details-dialog data-details-history-dialog ' + appearance.className} style={appearance.style} wrapClassName="data-details-wrap">
        <div className="data-details-history-panel data-details-view" style={{ fontSize: view.fontSize, '--detail-font-size': `${view.fontSize}px`, '--detail-chart-height': `${size.chartHeight}px` }} onWheel={event => event.stopPropagation()} onKeyDown={event => { if (event.key !== 'Escape') event.stopPropagation(); }}>
            <div className="data-details-history-heading"><strong>{parameter.name}</strong><span>{parameter.deviceName || t('dataDetails.customParameter')}{parameter.cmdtype ? ` · ${parameter.cmdtype}` : ''}</span></div>
            {parameter.kind === 'custom' && <p className="data-details-notice">{t('dataDetails.history.dailyHint')}</p>}
            <div className="data-details-history-tools">
                <div className="data-details-history-ranges" role="group" aria-label={t('dataDetails.history.timeRange')}>
                    {['1h', '24h', '7d', 'custom'].map(value => <button key={value} type="button" data-range={value} aria-pressed={preset === value}
                        onClick={() => chooseRange(value)}>{t('dataDetails.history.ranges.' + value)}</button>)}
                </div>
                <button type="button" className="data-details-refresh data-details-history-refresh" disabled={state.loading} onClick={() => {
                    if (preset !== 'custom') {
                        const freshRange = createHistoryRange(preset);
                        setRange(freshRange);
                        setStartInput(localInputTime(freshRange.start));
                        setEndInput(localInputTime(freshRange.end));
                    }
                    setReload(value => value + 1);
                }}>↻ {t(state.loading ? 'dataDetails.refreshing' : 'dataDetails.refresh')}</button>
                <button type="button" className="data-details-refresh data-details-history-export" disabled={state.loading || !data || !data.samples.length} title={t('dataDetails.export.historyHint')}
                    onClick={exportHistory}>{t('dataDetails.export.history')}</button>
            </div>
            {preset === 'custom' && <form className="data-details-history-custom" onSubmit={applyCustom}>
                <label>{t('dataDetails.history.start')}<input type="datetime-local" name="historyStart" value={startInput} onInput={event => setStartInput(event.target.value)} onChange={event => setStartInput(event.target.value)} required /></label>
                <label>{t('dataDetails.history.end')}<input type="datetime-local" name="historyEnd" value={endInput} onInput={event => setEndInput(event.target.value)} onChange={event => setEndInput(event.target.value)} required /></label>
                <button type="submit" className="data-details-refresh">{t('dataDetails.history.query')}</button>
            </form>}
            <p className="data-details-history-applied">{t('dataDetails.history.appliedRange')}：{formatTime(range.start)} — {formatTime(range.end)}</p>
            {(validation || state.error) && <p role="alert" className="data-details-error">{t(validation || state.error)}</p>}
            {exportState && <p className={exportState.failed ? 'data-details-error' : 'data-details-notice'} role={exportState.failed ? 'alert' : 'status'}>{t(exportState.failed ? 'dataDetails.export.failed' : 'dataDetails.export.generated').replace('{count}', String(exportState.count))}</p>}
            {state.loading && <div role="status" className="data-details-empty">{t('dataDetails.history.loading')}</div>}
            {data && <>
                {data.limited && <p className="data-details-notice" role="status">{t('dataDetails.history.limited')}</p>}
                {data.skipped > 0 && <p className="data-details-notice">{t('dataDetails.history.skipped').replace('{count}', String(data.skipped))}</p>}
                <div className="data-details-history-stats">
                    {['latest', 'min', 'max', 'mean'].map(key => <div key={key}><span>{t('dataDetails.history.' + key)}</span><strong>{formatNumber(data.stats[key])}<small>{data.unit}</small></strong></div>)}
                </div>
                {data.stats.count ? <DataDetailsHistoryChart data={data} target={parameter} view={view} backgroundColor={backgroundColor} /> : <div className="data-details-empty" role="status">{t(data.ambiguous ? 'dataDetails.history.ambiguous' : data.skipped ? 'dataDetails.history.nonNumeric' : 'dataDetails.history.noData')}</div>}
                <div className="data-details-footer"><span>{t('dataDetails.history.sampleCount').replace('{count}', String(data.stats.count))}</span><button type="button" className="data-details-history-samples-toggle" aria-expanded={showSamples}
                    onClick={() => setShowSamples(value => !value)}>{t(showSamples ? 'dataDetails.history.hideSamples' : 'dataDetails.history.showSamples')}</button></div>
                {showSamples && <>
                    <div className="data-details-history-samples"><table className="data-details-table"><thead><tr><th scope="col">{t('dataDetails.dataUpdatedAt')}</th><th scope="col">{t('dataDetails.value')}</th><th scope="col">{t('dataDetails.unit')}</th></tr></thead><tbody>
                        {data.samples.slice((samplePage - 1) * 100, samplePage * 100).map(sample => <tr key={sample.time}><td>{formatTime(sample.time)}</td><td>{formatNumber(sample.value)}</td><td>{data.unit || '—'}</td></tr>)}
                    </tbody></table></div>
                    {pageCount > 1 && <div className="data-details-history-pagination"><button type="button" disabled={samplePage === 1} onClick={() => setSamplePage(value => value - 1)}>{t('dataDetails.history.previous')}</button><span>{samplePage} / {pageCount}</span><button type="button" disabled={samplePage === pageCount} onClick={() => setSamplePage(value => value + 1)}>{t('dataDetails.history.next')}</button></div>}
                </>}
            </>}
        </div>
    </Modal>;
}
