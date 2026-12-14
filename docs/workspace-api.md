# Workspace API contract

Current through schema 011; workspace membership remains the outer tenant boundary. Registration creates an account without a workspace. See [current setup](setup.md) and [API contracts](api.md) for project, notification and AI extensions.

Authenticated requests to task, category, comment, activity, analytics, team, and
workspace-admin user-list endpoints use `X-Workspace-ID: <positive integer>` to
select a workspace. The server validates that the session user has an active
membership in the selected workspace; the header is only a selector and never
grants access. If the header is absent, one active membership is selected
automatically. Requests without a membership receive `403 No active workspace
membership`; requests with multiple memberships receive `409 Workspace selection
required; send X-Workspace-ID`. Invalid header values receive `400 Invalid
X-Workspace-ID`. A nonexistent or non-member workspace returns the same `404
Workspace not found` response.

`GET /api/workspaces` is authenticated but does not require a workspace header.
It returns only the current user's active memberships with workspace `id`, `name`,
`slug`, membership `role`, and derived `is_owner`; users with no memberships get
an empty array. It does not expose other members or accept a caller-selected ID.
The frontend selects a workspace from this list and sends its ID on tenant-scoped
requests. Mutations continue to send the session cookie, `X-CSRF-Token`, same-origin
`Origin`, and JSON content type.

The React frontend requests workspace discovery independently of tenant APIs. It
automatically uses the sole membership, selects a valid remembered membership for
multi-workspace users (otherwise the first listed workspace), and scopes every
tenant query key by workspace ID. Switching cancels and removes the previous
workspace's query cache before enabling requests for the next selection. The
selection is stored per user in browser local storage and removed at sign-out.
Accounts without memberships can create a workspace or open an invitation
acceptance link. Registration does not automatically add an account to the CYKEEN
Demo Workspace.

`POST /api/workspaces` creates a workspace and the caller's initial membership in
one transaction. Ownership is derived from `workspaces.owner_user_id`; the
membership role remains `member` or `admin`. Slugs are URL-safe and unique.

Workspace owners and admins can create and list invitations. Only the owner can
invite an administrator. Invitation tokens are generated with high entropy, stored
as SHA-256 hashes, expire after seven days, and are returned once in the creation
response. Invitation lists never include tokens. The application has no configured
email provider, so inviters must copy the returned acceptance link and share it
with the recipient through an out-of-band channel. Acceptance requires an
authenticated account whose email matches the invite, but account email ownership
is not independently verified by the current authentication system.
Manually shared links are bearer credentials and must be kept secret. The token is
carried in a URL fragment, removed from browser history on arrival, and sent only
in the acceptance POST body. For a private beta, verify recipient identity out of
band before sharing an invitation, especially for administrator access.

`GET /api/workspaces/{id}/members` returns only members of that workspace. Only
the owner can change membership roles; admins can invite or remove ordinary
members. Member removal and leaving transfer owned tasks when necessary, clear
assignments, append a membership event, and retain tasks, comments, and activity.
Ownership transfers require an existing member and retain the former owner's
membership. Workspace owners and admins can update the workspace name and slug.
Workspace deletion is not supported.

Schema version 4 adds `workspace_invitations` with a partial unique constraint for
pending workspace/email pairs. PostgreSQL applies the migration transactionally;
SQLite upgrades version 3 transactionally and rebuilds legacy version 2 databases
using the existing preservation procedure.
Schema version 5 adds an index on `workspace_memberships.user_id` for authenticated
workspace discovery. Administration writes lock the workspace before checking the
actor's current membership and permissions; invitation acceptance and revocation
then lock the invitation row. Membership removal locks affected task rows in ID
order before changing ownership or assignments.

Workspace owner and admin memberships can see all tasks in their workspace.
Members can see tasks they own or are assigned to. Categories, team listings,
analytics, comments, and activity are scoped to the selected workspace and task
visibility. Task owner, assignee, and category references are derived or
validated against that workspace; callers cannot select ownership through the
request body.

Registration does not create a workspace membership. Existing null-workspace
records remain excluded from tenant-scoped APIs and are not assigned to a
workspace automatically. A later `NOT NULL` migration is safe only after all
legacy/global records have an explicit disposition, every write path assigns a
validated workspace, production data has been audited for nulls, and PostgreSQL
and SQLite migration/rollback tests verify preservation.
