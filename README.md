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
├── mysql/init.sql        # creates the table on first start
└── app/
    ├── Dockerfile        # recipe for the app image
    ├── .dockerignore     # files to keep out of the image
    ├── package.json / package-lock.json
    ├── eslint.config.js  # lint rules (ESLint recommended)
    ├── server.js         # Express API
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
docker compose up -d --build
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

## Code checks (in `app/`)

```bash
npm ci              # install packages, including dev tools like ESLint
npm run check       # syntax check: can Node parse server.js?
npm run lint        # lint (ESLint): unused variables, undefined names, common mistakes
```

The syntax check only catches code that can't be parsed. Lint also catches code that parses but is probably a bug, e.g. `console.log(mesage)` (typo) → `'mesage' is not defined`. Both run in the pipeline's `Code check` job.

## Useful commands

| Command | Purpose |
| --- | --- |
| `docker compose up -d --build` | Build and start everything |
| `docker compose ps` | Status |
| `docker compose logs -f app` | App logs |
| `docker compose exec app sh` | Shell inside the app container (alpine has `sh`, not `bash`) |
| `docker compose exec mysql mysql -u root -p` | MySQL shell |
| `docker compose down` | Stop and remove containers (data is kept) |
| `docker compose down -v` | Also delete the data |

## Common issues

- **"port is already allocated"**: something else is using 3000, 3307 or 8050. In `docker-compose.yaml`, change the host-side (left) number, e.g. `"3001:3000"`.
- **Changed `.env` but the MySQL password didn't change**: the MySQL user and password are only created the first time (on an empty volume). Run `docker compose down -v` and start again (this deletes the data).
- **Page opens but is blank**: React is loaded from a CDN (esm.sh), so the browser needs internet access.
