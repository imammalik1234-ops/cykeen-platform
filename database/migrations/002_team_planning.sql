-- Executed transactionally by backend.migrations after acquiring an advisory lock.
-- Original task status 'done' remains unchanged and is labeled Completed in the UI.
ALTER TABLE users ADD COLUMN IF NOT EXISTS demo_key VARCHAR(80);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS priority VARCHAR(10) NOT NULL DEFAULT 'medium';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS assignee_id INTEGER;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS demo_key VARCHAR(80);
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS ck_task_status;
ALTER TABLE tasks ADD CONSTRAINT ck_task_status CHECK (status IN ('todo','in_progress','review','done'));
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS ck_task_priority;
ALTER TABLE tasks ADD CONSTRAINT ck_task_priority CHECK (priority IN ('low','medium','high','critical'));
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_task_assignee' AND conrelid='tasks'::regclass) THEN
        ALTER TABLE tasks ADD CONSTRAINT fk_task_assignee FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL;
    END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS users_demo_key_key ON users (demo_key);
CREATE UNIQUE INDEX IF NOT EXISTS tasks_demo_key_key ON tasks (demo_key);
CREATE INDEX IF NOT EXISTS ix_tasks_assignee ON tasks (assignee_id);
CREATE INDEX IF NOT EXISTS ix_tasks_due_date ON tasks (due_date);
