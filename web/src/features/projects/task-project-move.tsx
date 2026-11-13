import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api, type Task } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/feedback';
import { projectPermissions } from './queries';
import { ConfirmAction } from './confirm-action';

export function TaskProjectMove({
  task,
  disabled,
  onMoved,
}: {
  task: Task;
  disabled: boolean;
  onMoved: () => Promise<void>;
}) {
  const { workspace } = useWorkspace();
  const [target, setTarget] = useState('');
  const projects = useInfiniteQuery({
    queryKey: workspaceQueryKey(workspace, 'projects'),
    queryFn: ({ pageParam, signal }) => api.projects(pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === 100 ? pages.length * 100 : undefined),
  });
  const destinations = (projects.data?.pages.flat() || []).filter(
    (p) =>
      p.id !== task.project_id && projectPermissions(p, workspace).manage && p.status === 'active',
  );
  return (
    <section className="project-move">
      <h3>Move task</h3>
      <p>
        Keep this task, comments and history together. Once project-linked, a task can never be
        permanently deleted, even after detachment.
      </p>
      <label htmlFor="move-destination">Destination</label>
      <select
        id="move-destination"
        value={target}
        disabled={disabled || projects.isPending || projects.isError}
        onChange={(e) => setTarget(e.target.value)}
      >
        <option value="">Choose a destination</option>
        {task.project_id != null && <option value="workspace">Workspace level (detach)</option>}
        {destinations.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {projects.isError && (
        <ErrorState error={projects.error} retry={() => void projects.refetch()} />
      )}
      {projects.hasNextPage && (
        <Button
          variant="ghost"
          disabled={projects.isFetchingNextPage}
          onClick={() => void projects.fetchNextPage()}
        >
          Load more destinations
        </Button>
      )}
      <ConfirmAction
        label={target === 'workspace' ? 'Detach task' : 'Move task'}
        disabled={!target || disabled || projects.isError}
        description="Change this task’s project association? The server checks both projects and existing owner/assignee eligibility. Ownership, assignment and history are preserved."
        action={async () => {
          await api.moveTask(task.id, target === 'workspace' ? null : Number(target));
          await onMoved();
        }}
      />
    </section>
  );
}
