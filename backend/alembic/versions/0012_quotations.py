"""Quotation and proposal generator tables

Feature 9 (Automated Quotation & Proposal Generator).
Creates document_sequences, quotations and quotation_items per docs/DATABASE_DESIGN.md.

Revision ID: 0012_quotations
Revises: 0011_follow_up_tasks
Create Date: 2026-12-25 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0012_quotations"
down_revision: str | Sequence[str] | None = "0011_follow_up_tasks"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "document_sequences",
        sa.Column("doc_type", sa.String(length=20), nullable=False),
        sa.Column("year", sa.SmallInteger(), nullable=False),
        sa.Column("last_value", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.PrimaryKeyConstraint("doc_type", "year", name=op.f("pk_document_sequences")),
    )

    op.create_table(
        "quotations",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("deal_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("quote_number", sa.String(length=30), nullable=False),
        sa.Column("revision", sa.SmallInteger(), nullable=False, server_default=sa.text("1")),
        sa.Column("status", sa.String(length=12), nullable=False, server_default="draft"),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="BDT"),
        sa.Column("subtotal", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("discount_type", sa.String(length=8), nullable=True),
        sa.Column("discount_value", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("tax_total", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("grand_total", sa.Numeric(14, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("valid_until", sa.Date(), nullable=True),
        sa.Column("terms", sa.Text(), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_quotations")),
        sa.ForeignKeyConstraint(
            ["deal_id"],
            ["deals.id"],
            name=op.f("fk_quotations_deal_id_deals"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_quotations_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("quote_number", "revision", name="uq_quotations_quote_revision"),
        sa.CheckConstraint(
            "status IN ('draft','sent','accepted','rejected','expired')",
            name=op.f("ck_quotations_status"),
        ),
        sa.CheckConstraint(
            "discount_type IS NULL OR discount_type IN ('percent','amount')",
            name=op.f("ck_quotations_discount_type"),
        ),
        sa.CheckConstraint(
            "subtotal >= 0 AND discount_value >= 0 AND tax_total >= 0 AND grand_total >= 0",
            name=op.f("ck_quotations_totals_non_negative"),
        ),
        sa.CheckConstraint(
            "discount_type IS NOT NULL OR discount_value = 0",
            name=op.f("ck_quotations_discount_consistent"),
        ),
    )
    op.create_index(
        "ix_quotations_deal",
        "quotations",
        ["deal_id", sa.text("created_at DESC")],
    )
    op.create_index(
        "ix_quotations_status",
        "quotations",
        ["status", sa.text("created_at DESC")],
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "quotation_items",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False, server_default=sa.text("uuidv7()")),
        sa.Column("quotation_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("quantity", sa.Numeric(12, 3), nullable=False),
        sa.Column("unit", sa.String(length=30), nullable=False, server_default="unit"),
        sa.Column("unit_price", sa.Numeric(14, 2), nullable=False),
        sa.Column("discount_pct", sa.Numeric(5, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("tax_rate", sa.Numeric(5, 2), nullable=False, server_default=sa.text("0")),
        sa.Column("line_total", sa.Numeric(14, 2), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_quotation_items")),
        sa.ForeignKeyConstraint(
            ["quotation_id"],
            ["quotations.id"],
            name=op.f("fk_quotation_items_quotation_id_quotations"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("quotation_id", "position", name="uq_quotation_items_quote_position"),
        sa.CheckConstraint("quantity > 0", name=op.f("ck_quotation_items_quantity_positive")),
        sa.CheckConstraint(
            "unit_price >= 0", name=op.f("ck_quotation_items_unit_price_non_negative")
        ),
        sa.CheckConstraint(
            "discount_pct >= 0 AND discount_pct <= 100",
            name=op.f("ck_quotation_items_discount_pct_range"),
        ),
        sa.CheckConstraint(
            "tax_rate >= 0 AND tax_rate <= 100",
            name=op.f("ck_quotation_items_tax_rate_range"),
        ),
        sa.CheckConstraint(
            "line_total >= 0", name=op.f("ck_quotation_items_line_total_non_negative")
        ),
    )


def downgrade() -> None:
    op.drop_table("quotation_items")
    op.drop_table("quotations")
    op.drop_table("document_sequences")
