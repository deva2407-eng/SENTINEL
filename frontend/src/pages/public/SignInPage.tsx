import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Shield, UserCheck } from 'lucide-react';
import { PublicFooter } from '../../components/layout/PublicFooter';
import { PublicNavbar } from '../../components/layout/PublicNavbar';
import { Button } from '../../components/ui/Button';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../services/api';

export function SignInPage() {
  const [searchParams] = useSearchParams();
  const initialRole = searchParams.get('role') === 'admin' ? 'Administrator' : 'Analyst';
  const navigate = useNavigate();
  const { user, login } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/app/overview', { replace: true });
    }
  }, [user, navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!identifier.trim()) {
      setError('Please enter your work email or username.');
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      navigate('/app/overview', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Sign-in failed. Please verify your credentials and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemoAccount(role: 'ANALYST' | 'ADMIN') {
    setError('');
    if (role === 'ADMIN') {
      setIdentifier('admin@sentinel.sec');
      setPassword('SentinelAdmin!2026');
    } else {
      setIdentifier('analyst@sentinel.sec');
      setPassword('SentinelAnalyst!2026');
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-navy-900 text-ink-primary">
      <PublicNavbar />

      <main className="flex-1 relative sentinel-hero-canvas flex items-center justify-center px-6 py-14">
        <div
          className="pointer-events-none absolute inset-0 sentinel-grid-overlay opacity-50"
          aria-hidden="true"
        />

        <div className="relative z-10 w-full max-w-[470px] animate-sentinel-fade-up">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm text-ink-secondary hover:text-cyan-electric transition-colors mb-6"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to SENTINEL overview</span>
          </Link>

          <SurfaceCard accent="cyan" className="p-8 sm:p-9 shadow-panel">
            <div className="grid place-items-center w-11 h-11 rounded-[10px] border border-lime-signal/40 bg-lime-signal/[0.07] text-lime-signal mb-6">
              <Shield size={21} aria-hidden="true" />
            </div>

            <SectionKicker label="WORKSPACE ACCESS" accent="lime" className="mb-3" />
            <h1 className="font-display text-[30px] font-bold tracking-[-0.03em] text-ink-primary">
              Sign in to SENTINEL
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              Authenticate with your assigned {initialRole} credentials. Sessions
              and role permissions are enforced server-side.
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-5">
              <div>
                <label
                  htmlFor="sentinel-identifier"
                  className="block text-sm font-medium text-ink-primary mb-2"
                >
                  Work email or username
                </label>
                <input
                  id="sentinel-identifier"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="analyst@sentinel.sec"
                  className="w-full rounded-btn border border-white/15 bg-navy-950/85 px-4 py-3 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-lime-signal/70 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="sentinel-password"
                  className="block text-sm font-medium text-ink-primary mb-2"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="sentinel-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-btn border border-white/15 bg-navy-950/85 px-4 py-3 pr-11 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-lime-signal/70 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-btn border border-severity-critical/35 bg-severity-critical/10 px-3.5 py-2.5 text-sm text-red-200"
                >
                  {error}
                </p>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={submitting}
                className="w-full"
              >
                {submitting ? 'Authenticating...' : 'Sign in to Workspace'}
              </Button>
            </form>

            {/* Local Evaluation Quick-Fill Accounts */}
            <div className="mt-6 pt-5 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.12em] text-ink-muted">
                <UserCheck size={14} className="text-cyan-electric" aria-hidden="true" />
                <span>Seeded Local Demonstration Accounts</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => fillDemoAccount('ANALYST')}
                  className="rounded-btn border border-cyan-electric/25 bg-navy-950/75 px-3 py-2.5 text-left hover:border-cyan-electric/60 transition-colors cursor-pointer"
                >
                  <span className="block font-mono text-[11px] uppercase tracking-wider text-cyan-electric">
                    Analyst Role
                  </span>
                  <span className="block text-xs text-ink-secondary mt-0.5 truncate">
                    analyst@sentinel.sec
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoAccount('ADMIN')}
                  className="rounded-btn border border-lime-signal/25 bg-navy-950/75 px-3 py-2.5 text-left hover:border-lime-signal/60 transition-colors cursor-pointer"
                >
                  <span className="block font-mono text-[11px] uppercase tracking-wider text-lime-signal">
                    Administrator Role
                  </span>
                  <span className="block text-xs text-ink-secondary mt-0.5 truncate">
                    admin@sentinel.sec
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center gap-2.5 font-mono text-[12px] text-ink-muted">
              <LockKeyhole size={14} className="text-cyan-electric shrink-0" aria-hidden="true" />
              <span>HttpOnly JWT Session · Backend-enforced RBAC</span>
            </div>
          </SurfaceCard>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
