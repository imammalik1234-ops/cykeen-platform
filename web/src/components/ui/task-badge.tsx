import type { TaskPriority, TaskStatus } from '@/lib/api/client';
import { Flag } from 'lucide-react';
import { priorities, statuses } from '@/features/tasks/task-meta';

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={`status-badge status-${status}`}>
      <i aria-hidden="true" />
      {statuses.find((item) => item.value === status)?.label}
    </span>
  );
}
export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span className={`priority-badge priority-${priority}`}>
      <Flag size={11} aria-hidden="true" />
      {priorities.find((item) => item.value === priority)?.label}
    </span>
  );
}
