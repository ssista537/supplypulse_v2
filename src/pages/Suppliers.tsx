import { useMemo, useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { enrichPOs, supplierPerformance } from '@/services/analytics';
import { fetchInsight } from '@/services/data';
import { PageHeader, Stars, EmptyState, Spinner, Badge } from '@/components/ui';
import type { SupplierPerf } from '@/types';

export default function Suppliers() {
  const { pos, shipments, ratings, upsertRows, logActivity, ready } = useData();
  const { org } = useAuth();
  const [ai, setAi] = useState<Record<string, { busy: boolean; text: string; cached?: boolean }>>({});

  const perf = useMemo(() => supplierPerformance(enrichPOs(pos, shipments), ratings), [pos, shipments, ratings]);

  const rate = async (supplier: string, field: 'quality_rating' | 'communication_rating', value: number) => {
    const existing = ratings.find(r => r.supplier === supplier);
    await upsertRows('supplier_ratings', [{
      supplier,
      quality_rating: field === 'quality_rating' ? value : existing?.quality_rating ?? null,
      communication_rating: field === 'communication_rating' ? value : existing?.communication_rating ?? null,
      updated_at: new Date().toISOString(),
    }], 'org_id,supplier');
    logActivity('Rated supplier', 'Supplier', supplier);
  };

  const explain = async (p: SupplierPerf) => {
    if (!org) return;
    setAi(a => ({ ...a, [p.supplier]: { busy: true, text: '' } }));
    try {
      const r = await fetchInsight(org.id, 'supplier', p.supplier, {
        supplier: p.supplier, avg_lead_time: +p.avg_lead_time.toFixed(1),
        p50_lead_time: +p.p50_lead_time.toFixed(0), p90_lead_time: +p.p90_lead_time.toFixed(0),
        on_time_pct: +p.on_time_pct.toFixed(0), qty_accuracy_pct: +p.qty_accuracy_pct.toFixed(0),
        completed: p.completed, open: p.open,
        quality_rating: p.quality_rating, communication_rating: p.communication_rating,
      });
      setAi(a => ({ ...a, [p.supplier]: { busy: false, text: r.content, cached: r.cached } }));
    } catch (e) {
      setAi(a => ({ ...a, [p.supplier]: { busy: false, text: e instanceof Error ? e.message : 'Insight unavailable.' } }));
    }
  };

  if (!ready) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;

  return (
    <>
      <PageHeader title="Suppliers" sub="Scorecards built from your delivered POs — lead times, reliability, and your team's ratings." />
      {!perf.length ? (
        <EmptyState title="No supplier history yet" body="Supplier scorecards appear once you have purchase orders. Lead-time stats need delivered POs with recorded shipments." />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {perf.map(p => {
            const a = ai[p.supplier];
            const tone = p.on_time_pct >= 90 ? 'good' : p.on_time_pct >= 75 ? 'warn' : 'bad';
            return (
              <div key={p.supplier} className="card p-4">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <h2 className="font-semibold">{p.supplier}</h2>
                    <p className="text-xs text-[rgb(var(--text-3))]">{p.completed} delivered · {p.open} open</p>
                  </div>
                  {p.completed > 0 && <Badge tone={tone}>{p.on_time_pct.toFixed(0)}% on time</Badge>}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center mb-3">
                  <div className="bg-[rgb(var(--surface-3))]/70 rounded-lg p-2">
                    <p className="text-lg font-display font-semibold num">{p.completed ? p.p50_lead_time.toFixed(0) : '—'}d</p>
                    <p className="text-[11px] text-[rgb(var(--text-3))]">Typical lead (p50)</p>
                  </div>
                  <div className="bg-[rgb(var(--surface-3))]/70 rounded-lg p-2">
                    <p className="text-lg font-display font-semibold num">{p.completed ? p.p90_lead_time.toFixed(0) : '—'}d</p>
                    <p className="text-[11px] text-[rgb(var(--text-3))]">Slow case (p90)</p>
                  </div>
                  <div className="bg-[rgb(var(--surface-3))]/70 rounded-lg p-2">
                    <p className="text-lg font-display font-semibold num">{p.completed ? `${p.qty_accuracy_pct.toFixed(0)}%` : '—'}</p>
                    <p className="text-[11px] text-[rgb(var(--text-3))]">Qty accuracy</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-[rgb(var(--text-2))]">Quality</span>
                  <Stars value={p.quality_rating ?? 0} onChange={v => rate(p.supplier, 'quality_rating', v)} />
                  <span className="text-[rgb(var(--text-2))] ml-2">Communication</span>
                  <Stars value={p.communication_rating ?? 0} onChange={v => rate(p.supplier, 'communication_rating', v)} />
                </div>
                <div className="border-t border-[rgb(var(--line))]/40 mt-3 pt-3">
                  <button className="btn-ghost h-8" onClick={() => explain(p)} disabled={a?.busy}>
                    {a?.busy ? <Spinner /> : 'Explain with AI'}
                  </button>
                  {a?.text && <p className="mt-2 text-sm text-[rgb(var(--text-2))] whitespace-pre-wrap">{a.text}{a.cached && <span className="block text-xs text-[rgb(var(--text-3))] mt-1">cached insight — no tokens spent</span>}</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
