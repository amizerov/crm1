import type { ReactNode } from 'react';
import { getDeadlineIndicator } from '../taskDates';

interface DeadlineDateProps {
  date: string | Date;
  today: number;
  isCompleted: boolean;
  children: ReactNode;
}

export default function DeadlineDate({ date, today, isCompleted, children }: DeadlineDateProps) {
  const indicator = isCompleted ? null : getDeadlineIndicator(date, today);
  return (
    <span
      title={indicator?.label ?? 'Дедлайн'}
      className={`relative ${indicator?.overdue ? 'font-semibold text-red-700 dark:text-red-300' : ''}`}
    >
      {children}
      {indicator && (
        <>
          <span className="sr-only">. {indicator.label}</span>
          <span aria-hidden="true" className="absolute inset-x-0 -bottom-0.5 h-0.5 overflow-hidden rounded-full bg-slate-400/30">
            <span
              className={`block h-full rounded-full ${indicator.overdue ? 'bg-red-600 dark:bg-red-400' : 'bg-amber-600 dark:bg-amber-400'}`}
              style={{ width: `${indicator.percent}%` }}
            />
          </span>
        </>
      )}
    </span>
  );
}
