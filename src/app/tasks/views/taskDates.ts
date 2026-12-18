export function formatShortTaskDate(value: string) {
  return parseTaskDate(value).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function parseTaskDate(value: string) {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
}

export function getCalendarDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

const deadlineLabels = ['Дедлайн сегодня', 'До дедлайна 1 день', 'До дедлайна 2 дня', 'До дедлайна 3 дня'];

export function getDeadlineIndicator(deadline: string, today: number) {
  const daysLeft = getCalendarDay(parseTaskDate(deadline)) - today;
  if (!Number.isFinite(daysLeft) || daysLeft > 3) return null;

  return {
    overdue: daysLeft < 0,
    label: daysLeft < 0 ? 'Дедлайн просрочен' : deadlineLabels[daysLeft],
    percent: (4 - Math.max(0, daysLeft)) * 25,
  };
}
