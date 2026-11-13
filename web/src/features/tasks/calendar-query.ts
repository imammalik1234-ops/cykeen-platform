import { api, type Task, type TaskFilters } from '@/lib/api/client';

export async function loadCalendarTasks(
  filters: TaskFilters,
  signal?: AbortSignal,
): Promise<Task[]> {
  const rows = new Map<number, Task>();
  for (let offset = 0; ; offset += 100) {
    signal?.throwIfAborted();
    const page = await api.tasks({ ...filters, limit: 100, offset }, signal);
    const previous = rows.size;
    for (const task of page) rows.set(task.id, task);
    if (page.length < 100) return [...rows.values()];
    if (rows.size === previous)
      throw new Error('Task results changed while loading. Refresh the calendar.');
  }
}
