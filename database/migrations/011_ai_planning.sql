-- Phase 7 forward-only migration 011: AI conversations, drafts and content-free usage.
-- Offline PostgreSQL reference only. Apply through the reviewed migration runner.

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
	CONSTRAINT ck_ai_conversation_revision CHECK (revision >= 0 AND revision <= 50),
	FOREIGN KEY(creator_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE RESTRICT
);

CREATE INDEX ix_ai_conversations_owner_workspace ON ai_conversations (creator_id, workspace_id, id);

CREATE TABLE ai_messages (
	id SERIAL NOT NULL,
	conversation_id INTEGER NOT NULL,
	request_id VARCHAR(36) NOT NULL,
	question VARCHAR(2000) NOT NULL,
	result JSON NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT uq_ai_message_request UNIQUE (conversation_id, request_id),
	FOREIGN KEY(conversation_id) REFERENCES ai_conversations (id) ON DELETE CASCADE
);

CREATE INDEX ix_ai_messages_conversation ON ai_messages (conversation_id, id);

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
	CONSTRAINT uq_ai_proposal_request UNIQUE (creator_id, workspace_id, request_id),
	CONSTRAINT ck_ai_proposal_status CHECK (status IN ('draft', 'approved')),
	FOREIGN KEY(creator_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE RESTRICT
);

CREATE INDEX ix_ai_proposals_owner_project ON ai_proposals (creator_id, workspace_id, project_id, id);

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
	CONSTRAINT ck_ai_usage_operation CHECK (operation IN ('plan', 'intelligence', 'message')),
	CONSTRAINT ck_ai_usage_status CHECK (status IN ('in_progress', 'succeeded', 'failed', 'discarded')),
	CONSTRAINT ck_ai_usage_input CHECK (input_tokens IS NULL OR input_tokens >= 0),
	CONSTRAINT ck_ai_usage_output CHECK (output_tokens IS NULL OR output_tokens >= 0),
	CONSTRAINT ck_ai_usage_limits CHECK (input_token_bound > 0 AND output_token_limit > 0),
	CONSTRAINT ck_ai_usage_duration CHECK (duration_ms IS NULL OR duration_ms >= 0),
	FOREIGN KEY(creator_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE,
	FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE RESTRICT,
	UNIQUE (request_id)
);

CREATE INDEX ix_ai_usage_owner_workspace_created ON ai_usage_records (creator_id, workspace_id, created_at);
