import { useMemo, useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { reorderSuggestions, runForecast, monthlySales } from '@/services/forecast';
import { downloadCSV, fetchInsight } from '@/services/data';
import { PageHeader, Badge, EmptyState, Modal, Spinner } from '@/components/ui';
import type { ForecastPoint, ReorderSuggestion } from '@/types';
import { Link } from 'react-router-dom';

const urgencyTone = { overdue: 'bad', soon: 'warn', plan: 'neutral' } as const;
const urgencyLabel = { overdue: 'Order now', soon: 'Within 7 days', plan: 'Plan ahead' } as const;

export default function Reorder() {
  const { pos, shipments, inventory, sales, forecasts } = useData();
  const { org } = useAuth();
  const [detail, setDetail] = useState<ReorderSuggestion | null>(null);
  const [ai, setAi] = useState<{ busy: boolean; text: string; cached?: boolean }>({ busy: false, text: '' });

  const fcMap = useMemo(() => {
    const m = new Map<string, ForecastPoint[]>();
    for (const f of forecasts) m.set(f.sku, f.manual_override ?? f.points);
    for (const i of inventory) if (!m.has(i.sku)) {
      const hist = monthlySales(sales, i.sku);
      if (hist.length >= 2) m.set(i.sku, runForecast('ses', hist, { alpha: 0.4 }, 3));
    }
    return m;
  }, [forecasts, inventory, sales]);

  const list = useMemo(() => reorderSuggestions(inventory, sales, pos, shipments, fcMap),
    [inventory, sales, pos, shipments, fcMap]);

  const explain = async (s: ReorderSuggestion) => {
    if (!org) return;
    setAi({ busy: true, text: '' });
    try {
      const r = await fetchInsight(org.id, 'reorder', s.sku, {
        sku: s.sku, description: s.description, qoh: s.qoh, on_order: s.on_order,
        daily_demand: s.daily_demand, days_of_cover: s.days_of_cover,
        lead_time_p50: s.lead_time_p50, lead_time_p90: s.lead_time_p90,
        best_supplier: s.best_supplier, order_by: s.order_by, suggested_qty: s.suggested_qty,
      });
      setAi({ busy: false, text: r.content, cached: r.cached });
    } catch (e) {
      setAi({ busy: false, text: e instanceof Error ? e.message : 'Insight unavailable.' });
    }
  };

  return (
    <>
      <PageHeader title="Reorder advisor" sub="Forecast demand × supplier lead times × stock on hand = what to order, by when."
        actions={list.length ? <button className="btn-ghost" onClick={() => downloadCSV('reorder-suggestions.csv', list as unknown as Record<string, unknown>[])}>Export CSV</button> : undefined} />
      {!list.length ? (
        <EmptyState title="Not enough signal yet"
          body="The advisor needs inventory levels plus sales history or forecasts, and ideally a few delivered POs to learn supplier lead times."
          action={<Link to="/app/import" className="btn-primary">Import data</Link>} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead><tr>
              <th className="th">SKU</th><th className="th">Urgency</th><th className="th text-right">On hand</th>
              <th className="th text-right">On order</th><th className="th text-right">Daily demand</th>
              <th className="th text-right">Cover</th><th className="th text-right">Lead p50/p90</th>
              <th className="th">Supplier</th><th className="th text-right">Order by</th><th className="th text-right">Qty</th><th className="th" />
            </tr></thead>
            <tbody>
              {list.map(s => (
                <tr key={s.sku} className="hover:bg-[rgb(var(--surface-3))]/40">
                  <td className="td"><span className="font-mono font-medium">{s.sku}</span><br /><span className="text-xs text-[rgb(var(--text-3))]">{s.description}</span></td>
                  <td className="td"><Badge tone={urgencyTone[s.urgency]}>{urgencyLabel[s.urgency]}</Badge></td>
                  <td className="td text-right num">{s.qoh.toLocaleString()}</td>
                  <td className="td text-right num">{s.on_order.toLocaleString()}</td>
                  <td className="td text-right num">{s.daily_demand}</td>
                  <td className="td text-right num">{s.days_of_cover}d</td>
                  <td className="td text-right num">{s.lead_time_p50}/{s.lead_time_p90}d</td>
                  <td className="td text-sm">{s.best_supplier ?? '—'}</td>
                  <td className="td text-right num font-medium">{s.order_by}</td>
                  <td className="td text-right num font-medium">{s.suggested_qty.toLocaleString()}</td>
                  <td className="td text-right"><button className="text-sm text-pulse-600 font-medium" onClick={() => { setDetail(s); setAi({ busy: false, text: '' }); }}>Why?</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Why order ${detail.sku}?` : ''}>
        {detail && (
          <div className="space-y-3 text-sm">
            <p>Daily demand is <span className="num font-medium">{detail.daily_demand}</span> units
              {' '}(from {forecasts.some(f => f.sku === detail.sku) ? 'your saved forecast' : 'trailing sales'}).
              On hand + on order = <span className="num font-medium">{(detail.qoh + detail.on_order).toLocaleString()}</span>,
              which covers <span className="num font-medium">{detail.days_of_cover} days</span>.</p>
            <p>{detail.best_supplier ?? 'Your typical supplier'} delivers this in
              {' '}<span className="num font-medium">{detail.lead_time_p50} days</span> typically,
              {' '}<span className="num font-medium">{detail.lead_time_p90} days</span> in the slow case (90th percentile).
              To avoid a stockout even in the slow case, place the order by <span className="num font-medium">{detail.order_by}</span>.</p>
            <p>Suggested quantity <span className="num font-medium">{detail.suggested_qty.toLocaleString()}</span> covers demand over
              lead time plus a 30-day review period, plus safety stock for lead-time variability, minus what you already have and have on order.</p>
            <div className="border-t border-[rgb(var(--line))]/40 pt-3">
              <button className="btn-ghost" onClick={() => explain(detail)} disabled={ai.busy}>
                {ai.busy ? <Spinner /> : 'Explain with AI'}
              </button>
              {ai.text && <p className="mt-3 text-[rgb(var(--text-2))] whitespace-pre-wrap">{ai.text}{ai.cached && <span className="block text-xs text-[rgb(var(--text-3))] mt-1">cached insight — no tokens spent</span>}</p>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
