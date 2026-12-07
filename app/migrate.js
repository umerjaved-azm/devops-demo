// Tiny database migration runner (no migration library needed).
//
//  1. Waits up to 30 seconds for MySQL to accept connections
//  2. Creates the schema_migrations table (the list of migrations already run)
//  3. Reads migrations/*.sql in name order (001_..., 002_..., ...)
//  4. Runs only the files that are not in schema_migrations, and records them
//
// Usage: npm run migrate   (uses the same DB_* environment variables as server.js)
// Any failure -> error message + exit code 1, so the CI/CD pipeline stops.

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const WAIT_SECONDS = 30;

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== 'false',
  multipleStatements: true, // a migration file may contain several SQL statements
};

// Try to connect once per second until MySQL is ready (or time runs out).
async function connectWithRetry() {
  for (let attempt = 1; attempt <= WAIT_SECONDS; attempt++) {
    try {
      return await mysql.createConnection(dbConfig);
    } catch (err) {
      if (attempt === WAIT_SECONDS) {
        throw new Error(`Database not reachable after ${WAIT_SECONDS} seconds: ${err.message}`, { cause: err });
      }
      console.log(`Waiting for the database (${attempt}/${WAIT_SECONDS}): ${err.code || err.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

async function main() {
  const db = await connectWithRetry();
  try {
    // The bookkeeping table: one row per migration that has already run
    await db.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const [rows] = await db.query('SELECT filename FROM schema_migrations');
    const done = new Set(rows.map((r) => r.filename));

    // Name order = run order, that is why the files start with 001, 002, ...
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      if (done.has(file)) {
        console.log(`already applied  ${file}`);
        continue;
      }
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      try {
        await db.query(sql);
      } catch (err) {
        throw new Error(`Migration ${file} failed: ${err.message}`, { cause: err });
      }
      await db.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
      console.log(`applied          ${file}`);
    }
    console.log(`Migrations done (${files.length} files).`);
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
});
