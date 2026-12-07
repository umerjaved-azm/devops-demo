# Docker Demo App (Node + MySQL + Mailpit)

A small app with two pages:

- `/`: a form for sending a message. The message is saved in MySQL and an email is sent to Mailpit.
- `/messages`: a list of all messages (from MySQL).

## Services

| Service | Image | Where it comes from | Port (host:container) |
| --- | --- | --- | --- |
| `app` | `docker-demo-app:local` | **Built** from `app/Dockerfile` | `3000:3000` |
| `mysql` | `mysql:8.4` | **Pulled** from Docker Hub | `127.0.0.1:${DB_PORT}:3306` (`DB_PORT` from `.env`, e.g. `3307`) |
| `mailpit` | `axllent/mailpit` | **Pulled** from Docker Hub | `8050:8025` (web page) |

## Folder structure

```text
docker-demo/
├── docker-compose.yaml   # blueprint of the whole app (3 services)
├── .env.example          # sample settings (copy it to create .env)
├── CI-CD.md              # pipeline guide (concepts + demo script)
├── .github/workflows/
│   ├── ci-cd.yml         # the pipeline: check, test, build, publish, deploy
│   └── slack-notify.yml  # Slack message, called by ci-cd.yml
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
5. (Optional) HeidiSQL/DBeaver: host `127.0.0.1`, port = `DB_PORT` from `.env` (e.g. `3307`), user/password from `.env` → `messages` table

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

## CI/CD pipeline

File: [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml). Full guide: [CI-CD.md](CI-CD.md).

```text
check ──┐
        ├──> build ──> deploy-codespace ──> notify-slack   (push to main)
test  ──┤
        └──> publish-image                                 (push to develop)
```

| Job | What it does |
| --- | --- |
| `check` | `npm run check` (syntax) + `npm run lint` (ESLint) |
| `test` | Runs the migrations on a fresh MySQL, starts the app, runs the 5 integration tests (with Mailpit) |
| `build` | Builds the Docker image (no push) |
| `publish-image` | Pushes the image to Docker Hub |
| `deploy-codespace` | Deploys to the GitHub Codespace (see "Deploy") |
| `notify-slack` | Posts the result to Slack (code in `slack-notify.yml`) |

**What runs when:**

| Event | Jobs |
| --- | --- |
| Pull request to `main` or `develop` | `check`, `test`, `build` (never deploys or publishes) |
| Push to `develop` | `check`, `test`, `build`, `publish-image` |
| Push to `main`, or Actions > CI/CD > **Run workflow** on `main` | `check`, `test`, `build`, `deploy-codespace`, `notify-slack` |
| Push to `feature/...` | nothing (open a PR to run the checks) |

If `check` or `test` fails, the later jobs are skipped, so broken code is never published or deployed.

**Docker Hub image:** every push to `develop` publishes `<user>/devops-demo-app` with two tags: `develop` (always the latest build) and `develop-<sha>` (one fixed commit, never changes).

```bash
docker pull <user>/devops-demo-app:develop
```

**GitHub secrets** (repo > Settings > Secrets and variables > Actions > Repository secrets; names only, never write the values in a file):

| Secret | Used by |
| --- | --- |
| `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` | `publish-image` (token = Docker Hub access token, not the password) |
| `SLACK_WEBHOOK_URL` | `notify-slack` (missing = only a warning) |
| `DB_PASSWORD`, `MYSQL_ROOT_PASSWORD` | `test` (CI database) and `deploy-codespace` (the server) |

**GitHub Variables** (same page, **Variables** tab; not secret, so they stay readable in the logs):

| Variable | Used by | Example |
| --- | --- | --- |
| `DB_NAME` | `test` (CI MySQL + app) and `deploy-codespace` | `demo` |
| `DB_USER` | `test` (CI MySQL + app) and `deploy-codespace` | `demo` |
| `DB_PORT` | MySQL's port outside its container: on the CI runner (`test`) and on the server, `127.0.0.1` only (`deploy-codespace`) | `3306` |

Why not secrets? A secret's value is hidden as `***` everywhere in the logs, so a secret `DB_NAME=demo` would also turn `docker-demo-app` into `docker-***-app`. And GitHub doesn't allow secrets in `ports:`. The app container itself always talks to MySQL on `3306` inside the compose network; `DB_PORT` is only the port outside.

**Where the passwords come from:**

| Where | Source |
| --- | --- |
| Your computer | `.env` (copied from `.env.example`, never committed) |
| CI (`test` job) | GitHub Secrets |
| Server (`deploy-codespace`) | GitHub Secrets. The deploy job sets them as environment variables, and `docker compose` uses those **before** any `.env` file. |

No password is written in the workflow files.

> **First time on an existing server:** MySQL creates its user and password only once, when its volume is empty. The `DB_PASSWORD` and `MYSQL_ROOT_PASSWORD` secrets must therefore have **the same values** as the Codespace's current `.env`. Otherwise the app can't log in to the existing database. (Changing them later means changing the password inside MySQL too, or `docker compose down -v`, which deletes the data.)

## Deploy (to the GitHub Codespace)

**How code reaches the live app:**

```text
feature/... ──PR──> develop ──PR──> main ──> deploy-codespace
```

1. Work on a `feature/...` branch, open a PR to `develop`. `check`, `test` and `build` must be green, then merge.
2. Open a PR from `develop` to `main` and merge it. Choose **Create a merge commit** (not "Squash"), otherwise the next `develop` → `main` merge gets conflicts.
3. The push to `main` starts the pipeline. After `check`, `test` and `build` pass, `deploy-codespace` runs **inside the Codespace** on the self-hosted runner.

**What the deploy job does** (in `/workspaces/devops-demo`):

1. Checks that the `DB_PASSWORD` / `MYSQL_ROOT_PASSWORD` secrets and the `DB_NAME` / `DB_USER` variables are set (otherwise it stops before changing anything).
2. `git fetch origin main` + `git reset --hard origin/main`: the Codespace's code becomes exactly `main`.
3. `docker compose build app`: builds the new image (the running app is not touched yet).
4. `docker compose up -d --wait mysql mailpit`: starts the database and waits until it is healthy.
5. `docker compose run --rm app npm run migrate`: applies new migrations. If this fails, the deploy stops and **the old app keeps running**.
6. `docker compose up -d app`: replaces the app container with the new image.
7. Health check: `/health` must answer within 30 seconds, otherwise the job fails and prints the app logs.
8. `notify-slack` posts the result: green = deployed, red = failed, grey = cancelled, yellow = skipped.

**Before a deploy, the runner must be running** in the Codespace. After every Codespace restart:

```bash
cd ~/actions-runner && nohup ./run.sh > runner.log 2>&1 &
```

If the runner is stopped, the deploy job waits in the queue ("Waiting for a runner", up to 24 hours) and the Slack message only arrives after that job finishes or is cancelled.

## Rollback

Something broke after a deploy. Choose one:

**1. Revert the commit (recommended).** It is recorded in git and the pipeline deploys it like any other change:

```bash
git checkout main
git pull
git log --oneline              # find the commit that broke it
git revert <bad sha>           # new commit that undoes it (a merge commit needs: git revert -m 1 <sha>)
git push origin main           # pipeline runs → deploy-codespace deploys the old code
```

If `main` is protected, do the revert on a branch and open a PR to `main`. Then also bring the revert into `develop`.

**2. Quick fix in the Codespace (emergency only).** Runs the last good commit right away, without the pipeline. Outside the pipeline there are no GitHub Secrets, so `docker compose` needs the passwords from a `.env` in `/workspaces/devops-demo` (same values as the secrets) or exported in the terminal:

```bash
cd /workspaces/devops-demo
git log --oneline origin/main  # find the last good commit
git reset --hard <good sha>    # .env is not tracked, so it is kept
docker compose build app       # passwords: from .env, or export DB_PASSWORD=... first
docker compose up -d app
curl -s http://localhost:3000/health
```

This is temporary: the next deploy resets the Codespace to `main` again. Do option 1 as well.

**3. Docker Hub image (from `develop`).** Every `develop` build keeps its own fixed tag, so an older build can be run again:

```bash
docker pull <user>/devops-demo-app:develop-<good sha>
```

Run it with the same settings (`DB_HOST`, `DB_PASSWORD`, `SMTP_HOST`, ...) as the current app container. Details: [CI-CD.md](CI-CD.md), "Docker Hub image".

**The database is not rolled back.** Going back to old code does not undo a migration that already ran. If a migration caused the problem, write a new migration that fixes it (see "Database migrations"). Old code must still work with the newer tables.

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

- **"port is already allocated"**: something else is using 3000, `DB_PORT` or 8050. For MySQL, change `DB_PORT` in `.env`. For the others, change the host-side (left) number in `docker-compose.yaml`, e.g. `"3001:3000"`.
- **"required variable DB_PORT is missing a value"**: your `.env` is older than `.env.example`. Add `DB_PORT=3307` to `.env`.
- **Changed `.env` but the MySQL password didn't change**: the MySQL user and password are only created the first time (on an empty volume). Run `docker compose down -v` and start again with the Step 3 commands, including the migrations (this deletes the data).
- **Page opens but is blank**: React is loaded from a CDN (esm.sh), so the browser needs internet access.
