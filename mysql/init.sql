-- Yeh file sirf pehli dafa chalti hai, jab mysql-data volume khaali ho.
-- MySQL image /docker-entrypoint-initdb.d/ folder ki .sql files khud chalati hai.

CREATE TABLE IF NOT EXISTS messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO messages (name, email, message)
VALUES ('Docker Demo', 'demo@example.com', 'Pehla message: database init.sql se bana.');
