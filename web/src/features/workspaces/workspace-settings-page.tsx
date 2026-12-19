import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { LoaderCircle, UserPlus, Users } from 'lucide-react';
import { api, type WorkspaceInvitation, type WorkspaceMember } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmAction } from '@/components/ui/confirm-action';
import { useWorkspace } from './workspace-context';
import { workspaceQueryKey } from './workspace-query-key';
import { useAuth } from '@/features/auth/auth-context';

export function WorkspaceSettingsPage() {
  const { workspace } = useWorkspace();
  return workspace ? <WorkspaceSettingsContent key={workspace.id} /> : null;
}

function WorkspaceSettingsContent() {
  const { workspace, refreshWorkspaces, selectWorkspace } = useWorkspace();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { session } = useAuth();
  const canManage = Boolean(workspace?.is_owner || workspace?.role === 'admin');
  const membersQuery = useQuery({
    queryKey: workspaceQueryKey(workspace, 'members'),
    queryFn: ({ signal }) => api.members(workspace!.id, signal),
    enabled: Boolean(workspace),
  });
  const invitationsQuery = useQuery({
    queryKey: workspaceQueryKey(workspace, 'invitations'),
    queryFn: ({ signal }) => api.invitations(workspace!.id, signal),
    enabled: Boolean(workspace && canManage),
  });
  const [name, setName] = useState(workspace?.name || '');
  const [slug, setSlug] = useState(workspace?.slug || '');
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'member' | 'admin'>('member');
  const [createdInvite, setCreatedInvite] = useState<
    (WorkspaceInvitation & { invitation_token: string }) | null
  >(null);
  const [ownerTarget, setOwnerTarget] = useState('');
  const [transferTargets, setTransferTargets] = useState<Record<number, string>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!workspace) return null;
  const members = membersQuery.data || [];
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'members') }),
      client.invalidateQueries({ queryKey: workspaceQueryKey(workspace, 'invitations') }),
    ]);
    await refreshWorkspaces();
  };
  async function run(action: () => Promise<unknown>, success: string, rethrow = false) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      await refresh();
      setMessage(success);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The change could not be saved.');
      if (rethrow) throw reason;
    } finally {
      setBusy(false);
    }
  }
  async function createInvite(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const invite = await api.createInvitation(workspace!.id, email, inviteRole);
      setCreatedInvite(invite);
      setEmail('');
      await refresh();
      setMessage(
        'Invitation created. Copy the link and share it with the recipient through a secure channel.',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Invitation could not be created.');
    } finally {
      setBusy(false);
    }
  }
  async function removeMember(member: WorkspaceMember) {
    const target = transferTargets[member.user_id];
    await run(
      () => api.removeMember(workspace!.id, member.user_id, target ? Number(target) : undefined),
      `${member.email} was removed from the workspace.`,
      true,
    );
  }
  async function transferOwnership() {
    const targetId = Number(ownerTarget);
    const target = members.find((member) => member.user_id === targetId);
    if (!target) return;
    await run(
      async () => {
        const updated = await api.transferOwnership(workspace!.id, targetId);
        await refreshWorkspaces();
        await selectWorkspace(updated.id);
      },
      `Ownership transferred to ${target.email}.`,
      true,
    );
  }
  async function leave() {
    const target = transferTargets[workspace!.id];
    await run(
      async () => {
        await api.leaveWorkspace(workspace!.id, target ? Number(target) : undefined);
        const available = await refreshWorkspaces();
        if (available.length) await selectWorkspace(available[0].id);
        navigate('/');
      },
      'You left the workspace.',
      true,
    );
  }

  return (
    <div className="workspace-settings mx-auto max-w-5xl space-y-8 px-1 pb-10">
      <header>
        <p className="eyebrow">WORKSPACE</p>
        <h1 className="mt-2 text-3xl font-semibold">Workspace settings</h1>
        <p className="mt-2 text-muted-foreground">
          Manage access and the people who share this space.
        </p>
      </header>
      {message && (
        <p role="status" className="feedback feedback-success">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="feedback feedback-danger">
          {error}
        </p>
      )}

      <section className="rounded-xl border bg-card p-5 sm:p-7">
        <h2 className="text-xl font-semibold">Workspace details</h2>
        {canManage ? (
          <form
            className="mt-5 grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run(
                () => api.updateWorkspace(workspace.id, { name: name.trim(), slug: slug.trim() }),
                'Workspace details saved.',
              );
            }}
          >
            <div className="field">
              <label htmlFor="settings-name">Name</label>
              <Input
                id="settings-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="settings-slug">URL slug</label>
              <Input
                id="settings-slug"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                maxLength={100}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                required
              />
              <span className="text-xs text-muted-foreground">
                Lowercase letters, numbers, and hyphens.
              </span>
            </div>
            <Button type="submit" disabled={busy} className="sm:col-span-2">
              Save workspace details
            </Button>
          </form>
        ) : (
          <p className="mt-3 text-muted-foreground">
            {workspace.name} · {workspace.slug}
          </p>
        )}
      </section>

      <section className="rounded-xl border bg-card p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <Users className="text-primary" />
          <div>
            <h2 className="text-xl font-semibold">Members</h2>
            <p className="text-sm text-muted-foreground">
              Only this workspace’s members are shown.
            </p>
          </div>
        </div>
        {membersQuery.isPending ? (
          <p className="mt-5">Loading members…</p>
        ) : membersQuery.error ? (
          <p role="alert" className="mt-5 text-destructive">
            {membersQuery.error.message}
          </p>
        ) : (
          <ul className="mt-5 divide-y">
            {members.map((member) => (
              <li
                key={member.user_id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <strong className="break-all">{member.email}</strong>
                  <p className="text-sm text-muted-foreground">
                    {member.is_owner ? 'Owner' : member.role === 'admin' ? 'Admin' : 'Member'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {workspace.is_owner && !member.is_owner && (
                    <select
                      aria-label={`Role for ${member.email}`}
                      value={member.role}
                      onChange={(event) =>
                        void run(
                          () =>
                            api.changeMemberRole(
                              workspace.id,
                              member.user_id,
                              event.target.value as 'admin' | 'member',
                            ),
                          'Member role updated.',
                        )
                      }
                      className="h-10 rounded-lg border bg-background px-3"
                    >
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  )}
                  {canManage &&
                    !member.is_owner &&
                    (workspace.is_owner || member.role === 'member') && (
                      <>
                        {members.length > 1 && (
                          <select
                            aria-label={`Task handoff for ${member.email}`}
                            value={transferTargets[member.user_id] || ''}
                            onChange={(event) =>
                              setTransferTargets({
                                ...transferTargets,
                                [member.user_id]: event.target.value,
                              })
                            }
                            className="h-10 max-w-48 rounded-lg border bg-background px-2"
                          >
                            <option value="">No task handoff</option>
                            {members
                              .filter((candidate) => candidate.user_id !== member.user_id)
                              .map((candidate) => (
                                <option key={candidate.user_id} value={candidate.user_id}>
                                  Transfer tasks to {candidate.email}
                                </option>
                              ))}
                          </select>
                        )}
                        <ConfirmAction
                          label="Remove"
                          description={`Remove ${member.email} from ${workspace.name}? Their history will remain.`}
                          disabled={busy}
                          action={() => removeMember(member)}
                        />
                      </>
                    )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage && (
        <section className="rounded-xl border bg-card p-5 sm:p-7">
          <div className="flex items-center gap-3">
            <UserPlus className="text-primary" />
            <div>
              <h2 className="text-xl font-semibold">Invitations</h2>
              <p className="text-sm text-muted-foreground">
                Invitations are shared manually; CYKEEN does not send email.
              </p>
            </div>
          </div>
          <form
            className="mt-5 grid gap-3 items-end sm:grid-cols-[minmax(0,1fr)_auto_auto]"
            onSubmit={createInvite}
          >
            <div className="field">
              <label htmlFor="invitee-email">Invitee email</label>
              <Input
                id="invitee-email"
                aria-label="Invitee email"
                type="email"
                required
                maxLength={254}
                placeholder="person@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="invitation-role">Invitation role</label>
              <select
                id="invitation-role"
                aria-label="Invitation role"
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as 'member' | 'admin')}
                className="h-12 rounded-lg border bg-background px-3"
              >
                <option value="member">Member</option>
                {workspace.is_owner && <option value="admin">Admin</option>}
              </select>
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <UserPlus />}Create invitation
            </Button>
          </form>
          {createdInvite && (
            <div className="mt-4 rounded-xl bg-muted p-4">
              <label htmlFor="created-invite-link" className="text-sm font-medium">
                Copy this link now; the token is shown only once.
              </label>
              <Input
                id="created-invite-link"
                readOnly
                value={`${window.location.origin}/invitations/accept#token=${encodeURIComponent(createdInvite.invitation_token)}`}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-2"
              />
            </div>
          )}
          <ul className="mt-5 divide-y">
            {(invitationsQuery.data || []).map((invite) => (
              <li key={invite.id} className="flex items-center justify-between gap-3 py-3">
                <span>
                  {invite.invitee_email} · {invite.role} · {invite.status}
                </span>
                {invite.status === 'pending' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void run(
                        () => api.revokeInvitation(workspace.id, invite.id),
                        'Invitation revoked.',
                      )
                    }
                  >
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-xl border border-destructive/30 bg-card p-5 sm:p-7">
        <h2 className="text-xl font-semibold">Leave this workspace</h2>
        {workspace.is_owner ? (
          <p className="mt-2 text-muted-foreground">Transfer ownership before leaving.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="field">
              <label htmlFor="leave-handoff">Transfer your owned tasks to</label>
              <select
                id="leave-handoff"
                value={transferTargets[workspace.id] || ''}
                onChange={(event) =>
                  setTransferTargets({ ...transferTargets, [workspace.id]: event.target.value })
                }
                className="h-12 rounded-lg border bg-background px-3"
              >
                <option value="">Select a member if you own tasks</option>
                {members
                  .filter((member) => member.user_id !== session?.user.id)
                  .map((member) => (
                    <option key={member.user_id} value={member.user_id}>
                      {member.email}
                    </option>
                  ))}
              </select>
            </div>
            <ConfirmAction
              label="Leave workspace"
              description={`Leave ${workspace.name}? Your comments and activity will remain.`}
              disabled={busy}
              action={leave}
            />
          </div>
        )}
        {workspace.is_owner && members.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label htmlFor="new-owner">Transfer ownership to</label>
            <select
              id="new-owner"
              value={ownerTarget}
              onChange={(event) => setOwnerTarget(event.target.value)}
              className="h-11 rounded-lg border bg-background px-3"
            >
              <option value="">Choose a member</option>
              {members
                .filter((member) => !member.is_owner)
                .map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {member.email}
                  </option>
                ))}
            </select>
            <ConfirmAction
              label="Transfer ownership"
              description={`Transfer ownership to ${members.find((member) => member.user_id === Number(ownerTarget))?.email || 'the selected member'}? You will remain a workspace member.`}
              disabled={!ownerTarget || busy}
              action={transferOwnership}
            />
          </div>
        )}
      </section>
    </div>
  );
}
