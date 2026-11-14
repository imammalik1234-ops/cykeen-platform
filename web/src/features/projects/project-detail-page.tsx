import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { useTaskDirectory } from '@/features/tasks/queries';
import { TasksPage } from '@/features/tasks/tasks-page';
import { ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { projectPermissions, useProject, useProjectMembers } from './queries';
import { ProjectActivity, ProjectMembers, ProjectSettings } from './project-panels';
import { ProjectAI } from '@/features/ai/project-ai';

function ProjectOverview({ id }: { id: number }) {
  const { workspace } = useWorkspace();
  const members = useProjectMembers(id);
  const tasks = useQuery({
    queryKey: workspaceQueryKey(workspace, 'project', id, 'summary'),
    queryFn: ({ signal }) => api.tasks({ project_id: id, limit: 100 }, signal),
  });
  const completed = tasks.data?.filter((t) => t.status === 'done').length || 0;
  return (
    <section className="work-surface project-section">
      <h2>Project overview</h2>
      {members.isError ? (
        <ErrorState error={members.error} />
      ) : (
        <p>{members.data?.length ?? 'Loading'} explicit project members</p>
      )}
      {tasks.isPending ? (
        <PageSkeleton />
      ) : tasks.isError ? (
        <ErrorState error={tasks.error} retry={() => void tasks.refetch()} />
      ) : (
        <>
          <p>
            Task progress · latest {tasks.data.length} tasks (up to 100). These are page-limited
            statistics.
          </p>
          <div className="project-stats">
            <div>
              <strong>{tasks.data.length}</strong>
              <span>Tasks loaded</span>
            </div>
            <div>
              <strong>{completed}</strong>
              <span>Completed</span>
            </div>
            <div>
              <strong>{tasks.data.filter((t) => t.is_overdue).length}</strong>
              <span>Overdue</span>
            </div>
          </div>
          <label className="project-progress">
            Loaded-task completion:{' '}
            {tasks.data.length ? Math.round((completed / tasks.data.length) * 100) : 0}%
            <progress
              aria-label="Loaded-task completion"
              max={tasks.data.length || 1}
              value={completed}
            />
          </label>
        </>
      )}
    </section>
  );
}

export function ProjectDetailPage() {
  const { projectId } = useParams();
  const { workspace } = useWorkspace();
  const id = Number(projectId);
  const project = useProject(id);
  const { team } = useTaskDirectory();
  const [params, setParams] = useSearchParams();
  if (!Number.isSafeInteger(id) || id < 1)
    return <ErrorState error={new Error('Project not found.')} />;
  if (project.isError)
    return <ErrorState error={project.error} retry={() => void project.refetch()} />;
  if (project.isPending) return <PageSkeleton />;
  const p = project.data;
  const permissions = projectPermissions(p, workspace);
  const tabs = [
    'overview',
    'tasks',
    'members',
    'activity',
    'ai',
    ...(permissions.settings ? ['settings'] : []),
  ];
  const tab = tabs.includes(params.get('tab') || '') ? params.get('tab')! : 'overview';
  return (
    <div className="projects-page page-enter" key={`${workspace?.id}:${id}`}>
      <Link className="project-back" to="/projects">
        ← All projects
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {p.access_mode === 'restricted' ? 'RESTRICTED PROJECT' : 'WORKSPACE PROJECT'}
          </p>
          <h1>{p.name}</h1>
          <p className="project-description">{p.description || 'No description yet.'}</p>
          <p>
            Owner:{' '}
            {team.data?.find((u) => u.id === p.owner_user_id)?.email || `User #${p.owner_user_id}`}{' '}
            · Your role: {p.effective_role}
          </p>
        </div>
        <span className="project-chip">{p.status}</span>
      </div>
      {!permissions.active && (
        <p role="status" className="work-notice">
          Archived project. Tasks and history are readable; ordinary work is read-only.
        </p>
      )}
      <nav className="project-tabs" aria-label="Project sections">
        {tabs.map((section) => (
          <button
            key={section}
            aria-current={tab === section ? 'page' : undefined}
            onClick={() => setParams({ tab: section })}
          >
            {section}
          </button>
        ))}
      </nav>
      {tab === 'overview' && <ProjectOverview id={id} />}
      {tab === 'tasks' && <TasksPage project={p} />}
      {tab === 'members' && <ProjectMembers project={p} />}
      {tab === 'activity' && <ProjectActivity project={p} />}
      {tab === 'ai' && <ProjectAI key={`${workspace?.id}:${id}`} project={p} />}
      {tab === 'settings' && <ProjectSettings project={p} />}
    </div>
  );
}
