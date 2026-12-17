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

3. **`feature/<member>-<scope>`** (or `fix/<member>-<scope>`)
   - Every member creates branches **from `dev`** for each assigned task.
   - Examples:
     - `feature/asif-core-realtime`
     - `feature/m2-chat-to-lead`
     - `feature/m3-pipeline-kanban`
     - `feature/m4-followups-timeline`
     - `feature/m5-ai-todays-plan`
     - `feature/m6-analytics-dashboard`

---

## Daily Member Workflow

```bash
# 1. Sync your local dev branch
git checkout dev
git pull origin dev

# 2. Create a new feature branch for your assigned task
git checkout -b feature/<your-name>-<task>

# 3. Work only inside your assigned folders (see docs/TASK_ALLOCATION.md)
# 4. Commit with clear messages
git add <your-files>
git commit -m "feat(<module>): <short description>"

# 5. Rebase or merge latest dev before pushing
git fetch origin
git rebase origin/dev

# 6. Push your branch and open a PR targeting `dev`
git push -u origin feature/<your-name>-<task>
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
