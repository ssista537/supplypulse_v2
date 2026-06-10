import { useMemo, useState } from 'react';
import { addDays, parseISO } from 'date-fns';
import { useData } from '@/contexts/DataContext';
import { enrichPOs, fmtDate } from '@/services/analytics';
import { PageHeader, EmptyState, RiskBadge, Spinner, StatCard } from '@/components/ui';
import type { RiskStatus } from '@/types';

export default function WhatIf() {
  const { pos, shipments, inventory, sales, ready } = useData();
  const suppliers = useMemo(() => [...new Set(pos.map(p => p.supplier))].sort(), [pos]);
  const [supplier, setSupplier] = useState('all');
  const [delay, setDelay] = useState(7);
  const [demandPct, setDemandPct] = useState(0);

  const enriched = useMemo(() => enrichPOs(pos, shipments), [pos, shipments]);
  const open = enriched.filter(p => !p.delivered);

  const simulated = useMemo(() => {
    const t = new Date(new Date().toDateString());
    return open.map(p => {
      const hit = supplier === 'all' || p.supplier === supplier;
      const basePred = p.predicted_delivery ? parseISO(p.predicted_delivery) : parseISO(p.requested_delivery_date);
      const simPred = hit ? addDays(basePred, delay) : basePred;
      const req = parseISO(p.requested_delivery_date);
      let risk: RiskStatus = 'On track';
      let days_late: number | undefined;
      if (t > req) { risk = 'Delayed'; days_late = Math.round((+t - +req) / 86400000); }
      else if (simPred > req) { risk = 'At risk'; days_late = Math.round((+simPred - +req) / 86400000); }
      return { ...p, sim_predicted: fmtDate(simPred), sim_risk: risk, sim_days_late: days_late, affected: hit };
    });
  }, [open, supplier, delay]);

  const coverage = useMemo(() => {
    const t = new Date(new Date().toDateString());
    const cutoff = fmtDate(addDays(t, -90));
    return inventory.map(i => {
      const recent = sales.filter(s => s.sku === i.sku && s.sale_date >= cutoff);
      const daily = (recent.reduce((a, s) => a + Number(s.quantity_sold), 0) / 90) * (1 + demandPct / 100);
      if (daily <= 0) return null;
      const base = Number(i.quantity_on_hand) / ((recent.reduce((a, s) => a + Number(s.quantity_sold), 0) / 90) || 1);
      const sim = Number(i.quantity_on_hand) / daily;
      return { sku: i.sku, description: i.description ?? '', base: +base.toFixed(0), sim: +sim.toFixed(0) };
    }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => a.sim - b.sim);
  }, [inventory, sales, demandPct]);

  const newlyAtRisk = simulated.filter(p => p.affected && p.risk === 'On track' && p.sim_risk !== 'On track').length;

  if (!ready) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;
  if (!open.length && !inventory.length) return (
    <>
      <PageHeader title="What-if scenarios" />
      <EmptyState title="Nothing to simulate yet" body="Import purchase orders and inventory first, then stress-test supplier delays and demand spikes here." />
    </>
  );

  return (
    <>
      <PageHeader title="What-if scenarios" sub="Stress-test before reality does. Nothing here is saved — slide, look, breathe." />
      <div className="card p-4 mb-4 grid sm:grid-cols-3 gap-4">
        <div>
          <label className="label">Supplier slips…</label>
          <select className="input" value={supplier} onChange={e => setSupplier(e.target.value)}>
            <option value="all">Every supplier</option>
            {suppliers.map(s => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="label">…by {delay} days</label>
          <input type="range" min={0} max={45} value={delay} onChange={e => setDelay(Number(e.target.value))} className="w-full accent-pulse-600 mt-2" />
        </div>
        <div>
          <label className="label">Demand {demandPct >= 0 ? 'spikes' : 'drops'} {demandPct}%</label>
          <input type="range" min={-50} max={100} step={5} value={demandPct} onChange={e => setDemandPct(Number(e.target.value))} className="w-full accent-pulse-600 mt-2" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
        <StatCard label="Open POs affected" value={simulated.filter(p => p.affected).length} />
        <StatCard label="Newly at risk" value={newlyAtRisk} tone={newlyAtRisk ? 'warn' : 'good'} hint="On track → at risk under this scenario" />
        <StatCard label="SKUs under 14d cover" value={coverage.filter(c => c.sim < 14).length} tone={coverage.some(c => c.sim < 14) ? 'bad' : 'good'} hint="At simulated demand" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card overflow-x-auto">
          <p className="text-sm font-semibold p-3 pb-1">Open POs under scenario</p>
          <table className="w-full min-w-[480px]">
            <thead><tr><th className="th">PO</th><th className="th">Supplier</th><th className="th text-right">Now</th><th className="th text-right">Scenario</th></tr></thead>
            <tbody>
              {simulated.slice(0, 40).map(p => (
                <tr key={`${p.po_number}-${p.sku}`} className={p.affected ? '' : 'opacity-50'}>
                  <td className="td font-mono">{p.po_number}<br /><span className="text-xs text-[rgb(var(--text-3))]">{p.sku}</span></td>
                  <td className="td">{p.supplier}</td>
                  <td className="td text-right"><RiskBadge risk={p.risk} daysLate={p.days_late} /></td>
                  <td className="td text-right"><RiskBadge risk={p.sim_risk} daysLate={p.sim_days_late} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card overflow-x-auto">
          <p className="text-sm font-semibold p-3 pb-1">Days of cover at simulated demand</p>
          <table className="w-full min-w-[420px]">
            <thead><tr><th className="th">SKU</th><th className="th text-right">Cover today</th><th className="th text-right">Cover in scenario</th></tr></thead>
            <tbody>
              {coverage.slice(0, 40).map(c => (
                <tr key={c.sku}>
                  <td className="td font-mono">{c.sku}<br /><span className="text-xs text-[rgb(var(--text-3))]">{c.description}</span></td>
                  <td className="td text-right num">{c.base}d</td>
                  <td className={`td text-right num font-medium ${c.sim < 14 ? 'text-red-600 dark:text-red-400' : c.sim < 30 ? 'text-amber-600 dark:text-amber-400' : ''}`}>{c.sim}d</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
