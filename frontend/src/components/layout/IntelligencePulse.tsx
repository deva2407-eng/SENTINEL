import type { PulseSnapshot } from '../../types/sentinel';

export function IntelligencePulse({ pulse }: { pulse: PulseSnapshot }) {
  const styles = {
    IDLE: {
      dot: 'bg-cyan-electric shadow-[0_0_8px_rgba(19,217,232,0.55)]',
      ring: 'border-cyan-electric/25 bg-cyan-electric/[0.06] text-cyan-electric',
      label: 'AI Pulse · Idle',
    },
    PROCESSING: {
      dot: 'bg-cyan-electric shadow-[0_0_12px_rgba(19,217,232,0.9)] animate-sentinel-pulse',
      ring: 'border-cyan-electric/50 bg-cyan-electric/[0.12] text-cyan-glow',
      label: `AI Pulse · Processing (${pulse.active_jobs})`,
    },
    COMPLETED: {
      dot: 'bg-lime-signal shadow-[0_0_10px_rgba(183,244,90,0.8)]',
      ring: 'border-lime-signal/40 bg-lime-signal/[0.08] text-lime-signal',
      label: 'AI Pulse · Completed',
    },
    ERROR: {
      dot: 'bg-severity-high shadow-[0_0_10px_rgba(245,158,11,0.75)]',
      ring: 'border-severity-high/40 bg-severity-high/[0.10] text-amber-300',
      label: 'AI Pulse · Warning',
    },
  }[pulse.state];

  return (
    <div
      title={pulse.message}
      aria-label={`SENTINEL Intelligence Pulse: ${pulse.state}. ${pulse.message}`}
      className={`inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 font-mono text-[12px] tracking-[0.08em] uppercase ${styles.ring}`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${styles.dot}`} aria-hidden="true" />
      <span className="hidden sm:inline">{styles.label}</span>
    </div>
  );
}
