import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-lime-signal text-navy-950 font-semibold border border-lime-signal hover:bg-lime-bright hover:-translate-y-0.5 hover:shadow-lime-glow active:translate-y-0',
  secondary:
    'bg-navy-800/80 text-ink-primary font-medium border border-cyan-electric/30 hover:border-cyan-electric/70 hover:text-cyan-glow hover:-translate-y-0.5',
  outline:
    'bg-transparent text-ink-primary font-medium border border-white/15 hover:border-cyan-electric/50 hover:text-cyan-electric',
  ghost:
    'bg-transparent text-ink-secondary font-medium border border-transparent hover:text-lime-signal',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-2 text-sm gap-2 rounded-btn',
  md: 'px-5 py-3 text-sm gap-2.5 rounded-btn',
  lg: 'px-6 py-3.5 text-[15px] gap-3 rounded-btn',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center tracking-[-0.01em] transition-all duration-micro ease-out disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
