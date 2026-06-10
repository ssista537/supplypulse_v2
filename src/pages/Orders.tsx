import { FormEvent, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { enrichPOs, fmtDate } from '@/services/analytics';
import { downloadCSV, fetchInsight } from '@/services/data';
import { supabase } from '@/lib/supabase';
import { PageHeader, RiskBadge, Modal, EmptyState, Spinner } from '@/components/ui';
import type { EnrichedPO, Note } from '@/types';

export default function Orders() {
  const { pos, shipments, insertRows, logActivity, ready } = useData();
  const { org, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [status, setStatus] = useState('all');
  const [supplier, setSupplier] = useState('all');
  const [addOpen, setAddOpen] = useState<'po' | 'shipment' | null>(null);
  const [detail, setDetail] = useState<EnrichedPO | null>(null);

  const enriched = useMemo(() => enrichPOs(pos, shipments), [pos, shipments]);
  const suppliers = useMemo(() => [...new Set(pos.map(p => p.supplier))].sort(), [pos]);

  const filtered = enriched.filter(p => {
    if (q && !`${p.po_number} ${p.sku} ${p.supplier} ${p.sku_description}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (supplier !== 'all' && p.supplier !== supplier) return false;
    if (status === 'open') return !p.delivered;
    if (status === 'delivered') return p.delivered;
    if (status === 'risk') return p.risk === 'At risk' || p.risk === 'Delayed';
    return true;
  });

  if (!ready) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;

  return (
    <>
      <PageHeader title="Purchase orders" sub={`${enriched.filter(p => !p.delivered).length} open · ${enriched.length} total lines`}
        actions={<>
          <button className="btn-ghost" onClick={() => downloadCSV('purchase-orders.csv', filtered.map(({ id, org_id, created_by, ...r }) => r as unknown as Record<string, unknown>))}>Export</button>
          <button className="btn-ghost" onClick={() => setAddOpen('shipment')}>Record shipment</button>
          <button className="btn-primary" onClick={() => setAddOpen('po')}>Add PO</button>
        </>} />

      <div className="flex flex-wrap gap-2 mb-3">
        <input className="input max-w-60" placeholder="Filter by PO, SKU, supplier…" value={q}
          onChange={e => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
        <select className="input w-auto" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="all">All statuses</option><option value="open">Open</option>
          <option value="risk">At risk / delayed</option><option value="delivered">Delivered</option>
        </select>
        <select className="input w-auto" value={supplier} onChange={e => setSupplier(e.target.value)}>
          <option value="all">All suppliers</option>
          {suppliers.map(s => <option key={s}>{s}</option>)}
        </select>
      </div>

      {!filtered.length ? <EmptyState title="No purchase orders match" body="Adjust the filters, add a PO manually, or import a file." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead><tr>
              <th className="th">PO</th><th className="th">Supplier</th><th className="th">SKU</th>
              <th className="th text-right">Qty</th><th className="th text-right">Received</th>
              <th className="th text-right">Ordered</th><th className="th text-right">Requested</th>
              <th className="th text-right">Predicted</th><th className="th text-right">Landed/u</th><th className="th text-right">Status</th>
            </tr></thead>
            <tbody>
              {filtered.slice(0, 300).map(p => (
                <tr key={`${p.po_number}-${p.sku}`} className="hover:bg-[rgb(var(--surface-3))]/40 cursor-pointer" onClick={() => setDetail(p)}>
                  <td className="td font-mono font-medium">{p.po_number}</td>
                  <td className="td">{p.supplier}</td>
                  <td className="td"><span className="font-mono">{p.sku}</span><br /><span className="text-xs text-[rgb(var(--text-3))]">{p.sku_description}</span></td>
                  <td className="td text-right num">{Number(p.quantity).toLocaleString()}</td>
                  <td className="td text-right num">{p.received.toLocaleString()}</td>
                  <td className="td text-right num">{p.order_date}</td>
                  <td className="td text-right num">{p.requested_delivery_date}</td>
                  <td className="td text-right num">{p.delivered ? p.actual_delivery_date : (p.predicted_delivery ?? '—')}</td>
                  <td className="td text-right num">${p.landed_cost_per_unit.toFixed(2)}</td>
                  <td className="td text-right"><RiskBadge risk={p.risk} daysLate={p.days_late} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 300 && <p className="text-xs text-[rgb(var(--text-3))] p-3">Showing first 300 of {filtered.length}. Narrow the filters or export the full set.</p>}
        </div>
      )}

      <AddPOModal open={addOpen === 'po'} onClose={() => setAddOpen(null)} onSave={async rec => {
        const err = await insertRows('purchase_orders', [rec]); if (!err) logActivity('Added PO', 'PO', String(rec.po_number)); return err; }} />
      <AddShipmentModal open={addOpen === 'shipment'} onClose={() => setAddOpen(null)} onSave={async rec => {
        const err = await insertRows('shipments', [rec]); if (!err) logActivity('Recorded shipment', 'PO', String(rec.po_number)); return err; }} />
      <PODetailModal po={detail} onClose={() => setDetail(null)} orgId={org?.id} userId={user?.id} />
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="label">{label}</label>{children}</div>;
}

function AddPOModal({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (r: Record<string, unknown>) => Promise<string | null> }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setErr('');
    const f = new FormData(e.currentTarget);
    const num = (k: string) => Number(f.get(k) || 0);
    const error = await onSave({
      po_number: f.get('po_number'), supplier: f.get('supplier'), sku: f.get('sku'),
      sku_description: f.get('sku_description') || '', quantity: num('quantity'),
      order_date: f.get('order_date'), requested_delivery_date: f.get('requested_delivery_date'),
      unit_cost: num('unit_cost'), freight_cost: num('freight_cost'),
      insurance_cost: num('insurance_cost'), customs_fees: num('customs_fees'), other_fees: num('other_fees'),
    });
    setBusy(false);
    if (error) setErr(error); else onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Add purchase order" wide>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="PO number"><input name="po_number" className="input" required /></Field>
        <Field label="Supplier"><input name="supplier" className="input" required /></Field>
        <Field label="SKU"><input name="sku" className="input" required /></Field>
        <Field label="SKU description"><input name="sku_description" className="input" /></Field>
        <Field label="Quantity"><input name="quantity" type="number" min="1" step="any" className="input" required /></Field>
        <Field label="Unit cost"><input name="unit_cost" type="number" min="0" step="0.01" className="input" required /></Field>
        <Field label="Order date"><input name="order_date" type="date" defaultValue={fmtDate(new Date())} className="input" required /></Field>
        <Field label="Requested delivery"><input name="requested_delivery_date" type="date" className="input" required /></Field>
        <Field label="Freight"><input name="freight_cost" type="number" min="0" step="0.01" className="input" /></Field>
        <Field label="Insurance"><input name="insurance_cost" type="number" min="0" step="0.01" className="input" /></Field>
        <Field label="Customs"><input name="customs_fees" type="number" min="0" step="0.01" className="input" /></Field>
        <Field label="Other fees"><input name="other_fees" type="number" min="0" step="0.01" className="input" /></Field>
        {err && <p className="text-sm text-red-600 col-span-2">{err}</p>}
        <div className="col-span-2 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save PO'}</button></div>
      </form>
    </Modal>
  );
}

function AddShipmentModal({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (r: Record<string, unknown>) => Promise<string | null> }) {
  const { pos } = useData();
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setErr('');
    const f = new FormData(e.currentTarget);
    const [po_number, sku] = String(f.get('line')).split('::');
    const error = await onSave({ po_number, sku, actual_delivery_date: f.get('actual_delivery_date'), quantity_received: Number(f.get('quantity_received')) });
    setBusy(false);
    if (error) setErr(error); else onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Record shipment">
      <form onSubmit={submit} className="space-y-3">
        <Field label="PO line">
          <select name="line" className="input" required>
            {pos.map(p => <option key={`${p.po_number}-${p.sku}`} value={`${p.po_number}::${p.sku}`}>{p.po_number} · {p.sku} ({p.supplier})</option>)}
          </select>
        </Field>
        <Field label="Delivery date"><input name="actual_delivery_date" type="date" defaultValue={fmtDate(new Date())} className="input" required /></Field>
        <Field label="Quantity received"><input name="quantity_received" type="number" min="0" step="any" className="input" required /></Field>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save shipment'}</button></div>
      </form>
    </Modal>
  );
}

function PODetailModal({ po, onClose, orgId, userId }: { po: EnrichedPO | null; onClose: () => void; orgId?: string; userId?: string }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [noteText, setNoteText] = useState('');
  const [ai, setAi] = useState<{ busy: boolean; text: string; cached?: boolean }>({ busy: false, text: '' });
  const entityId = po ? `${po.po_number}::${po.sku}` : '';

  useMemo(() => {
    if (!po || !orgId) return;
    setAi({ busy: false, text: '' }); setNoteText('');
    supabase.from('notes').select('*').eq('org_id', orgId).eq('entity_type', 'PO').eq('entity_id', entityId)
      .order('created_at', { ascending: false })
      .then(({ data }) => setNotes((data ?? []) as Note[]));
  }, [po, orgId, entityId]);

  const addNote = async () => {
    if (!noteText.trim() || !orgId) return;
    const { data } = await supabase.from('notes')
      .insert({ org_id: orgId, created_by: userId, entity_type: 'PO', entity_id: entityId, body: noteText.trim() })
      .select().single();
    if (data) setNotes(n => [data as Note, ...n]);
    setNoteText('');
  };

  const explain = async () => {
    if (!po || !orgId) return;
    setAi({ busy: true, text: '' });
    try {
      const r = await fetchInsight(orgId, 'po_risk', entityId, {
        po_number: po.po_number, supplier: po.supplier, sku: po.sku, quantity: po.quantity,
        order_date: po.order_date, requested_delivery_date: po.requested_delivery_date,
        predicted_delivery: po.predicted_delivery, predicted_lead_time: po.predicted_lead_time,
        risk: po.risk, days_late: po.days_late, delivered: po.delivered,
      });
      setAi({ busy: false, text: r.content, cached: r.cached });
    } catch (e) { setAi({ busy: false, text: e instanceof Error ? e.message : 'Insight unavailable.' }); }
  };

  return (
    <Modal open={!!po} onClose={onClose} title={po ? `${po.po_number} · ${po.sku}` : ''} wide>
      {po && (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><p className="label">Supplier</p><p>{po.supplier}</p></div>
            <div><p className="label">Status</p><RiskBadge risk={po.risk} daysLate={po.days_late} /></div>
            <div><p className="label">Ordered / received</p><p className="num">{Number(po.quantity).toLocaleString()} / {po.received.toLocaleString()}</p></div>
            <div><p className="label">Landed cost / unit</p><p className="num">${po.landed_cost_per_unit.toFixed(2)}</p></div>
            <div><p className="label">Order date</p><p className="num">{po.order_date}</p></div>
            <div><p className="label">Requested</p><p className="num">{po.requested_delivery_date}</p></div>
            <div><p className="label">{po.delivered ? 'Delivered' : 'Predicted'}</p><p className="num">{po.delivered ? po.actual_delivery_date : (po.predicted_delivery ?? '—')}</p></div>
            <div><p className="label">Lead time</p><p className="num">{po.delivered ? `${po.actual_lead_time}d actual` : po.predicted_lead_time ? `${po.predicted_lead_time}d predicted` : '—'}</p></div>
          </div>
          <div className="border-t border-[rgb(var(--line))]/40 pt-3">
            <button className="btn-ghost" onClick={explain} disabled={ai.busy}>{ai.busy ? <Spinner /> : 'Explain with AI'}</button>
            {ai.text && <p className="mt-3 text-[rgb(var(--text-2))] whitespace-pre-wrap">{ai.text}{ai.cached && <span className="block text-xs text-[rgb(var(--text-3))] mt-1">cached insight — no tokens spent</span>}</p>}
          </div>
          <div className="border-t border-[rgb(var(--line))]/40 pt-3">
            <p className="label">Notes</p>
            <div className="flex gap-2 mb-2">
              <input className="input" value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Add a note for the team…"
                onKeyDown={e => e.key === 'Enter' && addNote()} />
              <button className="btn-primary" onClick={addNote}>Add</button>
            </div>
            <div className="space-y-1.5 max-h-36 overflow-auto">
              {notes.map(n => <p key={n.id} className="text-[rgb(var(--text-2))]"><span className="text-xs text-[rgb(var(--text-3))] num">{n.created_at?.slice(0, 10)}</span> — {n.body}</p>)}
              {!notes.length && <p className="text-xs text-[rgb(var(--text-3))]">No notes yet.</p>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
