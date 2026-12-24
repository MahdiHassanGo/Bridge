"""Store lead scoring breakdown on leads

Feature 3 (Smart Lead Scoring & Prioritization).
Adds the JSONB breakdown alongside the existing score / score_band / scored_at columns.

Revision ID: 0010_lead_scoring
Revises: 0009_daily_plans
Create Date: 2026-12-24 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0010_lead_scoring"
down_revision: str | Sequence[str] | None = "0009_daily_plans"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "leads",
        sa.Column("score_breakdown", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("leads", "score_breakdown")
