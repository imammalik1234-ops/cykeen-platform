# CYKEEN roadmap

This records implementation status, not a release commitment. CYKEEN has not been deployed to production or independently security-audited.

| Area | Status | Scope / next work |
|---|---|---|
| Foundation and workspace architecture | Implemented | Membership boundaries, onboarding, invitations and ownership lifecycle |
| Project management | Implemented | Visibility, roles, archive/restore, events and retained task movement |
| Task planning and calendar | Implemented | List/board/calendar, filters, assignment, priorities, scheduling and discussion |
| Collaboration and notifications | Implemented | In-app delivery, mentions, access-aware navigation and read controls |
| AI project intelligence | Implemented, optional | Proposals/approval, evidence-backed summaries and private permission-filtered questions |
| Security hardening | In progress | Phase 8A controls exist; dependency advisories, capacity and operational review remain |
| Deployment and release | Not completed | Hosting, TLS/proxy policy, secrets/monitoring, backup/restore rehearsal and release acceptance |
| Licence and asset review | Decision outstanding | Software licence, provenance gaps and distribution notices before public release |

Before controlled deployment, review process-local limits under multiple workers, trusted proxy behavior, database least privilege, dependency advisories, logging/retention and restore procedures. Establish browser/accessibility acceptance on the deployment. Fresh-database results do not authorize migrating existing installations.

See [Phase 8A assessment](phase-8a-security-assessment.md), [security limits](security.md), [verification](verification.md) and [legal/asset decisions](legal-and-assets.md). Provider replacement and unrelated features are outside this roadmap pass.
