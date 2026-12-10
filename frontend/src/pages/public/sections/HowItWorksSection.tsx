import { Cpu, FileJson, ShieldCheck, UserCheck } from 'lucide-react';
import { RevealOnScroll } from '../../../components/ui/RevealOnScroll';
import { SectionKicker } from '../../../components/ui/SectionKicker';

const STAGES = [
  {
    step: '01',
    title: 'Ingest & Preserve',
    subtitle: 'JSON Upload or Synthetic Lab',
    description:
      'Import alerts from existing monitoring exports with schema validation and preview, or generate clearly marked SIMULATED scenarios. Raw source payloads are preserved immutably.',
    Icon: FileJson,
  },
  {
    step: '02',
    title: 'Redact & Enrich',
    subtitle: 'Authorized Asset Context',
    description:
      'Sensitive tokens and credentials are redacted server-side before AI processing. Authorized asset records attach system ownership, department, and criticality automatically.',
    Icon: ShieldCheck,
  },
  {
    step: '03',
    title: 'Structured AI Analysis',
    subtitle: 'Versioned Prompt Pipeline',
    description:
      'Modular, auditable prompts produce schema-verified intelligence separating observed evidence, unconfirmed hypotheses, risk rationale, missing context, and next steps.',
    Icon: Cpu,
  },
  {
    step: '04',
    title: 'Human Review & Action',
    subtitle: 'SOC Audio & Governance',
    description:
      'Rule-based severity routing, distinct Critical and High audible alarms, and a dedicated Analyst Review queue ensure every decision is verified and audited by a human.',
    Icon: UserCheck,
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-24 border-t border-white/[0.07] bg-navy-900 py-24 lg:py-32"
    >
      <div className="mx-auto max-w-[1380px] px-6 sm:px-10 lg:px-14">
        <RevealOnScroll className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-4">
            <SectionKicker label="03 / HOW IT WORKS" accent="cyan" />
            <h2 className="font-display text-[32px] sm:text-[38px] font-bold leading-[1.12] tracking-[-0.03em] text-ink-primary">
              A transparent, four-stage enrichment workflow.
            </h2>
          </div>
          <p className="max-w-md text-[15px] leading-relaxed text-ink-secondary">
            Every step is deterministic where rules matter, AI-assisted where
            interpretation helps, and recorded in an immutable audit trail.
          </p>
        </RevealOnScroll>

        {/* Horizontal 4-Stage Pipeline */}
        <div className="mt-14 relative">
          {/* Desktop connecting conduit line */}
          <div
            className="hidden lg:block absolute top-11 left-[8%] right-[8%] h-[1px] bg-gradient-to-r from-cyan-electric/20 via-cyan-electric/55 to-lime-signal/45"
            aria-hidden="true"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-7">
            {STAGES.map(({ step, title, subtitle, description, Icon }, idx) => (
              <RevealOnScroll key={step} delayMs={idx * 75}>
                <article className="relative h-full rounded-card border border-white/[0.09] bg-navy-850/75 p-6 sm:p-7 flex flex-col transition-colors duration-micro hover:border-cyan-electric/35">
                  <div className="flex items-center justify-between mb-6">
                    <div className="relative z-10 grid place-items-center w-11 h-11 rounded-[9px] border border-cyan-electric/35 bg-navy-950 text-cyan-electric">
                      <Icon size={20} aria-hidden="true" />
                    </div>
                    <span className="font-mono text-[13px] tracking-[0.16em] text-lime-signal">
                      STAGE {step}
                    </span>
                  </div>

                  <h3 className="font-display text-[20px] font-semibold text-ink-primary">
                    {title}
                  </h3>
                  <p className="mt-1 font-mono text-[13px] text-cyan-muted">
                    {subtitle}
                  </p>
                  <p className="mt-4 text-[15px] leading-[1.72] text-ink-secondary">
                    {description}
                  </p>
                </article>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
