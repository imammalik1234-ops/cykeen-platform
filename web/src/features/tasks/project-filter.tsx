import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/feedback';

export function ProjectFilter({
  value,
  update,
}: {
  value: string;
  update: (value: string) => void;
}) {
  const { workspace } = useWorkspace();
  const projects = useInfiniteQuery({
    queryKey: workspaceQueryKey(workspace, 'projects'),
    queryFn: ({ pageParam, signal }) => api.projects(pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === 100 ? pages.length * 100 : undefined),
  });
  const choices = projects.data?.pages.flat() || [];
  return (
    <>
      <select
        aria-label="Filter project"
        value={value}
        onChange={(event) => update(event.target.value)}
      >
        <option value="">All accessible work</option>
        <option value="workspace">Workspace-level only</option>
        {value && value !== 'workspace' && !choices.some((p) => String(p.id) === value) && (
          <option value={value}>Project #{value}</option>
        )}
        {choices.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
            {project.status === 'archived' ? ' (archived)' : ''}
          </option>
        ))}
      </select>
      {projects.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          disabled={projects.isFetchingNextPage}
          onClick={() => void projects.fetchNextPage()}
        >
          Load more project filters
        </Button>
      )}
      {projects.isError && (
        <ErrorState error={projects.error} retry={() => void projects.refetch()} />
      )}
    </>
  );
}
