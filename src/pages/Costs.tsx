import { useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useData } from '@/contexts/DataContext';
import { enrichPOs, costTrends } from '@/services/analytics';
import { PageHeader, EmptyState, Spinner } from '@/components/ui';
import { downloadCSV } from '@/services/data';

const COLORS = ['#534AB7', '#1D9E75', '#D85A30', '#D4537E', '#378ADD', '#BA7517', '#5F5E5A', '#7F77DD'];

export default function Costs() {
  const { pos, shipments, ready } = useData();
  const [mode, setMode] = useState<'bySku' | 'bySupplier'>('bySku');
  const [selected, setSelected] = useState<string[]>([]);

  const trends = useMemo(() => costTrends(enrichPOs(pos, shipments)), [pos, shipments]);
  const list = trends[mode];
  const active = selected.length ? list.filter(x => selected.includes(x.key)) : list.slice(0, 4);

  const months = useMemo(() => {
    const s = new Set<string>();
    for (const item of active) for (const t of item.trend) s.add(t.month);
    return [...s].sort();
  }, [active]);

  const chartData = months.map(month => {
    const row: Record<string, unknown> = { month };
    for (const item of active) {
      const hit = item.trend.find(t => t.month === month);
      if (hit) row[item.key] = hit.avg_landed;
    }
    return row;
  });

  if (!ready) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;
  if (!list.length) return (
    <>
      <PageHeader title="Cost analysis" />
      <EmptyState title="No landed-cost history" body="Landed cost per unit is computed from delivered POs (unit cost + freight + insurance + customs + fees). Record shipments to see trends." />
    </>
  );

  return (
    <>
      <PageHeader title="Cost analysis" sub="Landed cost per unit over time — spot supplier creep before it compounds."
        actions={<button className="btn-ghost" onClick={() => downloadCSV(`landed-cost-${mode}.csv`,
          list.map(x => ({ key: x.key, avg_landed: x.avg_landed, total_qty: x.total_qty, total_cost: x.total_cost })))}>Export</button>} />

      <div className="flex flex-wrap gap-2 mb-3">
        <select className="input w-auto" value={mode} onChange={e => { setMode(e.target.value as 'bySku' | 'bySupplier'); setSelected([]); }}>
          <option value="bySku">By SKU</option><option value="bySupplier">By supplier</option>
        </select>
        {list.slice(0, 8).map((x, i) => {
          const on = selected.length ? selected.includes(x.key) : i < 4;
          return (
            <button key={x.key} onClick={() => setSelected(s => s.includes(x.key) ? s.filter(k => k !== x.key) : [...s, x.key])}
              className={`btn h-8 text-xs border ${on ? 'border-transparent text-white' : 'btn-ghost'}`}
              style={on ? { backgroundColor: COLORS[list.indexOf(x) % COLORS.length] } : undefined}>
              {x.key}
            </button>
          );
        })}
      </div>

      <div className="card p-4 mb-4">
        <div className="h-80">
          <ResponsiveContainer>
            <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(136,135,128,0.2)" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="rgb(var(--text-3))" />
              <YAxis tick={{ fontSize: 11 }} stroke="rgb(var(--text-3))" tickFormatter={v => `$${v}`} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} formatter={(v: number) => `$${v}`} />
              {active.map(item => (
                <Line key={item.key} type="monotone" dataKey={item.key} stroke={COLORS[list.indexOf(item) % COLORS.length]}
                  strokeWidth={2} dot={false} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead><tr>
            <th className="th">{mode === 'bySku' ? 'SKU' : 'Supplier'}</th>
            <th className="th text-right">Avg landed / unit</th>
            <th className="th text-right">Units received</th>
            <th className="th text-right">Total landed cost</th>
            <th className="th text-right">Trend</th>
          </tr></thead>
          <tbody>
            {list.map(x => {
              const first = x.trend[0]?.avg_landed ?? 0, last = x.trend[x.trend.length - 1]?.avg_landed ?? 0;
              const delta = first ? ((last - first) / first) * 100 : 0;
              return (
                <tr key={x.key} className="hover:bg-[rgb(var(--surface-3))]/40">
                  <td className="td font-mono font-medium">{x.key}</td>
                  <td className="td text-right num">${x.avg_landed.toFixed(2)}</td>
                  <td className="td text-right num">{x.total_qty.toLocaleString()}</td>
                  <td className="td text-right num">${x.total_cost.toLocaleString()}</td>
                  <td className={`td text-right num ${delta > 2 ? 'text-red-600 dark:text-red-400' : delta < -2 ? 'text-emerald-600 dark:text-emerald-400' : 'text-[rgb(var(--text-3))]'}`}>
                    {delta >= 0 ? '+' : ''}{delta.toFixed(1)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
