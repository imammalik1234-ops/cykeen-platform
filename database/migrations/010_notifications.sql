-- Phase 6A: notifications and validated comment mention references. Forward only.

-- The migration runner applies the equivalent reviewed metadata for SQLite/PostgreSQL.

CREATE TABLE comment_mentions (
	comment_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	email VARCHAR(254) NOT NULL,
	PRIMARY KEY (comment_id, user_id),
	FOREIGN KEY(comment_id) REFERENCES task_comments (id) ON DELETE CASCADE,
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT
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
	CONSTRAINT uq_notification_recipient_event UNIQUE (recipient_id, event_key),
	CONSTRAINT ck_notification_kind CHECK (kind IN ('task_assigned', 'task_comment', 'task_mentioned', 'project_added', 'project_role_changed')),
	CONSTRAINT ck_notification_content CHECK (length(content) BETWEEN 1 AND 600),
	FOREIGN KEY(recipient_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(actor_id) REFERENCES users (id) ON DELETE SET NULL,
	FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE RESTRICT,
	FOREIGN KEY(task_id) REFERENCES tasks (id) ON DELETE SET NULL,
	FOREIGN KEY(comment_id) REFERENCES task_comments (id) ON DELETE SET NULL
);

CREATE INDEX ix_notifications_recipient_workspace_created ON notifications (recipient_id, workspace_id, id);

CREATE INDEX ix_notifications_unread ON notifications (recipient_id, workspace_id, read_at, id);
