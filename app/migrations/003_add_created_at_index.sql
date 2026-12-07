-- 003: index on created_at, so sorting/filtering messages by date stays fast.
-- (MySQL has no "CREATE INDEX IF NOT EXISTS"; schema_migrations makes sure this runs once.)

CREATE INDEX idx_messages_created_at ON messages (created_at);
