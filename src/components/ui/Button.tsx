'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-full font-label select-none touch-manipulation transition-[background-color,border-color,color,box-shadow,opacity] duration-75 ease-out active:opacity-90 active:ring-2 active:ring-champagne/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne disabled:opacity-55 disabled:pointer-events-none';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-primary text-on-primary border border-primary/80 shadow-md shadow-deep-burgundy/20 hover:brightness-95',
    secondary:
      'bg-surface-container-high text-heading border border-outline/50 hover:bg-primary hover:text-on-primary hover:border-primary',
    ghost:
      'bg-transparent text-champagne hover:text-heading hover:bg-surface-container-high/70',
    danger:
      'bg-error/15 text-error border border-error/40 hover:bg-error/25',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'px-4 py-1.5 text-label-md',
    md: 'px-5 py-2.5 text-label-lg',
    lg: 'px-6 py-3 text-label-lg',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : icon}
      <span>{children}</span>
    </button>
  );
}
