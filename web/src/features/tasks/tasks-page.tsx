import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Plus, X } from 'lucide-react';
import {
  api,
  type Project,
  type TaskFilters,
  type TaskPriority,
  type TaskStatus,
} from '@/lib/api/client';
import { useTaskDirectory, useRefreshWork } from './queries';
import { priorities, statuses } from './task-meta';
import { TaskBoard, TaskList } from './task-views';
import { TaskEditor } from './task-editor';
import { TaskToolbar } from './task-toolbar';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';

export function TasksPage({ board = false, project }: { board?: boolean; project?: Project }) {
  const { workspace } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [notice, setNotice] = useState('');
  const directory = useTaskDirectory();
  const refresh = useRefreshWork();
  const pageValue = Number(params.get('page') || 1);
  const page = Number.isSafeInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const filters: TaskFilters = {
    ...(project ? { project_id: project.id } : {}),
    limit: 100,
    offset: (page - 1) * 100,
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
    overdue: params.get('overdue') === 'true',
  };
  const tasks = useQuery({
    queryKey: project
      ? workspaceQueryKey(workspace, 'project', project.id, 'tasks', filters)
      : workspaceQueryKey(workspace, 'tasks', filters),
    queryFn: ({ signal }) => api.tasks(filters, signal),
  });
  const id = Number(params.get('task'));
  const selected = useQuery({
    queryKey: workspaceQueryKey(workspace, 'task', id),
    queryFn: ({ signal }) => api.task(id, signal),
    enabled: Number.isSafeInteger(id) && id > 0,
  });
  const readOnly = project?.status === 'archived';
  const showEditor = (!readOnly && params.has('new')) || (Number.isSafeInteger(id) && id > 0);
  const clear = () => setParams(project ? { tab: 'tasks' } : {});
  function update(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setParams(next);
  }
  function close() {
    const next = new URLSearchParams(params);
    next.delete('new');
    next.delete('task');
    setParams(next, { replace: true });
  }
  function open(taskId?: number) {
    const next = new URLSearchParams(params);
    next.delete('new');
    next.delete('task');
    next.set(taskId ? 'task' : 'new', taskId ? String(taskId) : '1');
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
    !!filters.overdue;
  const directoryError = directory.categories.error || directory.team.error;
  return (
    <div className="tasks-page page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MAKE THE IMPORTANT THINGS HAPPEN</p>
          <h1>
            {project ? 'Project tasks' : board ? 'Find your flow' : 'A little focus goes far'}
            <span>.</span>
          </h1>
          <p>
            {board
              ? 'A clear view of what’s moving. One step at a time.'
              : 'Your ideas, priorities, and next small wins. All in one place.'}
          </p>
        </div>
        {!readOnly && (
          <Button onClick={() => open()}>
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
          board={board}
          projectPath={project ? `/projects/${project.id}` : undefined}
          params={params}
          filters={filters}
          categories={directory.categories.data || []}
          team={directory.team.data || []}
          active={active}
          update={update}
          clear={clear}
        />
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
            title={active ? 'A clearer search starts here.' : 'Big things start with a small task.'}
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
        {!params.has('new') && selected.isPending ? (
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
            project={project}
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
