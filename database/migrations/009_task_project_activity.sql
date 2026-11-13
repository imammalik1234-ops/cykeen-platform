-- Forward-only Phase 4D association history. Existing events remain unchanged.
ALTER TABLE task_activity DROP CONSTRAINT ck_activity_kind;
ALTER TABLE task_activity ADD CONSTRAINT ck_activity_kind
    CHECK (kind IN ('created', 'assigned', 'status_changed', 'project_changed'));
