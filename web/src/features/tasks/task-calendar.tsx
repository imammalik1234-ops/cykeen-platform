import { useRef, useState, useEffect, useId, type KeyboardEvent } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Plus } from 'lucide-react';
import { api, type Task, type TaskFilters } from '@/lib/api/client';
import { loadCalendarTasks } from './calendar-query';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { useProject } from '@/features/projects/queries';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { PriorityBadge, StatusBadge } from '@/components/ui/task-badge';
import {
  calendarDays,
  dayLabel,
  parseDay,
  shiftDay,
  shiftPeriod,
  taskTiming,
  utcToday,
  type CalendarPeriod,
} from './calendar-dates';

function CalendarCard({
  task,
  today,
  open,
  readOnly,
}: {
  task: Task;
  today: string;
  open: (id: number) => void;
  readOnly: boolean;
}) {
  const project = useProject(task.project_id || 0);
  if (task.project_id && project.isError) return null;
  const timing = taskTiming(task.status, task.due_date, today);
  return (
    <li className={`calendar-card calendar-${timing}`} data-task-id={task.id}>
      <button
        className="calendar-task-title"
        onClick={() => open(task.id)}
        aria-label={`Open task: ${task.title}`}
      >
        {task.title}
      </button>
      <div className="calendar-badges">
        <StatusBadge status={task.status} />
        <PriorityBadge priority={task.priority} />
      </div>
      <small className="calendar-project">
        {task.project_id ? project.data?.name || `Project #${task.project_id}` : 'Workspace task'}
      </small>
      {timing !== 'completed' && (
        <small className="calendar-timing">
          {
            {
              overdue: 'Overdue',
              today: 'Due today',
              upcoming: 'Upcoming',
              unscheduled: 'Unscheduled',
            }[timing]
          }
        </small>
      )}
      {(readOnly || project.data?.status === 'archived') && <small>Archived · view only</small>}
    </li>
  );
}

export function TaskCalendar({
  filters,
  params,
  update,
  open,
  create,
  readOnly,
  projectId,
}: {
  filters: TaskFilters;
  params: URLSearchParams;
  update: (name: string, value: string) => void;
  open: (id: number) => void;
  create: (day: string) => void;
  readOnly: boolean;
  projectId?: number;
}) {
  const { workspace } = useWorkspace();
  const today = utcToday();
  const anchor = parseDay(params.get('date') || '') ? params.get('date')! : today;
  const period: CalendarPeriod = params.get('period') === 'week' ? 'week' : 'month';
  const days = calendarDays(anchor, period);
  const [focused, setFocused] = useState(anchor);
  const focusRequest = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const calendarHint = useId();
  useEffect(() => {
    const container = root.current?.querySelector<HTMLElement>('.calendar-scroll');
    const date = container?.querySelector<HTMLElement>(`[data-calendar-day="${anchor}"]`);
    if (container && date && container.scrollHeight > container.clientHeight) {
      container.scrollTop +=
        date.getBoundingClientRect().top - container.getBoundingClientRect().top;
    }
  }, [anchor, period]);
  const visibleFrom = days[0];
  const visibleTo = days[days.length - 1];
  const from = filters.due_from && filters.due_from > visibleFrom ? filters.due_from : visibleFrom;
  const to = filters.due_to && filters.due_to < visibleTo ? filters.due_to : visibleTo;
  const scheduledFilters = { ...filters, due_from: from, due_to: to };
  const key = (...parts: unknown[]) =>
    projectId
      ? workspaceQueryKey(workspace, 'project', projectId, 'tasks', ...parts)
      : workspaceQueryKey(workspace, 'tasks', ...parts);
  const scheduled = useQuery({
    queryKey: key('calendar', scheduledFilters),
    queryFn: ({ signal }) => loadCalendarTasks(scheduledFilters, signal),
    enabled: from <= to,
  });
  const undatedFilters: TaskFilters = {
    ...filters,
    due_from: undefined,
    due_to: undefined,
    undated: true,
  };
  const undated = useInfiniteQuery({
    queryKey: key('undated', undatedFilters),
    queryFn: ({ pageParam, signal }) =>
      api.tasks({ ...undatedFilters, limit: 100, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === 100 ? pages.length * 100 : undefined),
  });
  const previous = shiftPeriod(anchor, period, -1);
  const next = shiftPeriod(anchor, period, 1);
  const focusDay = days.includes(focused) ? focused : days.includes(anchor) ? anchor : days[0];
  useEffect(() => {
    if (focusRequest.current && days.includes(focusRequest.current)) {
      root.current
        ?.querySelector<HTMLButtonElement>(`[data-calendar-day="${focusRequest.current}"]`)
        ?.focus();
      focusRequest.current = null;
    }
  }, [anchor, period, focused, days]);
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const index = (parseDay(day)!.getUTCDay() + 6) % 7;
    const amounts: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -index,
      End: 6 - index,
    };
    if (!(event.key in amounts)) return;
    const target = shiftDay(day, amounts[event.key]);
    if (!target) return;
    event.preventDefault();
    focusRequest.current = target;
    setFocused(target);
    if (!days.includes(target)) update('date', target);
  }
  const grouped = new Map<string, Task[]>();
  if (!scheduled.isError && from <= to)
    for (const task of scheduled.data || []) {
      if (task.due_date) grouped.set(task.due_date, [...(grouped.get(task.due_date) || []), task]);
    }
  return (
    <div className="task-calendar" ref={root}>
      <div className="calendar-navigation">
        <div>
          <h2 aria-live="polite">
            {period === 'month'
              ? dayLabel(anchor, { day: undefined })
              : `${dayLabel(visibleFrom)} – ${dayLabel(visibleTo)}`}
          </h2>
          <p>
            Due dates use calendar days. Overdue and Today follow UTC. Open a task to edit its due
            date.
          </p>
        </div>
        <div className="calendar-controls">
          <Button
            variant="outline"
            size="icon"
            aria-label={`Previous ${period}`}
            disabled={!previous}
            onClick={() => previous && update('date', previous)}
          >
            <ArrowLeft />
          </Button>
          <Button variant="outline" onClick={() => update('date', today)}>
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={`Next ${period}`}
            disabled={!next}
            onClick={() => next && update('date', next)}
          >
            <ArrowRight />
          </Button>
          <div className="calendar-period">
            <Button
              variant={period === 'month' ? 'default' : 'outline'}
              aria-pressed={period === 'month'}
              onClick={() => update('period', 'month')}
            >
              Month
            </Button>
            <Button
              variant={period === 'week' ? 'default' : 'outline'}
              aria-pressed={period === 'week'}
              onClick={() => update('period', 'week')}
            >
              Week
            </Button>
          </div>
          <label className="calendar-jump">
            Go to date
            <input
              type="date"
              min="0001-01-01"
              max="9999-12-31"
              value={anchor}
              onChange={(event) => {
                if (parseDay(event.target.value)) update('date', event.target.value);
              }}
            />
          </label>
        </div>
      </div>
      {from <= to && scheduled.isError && (
        <ErrorState error={scheduled.error} retry={() => void scheduled.refetch()} />
      )}
      {from <= to && scheduled.isPending && (
        <p role="status" className="calendar-loading">
          Loading scheduled tasks…
        </p>
      )}
      {from > to && (
        <p role="status" className="calendar-empty">
          This period is outside your due-date filters. Navigate to the filtered dates or clear the
          range.
        </p>
      )}
      {from <= to && scheduled.isSuccess && !scheduled.data.length && (
        <p role="status" className="calendar-empty">
          No scheduled tasks in this period match your filters.
        </p>
      )}
      <p className="calendar-scroll-hint" id={calendarHint}>
        Scroll through dates. Use arrow keys on a date to move by day or week.
      </p>
      <div
        className="calendar-scroll"
        role="region"
        aria-label="Scheduled tasks"
        aria-describedby={calendarHint}
        tabIndex={0}
      >
        <div
          className="calendar-grid"
          role="grid"
          aria-label={`${period === 'month' ? 'Monthly' : 'Weekly'} task calendar`}
        >
          <div className="calendar-weekdays" role="row">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
              <div role="columnheader" key={day}>
                {day}
              </div>
            ))}
          </div>
          {Array.from({ length: Math.ceil(days.length / 7) }, (_, row) => (
            <div className="calendar-row" role="row" key={row}>
              {days.slice(row * 7, row * 7 + 7).map((day) => (
                <section
                  role="gridcell"
                  aria-label={dayLabel(day)}
                  key={day}
                  className={`calendar-day ${day.slice(0, 7) !== anchor.slice(0, 7) ? 'outside-month' : ''} ${day === today ? 'is-today' : ''}`}
                >
                  <header>
                    <button
                      data-calendar-day={day}
                      tabIndex={day === focusDay ? 0 : -1}
                      aria-label={dayLabel(day, { weekday: 'long' })}
                      aria-current={day === today ? 'date' : undefined}
                      onFocus={() => setFocused(day)}
                      onKeyDown={(event) => keyboard(event, day)}
                    >
                      <span className="calendar-day-number">{Number(day.slice(-2))}</span>
                      <span className="calendar-agenda-date">
                        {dayLabel(day, { weekday: 'short', year: undefined })}
                      </span>
                    </button>
                    {!readOnly && (
                      <button
                        className="calendar-add"
                        aria-label={`New task on ${day}`}
                        onClick={() => create(day)}
                      >
                        <Plus size={14} />
                      </button>
                    )}
                  </header>
                  <ul>
                    {(grouped.get(day) || []).map((task) => (
                      <CalendarCard
                        key={task.id}
                        task={task}
                        today={today}
                        open={open}
                        readOnly={readOnly}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}
        </div>
      </div>
      <section className="calendar-unscheduled" aria-label="Tasks without due dates">
        <h2>Unscheduled tasks</h2>
        <p>Matches your other filters. Due-date range filters apply only to scheduled tasks.</p>
        {undated.isPending ? (
          <PageSkeleton />
        ) : undated.isError ? (
          <ErrorState error={undated.error} retry={() => void undated.refetch()} />
        ) : undated.data.pages.flat().length ? (
          <ul className="calendar-unscheduled-list">
            {undated.data.pages.flat().map((task) => (
              <CalendarCard
                key={task.id}
                task={task}
                today={today}
                open={open}
                readOnly={readOnly}
              />
            ))}
          </ul>
        ) : (
          <EmptyState title="Everything has its day.">
            No unscheduled tasks match these filters.
          </EmptyState>
        )}
        {undated.hasNextPage && (
          <Button
            variant="outline"
            disabled={undated.isFetchingNextPage}
            onClick={() => void undated.fetchNextPage()}
          >
            Load more unscheduled tasks
          </Button>
        )}
      </section>
    </div>
  );
}
