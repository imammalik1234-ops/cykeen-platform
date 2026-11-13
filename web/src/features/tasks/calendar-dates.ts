// Date-only task fields are Gregorian day keys, never local-midnight timestamps.
export type CalendarPeriod = 'month' | 'week';

export function parseDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || year > 9999) return null;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return dayKey(date) === value ? date : null;
}

export function dayKey(date: Date): string {
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function utcToday(): string {
  return dayKey(new Date());
}

export function dayLabel(value: string, options: Intl.DateTimeFormatOptions = {}): string {
  const date = parseDay(value);
  return date
    ? new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        ...options,
        timeZone: 'UTC',
      }).format(date)
    : value;
}

export function shiftDay(value: string, amount: number): string | null {
  const date = parseDay(value);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() + amount);
  const result = dayKey(date);
  return parseDay(result) ? result : null;
}

export function shiftPeriod(value: string, period: CalendarPeriod, amount: number): string | null {
  if (period === 'week') return shiftDay(value, amount * 7);
  const date = parseDay(value);
  if (!date) return null;
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + amount);
  const result = dayKey(date);
  return parseDay(result) ? result : null;
}

export function calendarDays(value: string, period: CalendarPeriod): string[] {
  const date = parseDay(value);
  if (!date) return [];
  if (period === 'month') date.setUTCDate(1);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return Array.from({ length: period === 'month' ? 42 : 7 }, (_, index) => {
    const cell = new Date(date);
    cell.setUTCDate(cell.getUTCDate() + index);
    return dayKey(cell);
  }).filter((key) => parseDay(key) !== null);
}

export function taskTiming(status: string, due: string | null | undefined, today: string) {
  if (status === 'done') return 'completed';
  if (!due) return 'unscheduled';
  return due < today ? 'overdue' : due === today ? 'today' : 'upcoming';
}
