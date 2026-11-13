-- Forward-only project metadata audit extension. Apply only through the runner.
-- Existing event rows and append-only guards remain in place throughout this
-- PostgreSQL transaction. SQLite uses the equivalent locked rebuild helper.
ALTER TABLE project_events ADD COLUMN metadata_payload JSONB;
ALTER TABLE project_events DROP CONSTRAINT ck_project_event_payload;
ALTER TABLE project_events ADD CONSTRAINT ck_project_event_payload CHECK (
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
);
ALTER TABLE project_events ADD CONSTRAINT ck_project_event_metadata_payload CHECK (
    (kind = 'metadata_changed' AND metadata_payload IS NOT NULL) OR
    (kind <> 'metadata_changed' AND metadata_payload IS NULL)
);
-- BEGIN GUARDS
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
