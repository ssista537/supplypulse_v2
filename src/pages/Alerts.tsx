import { FormEvent, useMemo, useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { enrichPOs } from '@/services/analytics';
import { evaluateRules } from '@/services/data';
import { PageHeader, Badge, EmptyState, Modal, Spinner } from '@/components/ui';
import type { AlertRule } from '@/types';

const sevTone = { info: 'info', warning: 'warn', error: 'bad' } as const;

export default function Alerts() {
  const { pos, shipments, inventory, rules, insertRows, upsertRows, deleteRow, logActivity, ready } = useData();
  const [open, setOpen] = useState<AlertRule | 'new' | null>(null);

  const enriched = useMemo(() => enrichPOs(pos, shipments), [pos, shipments]);
  const triggered = useMemo(() => evaluateRules(rules, enriched, inventory), [rules, enriched, inventory]);

  if (!ready) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;

  return (
    <>
      <PageHeader title="Alerts" sub="Evaluated live against your data on every visit — no stale notifications."
        actions={<button className="btn-primary" onClick={() => setOpen('new')}>New rule</button>} />

      <div className="card p-4 mb-4">
        <h2 className="text-sm font-semibold mb-2">Active alerts <span className="font-normal text-[rgb(var(--text-3))]">({triggered.length})</span></h2>
        {triggered.length ? (
          <div className="space-y-1.5">
            {triggered.map((t, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm border-t first:border-t-0 border-[rgb(var(--line))]/40 pt-1.5 first:pt-0">
                <Badge tone={sevTone[t.severity]}>{t.rule_name}</Badge>
                <span className="font-mono font-medium">{t.entity}</span>
                <span className="text-[rgb(var(--text-2))]">{t.message}</span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-[rgb(var(--text-2))]">All quiet. No rules are firing.</p>}
      </div>

      <h2 className="text-sm font-semibold mb-2">Rules</h2>
      {!rules.length ? (
        <EmptyState title="No custom rules yet" body='Built-in low-stock alerts (on hand ≤ reorder point) always run. Add rules like "alert when any Northwind PO is more than 5 days late."'
          action={<button className="btn-primary" onClick={() => setOpen('new')}>Create first rule</button>} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[620px]">
            <thead><tr>
              <th className="th">Name</th><th className="th">Type</th><th className="th">Scope</th>
              <th className="th">Condition</th><th className="th">Severity</th><th className="th">Active</th><th className="th" /><th className="th" />
            </tr></thead>
            <tbody>
              {rules.map(r => (
                <tr key={r.id} className="hover:bg-[rgb(var(--surface-3))]/40">
                  <td className="td font-medium">{r.name}</td>
                  <td className="td">{r.rule_type === 'po_delay' ? 'PO delay' : 'Stock level'}</td>
                  <td className="td text-[rgb(var(--text-2))]">{r.target_supplier ?? r.target_sku ?? 'All'}</td>
                  <td className="td num">{r.condition === 'greater_than' ? '>' : '<'} {r.threshold}{r.rule_type === 'po_delay' ? 'd' : ''}</td>
                  <td className="td"><Badge tone={sevTone[r.severity]}>{r.severity}</Badge></td>
                  <td className="td">
                    <label className="inline-flex items-center cursor-pointer">
                      <input type="checkbox" checked={r.is_active} className="accent-pulse-600"
                        onChange={async e => { await upsertRows('custom_alert_rules', [{ id: r.id, name: r.name, rule_type: r.rule_type, target_sku: r.target_sku, target_supplier: r.target_supplier, condition: r.condition, threshold: r.threshold, severity: r.severity, is_active: e.target.checked }], 'id'); }} />
                    </label>
                  </td>
                  <td className="td text-right"><button className="text-sm text-pulse-600 font-medium" onClick={() => setOpen(r)}>Edit</button></td>
                  <td className="td text-right"><button className="text-sm text-red-600" onClick={async () => {
                    if (r.id && confirm(`Delete rule "${r.name}"?`)) { await deleteRow('custom_alert_rules', r.id); logActivity('Deleted alert rule', undefined, r.name); }
                  }}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RuleModal rule={open} onClose={() => setOpen(null)} onSave={async rec => {
        const isNew = open === 'new';
        const err = isNew ? await insertRows('custom_alert_rules', [rec])
          : await upsertRows('custom_alert_rules', [{ ...rec, id: (open as AlertRule).id }], 'id');
        if (!err) logActivity(isNew ? 'Created alert rule' : 'Updated alert rule', undefined, String(rec.name));
        return err;
      }} />
    </>
  );
}

function RuleModal({ rule, onClose, onSave }: { rule: AlertRule | 'new' | null; onClose: () => void; onSave: (r: Record<string, unknown>) => Promise<string | null> }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [type, setType] = useState<'po_delay' | 'stock_level'>('po_delay');
  const v = rule !== 'new' && rule ? rule : undefined;
  const effType = v?.rule_type ?? type;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setErr('');
    const f = new FormData(e.currentTarget);
    const error = await onSave({
      name: f.get('name'), rule_type: f.get('rule_type'),
      target_sku: f.get('target_sku') || null, target_supplier: f.get('target_supplier') || null,
      condition: f.get('condition'), threshold: Number(f.get('threshold')),
      severity: f.get('severity'), is_active: true,
    });
    setBusy(false);
    if (error) setErr(error); else onClose();
  };

  return (
    <Modal open={!!rule} onClose={onClose} title={rule === 'new' ? 'New alert rule' : 'Edit alert rule'}>
      <form onSubmit={submit} className="space-y-3" key={v?.id ?? 'new'}>
        <div><label className="label">Name</label><input name="name" className="input" defaultValue={v?.name} required /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Type</label>
            <select name="rule_type" className="input" defaultValue={v?.rule_type ?? 'po_delay'} onChange={e => setType(e.target.value as 'po_delay' | 'stock_level')}>
              <option value="po_delay">PO delay (days late)</option>
              <option value="stock_level">Stock level (on hand)</option>
            </select></div>
          <div><label className="label">Severity</label>
            <select name="severity" className="input" defaultValue={v?.severity ?? 'warning'}>
              <option value="info">Info</option><option value="warning">Warning</option><option value="error">Error</option>
            </select></div>
          <div><label className="label">Condition</label>
            <select name="condition" className="input" defaultValue={v?.condition ?? 'greater_than'}>
              <option value="greater_than">Greater than</option><option value="less_than">Less than</option>
            </select></div>
          <div><label className="label">Threshold</label><input name="threshold" type="number" step="any" className="input" defaultValue={v?.threshold ?? 5} required /></div>
          <div><label className="label">Limit to SKU <span className="text-[rgb(var(--text-3))]">(optional)</span></label><input name="target_sku" className="input" defaultValue={v?.target_sku ?? ''} /></div>
          {effType === 'po_delay' && <div><label className="label">Limit to supplier <span className="text-[rgb(var(--text-3))]">(optional)</span></label><input name="target_supplier" className="input" defaultValue={v?.target_supplier ?? ''} /></div>}
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save rule'}</button></div>
      </form>
    </Modal>
  );
}
