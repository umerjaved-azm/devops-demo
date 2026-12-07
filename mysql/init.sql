-- This file runs only the first time, when the mysql-data volume is empty.
-- The MySQL image automatically runs the .sql files in /docker-entrypoint-initdb.d/.

CREATE TABLE IF NOT EXISTS messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO messages (name, email, message)
VALUES ('Docker Demo', 'demo@example.com', 'First message: created by database init.sql.');
