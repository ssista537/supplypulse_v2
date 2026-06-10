import { useMemo, useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { parseFile, IMPORT_SCHEMAS, autoMap, transformRows, ParsedFile } from '@/services/data';
import { PageHeader, Badge, Spinner } from '@/components/ui';
import type { ImportRecord } from '@/types';

type ImportType = keyof typeof IMPORT_SCHEMAS;

export default function Import() {
  const { insertRows, upsertRows, logActivity, refresh } = useData();
  const { org, user } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [type, setType] = useState<ImportType>('PO');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok?: string; err?: string } | null>(null);
  const [history, setHistory] = useState<ImportRecord[] | null>(null);

  const fields = IMPORT_SCHEMAS[type];

  const onFile = async (f: File) => {
    setFile(f); setResult(null); setBusy(true);
    try {
      const p = await parseFile(f);
      setParsed(p);
      const t: ImportType = /ship/i.test(f.name) ? 'Shipment' : /inv|stock/i.test(f.name) ? 'Inventory' : /sale|demand/i.test(f.name) ? 'Sales' : 'PO';
      setType(t);
      setMapping(autoMap(p.headers, IMPORT_SCHEMAS[t]));
    } catch (e) {
      setResult({ err: e instanceof Error ? e.message : 'Could not parse file.' });
      setParsed(null);
    }
    setBusy(false);
  };

  const changeType = (t: ImportType) => {
    setType(t);
    if (parsed) setMapping(autoMap(parsed.headers, IMPORT_SCHEMAS[t]));
  };

  const preview = useMemo(() => parsed ? transformRows(parsed.rows, fields, mapping) : null, [parsed, fields, mapping]);

  const runImport = async () => {
    if (!preview || !parsed || !file) return;
    setBusy(true); setResult(null);
    const table = type === 'PO' ? 'purchase_orders' : type === 'Shipment' ? 'shipments' : type === 'Inventory' ? 'inventory_items' : 'historical_sales';
    let err: string | null;
    if (type === 'Inventory') err = await upsertRows(table, preview.records, 'org_id,sku');
    else if (type === 'PO') err = await upsertRows(table, preview.records, 'org_id,po_number,sku');
    else err = await insertRows(table, preview.records);
    if (!err) {
      await supabase.from('import_history').insert({ org_id: org?.id, created_by: user?.id, file_name: file.name, import_type: type, record_count: preview.records.length });
      logActivity('Imported file', undefined, file.name, `${preview.records.length} ${type} rows`);
      setResult({ ok: `Imported ${preview.records.length} ${type} rows from ${file.name}.` });
      setFile(null); setParsed(null); setHistory(null);
      await refresh();
    } else setResult({ err });
    setBusy(false);
  };

  const loadHistory = async () => {
    const { data } = await supabase.from('import_history').select('*').eq('org_id', org?.id ?? '').order('created_at', { ascending: false }).limit(20);
    setHistory((data ?? []) as ImportRecord[]);
  };

  return (
    <>
      <PageHeader title="Import data" sub="CSV or Excel. Headers are auto-matched — adjust the mapping, preview, then import." />

      {!parsed && (
        <label className="card p-10 flex flex-col items-center justify-center gap-3 cursor-pointer border-2 border-dashed border-[rgb(var(--line))]/70 hover:border-pulse-400 transition">
          <svg viewBox="0 0 24 24" className="w-8 h-8 text-pulse-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 9l5-5 5 5M12 4v12" />
          </svg>
          <p className="font-medium">{busy ? 'Parsing…' : 'Drop a file or click to choose'}</p>
          <p className="text-sm text-[rgb(var(--text-2))]">Purchase orders, shipments, inventory, or sales history (.csv, .xlsx)</p>
          <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={e => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
      )}

      {result?.ok && <div className="card p-3 mb-4 mt-4 text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200">{result.ok}</div>}
      {result?.err && <div className="card p-3 mb-4 mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20 border-red-200">{result.err}</div>}

      {parsed && (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <Badge tone="info">{file?.name}</Badge>
            <span className="text-sm text-[rgb(var(--text-2))]">{parsed.rows.length.toLocaleString()} rows</span>
            <select className="input w-auto" value={type} onChange={e => changeType(e.target.value as ImportType)}>
              <option value="PO">Purchase orders</option><option value="Shipment">Shipments</option>
              <option value="Inventory">Inventory</option><option value="Sales">Sales history</option>
            </select>
            <button className="btn-ghost ml-auto" onClick={() => { setParsed(null); setFile(null); }}>Start over</button>
          </div>

          <div className="card p-4 mb-4">
            <h2 className="text-sm font-semibold mb-3">Column mapping</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {fields.map(f => (
                <div key={f.key}>
                  <label className="label">{f.label}{f.required && <span className="text-red-500"> *</span>}</label>
                  <select className="input" value={mapping[f.key] ?? ''} onChange={e => setMapping(m => ({ ...m, [f.key]: e.target.value }))}>
                    <option value="">— not mapped —</option>
                    {parsed.headers.map(h => <option key={h}>{h}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {preview && (
            <div className="card p-4">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <h2 className="text-sm font-semibold">Preview</h2>
                <Badge tone="good">{preview.records.length} valid</Badge>
                {preview.errors.length > 0 && <Badge tone="bad">{preview.errors.length}+ issues</Badge>}
                <button className="btn-primary ml-auto" disabled={busy || !preview.records.length} onClick={runImport}>
                  {busy ? <Spinner /> : `Import ${preview.records.length} rows`}
                </button>
              </div>
              {preview.errors.length > 0 && (
                <div className="text-xs text-red-600 dark:text-red-400 mb-3 space-y-0.5 max-h-28 overflow-auto">
                  {preview.errors.map((e, i) => <p key={i}>{e}</p>)}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead><tr>{fields.map(f => <th key={f.key} className="th">{f.label}</th>)}</tr></thead>
                  <tbody>
                    {preview.records.slice(0, 8).map((r, i) => (
                      <tr key={i}>{fields.map(f => <td key={f.key} className="td num text-xs">{String(r[f.key] ?? '')}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <div className="mt-6">
        {history === null
          ? <button className="text-sm text-pulse-600 font-medium" onClick={loadHistory}>Show import history</button>
          : (
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[480px]">
                <thead><tr><th className="th">File</th><th className="th">Type</th><th className="th text-right">Rows</th><th className="th text-right">When</th></tr></thead>
                <tbody>
                  {history.map(h => (
                    <tr key={h.id}><td className="td">{h.file_name}</td><td className="td">{h.import_type}</td>
                      <td className="td text-right num">{h.record_count}</td><td className="td text-right num">{h.created_at?.slice(0, 16).replace('T', ' ')}</td></tr>
                  ))}
                  {!history.length && <tr><td className="td text-[rgb(var(--text-3))]" colSpan={4}>No imports yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </>
  );
}
