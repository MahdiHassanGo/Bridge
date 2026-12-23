# Bridge (Team Lobsters) — Teammate Git & Collaboration Guide

**Repository:** `https://github.com/MahdiHassanGo/Bridge.git`  
**Team Leader:** Mahdi Hassan Noor Asif (`@MahdiHassanGo`)

> **Rule #1:** **NEVER** commit or push directly to `main` or `dev`.
> - Work on your **feature branch** (created from `dev`).
> - Open a **Pull Request (PR) into `dev`**.
> - The **Team Leader (`@MahdiHassanGo`)** reviews, tests everything on `dev`, and merges `dev` → `main`.

---

## 1. Official Feature Branch Names

Always name your branch after the feature you are building (always branch off `dev`):

| Feature # | Feature Name | Branch Name |
| :--- | :--- | :--- |
| Core | Auth, Core Infra & Setup | `feature/auth-and-core` |
| Feature 1 | Lead & Contact Management | `feature/lead-management` |
| Feature 2 | AI-Powered CRM Chatbot | `feature/ai-chatbot` |
| Feature 3 | Smart Lead Scoring & Prioritization | `feature/lead-scoring` |
| Feature 4 | Interactive Visual Sales Pipeline (Kanban) | `feature/sales-pipeline` |
| Feature 5 | AI-Powered "Today's Plan" | `feature/todays-plan` |
| Feature 6 | Automated Follow-Up & Task Reminder Engine | `feature/follow-up-engine` |
| Feature 7 | Customer Communication History | `feature/communication-history` |
| Feature 8 | AI Interaction Summarizer ("Story So Far") | `feature/interaction-summarizer` |
| Feature 9 | Automated Quotation & Proposal Generator | `feature/quotation-generator` |
| Feature 10 | Lost Deal Analysis | `feature/lost-deal-analysis` |
| Feature 11 | Sales Performance Dashboard & Analytics | `feature/sales-analytics` |
| Feature 12 | Real-Time Notifications (Socket.IO) | `feature/realtime-notifications` |
| Feature 13 | Chat-to-Lead (Bangla & Banglish Capture) | `feature/chat-to-lead` |

*(For a bug fix on a feature later, use `fix/<feature-name>`, e.g., `fix/chat-to-lead`.)*

---

## 2. First-Time Setup & Creating Your Feature Branch

### Step 1: Clone the repo and switch to `dev`
```bash
git clone https://github.com/MahdiHassanGo/Bridge.git
cd Bridge
git checkout dev
git pull origin dev
```

### Step 2: Create your feature branch from `dev`
*(Example for Feature 13 — replace with your assigned feature branch name)*
```bash
git checkout -b feature/chat-to-lead
```

### Step 3: Save & push your work regularly
Only add files inside your assigned folders (see [docs/TASK_ALLOCATION.md](docs/TASK_ALLOCATION.md) to avoid conflicts):
```bash
git status
git add <your-changed-files>
git commit -m "feat(chat-to-lead): add extraction schema and review form"
git push -u origin feature/chat-to-lead
```

---

## 3. How to Open a Pull Request (PR)

Before opening a PR, always sync with the latest `dev` first so your branch has everyone else's approved updates:
```bash
git checkout feature/chat-to-lead
git fetch origin
git merge origin/dev
git push origin feature/chat-to-lead
```

Then on GitHub:
1. Go to the **Pull requests** tab → click **New pull request**.
2. Set the branches carefully:
   - **base:** `dev` *(NEVER choose `main`)*
   - **compare:** `feature/<your-feature-name>`
3. Fill out the PR template checklist (feature name, your name, what you tested).
4. Click **Create pull request** and notify the Team Leader for review.

---

## 4. Handling Merge Conflicts & Common Problems

### Problem A: "This branch has conflicts that must be resolved"
This happens when another teammate merged changes to `dev` in the same file you edited. **Fix it locally:**
```bash
git checkout feature/<your-feature-name>
git fetch origin
git merge origin/dev
```
Git will list the conflicted files. Open each conflicted file in VS Code — you will see markers like:
```text
<<<<<<< HEAD
(Your changes on your feature branch)
=======
(Incoming changes from dev)
>>>>>>> origin/dev
```
1. Decide what to keep (yours, theirs, or both combined) and **remove all `<<<<<<<`, `=======`, `>>>>>>>` lines**.
2. Test your code to make sure nothing broke.
3. Commit and push the fix:
```bash
git add <resolved-files>
git commit -m "chore: resolve merge conflict with dev"
git push origin feature/<your-feature-name>
```
Your PR will update automatically and show **Able to merge**.

---

### Problem B: Accidentally started coding on `main` or `dev`
If you have **not committed yet**, move your changes safely onto your feature branch:
```bash
git stash
git checkout dev
git pull origin dev
git checkout -b feature/<your-feature-name>
git stash pop
```
If you **already committed locally on `dev`** (and haven't pushed):
```bash
git branch feature/<your-feature-name>   # saves your commits to the new branch
git reset --hard origin/dev              # resets local dev back to clean origin/dev
git checkout feature/<your-feature-name> # continue working here
```

---

### Problem C: Opened a PR into `main` by mistake
Don't close it! On the GitHub PR page:
1. Click **Edit** next to the PR title.
2. Change the **base** dropdown from `main` to `dev`.
3. Confirm the change.

---

### Problem D: `git push` rejected (`fetch first` / `non-fast-forward`)
Someone else pushed to the same branch (or you have older remote commits):
```bash
git pull origin feature/<your-feature-name>
# resolve any conflicts if prompted, then:
git push origin feature/<your-feature-name>
```

---

### Problem E: Accidentally committed `.env`, `node_modules/`, or `.venv/`
If `.gitignore` didn't catch it because it was force-added or added earlier:
```bash
git rm -r --cached path/to/file-or-folder
git commit -m "chore: untrack ignored files"
git push origin feature/<your-feature-name>
```
*(Never commit API keys, database passwords, or `.env` files!)*

---

### Problem F: How to avoid conflicts altogether
- Stay inside your assigned feature folders (`frontend/src/features/<your-feature>/`, `backend/app/...`).
- Pull `origin/dev` into your branch **every day** before starting work.
- For shared wiring files (like `backend/app/models/__init__.py` or `backend/app/api/v1/router.py`), add only your import/route line cleanly and coordinate with the Team Leader before merging.
