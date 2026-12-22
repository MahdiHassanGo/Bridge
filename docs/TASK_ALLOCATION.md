# 6-Member Task Allocation & Folder Ownership — Bridge

This plan divides all **13 Core Features** and platform infrastructure across the **6 members of Team Lobsters** so everyone can work in parallel on separate branches with minimal merge conflicts.

> **Action for Team Leader (Mahdi Hassan Noor Asif):** Replace `[Member X Name]` below with each teammate's name & GitHub handle, then assign their starting branch.

---

## Member 1 — Team Leader: Mahdi Hassan Noor Asif (`@MahdiHassanGo`)
**Role:** Architecture, Core Infrastructure, Auth, Real-Time Notifications & Integration Testing
- **Features Owned:**
  - Core Platform Setup (Next.js scaffold, FastAPI scaffold, PostgreSQL + Alembic base, Auth/RBAC)
  - **Feature 12:** Real-Time Notifications (Socket.IO server & live client updates)
- **Primary Folders:**
  - `frontend/src/app/(auth)/`, `frontend/src/components/layout/`, `frontend/src/features/auth/`, `frontend/src/features/notifications/`, `frontend/src/lib/`, `frontend/src/stores/`
  - `backend/app/core/`, `backend/app/realtime/`, `backend/alembic/`
  - `tests/e2e/`
- **Assigned Feature Branches:** `feature/auth-and-core`, `feature/realtime-notifications`

---

## Member 2 — `[Member 2 Name]` (`@handle`)
**Role:** Lead Intake & Differentiating Feature Engineer
- **Features Owned:**
  - **Feature 1:** Lead & Contact Management (CRUD, assignment, search/filter)
  - **Feature 13:** Chat-to-Lead (Bangla, Banglish & English extraction, `conversation_imports`, duplicate check, review/confirm UI, BD phone `+880` & `lakh`/`crore`/`hajar` normalizers)
- **Primary Folders:**
  - `frontend/src/app/(dashboard)/leads/`, `frontend/src/features/leads/`, `frontend/src/features/chat-to-lead/`
  - `backend/app/services/normalizers/`, `backend/app/services/ai/` (extraction service), `backend/tests/fixtures/` (30-conversation Bangla/Banglish/English test set)
- **Assigned Feature Branches:** `feature/lead-management`, `feature/chat-to-lead`

---

## Member 3 — `[Member 3 Name]` (`@handle`)
**Role:** Sales Pipeline, Quotations & Lost Deal Engineer
- **Features Owned:**
  - **Feature 4:** Interactive Visual Sales Pipeline (Kanban drag-and-drop board & stage transitions)
  - **Feature 9:** Automated Quotation & Proposal Generator (pricing, discounts, PDF export, status tracking)
  - **Feature 10:** Lost Deal Analysis (loss reasons & reporting)
- **Primary Folders:**
  - `frontend/src/app/(dashboard)/pipeline/`, `frontend/src/app/(dashboard)/quotations/`, `frontend/src/features/pipeline/`, `frontend/src/features/quotations/`, `frontend/src/features/lost-deals/`
  - `backend/app/services/pdf/`
- **Assigned Feature Branches:** `feature/sales-pipeline`, `feature/quotation-generator`, `feature/lost-deal-analysis`

---

## Member 4 — `[Member 4 Name]` (`@handle`)
**Role:** Customer Engagement, Follow-Ups & Communication Timeline Engineer
- **Features Owned:**
  - **Feature 6:** Automated Follow-Up & Task Reminder Engine (calls, meetings, emails, overdue & inactive-lead alerts)
  - **Feature 7:** Customer Communication History (centralized timeline of calls, meetings, emails, notes)
- **Primary Folders:**
  - `frontend/src/app/(dashboard)/follow-ups/`, `frontend/src/features/follow-ups/`, `frontend/src/features/communications/`
  - Corresponding `backend/app/api/v1/endpoints/`, `models/`, `schemas/`, `services/` files for tasks & communications
- **Assigned Feature Branches:** `feature/follow-up-engine`, `feature/communication-history`

---

## Member 5 — `[Member 5 Name]` (`@handle`)
**Role:** AI Intelligence & Daily Productivity Engineer
- **Features Owned:**
  - **Feature 2:** AI-Powered CRM Chatbot (natural-language CRM Q&A & summaries)
  - **Feature 3:** Smart Lead Scoring & Prioritization (Hot / Warm / Cold scoring engine)
  - **Feature 5:** AI-Powered "Today's Plan" (daily prioritization, pre-drafted messages, snooze & feedback loop)
  - **Feature 8:** AI-Powered Interaction Summarizer & "Story So Far" (requirements, objections, decisions, handover summary)
- **Primary Folders:**
  - `frontend/src/app/(dashboard)/assistant/`, `frontend/src/app/(dashboard)/todays-plan/`, `frontend/src/features/chatbot/`, `frontend/src/features/lead-scoring/`, `frontend/src/features/todays-plan/`, `frontend/src/features/summarizer/`
  - `backend/app/services/ai/` (chatbot, scoring, planner, summarizer)
- **Assigned Feature Branches:** `feature/ai-chatbot`, `feature/lead-scoring`, `feature/todays-plan`, `feature/interaction-summarizer`

---

## Member 6 — `[Member 6 Name]` (`@handle`)
**Role:** Analytics, Shared UI System & QA Engineer
- **Features Owned:**
  - **Feature 11:** Sales Performance Dashboard & Analytics (KPIs, conversion rates, team & source reports)
  - Shared UI design primitives (`components/ui/`) & cross-module test coverage (Vitest & Pytest)
- **Primary Folders:**
  - `frontend/src/app/(dashboard)/overview/`, `frontend/src/app/(dashboard)/analytics/`, `frontend/src/features/analytics/`, `frontend/src/components/ui/`
  - `frontend/tests/`, `backend/tests/`
- **Assigned Feature Branches:** `feature/sales-analytics`

---

## Shared Files Coordination Rule
Files touched by multiple members (e.g., `backend/app/models/__init__.py`, `backend/app/api/v1/router.py`, `frontend/src/types/`) should only be updated via small, clean additions or coordinated through the **Team Leader** when merging into `dev`.
