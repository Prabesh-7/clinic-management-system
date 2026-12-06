"""add clinic approval and payment tracking

Revision ID: 20261206_0007
Revises: 20261123_0006
Create Date: 2026-12-06
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "20261206_0007"
down_revision: Union[str, Sequence[str], None] = "20261123_0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "clinics",
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "clinics",
        sa.Column("approved_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_clinics_approved_by_user_id_users",
        "clinics",
        "users",
        ["approved_by_user_id"],
        ["id"],
        ondelete="NO ACTION",
    )

    payment_method = postgresql.ENUM(
        "cash",
        "bank_transfer",
        "card",
        "mobile_wallet",
        "other",
        name="clinic_payment_method",
        create_type=False,
    )
    payment_method.create(op.get_bind(), checkfirst=True)
    op.create_table(
        "clinic_payments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("clinic_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("duration_months", sa.Integer(), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=False),
        sa.Column("coverage_starts_on", sa.Date(), nullable=False),
        sa.Column("coverage_ends_on", sa.Date(), nullable=False),
        sa.Column("payment_method", payment_method, nullable=False),
        sa.Column("recorded_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "amount > 0",
            name="ck_clinic_payment_amount_positive",
        ),
        sa.CheckConstraint(
            "duration_months > 0",
            name="ck_clinic_payment_duration_positive",
        ),
        sa.CheckConstraint(
            "coverage_ends_on >= coverage_starts_on",
            name="ck_clinic_payment_coverage_dates",
        ),
        sa.ForeignKeyConstraint(
            ["clinic_id"],
            ["clinics.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by_user_id"],
            ["users.id"],
            ondelete="NO ACTION",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_clinic_payments_clinic_id",
        "clinic_payments",
        ["clinic_id"],
        unique=False,
    )

    clinic_status = postgresql.ENUM(name="clinic_status", create_type=False)
    op.create_table(
        "clinic_status_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("clinic_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("previous_status", clinic_status, nullable=True),
        sa.Column("new_status", clinic_status, nullable=False),
        sa.Column("changed_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("note", sa.String(length=500), nullable=True),
        sa.Column(
            "changed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["clinic_id"],
            ["clinics.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["changed_by_user_id"],
            ["users.id"],
            ondelete="NO ACTION",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_clinic_status_history_clinic_id",
        "clinic_status_history",
        ["clinic_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_clinic_status_history_clinic_id",
        table_name="clinic_status_history",
    )
    op.drop_table("clinic_status_history")
    op.drop_index("ix_clinic_payments_clinic_id", table_name="clinic_payments")
    op.drop_table("clinic_payments")
    postgresql.ENUM(name="clinic_payment_method").drop(
        op.get_bind(),
        checkfirst=True,
    )
    op.drop_constraint(
        "fk_clinics_approved_by_user_id_users",
        "clinics",
        type_="foreignkey",
    )
    op.drop_column("clinics", "approved_by_user_id")
    op.drop_column("clinics", "approved_at")
