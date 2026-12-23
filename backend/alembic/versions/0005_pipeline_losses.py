"""Shared sales pipeline and loss tracking."""

from alembic import op

revision = "0005_pipeline_losses"
down_revision = "0004_activities"


def upgrade() -> None:
    op.execute("""CREATE TABLE pipelines (
  id          UUID PRIMARY KEY DEFAULT uuidv7(),
  name        VARCHAR(100) NOT NULL,
  is_default  BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
)""")
    op.execute(
        """CREATE UNIQUE INDEX uq_pipelines_single_default
    ON pipelines (is_default)
    WHERE is_default AND deleted_at IS NULL"""
    )
    op.execute("""CREATE TABLE pipeline_stages (
  id           UUID PRIMARY KEY DEFAULT uuidv7(),
  pipeline_id  UUID NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
  name         VARCHAR(80) NOT NULL,
  position     SMALLINT NOT NULL,
  stage_type   VARCHAR(8) NOT NULL DEFAULT 'open' CHECK (stage_type IN ('open','won','lost')),
  win_probability SMALLINT CHECK (win_probability BETWEEN 0 AND 100),
  rotting_days SMALLINT,
  color        VARCHAR(9),
  is_archived  BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (pipeline_id, position) DEFERRABLE INITIALLY DEFERRED
)""")
    op.execute("""CREATE TABLE lost_reasons (
  id          SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        VARCHAR(40) NOT NULL UNIQUE,
  label       VARCHAR(80) NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT true
)""")
    op.execute("""CREATE TABLE deals (
  id                  UUID PRIMARY KEY DEFAULT uuidv7(),
  lead_id             UUID REFERENCES leads(id) ON DELETE SET NULL,
  contact_id          UUID NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
  company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
  pipeline_id         UUID NOT NULL REFERENCES pipelines(id) ON DELETE RESTRICT,
  stage_id            UUID NOT NULL REFERENCES pipeline_stages(id) ON DELETE RESTRICT,
  owner_id            UUID REFERENCES users(id) ON DELETE SET NULL,
  team_id             UUID REFERENCES teams(id) ON DELETE SET NULL,
  title               VARCHAR(200) NOT NULL,
  amount              NUMERIC(14,2) CHECK (amount >= 0),
  currency            CHAR(3) NOT NULL DEFAULT 'BDT',
  expected_close_date DATE,
  status              VARCHAR(8) NOT NULL DEFAULT 'open' CHECK (status IN ('open','won','lost')),
  kanban_position     DOUBLE PRECISION NOT NULL,
  stage_entered_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at           TIMESTAMPTZ,

  lost_reason_id      SMALLINT REFERENCES lost_reasons(id),
  lost_competitor     VARCHAR(120),
  lost_note           TEXT,
  version             INT NOT NULL DEFAULT 1,
  created_by          UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at          TIMESTAMPTZ,
  CHECK (closed_at IS NULL OR closed_at >= created_at),
  CHECK (status = 'lost' OR (lost_reason_id IS NULL AND lost_competitor IS NULL
         AND lost_note IS NULL)),
  CHECK (status <> 'lost' OR lost_reason_id IS NOT NULL),
  CHECK ((status = 'open') = (closed_at IS NULL))
)""")
    op.execute(
        """CREATE UNIQUE INDEX uq_deals_lead
    ON deals (lead_id)
    WHERE lead_id IS NOT NULL AND deleted_at IS NULL"""
    )
    op.execute(
        """CREATE INDEX ix_deals_board
    ON deals (pipeline_id, stage_id, kanban_position)
    WHERE deleted_at IS NULL AND status = 'open'"""
    )
    op.execute(
        """CREATE INDEX ix_deals_owner_status
    ON deals (owner_id, status)
    WHERE deleted_at IS NULL"""
    )
    op.execute(
        """CREATE INDEX ix_deals_team_status
    ON deals (team_id, status, closed_at)
    WHERE deleted_at IS NULL"""
    )
    op.execute(
        """CREATE INDEX ix_deals_closed
    ON deals (closed_at, status)
    WHERE closed_at IS NOT NULL"""
    )
    op.execute(
        """CREATE INDEX ix_deals_lost_reason
    ON deals (lost_reason_id, closed_at)
    WHERE status = 'lost'"""
    )
    op.execute("""CREATE INDEX ix_deals_contact
    ON deals (contact_id)""")
    op.execute("""CREATE TABLE deal_stage_history (
  id              UUID PRIMARY KEY DEFAULT uuidv7(),
  deal_id         UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  from_stage_id   UUID REFERENCES pipeline_stages(id),
  to_stage_id     UUID NOT NULL REFERENCES pipeline_stages(id),
  changed_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  seconds_in_prev_stage INT,
  changed_at      TIMESTAMPTZ NOT NULL DEFAULT now()
)""")
    op.execute("""CREATE INDEX ix_dsh_deal
    ON deal_stage_history (deal_id, changed_at)""")
    op.execute("""CREATE INDEX ix_dsh_to_stage
    ON deal_stage_history (to_stage_id, changed_at)""")
    op.execute(
        """ALTER TABLE activities ADD CONSTRAINT fk_activities_deal_id_deals FOREIGN KEY (deal_id)
    REFERENCES deals(id) ON DELETE CASCADE"""
    )
    op.execute(
        """INSERT INTO lost_reasons(code,label) VALUES
    ('pricing','Pricing Too High'),
    ('competitor','Chose a Competitor'),
    ('budget','Budget Constraints'),
    ('no_interest','No Longer Interested'),
    ('timing','Bad Timing'),
    ('other','Other Reasons')"""
    )
    op.execute("""INSERT INTO pipelines(name,is_default) VALUES ('Bangladesh Sales',true)""")
    op.execute("""INSERT INTO pipeline_stages(pipeline_id,name,position,stage_type,
    win_probability,rotting_days,color)
SELECT p.id,s.* FROM pipelines p CROSS JOIN (VALUES
('New Lead',0,'open',5,7,'#64748B'),
    ('Contacted',1,'open',15,10,'#2563EB'),
('Qualified',2,'open',35,14,'#0D9488'),
    ('Proposal Sent',3,'open',55,10,'#7C3AED'),
('Negotiation',4,'open',75,7,'#D97706'),
    ('Won',5,'won',100,NULL,'#15803D'),
('Lost',6,'lost',0,NULL,'#BE123C')) s
    WHERE p.is_default""")


def downgrade() -> None:
    op.drop_constraint("fk_activities_deal_id_deals", "activities", type_="foreignkey")
    for table in ("deal_stage_history", "deals", "lost_reasons", "pipeline_stages", "pipelines"):
        op.drop_table(table)
