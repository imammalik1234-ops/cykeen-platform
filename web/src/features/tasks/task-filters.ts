import type { Project, TaskFilters, TaskPriority, TaskStatus } from '@/lib/api/client';
import { priorities, statuses } from './task-meta';
import { parseDay } from './calendar-dates';

export type TaskView = 'list' | 'board' | 'calendar';

export function readTaskFilters(
  params: URLSearchParams,
  project?: Project,
): { filters: TaskFilters; error: string | null } {
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const error =
    (from && !parseDay(from)) || (to && !parseDay(to))
      ? 'Choose valid due dates.'
      : from && to && from > to
        ? 'Due-date start must be on or before the end.'
        : null;
  return {
    error,
    filters: {
      ...(project
        ? { project_id: project.id }
        : params.get('project') === 'workspace'
          ? { workspace_only: true }
          : /^[1-9]\d*$/.test(params.get('project') || '')
            ? { project_id: Number(params.get('project')) }
            : {}),
      q: (params.get('q') || '').slice(0, 200),
      ...(statuses.some((s) => s.value === params.get('status'))
        ? { status: params.get('status') as TaskStatus }
        : {}),
      ...(priorities.some((p) => p.value === params.get('priority'))
        ? { priority: params.get('priority') as TaskPriority }
        : {}),
      ...(params.get('category') === 'uncategorized'
        ? { uncategorized: true }
        : /^[1-9]\d*$/.test(params.get('category') || '')
          ? { category_id: Number(params.get('category')) }
          : {}),
      ...(params.get('assignee') === 'unassigned' ||
      /^[1-9]\d{0,9}$/.test(params.get('assignee') || '')
        ? { assignee_id: params.get('assignee') || undefined }
        : {}),
      ...(from && parseDay(from) ? { due_from: from } : {}),
      ...(to && parseDay(to) ? { due_to: to } : {}),
      overdue: params.get('overdue') === 'true',
    },
  };
}

export function taskViewUrl(view: TaskView, params: URLSearchParams, projectPath?: string) {
  const next = new URLSearchParams(params);
  for (const key of ['page', 'task', 'new', 'new_due']) next.delete(key);
  if (projectPath) {
    next.set('tab', 'tasks');
    next.set('view', view);
  } else next.delete('view');
  const path = projectPath || (view === 'list' ? '/tasks' : `/${view}`);
  return `${path}?${next}`;
}
