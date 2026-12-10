import {
  ArrowDown,
  CheckCircle2,
  Database,
  Globe,
  Laptop,
  Network,
  Server,
  XCircle,
} from 'lucide-react';
import { GlossaryTooltip } from '../../../components/ui/GlossaryTooltip';
import { RevealOnScroll } from '../../../components/ui/RevealOnScroll';
import { SectionKicker } from '../../../components/ui/SectionKicker';
import { SeverityBadge } from '../../../components/ui/SeverityBadge';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';

const ASSET_TYPES = [
  { label: 'Websites', Icon: Globe },
  { label: 'Servers', Icon: Server },
  { label: 'Databases', Icon: Database },
  { label: 'Employee Endpoints', Icon: Laptop },
  { label: 'Network Assets', Icon: Network },
];

const DOES_LIST = [
  'Receives alerts from existing monitoring systems, JSON imports, or synthetic test scenarios.',
  'Enriches each alert with authorized asset records — business owner, environment, and criticality.',
  'Uses versioned AI prompts to separate observed evidence from unconfirmed hypotheses.',
  'Communicates uncertainty and missing information honestly alongside practical next steps.',
  'Alerts analysts to Critical and High incidents with distinct visual and audible SOC cues.',
];

const DOES_NOT_LIST = [
  'Does not act as a firewall, antivirus, intrusion detection system, or external website scanner.',
  'Does not independently monitor or detect live attacks on arbitrary external websites.',
  'Does not autonomously block users, disable accounts, isolate endpoints, or remove malware.',
  'Never invents evidence, fabricates asset metadata, or overwrites original source records.',
];

export function ProblemApproachSection() {
  return (
    <div id="overview" className="scroll-mt-24">
      {/* SECTION 1: THE PROBLEM */}
      <section className="border-t border-white/[0.07] bg-navy-900 py-24 lg:py-32">
        <div className="mx-auto max-w-[1380px] px-6 sm:px-10 lg:px-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            {/* Editorial Narrative */}
            <RevealOnScroll className="lg:col-span-5 space-y-6">
              <SectionKicker label="01 / THE PROBLEM" accent="cyan" />
              <h2 className="font-display text-[32px] sm:text-[38px] font-bold leading-[1.12] tracking-[-0.03em] text-ink-primary">
                Raw security alerts arrive without context.
              </h2>
              <p className="text-[16px] leading-[1.78] text-ink-secondary">
                Monitoring tools are good at raising flags—such as a sudden{' '}
                <GlossaryTooltip
                  term="brute-force attempt"
                  definition="Repeated automated login attempts intended to guess valid user credentials."
                />{' '}
                against a login portal—but they rarely explain which business
                system is affected, how strong the supporting evidence is, or
                what an analyst should check first.
              </p>
              <p className="text-[16px] leading-[1.78] text-ink-secondary">
                Analysts spend valuable minutes cross-referencing spreadsheets
                for{' '}
                <GlossaryTooltip
                  term="asset criticality"
                  definition="How important a server, website, database, or endpoint is to the organisation's operations."
                />
                , decoding raw JSON payloads, and separating confirmed log facts
                from early speculation.
              </p>

              <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-card border border-white/[0.08] bg-navy-850/70 p-4">
                  <p className="font-mono text-[13px] text-cyan-electric uppercase tracking-wider">
                    Fragmented Evidence
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                    Source fields, IPs, and timestamps sit detached from asset
                    ownership and investigation history.
                  </p>
                </div>
                <div className="rounded-card border border-white/[0.08] bg-navy-850/70 p-4">
                  <p className="font-mono text-[13px] text-cyan-electric uppercase tracking-wider">
                    Decision Fatigue
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                    Without clear separation of facts vs. hypotheses, triage
                    slows down and urgent alerts get missed.
                  </p>
                </div>
              </div>
            </RevealOnScroll>

            {/* Conceptual Signal Transformation Preview */}
            <RevealOnScroll delayMs={110} className="lg:col-span-7">
              <div className="space-y-4">
                {/* Raw Alert Input Card */}
                <SurfaceCard className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[13px] uppercase tracking-[0.12em] text-ink-muted">
                        Incoming Monitoring Alert
                      </span>
                      <span className="px-2 py-0.5 rounded bg-navy-800 border border-white/10 font-mono text-[12px] text-ink-secondary">
                        CONCEPTUAL EXAMPLE · SIMULATED
                      </span>
                    </div>
                    <span className="font-mono text-[13px] text-ink-muted">
                      source: web-auth-monitor
                    </span>
                  </div>
                  <pre className="mt-4 overflow-x-auto rounded-md bg-navy-950/90 border border-white/[0.06] p-4 font-mono text-[13px] leading-[1.65] text-ink-secondary">
{`{
  "event_id": "MON-2026-8419",
  "event_type": "auth.failed_login_burst",
  "target_host": "portal-web-02.corp.local",
  "source_ip": "198.51.100.42",
  "attempts_5m": 148,
  "timestamp": "2026-12-04T12:41:09Z"
}`}
                  </pre>
                </SurfaceCard>

                {/* Enrichment Connector */}
                <div className="flex items-center justify-center gap-3 py-1">
                  <span className="h-[1px] w-12 bg-cyan-electric/30" aria-hidden="true" />
                  <span className="inline-flex items-center gap-2 rounded-full border border-cyan-electric/35 bg-cyan-electric/[0.08] px-4 py-1.5 font-mono text-[13px] tracking-wide text-cyan-electric">
                    <ArrowDown size={14} aria-hidden="true" />
                    <span>SENTINEL Contextual Enrichment</span>
                  </span>
                  <span className="h-[1px] w-12 bg-cyan-electric/30" aria-hidden="true" />
                </div>

                {/* Enriched Intelligence Output Preview */}
                <SurfaceCard accent="cyan" className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
                    <div>
                      <h3 className="font-display text-[19px] font-semibold text-ink-primary">
                        Repeated Failed Login Burst on Customer Portal
                      </h3>
                      <p className="mt-1 font-mono text-[13px] text-ink-muted">
                        Asset: portal-web-02 (Website · Criticality: High · Owner: Identity Security)
                      </p>
                    </div>
                    <SeverityBadge severity="HIGH" />
                  </div>

                  <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="rounded-md bg-navy-950/75 border border-white/[0.07] p-4">
                      <p className="font-mono text-[13px] uppercase tracking-[0.12em] text-lime-signal">
                        Observed Evidence
                      </p>
                      <ul className="mt-2.5 space-y-2 text-sm text-ink-secondary">
                        <li>• 148 failed logins in 5 minutes from 198.51.100.42.</li>
                        <li>• Target matches authorized asset portal-web-02.</li>
                      </ul>
                    </div>

                    <div className="rounded-md bg-navy-950/75 border border-white/[0.07] p-4">
                      <p className="font-mono text-[13px] uppercase tracking-[0.12em] text-cyan-electric">
                        Possible Explanations (Unconfirmed)
                      </p>
                      <ul className="mt-2.5 space-y-2 text-sm text-ink-secondary">
                        <li>• Credential-stuffing or brute-force login attempt.</li>
                        <li>• Misconfigured automated integration retrying expired tokens.</li>
                      </ul>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-lime-signal/20 bg-lime-signal/[0.05] px-4 py-3 text-sm">
                    <span className="text-ink-primary">
                      <strong className="font-semibold text-lime-signal">
                        Recommended Next Step:
                      </strong>{' '}
                      Verify whether any successful authentication followed from{' '}
                      <code className="font-mono text-[13px] text-cyan-electric">
                        198.51.100.42
                      </code>
                      .
                    </span>
                    <span className="font-mono text-[13px] text-ink-muted">
                      Awaiting Analyst Review
                    </span>
                  </div>
                </SurfaceCard>
              </div>
            </RevealOnScroll>
          </div>
        </div>
      </section>

      {/* SECTION 2: THE SENTINEL APPROACH & HONEST SCOPE */}
      <section className="border-t border-white/[0.07] bg-navy-950/55 py-24 lg:py-28">
        <div className="mx-auto max-w-[1380px] px-6 sm:px-10 lg:px-14">
          <RevealOnScroll className="max-w-2xl space-y-4">
            <SectionKicker label="02 / THE SENTINEL APPROACH" accent="lime" />
            <h2 className="font-display text-[32px] sm:text-[38px] font-bold leading-[1.12] tracking-[-0.03em] text-ink-primary">
              Purpose-built decision support with honest boundaries.
            </h2>
            <p className="text-[16px] leading-[1.78] text-ink-secondary">
              Credible security software is explicit about what it is—and what
              it is not. SENTINEL amplifies human security analysts rather than
              claiming autonomous protection.
            </p>
          </RevealOnScroll>

          <div className="mt-12 grid grid-cols-1 lg:grid-cols-2 gap-7">
            <RevealOnScroll>
              <SurfaceCard accent="lime" className="h-full p-7 sm:p-8">
                <div className="flex items-center justify-between gap-3 mb-6">
                  <h3 className="font-display text-[21px] font-semibold text-ink-primary">
                    What SENTINEL Does
                  </h3>
                  <span className="font-mono text-[13px] uppercase tracking-wider text-lime-signal">
                    In Scope
                  </span>
                </div>
                <ul className="space-y-4">
                  {DOES_LIST.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-[15px] leading-relaxed text-ink-secondary">
                      <CheckCircle2
                        size={18}
                        className="mt-1 text-lime-signal shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </SurfaceCard>
            </RevealOnScroll>

            <RevealOnScroll delayMs={100}>
              <SurfaceCard className="h-full p-7 sm:p-8 border-white/[0.10]">
                <div className="flex items-center justify-between gap-3 mb-6">
                  <h3 className="font-display text-[21px] font-semibold text-ink-primary">
                    What SENTINEL Does Not Do
                  </h3>
                  <span className="font-mono text-[13px] uppercase tracking-wider text-ink-muted">
                    Explicit Boundaries
                  </span>
                </div>
                <ul className="space-y-4">
                  {DOES_NOT_LIST.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-[15px] leading-relaxed text-ink-secondary">
                      <XCircle
                        size={18}
                        className="mt-1 text-ink-muted shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </SurfaceCard>
            </RevealOnScroll>
          </div>

          {/* Supported Asset Coverage Ribbon */}
          <RevealOnScroll delayMs={140} className="mt-10">
            <div className="rounded-card border border-white/[0.08] bg-navy-900/80 px-6 py-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <span className="font-mono text-[13px] uppercase tracking-[0.14em] text-ink-muted">
                Authorized Asset Context Supported Across
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {ASSET_TYPES.map(({ label, Icon }) => (
                  <span
                    key={label}
                    className="inline-flex items-center gap-2 rounded-btn border border-cyan-electric/20 bg-navy-850 px-3.5 py-2 text-sm text-ink-primary"
                  >
                    <Icon size={15} className="text-cyan-electric" aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                ))}
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>
    </div>
  );
}
