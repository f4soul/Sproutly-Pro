import React from 'react';
import { cn } from '../../lib/utils';

interface EmptyStateProps {
  className?: string;
  icon?: React.ReactNode;
  title?: string;
  description?: string;
  action?: React.ReactNode;
  accent?: 'neutral' | 'deposit' | 'primary' | 'cash' | 'invest' | 'crypto';
}

export function EmptyState({
  className,
  icon,
  title,
  description,
  action,
  accent = 'neutral',
}: EmptyStateProps) {
  if (!title && !description && !icon && !action) {
    return (
      <div
        className={cn(
          'flex w-full items-center justify-center py-4 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 opacity-70',
          className
        )}
      >
        Нет данных
      </div>
    );
  }

  const accentClasses: Record<NonNullable<EmptyStateProps['accent']>, string> = {
    deposit: 'bg-deposit-500/10 dark:bg-deposit-500/[0.08] border-deposit-500/20 text-deposit-600 dark:text-deposit-400',
    primary: 'bg-primary-500/10 dark:bg-primary-500/[0.08] border-primary-500/20 text-primary-600 dark:text-primary-400',
    cash: 'bg-cash-500/10 dark:bg-cash-500/[0.08] border-cash-500/20 text-cash-600 dark:text-cash-400',
    invest: 'bg-invest-500/10 dark:bg-invest-500/[0.08] border-invest-500/20 text-invest-600 dark:text-invest-400',
    crypto: 'bg-amber-500/10 dark:bg-amber-500/[0.08] border-amber-500/20 text-amber-600 dark:text-amber-400',
    neutral: 'bg-slate-100/80 dark:bg-white/[0.03] border-slate-200/70 dark:border-white/[0.07] text-slate-500 dark:text-slate-400',
  };
  const iconBoxClasses = accentClasses[accent];

  return (
    <div className={cn('flex w-full flex-col items-center justify-center text-center py-4', className)}>
      {icon && (
        <div
          className={cn(
            'w-11 h-11 rounded-2xl border flex items-center justify-center mb-3 shadow-inner',
            iconBoxClasses
          )}
        >
          {icon}
        </div>
      )}
      {title && (
        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 tracking-tight max-w-lg px-2">
          {title}
        </p>
      )}
      {description && (
        <p className="text-[11px] text-slate-500 mt-1 max-w-md px-2 leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-3.5">{action}</div>}
    </div>
  );
}
