import { FormEvent, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData } from '@/contexts/DataContext';
import { PageHeader, Badge, EmptyState, Modal, Spinner } from '@/components/ui';
import { downloadCSV } from '@/services/data';
import type { InventoryItem } from '@/types';

export default function Inventory() {
  const { inventory, upsertRows, deleteRow, logActivity, ready } = useData();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').toLowerCase();
  const [onlyLow, setOnlyLow] = useState(false);
  const [edit, setEdit] = useState<InventoryItem | null | 'new'>(null);

  const filtered = useMemo(() => inventory.filter(i => {
    if (q && !`${i.sku} ${i.description} ${i.site} ${i.location}`.toLowerCase().includes(q)) return false;
    if (onlyLow && !(i.reorder_point != null && Number(i.quantity_on_hand) <= Number(i.reorder_point))) return false;
    return true;
  }), [inventory, q, onlyLow]);

  if (!ready) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;

  return (
    <>
      <PageHeader title="Inventory" sub={`${inventory.length} SKUs tracked`}
        actions={<>
          <button className="btn-ghost" onClick={() => downloadCSV('inventory.csv', filtered.map(({ id, org_id, ...r }) => r as unknown as Record<string, unknown>))}>Export</button>
          <button className="btn-primary" onClick={() => setEdit('new')}>Add SKU</button>
        </>} />
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input className="input max-w-60" placeholder="Filter SKUs…" value={params.get('q') ?? ''}
          onChange={e => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
        <label className="flex items-center gap-1.5 text-sm text-[rgb(var(--text-2))]">
          <input type="checkbox" checked={onlyLow} onChange={e => setOnlyLow(e.target.checked)} className="accent-pulse-600" /> Low stock only
        </label>
      </div>
      {!filtered.length ? <EmptyState title="No inventory items" body="Add SKUs manually or import an inventory file." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead><tr>
              <th className="th">SKU</th><th className="th">Description</th>
              <th className="th text-right">On hand</th><th className="th text-right">Reorder pt</th>
              <th className="th">Site</th><th className="th">Location</th><th className="th" /><th className="th" />
            </tr></thead>
            <tbody>
              {filtered.map(i => {
                const low = i.reorder_point != null && Number(i.quantity_on_hand) <= Number(i.reorder_point);
                return (
                  <tr key={i.id} className="hover:bg-[rgb(var(--surface-3))]/40">
                    <td className="td font-mono font-medium">{i.sku}</td>
                    <td className="td">{i.description}</td>
                    <td className="td text-right num">{Number(i.quantity_on_hand).toLocaleString()} {low && <Badge tone="warn">low</Badge>}</td>
                    <td className="td text-right num">{i.reorder_point ?? '—'}</td>
                    <td className="td">{i.site}</td><td className="td">{i.location}</td>
                    <td className="td text-right"><button className="text-sm text-pulse-600 font-medium" onClick={() => setEdit(i)}>Edit</button></td>
                    <td className="td text-right"><button className="text-sm text-red-600" onClick={async () => {
                      if (i.id && confirm(`Delete ${i.sku} from inventory?`)) { await deleteRow('inventory_items', i.id); logActivity('Deleted inventory item', 'SKU', i.sku); }
                    }}>Delete</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <EditModal item={edit} onClose={() => setEdit(null)} onSave={async rec => {
        const err = await upsertRows('inventory_items', [{ ...rec, updated_at: new Date().toISOString() }], 'org_id,sku');
        if (!err) logActivity('Updated inventory', 'SKU', String(rec.sku));
        return err;
      }} />
    </>
  );
}

function EditModal({ item, onClose, onSave }: { item: InventoryItem | null | 'new'; onClose: () => void; onSave: (r: Record<string, unknown>) => Promise<string | null> }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const isNew = item === 'new';
  const v = isNew || !item ? undefined : item;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setErr('');
    const f = new FormData(e.currentTarget);
    const rp = String(f.get('reorder_point') ?? '');
    const error = await onSave({
      sku: f.get('sku'), description: f.get('description') || '',
      quantity_on_hand: Number(f.get('quantity_on_hand') || 0),
      reorder_point: rp === '' ? null : Number(rp),
      site: f.get('site') || '', location: f.get('location') || '',
    });
    setBusy(false);
    if (error) setErr(error); else onClose();
  };
  return (
    <Modal open={item !== null} onClose={onClose} title={isNew ? 'Add SKU' : `Edit ${v?.sku}`}>
      <form onSubmit={submit} className="space-y-3">
        <div><label className="label">SKU</label><input name="sku" className="input" defaultValue={v?.sku} readOnly={!isNew} required /></div>
        <div><label className="label">Description</label><input name="description" className="input" defaultValue={v?.description ?? ''} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Quantity on hand</label><input name="quantity_on_hand" type="number" min="0" step="any" className="input" defaultValue={v?.quantity_on_hand ?? 0} required /></div>
          <div><label className="label">Reorder point</label><input name="reorder_point" type="number" min="0" step="any" className="input" defaultValue={v?.reorder_point ?? ''} /></div>
          <div><label className="label">Site</label><input name="site" className="input" defaultValue={v?.site ?? ''} /></div>
          <div><label className="label">Location</label><input name="location" className="input" defaultValue={v?.location ?? ''} /></div>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save'}</button></div>
      </form>
    </Modal>
  );
}
