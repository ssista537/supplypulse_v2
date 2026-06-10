import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { enrichPOs, monthlyTrends } from '@/services/analytics';
import { reorderSuggestions, runForecast, monthlySales } from '@/services/forecast';
import { evaluateRules } from '@/services/data';
import { generateSampleData } from '@/services/sampleData';
import { PageHeader, StatCard, RiskBadge, EmptyState, Spinner, Badge } from '@/components/ui';
import type { ForecastPoint } from '@/types';

export default function Dashboard() {
  const { pos, shipments, inventory, sales, rules, forecasts, ready, insertRows, upsertRows, logActivity } = useData();
  const { org } = useAuth();
  const [seeding, setSeeding] = useState(false);

  const enriched = useMemo(() => enrichPOs(pos, shipments), [pos, shipments]);
  const trends = useMemo(() => monthlyTrends(enriched), [enriched]);
  const open = enriched.filter(p => !p.delivered);
  const done = enriched.filter(p => p.delivered);
  const onTimePct = done.length ? Math.round((done.filter(p => p.on_time).length / done.length) * 100) : 0;
  const avgLT = done.length ? (done.reduce((a, p) => a + (p.actual_lead_time ?? 0), 0) / done.length).toFixed(1) : '—';
  const lowStock = inventory.filter(i => i.reorder_point != null && Number(i.quantity_on_hand) <= Number(i.reorder_point));

  const fcMap = useMemo(() => {
    const m = new Map<string, ForecastPoint[]>();
    for (const f of forecasts) m.set(f.sku, f.manual_override ?? f.points);
    for (const i of inventory) if (!m.has(i.sku)) {
      const hist = monthlySales(sales, i.sku);
      if (hist.length >= 2) m.set(i.sku, runForecast('ses', hist, { alpha: 0.4 }, 3));
    }
    return m;
  }, [forecasts, inventory, sales]);

  const suggestions = useMemo(
    () => reorderSuggestions(inventory, sales, pos, shipments, fcMap).slice(0, 5),
    [inventory, sales, pos, shipments, fcMap]);

  const triggered = useMemo(() => evaluateRules(rules, enriched, inventory).slice(0, 4), [rules, enriched, inventory]);
  const atRisk = open.filter(p => p.risk !== 'On track').sort((a, b) => (b.days_late ?? 0) - (a.days_late ?? 0)).slice(0, 6);

  const loadSample = async () => {
    setSeeding(true);
    const d = generateSampleData();
    await insertRows('purchase_orders', d.pos);
    await insertRows('shipments', d.shipments);
    await upsertRows('inventory_items', d.inventory, 'org_id,sku');
    await insertRows('historical_sales', d.sales);
    await upsertRows('supplier_ratings', d.ratings, 'org_id,supplier');
    logActivity('Loaded sample data');
    setSeeding(false);
  };

  if (!ready) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;

  if (!pos.length && !inventory.length) return (
    <>
      <PageHeader title={`Welcome to ${org?.name ?? 'SupplyPulse'}`} sub="Two ways to begin." />
      <EmptyState title="No data yet" body="Import your purchase orders, shipments, inventory, and sales — or load a realistic sample dataset to explore every feature first."
        action={<div className="flex gap-2">
          <button className="btn-primary" onClick={loadSample} disabled={seeding}>{seeding ? <Spinner /> : 'Load sample data'}</button>
          <Link to="/app/import" className="btn-ghost">Import my data</Link>
        </div>} />
    </>
  );

  const urgencyTone = { overdue: 'bad', soon: 'warn', plan: 'neutral' } as const;

  return (
    <>
      <PageHeader title="Dashboard" sub="The pulse of your supply chain, right now." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatCard label="Open POs" value={open.length} hint={`${done.length} delivered`} />
        <StatCard label="On-time rate" value={`${onTimePct}%`} tone={onTimePct < 80 ? 'warn' : 'good'} hint="Delivered POs" />
        <StatCard label="Avg lead time" value={`${avgLT}d`} />
        <StatCard label="Low stock SKUs" value={lowStock.length} tone={lowStock.length ? 'warn' : undefined} hint="At/below reorder point" />
      </div>

      {triggered.length > 0 && (
        <div className="card p-3 mb-4 flex flex-wrap items-center gap-2">
          <Badge tone="warn">Alerts</Badge>
          {triggered.map((t, i) => (
            <span key={i} className="text-sm text-[rgb(var(--text-2))]">
              <span className="font-medium text-[rgb(var(--text-1))]">{t.entity}</span> — {t.message}
            </span>
          ))}
          <Link to="/app/alerts" className="text-sm text-pulse-600 font-medium ml-auto">All alerts →</Link>
        </div>
      )}

      <div className="card p-4 mb-4 border-l-4 border-l-pulse-500 rounded-l-none">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">Reorder advisor</h2>
          <Link to="/app/reorder" className="text-sm text-pulse-600 font-medium">Full analysis →</Link>
        </div>
        {suggestions.length ? (
          <div className="space-y-2">
            {suggestions.map(s => (
              <div key={s.sku} className="flex flex-wrap items-center gap-2 text-sm border-t first:border-t-0 border-[rgb(var(--line))]/40 pt-2 first:pt-0">
                <span className="font-mono font-medium">{s.sku}</span>
                <span className="text-[rgb(var(--text-2))] truncate">{s.description}</span>
                <span className="ml-auto flex items-center gap-2">
                  <Badge tone={urgencyTone[s.urgency]}>Order {s.suggested_qty.toLocaleString()} by {s.order_by}</Badge>
                  {s.best_supplier && <span className="text-xs text-[rgb(var(--text-3))]">{s.best_supplier}</span>}
                </span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-[rgb(var(--text-2))]">All SKUs comfortably covered. Nothing to order right now.</p>}
      </div>

      <div className="grid lg:grid-cols-5 gap-4">
        <div className="card p-4 lg:col-span-3">
          <h2 className="text-sm font-semibold mb-2">At-risk purchase orders</h2>
          {atRisk.length ? (
            <table className="w-full">
              <thead><tr><th className="th pl-0">PO</th><th className="th">Supplier</th><th className="th">SKU</th><th className="th text-right pr-0">Status</th></tr></thead>
              <tbody>{atRisk.map(p => (
                <tr key={`${p.po_number}-${p.sku}`}>
                  <td className="td pl-0 font-mono">{p.po_number}</td>
                  <td className="td">{p.supplier}</td>
                  <td className="td font-mono text-[rgb(var(--text-2))]">{p.sku}</td>
                  <td className="td text-right pr-0"><RiskBadge risk={p.risk} daysLate={p.days_late} /></td>
                </tr>))}</tbody>
            </table>
          ) : <p className="text-sm text-[rgb(var(--text-2))] py-4">No open POs at risk. The line is quiet.</p>}
        </div>
        <div className="card p-4 lg:col-span-2">
          <h2 className="text-sm font-semibold mb-2">Lead time trend <span className="text-[rgb(var(--text-3))] font-normal">(days, monthly)</span></h2>
          <div className="h-44">
            <ResponsiveContainer>
              <LineChart data={trends} margin={{ top: 6, right: 6, bottom: 0, left: -22 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(136,135,128,0.2)" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="rgb(var(--text-3))" />
                <YAxis tick={{ fontSize: 11 }} stroke="rgb(var(--text-3))" />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Line type="monotone" dataKey="avg_lead_time" stroke="#534AB7" strokeWidth={2} dot={false} name="Avg lead time" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <h2 className="text-sm font-semibold mb-1 mt-3">On-time rate <span className="text-[rgb(var(--text-3))] font-normal">(%)</span></h2>
          <div className="h-32">
            <ResponsiveContainer>
              <LineChart data={trends} margin={{ top: 6, right: 6, bottom: 0, left: -22 }}>
                <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="rgb(var(--text-3))" />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} stroke="rgb(var(--text-3))" />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Line type="monotone" dataKey="on_time_pct" stroke="#1D9E75" strokeWidth={2} dot={false} name="On-time %" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </>
  );
}
