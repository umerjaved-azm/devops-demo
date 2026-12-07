# CI/CD with GitHub Actions: demo guide

Pipeline file: [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml)

```text
check ──┐
        ├──> build ──> deploy-staging
test  ──┘
```

- **check:** quick code check (syntax)
- **test:** 5 integration tests against a real MySQL + Mailpit
- **build:** checks that the Docker image builds (no push)
- **deploy-staging:** pushes the image to Docker Hub with the `:staging` tag (only on push / manual run)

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

## 6. Marketplace actions vs your own shell commands

| Type | Example | Purpose |
| --- | --- | --- |
| Marketplace action (`uses:`) | `actions/checkout@v6` | Bring the repo code onto the runner |
| | `actions/setup-node@v6` | Install Node + npm cache |
| | `actions/upload-artifact@v6` | Save files with the run |
| | `docker/login-action@v4` | Docker Hub login |
| | `docker/build-push-action@v7` | Build/push the image |
| Your own command (`run:`) | `npm ci`, `npm test`, `mysql ...` | What you would run in a terminal |

`@v6` = the action's **major version**. Pinning it means a new version of the action can't suddenly break your pipeline.

## 7. Secrets and variables

- **Secret** (`secrets.DOCKERHUB_TOKEN`): confidential, shown as `***` in logs, and nobody can view it after it is set.
- **Variable** (`vars.DOCKERHUB_USERNAME`): a non-confidential setting, visible in plain text.
- Passwords are **never** written in the YAML file. The `demo/demo` passwords in the `test` job are only for CI's dummy database.

## 8. Environments (`staging`)

```yaml
deploy-staging:
  environment: staging
```

- An environment has **its own secrets/variables** (staging's Docker Hub token is separate from production's).
- **Required reviewers:** someone's **approval** is required before deploying. The run pauses at "Waiting for review" and continues once a reviewer clicks **Approve**. (Free on public repos. On private repos this feature may require a paid GitHub plan.)
- The repo's **Environments** page shows the history of every deploy.

## 9. Service containers

In the `test` job, `mysql:8.4` and `axllent/mailpit` are listed under `services:`. GitHub starts these containers before the job begins, waits for the healthcheck (`mysqladmin ping`) to pass, and removes them when the job ends. Just like `docker compose`, but inside CI. The tests save a message in this **real** database and check the email through Mailpit's API.

## 10. Caching and artifacts

- **npm cache:** `cache: npm` in `setup-node`. The first run downloads the packages, later runs use the cache. Look for "Cache restored" in the log.
- **Docker layer cache:** `cache-from/cache-to: type=gha`. The `build` job's layers are reused in `deploy-staging`. It's the same layer cache, just stored on GitHub.
- **Artifact:** `test-results.xml` (JUnit report). Download it from **Artifacts** at the bottom of the run page. It is uploaded even when tests fail (`if: always()`).

**Cache vs artifact:** cache = **speed** between runs (you don't download it). Artifact = the run's **output**, for people to download.

## 11. Reading a failed run, re-runs, required checks

- **Logs:** Actions tab > run > red job > open the red step. The error is there. The `test` job also shows an "App logs" step.
- **Re-run:** "Re-run failed jobs" (only the failed ones) or "Re-run all jobs". Useful for flaky issues (network).
- **Required status checks:** Settings > Branches (or Rules) > rule for `main` > **Require status checks to pass** > choose `Integration tests`, `Code check`, `Docker image build`. Now a PR with a red pipeline **cannot be merged**.

---

## One-time setup (on GitHub)

1. Push the code (with the workflow file). The first run starts automatically. `deploy-staging` will fail without the secret; that's expected.
2. **Docker Hub token:** hub.docker.com > Account settings > Personal access tokens > **Generate** (Read & Write). Copy the token.
3. **Environment:** repo > Settings > Environments > **New environment** > name it `staging`.
   - **Environment secrets** > `DOCKERHUB_TOKEN` = the token
   - **Environment variables** > `DOCKERHUB_USERNAME` = your Docker Hub username
   - (Optional) **Required reviewers** > yourself
4. Create the `develop` branch:
   ```bash
   git checkout -b develop
   git push -u origin develop
   ```
5. Add branch protection (section 11) on `main`.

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
   Open a PR to `develop` on GitHub → `check` and `test` run in parallel, then `build`. `deploy-staging` does **not** run (it's a PR).
2. **Show a failure:** in `app/test/api.test.js` change `assert.strictEqual(res.status, 400)` to `401`, push → `test` is red, `build` is skipped, the PR's merge button is blocked (if the required check is set). Open the log and show the error. Change it back to `400`, push → green.
3. **Merge → CD:** merge the PR → push event on `develop` → all four jobs → `deploy-staging` (click Approve if approval is set) → `:staging` tag on Docker Hub.
4. **Artifacts and cache:** download `test-results` from the run page. Show the cache restore in the "Set up Node" step's log.
5. **Manual run:** Actions > CI/CD > Run workflow.
