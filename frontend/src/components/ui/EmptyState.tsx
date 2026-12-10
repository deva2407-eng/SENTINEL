import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  Icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-card border border-dashed border-white/15 bg-navy-950/45 px-6 py-14 text-center flex flex-col items-center justify-center">
      <span className="grid place-items-center w-12 h-12 rounded-[10px] border border-cyan-electric/30 bg-cyan-electric/[0.08] text-cyan-electric mb-4">
        <Icon size={22} aria-hidden="true" />
      </span>
      <h3 className="font-display text-[19px] font-semibold text-ink-primary">
        {title}
      </h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-secondary">
        {description}
      </p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
