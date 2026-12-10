import { useState } from 'react';
import { ArrowRight, KeyRound, Lock, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';

export interface LoginSession {
  role: 'sender' | 'trustee' | 'receiver';
  id: string;
  displayName: string;
  subRole?: string;
  connectivity?: 'online' | 'offline';
  credentialStatus?: 'valid' | 'revoked';
}

interface RoleLoginCardProps {
  role: 'sender' | 'trustee' | 'receiver';
  title: string;
  subtitle: string;
  identifierLabel: string;
  secretLabel: string;
  defaultIdentifier: string;
  defaultSecret: string;
  quickOptions?: Array<{ id: string; label: string; badge?: string }>;
  onLoggedIn: (session: LoginSession) => void;
}

export function RoleLoginCard({
  role,
  title,
  subtitle,
  identifierLabel,
  secretLabel,
  defaultIdentifier,
  defaultSecret,
  quickOptions,
  onLoggedIn,
}: RoleLoginCardProps) {
  const [identifier, setIdentifier] = useState(defaultIdentifier);
  const [secret, setSecret] = useState(defaultSecret);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, identifier, secret }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Login failed');
      onLoggedIn(data as LoginSession);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const RoleIcon =
    role === 'sender' ? Lock : role === 'trustee' ? KeyRound : UserCheck;

  return (
    <div className="mx-auto max-w-lg animate-fade-in py-4">
      <div className="gp-card rounded-3xl p-7 sm:p-8">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--gp-accent)]/20 border border-[var(--gp-accent)]/40 text-[var(--gp-accent)]">
            <RoleIcon className="h-6 w-6" />
          </div>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--gp-accent)]">
              {role.toUpperCase()} AUTHENTICATION
            </span>
            <h2 className="font-display text-2xl font-bold">{title}</h2>
          </div>
        </div>

        <p className="mt-2.5 text-sm text-[var(--gp-muted)]">{subtitle}</p>

        {quickOptions && quickOptions.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 text-[11px] font-semibold text-[var(--gp-muted)]">
              Quick Select Account (for Demo):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setIdentifier(opt.id);
                    setSecret(defaultSecret);
                    setError(null);
                  }}
                  className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition ${
                    identifier.toUpperCase() === opt.id.toUpperCase()
                      ? 'border-[var(--gp-accent)] bg-[var(--gp-accent)] text-slate-950'
                      : 'border-[var(--gp-border)] bg-[var(--gp-surface-strong)] text-[var(--gp-text)] hover:border-[var(--gp-accent)]'
                  }`}
                >
                  {opt.label}
                  {opt.badge && (
                    <span className="ml-1.5 opacity-75 font-mono text-[10px]">
                      ({opt.badge})
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--gp-muted)]">
              {identifierLabel}
            </label>
            <input
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
              className="mt-1.5 w-full rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[var(--gp-accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--gp-muted)]">
              {secretLabel}
            </label>
            <input
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              required
              className="mt-1.5 w-full rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-strong)] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[var(--gp-accent)]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--gp-accent)] px-4 py-3 text-sm font-bold text-slate-950 cursor-pointer hover:opacity-90 disabled:opacity-50 transition"
          >
            <span>{loading ? 'Verifying Credentials…' : `Sign In to ${title}`}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between rounded-xl border border-[var(--gp-border)] bg-black/20 px-3.5 py-2.5 text-xs text-[var(--gp-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[var(--gp-accent-2)]" />
            Demo Login: <code className="text-[var(--gp-text)]">{defaultIdentifier}</code> /{' '}
            <code className="text-[var(--gp-text)]">{defaultSecret}</code>
          </span>
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
        </div>
      </div>
    </div>
  );
}
