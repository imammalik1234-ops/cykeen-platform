import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Plus, X } from 'lucide-react';
import { api, type Project, type TaskFilters, type TaskStatus } from '@/lib/api/client';
import { useTaskDirectory, useRefreshWork } from './queries';
import { readTaskFilters } from './task-filters';
import { TaskCalendar } from './task-calendar';
import { parseDay } from './calendar-dates';
import { useProject } from '@/features/projects/queries';
import { TaskBoard, TaskList } from './task-views';
import { TaskEditor } from './task-editor';
import { TaskToolbar } from './task-toolbar';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';

export function TasksPage({
  board: boardRoute = false,
  calendar: calendarRoute = false,
  project,
}: {
  board?: boolean;
  calendar?: boolean;
  project?: Project;
}) {
  const { workspace } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [notice, setNotice] = useState('');
  const directory = useTaskDirectory();
  const refresh = useRefreshWork();
  const pageValue = Number(params.get('page') || 1);
  const page = Number.isSafeInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const calendar = calendarRoute || (!!project && params.get('view') === 'calendar');
  const board = boardRoute || (!!project && params.get('view') === 'board');
  const { filters: sharedFilters, error: filterError } = readTaskFilters(params, project);
  const filters: TaskFilters = { ...sharedFilters, limit: 100, offset: (page - 1) * 100 };
  const filteredProject = useProject(!project ? filters.project_id || 0 : 0);
  const creationProject = project || filteredProject.data;
  const tasks = useQuery({
    queryKey: project
      ? workspaceQueryKey(workspace, 'project', project.id, 'tasks', filters)
      : workspaceQueryKey(workspace, 'tasks', filters),
    queryFn: ({ signal }) => api.tasks(filters, signal),
    enabled: !calendar && !filterError,
  });
  const id = Number(params.get('task'));
  const selected = useQuery({
    queryKey: workspaceQueryKey(workspace, 'task', id),
    queryFn: ({ signal }) => api.task(id, signal),
    enabled: Number.isSafeInteger(id) && id > 0,
  });
  const readOnly = creationProject?.status === 'archived';
  const creationPending = !!filters.project_id && !creationProject;
  const showEditor = (!readOnly && params.has('new')) || (Number.isSafeInteger(id) && id > 0);
  const clear = () => {
    const next = new URLSearchParams(params);
    for (const key of [
      'q',
      'status',
      'priority',
      'category',
      'assignee',
      'overdue',
      'project',
      'from',
      'to',
      'page',
    ])
      next.delete(key);
    setParams(next);
  };
  function update(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setParams(next);
  }
  function close() {
    const next = new URLSearchParams(params);
    next.delete('new_due');
    next.delete('new');
    next.delete('task');
    setParams(next, { replace: true });
  }
  function open(taskId?: number, due?: string) {
    const next = new URLSearchParams(params);
    next.delete('new_due');
    next.delete('new');
    next.delete('task');
    next.set(taskId ? 'task' : 'new', taskId ? String(taskId) : '1');
    if (!taskId && due) next.set('new_due', due);
    setParams(next);
  }
  const statusChange = useMutation({
    mutationFn: ({ taskId, status }: { taskId: number; status: TaskStatus }) =>
      api.changeStatus(taskId, status),
    onSuccess: async () => {
      setNotice('Status updated. Keep that momentum.');
      await refresh();
    },
  });
  const active =
    !!filters.q ||
    !!filters.status ||
    !!filters.priority ||
    !!filters.category_id ||
    !!filters.uncategorized ||
    !!filters.assignee_id ||
    !!filters.overdue ||
    !!filters.due_from ||
    !!filters.due_to ||
    !!filterError ||
    (!project && (!!filters.project_id || !!filters.workspace_only));
  const directoryError = directory.categories.error || directory.team.error;
  return (
    <div className="tasks-page page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MAKE THE IMPORTANT THINGS HAPPEN</p>
          <h1>
            {project
              ? 'Project tasks'
              : calendar
                ? 'Make room for what matters'
                : board
                  ? 'Find your flow'
                  : 'A little focus goes far'}
            <span>.</span>
          </h1>
          <p>
            {board
              ? 'A clear view of what’s moving. One step at a time.'
              : 'Your ideas, priorities, and next small wins. All in one place.'}
          </p>
        </div>
        {!readOnly && (
          <Button disabled={creationPending} onClick={() => open()}>
            <Plus /> New task
          </Button>
        )}
      </div>
      {notice && (
        <div role="status" className="work-notice">
          <Check size={16} />
          {notice}
          <button aria-label="Dismiss notice" onClick={() => setNotice('')}>
            <X size={15} />
          </button>
        </div>
      )}
      {statusChange.isError && <ErrorState error={statusChange.error} />}
      {directoryError && (
        <ErrorState
          error={directoryError}
          retry={() => {
            void directory.categories.refetch();
            void directory.team.refetch();
          }}
        />
      )}
      <section className="work-surface">
        <TaskToolbar
          view={calendar ? 'calendar' : board ? 'board' : 'list'}
          projectPath={project ? `/projects/${project.id}` : undefined}
          params={params}
          filters={filters}
          categories={directory.categories.data || []}
          team={directory.team.data || []}
          active={active}
          update={update}
          clear={clear}
        />
        {filteredProject.isError && (
          <ErrorState error={filteredProject.error} retry={() => void filteredProject.refetch()} />
        )}
        {filterError ? (
          <p role="alert" className="field-error calendar-empty">
            {filterError}
          </p>
        ) : calendar ? (
          <TaskCalendar
            filters={sharedFilters}
            params={params}
            update={update}
            open={open}
            create={(day) => open(undefined, day)}
            readOnly={readOnly || creationPending}
            projectId={project?.id}
          />
        ) : (
          <>
            <div className="results-line">
              <span>
                {tasks.isFetching && !tasks.isPending ? (
                  <LoaderCircle size={12} className="animate-spin" />
                ) : (
                  <span className="live-dot" />
                )}
                {tasks.data?.length || 0} tasks on this page
                {board ? ' · Column counts apply to this page' : ''}
              </span>
              <span>Newest first</span>
            </div>
            {tasks.isPending ? (
              <PageSkeleton />
            ) : tasks.isError ? (
              <ErrorState error={tasks.error} retry={() => void tasks.refetch()} />
            ) : tasks.data.length ? (
              board ? (
                <TaskBoard
                  tasks={tasks.data}
                  categories={directory.categories.data || []}
                  team={directory.team.data || []}
                  open={open}
                  pendingId={statusChange.isPending ? statusChange.variables?.taskId : undefined}
                  changeStatus={(taskId, status) => statusChange.mutate({ taskId, status })}
                />
              ) : (
                <TaskList
                  readOnly={readOnly}
                  tasks={tasks.data}
                  categories={directory.categories.data || []}
                  team={directory.team.data || []}
                  open={open}
                  pendingId={statusChange.isPending ? statusChange.variables?.taskId : undefined}
                  changeStatus={(taskId, status) => statusChange.mutate({ taskId, status })}
                />
              )
            ) : (
              <EmptyState
                title={
                  active ? 'A clearer search starts here.' : 'Big things start with a small task.'
                }
                action={
                  (active || !readOnly) && (
                    <Button variant="outline" onClick={() => (active ? clear() : open())}>
                      {active ? 'Clear filters' : 'Create your first task'} <Plus />
                    </Button>
                  )
                }
              >
                {active
                  ? 'Nothing matches these filters. Try a different direction.'
                  : 'Capture an idea, set a priority, and make your next move.'}
              </EmptyState>
            )}
            <footer className="pagination">
              <span>Page {page} · Up to 100 tasks per page</span>
              <div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page === 1 || tasks.isFetching}
                  onClick={() => update('page', String(page - 1))}
                >
                  <ArrowLeft /> Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!tasks.data || tasks.data.length < 100 || tasks.isFetching}
                  onClick={() => update('page', String(page + 1))}
                >
                  Next <ArrowRight />
                </Button>
              </div>
            </footer>
          </>
        )}
      </section>
      <Modal
        title={params.has('new') ? 'Give your next idea some space.' : 'A little more clarity.'}
        description={
          params.has('new')
            ? 'Start small. Make it meaningful.'
            : 'The details, the conversation, the next step.'
        }
        open={showEditor}
        onOpenChange={(value) => {
          if (!value) close();
        }}
        wide
      >
        {params.has('new') && creationPending ? (
          filteredProject.isError ? (
            <ErrorState error={filteredProject.error} />
          ) : (
            <PageSkeleton />
          )
        ) : !params.has('new') && (selected.isPending || !selected.isFetchedAfterMount) ? (
          <PageSkeleton />
        ) : !params.has('new') && selected.isError ? (
          <ErrorState error={selected.error} retry={() => void selected.refetch()} />
        ) : directory.categories.isPending || directory.team.isPending ? (
          <PageSkeleton />
        ) : directoryError ? (
          <ErrorState error={directoryError} />
        ) : !params.has('new') && project && selected.data?.project_id !== project.id ? (
          <p role="alert">
            This task is no longer in this project. Close this dialog and refresh the list.
          </p>
        ) : (
          <TaskEditor
            key={params.has('new') ? 'new' : id}
            task={params.has('new') ? undefined : selected.data}
            project={params.has('new') ? creationProject : project}
            initialDueDate={
              parseDay(params.get('new_due') || '') ? params.get('new_due')! : undefined
            }
            categories={directory.categories.data || []}
            team={directory.team.data || []}
            onCancel={close}
            onSaved={async (message) => {
              setNotice(message);
              close();
              await refresh();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
export function BoardPage() {
  return <TasksPage board />;
}

export function CalendarPage() {
  return <TasksPage calendar />;
}
