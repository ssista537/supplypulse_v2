import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { AlertRule, TriggeredAlert, EnrichedPO, InventoryItem } from '@/types';

// ============ Alerts ============
export function evaluateRules(rules: AlertRule[], enriched: EnrichedPO[], inventory: InventoryItem[]): TriggeredAlert[] {
  const out: TriggeredAlert[] = [];
  for (const r of rules) {
    if (!r.is_active) continue;
    if (r.rule_type === 'po_delay') {
      for (const po of enriched) {
        if (po.delivered || po.days_late === undefined) continue;
        if (r.target_sku && po.sku !== r.target_sku) continue;
        if (r.target_supplier && po.supplier !== r.target_supplier) continue;
        const hit = r.condition === 'greater_than' ? po.days_late > r.threshold : po.days_late < r.threshold;
        if (hit) out.push({ rule_name: r.name, severity: r.severity, entity: `${po.po_number} · ${po.sku}`,
          message: `${po.risk} by ${po.days_late}d (threshold ${r.threshold}d) — ${po.supplier}` });
      }
    } else {
      for (const item of inventory) {
        if (r.target_sku && item.sku !== r.target_sku) continue;
        const q = Number(item.quantity_on_hand);
        const hit = r.condition === 'less_than' ? q < r.threshold : q > r.threshold;
        if (hit) out.push({ rule_name: r.name, severity: r.severity, entity: item.sku,
          message: `On hand ${q} (threshold ${r.threshold})` });
      }
    }
  }
  // built-in low stock vs reorder point
  for (const item of inventory) {
    if (item.reorder_point != null && Number(item.quantity_on_hand) <= Number(item.reorder_point)) {
      out.push({ rule_name: 'Low stock', severity: 'warning', entity: item.sku,
        message: `On hand ${item.quantity_on_hand} ≤ reorder point ${item.reorder_point}` });
    }
  }
  return out;
}

// ============ Import ============
export interface ParsedFile { headers: string[]; rows: Record<string, string>[] }

export async function parseFile(file: File): Promise<ParsedFile> {
  if (/\.(xlsx|xls)$/i.test(file.name)) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf);
    const ws = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '', raw: false });
    const headers = json.length ? Object.keys(json[0]) : [];
    return { headers, rows: json.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? '').trim()]))) };
  }
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true, skipEmptyLines: true,
      complete: res => resolve({ headers: res.meta.fields ?? [], rows: res.data }),
      error: err => reject(err),
    });
  });
}

export interface FieldDef { key: string; label: string; required?: boolean; kind: 'text' | 'number' | 'date' }

export const IMPORT_SCHEMAS: Record<'PO' | 'Shipment' | 'Inventory' | 'Sales', FieldDef[]> = {
  PO: [
    { key: 'po_number', label: 'PO number', required: true, kind: 'text' },
    { key: 'supplier', label: 'Supplier', required: true, kind: 'text' },
    { key: 'sku', label: 'SKU', required: true, kind: 'text' },
    { key: 'sku_description', label: 'SKU description', kind: 'text' },
    { key: 'quantity', label: 'Quantity', required: true, kind: 'number' },
    { key: 'order_date', label: 'Order date', required: true, kind: 'date' },
    { key: 'requested_delivery_date', label: 'Requested delivery', required: true, kind: 'date' },
    { key: 'unit_cost', label: 'Unit cost', required: true, kind: 'number' },
    { key: 'freight_cost', label: 'Freight', kind: 'number' },
    { key: 'insurance_cost', label: 'Insurance', kind: 'number' },
    { key: 'customs_fees', label: 'Customs', kind: 'number' },
    { key: 'other_fees', label: 'Other fees', kind: 'number' },
  ],
  Shipment: [
    { key: 'po_number', label: 'PO number', required: true, kind: 'text' },
    { key: 'sku', label: 'SKU', required: true, kind: 'text' },
    { key: 'actual_delivery_date', label: 'Delivery date', required: true, kind: 'date' },
    { key: 'quantity_received', label: 'Quantity received', required: true, kind: 'number' },
  ],
  Inventory: [
    { key: 'sku', label: 'SKU', required: true, kind: 'text' },
    { key: 'description', label: 'Description', kind: 'text' },
    { key: 'quantity_on_hand', label: 'Quantity on hand', required: true, kind: 'number' },
    { key: 'reorder_point', label: 'Reorder point', kind: 'number' },
    { key: 'site', label: 'Site', kind: 'text' },
    { key: 'location', label: 'Location', kind: 'text' },
  ],
  Sales: [
    { key: 'sku', label: 'SKU', required: true, kind: 'text' },
    { key: 'sale_date', label: 'Sale date', required: true, kind: 'date' },
    { key: 'quantity_sold', label: 'Quantity sold', required: true, kind: 'number' },
  ],
};

/** Fuzzy auto-map file headers to schema fields. */
export function autoMap(headers: string[], fields: FieldDef[]): Record<string, string> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const map: Record<string, string> = {};
  for (const f of fields) {
    const fkey = norm(f.key), flabel = norm(f.label);
    const hit = headers.find(h => { const n = norm(h); return n === fkey || n === flabel || n.includes(fkey) || fkey.includes(n); });
    if (hit) map[f.key] = hit;
  }
  return map;
}

const toISODate = (raw: string): string | null => {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const mdy = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (mdy) {
    const yy = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
    return `${yy}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
  }
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

export function transformRows(rows: Record<string, string>[], fields: FieldDef[], mapping: Record<string, string>) {
  const out: Record<string, unknown>[] = [];
  const errors: string[] = [];
  rows.forEach((row, i) => {
    const rec: Record<string, unknown> = {};
    let bad = false;
    for (const f of fields) {
      const src = mapping[f.key];
      const raw = src ? (row[src] ?? '').trim() : '';
      if (!raw) {
        if (f.required) { errors.push(`Row ${i + 2}: missing ${f.label}`); bad = true; break; }
        continue;
      }
      if (f.kind === 'number') {
        const n = Number(raw.replace(/[$,\s]/g, ''));
        if (isNaN(n)) { errors.push(`Row ${i + 2}: ${f.label} "${raw}" is not a number`); bad = true; break; }
        rec[f.key] = n;
      } else if (f.kind === 'date') {
        const d = toISODate(raw);
        if (!d) { errors.push(`Row ${i + 2}: ${f.label} "${raw}" is not a date`); bad = true; break; }
        rec[f.key] = d;
      } else rec[f.key] = raw;
    }
    if (!bad) out.push(rec);
  });
  return { records: out, errors: errors.slice(0, 20) };
}

// ============ Export ============
export function downloadCSV(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ============ AI insight client (token-frugal: explicit, cached server-side) ============
export async function fetchInsight(orgId: string, entityType: string, entityId: string, context: object): Promise<{ content: string; cached: boolean }> {
  const res = await fetch('/api/insight', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ org_id: orgId, entity_type: entityType, entity_id: entityId, context }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Insight service error (${res.status})`);
  return res.json();
}
