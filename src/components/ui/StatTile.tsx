import React from 'react';
import { cn } from '../../lib/cn';
import { Card } from './Card';

export interface StatTileProps {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  hint?: string;
  className?: string;
}

/** Compact metric tile for dashboards / summaries. */
export function StatTile({ label, value, icon, hint, className }: StatTileProps) {
  return (
    <Card padded={false} className={cn('p-4', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">{label}</div>
          <div className="tnum mt-1 font-montserrat text-xl font-bold leading-tight text-white sm:text-2xl">{value}</div>
          {hint && <div className="mt-1 text-xs leading-snug text-calm-faint">{hint}</div>}
        </div>
        {icon && (
          <div className="hidden h-9 w-9 shrink-0 items-center sm:flex justify-center rounded-[10px] bg-accent-muted text-accent-soft">
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}
