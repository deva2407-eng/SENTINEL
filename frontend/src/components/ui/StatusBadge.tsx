import type { AlertStatus } from '../../types/sentinel';

const STATUS_STYLE: Record<AlertStatus, { label: string; classes: string }> = {
  NEW: {
    label: 'New',
    classes: 'text-cyan-electric bg-cyan-electric/10 border-cyan-electric/30',
  },
  ENRICHED: {
    label: 'Enriched',
    classes: 'text-lime-signal bg-lime-signal/10 border-lime-signal/35',
  },
  INVESTIGATING: {
    label: 'Investigating',
    classes: 'text-amber-300 bg-amber-400/10 border-amber-400/35',
  },
  PENDING_REVIEW: {
    label: 'Pending Review',
    classes: 'text-sky-300 bg-sky-400/10 border-sky-400/35',
  },
  CLOSED: {
    label: 'Closed',
    classes: 'text-ink-muted bg-white/[0.04] border-white/15',
  },
};

export function StatusBadge({ status }: { status: AlertStatus }) {
  const cfg = STATUS_STYLE[status] ?? STATUS_STYLE.NEW;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded border font-mono text-[12px] tracking-wide uppercase ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}

export function SimulatedBadge() {
  return (
    <span
      title="Synthetic alert generated for demonstration and controlled testing — not a live incident"
      className="inline-flex items-center px-2 py-0.5 rounded border border-cyan-electric/35 bg-cyan-electric/[0.09] font-mono text-[11px] font-medium tracking-[0.12em] uppercase text-cyan-electric"
    >
      SIMULATED
    </span>
  );
}
