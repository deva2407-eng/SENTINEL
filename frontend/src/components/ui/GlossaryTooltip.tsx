import { useId, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface GlossaryTooltipProps {
  term: string;
  definition: string;
}

export function GlossaryTooltip({ term, definition }: GlossaryTooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1 border-b border-dashed border-cyan-electric/50 text-ink-primary hover:text-cyan-electric transition-colors duration-micro cursor-help"
      >
        <span>{term}</span>
        <HelpCircle size={13} className="text-cyan-electric/75" aria-hidden="true" />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 z-30 w-64 rounded-md border border-cyan-electric/30 bg-navy-950/95 px-3.5 py-2.5 text-left text-[13px] leading-relaxed text-ink-secondary shadow-panel pointer-events-none"
        >
          <span className="block font-mono text-[11px] uppercase tracking-[0.14em] text-cyan-electric mb-1">
            {term}
          </span>
          {definition}
        </span>
      )}
    </span>
  );
}
