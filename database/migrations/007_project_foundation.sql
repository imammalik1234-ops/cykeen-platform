-- Phase 4B.2. Execute only through the explicitly targeted migration runner.
-- The runner validates approved owner/archive/retention inputs under its lock,
-- executes the column phase, applies bound backfill values, then the invariants.
-- No creator-to-owner inference, historical identity rewrite, or legacy adoption.
DO $$ BEGIN
    IF (EXISTS (SELECT 1 FROM projects) OR EXISTS (SELECT 1 FROM tasks))
       AND current_setting('cykeen.foundation_preflight', true) IS DISTINCT FROM 'validated'
    THEN RAISE EXCEPTION '007 requires reviewed runner preflight and backfill inputs'; END IF;
END $$;
ALTER TABLE projects ADD COLUMN owner_user_id INTEGER;
ALTER TABLE projects ADD COLUMN archived_at TIMESTAMPTZ;
ALTER TABLE tasks ADD COLUMN ever_project_linked BOOLEAN NOT NULL DEFAULT false;
-- APPLY APPROVED BACKFILL
ALTER TABLE projects ALTER COLUMN owner_user_id SET NOT NULL;
ALTER TABLE projects ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE projects ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE projects ADD CONSTRAINT fk_project_owner_user FOREIGN KEY (owner_user_id)
    REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE projects ADD CONSTRAINT fk_project_owner_membership
    FOREIGN KEY (workspace_id, id, owner_user_id)
    REFERENCES project_memberships(workspace_id, project_id, user_id)
    DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE projects ADD CONSTRAINT ck_project_archive CHECK (
    (status = 'active' AND archived_at IS NULL) OR
    (status = 'archived' AND archived_at IS NOT NULL));
CREATE INDEX ix_projects_workspace_owner ON projects(workspace_id, owner_user_id);
ALTER TABLE tasks ADD CONSTRAINT ck_task_project_workspace CHECK
    (project_id IS NULL OR workspace_id IS NOT NULL);
ALTER TABLE tasks ADD CONSTRAINT ck_task_project_retention CHECK
    (project_id IS NULL OR ever_project_linked);
ALTER TABLE tasks ADD CONSTRAINT ck_task_retention_boolean CHECK
    (ever_project_linked IN (false, true));
CREATE TABLE project_events (
	id SERIAL NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	project_id INTEGER NOT NULL, 
	actor_id INTEGER NOT NULL, 
	kind VARCHAR(30) NOT NULL, 
	subject_user_id INTEGER, 
	old_value VARCHAR(120), 
	new_value VARCHAR(120), 
	archive_timestamp TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT fk_project_event_project FOREIGN KEY(workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE RESTRICT, 
	CONSTRAINT ck_project_event_payload CHECK (
CASE kind
WHEN 'created' THEN subject_user_id IS NOT NULL AND old_value IS NULL AND new_value IS NULL
WHEN 'owner_transferred' THEN subject_user_id IS NOT NULL AND old_value IS NOT NULL
    AND new_value IS NOT NULL AND new_value = CAST(subject_user_id AS VARCHAR)
    AND old_value <> new_value
    AND CAST(old_value AS INTEGER) > 0
    AND CAST(CAST(old_value AS INTEGER) AS VARCHAR) = old_value
WHEN 'access_mode_changed' THEN subject_user_id IS NULL
    AND old_value IN ('workspace', 'restricted') AND new_value IN ('workspace', 'restricted')
    AND old_value <> new_value AND old_value IS NOT NULL AND new_value IS NOT NULL
WHEN 'member_added' THEN subject_user_id IS NOT NULL AND old_value IS NULL
    AND new_value IN ('manager', 'member') AND new_value IS NOT NULL
WHEN 'member_removed' THEN subject_user_id IS NOT NULL AND new_value IS NULL
    AND old_value IN ('manager', 'member') AND old_value IS NOT NULL
WHEN 'member_role_changed' THEN subject_user_id IS NOT NULL
    AND old_value IN ('manager', 'member') AND new_value IN ('manager', 'member')
    AND old_value <> new_value AND old_value IS NOT NULL AND new_value IS NOT NULL
WHEN 'archived' THEN subject_user_id IS NULL AND old_value = 'active' AND new_value = 'archived'
    AND old_value IS NOT NULL AND new_value IS NOT NULL
WHEN 'restored' THEN subject_user_id IS NULL AND old_value = 'archived' AND new_value = 'active'
    AND old_value IS NOT NULL AND new_value IS NOT NULL
WHEN 'migration_backfill' THEN subject_user_id IS NOT NULL AND old_value IS NULL
    AND new_value IS NOT NULL
    AND new_value IN ('approved_owner_mapping', 'approved_archive_metadata')
ELSE FALSE END
), 
	CONSTRAINT ck_project_event_archive_time CHECK (CASE WHEN kind IN ('archived', 'restored') OR (kind = 'migration_backfill' AND new_value = 'approved_archive_metadata') THEN archive_timestamp IS NOT NULL ELSE archive_timestamp IS NULL END), 
	CONSTRAINT ck_project_event_bounds CHECK ((old_value IS NULL OR length(old_value) <= 120) AND (new_value IS NULL OR length(new_value) <= 120)), 
	FOREIGN KEY(actor_id) REFERENCES users (id) ON DELETE RESTRICT, 
	FOREIGN KEY(subject_user_id) REFERENCES users (id) ON DELETE RESTRICT
);
CREATE INDEX ix_project_events_history ON project_events (workspace_id, project_id, created_at, id);
-- BEGIN GUARDS
CREATE OR REPLACE FUNCTION cykeen7_project_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.created_by_id IS DISTINCT FROM OLD.created_by_id THEN
            RAISE EXCEPTION 'project creator is immutable';
        END IF;
    ELSE
        IF NEW.owner_user_id IS DISTINCT FROM NEW.created_by_id OR NOT EXISTS (
            SELECT 1 FROM workspace_memberships WHERE workspace_id=NEW.workspace_id
                AND user_id=NEW.created_by_id
        ) THEN RAISE EXCEPTION 'initial project owner must be an active creator'; END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg7_project_identity BEFORE INSERT OR UPDATE ON projects
FOR EACH ROW EXECUTE FUNCTION cykeen7_project_identity();

CREATE OR REPLACE FUNCTION cykeen7_project_created() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO project_events(workspace_id,project_id,actor_id,kind,subject_user_id)
        VALUES(NEW.workspace_id,NEW.id,NEW.created_by_id,'created',NEW.owner_user_id);
    RETURN NEW;
END $$;
CREATE TRIGGER trg7_project_created_event AFTER INSERT ON projects
FOR EACH ROW EXECUTE FUNCTION cykeen7_project_created();

CREATE OR REPLACE FUNCTION cykeen7_task_retention() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.ever_project_linked THEN RAISE EXCEPTION 'retained tasks cannot be deleted'; END IF;
        RETURN OLD;
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.ever_project_linked AND NOT NEW.ever_project_linked THEN
        RAISE EXCEPTION 'task retention is permanent';
    END IF;
    IF NEW.project_id IS NOT NULL THEN NEW.ever_project_linked := true; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg7_task_retention BEFORE INSERT OR UPDATE OR DELETE ON tasks
FOR EACH ROW EXECUTE FUNCTION cykeen7_task_retention();

CREATE OR REPLACE FUNCTION cykeen7_child_retention() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM tasks WHERE id=OLD.task_id AND ever_project_linked) THEN
        IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'retained task history cannot be deleted'; END IF;
        IF NEW.task_id IS DISTINCT FROM OLD.task_id OR NEW.id IS DISTINCT FROM OLD.id
           OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id THEN
            RAISE EXCEPTION 'retained task history cannot be moved';
        END IF;
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg7_task_comments_retention BEFORE UPDATE OR DELETE ON task_comments
FOR EACH ROW EXECUTE FUNCTION cykeen7_child_retention();
CREATE TRIGGER trg7_task_activity_retention BEFORE UPDATE OR DELETE ON task_activity
FOR EACH ROW EXECUTE FUNCTION cykeen7_child_retention();

CREATE OR REPLACE FUNCTION cykeen7_reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'project events are append-only'; END $$;
CREATE TRIGGER trg7_project_events_immutable BEFORE UPDATE OR DELETE ON project_events
FOR EACH ROW EXECUTE FUNCTION cykeen7_reject_history_change();

CREATE OR REPLACE FUNCTION cykeen7_reject_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'protected foundation tables cannot be truncated'; END $$;
CREATE TRIGGER trg7_projects_truncate BEFORE TRUNCATE ON projects
FOR EACH STATEMENT EXECUTE FUNCTION cykeen7_reject_truncate();
CREATE TRIGGER trg7_tasks_truncate BEFORE TRUNCATE ON tasks
FOR EACH STATEMENT EXECUTE FUNCTION cykeen7_reject_truncate();
CREATE TRIGGER trg7_task_comments_truncate BEFORE TRUNCATE ON task_comments
FOR EACH STATEMENT EXECUTE FUNCTION cykeen7_reject_truncate();
CREATE TRIGGER trg7_task_activity_truncate BEFORE TRUNCATE ON task_activity
FOR EACH STATEMENT EXECUTE FUNCTION cykeen7_reject_truncate();
CREATE TRIGGER trg7_project_events_truncate BEFORE TRUNCATE ON project_events
FOR EACH STATEMENT EXECUTE FUNCTION cykeen7_reject_truncate();
CREATE TRIGGER trg7_membership_events_truncate BEFORE TRUNCATE ON membership_events
FOR EACH STATEMENT EXECUTE FUNCTION cykeen7_reject_truncate();
