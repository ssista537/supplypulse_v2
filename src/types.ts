export type Role = 'admin' | 'member';

export interface Org { id: string; name: string }
export interface Member { org_id: string; user_id: string; role: Role; email?: string }

export interface PurchaseOrder {
  id?: string; org_id?: string; created_by?: string;
  po_number: string; supplier: string; sku: string; sku_description?: string;
  quantity: number; order_date: string; requested_delivery_date: string;
  unit_cost: number; freight_cost?: number; insurance_cost?: number;
  customs_fees?: number; other_fees?: number; notes?: string;
}

export interface Shipment {
  id?: string; org_id?: string;
  po_number: string; sku: string; actual_delivery_date: string;
  quantity_received: number; notes?: string;
}

export interface InventoryItem {
  id?: string; org_id?: string;
  sku: string; description?: string; quantity_on_hand: number;
  reorder_point?: number | null; site?: string; location?: string; notes?: string;
  updated_at?: string;
}

export interface Sale {
  id?: string; org_id?: string;
  sku: string; sale_date: string; quantity_sold: number;
}

export interface SupplierRating {
  id?: string; org_id?: string;
  supplier: string; quality_rating?: number | null; communication_rating?: number | null;
}

export type RiskStatus = 'On track' | 'At risk' | 'Delayed' | 'Delivered';

export interface EnrichedPO extends PurchaseOrder {
  received: number;
  delivered: boolean;
  actual_delivery_date?: string;
  actual_lead_time?: number;
  on_time?: boolean;
  qty_accurate?: boolean;
  landed_cost_per_unit: number;
  predicted_delivery?: string;
  predicted_lead_time?: number;
  risk: RiskStatus;
  days_late?: number;
}

export interface SupplierPerf {
  supplier: string; avg_lead_time: number; p50_lead_time: number; p90_lead_time: number;
  on_time_pct: number; qty_accuracy_pct: number; completed: number; open: number;
  quality_rating?: number | null; communication_rating?: number | null;
}

export interface ForecastPoint { period: string; qty: number }
export interface ForecastRecord {
  id?: string; sku: string; method: string;
  parameters: Record<string, number>; points: ForecastPoint[];
  manual_override?: ForecastPoint[] | null; updated_at?: string;
}

export interface ReorderSuggestion {
  sku: string; description: string; qoh: number; on_order: number;
  daily_demand: number; days_of_cover: number; lead_time_p50: number; lead_time_p90: number;
  best_supplier?: string; order_by: string; suggested_qty: number;
  urgency: 'overdue' | 'soon' | 'plan';
}

export interface AlertRule {
  id?: string; name: string; rule_type: 'po_delay' | 'stock_level';
  target_sku?: string | null; target_supplier?: string | null;
  condition: 'greater_than' | 'less_than'; threshold: number;
  severity: 'info' | 'warning' | 'error'; is_active: boolean;
}

export interface TriggeredAlert {
  rule_name: string; severity: AlertRule['severity']; message: string; entity: string;
}

export interface Note {
  id?: string; entity_type: 'PO' | 'SKU' | 'Supplier'; entity_id: string;
  body: string; created_at?: string; created_by?: string;
}

export interface ImportRecord {
  id?: string; file_name: string; import_type: 'PO' | 'Shipment' | 'Inventory' | 'Sales';
  record_count: number; created_at?: string;
}

export interface ActivityEntry {
  id?: string; action: string; entity_type?: string; entity_id?: string;
  detail?: string; created_at?: string; user_id?: string;
}
