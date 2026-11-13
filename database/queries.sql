-- Learning examples: run in an isolated learning/test database, not production.
-- psql: set owner_id to an existing user ID: \set owner_id 1
-- All mutations in this demo are rolled back. Application queries use SQLAlchemy binds.
BEGIN;
INSERT INTO tasks (owner_id, title, description, status, created_at, updated_at)
VALUES (:owner_id, 'SQL practice', '', 'todo', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
RETURNING id AS practice_id \gset
SELECT id, title, status FROM tasks WHERE owner_id = :owner_id ORDER BY created_at DESC;
UPDATE tasks SET status = 'done', updated_at = CURRENT_TIMESTAMP WHERE id = :practice_id;
SELECT t.id, t.title, u.email, c.name AS category
FROM tasks t JOIN users u ON u.id = t.owner_id
LEFT JOIN categories c ON c.id = t.category_id
WHERE t.owner_id = :owner_id ORDER BY t.created_at DESC;
SELECT status, COUNT(*) AS task_count FROM tasks
WHERE owner_id = :owner_id GROUP BY status ORDER BY status;
DELETE FROM tasks WHERE id = :practice_id;
ROLLBACK;
