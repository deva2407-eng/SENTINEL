import { Link } from 'react-router-dom';
import { Shield } from 'lucide-react';

export function PublicFooter() {
  return (
    <footer className="border-t border-white/[0.08] bg-navy-950/90">
      <div className="mx-auto max-w-[1380px] px-6 sm:px-10 lg:px-14 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-white/[0.07]">
          {/* Brand summary */}
          <div className="md:col-span-5 space-y-4">
            <Link
              to="/"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-3"
            >
              <span className="grid place-items-center w-8 h-8 rounded-[9px] border border-lime-signal/40 bg-lime-signal/[0.06] text-lime-signal">
                <Shield size={17} aria-hidden="true" />
              </span>
              <span className="font-display text-[17px] font-bold tracking-[0.20em] text-ink-primary">
                SENTINEL<span className="text-lime-signal">.</span>
              </span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-ink-secondary">
              AI-powered security alert enrichment and analyst decision-support
              platform. Built for evidence-backed clarity and human-led security
              operations.
            </p>
            <p className="max-w-sm font-mono text-[13px] leading-relaxed text-ink-muted">
              Scope boundary: SENTINEL enriches supplied alerts and recommends
              investigation steps. It never executes autonomous blocking or
              remediation.
            </p>
          </div>

          {/* Platform navigation */}
          <div className="md:col-span-2 space-y-3">
            <h3 className="font-mono text-[13px] uppercase tracking-[0.14em] text-ink-muted">
              Platform
            </h3>
            <ul className="space-y-2.5 text-sm text-ink-secondary">
              <li>
                <a href="/#overview" className="hover:text-cyan-electric transition-colors">
                  Product Overview
                </a>
              </li>
              <li>
                <a href="/#how-it-works" className="hover:text-cyan-electric transition-colors">
                  How It Works
                </a>
              </li>
              <li>
                <a href="/#capabilities" className="hover:text-cyan-electric transition-colors">
                  Capabilities
                </a>
              </li>
              <li>
                <a href="/#human-led" className="hover:text-cyan-electric transition-colors">
                  Human Oversight
                </a>
              </li>
            </ul>
          </div>

          {/* Workflow scope */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="font-mono text-[13px] uppercase tracking-[0.14em] text-ink-muted">
              Core Workflows
            </h3>
            <ul className="space-y-2.5 text-sm text-ink-secondary">
              <li>JSON &amp; Synthetic Alert Intake</li>
              <li>Authorized Asset Context Enrichment</li>
              <li>Structured AI Evidence Analysis</li>
              <li>Prompt Engineering Laboratory</li>
              <li>Analyst Review &amp; SOC Alert Audio</li>
            </ul>
          </div>

          {/* Workspace Access */}
          <div className="md:col-span-2 space-y-3">
            <h3 className="font-mono text-[13px] uppercase tracking-[0.14em] text-ink-muted">
              Workspace
            </h3>
            <ul className="space-y-2.5 text-sm text-ink-secondary">
              <li>
                <Link to="/sign-in" className="hover:text-lime-signal transition-colors">
                  Analyst Sign-In
                </Link>
              </li>
              <li>
                <Link
                  to="/sign-in?role=admin"
                  className="hover:text-lime-signal transition-colors"
                >
                  Administrator Access
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Signature reference micro-bar */}
        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 font-mono text-[13px] tracking-[0.13em] text-ink-muted">
          <span>© 2026 SENTINEL</span>
          <span>CLARITY IN EVERY SIGNAL.</span>
          <span>INTELLIGENCE. CONTEXT. CONTROL.</span>
        </div>
      </div>
    </footer>
  );
}
