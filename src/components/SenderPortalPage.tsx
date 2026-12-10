import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  FileText,
  FileUp,
  Lock,
  LogOut,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  CenterListItem,
  SenderDashboardData,
  SenderQuestionBankResponse,
} from '../types/api.ts';
import { RoleLoginCard, type LoginSession } from './RoleLoginCard.tsx';

const SAMPLE_SYLLABUS = `Module 1: Symmetric Cryptography - AES-256-GCM, Block Cipher Modes, Nonce Management
Module 2: Public Key Cryptography - X25519 Key Exchange, RSA, Elliptic Curves
Module 3: Hash Functions & Integrity - SHA-256, Merkle Trees, Tamper Detection
Module 4: Digital Signatures & Identity - Ed25519, Schnorr Signatures, Certificates
Module 5: Threshold Cryptography - Shamir Secret Sharing, Multi-Party Approval, Quorum Locks
Module 6: Network & Perimeter Security - Firewalls, TLS 1.3, Zero Trust Routing
Module 7: Operating System Hardening - Access Control, Memory Isolation, Sandboxing
Module 8: Database Security & Privacy - Encryption at Rest, Audit Trails, SQL Injection Defense
Module 9: Web & API Security - Authentication, OAuth, Rate Limiting, Input Validation
Module 10: Distributed Resilience - Offline Recovery, Fault Tolerance, Leak Attribution`;

interface SenderPortalPageProps {
  session: LoginSession | null;
  onLogin: (s: LoginSession) => void;
  onLogout: () => void;
}

export function SenderPortalPage({
  session,
  onLogin,
  onLogout,
}: SenderPortalPageProps) {
  const [dashboard, setDashboard] = useState<SenderDashboardData | null>(null);
  const [title, setTitle] = useState('');
  const [senderNote, setSenderNote] = useState('');
  const [syllabusText, setSyllabusText] = useState(SAMPLE_SYLLABUS);
  const [fileName, setFileName] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [justSent, setJustSent] = useState(false);

  // All 3,000 Questions Explorer State
  const [qData, setQData] = useState<SenderQuestionBankResponse | null>(null);
  const [qTopic, setQTopic] = useState('ALL');
  const [qTier, setQTier] = useState('ALL');
  const [qSearch, setQSearch] = useState('');
  const [qPage, setQPage] = useState(1);
  const [qLimit, setQLimit] = useState(50);

  // Online (400) vs Offline (100) Centers Explorer State
  const [centerFilter, setCenterFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [centerSearch, setCenterSearch] = useState('');
  const [centersList, setCentersList] = useState<CenterListItem[]>([]);
  const [centersTotalFiltered, setCentersTotalFiltered] = useState(500);

  const loadDashboard = useCallback(async () => {
    const res = await fetch('/api/sender/dashboard');
    if (res.ok) {
      const data = (await res.json()) as SenderDashboardData;
      setDashboard(data);
      setTitle((prev) => prev || data.customDocument.title);
      setSenderNote((prev) => prev || data.customDocument.senderNote);
      if (data.syllabusText) setSyllabusText(data.syllabusText);
    }
  }, []);

  const loadQuestions = useCallback(async () => {
    const params = new URLSearchParams({
      topic: qTopic,
      tier: qTier,
      search: qSearch,
      page: String(qPage),
      limit: String(qLimit),
    });
    const res = await fetch(`/api/sender/questions?${params.toString()}`);
    if (res.ok) {
      setQData((await res.json()) as SenderQuestionBankResponse);
    }
  }, [qTopic, qTier, qSearch, qPage, qLimit]);

  const loadCenters = useCallback(async () => {
    const params = new URLSearchParams({ limit: '100', offset: '0' });
    if (centerFilter !== 'all') params.set('connectivity', centerFilter);
    if (centerSearch.trim()) params.set('search', centerSearch.trim());
    const res = await fetch(`/api/centers?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setCentersList(data.centers ?? []);
      setCentersTotalFiltered(data.totalFiltered ?? 0);
    }
  }, [centerFilter, centerSearch]);

  useEffect(() => {
    if (session) {
      loadDashboard().catch(() => {});
    }
  }, [session, loadDashboard]);

  useEffect(() => {
    if (session) {
      loadQuestions().catch(() => {});
    }
  }, [session, loadQuestions]);

  useEffect(() => {
    if (session) {
      loadCenters().catch(() => {});
    }
  }, [session, loadCenters]);

  if (!session) {
    return (
      <RoleLoginCard
        role="sender"
        title="Sender Portal Login"
        subtitle="Sign in as the Exam Sender to upload your syllabus or CSV question bank, generate all 3,000 questions, encrypt 500 papers (400 Online + 100 Offline), and dispatch."
        identifierLabel="Sender Username"
        secretLabel="Sender Password"
        defaultIdentifier="sender"
        defaultSecret="sender123"
        onLoggedIn={onLogin}
      />
    );
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setSyllabusText(text);
  };

  const handleGenerateAndEncrypt = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setJustSent(false);
    try {
      const res = await fetch('/api/sender/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, senderNote, syllabusText }),
      });
      const data = await res.json();
      if (data.senderDashboard) {
        setDashboard(data.senderDashboard);
        setJustSent(true);
        setQTopic('ALL');
        setQPage(1);
        await Promise.all([loadQuestions(), loadCenters()]);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Sender-Only Header */}
      <div className="gp-card rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-mono text-emerald-400 font-bold">
              SENDER DASHBOARD · {session.id}
            </div>
            <div className="font-display text-lg font-bold">{session.displayName}</div>
          </div>
        </div>
        <button
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gp-border)] px-3.5 py-2 text-xs font-semibold text-[var(--gp-muted)] hover:text-[var(--gp-text)] cursor-pointer transition"
        >
          <LogOut className="h-3.5 w-3.5" />
          Logout Sender
        </button>
      </div>

      {/* Top Grid: Upload Syllabus + Encryption/Online-Offline Centers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Upload Syllabus / CSV + Document Form */}
        <form
          onSubmit={handleGenerateAndEncrypt}
          className="gp-card rounded-2xl p-6 lg:col-span-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-[var(--gp-accent)]" />
              1. Upload Syllabus or Question CSV & Encrypt
            </h2>
            <p className="mt-1 text-xs text-[var(--gp-muted)]">
              Upload a <strong>syllabus outline</strong> (.txt/.md) OR a <strong>question bank CSV</strong> (with Question, Option A–D, Answer columns). The system generates 3,000 verified questions and encrypts 500 papers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--gp-accent)]/50 bg-[var(--gp-accent)]/15 px-3.5 py-2 text-xs font-bold text-[var(--gp-accent)] cursor-pointer hover:bg-[var(--gp-accent)]/25 transition">
              <FileUp className="h-4 w-4" />
              <span>{fileName ? `File: ${fileName}` : 'Upload Syllabus / CSV File'}</span>
              <input
                type="file"
                accept=".txt,.md,.csv,.json"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setSyllabusText(SAMPLE_SYLLABUS);
                setFileName(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gp-border)] px-3 py-2 text-xs font-semibold text-[var(--gp-muted)] hover:text-[var(--gp-text)] cursor-pointer transition"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--gp-accent-2)]" />
              Load Sample Syllabus
            </button>
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--gp-muted)]">
              Uploaded Syllabus Modules or CSV Content
            </label>
            <textarea
              rows={6}
              value={syllabusText}
              onChange={(e) => setSyllabusText(e.target.value)}
              placeholder="Paste syllabus modules or CSV question rows here..."
              required
              className="mt-1.5 w-full rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3 font-mono text-xs leading-relaxed outline-none focus:border-[var(--gp-accent)]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--gp-muted)]">
              Exam Document Title
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="mt-1.5 w-full rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--gp-accent)]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--gp-muted)]">
              Confidential Instructions (Encrypted for Receiver)
            </label>
            <textarea
              rows={2}
              value={senderNote}
              onChange={(e) => setSenderNote(e.target.value)}
              required
              className="mt-1.5 w-full rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3 text-sm outline-none focus:border-[var(--gp-accent)]"
            />
          </div>

          <button
            type="submit"
            disabled={sending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--gp-accent)] px-4 py-3 text-sm font-bold text-slate-950 cursor-pointer hover:opacity-90 disabled:opacity-50 transition"
          >
            <Send className="h-4 w-4" />
            {sending
              ? 'Generating 3,000 Questions & Encrypting 500 Papers…'
              : 'Generate Questions & Encrypt Document'}
          </button>

          {justSent && (
            <div className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 p-3.5 text-xs text-emerald-200 flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              <span>
                All 3,000 questions generated, encrypted into 500 packages (400 Online + 100 Offline), and dispatched for Trustee approval!
              </span>
            </div>
          )}
        </form>

        {/* Right: Encryption + Online (400) & Offline (100) Centers */}
        <div className="space-y-5 lg:col-span-6">
          {dashboard && (
            <>
              <div className="gp-card rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-400" />
                    2. Encryption & Center Distribution (500 Centers)
                  </h2>
                  <span
                    className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold ${
                      dashboard.quorumReached
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {dashboard.quorumReached
                      ? `Approved (${dashboard.approvedCount}/5)`
                      : `Locked · Waiting Trustees (${dashboard.approvedCount}/3)`}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-center">
                  <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3">
                    <div className="text-[10px] text-[var(--gp-muted)]">Question Bank</div>
                    <div className="font-display text-lg font-bold text-[var(--gp-accent)]">
                      3,000 Qs
                    </div>
                  </div>
                  <div className="rounded-xl border border-sky-400/35 bg-sky-500/10 p-3">
                    <div className="text-[10px] text-sky-300 inline-flex items-center gap-1">
                      <Wifi className="h-3 w-3" /> Online (80%)
                    </div>
                    <div className="font-display text-lg font-bold text-sky-300">
                      {dashboard.onlineCenters}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3">
                    <div className="text-[10px] text-amber-300 inline-flex items-center gap-1">
                      <WifiOff className="h-3 w-3" /> Offline (20%)
                    </div>
                    <div className="font-display text-lg font-bold text-amber-300">
                      {dashboard.offlineCenters}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3">
                    <div className="text-[10px] text-[var(--gp-muted)]">Per Paper</div>
                    <div className="font-display text-lg font-bold">
                      90 (9/topic)
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-rose-400/35 bg-black/35 p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-rose-300">
                    <span className="inline-flex items-center gap-1.5">
                      <EyeOff className="h-3.5 w-3.5" />
                      Encrypted Output Sent Over Network (Unreadable)
                    </span>
                    <span className="font-mono text-[10px] text-[var(--gp-muted)]">
                      AES-256-GCM
                    </span>
                  </div>
                  <code className="mt-1 block break-all text-[11px] text-amber-300/90">
                    {dashboard.encryptedPreviewHex}
                  </code>
                </div>
              </div>

              {/* Online vs Offline 500 Centers Live Directory */}
              <div className="gp-card rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      Online (400) & Offline (100) Examination Centers
                    </h3>
                    <p className="text-[11px] text-[var(--gp-muted)]">
                      Showing {centersList.length} of {centersTotalFiltered} matching centers
                    </p>
                  </div>
                  <div className="flex gap-1 rounded-xl border border-[var(--gp-border)] p-1 text-[11px]">
                    {(['all', 'online', 'offline'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setCenterFilter(f)}
                        className={`rounded-lg px-2.5 py-1 font-semibold capitalize cursor-pointer transition ${
                          centerFilter === f
                            ? 'bg-[var(--gp-accent)] text-slate-950'
                            : 'text-[var(--gp-muted)] hover:text-[var(--gp-text)]'
                        }`}
                      >
                        {f === 'online'
                          ? 'Online (400)'
                          : f === 'offline'
                            ? 'Offline (100)'
                            : 'All (500)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--gp-muted)]" />
                  <input
                    value={centerSearch}
                    onChange={(e) => setCenterSearch(e.target.value)}
                    placeholder="Search center ID (e.g. CTR-412, CTR-001) or region..."
                    className="w-full rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] py-2 pl-8 pr-3 text-xs outline-none focus:border-[var(--gp-accent)]"
                  />
                </div>

                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {centersList.map((c) => (
                    <div
                      key={c.centerId}
                      className="flex items-center justify-between rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-[var(--gp-accent)]">
                          {c.centerId}
                        </span>{' '}
                        <span className="text-[var(--gp-muted)]">· {c.region}</span>
                        <div className="text-[10px] font-mono text-[var(--gp-muted)]">
                          Paper {c.paperId} · Mean Difficulty {c.meanDifficulty.toFixed(3)} · Hash {c.paperHashPrefix}…
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            c.connectivity === 'offline'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {c.connectivity === 'offline' ? (
                            <WifiOff className="h-3 w-3" />
                          ) : (
                            <Wifi className="h-3 w-3" />
                          )}
                          {c.connectivity}
                        </span>
                        <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                          {c.decryptedAt ? 'OPEN' : 'LOCKED'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Full-Width: ALL 3,000 Generated Questions Explorer */}
      {qData && (
        <div className="gp-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <FileText className="h-5 w-5 text-[var(--gp-accent)]" />
                3. All {qData.totalBankQuestions.toLocaleString()} Generated Questions
              </h2>
              <p className="text-xs text-[var(--gp-muted)]">
                {dashboard?.syllabusSource} — Browse all {qData.totalFiltered.toLocaleString()} matching questions across the 10 topics (300 questions per topic)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={qTopic}
                onChange={(e) => {
                  setQTopic(e.target.value);
                  setQPage(1);
                }}
                className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-2 outline-none max-w-[240px]"
              >
                <option value="ALL">All 10 Topics (3,000 Qs)</option>
                {qData.topics.map((t) => (
                  <option key={t} value={t}>
                    {t} (300 Qs)
                  </option>
                ))}
              </select>

              <select
                value={qTier}
                onChange={(e) => {
                  setQTier(e.target.value);
                  setQPage(1);
                }}
                className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-2 outline-none"
              >
                <option value="ALL">All Difficulties</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>

              <select
                value={qLimit}
                onChange={(e) => {
                  setQLimit(Number(e.target.value));
                  setQPage(1);
                }}
                className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-2 outline-none"
              >
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
                <option value={200}>200 / page</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--gp-muted)]" />
              <input
                value={qSearch}
                onChange={(e) => {
                  setQSearch(e.target.value);
                  setQPage(1);
                }}
                placeholder="Search any question text, option, topic, or Q-0001..Q-3000..."
                className="w-full rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] py-2 pl-8 pr-3 text-xs outline-none focus:border-[var(--gp-accent)]"
              />
            </div>

            <div className="flex items-center gap-2 font-mono text-xs">
              <button
                type="button"
                disabled={qData.page <= 1}
                onClick={() => setQPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--gp-border)] px-3 py-1.5 disabled:opacity-40 cursor-pointer hover:border-[var(--gp-accent)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="px-2">
                Page <strong>{qData.page}</strong> / {qData.totalPages}
              </span>
              <button
                type="button"
                disabled={qData.page >= qData.totalPages}
                onClick={() => setQPage((p) => Math.min(qData.totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--gp-border)] px-3 py-1.5 disabled:opacity-40 cursor-pointer hover:border-[var(--gp-accent)]"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 max-h-[540px] overflow-y-auto pr-1">
            {qData.questions.map((q) => (
              <div
                key={q.questionId}
                className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-3.5 text-xs"
              >
                <div className="mb-1.5 flex items-center justify-between font-mono text-[10px]">
                  <span className="font-bold text-[var(--gp-accent)] truncate pr-2">
                    {q.questionId} · {q.topic}
                  </span>
                  <span className="shrink-0 text-[var(--gp-muted)]">
                    {q.setterId} · {q.tier} ({q.difficulty})
                  </span>
                </div>
                <p className="font-medium leading-relaxed">{q.stem}</p>
                <div className="mt-2 grid grid-cols-1 gap-1 text-[11px]">
                  {q.options.map((opt, oi) => (
                    <div
                      key={oi}
                      className={`flex gap-1.5 rounded px-1.5 py-0.5 ${
                        oi === q.correctIndex
                          ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
                          : 'text-[var(--gp-muted)]'
                      }`}
                    >
                      <span className="font-mono font-bold">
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
