import { addDays, format, subDays } from 'date-fns';

const F = (d: Date) => format(d, 'yyyy-MM-dd');
const rnd = (() => { let s = 42; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];

const SUPPLIERS = [
  { name: 'Meridian Components', lt: 18, var: 5, onTime: 0.93 },
  { name: 'Pacific Industrial', lt: 26, var: 9, onTime: 0.79 },
  { name: 'Atlas Fabrication', lt: 12, var: 3, onTime: 0.96 },
  { name: 'Northwind Logistics', lt: 32, var: 12, onTime: 0.62 },
];
const SKUS = [
  { sku: 'SKU-1042', desc: 'Hydraulic seal kit', cost: 42.5, demand: 11 },
  { sku: 'SKU-0871', desc: 'Bearing assembly', cost: 118, demand: 4 },
  { sku: 'SKU-2210', desc: 'Filter cartridge', cost: 9.75, demand: 28 },
  { sku: 'SKU-3300', desc: 'Drive belt 40in', cost: 22, demand: 8 },
  { sku: 'SKU-1518', desc: 'Pressure gauge 0-300', cost: 64, demand: 3 },
  { sku: 'SKU-4419', desc: 'Coupling flange', cost: 35.2, demand: 6 },
];

export function generateSampleData() {
  const today = new Date(new Date().toDateString());
  const pos: Record<string, unknown>[] = [];
  const shipments: Record<string, unknown>[] = [];
  const sales: Record<string, unknown>[] = [];
  let poN = 2200;

  const addPO = (s: typeof SUPPLIERS[number], k: typeof SKUS[number], orderDate: Date, reqDays: number, qtyScale = 1) => {
    const qty = Math.max(5, Math.ceil((k.demand * (12 + rnd() * 25) * qtyScale) / 5) * 5);
    const req = addDays(orderDate, Math.max(7, reqDays));
    const po_number = `PO-${poN++}`;
    pos.push({
      po_number, supplier: s.name, sku: k.sku, sku_description: k.desc,
      quantity: qty, order_date: F(orderDate), requested_delivery_date: F(req),
      unit_cost: +(k.cost * (0.95 + rnd() * 0.12)).toFixed(2),
      freight_cost: +(qty * 0.4 * rnd()).toFixed(2), customs_fees: +(qty * 0.15 * rnd()).toFixed(2),
      insurance_cost: 0, other_fees: 0,
    });
    return { po_number, qty, req };
  };

  // Historical POs: calibrated on-time behavior per supplier
  for (let i = 0; i < 55; i++) {
    const s = pick(SUPPLIERS), k = pick(SKUS);
    const orderDate = subDays(today, Math.floor(rnd() * 300) + 45);
    const reqDays = Math.round(s.lt + 0.4 * s.var);
    const { po_number, qty } = addPO(s, k, orderDate, reqDays);
    const late = rnd() > s.onTime;
    const actualLT = late
      ? reqDays + Math.ceil(rnd() * s.var * 1.3)
      : reqDays - Math.ceil(rnd() * s.var);
    const deliver = addDays(orderDate, Math.max(4, actualLT));
    if (deliver < subDays(today, 2)) {
      const short = rnd() < 0.08;
      shipments.push({ po_number, sku: k.sku, actual_delivery_date: F(deliver), quantity_received: short ? qty - Math.ceil(qty * 0.1) : qty });
      if (short) shipments.push({ po_number, sku: k.sku, actual_delivery_date: F(addDays(deliver, 6)), quantity_received: Math.ceil(qty * 0.1) });
    }
  }

  // Recent open POs: a healthy mix of on-track, at-risk (tight requested dates), and overdue
  for (let i = 0; i < 6; i++) {
    const s = SUPPLIERS[i % SUPPLIERS.length], k = SKUS[i % SKUS.length];
    addPO(s, k, subDays(today, Math.floor(rnd() * 10) + 2), Math.round(s.lt + 0.6 * s.var), 0.3); // on track
  }
  for (let i = 0; i < 3; i++) {
    const s = SUPPLIERS[3 - (i % 2) * 2], k = SKUS[(i + 2) % SKUS.length];
    addPO(s, k, subDays(today, Math.floor(rnd() * 8) + 4), Math.round(s.lt - 0.8 * s.var), 0.3); // tight → at risk
  }
  for (let i = 0; i < 2; i++) {
    const s = SUPPLIERS[(i * 3) % SUPPLIERS.length], k = SKUS[(i + 4) % SKUS.length];
    addPO(s, k, subDays(today, s.lt + 12 + i * 5), s.lt - 4, 0.3); // requested date already passed → delayed
  }

  // Daily-ish sales with mild seasonality
  for (const k of SKUS) {
    for (let d = 365; d > 0; d -= 2) {
      const seasonal = 1 + 0.25 * Math.sin(((365 - d) / 365) * Math.PI * 2);
      const q = Math.max(0, Math.round(k.demand * 2 * seasonal * (0.6 + rnd() * 0.8)));
      if (q > 0) sales.push({ sku: k.sku, sale_date: F(subDays(today, d)), quantity_sold: q });
    }
  }

  // Inventory tuned so the Reorder advisor shows all three urgency tiers
  const coverDays = [2, 8, 14, 24, 40, 65];
  const inventory = SKUS.map((k, i) => ({
    sku: k.sku, description: k.desc,
    quantity_on_hand: Math.round(k.demand * 1.3 * coverDays[i]),
    reorder_point: Math.round(k.demand * 1.3 * 14),
    site: pick(['Austin DC', 'Round Rock WH']), location: `A${Math.ceil(rnd() * 9)}-${Math.ceil(rnd() * 20)}`,
  }));

  const ratings = SUPPLIERS.map(s => ({
    supplier: s.name,
    quality_rating: Math.min(5, Math.max(1, Math.round(s.onTime * 5))),
    communication_rating: Math.min(5, Math.max(2, Math.round(1.5 + rnd() * 3.5))),
  }));

  return { pos, shipments, sales, inventory, ratings };
}
