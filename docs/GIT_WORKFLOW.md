# Git Collaboration Workflow (6-Person Team)

**Team:** Team Lobsters | **Project:** Bridge (`KZ7-11`)

## Branch Model

1. **`main`**
   - Protected release branch.
   - Only the **Team Leader** merges `dev` → `main` after verifying all features and running tests.
   - Never commit directly to `main`.

2. **`dev`**
   - Integration and testing branch.
   - All 6 members open Pull Requests from their feature branches into `dev`.
   - The Team Leader reviews PRs, resolves integration issues, tests end-to-end on `dev`, and then promotes `dev` → `main`.

3. **`feature/<feature-name>`** (or `fix/<feature-name>`)
   - Every member creates branches **from `dev`** named after the feature they are implementing.
   - See [TEAMMATE_GUIDE.md](../TEAMMATE_GUIDE.md) for the full list of 13 official feature branch names and conflict troubleshooting steps.
   - Examples:
     - `feature/auth-and-core`
     - `feature/chat-to-lead`
     - `feature/sales-pipeline`
     - `feature/follow-up-engine`
     - `feature/todays-plan`
     - `feature/sales-analytics`

---

## Daily Member Workflow

```bash
# 1. Sync your local dev branch
git checkout dev
git pull origin dev

# 2. Create a new feature branch for your assigned feature
git checkout -b feature/<feature-name>

# 3. Work only inside your assigned folders (see docs/TASK_ALLOCATION.md)
# 4. Commit with clear messages
git add <your-files>
git commit -m "feat(<feature-name>): <short description>"

# 5. Sync latest dev before pushing
git fetch origin
git merge origin/dev

# 6. Push your branch and open a PR targeting `dev`
git push -u origin feature/<feature-name>
```

---

## Team Leader Handover & Release Checklist

### Handing Over Tasks
1. Assign member slots in [docs/TASK_ALLOCATION.md](TASK_ALLOCATION.md).
2. Create GitHub Issues for each milestone/task and link them to each member's branch.
3. Ensure each member works within their designated `frontend/src/features/<module>` and `backend/app/...` boundaries to minimize merge conflicts.

### Testing & Promoting `dev` → `main`
1. Merge approved member PRs into `dev`.
2. Pull `dev` locally and run the test suites:
   - Frontend: Vitest + React Testing Library
   - Backend: Pytest + HTTPX
   - End-to-End: Playwright
3. Verify Alembic migrations cleanly apply on PostgreSQL.
4. Merge `dev` into `main` via fast-forward or release PR:
   ```bash
   git checkout main
   git pull origin main
   git merge dev
   git push origin main
   ```
