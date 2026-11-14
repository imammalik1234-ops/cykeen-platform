-- CYKEEN PostgreSQL reference; generated offline by scripts.export_schema.
-- Includes EVERY current ORM table, column, PK/UNIQUE/CHECK constraint,
-- foreign key (including deferrability/delete actions), and explicit index.
-- Includes ALL PostgreSQL guard functions/triggers from migrations 003, 006,
-- 007 and 008, including ownership, audited metadata, project events,
-- permanent task/history retention and TRUNCATE protection. No installed
-- trigger from 001-008 is omitted.
-- EXCLUDES schema_migrations (runner metadata), data/backfills/identity changes,
-- migration locking/version stamping, roles/grants, runtime data/sequence values,
-- and SQLite-specific DDL/triggers. SERIAL implies sequences, not their values.
-- Table definitions/defaults come from ORM metadata, NOT a live schema dump.
-- Python-only defaults/onupdate are not server defaults; historical SQL
-- migrations may have different timestamp defaults or generated object names.
-- Includes Phase 4B.2 invariants and Phase 4C.1 metadata-event storage.
-- REFERENCE ONLY: not a substitute for migration history or permission to run it.
-- See docs/database.md and docs/phase-4b-migration-design.md.

CREATE TABLE ai_conversations (
	id SERIAL NOT NULL, 
	creator_id INTEGER NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	project_id INTEGER, 
	scope JSON NOT NULL, 
	revision INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_ai_conversation_revision CHECK (revision >= 0 AND revision <= 50)
);

CREATE TABLE ai_messages (
	id SERIAL NOT NULL, 
	conversation_id INTEGER NOT NULL, 
	request_id VARCHAR(36) NOT NULL, 
	question VARCHAR(2000) NOT NULL, 
	result JSON NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_ai_message_request UNIQUE (conversation_id, request_id)
);

CREATE TABLE ai_proposals (
	id SERIAL NOT NULL, 
	creator_id INTEGER NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	project_id INTEGER NOT NULL, 
	request_id VARCHAR(36) NOT NULL, 
	request_hash VARCHAR(64) NOT NULL, 
	plan JSON NOT NULL, 
	scope JSON NOT NULL, 
	status VARCHAR(10) NOT NULL, 
	approval_hash VARCHAR(64), 
	task_ids JSON NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_ai_proposal_status CHECK (status IN ('draft', 'approved')), 
	CONSTRAINT uq_ai_proposal_request UNIQUE (creator_id, workspace_id, request_id)
);

CREATE TABLE ai_usage_records (
	id SERIAL NOT NULL, 
	creator_id INTEGER NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	project_id INTEGER, 
	request_id VARCHAR(36) NOT NULL, 
	operation VARCHAR(20) NOT NULL, 
	status VARCHAR(12) NOT NULL, 
	input_token_bound INTEGER NOT NULL, 
	output_token_limit INTEGER NOT NULL, 
	input_tokens INTEGER, 
	output_tokens INTEGER, 
	duration_ms INTEGER, 
	error_status INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_ai_usage_duration CHECK (duration_ms IS NULL OR duration_ms >= 0), 
	CONSTRAINT ck_ai_usage_input CHECK (input_tokens IS NULL OR input_tokens >= 0), 
	CONSTRAINT ck_ai_usage_limits CHECK (input_token_bound > 0 AND output_token_limit > 0), 
	CONSTRAINT ck_ai_usage_operation CHECK (operation IN ('plan', 'intelligence', 'message')), 
	CONSTRAINT ck_ai_usage_output CHECK (output_tokens IS NULL OR output_tokens >= 0), 
	CONSTRAINT ck_ai_usage_status CHECK (status IN ('in_progress', 'succeeded', 'failed', 'discarded')), 
	UNIQUE (request_id)
);

CREATE TABLE categories (
	id SERIAL NOT NULL, 
	workspace_id INTEGER, 
	name VARCHAR(60) NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_category_name CHECK (length(name) BETWEEN 1 AND 60), 
	CONSTRAINT uq_category_workspace_id UNIQUE (workspace_id, id), 
	CONSTRAINT uq_category_workspace_name UNIQUE (workspace_id, name)
);

CREATE TABLE comment_mentions (
	comment_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	email VARCHAR(254) NOT NULL, 
	PRIMARY KEY (comment_id, user_id)
);

CREATE TABLE membership_events (
	id SERIAL NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	actor_id INTEGER NOT NULL, 
	kind VARCHAR(20) NOT NULL, 
	old_role VARCHAR(10), 
	new_role VARCHAR(10), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_membership_event_kind CHECK (kind IN ('added', 'removed', 'role_changed', 'owner_transferred'))
);

CREATE TABLE notifications (
	id SERIAL NOT NULL, 
	recipient_id INTEGER NOT NULL, 
	actor_id INTEGER, 
	workspace_id INTEGER NOT NULL, 
	project_id INTEGER, 
	task_id INTEGER, 
	comment_id INTEGER, 
	kind VARCHAR(30) NOT NULL, 
	content VARCHAR(600) NOT NULL, 
	event_key VARCHAR(100) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	read_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_notification_content CHECK (length(content) BETWEEN 1 AND 600), 
	CONSTRAINT ck_notification_kind CHECK (kind IN ('task_assigned', 'task_comment', 'task_mentioned', 'project_added', 'project_role_changed')), 
	CONSTRAINT uq_notification_recipient_event UNIQUE (recipient_id, event_key)
);

CREATE TABLE project_events (
	id SERIAL NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	project_id INTEGER NOT NULL, 
	actor_id INTEGER NOT NULL, 
	kind VARCHAR(30) NOT NULL, 
	subject_user_id INTEGER, 
	old_value VARCHAR(120), 
	new_value VARCHAR(120), 
	metadata_payload JSONB, 
	archive_timestamp TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_project_event_archive_time CHECK (CASE WHEN kind IN ('archived', 'restored') OR (kind = 'migration_backfill' AND new_value = 'approved_archive_metadata') THEN archive_timestamp IS NOT NULL ELSE archive_timestamp IS NULL END), 
	CONSTRAINT ck_project_event_bounds CHECK ((old_value IS NULL OR length(old_value) <= 120) AND (new_value IS NULL OR length(new_value) <= 120)), 
	CONSTRAINT ck_project_event_metadata_payload CHECK ((kind = 'metadata_changed' AND metadata_payload IS NOT NULL) OR (kind <> 'metadata_changed' AND metadata_payload IS NULL)), 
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
WHEN 'metadata_changed' THEN subject_user_id IS NULL AND old_value IS NULL
    AND new_value IS NULL AND metadata_payload IS NOT NULL
ELSE FALSE END
)
);

CREATE TABLE project_memberships (
	workspace_id INTEGER NOT NULL, 
	project_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	role VARCHAR(10) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (workspace_id, project_id, user_id), 
	CONSTRAINT ck_project_membership_role CHECK (role IN ('manager', 'member'))
);

CREATE TABLE projects (
	id SERIAL NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	description TEXT DEFAULT '' NOT NULL, 
	status VARCHAR(10) DEFAULT 'active' NOT NULL, 
	access_mode VARCHAR(10) DEFAULT 'workspace' NOT NULL, 
	created_by_id INTEGER NOT NULL, 
	owner_user_id INTEGER NOT NULL, 
	archived_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_project_access_mode CHECK (access_mode IN ('workspace', 'restricted')), 
	CONSTRAINT ck_project_archive CHECK ((status = 'active' AND archived_at IS NULL) OR (status = 'archived' AND archived_at IS NOT NULL)), 
	CONSTRAINT ck_project_description CHECK (length(description) <= 4000), 
	CONSTRAINT ck_project_name CHECK (length(trim(name)) BETWEEN 1 AND 120), 
	CONSTRAINT ck_project_status CHECK (status IN ('active', 'archived')), 
	CONSTRAINT uq_project_workspace_id UNIQUE (workspace_id, id)
);

CREATE TABLE sessions (
	token_hash VARCHAR(64) NOT NULL, 
	user_id INTEGER NOT NULL, 
	csrf_token VARCHAR(64) NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (token_hash)
);

CREATE TABLE task_activity (
	id SERIAL NOT NULL, 
	workspace_id INTEGER, 
	task_id INTEGER NOT NULL, 
	actor_id INTEGER NOT NULL, 
	kind VARCHAR(20) NOT NULL, 
	detail VARCHAR(250) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_activity_kind CHECK (kind IN ('created', 'assigned', 'status_changed', 'project_changed'))
);

CREATE TABLE task_comments (
	id SERIAL NOT NULL, 
	workspace_id INTEGER, 
	task_id INTEGER NOT NULL, 
	author_id INTEGER NOT NULL, 
	body TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_comment_body CHECK (length(trim(body)) BETWEEN 1 AND 2000)
);

CREATE TABLE tasks (
	id SERIAL NOT NULL, 
	workspace_id INTEGER, 
	project_id INTEGER, 
	ever_project_linked BOOLEAN DEFAULT false NOT NULL, 
	owner_id INTEGER NOT NULL, 
	category_id INTEGER, 
	title VARCHAR(200) NOT NULL, 
	description TEXT DEFAULT '' NOT NULL, 
	status VARCHAR(20) DEFAULT 'todo' NOT NULL, 
	priority VARCHAR(10) DEFAULT 'medium' NOT NULL, 
	due_date DATE, 
	assignee_id INTEGER, 
	demo_key VARCHAR(80), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_task_description CHECK (length(description) <= 4000), 
	CONSTRAINT ck_task_priority CHECK (priority IN ('low', 'medium', 'high', 'critical')), 
	CONSTRAINT ck_task_project_retention CHECK (project_id IS NULL OR ever_project_linked), 
	CONSTRAINT ck_task_project_workspace CHECK (project_id IS NULL OR workspace_id IS NOT NULL), 
	CONSTRAINT ck_task_retention_boolean CHECK (ever_project_linked IN (false, true)), 
	CONSTRAINT ck_task_status CHECK (status IN ('todo', 'in_progress', 'review', 'done')), 
	CONSTRAINT ck_task_title CHECK (length(trim(title)) BETWEEN 1 AND 200), 
	UNIQUE (demo_key), 
	CONSTRAINT uq_task_workspace_id UNIQUE (workspace_id, id)
);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	email VARCHAR(254) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	role VARCHAR(10) DEFAULT 'user' NOT NULL, 
	demo_key VARCHAR(80), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_user_email CHECK (length(email) BETWEEN 3 AND 254), 
	CONSTRAINT ck_user_role CHECK (role IN ('user', 'admin')), 
	UNIQUE (demo_key), 
	UNIQUE (email)
);

CREATE TABLE workspace_invitations (
	id SERIAL NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	invitee_email VARCHAR(254) NOT NULL, 
	role VARCHAR(10) NOT NULL, 
	inviter_user_id INTEGER NOT NULL, 
	token_hash VARCHAR(64) NOT NULL, 
	status VARCHAR(10) DEFAULT 'pending' NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	accepted_at TIMESTAMP WITH TIME ZONE, 
	accepted_user_id INTEGER, 
	revoked_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_invitation_email CHECK (length(invitee_email) BETWEEN 3 AND 254), 
	CONSTRAINT ck_invitation_role CHECK (role IN ('admin', 'member')), 
	CONSTRAINT ck_invitation_status CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')), 
	UNIQUE (token_hash)
);

CREATE TABLE workspace_memberships (
	id SERIAL NOT NULL, 
	workspace_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	role VARCHAR(10) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_membership_role CHECK (role IN ('admin', 'member')), 
	CONSTRAINT uq_membership_workspace_user UNIQUE (workspace_id, user_id)
);

CREATE TABLE workspaces (
	id SERIAL NOT NULL, 
	name VARCHAR(100) NOT NULL, 
	slug VARCHAR(100) NOT NULL, 
	owner_user_id INTEGER NOT NULL, 
	created_by_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (slug), 
	CONSTRAINT uq_workspace_owner_ref UNIQUE (id, owner_user_id)
);

ALTER TABLE ai_conversations ADD FOREIGN KEY(creator_id) REFERENCES users (id) ON DELETE CASCADE;

ALTER TABLE ai_conversations ADD FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE RESTRICT;

ALTER TABLE ai_conversations ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE INDEX ix_ai_conversations_owner_workspace ON ai_conversations (creator_id, workspace_id, id);

ALTER TABLE ai_messages ADD FOREIGN KEY(conversation_id) REFERENCES ai_conversations (id) ON DELETE CASCADE;

CREATE INDEX ix_ai_messages_conversation ON ai_messages (conversation_id, id);

ALTER TABLE ai_proposals ADD FOREIGN KEY(creator_id) REFERENCES users (id) ON DELETE CASCADE;

ALTER TABLE ai_proposals ADD FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE RESTRICT;

ALTER TABLE ai_proposals ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE INDEX ix_ai_proposals_owner_project ON ai_proposals (creator_id, workspace_id, project_id, id);

ALTER TABLE ai_usage_records ADD FOREIGN KEY(creator_id) REFERENCES users (id) ON DELETE CASCADE;

ALTER TABLE ai_usage_records ADD FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE RESTRICT;

ALTER TABLE ai_usage_records ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE INDEX ix_ai_usage_owner_workspace_created ON ai_usage_records (creator_id, workspace_id, created_at);

ALTER TABLE categories ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE UNIQUE INDEX uq_legacy_category_name ON categories (name) WHERE workspace_id IS NULL;

ALTER TABLE comment_mentions ADD FOREIGN KEY(comment_id) REFERENCES task_comments (id) ON DELETE CASCADE;

ALTER TABLE comment_mentions ADD FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE membership_events ADD FOREIGN KEY(actor_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE membership_events ADD FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE membership_events ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE RESTRICT;

ALTER TABLE notifications ADD FOREIGN KEY(actor_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE notifications ADD FOREIGN KEY(comment_id) REFERENCES task_comments (id) ON DELETE SET NULL;

ALTER TABLE notifications ADD FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE RESTRICT;

ALTER TABLE notifications ADD FOREIGN KEY(recipient_id) REFERENCES users (id) ON DELETE CASCADE;

ALTER TABLE notifications ADD FOREIGN KEY(task_id) REFERENCES tasks (id) ON DELETE SET NULL;

ALTER TABLE notifications ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE INDEX ix_notifications_recipient_workspace_created ON notifications (recipient_id, workspace_id, id);

CREATE INDEX ix_notifications_unread ON notifications (recipient_id, workspace_id, read_at, id);

ALTER TABLE project_events ADD FOREIGN KEY(actor_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE project_events ADD FOREIGN KEY(subject_user_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE project_events ADD CONSTRAINT fk_project_event_project FOREIGN KEY(workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE RESTRICT;

CREATE INDEX ix_project_events_history ON project_events (workspace_id, project_id, created_at, id);

ALTER TABLE project_memberships ADD CONSTRAINT fk_project_membership_project FOREIGN KEY(workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE RESTRICT;

ALTER TABLE project_memberships ADD CONSTRAINT fk_project_membership_workspace_member FOREIGN KEY(workspace_id, user_id) REFERENCES workspace_memberships (workspace_id, user_id) ON DELETE RESTRICT;

CREATE INDEX ix_project_memberships_workspace_project ON project_memberships (workspace_id, project_id);

CREATE INDEX ix_project_memberships_workspace_user ON project_memberships (workspace_id, user_id);

ALTER TABLE projects ADD FOREIGN KEY(created_by_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE projects ADD FOREIGN KEY(owner_user_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE projects ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE RESTRICT;

ALTER TABLE projects ADD CONSTRAINT fk_project_owner_membership FOREIGN KEY(workspace_id, id, owner_user_id) REFERENCES project_memberships (workspace_id, project_id, user_id) DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX ix_projects_workspace_owner ON projects (workspace_id, owner_user_id);

CREATE INDEX ix_projects_workspace_status ON projects (workspace_id, status);

ALTER TABLE sessions ADD FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE;

CREATE INDEX ix_sessions_expires_at ON sessions (expires_at);

CREATE INDEX ix_sessions_user_id ON sessions (user_id);

ALTER TABLE task_activity ADD FOREIGN KEY(actor_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE task_activity ADD FOREIGN KEY(task_id) REFERENCES tasks (id) ON DELETE CASCADE;

ALTER TABLE task_activity ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

ALTER TABLE task_activity ADD CONSTRAINT fk_activity_workspace_task FOREIGN KEY(workspace_id, task_id) REFERENCES tasks (workspace_id, id);

CREATE INDEX ix_activity_task_created ON task_activity (task_id, created_at);

ALTER TABLE task_comments ADD FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE task_comments ADD FOREIGN KEY(task_id) REFERENCES tasks (id) ON DELETE CASCADE;

ALTER TABLE task_comments ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

ALTER TABLE task_comments ADD CONSTRAINT fk_comment_workspace_task FOREIGN KEY(workspace_id, task_id) REFERENCES tasks (workspace_id, id);

CREATE INDEX ix_comments_task_created ON task_comments (task_id, created_at);

ALTER TABLE tasks ADD FOREIGN KEY(category_id) REFERENCES categories (id) ON DELETE RESTRICT;

ALTER TABLE tasks ADD FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE;

ALTER TABLE tasks ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

ALTER TABLE tasks ADD CONSTRAINT fk_task_assignee FOREIGN KEY(assignee_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE tasks ADD CONSTRAINT fk_task_workspace_assignee FOREIGN KEY(workspace_id, assignee_id) REFERENCES workspace_memberships (workspace_id, user_id);

ALTER TABLE tasks ADD CONSTRAINT fk_task_workspace_category FOREIGN KEY(workspace_id, category_id) REFERENCES categories (workspace_id, id);

ALTER TABLE tasks ADD CONSTRAINT fk_task_workspace_owner FOREIGN KEY(workspace_id, owner_id) REFERENCES workspace_memberships (workspace_id, user_id);

ALTER TABLE tasks ADD CONSTRAINT fk_task_workspace_project FOREIGN KEY(workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE RESTRICT;

CREATE INDEX ix_tasks_assignee ON tasks (assignee_id);

CREATE INDEX ix_tasks_category ON tasks (category_id);

CREATE INDEX ix_tasks_due_date ON tasks (due_date);

CREATE INDEX ix_tasks_owner_created ON tasks (owner_id, created_at);

CREATE INDEX ix_tasks_workspace_project ON tasks (workspace_id, project_id);

ALTER TABLE workspace_invitations ADD FOREIGN KEY(accepted_user_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE workspace_invitations ADD FOREIGN KEY(inviter_user_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE workspace_invitations ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE UNIQUE INDEX uq_pending_workspace_invitee ON workspace_invitations (workspace_id, invitee_email) WHERE status = 'pending';

ALTER TABLE workspace_memberships ADD FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE workspace_memberships ADD FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE;

CREATE INDEX ix_workspace_memberships_user_id ON workspace_memberships (user_id);

ALTER TABLE workspaces ADD FOREIGN KEY(created_by_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE workspaces ADD FOREIGN KEY(owner_user_id) REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE workspaces ADD CONSTRAINT fk_workspace_owner_membership FOREIGN KEY(id, owner_user_id) REFERENCES workspace_memberships (workspace_id, user_id) DEFERRABLE INITIALLY DEFERRED;

-- Verbatim guard from database/migrations/003_workspaces.sql
CREATE OR REPLACE FUNCTION cykeen_reject_membership_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'membership events are append-only'; END $$;
CREATE TRIGGER trg_membership_events_immutable BEFORE UPDATE OR DELETE ON membership_events
FOR EACH ROW EXECUTE FUNCTION cykeen_reject_membership_event_change();

-- Verbatim guard from database/migrations/006_projects.sql
CREATE OR REPLACE FUNCTION cykeen_reject_project_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'projects must be archived, not deleted'; END $$;
CREATE TRIGGER trg_projects_no_delete BEFORE DELETE ON projects
FOR EACH ROW EXECUTE FUNCTION cykeen_reject_project_delete();

-- Verbatim guards from migration 007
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

-- Verbatim guard from migration 008
CREATE OR REPLACE FUNCTION cykeen8_project_metadata_json() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.kind = 'metadata_changed' AND
       jsonb_typeof(NEW.metadata_payload) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'metadata event payload must be a JSON object';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg8_project_metadata_json BEFORE INSERT ON project_events
FOR EACH ROW EXECUTE FUNCTION cykeen8_project_metadata_json();
