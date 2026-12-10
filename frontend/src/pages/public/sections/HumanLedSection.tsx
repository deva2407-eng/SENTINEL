import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Eye, HelpCircle, ListChecks, Scale } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { GlossaryTooltip } from '../../../components/ui/GlossaryTooltip';
import { RevealOnScroll } from '../../../components/ui/RevealOnScroll';
import { SectionKicker } from '../../../components/ui/SectionKicker';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';

type LensId = 'evidence' | 'hypotheses' | 'missing' | 'steps';

const LENSES: {
  id: LensId;
  label: string;
  tag: string;
  Icon: typeof Eye;
  summary: string;
  items: string[];
  footnote: string;
}[] = [
  {
    id: 'evidence',
    label: 'Observed Evidence',
    tag: 'Verified from Source Fields',
    Icon: Eye,
    summary:
      'Every statement in this section is strictly traceable to supplied alert fields or authorized asset records—never inferred.',
    items: [
      'event.action = "role_assignment_changed" recorded at 2026-12-04T11:18:42Z.',
      'Target asset "fin-db-primary" is classified Criticality: High (Owner: Database Security).',
      'Actor account "svc-report-sync" had no scheduled maintenance window in supplied context.',
    ],
    footnote: 'Source references: alert.raw_payload[event.action, actor, timestamp] · asset_registry[AST-014]',
  },
  {
    id: 'hypotheses',
    label: 'Possible Explanations',
    tag: 'Unconfirmed Hypotheses',
    Icon: Scale,
    summary:
      'Plausible interpretations are explicitly labeled unconfirmed so analysts never mistake AI reasoning for a verified breach.',
    items: [
      'Unconfirmed: Unauthorized privilege escalation attempt using a compromised service credential.',
      'Unconfirmed: Emergency database permission change executed outside standard change tracking.',
    ],
    footnote: 'AI never declares an attack confirmed without sufficient corroborating evidence.',
  },
  {
    id: 'missing',
    label: 'Missing Information',
    tag: 'Explicit Uncertainty',
    Icon: HelpCircle,
    summary:
      'Instead of guessing to fill gaps, SENTINEL lists the exact context required to raise analytical confidence.',
    items: [
      'No authentication log showing how the "svc-report-sync" session was initiated.',
      'No linked change-management ticket or database administrator approval record.',
      'No query audit log confirming whether sensitive tables were accessed after the role change.',
    ],
    footnote: 'Suggested AI Confidence: Moderate (0.64) — limited by missing session and query logs.',
  },
  {
    id: 'steps',
    label: 'Recommended Steps',
    tag: 'Human-Executed Guidance',
    Icon: ListChecks,
    summary:
      'Ordered, practical investigation steps tailored to the available evidence. SENTINEL never claims to execute these steps itself.',
    items: [
      '1. Confirm with Database Security whether an unscheduled permission change was authorized.',
      '2. Inspect authentication origin logs for "svc-report-sync" around 11:18 UTC.',
      '3. Review post-change database query logs before deciding on escalation or credential rotation.',
    ],
    footnote: 'Decision authority remains 100% with the reviewing analyst.',
  },
];

export function HumanLedSection() {
  const [activeLens, setActiveLens] = useState<LensId>('evidence');
  const current = LENSES.find((item) => item.id === activeLens) ?? LENSES[0];

  return (
    <>
      <section
        id="human-led"
        className="scroll-mt-24 border-t border-white/[0.07] bg-navy-900 py-24 lg:py-32"
      >
        <div className="mx-auto max-w-[1380px] px-6 sm:px-10 lg:px-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <RevealOnScroll className="lg:col-span-5 space-y-6">
              <SectionKicker label="05 / HUMAN-LED INTELLIGENCE" accent="cyan" />
              <h2 className="font-display text-[32px] sm:text-[38px] font-bold leading-[1.12] tracking-[-0.03em] text-ink-primary">
                AI interprets the signal. Analysts own the judgment.
              </h2>
              <p className="text-[16px] leading-[1.78] text-ink-secondary">
                When investigating sensitive events such as suspected{' '}
                <GlossaryTooltip
                  term="privilege escalation"
                  definition="Gaining system or account access beyond the permissions originally granted."
                />
                , black-box AI summaries create risk. SENTINEL enforces
                structured reasoning, communicates{' '}
                <GlossaryTooltip
                  term="confidence"
                  definition="How strongly the available, verified evidence supports the AI's assessment."
                />{' '}
                transparently, and requires human sign-off before findings are
                approved.
              </p>

              <ul className="space-y-3 pt-2 text-[15px] text-ink-secondary">
                {[
                  'Distinct rule-based severity vs. AI suggested risk',
                  'Immutable history of every AI run and prompt version',
                  'Recorded analyst approval, reanalysis requests, and escalations',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-3">
                    <span className="mt-1 grid place-items-center w-5 h-5 rounded-full bg-lime-signal/15 text-lime-signal shrink-0">
                      <Check size={12} aria-hidden="true" />
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </RevealOnScroll>

            {/* Interactive Structured Report Inspector */}
            <RevealOnScroll delayMs={100} className="lg:col-span-7">
              <SurfaceCard className="overflow-hidden">
                <div className="px-6 py-4 border-b border-white/[0.08] bg-navy-950/60 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[13px] uppercase tracking-[0.13em] text-ink-primary">
                    Interactive Report Structure Preview
                  </span>
                  <span className="font-mono text-[12px] text-ink-muted">
                    SIMULATED PRIVILEGE-CHANGE SCENARIO
                  </span>
                </div>

                {/* Accessible Tab Controls */}
                <div
                  role="tablist"
                  aria-label="Structured AI analysis sections"
                  className="grid grid-cols-2 sm:grid-cols-4 border-b border-white/[0.08] bg-navy-950/35"
                >
                  {LENSES.map(({ id, label, Icon }) => {
                    const selected = id === activeLens;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={`lens-panel-${id}`}
                        onClick={() => setActiveLens(id)}
                        className={`flex items-center justify-center gap-2 px-3 py-3.5 text-[13px] font-medium border-b-2 transition-colors duration-micro cursor-pointer ${
                          selected
                            ? 'border-lime-signal text-lime-signal bg-lime-signal/[0.05]'
                            : 'border-transparent text-ink-secondary hover:text-ink-primary hover:bg-white/[0.02]'
                        }`}
                      >
                        <Icon size={15} aria-hidden="true" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Active Tab Content */}
                <div
                  id={`lens-panel-${current.id}`}
                  role="tabpanel"
                  className="p-6 sm:p-7 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-[20px] font-semibold text-ink-primary">
                      {current.label}
                    </h3>
                    <span className="font-mono text-[12px] uppercase tracking-wider px-2.5 py-1 rounded border border-cyan-electric/30 bg-cyan-electric/[0.08] text-cyan-electric">
                      {current.tag}
                    </span>
                  </div>

                  <p className="text-[15px] leading-relaxed text-ink-secondary">
                    {current.summary}
                  </p>

                  <ul className="space-y-3 rounded-md bg-navy-950/75 border border-white/[0.07] p-5">
                    {current.items.map((item) => (
                      <li
                        key={item}
                        className="font-mono text-[13px] leading-[1.65] text-ink-primary/90"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>

                  <p className="font-mono text-[13px] text-ink-muted">
                    {current.footnote}
                  </p>
                </div>
              </SurfaceCard>
            </RevealOnScroll>
          </div>
        </div>
      </section>

      {/* FINAL CTA SECTION */}
      <section className="relative overflow-hidden border-t border-white/[0.08] bg-navy-950 py-24">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-cyan-electric/60 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] h-[280px] rounded-full bg-cyan-electric/[0.07] blur-[110px]"
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto max-w-[920px] px-6 sm:px-10 text-center">
          <RevealOnScroll className="space-y-6">
            <SectionKicker
              label="BEGIN ANALYST OPERATIONS"
              accent="lime"
              className="justify-center"
            />
            <h2 className="font-display text-[34px] sm:text-[46px] font-bold leading-[1.1] tracking-[-0.035em] text-ink-primary">
              Turn raw alerts into clear, human-verified intelligence.
            </h2>
            <p className="mx-auto max-w-xl text-[16px] leading-[1.75] text-ink-secondary">
              Access the SENTINEL workspace to investigate alerts, inspect
              authorized asset context, test versioned AI prompts, and review
              structured findings.
            </p>
            <div className="pt-3 flex flex-wrap items-center justify-center gap-4">
              <Link to="/sign-in?mode=explore">
                <Button variant="primary" size="lg">
                  <span>Explore SENTINEL</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Button>
              </Link>
              <Link to="/sign-in">
                <Button variant="secondary" size="lg">
                  Sign in to Workspace
                </Button>
              </Link>
            </div>
          </RevealOnScroll>
        </div>
      </section>
    </>
  );
}
