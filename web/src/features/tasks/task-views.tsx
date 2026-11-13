import { CalendarDays, Check, MessageSquare, MoveUpRight, MoreHorizontal } from 'lucide-react';
import type { Category, PublicUser, Task, TaskStatus } from '@/lib/api/client';
import { statuses, formatDate, initials } from './task-meta';
import { PriorityBadge, StatusBadge } from '@/components/ui/task-badge';
import { Tooltip } from '@/components/ui/tooltip';
import { useProject } from '@/features/projects/queries';

interface ViewProps {
  tasks: Task[];
  categories: Category[];
  team: PublicUser[];
  open: (id: number) => void;
  changeStatus: (id: number, value: TaskStatus) => void;
  pendingId?: number;
  readOnly?: boolean;
}
function QuickStatus({
  task,
  changeStatus,
  pendingId,
  readOnly,
}: Pick<ViewProps, 'changeStatus' | 'pendingId' | 'readOnly'> & { task: Task }) {
  const project = useProject(task.project_id || 0);
  if (task.project_id && (project.isError || !project.data || project.data.status === 'archived'))
    return <StatusBadge status={task.status} />;
  return (
    <select
      className={`quick-status status-${task.status}`}
      aria-label={`Status for ${task.title}`}
      value={task.status}
      disabled={readOnly || pendingId === task.id}
      onChange={(event) => changeStatus(task.id, event.target.value as TaskStatus)}
    >
      {statuses.map((status) => (
        <option value={status.value} key={status.value}>
          {status.label}
        </option>
      ))}
    </select>
  );
}
export function TaskList({
  tasks,
  categories,
  team,
  open,
  changeStatus,
  pendingId,
  readOnly,
}: ViewProps) {
  return (
    <div className="task-list-wrap">
      <div className="task-list-header" aria-hidden="true">
        <span>TASK</span>
        <span>PRIORITY</span>
        <span>STATUS</span>
        <span>DUE DATE</span>
        <span>ASSIGNEE</span>
        <span />
      </div>
      <ul className="work-list">
        {tasks.map((task) => {
          const member = team.find((user) => user.id === task.assignee_id);
          return (
            <li key={task.id} className={`work-row ${task.status === 'done' ? 'is-complete' : ''}`}>
              <button className="task-title-button" onClick={() => open(task.id)}>
                <span className={`task-check status-${task.status}`} aria-hidden="true">
                  {task.status === 'done' ? <Check size={11} /> : null}
                </span>
                <div>
                  <strong>{task.title}</strong>
                  <small>
                    {categories.find((category) => category.id === task.category_id)?.name ||
                      'Uncategorized'}
                    {task.is_demo && <span className="demo-tag">Demo</span>}
                  </small>
                </div>
              </button>
              <PriorityBadge priority={task.priority} />
              {readOnly ? (
                <StatusBadge status={task.status} />
              ) : (
                <QuickStatus task={task} changeStatus={changeStatus} pendingId={pendingId} />
              )}
              <span className={`task-date ${task.is_overdue ? 'is-overdue' : ''}`}>
                <CalendarDays size={13} />
                {task.due_date ? formatDate(task.due_date) : 'No deadline'}
                {task.is_overdue && <small>Overdue</small>}
              </span>
              <span className="task-assignee" title={member?.email}>
                {member ? (
                  <>
                    <span className="avatar">{initials(member.email)}</span>
                    <span>{member.email}</span>
                  </>
                ) : (
                  'Unassigned'
                )}
              </span>
              <Tooltip label="Open details and discussion">
                <button
                  className="task-open-button"
                  onClick={() => open(task.id)}
                  aria-label={`Open task: ${task.title}`}
                >
                  <MoveUpRight size={17} />
                </button>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
export function TaskBoard({ tasks, categories, team, open, changeStatus, pendingId }: ViewProps) {
  return (
    <div className="board-grid">
      {statuses.map((status) => {
        const group = tasks.filter((task) => task.status === status.value);
        return (
          <section
            key={status.value}
            className={`board-column column-${status.value}`}
            aria-label={status.label}
          >
            <header>
              <span className={`legend-dot status-dot-${status.value}`} />
              <h2>{status.label}</h2>
              <span className="column-count">{group.length}</span>
              <MoreHorizontal size={17} aria-hidden="true" />
            </header>
            <p className="column-caption">{status.short}</p>
            <ul>
              {group.map((task) => {
                const member = team.find((user) => user.id === task.assignee_id);
                return (
                  <li className={`board-card priority-edge-${task.priority}`} key={task.id}>
                    <div className="board-card-labels">
                      <PriorityBadge priority={task.priority} />
                      {task.is_demo && <span className="demo-tag">Demo</span>}
                    </div>
                    <button className="board-task-button" onClick={() => open(task.id)}>
                      <h3>{task.title}</h3>
                      {task.description && <p>{task.description}</p>}
                    </button>
                    <span className="category-label">
                      {categories.find((category) => category.id === task.category_id)?.name ||
                        'Uncategorized'}
                    </span>
                    {task.due_date && (
                      <span className={`task-date ${task.is_overdue ? 'is-overdue' : ''}`}>
                        <CalendarDays size={13} />
                        {formatDate(task.due_date)}
                        {task.is_overdue && <small>Overdue</small>}
                      </span>
                    )}
                    <footer>
                      <button
                        aria-label={`Discussion for ${task.title}`}
                        className="board-discussion"
                        onClick={() => open(task.id)}
                      >
                        <MessageSquare size={15} /> Discussion
                      </button>
                      {member && (
                        <span className="avatar" title={member.email} aria-label={member.email}>
                          {initials(member.email)}
                        </span>
                      )}
                    </footer>
                    <QuickStatus task={task} changeStatus={changeStatus} pendingId={pendingId} />
                  </li>
                );
              })}
            </ul>
            {!group.length && (
              <div className="column-empty">
                <StatusBadge status={status.value} />
                <p>A little room for what’s next.</p>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
