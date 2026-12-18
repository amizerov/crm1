'use client';

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { formatLongTaskDate, taskDateInput } from '../taskDates';

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' });
const dayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const control = 'rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-slate-500 dark:text-slate-300 dark:hover:bg-slate-700';

function addDays(date: Date, count: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + count, 12);
}

function addMonths(date: Date, count: number) {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + count + 1, 0).getDate();
  return new Date(date.getFullYear(), date.getMonth() + count, Math.min(date.getDate(), lastDay), 12);
}

interface TaskDatePickerProps {
  label: string;
  value: string;
  onChange: (day: string) => void;
}

export default function TaskDatePicker({ label, value, onChange }: TaskDatePickerProps) {
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focusDay = useRef(false);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => new Date());
  const today = taskDateInput(new Date());
  const focused = taskDateInput(cursor);
  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1, 12);
  const first = addDays(monthStart, -((monthStart.getDay() + 6) % 7));

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const box = panel.current.getBoundingClientRect();
    const below = anchor.bottom + 6;
    const top = below + box.height <= window.innerHeight - 8 ? below : anchor.top - box.height - 6;
    panel.current.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - box.width - 8))}px`;
    panel.current.style.top = `${Math.max(8, top)}px`;
    if (focusDay.current) {
      panel.current.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus({ preventScroll: true });
      focusDay.current = false;
    }
  }, [open, focused]);

  const close = () => {
    panel.current?.hidePopover();
    setOpen(false);
    trigger.current?.focus();
  };
  const choose = (day: string) => {
    onChange(day);
    close();
  };

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, date: Date) => {
    const weekDay = (date.getDay() + 6) % 7;
    const offsets: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekDay, End: 6 - weekDay,
    };
    const offset = offsets[event.key];
    if (offset === undefined && event.key !== 'PageUp' && event.key !== 'PageDown') return;
    event.preventDefault();
    focusDay.current = true;
    setCursor(offset === undefined
      ? addMonths(date, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1))
      : addDays(date, offset));
  };

  return (
    <>
      <button ref={trigger} type="button" aria-label={`${label}: ${value ? formatLongTaskDate(value) : 'выбрать дату'}`}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={titleId}
        className="flex min-h-8 w-full min-w-0 max-w-40 cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-left text-sm text-slate-900 shadow-xs transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        onClick={() => {
          if (open) { close(); return; }
          setCursor(value ? new Date(`${value}T12:00:00`) : new Date());
          focusDay.current = true;
          panel.current?.showPopover();
          setOpen(true);
        }}>
        <span className={value ? 'truncate tabular-nums' : 'truncate text-slate-500 dark:text-slate-400'}>
          {value ? formatLongTaskDate(value) : 'Выбрать дату'}
        </span>
        <svg className="size-4 shrink-0 text-slate-500 dark:text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18" />
        </svg>
      </button>
      <div ref={panel} id={titleId} role="dialog" aria-label={label} popover="auto"
        className="fixed inset-auto m-0 max-h-[calc(100dvh-16px)] w-72 max-w-[calc(100dvw-16px)] overflow-auto rounded-xl border border-slate-200 bg-white p-2.5 text-sm text-slate-900 shadow-xl dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
        onToggle={event => {
          if ((event.nativeEvent as ToggleEvent).newState === 'closed') setOpen(false);
        }}
        onKeyDown={event => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          close();
        }}>
        <div className="mb-1 flex items-center justify-between gap-2">
          <button type="button" aria-label="Предыдущий месяц" className={control} onClick={() => setCursor(addMonths(cursor, -1))}>‹</button>
          <span aria-live="polite" className="font-semibold capitalize">{monthFormat.format(cursor)}</span>
          <button type="button" aria-label="Следующий месяц" className={control} onClick={() => setCursor(addMonths(cursor, 1))}>›</button>
        </div>
        <table role="grid" aria-label="Дни месяца" className="w-full table-fixed text-center text-xs">
          <thead className="text-slate-500 dark:text-slate-400">
            <tr>{weekdays.map(day => <th key={day} scope="col" className="py-1 font-medium">{day}</th>)}</tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }, (_, week) => (
              <tr key={week}>
                {weekdays.map((day, column) => {
                  const date = addDays(first, week * 7 + column);
                  const iso = taskDateInput(date);
                  const selected = iso === value;
                  return (
                    <td key={day} aria-selected={selected}>
                      <button type="button" tabIndex={iso === focused ? 0 : -1} aria-label={dayFormat.format(date)}
                        aria-current={iso === today ? 'date' : undefined}
                        className={`m-0.5 size-8 max-w-full cursor-pointer rounded-lg tabular-nums focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-500 ${selected
                          ? 'bg-slate-700 font-semibold text-white dark:bg-slate-200 dark:text-slate-950'
                          : `hover:bg-slate-100 dark:hover:bg-slate-700 ${date.getMonth() !== cursor.getMonth() ? 'text-slate-500 dark:text-slate-400' : ''} ${iso === today ? 'font-bold ring-1 ring-inset ring-slate-400' : ''}`}`}
                        onKeyDown={event => navigate(event, date)} onClick={() => choose(iso)}>
                        {date.getDate()}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-1 flex justify-between border-t border-slate-200 pt-1.5 text-xs dark:border-slate-600">
          <button type="button" className={control} onClick={() => choose('')}>Очистить</button>
          <button type="button" className={control} onClick={() => choose(today)}>Сегодня</button>
        </div>
      </div>
    </>
  );
}
