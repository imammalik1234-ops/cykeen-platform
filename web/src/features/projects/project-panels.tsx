import { useState, type FormEvent } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api, type Project, type ProjectMember, type ProjectRole } from '@/lib/api/client';
import { useWorkspace } from '@/features/workspaces/workspace-context';
import { workspaceQueryKey } from '@/features/workspaces/workspace-query-key';
import { useTaskDirectory } from '@/features/tasks/queries';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui/feedback';
import {
  projectPermissions,
  useProjectMutation,
  useRefreshProjects,
  useProjectMembers,
} from './queries';
import { ProjectForm } from './project-form';
import { ConfirmAction } from './confirm-action';

export function ProjectMembers({ project }: { project: Project }) {
  const { workspace } = useWorkspace();
  const permissions = projectPermissions(project, workspace);
  const members = useProjectMembers(project.id);
  const { team } = useTaskDirectory();
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<ProjectRole>('member');
  const [notice, setNotice] = useState('');
  const refresh = useRefreshProjects();
  const add = useProjectMutation(async () => {
    await api.addProjectMember(project.id, Number(userId), permissions.settings ? role : 'member');
    setUserId('');
    setNotice('Project member added.');
  });
  const change = useProjectMutation(
    ({ member, role }: { member: ProjectMember; role: ProjectRole }) =>
      api.changeProjectRole(project.id, member.user_id, role),
  );
  function submit(event: FormEvent) {
    event.preventDefault();
    if (userId && !add.isPending) add.mutate(undefined);
  }
  if (members.isPending) return <PageSkeleton />;
  if (members.isError)
    return <ErrorState error={members.error} retry={() => void members.refetch()} />;
  const eligible = (team.data || []).filter((u) => !members.data.some((m) => m.user_id === u.id));
  return (
    <section className="work-surface project-section">
      <h2>Project members</h2>
      <p>
        Explicit members are listed here. Workspace-visible projects also allow ordinary workspace
        participation.
      </p>
      {notice && (
        <p role="status" className="work-notice">
          {notice}
        </p>
      )}
      <ul className="project-members">
        {members.data.map((member) => (
          <li key={member.user_id}>
            <div>
              <strong>{member.email}</strong>
              <small>{member.role === 'owner' ? 'Project owner' : member.role}</small>
            </div>
            <div className="project-actions">
              {permissions.settings && permissions.active && member.role !== 'owner' && (
                <label>
                  <span className="sr-only">Role for {member.email}</span>
                  <select
                    value={member.stored_role}
                    disabled={change.isPending}
                    onChange={(e) => change.mutate({ member, role: e.target.value as ProjectRole })}
                  >
                    <option value="member">Member</option>
                    <option value="manager">Manager</option>
                  </select>
                </label>
              )}
              {member.role !== 'owner' &&
                permissions.manage &&
                (permissions.active || permissions.settings) &&
                (member.role !== 'manager' || permissions.settings) && (
                  <ConfirmAction
                    label={`Remove ${member.email}`}
                    description="Remove this project membership? Task ownership and assignments must be resolved first where required. Existing work and history are preserved."
                    action={async () => {
                      try {
                        await api.removeProjectMember(project.id, member.user_id);
                        setNotice('Project member removed.');
                      } finally {
                        await refresh();
                      }
                    }}
                  />
                )}
            </div>
          </li>
        ))}
      </ul>
      {change.isError && <ErrorState error={change.error} />}
      {permissions.manage && permissions.active && (
        <form className="project-add-member" onSubmit={submit}>
          <h3>Add a workspace member</h3>
          {team.isError && <ErrorState error={team.error} retry={() => void team.refetch()} />}
          <div className="field">
            <label htmlFor="project-member">Workspace member</label>
            <select
              id="project-member"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              disabled={team.isPending || add.isPending}
              required
            >
              <option value="">Choose a member</option>
              {eligible.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.email}
                </option>
              ))}
            </select>
          </div>
          {permissions.settings && (
            <div className="field">
              <label htmlFor="project-member-role">Project role</label>
              <select
                id="project-member-role"
                value={role}
                onChange={(e) => setRole(e.target.value as ProjectRole)}
                disabled={add.isPending}
              >
                <option value="member">Member</option>
                <option value="manager">Manager</option>
              </select>
            </div>
          )}
          {add.isError && <ErrorState error={add.error} />}
          <Button disabled={add.isPending || !userId}>Add member</Button>
        </form>
      )}
    </section>
  );
}

export function ProjectSettings({ project }: { project: Project }) {
  const { workspace } = useWorkspace();
  const permissions = projectPermissions(project, workspace);
  const [notice, setNotice] = useState('');
  const refresh = useRefreshProjects();
  if (!permissions.settings)
    return (
      <p className="assignment-note">
        Project settings require the project owner or a workspace administrator.
      </p>
    );
  async function perform(action: () => Promise<unknown>, message: string) {
    try {
      await action();
      setNotice(message);
    } finally {
      await refresh();
    }
  }
  const nextVisibility = project.access_mode === 'workspace' ? 'restricted' : 'workspace';
  return (
    <section className="work-surface project-section">
      <h2>Project settings</h2>
      {notice && (
        <p role="status" className="work-notice">
          {notice}
        </p>
      )}
      {permissions.active && (
        <>
          <ProjectForm
            key={project.updated_at}
            project={project}
            submit={(body) =>
              perform(
                () =>
                  api.updateProject(project.id, { name: body.name, description: body.description }),
                'Project details saved.',
              )
            }
          />
          <div className="project-setting">
            <div>
              <h3>Visibility</h3>
              <p>
                Currently {project.access_mode}. Changing visibility preserves memberships.
                Restricted access requires eligible task owners and assignees.
              </p>
            </div>
            <ConfirmAction
              label={`Change to ${nextVisibility}`}
              description={`Change this project’s visibility to ${nextVisibility}? Access will follow the new visibility immediately. The server will reject unresolved ownership or assignment conflicts.`}
              action={() =>
                perform(
                  () => api.projectVisibility(project.id, nextVisibility),
                  'Project visibility changed.',
                )
              }
            />
          </div>
        </>
      )}
      <div className="project-setting">
        <div>
          <h3>{permissions.active ? 'Archive project' : 'Restore project'}</h3>
          <p>
            {permissions.active
              ? 'Archive to keep work and history available while preventing ordinary changes.'
              : 'Restore to allow task work and project changes again.'}
          </p>
        </div>
        <ConfirmAction
          label={permissions.active ? 'Archive project' : 'Restore project'}
          description={
            permissions.active
              ? 'Archive this project? Tasks, comments and activity remain readable. Ordinary work becomes read-only.'
              : 'Restore this project and allow ordinary work again?'
          }
          action={() =>
            perform(
              () => api.projectLifecycle(project.id, permissions.active ? 'archive' : 'restore'),
              permissions.active ? 'Project archived.' : 'Project restored.',
            )
          }
        />
      </div>
    </section>
  );
}

export function ProjectActivity({ project }: { project: Project }) {
  const { workspace } = useWorkspace();
  const { team } = useTaskDirectory();
  const events = useInfiniteQuery({
    queryKey: workspaceQueryKey(workspace, 'project', project.id, 'events'),
    queryFn: ({ pageParam, signal }) => api.projectActivity(project.id, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === 100 ? pages.length * 100 : undefined),
  });
  const identity = (id: number) => team.data?.find((u) => u.id === id)?.email || `User #${id}`;
  return (
    <section className="work-surface project-section">
      <h2>Project activity</h2>
      {events.isPending ? (
        <PageSkeleton />
      ) : events.isError ? (
        <ErrorState error={events.error} retry={() => void events.refetch()} />
      ) : !events.data.pages.flat().length ? (
        <EmptyState title="No activity yet.">Project changes will appear here.</EmptyState>
      ) : (
        <>
          <ol className="activity-timeline">
            {events.data.pages.flat().map((event) => (
              <li key={event.id}>
                <span className="timeline-dot" />
                <div>
                  <p>
                    <strong>{event.kind.replaceAll('_', ' ')}</strong>
                    {event.subject_user_id ? ` · ${identity(event.subject_user_id)}` : ''}
                  </p>
                  {event.metadata_payload ? (
                    <dl>
                      {Object.entries(event.metadata_payload).map(([field, change]) => (
                        <div key={field}>
                          <dt>{field}</dt>
                          <dd>
                            {change.before || '(empty)'} → {change.after || '(empty)'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    (event.old_value || event.new_value) && (
                      <p>
                        {event.old_value || '(none)'} → {event.new_value || '(none)'}
                      </p>
                    )
                  )}
                  <small>
                    {identity(event.actor_id)} ·{' '}
                    <time dateTime={event.created_at}>
                      {new Date(event.created_at).toLocaleString()}
                    </time>
                  </small>
                </div>
              </li>
            ))}
          </ol>
          {events.hasNextPage && (
            <Button
              variant="outline"
              disabled={events.isFetchingNextPage}
              onClick={() => void events.fetchNextPage()}
            >
              Load older project activity
            </Button>
          )}
        </>
      )}
    </section>
  );
}
