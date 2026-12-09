import React, {useEffect, useRef, useState} from 'react';
import {t} from '../i18n';
import {recommendCabinetPositions} from './cabinetRacking';

const text = key => t('cabinetAssets.' + key);

export default function CabinetSpacePlanner({summary, enabled, resetKey, activeStart, onLocate, onRack}) {
    const [height, setHeight] = useState('1'), [selected, setSelected] = useState(null);
    const locateRef = useRef(onLocate);
    locateRef.current = onLocate;
    const available = Boolean(enabled && summary && summary.valid);
    const validHeight = /^\d+$/.test(height) && Number(height) >= 1 && summary && Number(height) <= summary.total;
    const spans = available && validHeight ? recommendCabinetPositions(summary, height) : [];
    const selection = activeStart === undefined ? selected : activeStart;
    const current = spans.find(span => span.start === selection);
    useEffect(() => {
        setSelected(null);
        locateRef.current(null);
    }, [summary, enabled, resetKey]);
    const clear = () => {setSelected(null); onLocate(null);};

    return <details className="ca-space-planner">
        <summary>{text('spaceTitle')}</summary>
        <div className="ca-space-controls">
            <label>{text('spaceHeight')} <input aria-label={text('spaceHeight')} inputMode="numeric" maxLength={4}
                value={height} disabled={!available} onChange={event => {setHeight(event.target.value); clear();}}/> U</label>
            <output aria-live="polite">{spans.length} {text('spaceStarts')}</output>
            <button type="button" disabled={!current} onClick={clear}>{text('locateClear')}</button>
            {onRack && <button type="button" disabled={!current} onClick={() => onRack(current.start)}>{text('spaceRack')}</button>}
        </div>
        <p className="ca-hint">{text('spaceAlternatives')}</p>
        {!available ? <p className="ca-warning">{text('operationRefreshHint')}</p>
            : !validHeight ? <p role="alert" className="ca-warning">{text('spaceHeightInvalid')} (1–{summary.total} U)</p>
                : !spans.length ? <p role="status" className="ca-warning">{text('spaceNoFit')}</p>
                    : <div className="ca-space-candidates" aria-label={text('spaceStarts')}>
                        {spans.map(span => <button type="button" key={span.start} data-space-start={span.start}
                            aria-pressed={Boolean(current && span.start === current.start)}
                            onClick={() => {setSelected(span.start); onLocate(span);}}>{span.start}–{span.end} U</button>)}
                    </div>}
    </details>;
}
