CREATE TABLE workspaces (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) NOT NULL UNIQUE,
    owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_by_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_workspace_owner_ref UNIQUE (id, owner_user_id)
);
CREATE TABLE workspace_memberships (
    id SERIAL PRIMARY KEY,
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role VARCHAR(10) NOT NULL CHECK (role IN ('admin', 'member')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_membership_workspace_user UNIQUE (workspace_id, user_id)
);
ALTER TABLE workspaces ADD CONSTRAINT fk_workspace_owner_membership
    FOREIGN KEY (id, owner_user_id)
    REFERENCES workspace_memberships(workspace_id, user_id)
    DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE membership_events (
    id SERIAL PRIMARY KEY,
    workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('added', 'removed', 'role_changed', 'owner_transferred')),
    old_role VARCHAR(10), new_role VARCHAR(10),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS task_comments (
    id SERIAL PRIMARY KEY,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS task_activity (
    id SERIAL PRIMARY KEY,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('created','assigned','status_changed')),
    detail VARCHAR(250) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Only exact known fixture pairs are transformed. Any ambiguity aborts this transaction.
DO $$
DECLARE n INTEGER;
BEGIN
    SELECT count(*) INTO n FROM users WHERE email IN
      ('demo.admin@cykeen.example','demo.alex@cykeen.example','demo.maya@cykeen.example','demo.sam@cykeen.example');
    IF n > 0 THEN RAISE EXCEPTION 'CYKEEN demo email collision'; END IF;
    IF EXISTS (SELECT 1 FROM users WHERE
      (email='demo.admin@apexium.example' AND (demo_key IS DISTINCT FROM 'apexium-demo-v1/user/0' OR role<>'admin')) OR
      (email='demo.alex@apexium.example' AND (demo_key IS DISTINCT FROM 'apexium-demo-v1/user/1' OR role<>'user')) OR
      (email='demo.maya@apexium.example' AND (demo_key IS DISTINCT FROM 'apexium-demo-v1/user/2' OR role<>'user')) OR
      (email='demo.sam@apexium.example' AND (demo_key IS DISTINCT FROM 'apexium-demo-v1/user/3' OR role<>'user')) OR
      (demo_key='apexium-demo-v1/user/0' AND (email IS DISTINCT FROM 'demo.admin@apexium.example' OR role<>'admin')) OR
      (demo_key='apexium-demo-v1/user/1' AND (email IS DISTINCT FROM 'demo.alex@apexium.example' OR role<>'user')) OR
      (demo_key='apexium-demo-v1/user/2' AND (email IS DISTINCT FROM 'demo.maya@apexium.example' OR role<>'user')) OR
      (demo_key='apexium-demo-v1/user/3' AND (email IS DISTINCT FROM 'demo.sam@apexium.example' OR role<>'user'))
    ) THEN RAISE EXCEPTION 'unexpected legacy demo account data'; END IF;
    UPDATE users SET email = replace(email, '@apexium.example', '@cykeen.example'),
      demo_key = replace(demo_key, 'apexium-demo-v1/', 'cykeen-demo-v1/')
    WHERE (email='demo.admin@apexium.example' AND demo_key='apexium-demo-v1/user/0' AND role='admin') OR
      (email='demo.alex@apexium.example' AND demo_key='apexium-demo-v1/user/1' AND role='user') OR
      (email='demo.maya@apexium.example' AND demo_key='apexium-demo-v1/user/2' AND role='user') OR
      (email='demo.sam@apexium.example' AND demo_key='apexium-demo-v1/user/3' AND role='user');
    UPDATE tasks SET demo_key = replace(demo_key, 'apexium-demo-v1/', 'cykeen-demo-v1/')
      WHERE demo_key LIKE 'apexium-demo-v1/task/%%';
END $$;

DO $$
DECLARE owner_id INTEGER;
BEGIN
    owner_id := current_setting('cykeen.legacy_workspace_owner_id')::INTEGER;
    IF NOT EXISTS (SELECT 1 FROM users WHERE id=owner_id AND role='admin') THEN
        RAISE EXCEPTION 'legacy workspace owner must be an existing administrator';
    END IF;
    INSERT INTO workspaces(name, slug, owner_user_id, created_by_id)
      VALUES ('CYKEEN Demo Workspace', 'cykeen-demo-workspace', owner_id, owner_id);
    INSERT INTO workspace_memberships(workspace_id,user_id,role)
      SELECT 1, id, CASE WHEN role='admin' AND id<>owner_id THEN 'admin' ELSE 'member' END FROM users;
END $$;
SELECT setval(pg_get_serial_sequence('workspaces', 'id'), (SELECT MAX(id) FROM workspaces), true);

ALTER TABLE categories ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE tasks ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE task_comments ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE task_activity ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
UPDATE categories SET workspace_id=1;
UPDATE tasks SET workspace_id=1;
UPDATE task_comments SET workspace_id=1;
UPDATE task_activity SET workspace_id=1;
ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_name_key;
ALTER TABLE categories ADD CONSTRAINT uq_category_workspace_id UNIQUE(workspace_id,id);
ALTER TABLE categories ADD CONSTRAINT uq_category_workspace_name UNIQUE(workspace_id,name);
CREATE UNIQUE INDEX uq_legacy_category_name ON categories(name) WHERE workspace_id IS NULL;
ALTER TABLE tasks ADD CONSTRAINT uq_task_workspace_id UNIQUE(workspace_id,id);
ALTER TABLE tasks ADD CONSTRAINT fk_task_workspace_owner FOREIGN KEY(workspace_id,owner_id) REFERENCES workspace_memberships(workspace_id,user_id);
ALTER TABLE tasks ADD CONSTRAINT fk_task_workspace_assignee FOREIGN KEY(workspace_id,assignee_id) REFERENCES workspace_memberships(workspace_id,user_id);
ALTER TABLE tasks ADD CONSTRAINT fk_task_workspace_category FOREIGN KEY(workspace_id,category_id) REFERENCES categories(workspace_id,id);
ALTER TABLE task_comments ADD CONSTRAINT fk_comment_workspace_task FOREIGN KEY(workspace_id,task_id) REFERENCES tasks(workspace_id,id);
ALTER TABLE task_activity ADD CONSTRAINT fk_activity_workspace_task FOREIGN KEY(workspace_id,task_id) REFERENCES tasks(workspace_id,id);
CREATE INDEX IF NOT EXISTS ix_comments_task_created ON task_comments(task_id,created_at);
CREATE INDEX IF NOT EXISTS ix_activity_task_created ON task_activity(task_id,created_at);

CREATE OR REPLACE FUNCTION cykeen_reject_membership_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'membership events are append-only'; END $$;
CREATE TRIGGER trg_membership_events_immutable BEFORE UPDATE OR DELETE ON membership_events
FOR EACH ROW EXECUTE FUNCTION cykeen_reject_membership_event_change();
