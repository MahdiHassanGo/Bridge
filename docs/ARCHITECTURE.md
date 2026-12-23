# Architecture Overview — Bridge

**Bridge** uses a clean decoupled full-stack architecture:

1. **Frontend (`frontend/`)**
   - **Next.js (App Router) + TypeScript**: Server Components for initial page shells and data, Client Components for interactive Kanban boards, review forms, AI chat, and live updates.
   - **Tailwind CSS**: Consistent utility-first styling across all modules.
   - **TanStack Query**: Server state caching, mutations, and synchronization with FastAPI.
   - **Zustand**: Lightweight client-only UI state (active selections, modals, filters, notification UI).
   - **Socket.IO Client**: Subscribes to real-time lead assignments, deal stage updates, and task reminders.

2. **Backend (`backend/`)**
   - **FastAPI + Pydantic**: Async REST endpoints under `/api/v1/...` with automatic OpenAPI/Swagger docs and strict schema validation.
   - **SQLAlchemy + Alembic + PostgreSQL**: Relational persistence for users, leads, deals, quotations, tasks, communications, and `conversation_imports`.
   - **`python-socketio`**: Mounted via ASGI for real-time notifications and live pipeline collaboration.
   - **Deterministic Normalizers (`backend/app/services/normalizers/`)**: Python-handled normalization (not delegated to the LLM) for Bangladeshi phone numbers (`01XXXXXXXXX` → `+8801XXXXXXXXX`) and local currency terms (`hajar`, `lakh`, `crore` → BDT integers).
   - **AI Layer (`backend/app/services/ai/`)**: External LLM calls constrained by structured output schemas (`Pydantic`), with single retry + manual-entry fallback if validation fails or LLM is unavailable.

3. **Testing Strategy**
   - **Frontend (`frontend/tests/`)**: Vitest + React Testing Library.
   - **Backend (`backend/tests/`)**: Pytest + HTTPX (with mocked LLM for unit tests, plus a 30-conversation Bangla/Banglish/English accuracy set targeting ≥85% field-level correctness).
   - **End-to-End (`tests/e2e/`)**: Playwright full user journeys.

4. **Chat-to-Lead Key Contract (`Feature 13`)**
   - `POST /api/v1/leads/capture/extract` — Extracts candidate fields, field-level confidence, and duplicate matches into `conversation_imports` (`pending`); does not create a lead.
   - `POST /api/v1/leads/capture/{import_id}/confirm` — Saves reviewed data as a new lead (or attaches to existing lead), logs communication history, runs lead scoring, creates follow-up task, and emits a Socket.IO notification.
