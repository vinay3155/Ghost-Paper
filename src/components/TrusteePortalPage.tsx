import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileLock2,
  KeyRound,
  Lock,
  LogOut,
  RotateCcw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { TrusteeDashboardData } from '../types/api.ts';
import { RoleLoginCard, type LoginSession } from './RoleLoginCard.tsx';

interface TrusteePortalPageProps {
  session: LoginSession | null;
  onLogin: (s: LoginSession) => void;
  onLogout: () => void;
}

export function TrusteePortalPage({
  session,
  onLogin,
  onLogout,
}: TrusteePortalPageProps) {
  const [dashboard, setDashboard] = useState<TrusteeDashboardData | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    const res = await fetch('/api/trustee/dashboard');
    if (res.ok) {
      setDashboard(await res.json());
    }
  }, []);

  useEffect(() => {
    loadDashboard().catch(() => {});
  }, [session, loadDashboard]);

  if (!session) {
    const list = dashboard?.trustees ?? [
      { trusteeId: 'TST-01', approved: false },
      { trusteeId: 'TST-02', approved: false },
      { trusteeId: 'TST-03', approved: false },
      { trusteeId: 'TST-04', approved: false },
      { trusteeId: 'TST-05', approved: false },
    ];
    const nextPending = list.find((t) => !t.approved)?.trusteeId ?? 'TST-01';

    return (
      <RoleLoginCard
        key={nextPending}
        role="trustee"
        title="Trustee Portal Login"
        subtitle="Each Trustee signs in individually (TST-01 to TST-05) to approve the Sender's document. Trustees never see the Receiver's passkey."
        identifierLabel="Trustee ID (TST-01 to TST-05, or 1 to 5)"
        secretLabel="Trustee PIN"
        defaultIdentifier={nextPending}
        defaultSecret="trustee123"
        quickOptions={list.map((t) => ({
          id: t.trusteeId,
          label: t.trusteeId,
          badge: t.approved ? 'Approved ✓' : 'Pending',
        }))}
        onLoggedIn={(s) => {
          setNotice(null);
          setErrorMsg(null);
          onLogin(s);
        }}
      />
    );
  }

  const currentTrustee = dashboard?.trustees.find(
    (t) => t.trusteeId === session.id
  );

  const handleApproveToggle = async (approve: boolean) => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/trustees/${session.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved: approve }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to record trustee approval');
      }
      if (data.dashboard) {
        setDashboard(data.dashboard);
        if (data.dashboard.quorumReached) {
          setNotice(
            'Quorum reached (3/5)! The Unlock Passkey has been automatically generated and transmitted directly to authorized Receivers (hidden from Trustees).'
          );
        } else if (approve) {
          const remaining =
            data.dashboard.threshold - data.dashboard.approvedCount;
          setNotice(
            `Approval recorded for ${session.id} (${data.dashboard.approvedCount}/3). Logout below so ${remaining} more Trustee(s) can sign in and approve.`
          );
        } else {
          setNotice(`Approval withdrawn for ${session.id}.`);
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Approval request failed'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/release/reset', { method: 'POST' });
      const data = await res.json();
      if (data.dashboard) setDashboard(data.dashboard);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Trustee-Only Header */}
      <div className="gp-card rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--gp-accent)]/20 text-[var(--gp-accent)]">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-mono text-[var(--gp-accent)] font-bold">
              TRUSTEE DASHBOARD · {session.id} ({session.subRole})
            </div>
            <div className="font-display text-lg font-bold">{session.displayName}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleReset}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gp-border)] px-3 py-2 text-xs font-semibold hover:border-[var(--gp-accent)] cursor-pointer transition"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset All Approvals
          </button>
          <button
            onClick={() => {
              loadDashboard().catch(() => {});
              onLogout();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gp-border)] px-3.5 py-2 text-xs font-semibold text-[var(--gp-muted)] hover:text-[var(--gp-text)] cursor-pointer transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout Trustee
          </button>
        </div>
      </div>

      {dashboard && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Document Uploaded by Sender + My Approval Action */}
          <div className="gp-card rounded-2xl p-6 lg:col-span-6 space-y-4">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <FileLock2 className="h-5 w-5 text-[var(--gp-accent)]" />
              Document Uploaded by Sender (Encrypted)
            </h2>

            <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-4 space-y-2">
              <div className="text-[11px] font-mono uppercase text-[var(--gp-muted)]">
                Exam Package Pending Release Authorization
              </div>
              <div className="font-display text-lg font-bold">
                {dashboard.documentTitle}
              </div>
              <div className="text-xs text-[var(--gp-muted)]">
                Source: {dashboard.syllabusSource} · {dashboard.totalCenters} Centers Locked
              </div>
              <div className="text-[11px] font-mono text-[var(--gp-muted)]">
                Uploaded: {new Date(dashboard.sentAt).toLocaleString()}
              </div>
            </div>

            <div
              className={`rounded-2xl border p-5 ${
                currentTrustee?.approved
                  ? 'border-emerald-400/50 bg-emerald-500/15'
                  : 'border-[var(--gp-border)] bg-[var(--gp-surface-strong)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-[var(--gp-muted)]">
                    Your Approval Status ({session.id})
                  </div>
                  <div className="mt-1 font-display text-xl font-bold">
                    {currentTrustee?.approved ? 'APPROVED ✓' : 'PENDING YOUR APPROVAL'}
                  </div>
                </div>
                <KeyRound className="h-7 w-7 text-[var(--gp-accent-2)]" />
              </div>

              <button
                onClick={() => handleApproveToggle(!currentTrustee?.approved)}
                disabled={busy}
                className={`mt-4 w-full rounded-xl py-3 text-sm font-bold cursor-pointer transition ${
                  currentTrustee?.approved
                    ? 'border border-rose-400/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                    : 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                }`}
              >
                {busy
                  ? 'Submitting Approval…'
                  : currentTrustee?.approved
                    ? 'Revoke My Approval'
                    : `Approve Release as ${session.id}`}
              </button>

              {currentTrustee?.approved && !dashboard.quorumReached && (
                <button
                  onClick={() => {
                    loadDashboard().catch(() => {});
                    onLogout();
                  }}
                  className="mt-2.5 w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--gp-accent)]/50 bg-[var(--gp-accent)]/15 py-2.5 text-xs font-bold text-[var(--gp-accent)] cursor-pointer hover:bg-[var(--gp-accent)]/25 transition"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout & Sign In as Next Trustee ({dashboard.approvedCount}/{dashboard.threshold} Done)
                </button>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/60 bg-rose-500/15 px-4 py-3 text-xs font-semibold text-rose-200 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {notice && (
              <div className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-3 text-xs font-semibold text-emerald-200">
                {notice}
              </div>
            )}
          </div>

          {/* Right: 5-Trustee Board (No Passkey Shown!) */}
          <div className="gp-card rounded-2xl p-6 lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">
                Trustee Board ({dashboard.approvedCount} / {dashboard.threshold} Required)
              </h2>
              <span
                className={`rounded-xl px-3 py-1 font-mono text-xs font-bold ${
                  dashboard.quorumReached
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {dashboard.quorumReached
                  ? 'RELEASE AUTHORIZED ✓'
                  : `NEED ${dashboard.threshold - dashboard.approvedCount} MORE`}
              </span>
            </div>

            <div className="space-y-2.5">
              {dashboard.trustees.map((t) => (
                <div
                  key={t.trusteeId}
                  className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                    t.approved
                      ? 'border-emerald-400/50 bg-emerald-500/10'
                      : 'border-[var(--gp-border)] bg-[var(--gp-surface-strong)]'
                  }`}
                >
                  <div>
                    <div className="font-mono text-xs font-bold">
                      {t.trusteeId} · {t.name}
                    </div>
                    <div className="text-[11px] text-[var(--gp-muted)]">{t.role}</div>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-xs font-bold">
                    {t.approved ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span className="text-emerald-300">APPROVED</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4 text-[var(--gp-muted)]" />
                        <span className="text-[var(--gp-muted)]">PENDING</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[var(--gp-border)] bg-black/25 p-4 text-xs text-[var(--gp-muted)] flex items-start gap-2.5">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--gp-accent)]" />
              <div>
                <strong className="text-[var(--gp-text)]">Zero-Visibility Security:</strong>{' '}
                {dashboard.quorumReached
                  ? '3-of-5 quorum is complete. The generated ≤200-byte Passkey has been routed directly to the Receiver side and is hidden from Trustees.'
                  : 'Once 3 Trustees approve, the system automatically generates the Receiver’s Unlock Passkey and delivers it exclusively to authorized Receiver Centers.'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
