import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Plus, FolderKanban } from 'lucide-react';
import { api } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { ProjectForm } from './project-form';
import { useTaskDirectory } from '@/features/tasks/queries';
import { useRefreshProjects } from './queries';

export function ProjectsPage() {
  const { workspace } = useWorkspace();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const refresh = useRefreshProjects();
  const { team } = useTaskDirectory();
  const projects = useInfiniteQuery({
    queryKey: workspaceQueryKey(workspace, 'projects'),
    queryFn: ({ pageParam, signal }) => api.projects(pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === 100 ? pages.length * 100 : undefined),
  });
  const loaded = projects.data?.pages.flat() || [];
  const shown = loaded.filter(
    (p) =>
      (status === 'all' || p.status === status) &&
      `${p.name} ${p.description}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  return (
    <div className="projects-page page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORK, WITH A SHARED PURPOSE</p>
          <h1>
            Projects<span>.</span>
          </h1>
          <p>A space for the people, plans and tasks that belong together.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus /> New project
        </Button>
      </div>
      <section className="work-surface project-section">
        <div className="project-filters">
          <label>
            Search loaded projects
            <Input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={200} />
          </label>
          <label>
            Project status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All projects</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </div>
        <p className="field-hint">
          Search and status filter apply to loaded projects. Load more to search further.
        </p>
        {projects.isPending ? (
          <PageSkeleton />
        ) : projects.isError ? (
          <ErrorState error={projects.error} retry={() => void projects.refetch()} />
        ) : shown.length ? (
          <ul className="project-grid">
            {shown.map((p) => (
              <li key={p.id} className="project-card">
                <FolderKanban size={24} />
                <span className="project-chip">{p.status}</span>
                <h2>
                  <Link to={`/projects/${p.id}`}>{p.name}</Link>
                </h2>
                <p>{p.description || 'No description yet.'}</p>
                <dl>
                  <dt>Owner</dt>
                  <dd>
                    {team.data?.find((u) => u.id === p.owner_user_id)?.email ||
                      `User #${p.owner_user_id}`}
                  </dd>
                  <dt>Visibility</dt>
                  <dd>{p.access_mode === 'workspace' ? 'Workspace' : 'Restricted'}</dd>
                </dl>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={loaded.length ? 'No loaded projects match.' : 'Start something together.'}
          >
            {loaded.length
              ? 'Try another search or status, or load more projects.'
              : 'Create a project to bring your team’s work into focus.'}
          </EmptyState>
        )}
        {projects.hasNextPage && (
          <Button
            variant="outline"
            disabled={projects.isFetchingNextPage}
            onClick={() => void projects.fetchNextPage()}
          >
            Load more projects
          </Button>
        )}
      </section>
      <Modal
        title="Create a project"
        description="Choose a name, add context and decide who can access it."
        open={creating}
        onOpenChange={setCreating}
      >
        <ProjectForm
          onCancel={() => setCreating(false)}
          submit={async (body) => {
            const project = await api.createProject(body);
            await refresh();
            navigate(`/projects/${project.id}`);
          }}
        />
      </Modal>
    </div>
  );
}
