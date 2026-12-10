import {
  BarChart3,
  FileUp,
  FlaskConical,
  Layers,
  ServerCog,
  Volume2,
} from 'lucide-react';
import { RevealOnScroll } from '../../../components/ui/RevealOnScroll';
import { SectionKicker } from '../../../components/ui/SectionKicker';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';

const SUPPORTING_CAPABILITIES = [
  {
    title: 'Validated JSON Alert Intake',
    description:
      'Drag-and-drop JSON ingestion with canonical schema validation, field preview, prompt-injection safeguards, and immutable raw-event storage.',
    tag: 'Intake Pipeline',
    Icon: FileUp,
  },
  {
    title: 'Synthetic Alert Generator',
    description:
      'Generate realistic brute-force, PowerShell, malware, data-transfer, and privilege-escalation alerts clearly tagged SIMULATED for safe testing.',
    tag: 'Controlled Testing',
    Icon: Layers,
  },
  {
    title: 'Authorized Asset Intelligence',
    description:
      'Centralized directory of websites, servers, databases, endpoints, and network devices with business owners, criticality, and related alert history.',
    tag: 'Context Registry',
    Icon: ServerCog,
  },
  {
    title: 'Live Reports & Audit Trail',
    description:
      'Every metric, severity breakdown, enrichment rate, and acknowledgement trend is calculated strictly from stored application records—never fabricated.',
    tag: 'Verifiable Metrics',
    Icon: BarChart3,
  },
];

export function CapabilitiesSection() {
  return (
    <section
      id="capabilities"
      className="scroll-mt-24 border-t border-white/[0.07] bg-navy-950/60 py-24 lg:py-32"
    >
      <div className="mx-auto max-w-[1380px] px-6 sm:px-10 lg:px-14">
        <RevealOnScroll className="max-w-2xl space-y-4">
          <SectionKicker label="04 / KEY CAPABILITIES" accent="lime" />
          <h2 className="font-display text-[32px] sm:text-[38px] font-bold leading-[1.12] tracking-[-0.03em] text-ink-primary">
            Engineered for analyst clarity and verifiable AI rigor.
          </h2>
          <p className="text-[16px] leading-[1.78] text-ink-secondary">
            Every screen serves a distinct operational purpose—from alert
            triage and prompt engineering to prioritized audio escalation.
          </p>
        </RevealOnScroll>

        {/* Asymmetric Featured Row */}
        <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-7">
          <RevealOnScroll className="lg:col-span-7">
            <SurfaceCard accent="cyan" hoverable className="h-full p-7 sm:p-9">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-3">
                  <span className="grid place-items-center w-10 h-10 rounded-[9px] border border-cyan-electric/35 bg-cyan-electric/[0.08] text-cyan-electric">
                    <FlaskConical size={20} aria-hidden="true" />
                  </span>
                  <span className="font-mono text-[13px] uppercase tracking-[0.14em] text-cyan-electric">
                    AI Engineering Showcase
                  </span>
                </div>
                <span className="font-mono text-[13px] text-ink-muted">
                  8 Versioned Modules
                </span>
              </div>

              <h3 className="mt-6 font-display text-[24px] font-bold text-ink-primary">
                Prompt Engineering Laboratory &amp; Structured Analysis
              </h3>
              <p className="mt-3 text-[15px] leading-[1.78] text-ink-secondary">
                SENTINEL treats prompts as versioned, testable software.
                Administrators can inspect modular prompt templates, run
                synthetic benchmark alerts, compare outputs across versions,
                verify JSON schema compliance, and measure evidence accuracy and
                unsupported-claim rates—without silently overwriting production.
              </p>

              <div className="mt-6 pt-5 border-t border-white/[0.08] flex flex-wrap gap-2.5 font-mono text-[13px] text-ink-secondary">
                {[
                  'Evidence Extraction',
                  'Hypothesis Separation',
                  'Schema Validation',
                  'Version Diffing',
                  'Safe Rollback',
                ].map((chip) => (
                  <span
                    key={chip}
                    className="px-3 py-1 rounded border border-white/[0.10] bg-navy-950/75"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </SurfaceCard>
          </RevealOnScroll>

          <RevealOnScroll delayMs={90} className="lg:col-span-5">
            <SurfaceCard accent="lime" hoverable className="h-full p-7 sm:p-9">
              <div className="flex items-center justify-between gap-3">
                <span className="grid place-items-center w-10 h-10 rounded-[9px] border border-lime-signal/35 bg-lime-signal/[0.08] text-lime-signal">
                  <Volume2 size={20} aria-hidden="true" />
                </span>
                <span className="font-mono text-[13px] uppercase tracking-[0.14em] text-lime-signal">
                  SOC Alert Audio
                </span>
              </div>

              <h3 className="mt-6 font-display text-[24px] font-bold text-ink-primary">
                Intelligent Alert Sound System
              </h3>
              <p className="mt-3 text-[15px] leading-[1.78] text-ink-secondary">
                A red badge alone is easy to miss during high-volume shifts.
                Critical alerts trigger a distinct urgent alarm and remain
                queued until acknowledged; High alerts play a shorter priority
                tone; Medium and Low stay silent—with full browser permission
                onboarding and non-overlapping priority queuing.
              </p>

              <div className="mt-6 pt-5 border-t border-white/[0.08] space-y-2.5 font-mono text-[13px]">
                <div className="flex items-center justify-between text-ink-secondary">
                  <span className="text-severity-critical">CRITICAL</span>
                  <span>Urgent repeating alarm until acknowledged</span>
                </div>
                <div className="flex items-center justify-between text-ink-secondary">
                  <span className="text-severity-high">HIGH</span>
                  <span>Distinct short priority tone</span>
                </div>
                <div className="flex items-center justify-between text-ink-muted">
                  <span>MEDIUM / LOW</span>
                  <span>Silent visual notification</span>
                </div>
              </div>
            </SurfaceCard>
          </RevealOnScroll>
        </div>

        {/* Supporting Capabilities Grid */}
        <div className="mt-7 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {SUPPORTING_CAPABILITIES.map(({ title, description, tag, Icon }, idx) => (
            <RevealOnScroll key={title} delayMs={idx * 65}>
              <SurfaceCard hoverable className="h-full p-6 flex flex-col">
                <div className="flex items-center justify-between mb-5">
                  <Icon size={20} className="text-cyan-electric" aria-hidden="true" />
                  <span className="font-mono text-[12px] uppercase tracking-wider text-ink-muted">
                    {tag}
                  </span>
                </div>
                <h3 className="font-display text-[18px] font-semibold text-ink-primary">
                  {title}
                </h3>
                <p className="mt-2.5 text-sm leading-[1.7] text-ink-secondary">
                  {description}
                </p>
              </SurfaceCard>
            </RevealOnScroll>
          ))}
        </div>
      </div>
    </section>
  );
}
