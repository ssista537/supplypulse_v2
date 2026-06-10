import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from './AuthContext';
import type { PurchaseOrder, Shipment, InventoryItem, Sale, SupplierRating, ForecastRecord, AlertRule } from '@/types';

interface DataState {
  pos: PurchaseOrder[];
  shipments: Shipment[];
  inventory: InventoryItem[];
  sales: Sale[];
  ratings: SupplierRating[];
  forecasts: ForecastRecord[];
  rules: AlertRule[];
  ready: boolean;
  refresh: () => Promise<void>;
  insertRows: (table: string, rows: Record<string, unknown>[]) => Promise<string | null>;
  upsertRows: (table: string, rows: Record<string, unknown>[], onConflict: string) => Promise<string | null>;
  deleteRow: (table: string, id: string) => Promise<string | null>;
  logActivity: (action: string, entity_type?: string, entity_id?: string, detail?: string) => void;
}

const DataCtx = createContext<DataState>(null!);
export const useData = () => useContext(DataCtx);

export function DataProvider({ children }: { children: ReactNode }) {
  const { org, user } = useAuth();
  const [state, setState] = useState({
    pos: [] as PurchaseOrder[], shipments: [] as Shipment[], inventory: [] as InventoryItem[],
    sales: [] as Sale[], ratings: [] as SupplierRating[], forecasts: [] as ForecastRecord[],
    rules: [] as AlertRule[], ready: false,
  });

  const refresh = useCallback(async () => {
    if (!org) { setState(s => ({ ...s, ready: false })); return; }
    const [po, sh, inv, sa, ra, fc, ru] = await Promise.all([
      supabase.from('purchase_orders').select('*').eq('org_id', org.id).order('order_date', { ascending: false }).limit(5000),
      supabase.from('shipments').select('*').eq('org_id', org.id).limit(10000),
      supabase.from('inventory_items').select('*').eq('org_id', org.id).order('sku'),
      supabase.from('historical_sales').select('*').eq('org_id', org.id).order('sale_date').limit(20000),
      supabase.from('supplier_ratings').select('*').eq('org_id', org.id),
      supabase.from('forecasts').select('*').eq('org_id', org.id),
      supabase.from('custom_alert_rules').select('*').eq('org_id', org.id).order('created_at'),
    ]);
    setState({
      pos: po.data ?? [], shipments: sh.data ?? [], inventory: inv.data ?? [],
      sales: sa.data ?? [], ratings: ra.data ?? [],
      forecasts: (fc.data ?? []) as ForecastRecord[], rules: (ru.data ?? []) as AlertRule[],
      ready: true,
    });
  }, [org]);

  useEffect(() => { refresh(); }, [refresh]);

  const stamp = useCallback((rows: Record<string, unknown>[]) =>
    rows.map(r => ({ ...r, org_id: org?.id, created_by: user?.id })), [org, user]);

  const insertRows = useCallback(async (table: string, rows: Record<string, unknown>[]) => {
    const { error } = await supabase.from(table).insert(stamp(rows));
    if (!error) await refresh();
    return error?.message ?? null;
  }, [stamp, refresh]);

  const upsertRows = useCallback(async (table: string, rows: Record<string, unknown>[], onConflict: string) => {
    const { error } = await supabase.from(table).upsert(stamp(rows), { onConflict });
    if (!error) await refresh();
    return error?.message ?? null;
  }, [stamp, refresh]);

  const deleteRow = useCallback(async (table: string, id: string) => {
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (!error) await refresh();
    return error?.message ?? null;
  }, [refresh]);

  const logActivity = useCallback((action: string, entity_type?: string, entity_id?: string, detail?: string) => {
    if (!org) return;
    supabase.from('activity_log').insert({ org_id: org.id, user_id: user?.id, action, entity_type, entity_id, detail }).then(() => {});
  }, [org, user]);

  return <DataCtx.Provider value={{ ...state, refresh, insertRows, upsertRows, deleteRow, logActivity }}>{children}</DataCtx.Provider>;
}
