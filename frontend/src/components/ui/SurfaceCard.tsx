import type { ReactNode } from 'react';

interface SurfaceCardProps {
  children: ReactNode;
  accent?: 'none' | 'cyan' | 'lime';
  hoverable?: boolean;
  className?: string;
}

export function SurfaceCard({
  children,
  accent = 'none',
  hoverable = false,
  className = '',
}: SurfaceCardProps) {
  const accentBorder =
    accent === 'cyan'
      ? 'border-t-2 border-t-cyan-electric/70'
      : accent === 'lime'
        ? 'border-t-2 border-t-lime-signal/70'
        : '';

  const hoverClasses = hoverable
    ? 'transition-all duration-micro ease-out hover:border-cyan-electric/35 hover:-translate-y-0.5 hover:shadow-cyan-glow'
    : '';

  return (
    <div
      className={`sentinel-surface rounded-card ${accentBorder} ${hoverClasses} ${className}`}
    >
      {children}
    </div>
  );
}
