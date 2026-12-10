import { AlertOctagon, AlertTriangle, Info, ShieldAlert } from 'lucide-react';

export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

interface SeverityBadgeProps {
  severity: SeverityLevel;
  className?: string;
}

const config: Record<
  SeverityLevel,
  { label: string; classes: string; Icon: typeof AlertOctagon }
> = {
  CRITICAL: {
    label: 'Critical',
    classes: 'text-severity-critical bg-severity-critical/10 border-severity-critical/35',
    Icon: AlertOctagon,
  },
  HIGH: {
    label: 'High',
    classes: 'text-severity-high bg-severity-high/10 border-severity-high/35',
    Icon: ShieldAlert,
  },
  MEDIUM: {
    label: 'Medium',
    classes: 'text-severity-medium bg-severity-medium/10 border-severity-medium/35',
    Icon: AlertTriangle,
  },
  LOW: {
    label: 'Low',
    classes: 'text-severity-low bg-severity-low/10 border-severity-low/30',
    Icon: Info,
  },
};

export function SeverityBadge({ severity, className = '' }: SeverityBadgeProps) {
  const { label, classes, Icon } = config[severity];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono text-[13px] font-medium tracking-wide uppercase ${classes} ${className}`}
    >
      <Icon size={13} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
