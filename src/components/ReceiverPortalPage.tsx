import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldBan,
  Unlock,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { DecryptionResult, ReceiverDashboardData } from '../types/api.ts';
import { RoleLoginCard, type LoginSession } from './RoleLoginCard.tsx';

interface ReceiverPortalPageProps {
  session: LoginSession | null;
  onLogin: (s: LoginSession) => void;
  onLogout: () => void;
}

export function ReceiverPortalPage({
  session,
  onLogin,
  onLogout,
}: ReceiverPortalPageProps) {
  const [dashboard, setDashboard] = useState<ReceiverDashboardData | null>(null);
  const [passkeyInput, setPasskeyInput] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DecryptionResult | null>(null);
  const [topicFilter, setTopicFilter] = useState('ALL');
  const [testWrongKey, setTestWrongKey] = useState(false);

  const loadDashboard = useCallback(async (centerId: string) => {
    const res = await fetch(`/api/receiver/dashboard/${centerId}`);
    if (res.ok) {
      const data = (await res.json()) as ReceiverDashboardData;
      setDashboard(data);
      if (data.passkey?.base64Payload) {
        setPasskeyInput(data.passkey.base64Payload);
      } else {
        setPasskeyInput('');
      }
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    loadDashboard(session.id).catch(() => {});
    const timer = setInterval(() => {
      loadDashboard(session.id).catch(() => {});
    }, 2500);
    return () => clearInterval(timer);
  }, [session, loadDashboard]);

  if (!session) {
    return (
      <RoleLoginCard
        role="receiver"
        title="Receiver Center Login"
        subtitle="Exam Center Receiver signs in here. The Unlock Passkey automatically arrives ONLY after 3 of 5 Trustees approve."
        identifierLabel="Exam Center ID (CTR-401..500 are Offline Centers)"
        secretLabel="Center Passcode"
        defaultIdentifier="CTR-412"
        defaultSecret="center123"
        quickOptions={[
          { id: 'CTR-412', label: 'CTR-412', badge: 'Offline' },
          { id: 'CTR-450', label: 'CTR-450', badge: 'Offline' },
          { id: 'CTR-001', label: 'CTR-001', badge: 'Online' },
          { id: 'CTR-108', label: 'CTR-108', badge: 'Online' },
        ]}
        onLoggedIn={(s) => {
          setResult(null);
          setPasskeyInput('');
          onLogin(s);
        }}
      />
    );
  }

  const handleToggleRevoke = async () => {
    if (!dashboard) return;
    const next = dashboard.credentialStatus === 'valid' ? 'revoked' : 'valid';
    const res = await fetch(`/api/centers/${session.id}/credential`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) {
      await loadDashboard(session.id);
    }
  };

  const handleDecrypt = async () => {
    setRunning(true);
    setResult(null);
    try {
      const res = await fetch(`/api/centers/${session.id}/decrypt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: passkeyInput,
          simulateWrongCredentialCenterId: testWrongKey
            ? session.id === 'CTR-001'
              ? 'CTR-002'
              : 'CTR-001'
            : undefined,
        }),
      });
      const data = (await res.json()) as DecryptionResult;
      setResult(data);
      await loadDashboard(session.id);
    } finally {
      setRunning(false);
    }
  };

  const availableTopics = result?.questions
    ? Array.from(new Set(result.questions.map((q) => q.topic)))
    : [];
  const filteredQuestions =
    result?.questions?.filter((q) =>
      topicFilter === 'ALL' ? true : q.topic === topicFilter
    ) ?? [];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Receiver-Only Header */}
      <div className="gp-card rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--gp-accent)]/20 text-[var(--gp-accent)]">
            {session.connectivity === 'offline' ? (
              <WifiOff className="h-5 w-5 text-amber-300" />
            ) : (
              <Wifi className="h-5 w-5 text-sky-300" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-mono font-bold">
              <span className="text-[var(--gp-accent)]">
                RECEIVER DASHBOARD · {session.id} ({session.connectivity?.toUpperCase()})
              </span>
              {dashboard && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                    dashboard.credentialStatus === 'valid'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {dashboard.credentialStatus === 'valid' ? 'VALID CREDENTIAL' : 'REVOKED'}
                </span>
              )}
            </div>
            <div className="font-display text-lg font-bold">{session.displayName}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => loadDashboard(session.id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gp-border)] px-3 py-2 text-xs font-semibold hover:border-[var(--gp-accent)] cursor-pointer transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Check Passkey
          </button>
          <button
            onClick={handleToggleRevoke}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gp-border)] px-3 py-2 text-xs font-semibold hover:border-rose-400 cursor-pointer transition"
          >
            <ShieldBan className="h-3.5 w-3.5" />
            {dashboard?.credentialStatus === 'valid'
              ? 'Simulate Revoked Center'
              : 'Restore Center Credential'}
          </button>
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gp-border)] px-3.5 py-2 text-xs font-semibold text-[var(--gp-muted)] hover:text-[var(--gp-text)] cursor-pointer transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout Receiver
          </button>
        </div>
      </div>

      {/* Receiver Main Grid */}
      {dashboard && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Automatic Passkey Inbox & Decrypt Action */}
          <div className="gp-card rounded-2xl p-6 lg:col-span-5 space-y-4">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[var(--gp-accent)]" />
              Incoming Document & Passkey
            </h2>

            <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3.5 text-xs space-y-1">
              <div className="text-[var(--gp-muted)]">Document From Sender:</div>
              <div className="font-display text-sm font-bold">{dashboard.documentTitle}</div>
              <div className="font-mono text-[11px] text-[var(--gp-accent)]">
                Assigned Paper: {dashboard.paperId} · Status:{' '}
                {dashboard.decryptedAt ? 'DECRYPTED' : 'LOCKED'}
              </div>
            </div>

            {dashboard.passkeyAvailable && dashboard.passkey ? (
              <div className="rounded-2xl border border-emerald-400/50 bg-emerald-500/10 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    Passkey Received Automatically!
                  </span>
                  <span className="font-mono">
                    {dashboard.passkey.base64ByteLength} / 200 B
                  </span>
                </div>

                <textarea
                  rows={3}
                  value={passkeyInput}
                  onChange={(e) => setPasskeyInput(e.target.value)}
                  className="w-full rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-2.5 font-mono text-xs text-emerald-300 outline-none"
                />

                {dashboard.passkey.qrDataUrl && (
                  <div className="flex items-center gap-3 rounded-xl bg-white p-2 text-slate-900">
                    <img
                      src={dashboard.passkey.qrDataUrl}
                      alt="Receiver Passkey QR"
                      className="h-16 w-16"
                    />
                    <div className="text-[11px]">
                      <div className="font-bold">Offline QR Beacon</div>
                      <div>{dashboard.passkey.base64ByteLength} bytes (≤200B budget)</div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold">
                  <Clock className="h-4 w-4 text-amber-300" />
                  <span>
                    {dashboard.credentialStatus === 'revoked'
                      ? 'Center Credential Revoked — Passkey Blocked'
                      : `Waiting for Trustee Approvals (${dashboard.approvedCount} / ${dashboard.threshold} Approved)`}
                  </span>
                </div>
                <p className="text-[11px] opacity-85">
                  {dashboard.credentialStatus === 'revoked'
                    ? 'This center is blocked from receiving the unlock passkey.'
                    : 'The passkey will appear here automatically as soon as at least 3 of 5 Trustees approve.'}
                </p>
              </div>
            )}

            <label className="flex items-center gap-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={testWrongKey}
                onChange={(e) => setTestWrongKey(e.target.checked)}
                className="accent-rose-500"
              />
              <span>Simulate Wrong Center Key (verify unauthorized center fails)</span>
            </label>

            <button
              onClick={handleDecrypt}
              disabled={running || !passkeyInput.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-slate-950 cursor-pointer hover:bg-emerald-300 disabled:opacity-45 transition"
            >
              {testWrongKey ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <Unlock className="h-4 w-4" />
              )}
              {running ? 'Decrypting Document…' : 'Decrypt & Open Document'}
            </button>
          </div>

          {/* Right: Security Trace */}
          <div className="gp-card rounded-2xl p-6 lg:col-span-7">
            <h3 className="font-display text-base font-bold mb-3">
              Receiver Decryption & Verification Status
            </h3>

            {!result ? (
              <div className="flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--gp-border)] p-6 text-center text-xs text-[var(--gp-muted)]">
                <Lock className="mb-2 h-8 w-8 opacity-50" />
                {dashboard.passkeyAvailable
                  ? 'Passkey has arrived! Click "Decrypt & Open Document" to unlock your paper.'
                  : 'Document is sealed. Waiting for the Passkey to arrive after 3-of-5 Trustee approval.'}
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-bold ${
                    result.success
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                  }`}
                >
                  {result.success ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                  )}
                  <span>
                    {result.success
                      ? `DECRYPTED SUCCESSFULLY! Opened ${result.paperMeta?.paperId} (${result.paperMeta?.questionCount} Questions)`
                      : `ACCESS BLOCKED: ${result.errorReason}`}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {result.trace.map((step, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-2 text-xs"
                    >
                      {step.passed ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      )}
                      <div>
                        <div className="font-bold">{step.step}</div>
                        <div className="text-[11px] text-[var(--gp-muted)]">{step.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Decrypted Custom Document + Syllabus Questions */}
      {result?.success && result.questions && (
        <div className="gp-card rounded-2xl p-6 space-y-4 animate-fade-in">
          {result.customDocument && (
            <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-300">
                <FileCheck2 className="h-4 w-4" />
                Decrypted Message From Sender
              </div>
              <div className="mt-1 font-display text-lg font-bold">
                {result.customDocument.title}
              </div>
              <p className="mt-1 text-sm text-[var(--gp-muted)]">
                {result.customDocument.senderNote}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold">
                Decrypted Question Paper — {result.paperMeta?.paperId} ({result.centerId})
              </h3>
              <p className="text-xs text-[var(--gp-muted)]">
                90 syllabus-generated questions (9 per topic, 1 mark each)
              </p>
            </div>
            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-2 text-xs outline-none"
            >
              <option value="ALL">All 10 Syllabus Topics (90 Qs)</option>
              {availableTopics.map((t) => (
                <option key={t} value={t}>
                  {t} (9 Qs)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 max-h-[460px] overflow-y-auto pr-1">
            {filteredQuestions.map((q) => (
              <div
                key={q.questionId}
                className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3.5 text-xs"
              >
                <div className="mb-1 flex justify-between font-mono text-[10px] text-[var(--gp-accent)]">
                  <span className="truncate pr-2">
                    Q#{q.order} · {q.topic}
                  </span>
                  <span className="shrink-0 text-[var(--gp-muted)]">
                    {q.tier} · 1 Mark
                  </span>
                </div>
                <p className="font-medium leading-relaxed">{q.stem}</p>
                <div className="mt-2 space-y-1 text-[11px] text-[var(--gp-muted)]">
                  {q.options.map((opt, oi) => (
                    <div key={oi} className="flex gap-1.5">
                      <span className="font-mono font-bold text-[var(--gp-accent-2)]">
                        {String.fromCharCode(65 + oi)}.
                      </span>
                      <span>{opt}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
