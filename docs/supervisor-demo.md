# CYKEEN manual demonstration

Use [setup](setup.md) and the already identified [dedicated database](local-postgres.md), schema 011. Open http://127.0.0.1:5173 in Chrome. Do not initialize, seed or migrate a database merely to prepare a demonstration.

1. Register a disposable test identity, sign in and create a workspace or accept an invitation. Registration creates no automatic membership. Never demonstrate with a personal account or reveal passwords/cookies.
2. Show workspace membership and invitation administration; explain that active membership is the outer tenant boundary.
3. Create a project, compare workspace-visible/restricted access using separately authorized test accounts, and show manager/member roles.
4. Plan work in list/board/calendar views; assign priorities/dates, comment/mention, and inspect notifications and activity.
5. Explain explicit project movement and retention: a task ever linked to a project remains protected after detachment. Archive/restore a project and show read-only archived work.
6. If backend AI is explicitly configured, show the external-processing disclosure, editable planning proposal and deliberate task approval. Otherwise show the disabled state without treating it as a failure. No provider-selection change is needed.
7. Log out and confirm protected navigation requires sign-in again. Explain server-side token invalidation, CSRF/Origin checks and the five-second database connection timeout.

Use only authorized synthetic accounts and data. Do not execute test wrappers against the workstation's protected legacy test URL. Test commands, evidence boundaries and historical results live in [testing](testing.md) and [verification](verification.md). Record new outcomes separately; do not present historical counts as a current run.

The [original demonstration guide](archive/supervisor-demo-historical.md) preserves the learning progression. It is not current database setup guidance. Deployment, independent security audit, broader browser/accessibility acceptance and licensing decisions remain outstanding.
