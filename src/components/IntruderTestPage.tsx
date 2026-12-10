import { useEffect, useState } from 'react';
import {
  AlertOctagon,
  EyeOff,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Skull,
} from 'lucide-react';
import type { IntegrityCheckResult, OverviewData } from '../types/api.ts';

interface InterceptPayload {
  centerId: string;
  paperId: string;
  connectivity: string;
  status: string;
  readableTextAvailable: boolean;
  interceptedBytes: number;
  ivHex: string;
  authTagHex: string;
  scrambledCiphertextHex: string;
  wrappedKeyCiphertextHex: string;
  messageForIntruder: string;
}

interface IntruderTestPageProps {
  onRefreshOverview: (ov: OverviewData) => void;
}

export function IntruderTestPage({ onRefreshOverview }: IntruderTestPageProps) {
  const [centerId, setCenterId] = useState('CTR-412');
  const [intercept, setIntercept] = useState<InterceptPayload | null>(null);
  const [attackFeedback, setAttackFeedback] = useState<string | null>(null);
  const [integrity, setIntegrity] = useState<IntegrityCheckResult | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = async (cid: string) => {
    const [iRes, mRes] = await Promise.all([
      fetch(`/api/intercept/${cid}`),
      fetch(`/api/centers/${cid}/integrity`),
    ]);
    if (iRes.ok) setIntercept(await iRes.json());
    if (mRes.ok) setIntegrity(await mRes.json());
  };

  useEffect(() => {
    loadData(centerId).catch(() => {});
  }, [centerId]);

  const tryUnauthorizedDecrypt = async () => {
    setBusy(true);
    setAttackFeedback(null);
    try {
      const res = await fetch(`/api/centers/${centerId}/decrypt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: 'UNAUTHORIZED_HACKER_GUESS_KEY_12345',
          simulatePrematureAttempt: true,
        }),
      });
      const data = await res.json();
      setAttackFeedback(
        data.errorReason ?? 'ACCESS DENIED: Cannot read document without 3-of-5 Trustee Passkey + Center Key.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTamper = async (action: 'tamper' | 'restore') => {
    setBusy(true);
    try {
      const res = await fetch(`/api/centers/${centerId}/tamper`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      setIntegrity(data.integrity);
      if (data.overview) onRefreshOverview(data.overview);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Explanation */}
      <div className="gp-card rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[11px] font-bold uppercase text-rose-400">
              LIVE SECURITY DEMONSTRATION
            </span>
            <h2 className="mt-1 font-display text-2xl font-bold flex items-center gap-2">
              <Skull className="h-6 w-6 text-rose-400" />
              What If an Unauthorized Person Intercepts the File?
            </h2>
            <p className="mt-1 text-sm text-[var(--gp-muted)]">
              While the paper travels from Sender to Receiver, anyone without Trustee approval & the Center’s private key only sees unreadable scrambled code.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[var(--gp-muted)]">Inspect Center File:</span>
            <select
              value={centerId}
              onChange={(e) => {
                setCenterId(e.target.value);
                setAttackFeedback(null);
              }}
              className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-2 font-mono font-bold outline-none"
            >
              <option value="CTR-412">CTR-412 (Offline)</option>
              <option value="CTR-450">CTR-450 (Offline)</option>
              <option value="CTR-001">CTR-001 (Online)</option>
              <option value="CTR-108">CTR-108 (Online)</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Intercepted Unreadable Code */}
        <div className="gp-card rounded-2xl p-6 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-rose-300">
              <EyeOff className="h-4 w-4" />
              Intercepted Packet in Transit ({intercept?.centerId})
            </h3>
            <span className="rounded-lg bg-rose-500/20 px-2.5 py-1 font-mono text-[10px] font-bold text-rose-300">
              UNREADABLE CODE ONLY
            </span>
          </div>

          <div className="rounded-xl border border-rose-500/40 bg-black/50 p-4 font-mono text-[11px] leading-relaxed text-amber-300/90 break-all max-h-56 overflow-y-auto">
            {intercept?.scrambledCiphertextHex ?? 'Loading encrypted packet…'}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3.5 text-xs">
            <div>
              <div className="font-bold">Try Opening Without Permission</div>
              <div className="text-[var(--gp-muted)]">
                Simulates a hacker or unauthorized staff trying to open the file early.
              </div>
            </div>
            <button
              onClick={tryUnauthorizedDecrypt}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white cursor-pointer hover:bg-rose-400 transition"
            >
              <Lock className="h-3.5 w-3.5" />
              Try Force-Open File
            </button>
          </div>

          {attackFeedback && (
            <div className="rounded-xl border border-rose-500/60 bg-rose-500/15 p-3.5 text-xs font-bold text-rose-200 flex items-center gap-2.5">
              <AlertOctagon className="h-5 w-5 shrink-0 text-rose-400" />
              <span>{attackFeedback}</span>
            </div>
          )}
        </div>

        {/* Right: Tamper Detection (Catches Secret Edits) */}
        <div className="gp-card rounded-2xl p-6 lg:col-span-5 space-y-4">
          <h3 className="font-display text-base font-bold flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-[var(--gp-accent-2)]" />
            Can Someone Secretly Swap a Paper?
          </h3>
          <p className="text-xs text-[var(--gp-muted)]">
            Every center’s paper assignment is locked into a cryptographic fingerprint (Merkle Root) before the exam. If an insider secretly swaps a paper later, the system catches it instantly.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleTamper('tamper')}
              disabled={busy}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-2.5 text-xs font-bold text-rose-200 cursor-pointer hover:bg-rose-500/25 transition"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Simulate Secret Swap
            </button>
            <button
              onClick={() => handleTamper('restore')}
              disabled={busy}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2.5 text-xs font-bold text-emerald-200 cursor-pointer hover:bg-emerald-500/25 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Original
            </button>
          </div>

          {integrity && (
            <div
              className={`rounded-2xl border p-4 space-y-2 ${
                integrity.authentic
                  ? 'border-emerald-400/50 bg-emerald-500/10'
                  : 'border-rose-500/70 bg-rose-500/15 animate-pulse'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                {integrity.authentic ? (
                  <>
                    <ShieldCheck className="h-5 w-5 text-emerald-400" />
                    <span className="text-emerald-300">RECORD IS 100% AUTHENTIC</span>
                  </>
                ) : (
                  <>
                    <AlertOctagon className="h-5 w-5 text-rose-400" />
                    <span className="text-rose-300">TAMPERING CAUGHT IMMEDIATELY!</span>
                  </>
                )}
              </div>
              <p className="text-xs">
                {integrity.authentic
                  ? `Center ${integrity.centerId} still has its exact committed paper (${integrity.committedPaperId}).`
                  : `Someone tried changing ${integrity.centerId} from ${integrity.committedPaperId} to ${integrity.currentRecordPaperId}, and the cryptographic proof blocked it!`}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
