# Bridge — AI-Powered Business CRM & Sales Pipeline Management Platform

**Team:** Team Lobsters | **Project ID:** KZ7-11 | **Team Leader:** Mahdi Hassan Noor Asif ([@MahdiHassanGo](https://github.com/MahdiHassanGo))

> **Status:** All 13 planned CRM modules, PostgreSQL 18 migrations (`0001`–`0012`), real-time Socket.IO notifications, Gemini AI with OpenRouter fallback, landing page, and the Next.js workspace shell are live on `dev` and `main`.

![Bridge CRM Overview Dashboard](docs/screenshots/03-overview.png)

## Live Deployments
- **Frontend (Vercel):** https://bridge-seven-fawn.vercel.app
- **Backend API (Render):** https://bridge-s92e.onrender.com
- **API Docs (Swagger):** https://bridge-s92e.onrender.com/docs
- **Health Check:** https://bridge-s92e.onrender.com/health

## Demo Accounts
Seeded synthetic accounts for testing role-based access (do not use for real customer data):

| Role | Email | Password |
| --- | --- | --- |
| Admin (sees all 225 leads) | `bulk.admin@bridge.demo` | `Password123!` |
| Manager (Dhaka North) | `bulk.head.dn@bridge.demo` | `Password123!` |
| Manager (Dhaka South) | `bulk.head.ds@bridge.demo` | `Password123!` |
| Manager (Chattogram) | `bulk.head.ctg@bridge.demo` | `Password123!` |
| Manager (Sylhet) | `bulk.head.syl@bridge.demo` | `Password123!` |
| Sales Reps (own leads only) | `bulk.rep1@bridge.demo` … `bulk.rep7@bridge.demo` | `Password123!` |

> Note: The Render Free backend sleeps after inactivity, so the first request may take ~30 seconds. Open `/health` first if login times out on cold start.

---

## Screenshots

Captured from the live deployment (`https://bridge-seven-fawn.vercel.app`) with Playwright using the seeded demo admin account.

### Landing Page & Authentication
| Landing Page (`/`) | Sign In (`/login`) |
| --- | --- |
| ![Bridge Landing Page](docs/screenshots/01-landing.png) | ![Bridge Sign In Page](docs/screenshots/02-login.png) |

### Core CRM Workflows
| Leads & Contacts (`/leads`) | Sales Pipeline (`/pipeline`) |
| --- | --- |
| ![Bridge Leads and Contacts](docs/screenshots/04-leads.png) | ![Bridge Sales Pipeline Kanban Board](docs/screenshots/05-pipeline.png) |

| Chat-to-Lead (`/leads/capture`) | AI CRM Assistant (`/assistant`) |
| --- | --- |
| ![Bridge Chat-to-Lead](docs/screenshots/10-chat-to-lead.png) | ![Bridge AI CRM Assistant](docs/screenshots/09-assistant.png) |

### Reporting & Engagement
| Sales Analytics (`/analytics`) | Lost Deal Analysis (`/lost-deals`) |
| --- | --- |
| ![Bridge Sales Analytics](docs/screenshots/06-analytics.png) | ![Bridge Lost Deal Analysis](docs/screenshots/07-lost-deals.png) |

| Communication History (`/communications`) |
| --- |
| ![Bridge Communication History](docs/screenshots/08-communications.png) |

<sub>Sign-in illustration by [Storyset](https://storyset.com).</sub>

---

## Local Setup (Quick Start)

### 1. Database (PostgreSQL 18)
Either run local PostgreSQL (`bridge` database on port `5432`), or start via Docker:
```bash
docker compose up -d db
```

### 2. Backend (FastAPI + Alembic)
```bash
cd backend
cp .env.example .env
uv venv .venv && uv pip install --python .venv/bin/python -e ".[dev]"
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --reload --port 8000
```
- API Docs: `http://localhost:8000/docs`
- Backend Tests: `.venv/bin/pytest -v`

### 3. Frontend (Next.js + Tailwind + TanStack Query + Zustand)
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```
- App URL: `http://localhost:3000`
- Frontend Tests: `npm test`

---

## Project Overview

**Bridge** is an AI-powered web-based Customer Relationship Management (CRM) and sales pipeline platform tailored for SMEs, retail & e-commerce, real estate, digital marketing agencies, corporate sales departments, and service-based businesses (with local-market intelligence for Bangla, Banglish, and English).

### Implemented Routes & 13 Core Features

| # | Feature | Route | Highlights |
| --- | --- | --- | --- |
| Core | **Auth, RBAC & Overview** | `/login`, `/register`, `/overview` | JWT auth, role scoping (`admin`, `manager`, `sales_rep`), sales KPIs, date-filtered charts, Three.js header mark |
| 1 | **Lead & Contact Management** | `/leads`, `/leads/[id]` | Create, search, filter, assign, soft delete, duplicate check, optimistic locking, `+880` phone normalization |
| 2 | **AI-Powered CRM Chatbot** | `/assistant` | Natural-language Q&A in English, Banglish, and Bangla backed by live CRM lookups |
| 3 | **Smart Lead Scoring & Prioritization** | `/leads` | Automatic Hot / Warm / Cold scoring with breakdown UI and Priority view |
| 4 | **Interactive Visual Sales Pipeline** | `/pipeline` | Drag-and-drop Kanban board & list view, currency-grouped totals, rotting alerts |
| 5 | **AI-Powered "Today's Plan"** | `/todays-plan` | Prioritized daily action plan with pre-drafted messages, snooze, and feedback |
| 6 | **Automated Follow-Up & Task Engine** | `/follow-ups` | Scheduled calls/meetings/emails, deadline reminders, and inactive-lead alerts |
| 7 | **Customer Communication History** | `/communications` | Centralized timeline of calls, meetings, emails, WhatsApp, Messenger, SMS, and notes |
| 8 | **AI Interaction Summarizer ("Story So Far")** | `/leads/[id]` | Recap, requirements, objections, decisions, open questions, next steps, and sentiment |
| 9 | **Automated Quotation & Proposal Generator** | `/quotations` | Line items, discounts, PDF export, and `Draft` / `Sent` / `Accepted` / `Rejected` lifecycle |
| 10 | **Lost Deal Analysis** | `/lost-deals` | Loss reasons, competitors, previous-stage tracking, trend chart, and CSV export |
| 11 | **Sales Performance Dashboard & Analytics** | `/analytics` | Period & source filters, visual overview, and source/team/rep performance tables |
| 12 | **Real-Time Notifications** | `/notifications` | Live assignments, stage updates, and reminders via Socket.IO |
| 13 | **Chat-to-Lead (Bangla / Banglish / English)** | `/leads/capture` | Paste chats; AI extracts fields, normalizes BD phone & `lakh`/`crore`/`hajar` budgets, checks duplicates before save |

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, Zustand, TanStack Query, Recharts 3, Three.js, Motion, `@dnd-kit`, `socket.io-client` |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2 (Async), Alembic (`0001`–`0012`), `python-socketio`, PyJWT, bcrypt |
| **Database** | PostgreSQL 18 (Neon Serverless in production) |
| **AI Integration** | Google Gemini (`gemini-3.5-flash-lite`) with optional OpenRouter free-tier fallback (`openrouter/free`) and local rule fallback |
| **Hosting** | Vercel (Frontend), Render (Backend API), Neon (Database) |
| **Testing** | Vitest + React Testing Library (Frontend), Pytest + HTTPX (Backend), Playwright (E2E & screenshots) |

---

## Repository Structure

```text
Bridge/
├── .github/                  # PR template & issue templates
├── docs/                     # Architecture, Git workflow, task allocation & README screenshots
│   └── screenshots/          # Playwright captures of the live application
├── frontend/                 # Next.js App Router application & Vitest tests
│   ├── public/
│   ├── src/
│   │   ├── app/              # Public landing, (auth) & (dashboard) route groups
│   │   ├── components/       # Shared UI primitives & layout shell
│   │   ├── features/         # Feature-sliced modules (1 per CRM capability)
│   │   ├── lib/              # API & Socket.IO clients, utilities
│   │   ├── stores/           # Zustand client stores
│   │   └── types/            # Shared TypeScript definitions
│   └── tests/                # Vitest + React Testing Library
├── backend/                  # Python FastAPI service & Pytest suite
│   ├── alembic/versions/     # Database migrations (0001–0012)
│   ├── app/
│   │   ├── api/v1/endpoints/ # Versioned REST endpoints
│   │   ├── core/             # Config, DB, Auth, RBAC
│   │   ├── models/           # SQLAlchemy ORM models
│   │   ├── schemas/          # Pydantic request/response & AI schemas
│   │   ├── services/         # Business logic, AI services, BD normalizers, PDF
│   │   └── realtime/         # python-socketio events
│   └── tests/                # Pytest + HTTPX + fixtures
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
