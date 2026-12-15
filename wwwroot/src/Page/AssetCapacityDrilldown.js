import React, { useEffect, useState } from 'react';
import { Modal } from 'antd';
import CabinetAssetsControl from './CabinetAssetsControl';
import { cabinetSession } from './cabinetAssetsApi';
import { readAssetChartDetails } from './assetCapacityChartsApi';
import { chartRowLabel, chartText, rankValue } from './assetCapacityChartOptions';
import { equipmentCapacityKind } from './assetCapacityAnalysis';

const display = value => value == null || value === '' ? '\u2014' : value;

function AssetRows({ kind, config, row }) {
    const [part, setPart] = useState('');
    const [page, setPage] = useState(1);
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState(null);
    const keys = JSON.stringify(part ? [part] : row.detailKeys);
    const { assetCategory } = config;
    useEffect(() => {
        let active = true;
        const session = cabinetSession();
        setResult(null);
        readAssetChartDetails(kind, { assetCategory }, JSON.parse(keys), page).then(data => {
            if (active && cabinetSession() === session) setResult({ data });
        }).catch(error => {
            if (active && cabinetSession() === session) setResult({ error: chartText(error.message === 'cabinetAssets.authRequired' ? 'authRequired' : 'loadFailed') });
        });
        return () => { active = false; };
    }, [kind, assetCategory, keys, page, retry]);
    const data = result && result.data;
    const extra = kind === 'assetModel' ? 'model' : kind === 'assetWarranty' ? 'warrantyEnd' : '';
    return <>
        {row.parts && <label className="asset-capacity-part">{chartText('assetTypeFilter')}
            <select value={part} onChange={event => { setPart(event.target.value); setPage(1); }}>
                <option value="">{chartText('allParts')}</option>
                {row.parts.filter(item => item.detailKeys && item.detailKeys.length).map(item =>
                    <option key={item.key} value={item.detailKeys[0]}>{chartRowLabel(kind, item)}</option>)}
            </select>
        </label>}
        {!result && <p role="status">{chartText('loading')}</p>}
        {result && result.error && <p role="alert">{result.error} <button type="button" onClick={() => setRetry(n => n + 1)}>{chartText('refresh')}</button></p>}
        {data && <><div className="asset-capacity-table">
            <table><thead><tr>{['assetName', 'assetNumber', 'assetTypeFilter', 'assetStatusFilter', extra].filter(Boolean).map(text => <th scope="col" key={text}>{chartText(text)}</th>)}</tr></thead>
                <tbody>{data.rows.length ? data.rows.map(item => <tr key={item.id}><td>{display(item.name)}</td><td>{display(item.number)}</td>
                    <td>{display(item.type)}</td><td>{item.status ? chartRowLabel('assetStatus', { name: item.status, key: item.status }) : display(null)}</td>
                    {extra && <td>{display(item[extra])}</td>}</tr>) :
                    <tr><td colSpan={extra ? 5 : 4}>{chartText('noResults')}</td></tr>}</tbody></table>
        </div>
        <div className="asset-capacity-paging">
            <button type="button" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>{chartText('previous')}</button>
            <span>{data.page} / {data.pages} · {chartText('assetsTotal')} {data.total}</span>
            <button type="button" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>{chartText('next')}</button>
        </div></>}
    </>;
}

function ColumnRows({ rows, onOpen }) {
    return <div className="asset-capacity-table"><table>
        <thead><tr>{['cabinet', 'total', 'free', 'longestFree', 'rate'].map(key => <th scope="col" key={key}>{chartText(key)}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.key}><td><button type="button" onClick={() => onOpen(row)}>{row.name}</button>
            {!row.valid && <small>{chartText('unknown')}</small>}</td>
            {['total', 'free', 'longestFree', 'rate'].map(key => <td key={key}>{rankValue(key, row[key])}</td>)}
        </tr>)}</tbody>
    </table></div>;
}

export default function AssetCapacityDrilldown({ kind, config, row, onClose }) {
    const [cabinet, setCabinet] = useState(null);
    const cabinetOnly = kind === 'cabinetRank' || equipmentCapacityKind(kind);
    const activeCabinet = cabinetOnly ? row : cabinet;
    if (activeCabinet) return <CabinetAssetsControl key={activeCabinet.key}
        config={{ cabinetId: activeCabinet.key, cabinetName: activeCabinet.name, refreshSeconds: 0,
            ...(equipmentCapacityKind(kind) ? {} : {
                thresholds: config.thresholds, colors: config.capacityColors, capacityScaleVersion: config.capacityScaleVersion,
            }) }}
        onCloseDetails={cabinetOnly ? onClose : () => setCabinet(null)} />;
    return <Modal open centered title={chartText('viewDetails') + ' · ' + chartRowLabel(kind, row)}
        footer={null} onCancel={onClose} width={820} className="asset-capacity-modal" zIndex={2100}>
        <div className="asset-capacity-dialog" onClick={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}>
            {kind === 'columnCapacity' ? <ColumnRows rows={row.cabinets} onOpen={setCabinet} /> : <AssetRows kind={kind} config={config} row={row} />}
        </div>
    </Modal>;
}
