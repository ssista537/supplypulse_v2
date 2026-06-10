import { addDays, addMonths, format, parseISO, differenceInCalendarDays } from 'date-fns';
import type { Sale, ForecastPoint, InventoryItem, EnrichedPO, ReorderSuggestion } from '@/types';
import { leadTimeStats, fmtDate } from './analytics';
import type { PurchaseOrder, Shipment } from '@/types';

/** Aggregate sales into monthly buckets per SKU. Excludes the current (incomplete) month, which would bias forecasts low. */
export function monthlySales(sales: Sale[], sku: string): { period: string; qty: number }[] {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const m = new Map<string, number>();
  for (const s of sales) {
    if (s.sku !== sku) continue;
    const p = s.sale_date.slice(0, 7);
    if (p >= currentMonth) continue;
    m.set(p, (m.get(p) ?? 0) + Number(s.quantity_sold));
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, qty]) => ({ period, qty }));
}

const nextPeriods = (last: string, horizon: number): string[] => {
  const base = parseISO(`${last}-01`);
  return Array.from({ length: horizon }, (_, i) => format(addMonths(base, i + 1), 'yyyy-MM'));
};

export function forecastSMA(hist: { period: string; qty: number }[], window: number, horizon: number): ForecastPoint[] {
  if (!hist.length) return [];
  const tail = hist.slice(-window).map(h => h.qty);
  const avg = tail.reduce((a, b) => a + b, 0) / tail.length;
  return nextPeriods(hist[hist.length - 1].period, horizon).map(period => ({ period, qty: Math.max(0, Math.round(avg)) }));
}

export function forecastSES(hist: { period: string; qty: number }[], alpha: number, horizon: number): ForecastPoint[] {
  if (!hist.length) return [];
  let level = hist[0].qty;
  for (let i = 1; i < hist.length; i++) level = alpha * hist[i].qty + (1 - alpha) * level;
  return nextPeriods(hist[hist.length - 1].period, horizon).map(period => ({ period, qty: Math.max(0, Math.round(level)) }));
}

/** Holt's linear trend (double exponential smoothing). */
export function forecastHolt(hist: { period: string; qty: number }[], alpha: number, beta: number, horizon: number): ForecastPoint[] {
  if (hist.length < 2) return forecastSES(hist, alpha, horizon);
  let level = hist[0].qty;
  let trend = hist[1].qty - hist[0].qty;
  for (let i = 1; i < hist.length; i++) {
    const prev = level;
    level = alpha * hist[i].qty + (1 - alpha) * (level + trend);
    trend = beta * (level - prev) + (1 - beta) * trend;
  }
  return nextPeriods(hist[hist.length - 1].period, horizon)
    .map((period, i) => ({ period, qty: Math.max(0, Math.round(level + trend * (i + 1))) }));
}

export const METHODS = [
  { id: 'sma', name: 'Moving average', params: [{ id: 'window', name: 'Window (months)', def: 3, min: 2, max: 12 }] },
  { id: 'ses', name: 'Exponential smoothing', params: [{ id: 'alpha', name: 'Alpha', def: 0.4, min: 0.05, max: 0.95, step: 0.05 }] },
  { id: 'holt', name: 'Holt (level + trend)', params: [
    { id: 'alpha', name: 'Alpha (level)', def: 0.4, min: 0.05, max: 0.95, step: 0.05 },
    { id: 'beta', name: 'Beta (trend)', def: 0.2, min: 0.05, max: 0.95, step: 0.05 },
  ] },
] as const;

export function runForecast(method: string, hist: { period: string; qty: number }[], params: Record<string, number>, horizon: number): ForecastPoint[] {
  if (method === 'sma') return forecastSMA(hist, params.window ?? 3, horizon);
  if (method === 'ses') return forecastSES(hist, params.alpha ?? 0.4, horizon);
  return forecastHolt(hist, params.alpha ?? 0.4, params.beta ?? 0.2, horizon);
}

// ================= Reorder Advisor =================
/**
 * For each inventory SKU: estimate daily demand (forecast if present, else trailing 90-day sales),
 * project days of cover, compare with the best supplier's p50/p90 lead time, and produce an
 * order-by date plus suggested quantity covering lead time + 30-day review period + safety stock.
 */
export function reorderSuggestions(
  inventory: InventoryItem[], sales: Sale[], pos: PurchaseOrder[], shipments: Shipment[],
  forecastBySku: Map<string, ForecastPoint[]>,
): ReorderSuggestion[] {
  const { supplier: supStats, supplierSku } = leadTimeStats(pos, shipments);
  const t = new Date(new Date().toDateString());
  const out: ReorderSuggestion[] = [];

  const enrichedReceived = new Map<string, number>();
  for (const sh of shipments) {
    const k = `${sh.po_number}::${sh.sku}`;
    enrichedReceived.set(k, (enrichedReceived.get(k) ?? 0) + Number(sh.quantity_received));
  }

  for (const item of inventory) {
    const sku = item.sku;
    // daily demand
    let daily = 0;
    const fc = forecastBySku.get(sku);
    if (fc?.length) daily = fc[0].qty / 30;
    else {
      const cutoff = fmtDate(addDays(t, -90));
      const recent = sales.filter(s => s.sku === sku && s.sale_date >= cutoff);
      const days = recent.length ? Math.max(30, differenceInCalendarDays(t, parseISO(recent[0].sale_date))) : 90;
      daily = recent.reduce((a, s) => a + Number(s.quantity_sold), 0) / days;
    }
    if (daily <= 0) continue;

    // open quantity already on order
    const on_order = pos.filter(p => p.sku === sku)
      .reduce((a, p) => a + Math.max(0, Number(p.quantity) - (enrichedReceived.get(`${p.po_number}::${p.sku}`) ?? 0)), 0);

    // best (fastest reliable) supplier for this SKU
    let best: { name: string; p50: number; p90: number } | undefined;
    for (const [key, st] of supplierSku.entries()) {
      const [sup, s] = key.split('::');
      if (s !== sku || st.n < 2) continue;
      if (!best || st.p50 < best.p50) best = { name: sup, p50: st.p50, p90: st.p90 };
    }
    if (!best) {
      const skuSuppliers = new Set(pos.filter(p => p.sku === sku).map(p => p.supplier));
      for (const sup of skuSuppliers) {
        const st = supStats.get(sup);
        if (st && st.n >= 2 && (!best || st.p50 < best.p50)) best = { name: sup, p50: st.p50, p90: st.p90 };
      }
    }
    const p50 = Math.round(best?.p50 ?? 14);
    const p90 = Math.round(best?.p90 ?? p50 * 1.5);

    const qoh = Number(item.quantity_on_hand);
    const cover = (qoh + on_order) / daily;
    const orderBy = addDays(t, Math.floor(cover - p90));
    const review = 30;
    const safety = daily * (p90 - p50);
    const target = daily * (p50 + review) + safety;
    const suggested = Math.max(0, Math.ceil(target - qoh - on_order));
    if (suggested <= 0 && cover > p90 + review) continue;

    const daysUntil = differenceInCalendarDays(orderBy, t);
    out.push({
      sku, description: item.description ?? '', qoh, on_order,
      daily_demand: +daily.toFixed(2), days_of_cover: +cover.toFixed(1),
      lead_time_p50: p50, lead_time_p90: p90, best_supplier: best?.name,
      order_by: fmtDate(orderBy), suggested_qty: suggested,
      urgency: daysUntil < 0 ? 'overdue' : daysUntil <= 7 ? 'soon' : 'plan',
    });
  }
  const rank: Record<ReorderSuggestion['urgency'], number> = { overdue: 0, soon: 1, plan: 2 };
  return out.sort((a, b) => rank[a.urgency] - rank[b.urgency] || a.order_by.localeCompare(b.order_by));
}
