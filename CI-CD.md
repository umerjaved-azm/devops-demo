# CI/CD with GitHub Actions: demo guide

Pipeline file: [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml)

```text
check ──┐
        ├──> build ──> deploy-codespace ──> notify-slack   (push to main)
test  ──┤
        └──> publish-image                (push to develop)
```

- **check:** quick code checks: syntax check + lint (ESLint)
- **test:** 5 integration tests against a real MySQL + Mailpit
- **build:** checks that the Docker image builds (no push)
- **publish-image:** pushes the app image to Docker Hub (only on a push to `develop`, never on a PR)
- **deploy-codespace:** deploys the app to the GitHub Codespace (only on push to `main` or a manual run on `main`). It builds the image inside the Codespace and does not use Docker Hub.
- **notify-slack:** after every `main` run, posts the result to Slack, whatever happened (`if: always()`): green = deployed, red = deploy failed or an earlier job failed, grey = cancelled, yellow = skipped. The message lists each job's result, the commit and a link to the run. Needs the `SLACK_WEBHOOK_URL` secret; without it the job only prints a warning. The Slack code is in a separate file, [`.github/workflows/slack-notify.yml`](.github/workflows/slack-notify.yml) (a **reusable workflow**, `on: workflow_call`); `ci-cd.yml` only calls it and passes each job's result. If the self-hosted runner is stopped, the deploy job waits in the queue (up to 24 hours), so the message only arrives once that job finishes or is cancelled.

### Docker Hub image (`develop`)

Every push to `develop` (after `check` and `test` pass) pushes the image `<user>/devops-demo-app` with two tags:

| Tag | Meaning |
| --- | --- |
| `develop` | Always the **latest** `develop` build. It moves to the new image on every push. |
| `develop-<sha>` | Fixed tag for **one commit** (short commit id, e.g. `develop-29e40e6`). It never changes. |

```bash
docker pull <user>/devops-demo-app:develop
```

**Rollback:** find the last good commit (`git log --oneline` or the tag list on Docker Hub), then run that fixed tag instead of `develop`, with the same settings as the current app container (`DB_HOST`, `DB_PASSWORD`, `SMTP_HOST`, ...). Only the tag changes:

```bash
docker pull <user>/devops-demo-app:develop-<old sha>
docker run -d -p 3000:3000 -e DB_HOST=... -e DB_PASSWORD=... <user>/devops-demo-app:develop-<old sha>
```

**Required GitHub secrets** (repo > Settings > Secrets and variables > Actions > **Repository secrets**): `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (a Docker Hub access token with Read & Write, not your password). Never write their values in a file. Because the username is a secret, the log shows the image name as `***/devops-demo-app`.

### Syntax check vs lint

| Step | Command | What it catches |
| --- | --- | --- |
| Syntax check | `npm run check` (`node --check server.js`) | Code that can't even be parsed: missing brackets, typos in keywords. Only `server.js`. |
| Lint | `npm run lint` (`eslint .`) | Code that parses but is probably wrong: unused variables, undefined names (e.g. a typo like `mesage`), unreachable code. All JS files. |

Example: `console.log(mesage)` passes the syntax check but fails lint with `'mesage' is not defined`. Without lint, this bug would only show up when that line runs. Lint uses only ESLint's recommended rules (config: `app/eslint.config.js`). ESLint is a dev dependency, so it is **not** in the Docker image (`npm ci --omit=dev`).

---

## 1. What is CI/CD and why?

- **CI (Continuous Integration):** on every push or PR the code is built and tested **automatically**.
- **CD (Continuous Delivery/Deployment):** once the tests pass, the code reaches an environment (staging, production) **automatically**.

**Benefits:**
- **Fast feedback:** mistakes show up within minutes, not on release day.
- **Fewer broken merges:** if a test fails, the PR does not get merged.
- **The same deploy every time:** no manual steps, so fewer mistakes.

## 2. The workflow file

GitHub treats every `.yml` file in the `.github/workflows/` folder as a workflow. Structure:

```yaml
name: CI/CD        # name (shown in the Actions tab)
on: ...            # when it runs (events)
env: ...           # variables for all jobs
jobs:              # the work
  check:
    runs-on: ...   # which machine
    steps: ...     # one step at a time
```

## 3. Events and triggers

```yaml
on:
  push:
    branches: [main, develop]     # only pushes to these branches
  pull_request:
    branches: [main, develop]     # PRs targeting these branches
  workflow_dispatch:              # "Run workflow" button
```

- Push to a `feature/...` branch → the workflow does **not** run (branch filter).
- Open a PR from `feature` to `develop` → it runs.
- `workflow_dispatch` → Actions tab > CI/CD > **Run workflow**.

## 4. Jobs and steps: parallel vs sequence

- **Job** = a group of work on its own machine (runner). **Step** = one task inside a job.
- Jobs run **in parallel** by default: `check` and `test`.
- `needs:` creates a **sequence**: `build` has `needs: [check, test]`, so `build` runs only if both pass. If either fails → `build` and `deploy` are **skipped**.

## 5. Runners

- `runs-on: ubuntu-latest` = **GitHub-hosted** runner: a clean Ubuntu machine from GitHub, new for every job, discarded afterwards.
- Other OSes: `windows-latest`, `macos-latest`, or a pinned version such as `ubuntu-24.04`.
- **Self-hosted** runner: connect your own server to GitHub (`runs-on: self-hosted`). When: deploying inside a company network, special hardware, or to reduce cost.
- This project uses **both**: `check`, `test` and `build` run on `ubuntu-latest`; `deploy-codespace` runs on a self-hosted runner inside the Codespace (`runs-on: self-hosted`).

## 6. Marketplace actions vs your own shell commands

| Type | Example | Purpose |
| --- | --- | --- |
| Marketplace action (`uses:`) | `actions/checkout@v6` | Bring the repo code onto the runner |
| | `actions/setup-node@v6` | Install Node + npm cache |
| | `actions/upload-artifact@v6` | Save files with the run |
| | `docker/build-push-action@v7` | Build the image |
| Your own command (`run:`) | `npm ci`, `npm test`, `git reset`, `docker compose up` | What you would run in a terminal |

`@v6` = the action's **major version**. Pinning it means a new version of the action can't suddenly break your pipeline.

## 7. Secrets and variables

- **Secret** (`secrets.NAME`): confidential, shown as `***` in logs, and nobody can view it after it is set.
- **Variable** (`vars.NAME`): a non-confidential setting, visible in plain text.
- Passwords are **never** written in the YAML file, not even CI's test database password.
- Secrets used: `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (for `publish-image`), `SLACK_WEBHOOK_URL` (for `notify-slack`), and `DB_PASSWORD` + `MYSQL_ROOT_PASSWORD` (for `test` and `deploy-codespace`).
- Variables used: `DB_NAME`, `DB_USER` (for `test` and `deploy-codespace`) and `DB_PORT` (MySQL's port outside its container, for `test` and `deploy-codespace`; `docker-compose.yaml` uses it too). They are variables, not secrets: a secret is masked as `***` everywhere in the logs (a secret `demo` would also hide part of `docker-demo-app`), and `ports:` doesn't accept secrets.
- **On the server**, the deploy job puts the passwords in its `env:`; `docker compose` uses shell variables before the `.env` file, so the server's passwords come from GitHub Secrets. **Locally** there are no GitHub Secrets: `docker compose` reads `.env`.

## 8. Environments (`staging`)

```yaml
deploy-codespace:
  environment: staging
```

- An environment can have **its own secrets/variables** (e.g. staging and production use different ones). Here it is used only for the optional approval and the deploy history.
- **Required reviewers:** someone's **approval** is required before deploying. The run pauses at "Waiting for review" and continues once a reviewer clicks **Approve**. (Free on public repos. On private repos this feature may require a paid GitHub plan.)
- The repo's **Environments** page shows the history of every deploy.

## 9. Service containers

In the `test` job, `mysql:8.4` and `axllent/mailpit` are listed under `services:`. GitHub starts these containers before the job begins, waits for the healthcheck (`mysqladmin ping`) to pass, and removes them when the job ends. Just like `docker compose`, but inside CI. The tests save a message in this **real** database and check the email through Mailpit's API.

### Database migrations

The tables are created by **migrations** (`app/migrations/*.sql`, applied by `npm run migrate`), not by an init script. Details and rules: README, "Database migrations".

- **`test` job:** the "Run migrations" step runs on the empty service-container MySQL, **before** the app starts.
- **`deploy-codespace` job:** build the app image → start MySQL and Mailpit (wait until healthy) → **Run database migrations** (`docker compose run --rm app npm run migrate`) → start the app → health check.
- **Why before the app:** the new code needs the new schema. If a migration fails, the job stops and the old app keeps running.
- In the log, each file shows `applied` (ran now) or `already applied` (ran in an earlier deploy). A new `004_...sql` file shows up as the only `applied` line.
- MySQL can't roll back `ALTER`/`CREATE TABLE` in a transaction: keep migrations small, back up before production, and fix mistakes with a **new** migration instead of editing an old one.

## 10. Caching and artifacts

- **npm cache:** `cache: npm` in `setup-node`. The first run downloads the packages, later runs use the cache. Look for "Cache restored" in the log.
- **Docker layer cache:** `cache-from/cache-to: type=gha`. Later `build` runs reuse the layers. It's the same layer cache, just stored on GitHub.
- **Artifact:** `test-results.xml` (JUnit report). Download it from **Artifacts** at the bottom of the run page. It is uploaded even when tests fail (`if: always()`).

**Cache vs artifact:** cache = **speed** between runs (you don't download it). Artifact = the run's **output**, for people to download.

## 11. Reading a failed run, re-runs, required checks

- **Logs:** Actions tab > run > red job > open the red step. The error is there. The `test` job also shows an "App logs" step.
- **Re-run:** "Re-run failed jobs" (only the failed ones) or "Re-run all jobs". Useful for flaky issues (network).
- **Required status checks:** Settings > Branches (or Rules) > rule for `main` > **Require status checks to pass** > choose `Integration tests`, `Code check`, `Docker image build`. Now a PR with a red pipeline **cannot be merged**.

---

## One-time setup (on GitHub)

1. **Codespace:** open a Codespace on the repo. The project is in `/workspaces/devops-demo`. The deploy gets the passwords from GitHub Secrets (step 7), so no `.env` is needed there. Keep one only if you run `docker compose` by hand in the Codespace, and never commit it.
2. **Self-hosted runner in the Codespace:** repo > Settings > Actions > Runners > **New self-hosted runner** > Linux, x64. Run the commands GitHub shows in the Codespace terminal. Press Enter for all `./config.sh` questions. Start it in the background:
   ```bash
   nohup ./run.sh > runner.log 2>&1 &
   ```
   The runner must show as **Idle** on the Runners page. After every Codespace restart, start it again with the same command.
3. **Environment:** repo > Settings > Environments > **New environment** > name it `staging`. (Optional) **Required reviewers** > yourself.
4. Create the `develop` branch:
   ```bash
   git checkout -b develop
   git push -u origin develop
   ```
5. Add branch protection (section 11) on `main`.
6. **Docker Hub secrets** (for `publish-image`): hub.docker.com > Account settings > Personal access tokens > **Generate** (Read & Write). Then repo > Settings > Secrets and variables > Actions > **New repository secret**: `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`. Repository secrets, not `staging` environment secrets: this job has no `environment`.
7. **Database secrets** (for `test` and `deploy-codespace`): repo > Settings > Secrets and variables > Actions > **New repository secret**: `DB_PASSWORD` and `MYSQL_ROOT_PASSWORD`. They must be **repository** secrets, because the `test` job has no `environment`. If the Codespace's MySQL already has data, use **the same values** as its current `.env` (MySQL sets the password only on an empty volume). Then the **Variables** tab > **New repository variable**: `DB_NAME`, `DB_USER` (same values as the Codespace's current `.env`) and `DB_PORT` (e.g. `3306`; used by the `test` job and by `docker-compose.yaml` on the server). All three are required.

---

## Demo script

1. **Feature branch + PR:**
   ```bash
   git checkout develop
   git checkout -b feature/demo-change
   # change a line in the README
   git commit -am "Update README"
   git push -u origin feature/demo-change
   ```
   Open a PR to `develop` on GitHub → `check` and `test` run in parallel, then `build`. `deploy-codespace` does **not** run (it's a PR).
2. **Show a failure:** in `app/test/api.test.js` change `assert.strictEqual(res.status, 400)` to `401`, push → `test` is red, `build` is skipped, the PR's merge button is blocked (if the required check is set). Open the log and show the error. Change it back to `400`, push → green.
3. **Merge → CD:** merge the PR into `develop` → the pipeline runs, but no deploy (only `main` deploys). Then open a PR from `develop` to `main` and merge it → push event on `main` → all four jobs → `deploy-codespace` (click Approve if approval is set) → refresh the Codespace URL and the change is live.
4. **Artifacts and cache:** download `test-results` from the run page. Show the cache restore in the "Set up Node" step's log.
5. **Manual run:** Actions > CI/CD > Run workflow > branch `main` (a manual run deploys only from `main`).
6. **Lint failure:** in `app/server.js` add an unused variable (e.g. `const unused = 1;`), push → the **Lint** step in `Code check` is red, `build` is skipped. The log shows `'unused' is assigned a value but never used  no-unused-vars`. Remove the line, push → green.
