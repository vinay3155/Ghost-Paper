import {
  ArrowRight,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import type { OverviewData } from '../types/api.ts';

export type PortalRoute =
  | '/'
  | '/sender'
  | '/trustee'
  | '/receiver'
  | '/unauthorized'
  | '/leaks';

interface HomeStoryPageProps {
  overview: OverviewData;
  onNavigate: (route: PortalRoute) => void;
}

export function HomeStoryPage({ overview, onNavigate }: HomeStoryPageProps) {
  const portals: Array<{
    route: PortalRoute;
    badge: string;
    title: string;
    desc: string;
    icon: typeof Lock;
    cta: string;
  }> = [
    {
      route: '/sender',
      badge: 'PORTAL 1 · SENDER LOGIN',
      title: 'Sender Portal',
      desc: 'Upload your syllabus, generate 3,000 questions across 10 topics, encrypt 500 fair papers, and send them to the vault.',
      icon: Lock,
      cta: 'Open Sender Login',
    },
    {
      route: '/trustee',
      badge: 'PORTAL 2 · TRUSTEE LOGIN (3/5)',
      title: 'Trustees Portal',
      desc: '5 Trustees log in separately to approve the Sender’s document. Trustees never see the Receiver’s passkey.',
      icon: KeyRound,
      cta: 'Open Trustee Login',
    },
    {
      route: '/receiver',
      badge: 'PORTAL 3 · RECEIVER LOGIN',
      title: 'Receiver Portal',
      desc: 'Exam center logs in (even offline). Once 3 of 5 Trustees approve, the ≤200B passkey arrives automatically to decrypt.',
      icon: Unlock,
      cta: 'Open Receiver Login',
    },
    {
      route: '/unauthorized',
      badge: 'SECURITY CHECK',
      title: 'Unauthorized Access Test',
      desc: 'See what a hacker or unauthorized person sees in transit: only unreadable scrambled encrypted code.',
      icon: ShieldAlert,
      cta: 'Open Intruder View',
    },
    {
      route: '/leaks',
      badge: 'FORENSICS',
      title: 'Leak Catcher',
      desc: 'Test how the system traces leaked questions back to the exact center (or detects fake/mixed leaks).',
      icon: Fingerprint,
      cta: 'Open Leak Catcher',
    },
  ];

  const judgeNumbers = [
    { label: 'Exam Centers', value: '500', sub: '100 Offline (20%) · 400 Online' },
    { label: 'Question Bank', value: '3,000', sub: '10 Topics · 40 Setters × 75 Qs' },
    { label: 'Per Exam Paper', value: '90 Qs', sub: '9 / Topic · 1 Mark · Max 6 / Setter' },
    { label: 'Trustee Rule', value: '3 of 5', sub: 'Approvals + Valid Center Login' },
    {
      label: 'Offline Passkey',
      value: `${overview.passkeyByteLength ?? 164} B`,
      sub: 'Strictly ≤ 200 Bytes max',
    },
    {
      label: 'Paper Fairness (σ)',
      value: overview.stats.actualMeanDifficulty.toFixed(2),
      sub: `500 unique papers · σ=${overview.stats.difficultyStdDev}`,
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="gp-card rounded-3xl p-6 sm:p-8">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--gp-accent)]/15 px-3 py-1 font-mono text-[11px] font-bold text-[var(--gp-accent)]">
            SELECT A SEPARATE PORTAL (OR OPEN IN SEPARATE TABS FOR LIVE DEMO)
          </span>
          <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
            GHOST PAPER — Role-Isolated Secure Examination Ecosystem
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--gp-muted)]">
            Each participant has their own completely separate login page and dashboard. Open{' '}
            <code className="text-[var(--gp-accent)]">/sender</code>,{' '}
            <code className="text-[var(--gp-accent)]">/trustee</code>, and{' '}
            <code className="text-[var(--gp-accent)]">/receiver</code> in separate browser tabs so judges can watch each role act independently.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {portals.map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.route}
                className="flex flex-col justify-between rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-5 transition-all hover:-translate-y-0.5 hover:border-[var(--gp-accent)]/60"
              >
                <div>
                  <span className="font-mono text-[10px] font-bold text-[var(--gp-accent)]">
                    {p.badge}
                  </span>
                  <div className="mt-2.5 flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--gp-accent)]/15 text-[var(--gp-accent)]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="font-display text-lg font-bold">{p.title}</h3>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--gp-muted)]">
                    {p.desc}
                  </p>
                </div>

                <div className="mt-4 flex gap-2 pt-3 border-t border-[var(--gp-border)]">
                  <button
                    onClick={() => onNavigate(p.route)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--gp-accent)] px-3 py-2 text-xs font-bold text-slate-950 cursor-pointer hover:opacity-90 transition"
                  >
                    <span>{p.cta}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href={p.route}
                    target="_blank"
                    rel="noreferrer"
                    title="Open in new tab"
                    className="inline-flex items-center justify-center rounded-xl border border-[var(--gp-border)] px-3 py-2 text-xs text-[var(--gp-muted)] hover:border-[var(--gp-accent)] hover:text-[var(--gp-text)] transition"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Judge Fixed Conditions Scorecard */}
      <div className="gp-card rounded-3xl p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold">
              Problem Statement Fixed Conditions (Live Status)
            </h3>
            <p className="text-xs text-[var(--gp-muted)]">
              Syllabus Source: {overview.syllabusSource}
            </p>
          </div>
          <span className="rounded-xl bg-emerald-500/15 border border-emerald-400/40 px-3 py-1 font-mono text-xs font-bold text-emerald-300">
            Trustees Approved: {overview.approvedTrusteeCount} / 5 ·{' '}
            {overview.passkeyReadyForReceiver ? 'Passkey Delivered to Receiver' : 'Locked'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {judgeNumbers.map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-4"
            >
              <div className="text-[11px] font-semibold text-[var(--gp-muted)]">
                {item.label}
              </div>
              <div className="mt-1 font-display text-2xl font-bold text-[var(--gp-accent)]">
                {item.value}
              </div>
              <div className="mt-1 text-[11px] text-[var(--gp-muted)]">{item.sub}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
