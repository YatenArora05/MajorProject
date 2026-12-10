from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    event,
    text as sql_text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.audit import validate_audit_snapshot
from app.db.base import UUIDTimestamped, Vector


class User(UUIDTimestamped):
    __tablename__ = "user"
    __table_args__ = (CheckConstraint("role IN ('admin', 'evaluator')", name="role_values"),)

    email: Mapped[str] = mapped_column(String(320), nullable=False, unique=True)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    role: Mapped[str] = mapped_column(Text, nullable=False, server_default="evaluator")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("true"))


class Tender(UUIDTimestamped):
    __tablename__ = "tender"
    __table_args__ = (
        CheckConstraint(
            "status IN ('draft','criteria_review','criteria_locked','bids_uploaded','evaluating','done')",
            name="status_values",
        ),
        CheckConstraint("offer_validity_days IS NULL OR offer_validity_days >= 0", name="offer_validity_nonnegative"),
        CheckConstraint("clarification_days IS NULL OR clarification_days >= 0", name="clarification_days_nonnegative"),
        CheckConstraint("emd_amount IS NULL OR emd_amount >= 0", name="emd_amount_nonnegative"),
        CheckConstraint("epbg_percent IS NULL OR (epbg_percent >= 0 AND epbg_percent <= 100)", name="epbg_percent_range"),
        CheckConstraint("epbg_months IS NULL OR epbg_months >= 0", name="epbg_months_nonnegative"),
    )

    bid_number: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    bid_date: Mapped[date | None] = mapped_column(Date)
    bid_end_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    bid_opening_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    offer_validity_days: Mapped[int | None] = mapped_column(Integer)
    bid_type: Mapped[str | None] = mapped_column(Text)
    evaluation_method: Mapped[str | None] = mapped_column(Text)
    ra_enabled: Mapped[bool | None] = mapped_column(Boolean)
    inspection_required: Mapped[bool | None] = mapped_column(Boolean)
    clarification_days: Mapped[int | None] = mapped_column(Integer)
    ministry: Mapped[str | None] = mapped_column(Text)
    department: Mapped[str | None] = mapped_column(Text)
    organisation: Mapped[str | None] = mapped_column(Text)
    office: Mapped[str | None] = mapped_column(Text)
    emd_amount: Mapped[Decimal | None] = mapped_column(Numeric(16, 2))
    epbg_percent: Mapped[Decimal | None] = mapped_column(Numeric(6, 3))
    epbg_months: Mapped[int | None] = mapped_column(Integer)
    advisory_bank: Mapped[str | None] = mapped_column(Text)
    beneficiary: Mapped[str | None] = mapped_column(Text)
    mii_preference: Mapped[bool | None] = mapped_column(Boolean)
    mse_preference: Mapped[bool | None] = mapped_column(Boolean)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="draft")
    circular_document_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("document.id", ondelete="SET NULL", use_alter=True, name="fk_tender_circular_document"),
    )
    raw_extra: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict, server_default=sql_text("'{}'::jsonb"))
    created_by: Mapped[UUID | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL"))

    items: Mapped[list[TenderItem]] = relationship(back_populates="tender", cascade="all, delete-orphan", passive_deletes=True)
    consignees: Mapped[list[Consignee]] = relationship(back_populates="tender", cascade="all, delete-orphan", passive_deletes=True)
    criteria: Mapped[list[Criterion]] = relationship(back_populates="tender", cascade="all, delete-orphan", passive_deletes=True)
    required_documents: Mapped[list[RequiredDocument]] = relationship(back_populates="tender", cascade="all, delete-orphan", passive_deletes=True)
    bidders: Mapped[list[Bidder]] = relationship(back_populates="tender", cascade="all, delete-orphan", passive_deletes=True)
    chunks: Mapped[list[Chunk]] = relationship(back_populates="tender", cascade="all, delete-orphan", passive_deletes=True)
    evaluations: Mapped[list[Evaluation]] = relationship(back_populates="tender", cascade="all, delete-orphan", passive_deletes=True)
    extraction_jobs: Mapped[list[ExtractionJob]] = relationship(back_populates="tender", cascade="all, delete-orphan", passive_deletes=True)


class TenderItem(UUIDTimestamped):
    __tablename__ = "tender_item"

    tender_id: Mapped[UUID] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), nullable=False, index=True)
    category: Mapped[str | None] = mapped_column(Text)
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(14, 3))
    class1_local_content_pct: Mapped[Decimal | None] = mapped_column(Numeric(6, 3))
    class2_local_content_pct: Mapped[Decimal | None] = mapped_column(Numeric(6, 3))
    tender: Mapped[Tender] = relationship(back_populates="items")
    specifications: Mapped[list[SpecRequirement]] = relationship(back_populates="tender_item", cascade="all, delete-orphan", passive_deletes=True)


class Consignee(UUIDTimestamped):
    __tablename__ = "consignee"

    tender_id: Mapped[UUID] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    address: Mapped[str | None] = mapped_column(Text)
    pincode: Mapped[str | None] = mapped_column(String(20))
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(14, 3))
    delivery_days: Mapped[int | None] = mapped_column(Integer)
    tender: Mapped[Tender] = relationship(back_populates="consignees")


class Criterion(UUIDTimestamped):
    __tablename__ = "criterion"
    __table_args__ = (
        CheckConstraint(
            "type IN ('numeric_threshold','date_validity','document_required',"
            "'boolean_declaration','descriptive','experience')",
            name="type_values",
        ),
        CheckConstraint("applies_to IN ('bidder','oem','bidder_or_oem')", name="applies_to_values"),
        CheckConstraint(
            "review_status IN ('pending_review','approved','rejected','needs_review')",
            name="review_status_values",
        ),
        UniqueConstraint("tender_id", "position", name="uq_criterion_tender_position"),
    )

    tender_id: Mapped[UUID] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), nullable=False, index=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    code: Mapped[str | None] = mapped_column(String(80))
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    group_name: Mapped[str | None] = mapped_column(Text)
    # category is a free-text label: FINANCIAL, EXPERIENCE, TECHNICAL, LEGAL, DOCUMENT, OTHER
    category: Mapped[str | None] = mapped_column(Text)
    type: Mapped[str] = mapped_column(Text, nullable=False)
    operator: Mapped[str | None] = mapped_column(Text)
    threshold_value: Mapped[Decimal | None] = mapped_column(Numeric(18, 4))
    unit: Mapped[str | None] = mapped_column(Text)
    is_mandatory: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("true"))
    applies_to: Mapped[str] = mapped_column(Text, nullable=False, server_default="bidder")
    exemptions: Mapped[list[Any]] = mapped_column(JSONB, nullable=False, default=list, server_default=sql_text("'[]'::jsonb"))
    params: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict, server_default=sql_text("'{}'::jsonb"))
    source_page: Mapped[int | None] = mapped_column(Integer)
    source_quote: Mapped[str | None] = mapped_column(Text)
    locked: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("false"))
    review_status: Mapped[str] = mapped_column(Text, nullable=False, server_default="pending_review")
    embedding: Mapped[list[float] | None] = mapped_column(Vector(1024))
    tender: Mapped[Tender] = relationship(back_populates="criteria")
    results: Mapped[list[CriterionResult]] = relationship(back_populates="criterion", passive_deletes=True)


class SpecRequirement(UUIDTimestamped):
    __tablename__ = "spec_requirement"
    __table_args__ = (
        CheckConstraint("comparison_mode IN ('exact','in_list','numeric_gte','ordered_gte','boolean')", name="comparison_mode_values"),
    )

    tender_item_id: Mapped[UUID] = mapped_column(ForeignKey("tender_item.id", ondelete="CASCADE"), nullable=False, index=True)
    section: Mapped[str | None] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    allowed_values: Mapped[Any] = mapped_column(JSONB, nullable=False, default=list, server_default=sql_text("'[]'::jsonb"))
    comparison_mode: Mapped[str] = mapped_column(Text, nullable=False)
    or_higher: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("false"))
    unit: Mapped[str | None] = mapped_column(Text)
    is_mandatory: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("true"))
    source_page: Mapped[int | None] = mapped_column(Integer)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(1024))
    tender_item: Mapped[TenderItem] = relationship(back_populates="specifications")
    results: Mapped[list[SpecResult]] = relationship(back_populates="spec_requirement", passive_deletes=True)


class RequiredDocument(UUIDTimestamped):
    __tablename__ = "required_document"

    tender_id: Mapped[UUID] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    linked_criterion_id: Mapped[UUID | None] = mapped_column(ForeignKey("criterion.id", ondelete="SET NULL"))
    is_mandatory: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("true"))
    tender: Mapped[Tender] = relationship(back_populates="required_documents")


class Bidder(UUIDTimestamped):
    __tablename__ = "bidder"
    __table_args__ = (
        CheckConstraint("status IN ('created','uploaded','processing','ready','failed')", name="status_values"),
        UniqueConstraint("tender_id", "company_name", name="uq_bidder_tender_company"),
        UniqueConstraint("tender_id", "id", name="uq_bidder_tender_id"),
    )

    tender_id: Mapped[UUID] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), nullable=False)
    company_name: Mapped[str] = mapped_column(String(300), nullable=False)
    contact_email: Mapped[str | None] = mapped_column(String(320))
    contact_phone: Mapped[str | None] = mapped_column(String(50))
    is_oem: Mapped[bool | None] = mapped_column(Boolean)
    is_mse: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("false"))
    is_startup: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("false"))
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="created")
    tender: Mapped[Tender] = relationship(back_populates="bidders")
    submissions: Mapped[list[Submission]] = relationship(back_populates="bidder", cascade="all, delete-orphan", passive_deletes=True)
    documents: Mapped[list[Document]] = relationship(back_populates="bidder", cascade="all, delete-orphan", passive_deletes=True)
    chunks: Mapped[list[Chunk]] = relationship(back_populates="bidder", cascade="all, delete-orphan", passive_deletes=True, overlaps="tender,chunks")


class Submission(UUIDTimestamped):
    __tablename__ = "submission"
    __table_args__ = (
        CheckConstraint("status IN ('uploaded','extracting','parsing','indexing','ready','failed')", name="status_values"),
        UniqueConstraint("bidder_id", "sha256", name="uq_submission_bidder_sha256"),
    )

    bidder_id: Mapped[UUID] = mapped_column(ForeignKey("bidder.id", ondelete="CASCADE"), nullable=False, index=True)
    original_zip_name: Mapped[str] = mapped_column(Text, nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="uploaded")
    error_message: Mapped[str | None] = mapped_column(Text)
    total_files: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    parsed_files: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    bidder: Mapped[Bidder] = relationship(back_populates="submissions")
    documents: Mapped[list[Document]] = relationship(back_populates="submission", cascade="all, delete-orphan", passive_deletes=True)


class Document(UUIDTimestamped):
    __tablename__ = "document"
    __table_args__ = (
        CheckConstraint("owner_type IN ('tender','bidder')", name="owner_type_values"),
        CheckConstraint(
            "(owner_type = 'tender' AND tender_id IS NOT NULL AND bidder_id IS NULL) OR "
            "(owner_type = 'bidder' AND bidder_id IS NOT NULL AND tender_id IS NULL)",
            name="owner_matches_fk",
        ),
        CheckConstraint("status IN ('uploaded','parsing','parsed','failed')", name="status_values"),
        UniqueConstraint("id", "bidder_id", name="uq_document_id_bidder"),
    )

    owner_type: Mapped[str] = mapped_column(Text, nullable=False)
    tender_id: Mapped[UUID | None] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), index=True)
    bidder_id: Mapped[UUID | None] = mapped_column(ForeignKey("bidder.id", ondelete="CASCADE"), index=True)
    submission_id: Mapped[UUID | None] = mapped_column(ForeignKey("submission.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(Text, nullable=False)
    path_in_zip: Mapped[str | None] = mapped_column(Text)
    stored_path: Mapped[str] = mapped_column(Text, nullable=False)
    mime: Mapped[str | None] = mapped_column(String(255))
    doc_type_guess: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="uploaded")
    page_count: Mapped[int | None] = mapped_column(Integer)
    sha256: Mapped[str | None] = mapped_column(String(64))
    tender: Mapped[Tender | None] = relationship(foreign_keys=[tender_id])
    bidder: Mapped[Bidder | None] = relationship(back_populates="documents", foreign_keys=[bidder_id])
    submission: Mapped[Submission | None] = relationship(back_populates="documents")
    pages: Mapped[list[DocumentPage]] = relationship(back_populates="document", cascade="all, delete-orphan", passive_deletes=True)
    chunks: Mapped[list[Chunk]] = relationship(back_populates="document", cascade="all, delete-orphan", passive_deletes=True, foreign_keys="Chunk.document_id")


class DocumentPage(UUIDTimestamped):
    __tablename__ = "document_page"
    __table_args__ = (UniqueConstraint("document_id", "page_number", name="uq_document_page_number"),)

    document_id: Mapped[UUID] = mapped_column(ForeignKey("document.id", ondelete="CASCADE"), nullable=False, index=True)
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    ocr_used: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=sql_text("false"))
    document: Mapped[Document] = relationship(back_populates="pages")


class Chunk(UUIDTimestamped):
    __tablename__ = "chunk"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tender_id", "bidder_id"],
            ["bidder.tender_id", "bidder.id"],
            ondelete="CASCADE",
            name="fk_chunk_tender_bidder_same_tender",
        ),
        ForeignKeyConstraint(
            ["document_id", "bidder_id"],
            ["document.id", "document.bidder_id"],
            ondelete="CASCADE",
            name="fk_chunk_document_bidder_same_bidder",
        ),
        Index("ix_chunk_tender_bidder", "tender_id", "bidder_id"),
        Index("ix_chunk_embedding_hnsw", "embedding", postgresql_using="hnsw", postgresql_with={"m": 16, "ef_construction": 64}, postgresql_ops={"embedding": "vector_cosine_ops"}),
        CheckConstraint("tokens IS NULL OR tokens >= 0", name="tokens_nonnegative"),
    )

    tender_id: Mapped[UUID] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), nullable=False)
    bidder_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True))
    document_id: Mapped[UUID] = mapped_column(ForeignKey("document.id", ondelete="CASCADE"), nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float]] = mapped_column(Vector(1024), nullable=False)
    tokens: Mapped[int | None] = mapped_column(Integer)
    tender: Mapped[Tender] = relationship(back_populates="chunks", foreign_keys=[tender_id])
    bidder: Mapped[Bidder | None] = relationship(back_populates="chunks", foreign_keys=[tender_id, bidder_id], overlaps="tender,chunks")
    document: Mapped[Document] = relationship(back_populates="chunks", foreign_keys=[document_id])


class Evaluation(UUIDTimestamped):
    __tablename__ = "evaluation"
    __table_args__ = (CheckConstraint("status IN ('queued','running','completed','failed')", name="status_values"),)

    tender_id: Mapped[UUID] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="queued")
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    provider: Mapped[str | None] = mapped_column(Text)
    model: Mapped[str | None] = mapped_column(Text)
    privacy_mode: Mapped[str | None] = mapped_column(Text)
    tokens_in: Mapped[int | None] = mapped_column(Integer)
    tokens_out: Mapped[int | None] = mapped_column(Integer)
    created_by: Mapped[UUID | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL"))
    tender: Mapped[Tender] = relationship(back_populates="evaluations")
    criterion_results: Mapped[list[CriterionResult]] = relationship(back_populates="evaluation", cascade="all, delete-orphan", passive_deletes=True)
    spec_results: Mapped[list[SpecResult]] = relationship(back_populates="evaluation", cascade="all, delete-orphan", passive_deletes=True)


class CriterionResult(UUIDTimestamped):
    __tablename__ = "criterion_result"
    __table_args__ = (
        CheckConstraint("verdict IN ('met','not_met','partial','needs_review','not_applicable')", name="verdict_values"),
        CheckConstraint("override_verdict IS NULL OR override_verdict IN ('met','not_met','partial','needs_review','not_applicable')", name="override_verdict_values"),
        CheckConstraint("confidence IS NULL OR (confidence >= 0 AND confidence <= 1)", name="confidence_range"),
        CheckConstraint("override_verdict IS NULL OR override_reason IS NOT NULL", name="override_requires_reason"),
        UniqueConstraint("evaluation_id", "criterion_id", "bidder_id", name="uq_criterion_result_evaluation_criterion_bidder"),
    )

    evaluation_id: Mapped[UUID] = mapped_column(ForeignKey("evaluation.id", ondelete="CASCADE"), nullable=False)
    criterion_id: Mapped[UUID] = mapped_column(ForeignKey("criterion.id", ondelete="CASCADE"), nullable=False)
    bidder_id: Mapped[UUID] = mapped_column(ForeignKey("bidder.id", ondelete="CASCADE"), nullable=False)
    verdict: Mapped[str] = mapped_column(Text, nullable=False)
    extracted_value: Mapped[str | None] = mapped_column(Text)
    computed_value: Mapped[str | None] = mapped_column(Text)
    reasoning: Mapped[str | None] = mapped_column(Text)
    confidence: Mapped[float | None] = mapped_column(Float)
    evidence_document_id: Mapped[UUID | None] = mapped_column(ForeignKey("document.id", ondelete="SET NULL"))
    evidence_page: Mapped[int | None] = mapped_column(Integer)
    evidence_quote: Mapped[str | None] = mapped_column(Text)
    retrieved_chunk_ids: Mapped[list[UUID]] = mapped_column(ARRAY(Uuid(as_uuid=True)), nullable=False, default=list, server_default=sql_text("'{}'"))
    overridden_by: Mapped[UUID | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL"))
    override_verdict: Mapped[str | None] = mapped_column(Text)
    override_reason: Mapped[str | None] = mapped_column(Text)
    overridden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    evaluation: Mapped[Evaluation] = relationship(back_populates="criterion_results")
    criterion: Mapped[Criterion] = relationship(back_populates="results")


class SpecResult(UUIDTimestamped):
    __tablename__ = "spec_result"
    __table_args__ = (
        CheckConstraint("verdict IN ('met','not_met','partial','needs_review','not_applicable')", name="verdict_values"),
        CheckConstraint("override_verdict IS NULL OR override_verdict IN ('met','not_met','partial','needs_review','not_applicable')", name="override_verdict_values"),
        CheckConstraint("confidence IS NULL OR (confidence >= 0 AND confidence <= 1)", name="confidence_range"),
        CheckConstraint("override_verdict IS NULL OR override_reason IS NOT NULL", name="override_requires_reason"),
        UniqueConstraint("evaluation_id", "spec_requirement_id", "bidder_id", name="uq_spec_result_evaluation_spec_bidder"),
    )

    evaluation_id: Mapped[UUID] = mapped_column(ForeignKey("evaluation.id", ondelete="CASCADE"), nullable=False)
    spec_requirement_id: Mapped[UUID] = mapped_column(ForeignKey("spec_requirement.id", ondelete="CASCADE"), nullable=False)
    bidder_id: Mapped[UUID] = mapped_column(ForeignKey("bidder.id", ondelete="CASCADE"), nullable=False)
    offered_value: Mapped[str | None] = mapped_column(Text)
    verdict: Mapped[str] = mapped_column(Text, nullable=False)
    reasoning: Mapped[str | None] = mapped_column(Text)
    confidence: Mapped[float | None] = mapped_column(Float)
    evidence_document_id: Mapped[UUID | None] = mapped_column(ForeignKey("document.id", ondelete="SET NULL"))
    evidence_page: Mapped[int | None] = mapped_column(Integer)
    evidence_quote: Mapped[str | None] = mapped_column(Text)
    retrieved_chunk_ids: Mapped[list[UUID]] = mapped_column(ARRAY(Uuid(as_uuid=True)), nullable=False, default=list, server_default=sql_text("'{}'"))
    overridden_by: Mapped[UUID | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL"))
    override_verdict: Mapped[str | None] = mapped_column(Text)
    override_reason: Mapped[str | None] = mapped_column(Text)
    overridden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    evaluation: Mapped[Evaluation] = relationship(back_populates="spec_results")
    spec_requirement: Mapped[SpecRequirement] = relationship(back_populates="results")


class ExtractionJob(UUIDTimestamped):
    __tablename__ = "extraction_job"
    __table_args__ = (
        CheckConstraint("status IN ('pending','processing','completed','failed')", name="status_values"),
    )

    tender_id: Mapped[UUID] = mapped_column(ForeignKey("tender.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id: Mapped[UUID] = mapped_column(ForeignKey("document.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="pending")
    criteria_extracted: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    error_message: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    tender: Mapped[Tender] = relationship(back_populates="extraction_jobs")
    document: Mapped[Document] = relationship()


class AuditLog(UUIDTimestamped):
    __tablename__ = "audit_log"

    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(Text, nullable=False)
    entity_type: Mapped[str] = mapped_column(Text, nullable=False)
    entity_id: Mapped[UUID | None] = mapped_column(Uuid(as_uuid=True))
    before: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    after: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    ip: Mapped[str | None] = mapped_column(String(64))
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=sql_text("now()"))


@event.listens_for(AuditLog, "before_insert")
@event.listens_for(AuditLog, "before_update")
def reject_sensitive_audit_content(_mapper: Any, _connection: Any, target: AuditLog) -> None:
    validate_audit_snapshot(target.before, "before")
    validate_audit_snapshot(target.after, "after")


__all__ = [
    "User", "Tender", "TenderItem", "Consignee", "Criterion", "SpecRequirement",
    "RequiredDocument", "Bidder", "Submission", "Document", "DocumentPage", "Chunk",
    "Evaluation", "CriterionResult", "SpecResult", "ExtractionJob", "AuditLog",
]
