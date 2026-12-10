import { Link } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SurfaceCard } from '../../components/ui/SurfaceCard';

interface BatchPlaceholderPageProps {
  title: string;
  batchLabel: string;
  description: string;
  upcomingItems: string[];
}

export function BatchPlaceholderPage({
  title,
  batchLabel,
  description,
  upcomingItems,
}: BatchPlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <div>
        <SectionKicker label={batchLabel} accent="cyan" className="mb-2" />
        <h1 className="font-display text-[32px] font-bold tracking-[-0.03em] text-ink-primary">
          {title}
        </h1>
      </div>

      <SurfaceCard accent="cyan" className="p-8 max-w-2xl space-y-5">
        <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded border border-cyan-electric/30 bg-cyan-electric/[0.08] font-mono text-[12px] uppercase tracking-wider text-cyan-electric">
          <Layers size={14} aria-hidden="true" />
          <span>Scheduled for {batchLabel}</span>
        </div>

        <p className="text-[15px] leading-relaxed text-ink-secondary">
          {description}
        </p>

        <ul className="space-y-2 border-t border-white/[0.08] pt-4 text-sm text-ink-secondary">
          {upcomingItems.map((item) => (
            <li key={item} className="font-mono text-[13px]">
              • {item}
            </li>
          ))}
        </ul>

        <div className="pt-2">
          <Link to="/app/alerts">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={15} />
              <span>Return to Alert Centre</span>
            </Button>
          </Link>
        </div>
      </SurfaceCard>
    </div>
  );
}
