# Bridge CRM: Database Design Proposal

**Scope:** One company per deployment, small scale (under 100k rows at first), PostgreSQL 18 + SQLAlchemy 2 (async) + Alembic.
**Selected capabilities:** separate Contact → Lead → Deal records, customizable pipelines, soft delete, audit log, pgvector embeddings, **teams with team-scoped visibility**.

**Decisions (confirmed):** Postgres runs on `pgvector/pgvector:pg18` · tests run against real Postgres · a phone number can belong to many contacts (duplicates are flagged for review, never blocked) · multiple teams, and a team head sees only their team's data · the migration order is a starting suggestion, not a fixed rule.

> [!NOTE]
> "Maximum scalability" at your scale does **not** mean sharding or partitioning on day one. Those add complexity you won't benefit from yet. Instead, this design uses conventions that cost almost nothing now and keep every later scaling step open: time-ordered keys, a fully indexed access path for each feature, append-only event tables, keyset pagination, and partition-ready log tables. A concrete growth path is in [§8](#8-scaling-roadmap).

---

## 1. Global Conventions (apply to every table)

| Concern | Standard | Why |
|---|---|---|
| **Primary keys** | `UUID` **v7** (`DEFAULT uuidv7()` on PG 18, or the `uuid-utils` package in Python) | Time-ordered, so inserts land at the end of the B-tree (unlike v4's random page splits). Safe to expose in URLs and easy to merge or shard later. |
| **Timestamps** | `created_at`, `updated_at` as `TIMESTAMPTZ NOT NULL DEFAULT now()` (set on the **server side**) | Stored in UTC. Server defaults also cover raw SQL and bulk inserts. |
| **Soft delete** | `deleted_at TIMESTAMPTZ NULL` on core business entities only | Unique and lookup indexes become **partial** (`WHERE deleted_at IS NULL`). Log, history and AI tables are append-only and never soft-deleted. |
| **Concurrency** | `version INT NOT NULL DEFAULT 1` (SQLAlchemy `version_id_col`) on `leads`, `deals`, `quotations`, `tasks` | Optimistic locking. Two reps dragging the same Kanban card get a 409 instead of a silent overwrite. |
| **Status fields** | `VARCHAR(32)` + `CHECK` constraint (the existing `native_enum=False` pattern) | Adding a value is a simple migration, unlike altering a PG `ENUM` type. |
| **User-editable categories** | Lookup tables (`lead_sources`, `lost_reasons`, `pipeline_stages`) | Admins can add values without a deploy, and analytics can GROUP BY a stable FK. |
| **Money** | `NUMERIC(14,2)` + `currency CHAR(3) DEFAULT 'BDT'` | Never use float. The lakh/crore normalizer output fits directly. |
| **Email** | `CITEXT` (or a unique index on `lower(email)`) | Makes uniqueness case-insensitive. |
| **Phone** | Stored as normalized **E.164** (`+8801XXXXXXXXX`), with the original kept in a separate column | Exact-match dedup and search. |
| **Foreign keys** | Always indexed. `ON DELETE RESTRICT` for core records, `CASCADE` for owned children, `SET NULL` for optional references | Postgres does **not** index FKs automatically. |
| **Polymorphic links** | Separate nullable FKs (`lead_id`, `deal_id`, `contact_id`) + a `CHECK` that at least one is set | Keeps real referential integrity, which `entity_type/entity_id` loses. The one exception is derived tables (audit log, embeddings). |
| **Constraint naming** | A SQLAlchemy `MetaData(naming_convention=...)` (`pk_`, `fk_`, `uq_`, `ix_`, `ck_`) | Gives deterministic Alembic autogenerate and clean downgrades. **This is missing from `Base` today.** |
| **Pagination** | Keyset (`WHERE (created_at, id) < (:c, :i) ORDER BY created_at DESC, id DESC`) | Each page costs the same no matter how deep you go. Avoid large `OFFSET`s. |

**Extensions:** `citext`, `pg_trgm` (fuzzy name and phone search, duplicate detection that works with Bangla/Banglish), `vector` (pgvector).

---

## 2. Domain Map

```mermaid
flowchart LR
  subgraph Identity
    users
  end
  subgraph CRM["Core CRM"]
    companies --> contacts
    contacts --> contact_identifiers
    contacts --> leads
    lead_sources --> leads
    leads --> lead_score_history
    leads --> deals
  end
  subgraph Pipeline
    pipelines --> pipeline_stages --> deals
    deals --> deal_stage_history
    lost_reasons --> deals
  end
  subgraph Sales
    products --> quotation_items
    deals --> quotations --> quotation_items
    quotations --> files
  end
  subgraph Engagement
    activities
    tasks
    notifications
  end
  subgraph AI
    conversation_imports
    interaction_summaries
    daily_plans --> daily_plan_items
    ai_chat_sessions --> ai_chat_messages
    embeddings
    llm_calls
  end
  subgraph Platform
    audit_logs
  end
  leads -.-> activities
  deals -.-> activities
  leads -.-> tasks
  conversation_imports -.confirms.-> leads
```

### Core entity relationships

```mermaid
erDiagram
  USERS ||--o{ LEADS : owns
  USERS ||--o{ DEALS : owns
  COMPANIES ||--o{ CONTACTS : employs
  CONTACTS ||--o{ CONTACT_IDENTIFIERS : has
  CONTACTS ||--o{ LEADS : "is subject of"
  LEADS ||--o| DEALS : "converts to"
  CONTACTS ||--o{ DEALS : "buys in"
  PIPELINES ||--o{ PIPELINE_STAGES : contains
  PIPELINE_STAGES ||--o{ DEALS : "current stage"
  DEALS ||--o{ DEAL_STAGE_HISTORY : records
  DEALS ||--o{ QUOTATIONS : has
  QUOTATIONS ||--o{ QUOTATION_ITEMS : lists
  PRODUCTS ||--o{ QUOTATION_ITEMS : "priced in"
  LOST_REASONS ||--o{ DEALS : explains
  LEADS ||--o{ ACTIVITIES : timeline
  DEALS ||--o{ ACTIVITIES : timeline
  LEADS ||--o{ TASKS : "follow-up"
  USERS ||--o{ TASKS : "assigned"
  USERS ||--o{ NOTIFICATIONS : receives
  CONVERSATION_IMPORTS }o--o| LEADS : "confirmed as"
```

---

## 3. Feature → Table Mapping

| # | Feature | Primary tables |
|---|---|---|
| Core | Auth / RBAC / Teams | `users`, `teams` (+ `team_id` on `contacts`, `leads`, `deals`, `tasks`) |
| 1 | Lead & Contact Mgmt | `companies`, `contacts`, `contact_identifiers`, `leads`, `lead_sources` |
| 2 | AI Chatbot | `ai_chat_sessions`, `ai_chat_messages`, `embeddings`, `llm_calls` |
| 3 | Lead Scoring | `leads.score*` (current) + `lead_score_history` |
| 4 | Kanban Pipeline | `pipelines`, `pipeline_stages`, `deals`, `deal_stage_history` |
| 5 | Today's Plan | `daily_plans`, `daily_plan_items` |
| 6 | Follow-Up Engine | `tasks` (+ `leads.last_activity_at` for inactivity alerts) |
| 7 | Communication History | `activities` |
| 8 | Story So Far | `interaction_summaries` |
| 9 | Quotations | `products`, `quotations`, `quotation_items`, `files`, `document_sequences` |
| 10 | Lost Deal Analysis | `lost_reasons`, `deals.lost_*` |
| 11 | Analytics | `deal_stage_history`, `deals`, `leads` + materialized views |
| 12 | Notifications | `notifications` |
| 13 | Chat-to-Lead | `conversation_imports`, `contact_identifiers` (dedup) |
| — | Platform | `audit_logs` |

---

## 4. Table Definitions (PostgreSQL DDL)

> [!TIP]
> This DDL is the reference spec. Implement it as SQLAlchemy models plus Alembic migrations. Shared columns (`id`, `created_at`, `updated_at`, `deleted_at`, `version`) should come from mixins (`UUIDPkMixin`, `TimestampMixin`, `SoftDeleteMixin`, `VersionMixin`).

### 4.1 Identity

```sql
CREATE TABLE users (
  id               UUID PRIMARY KEY DEFAULT uuidv7(),
  email            CITEXT NOT NULL,
  full_name        VARCHAR(120) NOT NULL,
  phone_e164       VARCHAR(20),
  hashed_password  VARCHAR(255) NOT NULL,
  role             VARCHAR(32) NOT NULL DEFAULT 'sales_rep'
                   CHECK (role IN ('admin','manager','sales_rep')),
  is_active        BOOLEAN NOT NULL DEFAULT true,
  timezone         VARCHAR(64) NOT NULL DEFAULT 'Asia/Dhaka',  -- Today's Plan / reminders
  preferences      JSONB NOT NULL DEFAULT '{}',                -- UI + notification prefs
  team_id          UUID REFERENCES teams(id) ON DELETE SET NULL,   -- the team this user belongs to
  last_login_at    TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_users_email_active ON users (email) WHERE deleted_at IS NULL;
CREATE INDEX ix_users_team_id ON users (team_id);

CREATE TABLE teams (
  id           UUID PRIMARY KEY DEFAULT uuidv7(),
  name         VARCHAR(100) NOT NULL,
  description  TEXT,
  lead_id      UUID REFERENCES users(id) ON DELETE SET NULL,   -- team head (role = manager)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_teams_name_active ON teams (name) WHERE deleted_at IS NULL;
CREATE INDEX ix_teams_lead_id ON teams (lead_id);
```

#### Team visibility model

| Role | Sees |
|---|---|
| `admin` | Everything |
| `manager` (team head) | Records whose `team_id` is a team they lead (`teams.lead_id = me`), plus records they own |
| `sales_rep` | Only records they own (`owner_id = me`) |

- A user belongs to **one** team (`users.team_id`). One manager **can lead several teams**.
- **`team_id` is copied onto business records** (`contacts`, `leads`, `deals`, `tasks`) and set from the owner's team when the record is assigned. This is standard CRM practice:
  - Visibility checks become a single indexed column test (`team_id IN (...)`) instead of a join through `users` on every query.
  - History stays correct: if a rep moves teams, deals they already closed keep counting toward the old team's numbers. Open records are moved to the new team by the reassignment service.
- Activities, quotations and summaries inherit visibility from their parent lead or deal.
- The helper is `app/core/access.py → scope_to_user(stmt, Model, user)`. Every list endpoint should apply it.

### 4.2 Core CRM

```sql
CREATE TABLE companies (
  id           UUID PRIMARY KEY DEFAULT uuidv7(),
  name         VARCHAR(200) NOT NULL,
  industry     VARCHAR(80),
  website      VARCHAR(255),
  address      TEXT,
  city         VARCHAR(80),
  owner_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);
CREATE INDEX ix_companies_name_trgm ON companies USING gin (name gin_trgm_ops) WHERE deleted_at IS NULL;

CREATE TABLE contacts (
  id                 UUID PRIMARY KEY DEFAULT uuidv7(),
  company_id         UUID REFERENCES companies(id) ON DELETE SET NULL,
  full_name          VARCHAR(160) NOT NULL,
  job_title          VARCHAR(120),
  preferred_language VARCHAR(8) CHECK (preferred_language IN ('bn','en','banglish')),
  primary_email      CITEXT,        -- denormalized copy of the primary identifier for fast display
  primary_phone_e164 VARCHAR(20),
  owner_id           UUID REFERENCES users(id) ON DELETE SET NULL,
  team_id            UUID REFERENCES teams(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at         TIMESTAMPTZ
);
CREATE INDEX ix_contacts_company     ON contacts (company_id);
CREATE INDEX ix_contacts_team_owner  ON contacts (team_id, owner_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_contacts_name_trgm   ON contacts USING gin (full_name gin_trgm_ops) WHERE deleted_at IS NULL;

-- One contact can have many phones / emails / WhatsApp / Messenger handles.
-- This is the dedup backbone for Chat-to-Lead.
CREATE TABLE contact_identifiers (
  id               UUID PRIMARY KEY DEFAULT uuidv7(),
  contact_id       UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  kind             VARCHAR(16) NOT NULL CHECK (kind IN ('phone','email','whatsapp','messenger','other')),
  value_raw        VARCHAR(255) NOT NULL,       -- as typed / pasted
  value_normalized VARCHAR(255) NOT NULL,       -- E.164 or lower-cased email
  is_primary       BOOLEAN NOT NULL DEFAULT false,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_contact_identifiers_lookup ON contact_identifiers (kind, value_normalized);
CREATE UNIQUE INDEX uq_contact_identifiers_primary ON contact_identifiers (contact_id, kind) WHERE is_primary;
-- Intentionally NOT unique (confirmed): one phone number can belong to many contacts
-- (shared family/office phones). Chat-to-Lead shows possible duplicates for review; nothing is blocked.

CREATE TABLE lead_sources (
  id          SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        VARCHAR(40) NOT NULL UNIQUE,  -- 'whatsapp','facebook','referral','walk_in','website'...
  label       VARCHAR(80) NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE leads (
  id                UUID PRIMARY KEY DEFAULT uuidv7(),
  contact_id        UUID NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
  company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
  source_id         SMALLINT REFERENCES lead_sources(id),
  owner_id          UUID REFERENCES users(id) ON DELETE SET NULL,   -- assigned rep
  team_id           UUID REFERENCES teams(id) ON DELETE SET NULL,   -- owner's team at assignment
  title             VARCHAR(200) NOT NULL,
  status            VARCHAR(32) NOT NULL DEFAULT 'new'
                    CHECK (status IN ('new','contacted','qualified','unqualified','converted')),
  requirements      TEXT,
  budget_min        NUMERIC(14,2),
  budget_max        NUMERIC(14,2),
  currency          CHAR(3) NOT NULL DEFAULT 'BDT',
  tags              TEXT[] NOT NULL DEFAULT '{}',
  custom_data       JSONB NOT NULL DEFAULT '{}',   -- escape hatch for industry-specific fields
  -- Feature 3: current score (history lives in lead_score_history)
  score             SMALLINT CHECK (score BETWEEN 0 AND 100),
  score_band        VARCHAR(8) CHECK (score_band IN ('hot','warm','cold')),
  scored_at         TIMESTAMPTZ,
  -- Feature 6: denormalized for cheap inactive-lead scans (updated when an activity is inserted)
  last_activity_at  TIMESTAMPTZ,
  converted_at      TIMESTAMPTZ,
  conversation_import_id UUID,                       -- FK added after conversation_imports exists
  version           INT NOT NULL DEFAULT 1,
  created_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at        TIMESTAMPTZ,
  CHECK (budget_max IS NULL OR budget_min IS NULL OR budget_max >= budget_min)
);
CREATE INDEX ix_leads_owner_status  ON leads (owner_id, status, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX ix_leads_team_status   ON leads (team_id, status, created_at DESC)  WHERE deleted_at IS NULL;
CREATE INDEX ix_leads_priority      ON leads (score_band, score DESC)          WHERE deleted_at IS NULL AND status <> 'converted';
CREATE INDEX ix_leads_inactive      ON leads (last_activity_at)                WHERE deleted_at IS NULL AND status IN ('new','contacted','qualified');
CREATE INDEX ix_leads_contact       ON leads (contact_id);
CREATE INDEX ix_leads_source        ON leads (source_id, created_at);
CREATE INDEX ix_leads_tags          ON leads USING gin (tags);

CREATE TABLE lead_score_history (
  id             UUID PRIMARY KEY DEFAULT uuidv7(),
  lead_id        UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  score          SMALLINT NOT NULL,
  score_band     VARCHAR(8) NOT NULL,
  factors        JSONB NOT NULL,          -- {"budget":30,"engagement":25,"requirements_clarity":15,...}
  model_version  VARCHAR(40) NOT NULL,    -- 'rules-v1' | 'llm-gpt-x-2026-10'
  trigger        VARCHAR(32) NOT NULL,    -- 'created','activity','manual','batch'
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_lead_score_history_lead ON lead_score_history (lead_id, created_at DESC);
```

### 4.3 Pipeline & Deals

```sql
CREATE TABLE pipelines (
  id          UUID PRIMARY KEY DEFAULT uuidv7(),
  name        VARCHAR(100) NOT NULL,
  is_default  BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_pipelines_single_default ON pipelines (is_default) WHERE is_default AND deleted_at IS NULL;

CREATE TABLE pipeline_stages (
  id           UUID PRIMARY KEY DEFAULT uuidv7(),
  pipeline_id  UUID NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
  name         VARCHAR(80) NOT NULL,
  position     SMALLINT NOT NULL,
  stage_type   VARCHAR(8) NOT NULL DEFAULT 'open' CHECK (stage_type IN ('open','won','lost')),
  win_probability SMALLINT CHECK (win_probability BETWEEN 0 AND 100),  -- weighted forecast
  rotting_days SMALLINT,                       -- flag deals stuck longer than N days
  color        VARCHAR(9),
  is_archived  BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (pipeline_id, position) DEFERRABLE INITIALLY DEFERRED  -- allows reordering in one txn
);
-- Seed: New Lead(0) → Contacted(1) → Qualified(2) → Proposal Sent(3) → Negotiation(4) → Won(5,won) / Lost(6,lost)

CREATE TABLE lost_reasons (
  id          SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        VARCHAR(40) NOT NULL UNIQUE,   -- 'pricing','competitor','budget','no_interest','timing','other'
  label       VARCHAR(80) NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE deals (
  id                  UUID PRIMARY KEY DEFAULT uuidv7(),
  lead_id             UUID REFERENCES leads(id) ON DELETE SET NULL,
  contact_id          UUID NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
  company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
  pipeline_id         UUID NOT NULL REFERENCES pipelines(id) ON DELETE RESTRICT,
  stage_id            UUID NOT NULL REFERENCES pipeline_stages(id) ON DELETE RESTRICT,
  owner_id            UUID REFERENCES users(id) ON DELETE SET NULL,
  team_id             UUID REFERENCES teams(id) ON DELETE SET NULL,
  title               VARCHAR(200) NOT NULL,
  amount              NUMERIC(14,2),
  currency            CHAR(3) NOT NULL DEFAULT 'BDT',
  expected_close_date DATE,
  status              VARCHAR(8) NOT NULL DEFAULT 'open' CHECK (status IN ('open','won','lost')), -- mirrors stage_type
  kanban_position     DOUBLE PRECISION NOT NULL,    -- fractional ordering: new = (prev+next)/2, no mass reindex
  stage_entered_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at           TIMESTAMPTZ,
  -- Feature 10
  lost_reason_id      SMALLINT REFERENCES lost_reasons(id),
  lost_competitor     VARCHAR(120),
  lost_note           TEXT,
  version             INT NOT NULL DEFAULT 1,
  created_by          UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at          TIMESTAMPTZ,
  CHECK (status <> 'lost' OR lost_reason_id IS NOT NULL),
  CHECK ((status = 'open') = (closed_at IS NULL))
);
CREATE UNIQUE INDEX uq_deals_lead      ON deals (lead_id) WHERE lead_id IS NOT NULL AND deleted_at IS NULL; -- 1 lead → ≤1 deal
CREATE INDEX ix_deals_board            ON deals (pipeline_id, stage_id, kanban_position) WHERE deleted_at IS NULL AND status = 'open';
CREATE INDEX ix_deals_owner_status     ON deals (owner_id, status)                       WHERE deleted_at IS NULL;
CREATE INDEX ix_deals_team_status      ON deals (team_id, status, closed_at)             WHERE deleted_at IS NULL;
CREATE INDEX ix_deals_closed           ON deals (closed_at, status)                      WHERE closed_at IS NOT NULL;   -- revenue / win-rate reports
CREATE INDEX ix_deals_lost_reason      ON deals (lost_reason_id, closed_at)              WHERE status = 'lost';
CREATE INDEX ix_deals_contact          ON deals (contact_id);

-- Append-only. Source of truth for conversion funnel, velocity, time-in-stage.
CREATE TABLE deal_stage_history (
  id              UUID PRIMARY KEY DEFAULT uuidv7(),
  deal_id         UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  from_stage_id   UUID REFERENCES pipeline_stages(id),
  to_stage_id     UUID NOT NULL REFERENCES pipeline_stages(id),
  changed_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  seconds_in_prev_stage INT,
  changed_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_dsh_deal     ON deal_stage_history (deal_id, changed_at);
CREATE INDEX ix_dsh_to_stage ON deal_stage_history (to_stage_id, changed_at);
```

### 4.4 Quotations

```sql
CREATE TABLE products (
  id           UUID PRIMARY KEY DEFAULT uuidv7(),
  sku          VARCHAR(60),
  name         VARCHAR(200) NOT NULL,
  description  TEXT,
  unit         VARCHAR(30) NOT NULL DEFAULT 'unit',   -- 'unit','hour','sqft','month'
  unit_price   NUMERIC(14,2) NOT NULL CHECK (unit_price >= 0),
  currency     CHAR(3) NOT NULL DEFAULT 'BDT',
  tax_rate     NUMERIC(5,2) NOT NULL DEFAULT 0,
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_products_sku ON products (sku) WHERE sku IS NOT NULL AND deleted_at IS NULL;

-- Gap-free human-readable numbers (QT-2026-0001) under concurrency: SELECT ... FOR UPDATE on the row.
CREATE TABLE document_sequences (
  doc_type    VARCHAR(20) NOT NULL,   -- 'quotation'
  year        SMALLINT NOT NULL,
  last_value  INT NOT NULL DEFAULT 0,
  PRIMARY KEY (doc_type, year)
);

CREATE TABLE files (
  id            UUID PRIMARY KEY DEFAULT uuidv7(),
  storage_key   VARCHAR(500) NOT NULL UNIQUE,   -- object storage / disk path; never store blobs in PG
  original_name VARCHAR(255) NOT NULL,
  mime_type     VARCHAR(100) NOT NULL,
  size_bytes    BIGINT NOT NULL,
  sha256        CHAR(64),
  uploaded_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE quotations (
  id              UUID PRIMARY KEY DEFAULT uuidv7(),
  deal_id         UUID NOT NULL REFERENCES deals(id) ON DELETE RESTRICT,
  quote_number    VARCHAR(30) NOT NULL,          -- 'QT-2026-0001'
  revision        SMALLINT NOT NULL DEFAULT 1,   -- re-quotes create a new row, revision+1
  status          VARCHAR(12) NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','sent','accepted','rejected','expired')),
  currency        CHAR(3) NOT NULL DEFAULT 'BDT',
  subtotal        NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount_type   VARCHAR(8) CHECK (discount_type IN ('percent','amount')),
  discount_value  NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_total       NUMERIC(14,2) NOT NULL DEFAULT 0,
  grand_total     NUMERIC(14,2) NOT NULL DEFAULT 0,
  valid_until     DATE,
  terms           TEXT,
  pdf_file_id     UUID REFERENCES files(id) ON DELETE SET NULL,
  sent_at         TIMESTAMPTZ,
  responded_at    TIMESTAMPTZ,
  version         INT NOT NULL DEFAULT 1,
  created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ,
  UNIQUE (quote_number, revision)
);
CREATE INDEX ix_quotations_deal   ON quotations (deal_id, created_at DESC);
CREATE INDEX ix_quotations_status ON quotations (status, created_at DESC) WHERE deleted_at IS NULL;

-- Line items SNAPSHOT name/price: later product price changes must not alter sent quotes.
CREATE TABLE quotation_items (
  id             UUID PRIMARY KEY DEFAULT uuidv7(),
  quotation_id   UUID NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  product_id     UUID REFERENCES products(id) ON DELETE SET NULL,
  position       SMALLINT NOT NULL,
  name           VARCHAR(200) NOT NULL,
  description    TEXT,
  quantity       NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
  unit           VARCHAR(30) NOT NULL,
  unit_price     NUMERIC(14,2) NOT NULL,
  discount_pct   NUMERIC(5,2) NOT NULL DEFAULT 0,
  tax_rate       NUMERIC(5,2) NOT NULL DEFAULT 0,
  line_total     NUMERIC(14,2) NOT NULL,
  UNIQUE (quotation_id, position)
);
```

### 4.5 Engagement: Activities, Tasks, Notifications

```sql
-- Feature 7: unified timeline. Append-mostly, will be the largest business table.
CREATE TABLE activities (
  id               UUID PRIMARY KEY DEFAULT uuidv7(),
  type             VARCHAR(16) NOT NULL
                   CHECK (type IN ('call','meeting','email','sms','whatsapp','messenger','note','system')),
  direction        VARCHAR(8) CHECK (direction IN ('inbound','outbound')),
  subject          VARCHAR(255),
  body             TEXT,
  outcome          VARCHAR(32),          -- 'connected','no_answer','left_voicemail','interested'...
  duration_seconds INT,
  occurred_at      TIMESTAMPTZ NOT NULL,
  contact_id       UUID REFERENCES contacts(id) ON DELETE CASCADE,
  lead_id          UUID REFERENCES leads(id)    ON DELETE CASCADE,
  deal_id          UUID REFERENCES deals(id)    ON DELETE CASCADE,
  task_id          UUID,                 -- the task that produced this activity (FK below)
  conversation_import_id UUID,           -- Chat-to-Lead origin
  metadata         JSONB NOT NULL DEFAULT '{}',  -- email headers, meeting location, attachments[]
  created_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ,
  CHECK (num_nonnulls(contact_id, lead_id, deal_id) >= 1)
);
CREATE INDEX ix_activities_lead    ON activities (lead_id, occurred_at DESC)    WHERE lead_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_activities_deal    ON activities (deal_id, occurred_at DESC)    WHERE deal_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_activities_contact ON activities (contact_id, occurred_at DESC) WHERE contact_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_activities_user    ON activities (created_by, occurred_at DESC);  -- rep KPIs
CREATE INDEX brin_activities_occurred ON activities USING brin (occurred_at);    -- range analytics, tiny index

-- Feature 6 (+ Today's Plan one-click actions)
CREATE TABLE tasks (
  id             UUID PRIMARY KEY DEFAULT uuidv7(),
  type           VARCHAR(16) NOT NULL CHECK (type IN ('call','meeting','email','follow_up','todo')),
  title          VARCHAR(255) NOT NULL,
  description    TEXT,
  priority       VARCHAR(8) NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status         VARCHAR(12) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','in_progress','done','cancelled')),
  due_at         TIMESTAMPTZ,
  remind_at      TIMESTAMPTZ,
  reminded_at    TIMESTAMPTZ,            -- idempotency: reminder worker sets this
  snoozed_until  TIMESTAMPTZ,
  recurrence_rule VARCHAR(255),          -- RFC 5545 RRULE, e.g. 'FREQ=WEEKLY;BYDAY=MO'
  parent_task_id UUID REFERENCES tasks(id) ON DELETE SET NULL,  -- recurring series
  source         VARCHAR(16) NOT NULL DEFAULT 'manual'
                 CHECK (source IN ('manual','automation','ai_plan','chat_to_lead')),
  assigned_to    UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  team_id        UUID REFERENCES teams(id) ON DELETE SET NULL,
  contact_id     UUID REFERENCES contacts(id) ON DELETE CASCADE,
  lead_id        UUID REFERENCES leads(id)    ON DELETE CASCADE,
  deal_id        UUID REFERENCES deals(id)    ON DELETE CASCADE,
  completed_at   TIMESTAMPTZ,
  version        INT NOT NULL DEFAULT 1,
  created_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ
);
CREATE INDEX ix_tasks_my_open    ON tasks (assigned_to, due_at)  WHERE status IN ('pending','in_progress') AND deleted_at IS NULL;
CREATE INDEX ix_tasks_team_open  ON tasks (team_id, due_at)      WHERE status IN ('pending','in_progress') AND deleted_at IS NULL;
CREATE INDEX ix_tasks_reminders  ON tasks (remind_at)            WHERE reminded_at IS NULL AND status = 'pending' AND deleted_at IS NULL;
CREATE INDEX ix_tasks_lead       ON tasks (lead_id)  WHERE lead_id IS NOT NULL;
CREATE INDEX ix_tasks_deal       ON tasks (deal_id)  WHERE deal_id IS NOT NULL;
ALTER TABLE activities ADD CONSTRAINT fk_activities_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL;

-- Feature 12: persisted so offline users see them; Socket.IO is just the delivery channel.
CREATE TABLE notifications (
  id            UUID PRIMARY KEY DEFAULT uuidv7(),
  recipient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          VARCHAR(40) NOT NULL,  -- 'lead.assigned','deal.stage_changed','task.due','task.overdue','lead.inactive'
  title         VARCHAR(200) NOT NULL,
  body          TEXT,
  link_path     VARCHAR(255),          -- '/leads/{id}'
  payload       JSONB NOT NULL DEFAULT '{}',
  actor_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  dedupe_key    VARCHAR(120),          -- e.g. 'task.due:{task_id}' prevents double sends from retries
  read_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_notifications_inbox  ON notifications (recipient_id, created_at DESC);
CREATE INDEX ix_notifications_unread ON notifications (recipient_id) WHERE read_at IS NULL;   -- badge count
CREATE UNIQUE INDEX uq_notifications_dedupe ON notifications (recipient_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
```

### 4.6 AI Features

```sql
-- Feature 13: staging area. Nothing touches leads until a human confirms.
CREATE TABLE conversation_imports (
  id                   UUID PRIMARY KEY DEFAULT uuidv7(),
  channel              VARCHAR(16) NOT NULL CHECK (channel IN ('whatsapp','messenger','sms','other')),
  raw_text             TEXT NOT NULL,
  raw_text_sha256      CHAR(64) NOT NULL,          -- detect the same chat pasted twice
  detected_language    VARCHAR(8),                 -- 'bn','en','banglish','mixed'
  status               VARCHAR(12) NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending','confirmed','discarded','failed')),
  extracted_fields     JSONB,                      -- validated Pydantic output (pre-normalization)
  normalized_fields    JSONB,                      -- after deterministic BD phone/currency normalizers
  field_confidence     JSONB,                      -- {"phone":0.98,"budget":0.62,...}
  duplicate_candidates JSONB NOT NULL DEFAULT '[]',-- [{"contact_id":..,"lead_id":..,"match_on":"phone","score":1.0}]
  reviewed_fields      JSONB,                      -- what the human actually confirmed (accuracy eval!)
  error_message        TEXT,
  llm_call_id          UUID,                       -- FK to llm_calls
  confirmed_lead_id    UUID REFERENCES leads(id) ON DELETE SET NULL,
  confirmed_action     VARCHAR(16) CHECK (confirmed_action IN ('created','attached')),
  created_by           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  confirmed_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  confirmed_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_conv_imports_user_status ON conversation_imports (created_by, status, created_at DESC);
CREATE INDEX ix_conv_imports_hash        ON conversation_imports (raw_text_sha256);
ALTER TABLE leads ADD CONSTRAINT fk_leads_conv_import
  FOREIGN KEY (conversation_import_id) REFERENCES conversation_imports(id) ON DELETE SET NULL;

-- Feature 8: versioned summaries. Regenerate when new activities arrive after covers_until.
CREATE TABLE interaction_summaries (
  id               UUID PRIMARY KEY DEFAULT uuidv7(),
  lead_id          UUID REFERENCES leads(id) ON DELETE CASCADE,
  deal_id          UUID REFERENCES deals(id) ON DELETE CASCADE,
  summary_text     TEXT NOT NULL,
  requirements     JSONB NOT NULL DEFAULT '[]',
  objections       JSONB NOT NULL DEFAULT '[]',
  decisions        JSONB NOT NULL DEFAULT '[]',
  open_questions   JSONB NOT NULL DEFAULT '[]',
  covers_until     TIMESTAMPTZ NOT NULL,       -- latest activity.occurred_at included
  activity_count   INT NOT NULL,
  is_current       BOOLEAN NOT NULL DEFAULT true,
  llm_call_id      UUID,
  generated_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(lead_id, deal_id) = 1)
);
CREATE UNIQUE INDEX uq_summary_current_lead ON interaction_summaries (lead_id) WHERE is_current AND lead_id IS NOT NULL;
CREATE UNIQUE INDEX uq_summary_current_deal ON interaction_summaries (deal_id) WHERE is_current AND deal_id IS NOT NULL;

-- Feature 5
CREATE TABLE daily_plans (
  id            UUID PRIMARY KEY DEFAULT uuidv7(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_date     DATE NOT NULL,                 -- in the user's timezone
  status        VARCHAR(12) NOT NULL DEFAULT 'ready' CHECK (status IN ('generating','ready','failed')),
  llm_call_id   UUID,
  generated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, plan_date)
);

CREATE TABLE daily_plan_items (
  id              UUID PRIMARY KEY DEFAULT uuidv7(),
  plan_id         UUID NOT NULL REFERENCES daily_plans(id) ON DELETE CASCADE,
  rank            SMALLINT NOT NULL,
  action_type     VARCHAR(16) NOT NULL CHECK (action_type IN ('call','email','whatsapp','meeting','follow_up','review')),
  rationale       TEXT NOT NULL,                -- "Hot lead, no contact in 4 days, quote expires Friday"
  drafted_message TEXT,
  lead_id         UUID REFERENCES leads(id) ON DELETE CASCADE,
  deal_id         UUID REFERENCES deals(id) ON DELETE CASCADE,
  task_id         UUID REFERENCES tasks(id) ON DELETE SET NULL,
  status          VARCHAR(12) NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','done','snoozed','dismissed')),
  snoozed_until   TIMESTAMPTZ,
  feedback        SMALLINT CHECK (feedback IN (-1, 1)),   -- learning signal
  feedback_note   TEXT,
  acted_at        TIMESTAMPTZ,
  UNIQUE (plan_id, rank)
);
CREATE INDEX ix_plan_items_feedback ON daily_plan_items (action_type, feedback) WHERE feedback IS NOT NULL;

-- Feature 2
CREATE TABLE ai_chat_sessions (
  id          UUID PRIMARY KEY DEFAULT uuidv7(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       VARCHAR(200),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
CREATE INDEX ix_chat_sessions_user ON ai_chat_sessions (user_id, updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE ai_chat_messages (
  id           UUID PRIMARY KEY DEFAULT uuidv7(),
  session_id   UUID NOT NULL REFERENCES ai_chat_sessions(id) ON DELETE CASCADE,
  role         VARCHAR(10) NOT NULL CHECK (role IN ('user','assistant','tool','system')),
  content      TEXT NOT NULL,
  tool_calls   JSONB,                -- structured CRM lookups performed
  cited_records JSONB,               -- [{"type":"lead","id":...}] for clickable answers
  llm_call_id  UUID,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_chat_messages_session ON ai_chat_messages (session_id, created_at);

-- Cross-cutting LLM observability: cost, latency, failures, prompt versions.
CREATE TABLE llm_calls (
  id                UUID PRIMARY KEY DEFAULT uuidv7(),
  feature           VARCHAR(32) NOT NULL,   -- 'chat_to_lead','scoring','todays_plan','summarizer','chatbot'
  provider          VARCHAR(32) NOT NULL,
  model             VARCHAR(80) NOT NULL,
  prompt_version    VARCHAR(40) NOT NULL,
  status            VARCHAR(16) NOT NULL CHECK (status IN ('success','validation_error','provider_error','timeout')),
  attempt           SMALLINT NOT NULL DEFAULT 1,
  input_tokens      INT,
  output_tokens     INT,
  latency_ms        INT,
  error_message     TEXT,
  user_id           UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_llm_calls_feature  ON llm_calls (feature, created_at DESC);
CREATE INDEX brin_llm_calls_created ON llm_calls USING brin (created_at);

-- pgvector: derived search index (rebuildable), so a polymorphic key is acceptable here.
CREATE TABLE embeddings (
  id            UUID PRIMARY KEY DEFAULT uuidv7(),
  entity_type   VARCHAR(24) NOT NULL CHECK (entity_type IN ('lead','contact','deal','activity','summary','product')),
  entity_id     UUID NOT NULL,
  chunk_index   SMALLINT NOT NULL DEFAULT 0,
  content       TEXT NOT NULL,
  content_sha256 CHAR(64) NOT NULL,  -- skip re-embedding unchanged text
  model         VARCHAR(80) NOT NULL,
  embedding     vector(1536) NOT NULL, -- dimension must match the chosen embedding model
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (entity_type, entity_id, chunk_index, model)
);
CREATE INDEX ix_embeddings_hnsw ON embeddings USING hnsw (embedding vector_cosine_ops);
```

### 4.7 Audit Log

```sql
-- Append-only, written by a generic trigger on core tables.
-- The app runs `SET LOCAL app.user_id = '<uuid>'` / `app.request_id` at the start of each transaction.
CREATE TABLE audit_logs (
  id           BIGINT GENERATED ALWAYS AS IDENTITY,
  table_name   VARCHAR(63) NOT NULL,
  record_id    UUID NOT NULL,
  action       CHAR(1) NOT NULL CHECK (action IN ('I','U','D')),  -- soft delete appears as U with deleted_at
  changed      JSONB NOT NULL,          -- U: {"col":{"old":..,"new":..}} diff only; I/D: full row
  actor_id     UUID,                    -- no FK: audit must survive user removal
  request_id   VARCHAR(64),
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id, occurred_at)         -- composite PK = ready for monthly RANGE partitioning
);
CREATE INDEX ix_audit_record ON audit_logs (table_name, record_id, occurred_at DESC);
CREATE INDEX ix_audit_actor  ON audit_logs (actor_id, occurred_at DESC);
CREATE INDEX brin_audit_time ON audit_logs USING brin (occurred_at);
-- Audited tables: users, teams, companies, contacts, contact_identifiers, leads, deals, pipeline_stages,
-- quotations, quotation_items, products, tasks.
```

> [!NOTE]
> **Why a trigger instead of SQLAlchemy events?** Triggers also capture bulk `UPDATE`s, Alembic data migrations and manual SQL fixes, which ORM events miss. The `SET LOCAL` session variable still records *who* made the change.

---

## 5. Analytics (Feature 11)

At your scale, plain SQL with the indexes above is fast enough. Two materialized views keep the dashboard queries cheap and simple. Refresh them `CONCURRENTLY` every 5 to 15 minutes from a background job; this needs a unique index on each view.

```sql
CREATE MATERIALIZED VIEW mv_daily_rep_metrics AS
SELECT d::date AS day, u.id AS user_id,
       count(DISTINCT l.id) FILTER (WHERE l.created_at::date = d)            AS leads_created,
       count(DISTINCT a.id) FILTER (WHERE a.occurred_at::date = d)            AS activities_logged,
       count(DISTINCT dl.id) FILTER (WHERE dl.status='won'  AND dl.closed_at::date = d) AS deals_won,
       count(DISTINCT dl.id) FILTER (WHERE dl.status='lost' AND dl.closed_at::date = d) AS deals_lost,
       coalesce(sum(dl.amount) FILTER (WHERE dl.status='won' AND dl.closed_at::date = d),0) AS revenue_won
FROM generate_series(now() - interval '365 days', now(), interval '1 day') d
CROSS JOIN users u
LEFT JOIN leads l       ON l.owner_id = u.id   AND l.created_at  >= d AND l.created_at  < d + interval '1 day'
LEFT JOIN activities a  ON a.created_by = u.id AND a.occurred_at >= d AND a.occurred_at < d + interval '1 day'
LEFT JOIN deals dl      ON dl.owner_id = u.id  AND dl.closed_at  >= d AND dl.closed_at  < d + interval '1 day'
GROUP BY 1, 2;
CREATE UNIQUE INDEX ON mv_daily_rep_metrics (day, user_id);

-- Plus mv_funnel_conversion (from deal_stage_history) and mv_source_performance (leads × deals by source_id).
```

**Team KPIs:** a team head's dashboard is `mv_daily_rep_metrics JOIN users ON users.team_id IN (<teams I lead>)`. Team totals for closed deals should group by `deals.team_id` (the team at closing time), not the rep's current team.

---

## 6. Key Write Flows (transaction boundaries)

| Flow | Single transaction does |
|---|---|
| **Chat-to-Lead confirm** | Lock the `conversation_imports` row (`FOR UPDATE`, status must be `pending`) → upsert `contacts` + `contact_identifiers` → insert `leads` → insert `activities` (type = channel) → insert `lead_score_history` + update `leads.score*` → insert `tasks` (source = `chat_to_lead`) → insert `notifications` → set the import to `confirmed`. Emit Socket.IO **after commit**. |
| **Kanban drag** | `UPDATE deals SET stage_id, kanban_position, status, stage_entered_at, version = version+1 WHERE id = :id AND version = :v` → 0 rows means 409 → insert `deal_stage_history` → notify the owner. |
| **Log activity** | Insert `activities` → `UPDATE leads SET last_activity_at = GREATEST(last_activity_at, :occurred_at)` → mark the current summary stale (`is_current` stays true but `covers_until < latest`, so the regenerate button appears). |
| **Reminder worker** | `SELECT ... FROM tasks WHERE remind_at <= now() AND reminded_at IS NULL ... FOR UPDATE SKIP LOCKED LIMIT 100` → insert notifications (with `dedupe_key`) → set `reminded_at`. Safe to run multiple workers. |
| **Quote number** | `UPDATE document_sequences SET last_value = last_value + 1 WHERE doc_type='quotation' AND year=:y RETURNING last_value`. |

> [!IMPORTANT]
> Always emit Socket.IO events **after** the DB commit (or via a transactional outbox table later). Otherwise a rolled-back transaction can still have announced a change to clients.

---

## 7. Required Changes to the Current Codebase

> [!NOTE]
> **Status:** the foundation items below (Postgres 18 image, naming convention, mixins, UUIDv7, soft-delete filter, `users` changes, `teams`, access helper, Postgres-backed tests) are implemented in migration `0002_foundation_users_teams`.

| Item | Current | Change |
|---|---|---|
| Postgres image | `postgres:16-alpine` | `pgvector/pgvector:pg18` (pgvector support + native `uuidv7()`). Or stay on pg17 and generate UUIDv7 in Python (`uuid-utils`). |
| `Base` metadata | no naming convention | Add `MetaData(naming_convention={...})` before any more migrations are written. |
| `users` model | Python-side `default=` timestamps, `uuid4` | `server_default=func.now()`, UUIDv7, add `deleted_at`, `timezone`, `preferences`, `last_login_at`, citext email. One small migration `0002`. |
| Tests | `aiosqlite` | SQLite can't run JSONB, partial indexes, `citext`, `pg_trgm`, pgvector, `SKIP LOCKED` or triggers. **Switch the test DB to Postgres** (docker-compose service or `testcontainers`) to avoid false-green tests. |
| Mixins | none | `app/models/mixins.py`: `UUIDPk`, `Timestamps`, `SoftDelete`, `Versioned`. Plus a default query filter for `deleted_at IS NULL` (SQLAlchemy `with_loader_criteria`). |
| Migration ownership | — | Migrations conflict easily with 6 developers. Suggested order: **0002** extensions + users changes + teams + mixins (Leader, done) → **0003** CRM core (M2) → **0004** pipeline/deals/quotations (M3) → **0005** activities/tasks (M4) → **0006** conversation_imports (M2) → **0007** AI tables (M5) → **0008** notifications (Leader) → **0009** audit trigger (Leader) → **0010** MVs (M6). The Leader merges in this order and rebases `down_revision`s. |

---

## 8. Scaling Roadmap

You don't need these now. They are listed so you know the design already allows each step.

| Trigger | Action | Why the design already supports it |
|---|---|---|
| More than ~50 concurrent API workers | **PgBouncer** (transaction mode). Set asyncpg `statement_cache_size=0` | The app keeps no session state other than `SET LOCAL`, which is transaction-scoped. |
| Dashboard queries slow the main DB | **Read replica** for analytics and chatbot reads | Analytics already uses MVs and read-only queries. |
| `activities` / `audit_logs` / `notifications` over ~20M rows | Monthly **RANGE partitioning** on the time column. Drop or archive old partitions | UUIDv7 / time-ordered keys, `occurred_at` on every log row, and the audit PK already includes the time column. |
| Embeddings over ~5M vectors | Tune HNSW `m` / `ef_search`, use `halfvec`, or move to a dedicated vector store | `embeddings` is a derived, rebuildable table. |
| Socket.IO across multiple servers | Redis adapter for `python-socketio` | Notifications are already persisted, and Socket.IO is only the delivery channel. |
| Becomes multi-company SaaS | Add `organization_id` to every table + Postgres **Row-Level Security** | UUID keys merge across databases without collisions, and all access paths are already scoped by FKs. |
| Reliable event delivery | Add an `outbox_events` table written in the same transaction, relayed by a worker | All write flows are already single-transaction (§6). |


---

## 9. Schema Review & Better Auth Integration Notes (2026-12-19)

The ChartDB diagram is versioned at [`docs/chartdb_schema.json`](chartdb_schema.json) (**34 tables, 70 relationships, 0 broken refs**).

### Review Findings
1. **Added Better Auth tables** (`area_identity`) so the schema supports Better Auth cleanly if the team adopts it in Next.js alongside or replacing FastAPI JWT:
   - **`users`** *(mapped from Better Auth `user`)* — added `email_verified BOOLEAN NOT NULL DEFAULT false` and `image TEXT NULL`. Kept `hashed_password` (mark nullable during transition) since Better Auth stores credential hashes in `accounts.password`.
   - **`sessions`** *(mapped from Better Auth `session`)* — `id`, `user_id` (FK → `users.id` CASCADE), unique `token`, `expires_at`, `ip_address`, `user_agent`, timestamps.
   - **`accounts`** *(mapped from Better Auth `account`)* — `id`, `user_id` (FK → `users.id` CASCADE), `account_id`, `provider_id` (`credential`, `google`, `github`, ...), OAuth token fields, `password`, unique `(provider_id, account_id)`.
   - **`verifications`** *(mapped from Better Auth `verification`)* — `id`, `identifier`, `value`, `expires_at`, timestamps (email verification & password reset tokens).
2. **Fixed missing PK on `document_sequences`** — marked `(doc_type, year)` as the composite primary key (`pk_document_sequences`).
3. **Architecture note (Auth transition):** Bridge currently runs **FastAPI + PyJWT + bcrypt**. Do not drop `users.hashed_password` until the team formally migrates auth endpoints and tests to Better Auth; configure Better Auth with `modelName` mapping (`user` → `users`, `session` → `sessions`, `account` → `accounts`, `verification` → `verifications`) and field mapping (`name` → `full_name`, `emailVerified` → `email_verified`) to preserve Bridge's plural snake_case PostgreSQL conventions.
4. **Shared contact ownership note (`assign_lead`):** Reassigning a lead currently updates `contact.owner_id` when it matches the previous owner. If one contact holds multiple leads assigned to different reps, consider scoping contact visibility via lead ownership instead of mutating `contact.owner_id`.
