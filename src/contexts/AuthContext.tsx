import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Org, Role } from '@/types';

interface AuthState {
  session: Session | null;
  user: User | null;
  org: Org | null;
  role: Role | null;
  loading: boolean;
  refreshOrg: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<AuthState>(null!);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [org, setOrg] = useState<Org | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);

  const loadOrg = useCallback(async (userId: string | undefined) => {
    if (!userId) { setOrg(null); setRole(null); return; }
    const { data: m } = await supabase
      .from('org_members').select('org_id, role, organizations(id, name)')
      .eq('user_id', userId).limit(1).maybeSingle();
    if (m) {
      const o = (m as any).organizations as Org;
      setOrg(o ?? null);
      setRole((m as any).role as Role);
    } else { setOrg(null); setRole(null); }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadOrg(data.session?.user?.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange(async (_e, s) => {
      setSession(s);
      await loadOrg(s?.user?.id);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadOrg]);

  const refreshOrg = useCallback(async () => loadOrg(session?.user?.id), [loadOrg, session]);
  const signOut = useCallback(async () => { await supabase.auth.signOut(); }, []);

  return (
    <AuthCtx.Provider value={{ session, user: session?.user ?? null, org, role, loading, refreshOrg, signOut }}>
      {children}
    </AuthCtx.Provider>
  );
}

// ---- Theme ----
interface ThemeState { dark: boolean; toggle: () => void }
const ThemeCtx = createContext<ThemeState>(null!);
export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [dark, setDark] = useState(() =>
    typeof window !== 'undefined' &&
    (localStorage.getItem('sp-theme') === 'dark' ||
      (!localStorage.getItem('sp-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches)),
  );
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('sp-theme', dark ? 'dark' : 'light');
  }, [dark]);
  return <ThemeCtx.Provider value={{ dark, toggle: () => setDark(d => !d) }}>{children}</ThemeCtx.Provider>;
}
