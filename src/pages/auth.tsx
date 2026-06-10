import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { Logo } from '@/components/AppLayout';
import { Spinner } from '@/components/ui';

export function AuthShell({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid place-items-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-6"><Link to="/"><Logo size={30} /></Link></div>
        <div className="card p-6">
          <h1 className="text-lg font-semibold mb-1">{title}</h1>
          {sub && <p className="text-sm text-[rgb(var(--text-2))] mb-4">{sub}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 max-w-5xl w-full mx-auto">
        <Logo size={28} />
        <div className="flex gap-2">
          <Link to="/login" className="btn-ghost">Sign in</Link>
          <Link to="/signup" className="btn-primary">Get started</Link>
        </div>
      </header>
      <main className="flex-1 grid place-items-center px-6">
        <div className="max-w-2xl text-center py-16">
          <svg viewBox="0 0 200 40" className="w-56 mx-auto mb-8 text-pulse-500" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2 24h36l10-16 14 28 10-18 8 10h32l8-14 10 22 8-12h60" />
          </svg>
          <h1 className="text-4xl font-semibold tracking-tight leading-tight">
            Your supply chain has a heartbeat.<br />Start listening to it.
          </h1>
          <p className="text-[rgb(var(--text-2))] mt-4 max-w-lg mx-auto">
            SupplyPulse turns purchase orders, shipments, and sales history into one signal:
            what to order, from whom, and by when — before stockouts and late POs cost you.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link to="/signup" className="btn-primary h-11 px-6 text-base">Create your workspace</Link>
            <Link to="/login" className="btn-ghost h-11 px-6 text-base">Sign in</Link>
          </div>
          <p className="text-xs text-[rgb(var(--text-3))] mt-10">
            Lead-time prediction · Reorder advisor · Supplier scorecards · Demand forecasting · Landed-cost analysis
          </p>
        </div>
      </main>
    </div>
  );
}

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setErr(error.message);
    else nav('/app/dashboard');
  };

  return (
    <AuthShell title="Sign in" sub="Welcome back.">
      <form onSubmit={submit} className="space-y-3">
        <div><label className="label">Email</label><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
        <div><label className="label">Password</label><input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} required /></div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : 'Sign in'}</button>
      </form>
      <p className="text-sm text-[rgb(var(--text-2))] mt-4">No account? <Link to="/signup" className="text-pulse-600 font-medium">Sign up</Link></p>
    </AuthShell>
  );
}

export function Signup() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);
  const [params] = useSearchParams();
  const invite = params.get('invite');
  const nav = useNavigate();

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { data, error } = await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    if (!data.session) { setConfirmSent(true); return; }
    nav(invite ? `/onboarding?invite=${invite}` : '/onboarding');
  };

  if (confirmSent) return (
    <AuthShell title="Check your email" sub={`We sent a confirmation link to ${email}. After confirming, sign in${invite ? ' — your invite link will still work' : ''}.`}>
      <Link to="/login" className="btn-primary w-full">Go to sign in</Link>
    </AuthShell>
  );

  return (
    <AuthShell title="Create your account" sub={invite ? 'You were invited to join a workspace.' : 'Free to start. Your team joins with one link.'}>
      <form onSubmit={submit} className="space-y-3">
        <div><label className="label">Work email</label><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
        <div><label className="label">Password</label><input className="input" type="password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required /></div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : 'Create account'}</button>
      </form>
      <p className="text-sm text-[rgb(var(--text-2))] mt-4">Have an account? <Link to={invite ? `/login?invite=${invite}` : '/login'} className="text-pulse-600 font-medium">Sign in</Link></p>
    </AuthShell>
  );
}

export function Onboarding() {
  const [name, setName] = useState('');
  const [token, setToken] = useState(useSearchParams()[0].get('invite') ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const { refreshOrg } = useAuth();
  const nav = useNavigate();

  const createOrg = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { error } = await supabase.rpc('create_organization', { p_name: name.trim() });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await refreshOrg(); nav('/app/dashboard');
  };

  const joinOrg = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { error } = await supabase.rpc('redeem_invite', { p_token: token.trim() });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await refreshOrg(); nav('/app/dashboard');
  };

  return (
    <AuthShell title="Set up your workspace" sub="Create a new organization, or join your team with an invite code.">
      <form onSubmit={createOrg} className="space-y-3">
        <div><label className="label">Organization name</label><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Acme Manufacturing" required minLength={2} /></div>
        <button className="btn-primary w-full" disabled={busy}>Create organization</button>
      </form>
      <div className="flex items-center gap-3 my-5 text-xs text-[rgb(var(--text-3))]">
        <span className="flex-1 h-px bg-[rgb(var(--line))]/50" />or<span className="flex-1 h-px bg-[rgb(var(--line))]/50" />
      </div>
      <form onSubmit={joinOrg} className="space-y-3">
        <div><label className="label">Invite code</label><input className="input" value={token} onChange={e => setToken(e.target.value)} placeholder="Paste invite code" required /></div>
        <button className="btn-ghost w-full" disabled={busy}>Join with invite</button>
      </form>
      {err && <p className="text-sm text-red-600 mt-3">{err}</p>}
    </AuthShell>
  );
}
