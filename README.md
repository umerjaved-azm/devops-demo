# Docker Demo App (Node + MySQL + Mailpit)

A small app with two pages:

- `/`: a form for sending a message. The message is saved in MySQL and an email is sent to Mailpit.
- `/messages`: a list of all messages (from MySQL).

## Services

| Service | Image | Where it comes from | Port (host:container) |
| --- | --- | --- | --- |
| `app` | `docker-demo-app:local` | **Built** from `app/Dockerfile` | `3000:3000` |
| `mysql` | `mysql:8.4` | **Pulled** from Docker Hub | `127.0.0.1:3307:3306` |
| `mailpit` | `axllent/mailpit` | **Pulled** from Docker Hub | `8050:8025` (web page) |

## Folder structure

```text
docker-demo/
├── docker-compose.yaml   # blueprint of the whole app (3 services)
├── .env.example          # sample settings (copy it to create .env)
└── app/
    ├── Dockerfile        # recipe for the app image
    ├── .dockerignore     # files to keep out of the image
    ├── package.json / package-lock.json
    ├── eslint.config.js  # lint rules (ESLint recommended)
    ├── server.js         # Express API
    ├── migrate.js        # runs the database migrations (npm run migrate)
    ├── migrations/       # numbered .sql files: 001_..., 002_..., ...
    └── public/           # React pages (index.html, app.js)
```

---

## Assignment, step by step

### Step 0: Preparation

1. Install Docker Desktop and make sure it is running.
2. In the project folder, copy `.env.example` to `.env` and set the passwords.

```bash
cp .env.example .env        # Windows PowerShell: copy .env.example .env
```

### Step 1: Understand the Dockerfile

Each line in `app/Dockerfile` has a comment above it explaining what it does: `FROM`, `WORKDIR`, `COPY`, `RUN`, `USER`, `EXPOSE`, `CMD`. Explain each line in your own words.

### Step 2: Build the image and run a single container (with port mapping)

```bash
cd app
docker build -t docker-demo-app:1.0.0 .
docker images                                  # the new image will be listed
docker run -d --name demo-test -p 3000:3000 docker-demo-app:1.0.0
docker ps
```

Browser: `http://localhost:3000`. The page will open, but sending a message will give a database error because MySQL isn't running yet. **This is the reason for Step 3:** the app needs its dependency.

Clean up:

```bash
docker stop demo-test
docker rm demo-test
cd ..
```

### Step 3: App + MySQL + Mailpit together with Docker Compose

```bash
docker compose build app                       # build the app image
docker compose up -d --wait mysql mailpit      # start the database, wait until it is healthy
docker compose run --rm app npm run migrate    # create the tables (see "Database migrations")
docker compose up -d app                       # start the app
docker compose ps                 # all three "running", mysql "healthy"
docker compose logs -f app        # "App running on port 3000" (Ctrl+C to exit)
```

### Step 4: End-to-end check

1. `http://localhost:3000/health` → `{"status":"ok","database":"connected"}`
2. `http://localhost:3000` → fill in the form and submit → green success message
3. `http://localhost:3000/messages` → your message appears in the list
4. `http://localhost:8050` → your email in Mailpit
5. (Optional) HeidiSQL/DBeaver: host `127.0.0.1`, port `3307`, user/password from `.env` → `messages` table

**Volume test:** run `docker compose down`, then `docker compose up -d` → the messages are still there (the data lives in the `mysql-data` volume). `docker compose down -v` deletes everything.

---

## Database migrations

A **migration** is a small, numbered SQL file that changes the database one step at a time (create a table, add a column, add an index). The files live in `app/migrations/` and `npm run migrate` (`app/migrate.js`) applies them:

- It keeps a list of what already ran in the `schema_migrations` table.
- It runs the `.sql` files in name order and **only the ones not in that list**, so running it twice is safe (everything shows `already applied`).
- If a migration fails, it prints the error and exits with code 1, so the pipeline stops.

**Adding a change:** create the next file, e.g. `app/migrations/004_add_phone_column.sql`, and push. **Never edit a file that has already run**: databases that already applied it will not run it again, so the change would never reach them.

**Why before the app?** In the deploy, migrations run after MySQL is up and **before** the new app starts. The new code expects the new columns/tables; if the migration fails, the deploy stops and the old app keeps running.

**Careful with MySQL:** `CREATE TABLE`, `ALTER TABLE` and `CREATE INDEX` commit automatically, so a transaction **cannot roll them back**. Keep each migration small (one change per file) and take a backup before running migrations in production.

**Rollback:** don't undo or edit an old migration. Write a new "fix" migration (e.g. `005_drop_phone_column.sql`) that moves the database forward to the state you want.

## Code checks (in `app/`)

```bash
npm ci              # install packages, including dev tools like ESLint
npm run check       # syntax check: can Node parse server.js?
npm run lint        # lint (ESLint): unused variables, undefined names, common mistakes
```

The syntax check only catches code that can't be parsed. Lint also catches code that parses but is probably a bug, e.g. `console.log(mesage)` (typo) → `'mesage' is not defined`. Both run in the pipeline's `Code check` job.

## Docker Hub image (from `develop`)

Every push to `develop` publishes the app image to Docker Hub with two tags: `develop` (always the latest build) and `develop-<sha>` (one fixed commit, used for rollback).

```bash
docker pull <user>/devops-demo-app:develop
```

The pipeline needs two GitHub secrets: `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`. Details and rollback: [CI-CD.md](CI-CD.md), "Docker Hub image".

## Useful commands

| Command | Purpose |
| --- | --- |
| `docker compose up -d --build` | Build and start everything (run the migrations first on a new database) |
| `docker compose run --rm app npm run migrate` | Apply pending database migrations |
| `docker compose ps` | Status |
| `docker compose logs -f app` | App logs |
| `docker compose exec app sh` | Shell inside the app container (alpine has `sh`, not `bash`) |
| `docker compose exec mysql mysql -u root -p` | MySQL shell |
| `docker compose down` | Stop and remove containers (data is kept) |
| `docker compose down -v` | Also delete the data |

## Common issues

- **"port is already allocated"**: something else is using 3000, 3307 or 8050. In `docker-compose.yaml`, change the host-side (left) number, e.g. `"3001:3000"`.
- **Changed `.env` but the MySQL password didn't change**: the MySQL user and password are only created the first time (on an empty volume). Run `docker compose down -v` and start again with the Step 3 commands, including the migrations (this deletes the data).
- **Page opens but is blank**: React is loaded from a CDN (esm.sh), so the browser needs internet access.
