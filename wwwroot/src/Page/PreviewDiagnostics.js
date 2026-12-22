import React, { useState, useEffect } from 'react';
import { t } from '../i18n';
import './designerAssist.css';

export function monitorRequests() {
    const entries = new Map();
    const start = Date.now();
    return {
        async measure(host, path, request) {
            const key = JSON.stringify([host, path]);
            const previous = entries.get(key);
            const row = { host, path, peak: previous && previous.peak, started: Date.now(), status: 'pending',
                failures: previous ? previous.failures : 0, calls: previous ? previous.calls + 1 : 1 };
            entries.set(key, row);
            let success = false;
            try {
                const result = await request();
                success = !!result && (result.code === undefined || Number(result.code) === 100);
                return result;
            } finally {
                row.status = success ? 'ok' : 'failed';
                if (!success) row.failures++;
                row.finished = Date.now();
                row.peak = Math.max((previous && previous.peak) || 0, row.finished - row.started);
            }
        },
        snapshot() {
            const now = Date.now();
            return { start, now, rows: Array.from(entries.values(), row => ({
                ...row, ms: (row.finished || now) - row.started
            })) };
        }
    };
}

const tr = key => t('assist.' + key);
export default function PreviewDiagnostics({ monitor }) {
    const [visible, setVisible] = useState(false);
    const [, tick] = useState(0);
    useEffect(() => {
        const toggle = e => {
            if (e.ctrlKey && e.altKey && e.code === 'KeyD' && !e.repeat) {
                e.preventDefault();
                setVisible(v => !v);
            } else if (e.key === 'Escape') setVisible(false);
        };
        window.addEventListener('keydown', toggle);
        return () => window.removeEventListener('keydown', toggle);
    }, []);
    useEffect(() => {
        if (!visible) return undefined;
        const timer = setInterval(() => tick(v => v + 1), 500);
        return () => clearInterval(timer);
    }, [visible]);
    if (!visible || !monitor.current) return null;
    const report = monitor.current.snapshot();
    const download = () => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)], {type:'application/json'}));
        link.download = 'VIBuilder-' + report.now + '.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    return <section className="vi-diagnostics" role="dialog" aria-label={tr('diagnostics')}>
        <header><strong>{tr('diagnostics')}</strong>
            <button onClick={download}>{tr('export')}</button>
            <button onClick={() => setVisible(false)}>{t('common.close')}</button>
        </header>
        <p>{tr('scope')} {new Date(report.start).toLocaleTimeString()}</p>
        <table><thead><tr>{['endpoint','status','time','recent','ratio'].map(k => <th key={k}>{tr(k)}</th>)}</tr></thead>
            <tbody>{report.rows.map(row => <tr key={JSON.stringify([row.host,row.path])}>
                <td>{row.path}<small>{row.host || tr('local')}</small></td>
                <td style={{color:row.status === 'failed' ? '#ff8888' : row.status === 'ok' ? '#5eead4' : '#ffcb72'}}>{tr(row.status)}</td>
                <td>{row.ms} / {row.peak === undefined ? '--' : row.peak} ms</td><td>{row.finished ? new Date(row.finished).toLocaleTimeString() : '--'}</td>
                <td>{row.failures} / {row.calls}</td>
            </tr>)}</tbody>
        </table>
        {!report.rows.length && <p>{tr('empty')}</p>}
    </section>;
}
