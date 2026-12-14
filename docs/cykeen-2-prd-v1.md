# CYKEEN 2.0 — approved PRD v1.0

Status: owner-approved, scope frozen. Recorded 15 December 2026 from the owner's Phase 2 Batch 1 instruction. Approval authorizes the roadmap below; it is not public-release approval or evidence that the required functionality already exists.

## Product baseline

CYKEEN is a professional work management platform for general team collaboration with integrated AI. Target customers are startups, SMEs, software teams, agencies and operational teams. The initial design target is **3–50 members**, subject to capacity testing, not a tested capacity guarantee.

Retain React, TypeScript, FastAPI, PostgreSQL and the modular monolith. Preserve tenant isolation, server-side authorization, workspace/project policies and explicit human approval for AI actions. CYKEEN Intelligence is a dedicated section, not a global copilot. AI must use authorized evidence and retain safe unavailable/error states.

## Approved release modules and required scope

| Module                        | Required release functionality                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Command Centre                | Operational attention, personal work and complete, permission-filtered metrics                             |
| Project Management            | Multiple workspaces, project lifecycle, milestones and project activity                                    |
| Task Management               | Subtasks, dependencies, recurring tasks, List/Board/Calendar/Timeline views and concurrent-edit protection |
| Team Management               | Workspace membership, roles, team visibility and workload analysis                                         |
| Collaboration                 | Comments, mentions, attachments, notifications and activity history                                        |
| Analytics and Reporting       | Complete metrics, workload analysis and report exports                                                     |
| Dedicated CYKEEN Intelligence | Controlled AI actions with review, approval and existing authorization boundaries                          |
| Account and Administration    | Secure account lifecycle, account/workspace administration and appropriate data lifecycle policies         |

This is the release scope, not an instruction to implement all modules in the current batch. Detailed domain rules and acceptance criteria must be recorded in the relevant implementation phase without silently expanding the frozen scope.

## Deferred functionality

Autonomous agents, global copilot, real-time collaborative editing, external integrations, custom workflow engine, automation builder, guest collaboration, enterprise SSO, billing and native mobile applications are deferred. Do not introduce their infrastructure or user journeys during design-foundation work.

## Roadmap

| Phase | Scope                               | Status                                                                   |
| ----- | ----------------------------------- | ------------------------------------------------------------------------ |
| 0     | Assessment                          | Complete                                                                 |
| 0.5   | Stabilisation                       | Complete; verified checkpoint `5b2591d3dd403db9c6bdd3846c6f38f5591c656f` |
| 1     | PRD                                 | Owner-approved v1.0                                                      |
| 2     | Design system and application shell | Batch 1: foundations and shared components only                          |
| 3     | Identity and workspace experience   | Planned                                                                  |
| 4     | Project and task management         | Planned                                                                  |
| 5     | Collaboration and productivity      | Planned                                                                  |
| 6     | Analytics and reporting             | Planned                                                                  |
| 7     | Dedicated Intelligence              | Planned                                                                  |
| 8     | Production readiness                | Planned                                                                  |

## Inherited risks and release gates

The complete [Phase 0 risk register, R01–R20](cykeen-2-phase-0-assessment.md#4-security-and-functional-risk-register) and [Phase 0.5 remaining risks](cykeen-2-phase-0.5-stabilization-report.md#11-remaining-risks-and-limitations) are incorporated without deletion or acceptance of outstanding risks. Read the stabilization evidence alongside the original register: the historical failures are not current failures, and their remediation does not close unrelated release risks.

| Register references | Carried-forward disposition                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R01                 | Identified cross-spawn finding remediated; remaining development supply-chain advisories still open (last verified: root 19, web 7; production Node audits zero) |
| R02, R03, R20       | Metadata isolation, owned PostgreSQL lifecycle and complete browser/CI verification remedied in Phase 0.5; retain the regression gates                           |
| R04                 | Account recovery/change, email verification, session management, deletion/export and ownership/retention policy remain release work                              |
| R05, R06            | Production routing, HTTPS/proxy trust, staging, backups, demonstrated restore, readiness/monitoring, incident ownership and rollback remain open                 |
| R07                 | Per-process quotas, concurrency/restart behavior and durable AI spending/admission limits remain open                                                            |
| R08                 | Concurrent-edit conflict detection and recovery remain open                                                                                                      |
| R09, R10            | Workspace/personal-work discoverability and mobile calendar/information hierarchy remain journey work; Batch 1 does not redesign these pages                     |
| R11                 | Complete authorized aggregates and truthful metrics/AI coverage remain open                                                                                      |
| R12                 | Python advisory applicability and a reproducible production-environment security audit remain open                                                               |
| R13                 | Browser/PostgreSQL CI added; repository protection and remaining dependency security gates/exception policy remain open                                          |
| R14, R19            | Real-model quality/citation evaluation and stale AI-attempt reconciliation/retry semantics remain open                                                           |
| R15                 | Asset provenance, licensing, bundled notices and distribution rights remain open; existing marks are retained pending review                                     |
| R16, R17            | Capacity/pagination/rendering measurements and locked Python build/runtime reproducibility remain open                                                           |
| R18                 | Contract generation consistency and correct capability/scope labels remain ongoing server-enforced requirements                                                  |

Full accessibility, screen-reader, zoom/reflow, cross-browser, performance, real-provider quality/latency/cost and legal acceptance remain release gates. Automated checks and synthetic fixtures do not establish compliance, supported production capacity or provider quality. No release date or completion percentage is implied by approval of this PRD.

## Current batch boundary

Phase 2 Batch 1 establishes semantic design tokens, reusable shared controls and a development-only synthetic component showcase. Preserve existing component contracts, domain statuses, backend contracts, database schemas and AI approval gates. Stop after Batch 1. Do not begin Batch 2, redesign all pages, merge into `main` or deploy publicly.
