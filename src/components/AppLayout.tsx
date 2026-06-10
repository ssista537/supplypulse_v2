import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth, useTheme } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';

const NAV = [
  { to: '/app/dashboard', label: 'Dashboard', icon: 'M3 13h6V3H3v10zm8 8h6V11h-6v10zm0-12h6V3h-6v6zM3 21h6v-6H3v6z' },
  { to: '/app/reorder', label: 'Reorder advisor', icon: 'M4 12a8 8 0 0 1 14-5m2 5a8 8 0 0 1-14 5M18 3v4h-4M6 21v-4h4' },
  { to: '/app/orders', label: 'Purchase orders', icon: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6zM3 6h18M16 10a4 4 0 0 1-8 0' },
  { to: '/app/inventory', label: 'Inventory', icon: 'M21 8 12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8' },
  { to: '/app/suppliers', label: 'Suppliers', icon: 'M1 3h15v13H1zM16 8h4l3 3v5h-7V8zM5.5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm13 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z' },
  { to: '/app/forecasting', label: 'Forecasting', icon: 'M3 3v18h18M7 14l4-4 3 3 5-6' },
  { to: '/app/costs', label: 'Cost analysis', icon: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' },
  { to: '/app/what-if', label: 'What-if', icon: 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z' },
  { to: '/app/alerts', label: 'Alerts', icon: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0' },
  { to: '/app/import', label: 'Import data', icon: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3' },
  { to: '/app/settings', label: 'Settings', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' },
];

function Icon({ d, className = 'w-4 h-4' }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><path d={d} /></svg>;
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="8" className="fill-pulse-600" />
        <path d="M5 18h6l3-8 4 12 3-6h6" fill="none" stroke="#EEEDFE" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="font-display font-semibold tracking-tight">SupplyPulse</span>
    </span>
  );
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pos, inventory } = useData();
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQ(''); setTimeout(() => inputRef.current?.focus(), 10); } }, [open]);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return NAV.map(n => ({ kind: 'page', label: n.label, sub: '', to: n.to }));
    const out: { kind: string; label: string; sub: string; to: string }[] = [];
    for (const n of NAV) if (n.label.toLowerCase().includes(t)) out.push({ kind: 'page', label: n.label, sub: '', to: n.to });
    const seenPO = new Set<string>();
    for (const p of pos) {
      if (out.length > 14) break;
      if (!seenPO.has(p.po_number) && (p.po_number.toLowerCase().includes(t) || p.supplier.toLowerCase().includes(t))) {
        seenPO.add(p.po_number);
        out.push({ kind: 'PO', label: p.po_number, sub: `${p.supplier} · ${p.sku}`, to: `/app/orders?q=${encodeURIComponent(p.po_number)}` });
      }
    }
    for (const i of inventory) {
      if (out.length > 18) break;
      if (i.sku.toLowerCase().includes(t) || (i.description ?? '').toLowerCase().includes(t))
        out.push({ kind: 'SKU', label: i.sku, sub: `${i.description ?? ''} · ${i.quantity_on_hand} on hand`, to: `/app/inventory?q=${encodeURIComponent(i.sku)}` });
    }
    return out;
  }, [q, pos, inventory]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/45 p-4 pt-[12vh]" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="card max-w-xl mx-auto overflow-hidden shadow-2xl">
        <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)}
          placeholder="Search POs, SKUs, suppliers, pages…"
          className="w-full h-12 px-4 bg-transparent text-sm focus:outline-none border-b border-[rgb(var(--line))]/40"
          onKeyDown={e => { if (e.key === 'Enter' && results[0]) { nav(results[0].to); onClose(); } }} />
        <div className="max-h-72 overflow-auto py-1">
          {results.map((r, i) => (
            <button key={i} onClick={() => { nav(r.to); onClose(); }}
              className="w-full flex items-center gap-3 px-4 py-2 text-sm text-left hover:bg-[rgb(var(--surface-3))]/60">
              <span className="text-[10px] uppercase tracking-wide text-[rgb(var(--text-3))] w-9 shrink-0">{r.kind}</span>
              <span className="font-medium">{r.label}</span>
              <span className="text-[rgb(var(--text-3))] truncate">{r.sub}</span>
            </button>
          ))}
          {!results.length && <p className="px-4 py-6 text-sm text-[rgb(var(--text-3))] text-center">No matches.</p>}
        </div>
      </div>
    </div>
  );
}

export default function AppLayout() {
  const { org, user, role, signOut } = useAuth();
  const { dark, toggle } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(o => !o); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const initials = (user?.email ?? '?').slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen flex">
      <aside className={`fixed lg:static inset-y-0 left-0 z-40 w-56 shrink-0 bg-[rgb(var(--surface))] border-r border-[rgb(var(--line))]/50
        flex flex-col transition-transform lg:translate-x-0 ${mobileNav ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="px-4 py-4"><Logo /></div>
        <nav className="flex-1 px-2 space-y-0.5 overflow-auto">
          {NAV.map(n => (
            <NavLink key={n.to} to={n.to} onClick={() => setMobileNav(false)}
              className={({ isActive }) => `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition
                ${isActive ? 'bg-pulse-50 dark:bg-pulse-900/40 text-pulse-700 dark:text-pulse-200 font-medium' : 'text-[rgb(var(--text-2))] hover:bg-[rgb(var(--surface-3))]/60 hover:text-[rgb(var(--text-1))]'}`}>
              <Icon d={n.icon} /> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="px-4 py-3 border-t border-[rgb(var(--line))]/40 text-xs text-[rgb(var(--text-3))]">
          {org?.name} · {role}
        </div>
      </aside>
      {mobileNav && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMobileNav(false)} />}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 shrink-0 flex items-center gap-3 px-4 bg-[rgb(var(--surface))]/80 backdrop-blur border-b border-[rgb(var(--line))]/50 sticky top-0 z-20">
          <button className="lg:hidden btn-ghost h-8 px-2" onClick={() => setMobileNav(true)} aria-label="Open menu">☰</button>
          <button onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-2 h-8 px-3 rounded-lg border border-[rgb(var(--line))]/60 text-sm text-[rgb(var(--text-3))] hover:border-[rgb(var(--line))] min-w-0">
            <span>Search</span><kbd className="text-[10px] border border-[rgb(var(--line))]/60 rounded px-1">⌘K</kbd>
          </button>
          <div className="flex-1" />
          <button onClick={toggle} className="btn-ghost h-8 px-2.5" aria-label="Toggle theme">{dark ? '☀' : '☾'}</button>
          <div className="relative group">
            <button className="w-8 h-8 rounded-full bg-pulse-100 dark:bg-pulse-900/60 text-pulse-700 dark:text-pulse-200 text-xs font-semibold">{initials}</button>
            <div className="absolute right-0 mt-1 hidden group-focus-within:block group-hover:block card p-1 w-44 text-sm shadow-lg">
              <p className="px-3 py-1.5 text-xs text-[rgb(var(--text-3))] truncate">{user?.email}</p>
              <button onClick={signOut} className="w-full text-left px-3 py-1.5 rounded-md hover:bg-[rgb(var(--surface-3))]/60">Sign out</button>
            </div>
          </div>
        </header>
        <main className="flex-1 p-4 lg:p-6 max-w-[1200px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
