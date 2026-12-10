"""Add review_status to criterion and create extraction_job table.

Revision ID: 0002_extraction
Revises: 0001_initial_schema
Create Date: 2025-01-01
"""
from alembic import op
import sqlalchemy as sa

revision: str = "0002_extraction"
down_revision: str | None = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Extend criterion CHECK to include 'experience'
    op.execute("ALTER TABLE criterion DROP CONSTRAINT ck_criterion_type_values")
    op.execute(
        "ALTER TABLE criterion ADD CONSTRAINT ck_criterion_type_values "
        "CHECK (type IN ('numeric_threshold','date_validity','document_required',"
        "'boolean_declaration','descriptive','experience'))"
    )

    # Add review_status column to criterion
    op.execute(
        "ALTER TABLE criterion ADD COLUMN IF NOT EXISTS review_status TEXT "
        "NOT NULL DEFAULT 'pending_review'"
    )
    op.execute(
        "ALTER TABLE criterion ADD CONSTRAINT ck_criterion_review_status "
        "CHECK (review_status IN ('pending_review','approved','rejected','needs_review'))"
    )

    # Add category column to criterion
    op.execute(
        "ALTER TABLE criterion ADD COLUMN IF NOT EXISTS category TEXT"
    )

    # Add extraction_job table
    op.execute(
        """
        CREATE TABLE extraction_job (
            id UUID NOT NULL DEFAULT gen_random_uuid(),
            tender_id UUID NOT NULL,
            document_id UUID NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            criteria_extracted INTEGER DEFAULT 0 NOT NULL,
            error_message TEXT,
            started_at TIMESTAMPTZ,
            finished_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
            updated_at TIMESTAMPTZ DEFAULT now() NOT NULL,
            CONSTRAINT pk_extraction_job PRIMARY KEY (id),
            CONSTRAINT ck_extraction_job_status CHECK (
                status IN ('pending','processing','completed','failed')
            ),
            CONSTRAINT fk_extraction_job_tender FOREIGN KEY (tender_id)
                REFERENCES tender(id) ON DELETE CASCADE,
            CONSTRAINT fk_extraction_job_document FOREIGN KEY (document_id)
                REFERENCES document(id) ON DELETE CASCADE
        )
        """
    )
    op.execute("CREATE INDEX ix_extraction_job_tender_id ON extraction_job (tender_id)")
    op.execute("CREATE INDEX ix_extraction_job_document_id ON extraction_job (document_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS extraction_job CASCADE")
    op.execute("ALTER TABLE criterion DROP CONSTRAINT IF EXISTS ck_criterion_review_status")
    op.execute("ALTER TABLE criterion DROP COLUMN IF EXISTS review_status")
    op.execute("ALTER TABLE criterion DROP COLUMN IF EXISTS category")
    op.execute("ALTER TABLE criterion DROP CONSTRAINT IF EXISTS ck_criterion_type_values")
    op.execute(
        "ALTER TABLE criterion ADD CONSTRAINT ck_criterion_type_values "
        "CHECK (type IN ('numeric_threshold','date_validity','document_required',"
        "'boolean_declaration','descriptive'))"
    )
