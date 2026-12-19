import { FormEvent, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { AppUser, PRIMARY_ADMIN_EMAIL, ROLE_DISPLAY_LABEL, UserRole } from '../types';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatShortDate } from '../lib/format';
import { logActivity, updateUserRoleOrStatus } from '../lib/firestoreOps';

export function UsersPage() {
  const { appUser } = useAuth();
  const { users, preAuthorizedWorkers } = useData();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRegion, setInviteRegion] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const handlePreAddWorker = async (e: FormEvent) => {
    e.preventDefault();
    if (!appUser) return;
    setFeedback(null);
    const emailLower = inviteEmail.trim().toLowerCase();
    if (!emailLower || !emailLower.includes('@') || !emailLower.includes('.')) {
      setFeedback({ type: 'err', text: 'Enter a valid Gmail address.' });
      return;
    }
    setSaving(true);
    try {
      await setDoc(doc(db, 'preAuthorizedWorkers', emailLower), {
        email: emailLower,
        role: 'worker',
        assignedRegion: inviteRegion.trim().slice(0, 120),
        addedBy: appUser.email,
        createdAt: new Date().toISOString(),
      });
      await logActivity(
        appUser.email,
        appUser.uid,
        'worker_preauthorized',
        `Pre-added ${emailLower} as Worker${inviteRegion ? ` (${inviteRegion.trim()})` : ''}`
      );
      setInviteEmail('');
      setInviteRegion('');
      setFeedback({
        type: 'ok',
        text: `${emailLower} will receive the Worker role automatically on first Google sign-in.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `preAuthorizedWorkers/${emailLower}`);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveInvite = async (email: string) => {
    try {
      await deleteDoc(doc(db, 'preAuthorizedWorkers', email));
      setFeedback({ type: 'ok', text: `Removed pre-authorized invite for ${email}.` });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `preAuthorizedWorkers/${email}`);
    }
  };

  const handleRoleChange = async (target: AppUser, nextRole: UserRole) => {
    if (!appUser) return;
    setFeedback(null);
    try {
      await updateUserRoleOrStatus(target, { role: nextRole }, appUser);
      setFeedback({
        type: 'ok',
        text: `Updated ${target.email} role to ${ROLE_DISPLAY_LABEL[nextRole]}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleStatusToggle = async (target: AppUser) => {
    if (!appUser) return;
    setFeedback(null);
    const nextStatus = target.status === 'active' ? 'disabled' : 'active';
    try {
      await updateUserRoleOrStatus(target, { status: nextStatus }, appUser);
      setFeedback({
        type: 'ok',
        text: `${target.email} is now ${nextStatus}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-on-surface">Users Management</h1>
        <span className="text-[13px] text-on-surface-muted">
          Client accounts are always displayed as &quot;User&quot;.
        </span>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-lg px-4 py-3 text-sm font-medium ${
            feedback.type === 'err'
              ? 'bg-status-error-bg text-status-error-text'
              : 'bg-status-success-bg text-status-success-text'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Add by Gmail (Pre-add Worker) */}
      <section className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold text-on-surface">
            Add by Gmail (Pre-add Worker)
          </h2>
          <p className="text-[13px] text-on-surface-muted mt-0.5">
            This Gmail receives the Worker role automatically on its first Google sign-in.
          </p>
        </div>

        <form
          onSubmit={(e) => void handlePreAddWorker(e)}
          className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
        >
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Gmail Address</span>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="worker.name@gmail.com"
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">
              Assigned Region (optional)
            </span>
            <input
              type="text"
              value={inviteRegion}
              onChange={(e) => setInviteRegion(e.target.value)}
              placeholder="e.g., Madikeri / Mysuru"
              className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-4 rounded-lg bg-primary text-on-primary hover:bg-primary-dark text-sm font-semibold disabled:opacity-50"
          >
            {saving ? 'Adding…' : 'Pre-add as Worker'}
          </button>
        </form>

        {preAuthorizedWorkers.length > 0 && (
          <div className="pt-3 border-t border-border flex flex-col gap-2">
            <span className="text-xs font-medium text-on-surface-muted">
              Pending pre-added Worker invites ({preAuthorizedWorkers.length})
            </span>
            {preAuthorizedWorkers.map((inv) => (
              <div
                key={inv.email}
                className="p-3 rounded-lg bg-surface-subtle border border-border flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-sm text-on-surface truncate">{inv.email}</span>
                  <span className="inline-flex px-2.5 py-0.5 rounded-full bg-status-warning-bg text-status-warning-text text-xs font-medium">
                    Pending first sign-in{inv.assignedRegion ? ` · ${inv.assignedRegion}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemoveInvite(inv.email)}
                  className="min-h-[36px] px-3 rounded-lg text-status-error-text hover:bg-status-error-bg text-xs font-semibold"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Users Table (>=768px) & Cards (<768px) */}
      <section className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-subtle border-b border-border">
              <tr>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Name</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Email</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Role</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Status</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Region</th>
                <th className="px-4 py-2.5 text-xs font-medium text-on-surface-muted">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-[13px]">
              {users.map((u) => {
                const isPrimary = u.email.toLowerCase() === PRIMARY_ADMIN_EMAIL;
                const isSelf = u.uid === appUser?.uid;
                const roleLocked = isPrimary || isSelf;
                return (
                  <tr key={u.uid}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-on-surface">{u.name}</span>
                        {isPrimary && (
                          <span title="Primary admin — cannot be disabled or demoted">
                            <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                          </span>
                        )}
                      </div>
                      {isPrimary && (
                        <span className="text-[11px] text-on-surface-muted">
                          Primary admin · Cannot change own role
                        </span>
                      )}
                      {!isPrimary && isSelf && (
                        <span className="text-[11px] text-on-surface-muted">
                          You · Cannot change own role
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-on-surface">{u.email}</td>
                    <td className="px-4 py-3">
                      <select
                        disabled={roleLocked}
                        aria-label={`Role for ${u.email}`}
                        value={u.role}
                        onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                        className="min-h-[36px] px-2 rounded-lg border border-border bg-surface text-xs disabled:bg-surface-subtle disabled:text-on-surface-muted disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <option value="client">User</option>
                        <option value="worker">Worker</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={isPrimary}
                        onClick={() => void handleStatusToggle(u)}
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium disabled:cursor-not-allowed ${
                          u.status === 'active'
                            ? 'bg-status-success-bg text-status-success-text'
                            : 'bg-status-error-bg text-status-error-text'
                        }`}
                      >
                        {u.status === 'active'
                          ? isPrimary
                            ? 'Active (Locked)'
                            : 'Active'
                          : 'Disabled'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-on-surface-muted">
                      {u.assignedRegion || '—'}
                    </td>
                    <td className="px-4 py-3 text-on-surface-muted tabular-nums whitespace-nowrap">
                      {formatShortDate(u.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="md:hidden divide-y divide-border">
          {users.map((u) => {
            const isPrimary = u.email.toLowerCase() === PRIMARY_ADMIN_EMAIL;
            const isSelf = u.uid === appUser?.uid;
            const roleLocked = isPrimary || isSelf;
            return (
              <div key={u.uid} className="p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-on-surface flex items-center gap-1.5 min-w-0 truncate">
                    {u.name}
                    {isPrimary && <ShieldCheck className="w-4 h-4 text-primary shrink-0" />}
                  </span>
                  <button
                    type="button"
                    disabled={isPrimary}
                    onClick={() => void handleStatusToggle(u)}
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      u.status === 'active'
                        ? 'bg-status-success-bg text-status-success-text'
                        : 'bg-status-error-bg text-status-error-text'
                    }`}
                  >
                    {u.status === 'active' ? 'Active' : 'Disabled'}
                  </button>
                </div>
                <span className="text-[13px] text-on-surface-muted break-all">{u.email}</span>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <select
                    disabled={roleLocked}
                    value={u.role}
                    onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                    className="min-h-[38px] px-2.5 rounded-lg border border-border bg-surface text-xs disabled:opacity-60"
                  >
                    <option value="client">User</option>
                    <option value="worker">Worker</option>
                    <option value="admin">Admin</option>
                  </select>
                  <span className="text-xs text-on-surface-muted tabular-nums">
                    {formatShortDate(u.createdAt)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
