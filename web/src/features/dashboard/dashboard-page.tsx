import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  CircleDashed,
  Clock3,
  ListTodo,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { api } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, PageSkeleton, Skeleton } from '@/components/ui/feedback';
import { PriorityBadge } from '@/components/ui/task-badge';
import { formatDate } from '@/features/tasks/task-meta';
import { StatusChart, PriorityChart } from './charts';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';

export function DashboardPage() {
  const { workspace } = useWorkspace();
  const analytics = useQuery({
    queryKey: workspaceQueryKey(workspace, 'analytics'),
    queryFn: ({ signal }) => api.analytics(signal),
  });
  const tasks = useQuery({
    queryKey: workspaceQueryKey(workspace, 'tasks', 'overview'),
    queryFn: ({ signal }) => api.tasks({ limit: 100 }, signal),
  });
  const activity = useQueries({
    queries: (tasks.data?.slice(0, 3) || []).map((task) => ({
      queryKey: workspaceQueryKey(workspace, 'activity', task.id, 0),
      queryFn: ({ signal }: { signal: AbortSignal }) => api.activity(task.id, 0, signal),
    })),
  });
  const records = activity
    .flatMap((query, i) => (query.data || []).map((event) => ({ ...event, task: tasks.data?.[i] })))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 4);
  const deadlines = (tasks.data || [])
    .filter((task) => task.due_date && task.status !== 'done')
    .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
    .slice(0, 4);
  const data = analytics.data;
  return (
    <div className="dashboard page-enter">
      <div className="page-heading">
        <div>
          <h1>Workspace overview</h1>
          <p>Track progress, review deadlines and keep work moving.</p>
        </div>
        <Button asChild>
          <Link to="/tasks?new=1">
            <Plus /> New task
          </Link>
        </Button>
      </div>
      {analytics.isPending ? (
        <PageSkeleton />
      ) : analytics.isError ? (
        <ErrorState error={analytics.error} retry={() => void analytics.refetch()} />
      ) : (
        data && (
          <>
            <section className="kpi-strip" aria-label="All authorized task statistics">
              {[
                {
                  label: 'Total tasks',
                  value: data.total,
                  icon: ListTodo,
                  className: 'metric-blue',
                  note: 'All authorized tasks',
                },
                {
                  label: 'In progress',
                  value: data.by_status.in_progress || 0,
                  icon: CircleDashed,
                  className: 'metric-lime',
                  note: 'Active work',
                },
                {
                  label: 'Completed',
                  value: data.completed,
                  icon: CheckCheck,
                  className: 'metric-mint',
                  note: 'Finished tasks',
                },
                {
                  label: 'Overdue',
                  value: data.overdue,
                  icon: Clock3,
                  className: 'metric-coral',
                  note: data.overdue ? 'Needs attention' : 'No overdue tasks',
                },
              ].map(({ label, value, icon: Icon, className, note }) => (
                <article className={className} key={label}>
                  <div>
                    <span>{label}</span>
                    <Icon size={18} />
                  </div>
                  <strong>{value}</strong>
                  <p>{note}</p>
                </article>
              ))}
            </section>
            {data.demo_tasks > 0 && (
              <p className="demo-notice">
                <Sparkles size={15} /> Includes {data.demo_tasks} seeded demonstration tasks. They
                are labelled in your task views.
              </p>
            )}
          </>
        )
      )}
      <div className="overview-secondary">
        <section className="surface deadlines-panel">
          <header className="section-heading">
            <div>
              <h2>Upcoming deadlines</h2>
            </div>
            <Link to="/tasks" className="text-link">
              All tasks <ArrowUpRight size={15} />
            </Link>
          </header>
          {tasks.isPending ? (
            <PageSkeleton />
          ) : tasks.isError ? (
            <ErrorState error={tasks.error} retry={() => void tasks.refetch()} />
          ) : deadlines.length ? (
            <ul className="deadline-list">
              {deadlines.map((task) => (
                <li key={task.id}>
                  <Link to={`/tasks?task=${task.id}`}>
                    <span className={`deadline-day ${task.is_overdue ? 'is-overdue' : ''}`}>
                      {task.due_date ? formatDate(task.due_date) : ''}
                      <small>{task.is_overdue ? 'Overdue' : 'Due date'}</small>
                    </span>
                    <div>
                      <strong>{task.title}</strong>
                      <PriorityBadge priority={task.priority} />
                    </div>
                    <ArrowUpRight size={16} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="A little breathing room.">
              No open deadlines in your latest {tasks.data?.length || 0} tasks. Your next move is
              yours.
            </EmptyState>
          )}
          <p className="scope-note">Deadlines from your latest 100 tasks. UTC calendar dates.</p>
        </section>
        {data && !analytics.isError && !analytics.isPending && (
          <section className="surface progress-panel">
            <header className="section-heading">
              <div>
                <h2>Task status</h2>
              </div>
              <span className="mini-badge">All tasks</span>
            </header>
            <StatusChart data={data} />
            <p className="scope-note">Live totals across all work you can access.</p>
          </section>
        )}
        <section className="surface priorities-panel">
          <header className="section-heading">
            <div>
              <h2>Task priorities</h2>
            </div>
          </header>
          {tasks.isPending ? (
            <Skeleton className="my-8 h-40" />
          ) : tasks.isError ? (
            <ErrorState error={tasks.error} />
          ) : tasks.data?.length ? (
            <PriorityChart tasks={tasks.data} />
          ) : (
            <EmptyState title="Nothing to weigh up yet.">
              Your task priorities will find their place here.
            </EmptyState>
          )}
          <p className="scope-note">
            Distribution across the latest {tasks.data?.length || 0} tasks, including completed
            work.
          </p>
        </section>
      </div>
      <section className="surface activity-panel">
        <header className="section-heading">
          <div>
            <h2>Recent task activity</h2>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh overview"
            onClick={() => {
              void analytics.refetch();
              void tasks.refetch();
              activity.forEach((query) => void query.refetch());
            }}
          >
            <RefreshCw />
          </Button>
        </header>
        {activity.some((query) => query.isError) ? (
          <ErrorState
            error={new Error('Some task activity could not be loaded. Refresh to try again.')}
          />
        ) : records.length ? (
          <ol className="activity-timeline">
            {records.map((record) => (
              <li key={`${record.task?.id}-${record.id}`}>
                <span className={`timeline-dot event-${record.kind}`} />
                <div>
                  <p>{record.detail}</p>
                  <Link to={`/tasks?task=${record.task?.id}`}>
                    {record.task?.title} <ArrowRight size={12} />
                  </Link>
                  <small>
                    {record.actor_email} · {new Date(record.created_at).toLocaleString()}
                  </small>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="quiet-activity">
            <span className="timeline-dot" />
            <p>
              {activity.some((query) => query.isPending)
                ? 'Gathering the latest moves…'
                : 'A fresh page. Your task creation, assignment, and status changes will appear here.'}
            </p>
          </div>
        )}
        <p className="scope-note">
          Activity from the three newest tasks you can access; not a workspace-wide audit log.
        </p>
      </section>
    </div>
  );
}
