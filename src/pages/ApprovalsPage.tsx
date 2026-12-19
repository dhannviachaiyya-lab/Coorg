import { useMemo, useState } from 'react';
import { Approval } from '../types';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { formatDateTime, formatINR } from '../lib/format';
import { decideOrderApproval, decideStockApproval } from '../lib/firestoreOps';

export function ApprovalsPage() {
  const { appUser } = useAuth();
  const { approvals, settings } = useData();
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const pendingCount = useMemo(
    () => approvals.filter((a) => a.status === 'pending').length,
    [approvals]
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return approvals;
    return approvals.filter((a) => a.status === filter);
  }, [approvals, filter]);

  const handleDecision = async (apr: Approval, decision: 'approved' | 'rejected') => {
    if (!appUser) return;
    setBusyId(apr.id);
    setFeedback(null);
    try {
      const note = notes[apr.id] || '';
      if (apr.type === 'order') {
        await decideOrderApproval(apr, decision, note, appUser);
      } else {
        await decideStockApproval(apr, decision, note, appUser);
      }
      setFeedback({
        type: 'ok',
        text: `${apr.label || apr.refId} marked ${decision}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const threshold = settings.approvalThreshold ?? 50000;

  return (
    <div className="flex flex-col gap-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-on-surface">Approvals Queue</h1>
        <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-surface border border-border">
          {(
            [
              { id: 'pending', label: 'Pending', count: pendingCount },
              { id: 'approved', label: 'Approved' },
              { id: 'rejected', label: 'Rejected' },
              { id: 'all', label: 'All' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`min-h-[36px] px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                filter === t.id
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <span>{t.label}</span>
              {'count' in t && (
                <span
                  className={`px-1.5 rounded-full text-[11px] tabular-nums ${
                    filter === t.id
                      ? 'bg-surface text-primary'
                      : 'bg-surface-subtle text-on-surface-muted'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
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

      {filtered.length === 0 ? (
        <div className="bg-surface border border-border rounded-xl p-8 text-center text-sm text-on-surface-muted">
          No {filter === 'all' ? '' : `${filter} `}approval items.
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filtered.map((apr) => {
            const isPending = apr.status === 'pending';
            const isBusy = busyId === apr.id;
            return (
              <article
                key={apr.id}
                className="bg-surface border border-border rounded-xl p-4 md:p-6 flex flex-col gap-4 min-w-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          apr.status === 'pending'
                            ? 'bg-status-warning-bg text-status-warning-text'
                            : apr.status === 'approved'
                              ? 'bg-status-success-bg text-status-success-text'
                              : 'bg-status-error-bg text-status-error-text'
                        }`}
                      >
                        {apr.type === 'order'
                          ? `Order Approval (> ${formatINR(threshold)})`
                          : `Stock Addition Approval (> ${formatINR(threshold)})`}
                      </span>
                      <span className="font-mono text-[13px] text-primary">{apr.refId}</span>
                    </div>
                    <h2 className="text-base font-semibold text-on-surface">
                      {apr.label || apr.refId}
                    </h2>
                    <p className="text-[13px] text-on-surface-muted">
                      {apr.subtitle || ''}
                      {apr.requestedByName ? ` · Requested by ${apr.requestedByName}` : ''}
                      {apr.createdAt ? ` · ${formatDateTime(apr.createdAt)}` : ''}
                    </p>
                  </div>
                  <span className="text-xl font-bold text-on-surface tabular-nums whitespace-nowrap">
                    {formatINR(apr.amount)}
                  </span>
                </div>

                {isPending ? (
                  <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-2.5 items-center">
                    <input
                      type="text"
                      value={notes[apr.id] || ''}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [apr.id]: e.target.value }))
                      }
                      placeholder="Decision note (optional)..."
                      className="min-h-[44px] px-3 rounded-lg border border-border bg-surface text-sm"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDecision(apr, 'approved')}
                      className="min-h-[44px] px-5 rounded-lg bg-status-success-text text-on-primary text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDecision(apr, 'rejected')}
                      className="min-h-[44px] px-5 rounded-lg bg-surface border border-status-error-text text-status-error-text hover:bg-status-error-bg text-sm font-semibold disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <p className="text-[13px] text-on-surface-muted border-t border-border pt-3">
                    Status: <strong className="text-on-surface capitalize">{apr.status}</strong>
                    {apr.decidedBy ? ` by ${apr.decidedBy}` : ''}
                    {apr.decidedAt ? ` on ${formatDateTime(apr.decidedAt)}` : ''}
                    {apr.note ? ` — "${apr.note}"` : ''}
                  </p>
                )}

                <details className="rounded-lg bg-surface-subtle border border-border p-3">
                  <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-on-surface">
                    <span>Preview customer &amp; manager notifications</span>
                    <span className="inline-flex px-2.5 py-0.5 rounded-full bg-status-info-bg text-status-info-text text-xs font-medium">
                      Simulation, no email sent
                    </span>
                  </summary>
                  <div className="mt-3 pt-3 border-t border-border grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
                    <div className="p-3 rounded-lg bg-surface border border-border">
                      <p className="text-xs font-semibold text-primary mb-1">
                        Simulated customer receipt email
                      </p>
                      <p className="text-on-surface-muted">
                        Subject: Your Coorg {apr.type === 'order' ? 'order' : 'request'} {apr.refId}{' '}
                        ({formatINR(apr.amount)}) update
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-surface border border-border">
                      <p className="text-xs font-semibold text-primary mb-1">
                        Simulated manager alert
                      </p>
                      <p className="text-on-surface-muted">
                        Alert: High-value {apr.type} {apr.refId} ({formatINR(apr.amount)}) queued
                        for review by {settings.ownerName || 'Dhannvi'}.
                      </p>
                    </div>
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
