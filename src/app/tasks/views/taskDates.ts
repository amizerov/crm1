export function formatShortTaskDate(value: string | Date) {
  return parseTaskDate(value).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function formatLongTaskDate(value: string | Date) {
  return parseTaskDate(value).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function taskDateInput(value?: string | Date | null) {
  if (!value) return '';
  const date = parseTaskDate(value);
  if (!Number.isFinite(date.getTime())) return '';
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

export function taskDateForSave(value: string, initialDay: string, previous?: string | Date | null, endOfDay = false) {
  if (value === initialDay) {
    if (!previous) return undefined;
    const date = parseTaskDate(previous);
    return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
  }
  if (!value) return undefined;
  return new Date(`${value}T${endOfDay ? '23:59:59' : '00:00:00'}`).toISOString();
}

function parseTaskDate(value: string | Date) {
  if (value instanceof Date) return value;
  const normalized = value.trim().replace(' ', 'T');
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(normalized) ? `${normalized}T00:00:00` : normalized);
}

export function getCalendarDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

const deadlineLabels = ['Дедлайн сегодня', 'До дедлайна 1 день', 'До дедлайна 2 дня', 'До дедлайна 3 дня'];

export function getDeadlineIndicator(deadline: string | Date, today: number) {
  const daysLeft = getCalendarDay(parseTaskDate(deadline)) - today;
  if (!Number.isFinite(daysLeft) || daysLeft > 3) return null;

  return {
    overdue: daysLeft < 0,
    label: daysLeft < 0 ? 'Дедлайн просрочен' : deadlineLabels[daysLeft],
    percent: (4 - Math.max(0, daysLeft)) * 25,
  };
}
