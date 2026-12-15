import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, matchPath, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { api } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { projectSections } from '@/features/projects/project-sections';
import { pageContext } from './navigation';

function ProjectLocation({ id }: { id: number }) {
  const { workspace } = useWorkspace();
  const location = useLocation();
  // Share the existing tenant-scoped detail cache; the page retains access refresh policy.
  const project = useQuery({
    queryKey: workspaceQueryKey(workspace, 'project', id),
    queryFn: ({ signal }) => api.project(id, signal),
    enabled: !!workspace && Number.isSafeInteger(id) && id > 0,
  });
  const visible = !project.isError ? project.data : undefined;
  const sections = visible ? projectSections(visible, workspace) : [];
  const requested = new URLSearchParams(location.search).get('tab');
  const section = sections.find((item) => item.id === requested) || sections[0];
  useEffect(() => {
    document.title = `${visible?.name || 'Project'}${section ? ` / ${section.label}` : ''} · ${workspace?.name || 'Workspace'} · CYKEEN`;
  }, [visible?.name, section, workspace?.name]);
  return (
    <ol className="location-breadcrumbs">
      <li>
        <Link to="/projects">Projects</Link>
      </li>
      <li className="location-project">
        <ChevronRight aria-hidden="true" size={14} />
        <span title={visible?.name}>{visible?.name || 'Project'}</span>
      </li>
      {section && (
        <li className="location-section">
          <ChevronRight aria-hidden="true" size={14} />
          <strong>{section.label}</strong>
        </li>
      )}
    </ol>
  );
}

export function LocationContext() {
  const { workspace } = useWorkspace();
  const { pathname } = useLocation();
  const match = matchPath('/projects/:projectId', pathname);
  useEffect(() => {
    if (!match)
      document.title = `${pageContext(pathname)} · ${workspace?.name || 'Workspace'} · CYKEEN`;
  }, [pathname, match, workspace?.name]);
  return (
    <nav aria-label="Current location">
      {match ? (
        <ProjectLocation id={Number(match.params.projectId)} />
      ) : (
        <strong>{pageContext(pathname)}</strong>
      )}
    </nav>
  );
}
