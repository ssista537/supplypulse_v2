import { FormEvent, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth, useTheme } from '@/contexts/AuthContext';
import { PageHeader, Badge, Spinner } from '@/components/ui';
import type { ActivityEntry, Role } from '@/types';

interface MemberRow { user_id: string; role: Role; created_at: string }
interface InviteRow { id: string; token: string; role: Role; expires_at: string }

export default function Settings() {
  const { org, user, role, refreshOrg } = useAuth();
  const { dark, toggle } = useTheme();
  const isAdmin = role === 'admin';

  const [name, setName] = useState(org?.name ?? '');
  const [saved, setSaved] = useState(false);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [copied, setCopied] = useState('');

  useEffect(() => { setName(org?.name ?? ''); }, [org]);

  useEffect(() => {
    if (!org) return;
    supabase.from('org_members').select('user_id, role, created_at').eq('org_id', org.id)
      .then(({ data }) => setMembers((data ?? []) as MemberRow[]));
    supabase.from('activity_log').select('*').eq('org_id', org.id).order('created_at', { ascending: false }).limit(25)
      .then(({ data }) => setActivity((data ?? []) as ActivityEntry[]));
    if (isAdmin) supabase.from('org_invites').select('id, token, role, expires_at').eq('org_id', org.id).gt('expires_at', new Date().toISOString())
      .then(({ data }) => setInvites((data ?? []) as InviteRow[]));
  }, [org, isAdmin]);

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!org) return;
    const { error } = await supabase.from('organizations').update({ name: name.trim() }).eq('id', org.id);
    if (!error) { setSaved(true); setTimeout(() => setSaved(false), 2000); await refreshOrg(); }
  };

  const createInvite = async (r: Role) => {
    if (!org) return;
    const { data } = await supabase.from('org_invites').insert({ org_id: org.id, role: r, created_by: user?.id }).select().single();
    if (data) setInvites(v => [...v, data as InviteRow]);
  };

  const copyInvite = (token: string) => {
    const url = `${window.location.origin}/signup?invite=${token}`;
    navigator.clipboard.writeText(url);
    setCopied(token); setTimeout(() => setCopied(''), 1500);
  };

  const revoke = async (id: string) => {
    await supabase.from('org_invites').delete().eq('id', id);
    setInvites(v => v.filter(x => x.id !== id));
  };

  const setMemberRole = async (uid: string, r: Role) => {
    if (!org) return;
    await supabase.from('org_members').update({ role: r }).eq('org_id', org.id).eq('user_id', uid);
    setMembers(m => m.map(x => x.user_id === uid ? { ...x, role: r } : x));
  };

  const removeMember = async (uid: string) => {
    if (!org || !confirm('Remove this member from the organization?')) return;
    await supabase.from('org_members').delete().eq('org_id', org.id).eq('user_id', uid);
    setMembers(m => m.filter(x => x.user_id !== uid));
  };

  if (!org) return <div className="grid place-items-center py-24"><Spinner className="w-7 h-7" /></div>;

  return (
    <>
      <PageHeader title="Settings" sub={`${org.name} · you are ${role}`} />
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="space-y-4">
          <div className="card p-4">
            <h2 className="text-sm font-semibold mb-3">Organization</h2>
            <form onSubmit={saveName} className="flex gap-2">
              <input className="input" value={name} onChange={e => setName(e.target.value)} disabled={!isAdmin} minLength={2} required />
              {isAdmin && <button className="btn-primary">{saved ? 'Saved ✓' : 'Save'}</button>}
            </form>
            {!isAdmin && <p className="text-xs text-[rgb(var(--text-3))] mt-2">Only admins can rename the organization.</p>}
          </div>

          <div className="card p-4">
            <h2 className="text-sm font-semibold mb-3">Members <span className="font-normal text-[rgb(var(--text-3))]">({members.length})</span></h2>
            <div className="space-y-2">
              {members.map(m => (
                <div key={m.user_id} className="flex items-center gap-2 text-sm">
                  <span className="font-mono text-xs text-[rgb(var(--text-2))] truncate flex-1">{m.user_id === user?.id ? `${user.email} (you)` : m.user_id}</span>
                  {isAdmin && m.user_id !== user?.id ? (
                    <>
                      <select className="input w-28 h-8" value={m.role} onChange={e => setMemberRole(m.user_id, e.target.value as Role)}>
                        <option value="admin">admin</option><option value="member">member</option>
                      </select>
                      <button className="text-red-600 text-sm" onClick={() => removeMember(m.user_id)}>Remove</button>
                    </>
                  ) : <Badge tone={m.role === 'admin' ? 'info' : 'neutral'}>{m.role}</Badge>}
                </div>
              ))}
            </div>
            <p className="text-xs text-[rgb(var(--text-3))] mt-2">Member emails aren't visible client-side for privacy; IDs shown instead. Your own row shows your email.</p>
          </div>

          {isAdmin && (
            <div className="card p-4">
              <h2 className="text-sm font-semibold mb-3">Invite teammates</h2>
              <div className="flex gap-2 mb-3">
                <button className="btn-primary" onClick={() => createInvite('member')}>New member invite</button>
                <button className="btn-ghost" onClick={() => createInvite('admin')}>New admin invite</button>
              </div>
              <div className="space-y-2">
                {invites.map(i => (
                  <div key={i.id} className="flex items-center gap-2 text-sm">
                    <Badge tone={i.role === 'admin' ? 'info' : 'neutral'}>{i.role}</Badge>
                    <span className="font-mono text-xs truncate flex-1">…{i.token.slice(-10)}</span>
                    <span className="text-xs text-[rgb(var(--text-3))] num">exp {i.expires_at.slice(0, 10)}</span>
                    <button className="text-pulse-600 text-sm font-medium" onClick={() => copyInvite(i.token)}>{copied === i.token ? 'Copied ✓' : 'Copy link'}</button>
                    <button className="text-red-600 text-sm" onClick={() => revoke(i.id)}>Revoke</button>
                  </div>
                ))}
                {!invites.length && <p className="text-xs text-[rgb(var(--text-3))]">No active invites. Create one and share the link — it expires in 14 days.</p>}
              </div>
            </div>
          )}

          <div className="card p-4">
            <h2 className="text-sm font-semibold mb-3">Appearance</h2>
            <button className="btn-ghost" onClick={toggle}>{dark ? 'Switch to light mode ☀' : 'Switch to dark mode ☾'}</button>
          </div>
        </div>

        <div className="card p-4 h-fit">
          <h2 className="text-sm font-semibold mb-3">Recent activity</h2>
          <div className="space-y-2 max-h-[480px] overflow-auto">
            {activity.map(a => (
              <div key={a.id} className="text-sm border-t first:border-t-0 border-[rgb(var(--line))]/40 pt-2 first:pt-0">
                <p><span className="font-medium">{a.action}</span>{a.entity_id && <span className="font-mono text-[rgb(var(--text-2))]"> · {a.entity_id}</span>}</p>
                <p className="text-xs text-[rgb(var(--text-3))]">{a.detail ? `${a.detail} · ` : ''}<span className="num">{a.created_at?.slice(0, 16).replace('T', ' ')}</span></p>
              </div>
            ))}
            {!activity.length && <p className="text-sm text-[rgb(var(--text-3))]">Nothing logged yet.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
