import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { Project, Workspace } from '@/lib/api/client';
import { projectSections } from './project-sections';

export function ProjectNavigation({
  project,
  workspace,
  section,
}: {
  project: Project;
  workspace: Workspace | null;
  section: string;
}) {
  return (
    <div className="project-navigation">
      <Link className="project-back" to="/projects">
        <ArrowLeft size={16} aria-hidden="true" />
        All projects
      </Link>
      <nav className="project-tabs" aria-label="Project sections">
        {projectSections(project, workspace).map(({ id, label }) => (
          <Link key={id} to={`?tab=${id}`} aria-current={section === id ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
