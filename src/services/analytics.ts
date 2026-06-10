import { differenceInCalendarDays, addDays, format, parseISO } from 'date-fns';
import type { PurchaseOrder, Shipment, EnrichedPO, SupplierPerf, SupplierRating, RiskStatus } from '@/types';

const today = () => new Date(new Date().toDateString());
export const fmtDate = (d: Date) => format(d, 'yyyy-MM-dd');

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

interface LeadStats { p50: number; p90: number; avg: number; n: number }

/** Lead-time history keyed by supplier and supplier|sku, from delivered POs. */
export function leadTimeStats(pos: PurchaseOrder[], shipments: Shipment[]) {
  const bySupplier = new Map<string, number[]>();
  const bySupplierSku = new Map<string, number[]>();
  const shipKey = (p: string, s: string) => `${p}::${s}`;
  const shipMap = new Map<string, Shipment[]>();
  for (const sh of shipments) {
    const k = shipKey(sh.po_number, sh.sku);
    if (!shipMap.has(k)) shipMap.set(k, []);
    shipMap.get(k)!.push(sh);
  }
  for (const po of pos) {
    const sh = shipMap.get(shipKey(po.po_number, po.sku)) ?? [];
    const received = sh.reduce((a, s) => a + Number(s.quantity_received), 0);
    if (received < Number(po.quantity)) continue;
    const last = sh.reduce((a, s) => (s.actual_delivery_date > a ? s.actual_delivery_date : a), sh[0].actual_delivery_date);
    const lt = differenceInCalendarDays(parseISO(last), parseISO(po.order_date));
    if (lt < 0 || lt > 365) continue;
    if (!bySupplier.has(po.supplier)) bySupplier.set(po.supplier, []);
    bySupplier.get(po.supplier)!.push(lt);
    const sk = `${po.supplier}::${po.sku}`;
    if (!bySupplierSku.has(sk)) bySupplierSku.set(sk, []);
    bySupplierSku.get(sk)!.push(lt);
  }
  const summarize = (arr: number[]): LeadStats => {
    const s = [...arr].sort((a, b) => a - b);
    return { p50: percentile(s, 0.5), p90: percentile(s, 0.9), avg: s.reduce((a, b) => a + b, 0) / (s.length || 1), n: s.length };
  };
  const supplier = new Map([...bySupplier].map(([k, v]) => [k, summarize(v)]));
  const supplierSku = new Map([...bySupplierSku].map(([k, v]) => [k, summarize(v)]));
  return { supplier, supplierSku, shipMap, shipKey };
}

/** Joins POs with shipments; computes delivery, lead time, landed cost, and statistical risk. */
export function enrichPOs(pos: PurchaseOrder[], shipments: Shipment[]): EnrichedPO[] {
  const { supplier, supplierSku, shipMap, shipKey } = leadTimeStats(pos, shipments);
  const t = today();
  return pos.map(po => {
    const sh = shipMap.get(shipKey(po.po_number, po.sku)) ?? [];
    const received = sh.reduce((a, s) => a + Number(s.quantity_received), 0);
    const delivered = received >= Number(po.quantity) && sh.length > 0;
    const extras = Number(po.freight_cost ?? 0) + Number(po.insurance_cost ?? 0) + Number(po.customs_fees ?? 0) + Number(po.other_fees ?? 0);
    const qtyBasis = delivered && received > 0 ? received : Number(po.quantity);
    const landed = (Number(po.unit_cost) * Number(po.quantity) + extras) / (qtyBasis || 1);

    const skuStats = supplierSku.get(`${po.supplier}::${po.sku}`);
    const stats = skuStats && skuStats.n >= 2 ? skuStats : supplier.get(po.supplier);
    const predLT = stats && stats.n >= 2 ? Math.round(stats.p50) : undefined;

    let risk: RiskStatus = 'On track';
    let actual_delivery_date: string | undefined;
    let actual_lead_time: number | undefined;
    let on_time: boolean | undefined;
    let days_late: number | undefined;
    let predicted_delivery: string | undefined;

    if (delivered) {
      const lastDelivery: string = sh.reduce((a, s) => (s.actual_delivery_date > a ? s.actual_delivery_date : a), sh[0].actual_delivery_date);
      actual_delivery_date = lastDelivery;
      actual_lead_time = differenceInCalendarDays(parseISO(lastDelivery), parseISO(po.order_date));
      on_time = lastDelivery <= po.requested_delivery_date;
      risk = 'Delivered';
    } else {
      const req = parseISO(po.requested_delivery_date);
      if (predLT !== undefined) {
        const pred = addDays(parseISO(po.order_date), predLT);
        predicted_delivery = fmtDate(pred);
        if (t > req) { risk = 'Delayed'; days_late = differenceInCalendarDays(t, req); }
        else if (pred > req) { risk = 'At risk'; days_late = differenceInCalendarDays(pred, req); }
      } else if (t > req) { risk = 'Delayed'; days_late = differenceInCalendarDays(t, req); }
    }

    return {
      ...po, received, delivered, actual_delivery_date, actual_lead_time, on_time,
      qty_accurate: delivered ? received === Number(po.quantity) : undefined,
      landed_cost_per_unit: landed, predicted_delivery, predicted_lead_time: predLT,
      risk, days_late,
    };
  });
}

export function supplierPerformance(enriched: EnrichedPO[], ratings: SupplierRating[]): SupplierPerf[] {
  const map = new Map<string, EnrichedPO[]>();
  for (const po of enriched) {
    if (!map.has(po.supplier)) map.set(po.supplier, []);
    map.get(po.supplier)!.push(po);
  }
  return [...map.entries()].map(([supplier, list]) => {
    const done = list.filter(p => p.delivered);
    const lts = done.map(p => p.actual_lead_time!).filter(n => n >= 0).sort((a, b) => a - b);
    const r = ratings.find(x => x.supplier === supplier);
    return {
      supplier,
      avg_lead_time: lts.length ? lts.reduce((a, b) => a + b, 0) / lts.length : 0,
      p50_lead_time: percentile(lts, 0.5),
      p90_lead_time: percentile(lts, 0.9),
      on_time_pct: done.length ? (done.filter(p => p.on_time).length / done.length) * 100 : 0,
      qty_accuracy_pct: done.length ? (done.filter(p => p.qty_accurate).length / done.length) * 100 : 0,
      completed: done.length,
      open: list.length - done.length,
      quality_rating: r?.quality_rating ?? null,
      communication_rating: r?.communication_rating ?? null,
    };
  }).sort((a, b) => b.completed - a.completed);
}

/** Monthly trend series for dashboard charts. */
export function monthlyTrends(enriched: EnrichedPO[]) {
  const byMonth = new Map<string, { lts: number[]; onTime: number; done: number }>();
  for (const po of enriched) {
    if (!po.delivered || !po.actual_delivery_date) continue;
    const m = po.actual_delivery_date.slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, { lts: [], onTime: 0, done: 0 });
    const b = byMonth.get(m)!;
    if (po.actual_lead_time !== undefined) b.lts.push(po.actual_lead_time);
    b.done++; if (po.on_time) b.onTime++;
  }
  return [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, b]) => ({
    month,
    avg_lead_time: b.lts.length ? +(b.lts.reduce((x, y) => x + y, 0) / b.lts.length).toFixed(1) : 0,
    on_time_pct: b.done ? +((b.onTime / b.done) * 100).toFixed(1) : 0,
  }));
}

/** Landed-cost trend by SKU and by supplier (monthly). */
export function costTrends(enriched: EnrichedPO[]) {
  const make = (keyOf: (p: EnrichedPO) => string) => {
    const m = new Map<string, Map<string, { cost: number; qty: number }>>();
    for (const po of enriched) {
      if (!po.delivered || !po.actual_delivery_date) continue;
      const key = keyOf(po), month = po.actual_delivery_date.slice(0, 7);
      if (!m.has(key)) m.set(key, new Map());
      const mm = m.get(key)!;
      if (!mm.has(month)) mm.set(month, { cost: 0, qty: 0 });
      const cell = mm.get(month)!;
      cell.cost += po.landed_cost_per_unit * po.received;
      cell.qty += po.received;
    }
    return [...m.entries()].map(([key, months]) => {
      const trend = [...months.entries()].sort(([a], [b]) => a.localeCompare(b))
        .map(([month, c]) => ({ month, avg_landed: c.qty ? +(c.cost / c.qty).toFixed(2) : 0, qty: c.qty }));
      const totQty = trend.reduce((a, t) => a + t.qty, 0);
      const totCost = [...months.values()].reduce((a, c) => a + c.cost, 0);
      return { key, trend, total_qty: totQty, avg_landed: totQty ? +(totCost / totQty).toFixed(2) : 0, total_cost: +totCost.toFixed(2) };
    }).sort((a, b) => b.total_cost - a.total_cost);
  };
  return { bySku: make(p => p.sku), bySupplier: make(p => p.supplier) };
}
