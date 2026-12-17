# Bridge — AI-Powered Business CRM & Sales Pipeline Management Platform

**Team:** Team Lobsters | **Project ID:** KZ7-11 | **Team Leader:** Mahdi Hassan Noor Asif ([@MahdiHassanGo](https://github.com/MahdiHassanGo))

> **Note:** This repository is currently initialized with the **project folder structure and collaboration docs only** (no application code yet). Each of the 6 team members will build their assigned modules on feature branches, merge into `dev` for Team Leader integration testing, and promote verified builds to `main`.

---

## Project Overview

**Bridge** is an AI-powered web-based Customer Relationship Management (CRM) and sales pipeline platform tailored for SMEs, retail & e-commerce, real estate, digital marketing agencies, corporate sales departments, and service-based businesses (with local-market intelligence for Bangla, Banglish, and English).

### 13 Core Features

1. **Lead & Contact Management** — Create, assign, update, and track customer leads.
2. **AI-Powered CRM Chatbot** — Natural-language Q&A, quick record lookups, and sales insights.
3. **Smart Lead Scoring & Prioritization** — Automatic Hot / Warm / Cold scoring from budget, engagement, and requirements.
4. **Interactive Visual Sales Pipeline (Kanban Board)** — Drag-and-drop deal stages (`New Lead` → `Contacted` → `Qualified` → `Proposal Sent` → `Negotiation` → `Deal Won/Lost`).
5. **AI-Powered "Today's Plan"** — Prioritized daily action plan with one-click actions, pre-drafted messages, snooze, and feedback learning.
6. **Automated Follow-Up & Task Reminder Engine** — Scheduled calls/meetings/emails, deadline reminders, and inactive-lead alerts.
7. **Customer Communication History** — Centralized timeline of calls, meetings, emails, and internal notes.
8. **AI-Powered Interaction Summarizer & "Story So Far"** — Extracts requirements, objections, decisions, and open questions for quick context & team handovers.
9. **Automated Quotation & Proposal Generator** — Products/services, discounts, PDF export, and statuses (`Draft`, `Sent`, `Accepted`, `Rejected`).
10. **Lost Deal Analysis** — Reason tracking (pricing, competitor, budget, interest) and loss-trend reporting.
11. **Sales Performance Dashboard & Analytics** — Individual and team KPIs, conversion rates, revenue, and source reports.
12. **Real-Time Notifications** — Live assignments, stage updates, and task alerts via Socket.IO without page refreshes.
13. **Chat-to-Lead (Differentiating Feature)** — Paste WhatsApp/Messenger/SMS chats in Bangla, Banglish, or English; AI extracts structured fields with confidence highlighting, BD phone (`+880`) & currency (`lakh`/`crore`/`hajar`) normalization, duplicate check, human review & confirmation.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js (App Router), TypeScript, Tailwind CSS, Zustand, TanStack Query, Socket.IO Client |
| **Backend** | Python, FastAPI, Pydantic, SQLAlchemy, Alembic, `python-socketio` |
| **Database** | PostgreSQL |
| **AI Integration** | External LLM API with strict Pydantic-validated structured outputs |
| **Testing** | Vitest + React Testing Library (Frontend), Pytest + HTTPX (Backend), Playwright (E2E) |

---

## Repository Structure

```text
Bridge/
├── .github/                  # PR template & issue templates
├── docs/                     # Architecture, Git workflow, 6-member task allocation
├── frontend/                 # Next.js App Router application & Vitest tests
│   ├── public/
│   ├── src/
│   │   ├── app/              # (auth) & (dashboard) route groups
│   │   ├── components/       # Shared UI primitives & layout shell
│   │   ├── features/         # Feature-sliced modules (1 per CRM capability)
│   │   ├── lib/              # API & Socket.IO clients, utilities
│   │   ├── stores/           # Zustand client stores
│   │   └── types/            # Shared TypeScript definitions
│   └── tests/                # Vitest + React Testing Library
├── backend/                  # Python FastAPI service & Pytest suite
│   ├── alembic/versions/     # Database migrations
│   ├── app/
│   │   ├── api/v1/endpoints/ # Versioned REST endpoints
│   │   ├── core/             # Config, DB, Auth, LLM client
│   │   ├── models/           # SQLAlchemy ORM models
│   │   ├── schemas/          # Pydantic request/response & AI schemas
│   │   ├── services/         # Business logic, AI services, BD normalizers, PDF
│   │   └── realtime/         # python-socketio events
│   └── tests/                # Pytest + HTTPX + 30-conversation fixtures
└── tests/
    └── e2e/                  # Playwright end-to-end tests
```

---

## Team Collaboration & Branching

- `main` — Production-ready, fully tested branch (Team Leader only).
- `dev` — Integration & testing branch (Team Leader merges and verifies member PRs here).
- `feature/<feature-name>` — Feature branches branched off `dev` (e.g. `feature/chat-to-lead`, `feature/sales-pipeline`).

**Start here:**
- **[TEAMMATE_GUIDE.md](TEAMMATE_GUIDE.md)** — Official feature branch names, PR instructions, and merge conflict troubleshooting
- [docs/GIT_WORKFLOW.md](docs/GIT_WORKFLOW.md) — Team Leader & branching workflow
- [docs/TASK_ALLOCATION.md](docs/TASK_ALLOCATION.md) — 6-person feature & folder handover plan
