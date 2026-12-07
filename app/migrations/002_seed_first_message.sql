-- 002: the first demo message.
-- Inserted only if it is not there yet, so a database that init.sql already
-- filled does not get a duplicate.

INSERT INTO messages (name, email, message)
SELECT 'Docker Demo', 'demo@example.com', 'First message: created by a database migration.'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM messages WHERE name = 'Docker Demo' AND email = 'demo@example.com'
);
