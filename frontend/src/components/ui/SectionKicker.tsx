interface SectionKickerProps {
  label: string;
  accent?: 'lime' | 'cyan';
  className?: string;
}

export function SectionKicker({
  label,
  accent = 'lime',
  className = '',
}: SectionKickerProps) {
  const lineColor = accent === 'lime' ? 'bg-lime-signal' : 'bg-cyan-electric';
  const textColor = accent === 'lime' ? 'text-ink-secondary' : 'text-cyan-muted';

  return (
    <div
      className={`inline-flex items-center gap-3.5 font-mono text-[13px] tracking-[0.16em] uppercase ${textColor} ${className}`}
    >
      <span className={`block h-[1px] w-7 shrink-0 ${lineColor}`} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
