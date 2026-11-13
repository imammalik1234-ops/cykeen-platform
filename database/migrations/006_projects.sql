CREATE TABLE projects (
    id SERIAL PRIMARY KEY,
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
    name VARCHAR(120) NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
    status VARCHAR(10) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'archived')),
    access_mode VARCHAR(10) NOT NULL DEFAULT 'workspace'
        CHECK (access_mode IN ('workspace', 'restricted')),
    created_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_project_workspace_id UNIQUE (workspace_id, id)
);
CREATE INDEX ix_projects_workspace_status ON projects(workspace_id, status);

CREATE TABLE project_memberships (
    workspace_id INTEGER NOT NULL,
    project_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role VARCHAR(10) NOT NULL CHECK (role IN ('manager', 'member')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_project_memberships PRIMARY KEY (workspace_id, project_id, user_id),
    CONSTRAINT fk_project_membership_project
        FOREIGN KEY (workspace_id, project_id)
        REFERENCES projects(workspace_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_project_membership_workspace_member
        FOREIGN KEY (workspace_id, user_id)
        REFERENCES workspace_memberships(workspace_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX ix_project_memberships_workspace_user
    ON project_memberships(workspace_id, user_id);
CREATE INDEX ix_project_memberships_workspace_project
    ON project_memberships(workspace_id, project_id);

ALTER TABLE tasks ADD COLUMN project_id INTEGER;
ALTER TABLE tasks ADD CONSTRAINT fk_task_workspace_project
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES projects(workspace_id, id) ON DELETE RESTRICT;
CREATE INDEX ix_tasks_workspace_project ON tasks(workspace_id, project_id);

CREATE OR REPLACE FUNCTION cykeen_reject_project_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'projects must be archived, not deleted'; END $$;
CREATE TRIGGER trg_projects_no_delete BEFORE DELETE ON projects
FOR EACH ROW EXECUTE FUNCTION cykeen_reject_project_delete();
