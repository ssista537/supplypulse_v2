import { useEffect, useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { useData } from '@/contexts/DataContext';
import { monthlySales, runForecast, METHODS } from '@/services/forecast';
import { PageHeader, EmptyState, Spinner, Badge } from '@/components/ui';
import type { ForecastPoint } from '@/types';

export default function Forecasting() {
  const { sales, inventory, forecasts, upsertRows, logActivity, ready } = useData();
  const skus = useMemo(() => {
    const s = new Set<string>(inventory.map(i => i.sku));
    for (const x of sales) s.add(x.sku);
    return [...s].sort();
  }, [inventory, sales]);

  const [sku, setSku] = useState('');
  const [method, setMethod] = useState<string>('ses');
  const [params, setParams] = useState<Record<string, number>>({ alpha: 0.4 });
  const [horizon, setHorizon] = useState(6);
  const [override, setOverride] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');

  useEffect(() => { if (!sku && skus.length) setSku(skus[0]); }, [skus, sku]);

  const saved = forecasts.find(f => f.sku === sku);
  useEffect(() => {
    if (saved) {
      setMethod(saved.method);
      setParams(saved.parameters ?? {});
      setOverride(Object.fromEntries((saved.manual_override ?? []).map(p => [p.period, p.qty])));
    } else setOverride({});
  }, [sku]); // eslint-disable-line react-hooks/exhaustive-deps

  const hist = useMemo(() => monthlySales(sales, sku), [sales, sku]);
  const points = useMemo(() => runForecast(method, hist, params, horizon), [method, hist, params, horizon]);
  const finalPoints: ForecastPoint[] = points.map(p => ({ period: p.period, qty: override[p.period] ?? p.qty }));

  const chartData = [
    ...hist.map(h => ({ period: h.period, actual: h.qty })),
    ...finalPoints.map(p => ({ period: p.period, forecast: p.qty })),
  ];

  const methodDef = METHODS.find(m => m.id === method) ?? METHODS[1];

  const save = async () => {
    setSaving(true);
    const manual = Object.keys(override).length
      ? points.map(p => ({ period: p.period, qty: override[p.period] ?? p.qty })) : null;
    await upsertRows('forecasts', [{
      sku, method, parameters: params, points, manual_override: manual, updated_at: new Date().toISOString(),
    }], 'org_id,sku');
    logActivity('Saved forecast', 'SKU', sku);
    setSaving(false);
    setSavedAt(new Date().toLocaleTimeString());
  };

  if (!ready) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;
  if (!skus.length) return (
    <>
      <PageHeader title="Forecasting" />
      <EmptyState title="No SKUs to forecast" body="Import sales history or inventory first — forecasting needs at least a couple of months of sales per SKU." />
    </>
  );

  return (
    <>
      <PageHeader title="Forecasting" sub="Statistical demand forecasts, editable by hand. Saved forecasts drive the Reorder advisor."
        actions={<button className="btn-primary" onClick={save} disabled={saving || !hist.length}>{saving ? <Spinner /> : 'Save forecast'}</button>} />
      <div className="flex flex-wrap gap-2 mb-4 items-end">
        <div><label className="label">SKU</label>
          <select className="input w-44" value={sku} onChange={e => setSku(e.target.value)}>{skus.map(s => <option key={s}>{s}</option>)}</select></div>
        <div><label className="label">Method</label>
          <select className="input w-52" value={method} onChange={e => {
            const m = METHODS.find(x => x.id === e.target.value)!;
            setMethod(m.id); setParams(Object.fromEntries(m.params.map(p => [p.id, p.def])));
          }}>{METHODS.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
        {methodDef.params.map(p => (
          <div key={p.id}><label className="label">{p.name}</label>
            <input type="number" className="input w-28" min={p.min} max={p.max} step={'step' in p ? p.step : 1}
              value={params[p.id] ?? p.def} onChange={e => setParams(s => ({ ...s, [p.id]: Number(e.target.value) }))} /></div>
        ))}
        <div><label className="label">Horizon (months)</label>
          <input type="number" className="input w-24" min={1} max={18} value={horizon} onChange={e => setHorizon(Number(e.target.value))} /></div>
        {saved && <Badge tone="info">saved{saved.manual_override ? ' · manual override' : ''}</Badge>}
        {savedAt && <span className="text-xs text-[rgb(var(--text-3))]">Saved {savedAt}</span>}
      </div>

      {hist.length < 2 ? (
        <EmptyState title={`Not enough history for ${sku}`} body="At least two months of sales are needed. Import more sales history for this SKU." />
      ) : (
        <>
          <div className="card p-4 mb-4">
            <div className="h-72">
              <ResponsiveContainer>
                <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(136,135,128,0.2)" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} stroke="rgb(var(--text-3))" />
                  <YAxis tick={{ fontSize: 11 }} stroke="rgb(var(--text-3))" />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="actual" name="Actual sales" stroke="#888780" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="forecast" name="Forecast" stroke="#534AB7" strokeWidth={2} strokeDasharray="6 3" dot />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card p-4">
            <h2 className="text-sm font-semibold mb-2">Manual adjustments <span className="font-normal text-[rgb(var(--text-3))]">— override any month; blank = use the model</span></h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {points.map(p => (
                <div key={p.period}>
                  <label className="label num">{p.period} <span className="text-[rgb(var(--text-3))]">model {p.qty}</span></label>
                  <input type="number" min={0} className="input num" placeholder={String(p.qty)}
                    value={override[p.period] ?? ''}
                    onChange={e => setOverride(o => {
                      const n = { ...o };
                      if (e.target.value === '') delete n[p.period]; else n[p.period] = Number(e.target.value);
                      return n;
                    })} />
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}
