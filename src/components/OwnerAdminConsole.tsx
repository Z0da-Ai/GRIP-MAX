import React, { useCallback, useEffect, useState } from 'react';
import { authenticatedApiFetch } from '../firebase';
import { RefreshCw, ShieldCheck, UserPlus, UserX } from 'lucide-react';

type AdminRole = 'security_admin' | 'support_admin' | 'operations_admin' | 'content_admin';
type AdminMember = {
  uid: string;
  email: string;
  // Firestore is a runtime boundary: tolerate legacy or malformed values without crashing the console.
  role: string;
  status: string;
  permissions?: string[];
  createdAt?: unknown;
};

const ROLE_LABELS: Record<AdminRole, { ar: string; en: string }> = {
  security_admin: { ar: 'مسؤول الأمان', en: 'Security Admin' },
  support_admin: { ar: 'دعم محدود', en: 'Support Admin' },
  operations_admin: { ar: 'مسؤول العمليات', en: 'Operations Admin' },
  content_admin: { ar: 'مسؤول المحتوى', en: 'Content Admin' },
};

interface OwnerAdminConsoleProps {
  lang: 'ar' | 'en';
}

export const OwnerAdminConsole: React.FC<OwnerAdminConsoleProps> = ({ lang }) => {
  const isRtl = lang === 'ar';
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [targetUid, setTargetUid] = useState('');
  const [role, setRole] = useState<AdminRole>('support_admin');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await authenticatedApiFetch('/api/admin/members');
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not load admin members.');
      setMembers(Array.isArray(data.members) ? data.members : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin members.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadMembers(); }, [loadMembers]);

  const addOrUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    const uid = targetUid.trim();
    if (!uid) {
      setError(isRtl ? 'أدخل Firebase UID للحساب.' : 'Enter the account Firebase UID.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await authenticatedApiFetch(`/api/admin/members/${encodeURIComponent(uid)}`, {
        method: 'PUT', body: JSON.stringify({ role }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not update admin membership.');
      setNotice(isRtl ? 'تم تحديث صلاحيات المسؤول.' : 'Admin membership updated.');
      setTargetUid('');
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update admin membership.');
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (member: AdminMember) => {
    const confirmed = window.confirm(isRtl
      ? `هل تريد إلغاء صلاحيات ${member.email || member.uid}؟`
      : `Revoke admin access for ${member.email || member.uid}?`);
    if (!confirmed) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await authenticatedApiFetch(`/api/admin/members/${encodeURIComponent(member.uid)}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not revoke admin membership.');
      setNotice(isRtl ? 'تم إلغاء الصلاحيات.' : 'Admin access revoked.');
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke admin membership.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="p-4 rounded-2xl bg-[#171722] border border-amber-400/25 space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-amber-300 flex items-center gap-2"><ShieldCheck className="w-4 h-4" />{isRtl ? 'إدارة مسؤولي GRIP' : 'GRIP Admin Management'}</h3>
          <p className="text-[11px] text-slate-400 mt-1">{isRtl ? 'إضافة وإلغاء صلاحيات الإداريين المفوضين. الـ Owner محمي ولا يمكن تعديله من هنا.' : 'Grant or revoke delegated admin access. The Owner is protected from changes here.'}</p>
        </div>
        <button type="button" onClick={() => void loadMembers()} disabled={loading || saving} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-50" aria-label={isRtl ? 'تحديث القائمة' : 'Refresh list'}><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
      </div>

      <form onSubmit={addOrUpdate} className="space-y-2">
        <label className="block text-[11px] text-slate-300 font-semibold">Firebase UID</label>
        <input value={targetUid} onChange={(e) => setTargetUid(e.target.value)} placeholder={isRtl ? 'الصق UID الخاص بالحساب' : 'Paste account UID'} autoComplete="off" spellCheck={false} className="w-full min-h-[42px] px-3 rounded-xl bg-[#0f0f18] border border-white/10 text-xs text-white outline-none focus:border-amber-400/50" />
        <div className="flex gap-2">
          <select value={role} onChange={(e) => setRole(e.target.value as AdminRole)} className="min-w-0 flex-1 min-h-[42px] px-3 rounded-xl bg-[#0f0f18] border border-white/10 text-xs text-white outline-none">
            {(Object.keys(ROLE_LABELS) as AdminRole[]).map((value) => <option key={value} value={value}>{isRtl ? ROLE_LABELS[value].ar : ROLE_LABELS[value].en}</option>)}
          </select>
          <button type="submit" disabled={saving || loading || !targetUid.trim()} className="min-h-[42px] px-4 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"><UserPlus className="w-4 h-4" />{isRtl ? 'حفظ' : 'Save'}</button>
        </div>
      </form>

      {error && <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 rounded-lg p-2">{error}</p>}
      {notice && <p role="status" className="text-xs text-emerald-300 bg-emerald-500/10 rounded-lg p-2">{notice}</p>}

      <div className="space-y-2">
        <div className="flex items-center justify-between"><p className="text-xs font-bold text-slate-200">{isRtl ? 'الأعضاء الإداريون' : 'Admin members'}</p><span className="text-[10px] text-slate-500">{members.length}</span></div>
        {loading && members.length === 0 ? <p className="text-xs text-slate-500">{isRtl ? 'جارٍ التحميل…' : 'Loading…'}</p> : members.length === 0 ? <p className="text-xs text-slate-500">{isRtl ? 'لا توجد حسابات إدارية.' : 'No admin members found.'}</p> : members.map((member) => (
          <div key={member.uid} className="flex items-center gap-2 p-3 rounded-xl bg-black/20 border border-white/5">
            <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-white truncate">{member.email || member.uid}</p><p className="text-[10px] text-slate-500 truncate">{member.role === 'owner' ? 'OWNER' : (ROLE_LABELS as Record<string, { ar: string; en: string }>)[member.role]?.en || 'Unknown role'} · {member.status}</p><p className="text-[9px] text-slate-600 truncate">{member.uid}</p></div>
            {member.role !== 'owner' && member.status === 'active' && <button type="button" disabled={saving} onClick={() => void revoke(member)} className="p-2 rounded-lg text-rose-300 hover:bg-rose-500/10 disabled:opacity-50" aria-label={isRtl ? 'إلغاء الصلاحيات' : 'Revoke access'}><UserX className="w-4 h-4" /></button>}
          </div>
        ))}
      </div>
    </section>
  );
};
