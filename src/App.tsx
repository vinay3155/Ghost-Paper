import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Palette,
  Shield,
  Sparkles,
} from 'lucide-react';
import { AnimatedBackground } from './components/AnimatedBackground.tsx';
import { HomeStoryPage, type PortalRoute } from './components/HomeStoryPage.tsx';
import { IntruderTestPage } from './components/IntruderTestPage.tsx';
import { ReceiverPortalPage } from './components/ReceiverPortalPage.tsx';
import type { LoginSession } from './components/RoleLoginCard.tsx';
import { SenderPortalPage } from './components/SenderPortalPage.tsx';
import { SimpleLeakPage } from './components/SimpleLeakPage.tsx';
import { TrusteePortalPage } from './components/TrusteePortalPage.tsx';
import { THEMES, ThemeProvider, useTheme, type ThemeId } from './themes/ThemeContext.tsx';
import type { OverviewData } from './types/api.ts';

function normalizeRoute(pathname: string): PortalRoute {
  const p = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (p === '/sender') return '/sender';
  if (p === '/trustee' || p === '/trustees') return '/trustee';
  if (p === '/receiver') return '/receiver';
  if (p === '/unauthorized' || p === '/intruder') return '/unauthorized';
  if (p === '/leaks' || p === '/leak-check') return '/leaks';
  return '/';
}

const ROUTE_SUBTITLES: Record<PortalRoute, string> = {
  '/': 'Role-Isolated Secure Examination System',
  '/sender': 'Sender Portal — Syllabus Upload, Question Generation & Encryption',
  '/trustee': 'Trustee Portal — Document Approval Only (Zero Passkey Visibility)',
  '/receiver': 'Receiver Portal — Automatic Passkey Receipt & Document Decryption',
  '/unauthorized': 'Unauthorized Intercept Simulator — Encrypted Code Verification',
  '/leaks': 'Leak Attribution — Trace Leaked Questions Back to Source Center',
};

function AppShell() {
  const { theme, setTheme, animationsEnabled, setAnimationsEnabled } = useTheme();
  const [route, setRoute] = useState<PortalRoute>(() =>
    normalizeRoute(window.location.pathname)
  );
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Strictly independent role sessions
  const [senderSession, setSenderSession] = useState<LoginSession | null>(null);
  const [trusteeSession, setTrusteeSession] = useState<LoginSession | null>(null);
  const [receiverSession, setReceiverSession] = useState<LoginSession | null>(null);

  const navigate = (nextRoute: PortalRoute) => {
    window.history.pushState({}, '', nextRoute);
    setRoute(nextRoute);
  };

  useEffect(() => {
    const onPop = () => setRoute(normalizeRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/overview');
      if (!res.ok) throw new Error('Backend server unavailable');
      setOverview((await res.json()) as OverviewData);
      setLoadError(null);
    } catch (e) {
      setLoadError(
        e instanceof Error
          ? `${e.message} — start server on port 3001`
          : 'Connection error'
      );
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const isInsideLoggedInRolePortal =
    (route === '/sender' && senderSession !== null) ||
    (route === '/trustee' && trusteeSession !== null) ||
    (route === '/receiver' && receiverSession !== null);

  return (
    <div className="relative min-h-screen">
      <AnimatedBackground />

      <div className="relative z-10 mx-auto max-w-[1360px] px-4 py-5 sm:px-6 lg:px-8">
        {/* Clean Header — Strictly no cross-role links inside logged-in Sender/Trustee/Receiver dashboards */}
        <header className="gp-card mb-6 rounded-2xl px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-amber-400 text-slate-950 shadow-lg animate-float-slow">
                <Shield className="h-6 w-6 stroke-[2.4]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-xl font-bold tracking-tight sm:text-2xl">
                    GHOST PAPER
                  </h1>
                  <span className="rounded-full border border-[var(--gp-accent)]/40 bg-[var(--gp-accent)]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--gp-accent)]">
                    {route === '/' ? 'PORTAL HUB' : route.slice(1).toUpperCase()}
                  </span>
                </div>
                <p className="text-xs text-[var(--gp-muted)]">{ROUTE_SUBTITLES[route]}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {route !== '/' && !isInsideLoggedInRolePortal && (
                <button
                  onClick={() => navigate('/')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--gp-accent)] cursor-pointer transition"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  All Portals
                </button>
              )}

              {/* Live Theme Switcher */}
              <div className="flex items-center gap-1 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] p-1">
                <Palette className="ml-1.5 h-3.5 w-3.5 text-[var(--gp-muted)]" />
                {(Object.keys(THEMES) as ThemeId[]).map((tid) => (
                  <button
                    key={tid}
                    onClick={() => setTheme(tid)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition ${
                      theme === tid
                        ? 'bg-[var(--gp-accent)] text-slate-950 shadow-sm'
                        : 'text-[var(--gp-muted)] hover:text-[var(--gp-text)]'
                    }`}
                  >
                    {THEMES[tid].label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setAnimationsEnabled(!animationsEnabled)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold cursor-pointer transition ${
                  animationsEnabled
                    ? 'border-[var(--gp-accent)]/40 bg-[var(--gp-accent)]/15 text-[var(--gp-accent)]'
                    : 'border-[var(--gp-border)] text-[var(--gp-muted)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {animationsEnabled ? 'Live FX: ON' : 'Live FX: OFF'}
              </button>
            </div>
          </div>
        </header>

        {/* Active Portal Route */}
        {loadError ? (
          <div className="gp-card rounded-2xl border-rose-500/50 p-8 text-center">
            <p className="font-display text-lg font-bold text-rose-400">Connection Error</p>
            <p className="mt-1 text-sm text-[var(--gp-muted)]">{loadError}</p>
            <button
              onClick={fetchOverview}
              className="mt-4 rounded-xl bg-[var(--gp-accent)] px-4 py-2 text-xs font-bold text-slate-950 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : !overview ? (
          <div className="gp-card rounded-2xl p-12 text-center text-sm text-[var(--gp-muted)]">
            Loading GHOST PAPER…
          </div>
        ) : (
          <main>
            {route === '/' && (
              <HomeStoryPage overview={overview} onNavigate={navigate} />
            )}

            {route === '/sender' && (
              <SenderPortalPage
                session={senderSession}
                onLogin={setSenderSession}
                onLogout={() => setSenderSession(null)}
              />
            )}

            {route === '/trustee' && (
              <TrusteePortalPage
                session={trusteeSession}
                onLogin={setTrusteeSession}
                onLogout={() => setTrusteeSession(null)}
              />
            )}

            {route === '/receiver' && (
              <ReceiverPortalPage
                session={receiverSession}
                onLogin={setReceiverSession}
                onLogout={() => setReceiverSession(null)}
              />
            )}

            {route === '/unauthorized' && (
              <IntruderTestPage onRefreshOverview={(ov) => setOverview(ov)} />
            )}

            {route === '/leaks' && <SimpleLeakPage />}
          </main>
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  );
}
