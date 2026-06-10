import { ReactNode, useEffect } from 'react';
import type { RiskStatus } from '@/types';

export function Spinner({ className = '' }: { className?: string }) {
  return <div className={`animate-spin rounded-full border-2 border-pulse-300 border-t-pulse-600 w-5 h-5 ${className}`} />;
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="text-sm text-[rgb(var(--text-2))] mt-0.5">{sub}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'warn' | 'bad' | 'good' }) {
  const color = tone === 'bad' ? 'text-red-600 dark:text-red-400' : tone === 'warn' ? 'text-amber-600 dark:text-amber-400' : tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : '';
  return (
    <div className="bg-[rgb(var(--surface-3))]/70 rounded-lg p-3.5">
      <p className="text-xs text-[rgb(var(--text-2))]">{label}</p>
      <p className={`text-2xl font-display font-semibold mt-0.5 num ${color}`}>{value}</p>
      {hint && <p className="text-[11px] text-[rgb(var(--text-3))] mt-0.5">{hint}</p>}
    </div>
  );
}

const riskStyles: Record<RiskStatus, string> = {
  'On track': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  'At risk': 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  Delayed: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  Delivered: 'bg-[rgb(var(--surface-3))] text-[rgb(var(--text-2))]',
};
export function RiskBadge({ risk, daysLate }: { risk: RiskStatus; daysLate?: number }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${riskStyles[risk]}`}>
      {risk}{daysLate ? <span className="num">+{daysLate}d</span> : null}
    </span>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'info' | 'warn' | 'bad' | 'good' }) {
  const map = {
    neutral: 'bg-[rgb(var(--surface-3))] text-[rgb(var(--text-2))]',
    info: 'bg-pulse-100 text-pulse-800 dark:bg-pulse-900/50 dark:text-pulse-200',
    warn: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    bad: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    good: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  };
  return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${map[tone]}`}>{children}</span>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-[8vh]" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`card w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[80vh] overflow-auto shadow-2xl`}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[rgb(var(--line))]/40 sticky top-0 bg-[rgb(var(--surface))] rounded-t-xl">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="text-[rgb(var(--text-3))] hover:text-[rgb(var(--text-1))]">✕</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="card p-10 text-center">
      <svg viewBox="0 0 64 24" className="w-24 mx-auto mb-3 text-pulse-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 14h12l5-10 7 18 5-8h14l5-6 6 10h6" />
      </svg>
      <p className="font-medium">{title}</p>
      <p className="text-sm text-[rgb(var(--text-2))] mt-1 max-w-sm mx-auto">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Stars({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map(i => (
        <button key={i} type="button" disabled={!onChange} onClick={() => onChange?.(i)}
          aria-label={`${i} star${i > 1 ? 's' : ''}`}
          className={`text-base leading-none ${i <= value ? 'text-amber-500' : 'text-[rgb(var(--line))]'} ${onChange ? 'hover:scale-110 transition' : ''}`}>★</button>
      ))}
    </span>
  );
}

export function Toast({ message, kind }: { message: string; kind: 'ok' | 'err' }) {
  return (
    <div className={`fixed bottom-5 right-5 z-[60] px-4 py-2.5 rounded-lg text-sm font-medium shadow-lg
      ${kind === 'ok' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>{message}</div>
  );
}
