import type { TaskPriority, TaskStatus } from '@/lib/api/client';

export const statuses: { value: TaskStatus; label: string; short: string; color: string }[] = [
  { value: 'todo', label: 'To do', short: 'Ready to start', color: 'var(--chart-todo)' },
  {
    value: 'in_progress',
    label: 'In progress',
    short: 'Moving forward',
    color: 'var(--chart-progress)',
  },
  {
    value: 'review',
    label: 'In review',
    short: 'A fresh perspective',
    color: 'var(--chart-review)',
  },
  { value: 'done', label: 'Completed', short: 'Made it happen', color: 'var(--chart-done)' },
];
export const priorities: { value: TaskPriority; label: string; color: string }[] = [
  { value: 'critical', label: 'Critical', color: 'var(--chart-critical)' },
  { value: 'high', label: 'High', color: 'var(--chart-high)' },
  { value: 'medium', label: 'Medium', color: 'var(--chart-progress)' },
  { value: 'low', label: 'Low', color: 'var(--chart-low)' },
];
export function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`));
}
export function initials(email: string) {
  return email.slice(0, 2).toUpperCase();
}
