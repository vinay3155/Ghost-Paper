import { useState } from 'react';
import {
  Fingerprint,
  HelpCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { ForensicsReport } from '../types/api.ts';

const VERDICT_LABELS: Record<
  ForensicsReport['classification'],
  { title: string; badge: string }
> = {
  HIGH_CONFIDENCE_SINGLE: {
    title: 'Clear Match — Single Leak Source Found',
    badge: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
  },
  MODERATE_CONFIDENCE_AMBIGUOUS: {
    title: 'Not Enough Proof Yet — Multiple Possibilities',
    badge: 'border-amber-400/50 bg-amber-500/15 text-amber-300',
  },
  MIXED_SOURCE_COLLUSION: {
    title: 'Two Centers Mixed Their Papers Together!',
    badge: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300',
  },
  ALTERED_OR_FABRICATED: {
    title: 'Warning: Fake / Altered Questions Detected',
    badge: 'border-rose-400/50 bg-rose-500/15 text-rose-300',
  },
};

export function SimpleLeakPage() {
  const [centerA, setCenterA] = useState('CTR-412');
  const [centerB, setCenterB] = useState('CTR-108');
  const [text, setText] = useState('');
  const [scenarioDesc, setScenarioDesc] = useState<string | null>(null);
  const [groundTruth, setGroundTruth] = useState<string[] | null>(null);
  const [report, setReport] = useState<ForensicsReport | null>(null);
  const [loading, setLoading] = useState(false);

  const runDemo = async (
    mode: 'single' | 'altered' | 'partial_ambiguous' | 'collusion' | 'fabricated'
  ) => {
    setLoading(true);
    try {
      const res = await fetch('/api/forensics/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          centerId: centerA,
          secondCenterId: centerB,
          count: 14,
        }),
      });
      const data = await res.json();
      setScenarioDesc(data.scenarioDescription);
      setGroundTruth(data.groundTruthCenters);
      setReport(data.report);
      setText(
        (data.simulatedItems as Array<{ stem: string }>)
          .map((i) => i.stem)
          .join('\n')
      );
    } finally {
      setLoading(false);
    }
  };

  const runCustom = async () => {
    setLoading(true);
    setScenarioDesc('Custom pasted leaked questions');
    setGroundTruth(null);
    try {
      const res = await fetch('/api/forensics/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: text }),
      });
      const data = await res.json();
      if (data.report) setReport(data.report);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="gp-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold flex items-center gap-2">
              <Fingerprint className="h-6 w-6 text-[var(--gp-accent)]" />
              Leak Catcher — Trace Which Center Leaked the Paper
            </h2>
            <p className="mt-1 text-sm text-[var(--gp-muted)]">
              Because all 500 centers get slightly different question sets & option orders, if photos or text leak online, the system identifies the exact source — and honestly warns you if evidence is fake or uncertain.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[var(--gp-muted)]">Test Center A:</span>
            <input
              value={centerA}
              onChange={(e) => setCenterA(e.target.value.toUpperCase())}
              className="w-24 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-2.5 py-1 font-mono font-bold outline-none"
            />
            <span className="text-[var(--gp-muted)]">Center B:</span>
            <input
              value={centerB}
              onChange={(e) => setCenterB(e.target.value.toUpperCase())}
              className="w-24 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-2.5 py-1 font-mono font-bold outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <button
            onClick={() => runDemo('single')}
            disabled={loading}
            className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-left text-xs cursor-pointer hover:bg-emerald-500/20 transition"
          >
            <div className="font-bold text-emerald-300">1. Normal Partial Leak</div>
            <div className="mt-1 text-[11px] text-[var(--gp-muted)]">
              14 questions leaked from {centerA}
            </div>
          </button>
          <button
            onClick={() => runDemo('altered')}
            disabled={loading}
            className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3 text-left text-xs cursor-pointer hover:bg-sky-500/20 transition"
          >
            <div className="font-bold text-sky-300">2. Re-worded / Messy Leak</div>
            <div className="mt-1 text-[11px] text-[var(--gp-muted)]">
              Words changed to hide source ({centerA})
            </div>
          </button>
          <button
            onClick={() => runDemo('partial_ambiguous')}
            disabled={loading}
            className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-left text-xs cursor-pointer hover:bg-amber-500/20 transition"
          >
            <div className="font-bold text-amber-300">3. Too Few Clues (2 Qs)</div>
            <div className="mt-1 text-[11px] text-[var(--gp-muted)]">
              Shows honest uncertainty instead of guessing
            </div>
          </button>
          <button
            onClick={() => runDemo('collusion')}
            disabled={loading}
            className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 p-3 text-left text-xs cursor-pointer hover:bg-cyan-500/20 transition"
          >
            <div className="font-bold text-cyan-300">4. Two Centers Colluding</div>
            <div className="mt-1 text-[11px] text-[var(--gp-muted)]">
              Mixed questions from {centerA} + {centerB}
            </div>
          </button>
          <button
            onClick={() => runDemo('fabricated')}
            disabled={loading}
            className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-left text-xs cursor-pointer hover:bg-rose-500/20 transition"
          >
            <div className="font-bold text-rose-300">5. Fake / Trick Leak</div>
            <div className="mt-1 text-[11px] text-[var(--gp-muted)]">
              80% fake questions to mislead police
            </div>
          </button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Click any test case above, or paste leaked question sentences here (one per line)..."
            className="flex-1 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3 font-mono text-xs outline-none focus:border-[var(--gp-accent)]"
          />
          <button
            onClick={runCustom}
            disabled={loading || text.trim().length < 12}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--gp-accent)] px-5 py-3 text-xs font-bold text-slate-950 cursor-pointer disabled:opacity-50 hover:opacity-90 transition"
          >
            <Search className="h-4 w-4" />
            Find Leak Source
          </button>
        </div>
      </div>

      {report && (
        <div className="space-y-5 animate-fade-in">
          {/* Plain-English Verdict */}
          <div
            className={`gp-card rounded-2xl border p-5 ${
              VERDICT_LABELS[report.classification].badge
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {report.classification === 'HIGH_CONFIDENCE_SINGLE' ? (
                  <ShieldCheck className="h-6 w-6 text-emerald-400" />
                ) : report.classification === 'MIXED_SOURCE_COLLUSION' ? (
                  <Users className="h-6 w-6 text-cyan-400" />
                ) : report.classification === 'ALTERED_OR_FABRICATED' ? (
                  <ShieldAlert className="h-6 w-6 text-rose-400" />
                ) : (
                  <HelpCircle className="h-6 w-6 text-amber-400" />
                )}
                <div>
                  <h3 className="font-display text-lg font-bold">
                    {VERDICT_LABELS[report.classification].title}
                  </h3>
                  {scenarioDesc && (
                    <p className="text-xs opacity-85">
                      {scenarioDesc}{' '}
                      {groundTruth && groundTruth.length > 0 && (
                        <strong>(Actual Source: {groundTruth.join(' + ')})</strong>
                      )}
                    </p>
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-black/25 px-3 py-2 font-mono text-xs">
                Fake/Unmatched: <strong>{Math.round(report.fabricationRate * 100)}%</strong>
              </div>
            </div>
            <p className="mt-2.5 text-sm text-[var(--gp-text)]">
              {report.uncertaintySummary}
            </p>
          </div>

          {/* Top Suspect Centers */}
          <div className="gp-card rounded-2xl p-6">
            <h3 className="font-display text-base font-bold mb-3">
              Most Likely Centers (Out of 500)
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {report.topCandidates.slice(0, 6).map((c, idx) => (
                <div
                  key={c.centerId}
                  className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-[var(--gp-accent)]">
                      #{idx + 1} · {c.centerId} ({c.connectivity})
                    </span>
                    <span className="font-mono text-sm font-bold">
                      {(c.posteriorProbability * 100).toFixed(1)}% match
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full rounded-full bg-slate-800/70 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        idx === 0 ? 'bg-emerald-400' : 'bg-sky-400/75'
                      }`}
                      style={{ width: `${Math.max(2, c.posteriorProbability * 100)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 text-[11px] text-[var(--gp-muted)]">
                    Matched {c.matchedQuestions} of {report.matchedBankItemsCount} real questions
                    {c.optionWatermarkMatches > 0
                      ? ` · ${c.optionWatermarkMatches} exact option-order watermarks`
                      : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
