"""Criteria management API: list, review, approve, reject, edit, add, delete."""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Criterion, Tender
from app.db.session import get_session

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/tenders/{tender_id}/criteria", tags=["criteria"])

_REVIEW_STATUSES = {"pending_review", "approved", "rejected", "needs_review"}
_CRITERION_TYPES = {
    "numeric_threshold", "date_validity", "document_required",
    "boolean_declaration", "descriptive", "experience",
}


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class CriterionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    tender_id: UUID
    position: int
    title: str
    category: str | None
    description: str | None
    type: str
    locked: bool
    is_mandatory: bool
    applies_to: str
    source_page: int | None
    source_quote: str | None
    review_status: str
    params: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class CriterionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    category: str | None = None
    description: str | None = None
    type: str = "descriptive"
    is_mandatory: bool = True
    applies_to: str = "bidder"
    source_page: int | None = None
    source_quote: str | None = None
    params: dict[str, Any] = Field(default_factory=dict)


class CriterionUpdate(BaseModel):
    title: str | None = None
    category: str | None = None
    description: str | None = None
    type: str | None = None
    is_mandatory: bool | None = None
    applies_to: str | None = None
    source_page: int | None = None
    source_quote: str | None = None
    params: dict[str, Any] | None = None


class ReviewAction(BaseModel):
    action: str = Field(..., pattern="^(approve|reject|needs_review)$")
    reason: str | None = None


class CriteriaSummary(BaseModel):
    total: int
    by_category: dict[str, int]
    by_review_status: dict[str, int]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_tender_or_404(tender_id: UUID, session: Session) -> Tender:
    tender = session.get(Tender, tender_id)
    if tender is None:
        raise HTTPException(status_code=404, detail="Tender not found.")
    return tender


def _get_criterion_or_404(criterion_id: UUID, tender_id: UUID, session: Session) -> Criterion:
    c = session.scalar(
        select(Criterion).where(
            Criterion.id == criterion_id,
            Criterion.tender_id == tender_id,
        )
    )
    if c is None:
        raise HTTPException(status_code=404, detail="Criterion not found.")
    return c


def _next_position(session: Session, tender_id: UUID) -> int:
    from sqlalchemy import func
    max_pos = session.scalar(
        select(func.max(Criterion.position)).where(Criterion.tender_id == tender_id)
    )
    return (max_pos or 0) + 1


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("", response_model=list[CriterionOut])
def list_criteria(
    tender_id: UUID,
    category: str | None = None,
    review_status: str | None = None,
    session: Session = Depends(get_session),
) -> list[Criterion]:
    _get_tender_or_404(tender_id, session)
    q = select(Criterion).where(Criterion.tender_id == tender_id).order_by(Criterion.position)
    if category:
        q = q.where(Criterion.category == category.upper())
    if review_status:
        q = q.where(Criterion.review_status == review_status.lower())
    return list(session.scalars(q).all())


@router.get("/summary", response_model=CriteriaSummary)
def criteria_summary(
    tender_id: UUID,
    session: Session = Depends(get_session),
) -> CriteriaSummary:
    _get_tender_or_404(tender_id, session)
    all_criteria = list(
        session.scalars(select(Criterion).where(Criterion.tender_id == tender_id)).all()
    )
    by_cat: dict[str, int] = {}
    by_status: dict[str, int] = {}
    for c in all_criteria:
        cat = c.category or "OTHER"
        by_cat[cat] = by_cat.get(cat, 0) + 1
        by_status[c.review_status] = by_status.get(c.review_status, 0) + 1
    return CriteriaSummary(total=len(all_criteria), by_category=by_cat, by_review_status=by_status)


@router.get("/{criterion_id}", response_model=CriterionOut)
def get_criterion(
    tender_id: UUID,
    criterion_id: UUID,
    session: Session = Depends(get_session),
) -> Criterion:
    return _get_criterion_or_404(criterion_id, tender_id, session)


@router.post("", response_model=CriterionOut, status_code=status.HTTP_201_CREATED)
def add_criterion(
    tender_id: UUID,
    body: CriterionCreate,
    session: Session = Depends(get_session),
) -> Criterion:
    """Manually add a criterion (e.g. one missed by extraction)."""
    _get_tender_or_404(tender_id, session)
    if body.type not in _CRITERION_TYPES:
        raise HTTPException(status_code=422, detail=f"Invalid criterion type: {body.type}")
    params = body.params or {}
    if "type" not in params:
        params["type"] = body.type
    c = Criterion(
        tender_id=tender_id,
        position=_next_position(session, tender_id),
        title=body.title,
        category=body.category,
        description=body.description,
        type=body.type,
        is_mandatory=body.is_mandatory,
        applies_to=body.applies_to,
        source_page=body.source_page,
        source_quote=body.source_quote,
        review_status="pending_review",
        params=params,
    )
    session.add(c)
    session.commit()
    session.refresh(c)
    return c


@router.patch("/{criterion_id}", response_model=CriterionOut)
def update_criterion(
    tender_id: UUID,
    criterion_id: UUID,
    body: CriterionUpdate,
    session: Session = Depends(get_session),
) -> Criterion:
    c = _get_criterion_or_404(criterion_id, tender_id, session)
    if c.locked:
        raise HTTPException(status_code=409, detail="Criterion is locked and cannot be edited.")
    update_data = body.model_dump(exclude_none=True)
    for field, value in update_data.items():
        setattr(c, field, value)
    # Reset to pending_review when edited, unless it was needs_review
    if c.review_status == "approved":
        c.review_status = "pending_review"
    session.commit()
    session.refresh(c)
    return c


@router.post("/{criterion_id}/review", response_model=CriterionOut)
def review_criterion(
    tender_id: UUID,
    criterion_id: UUID,
    body: ReviewAction,
    session: Session = Depends(get_session),
) -> Criterion:
    """Approve, reject, or flag a criterion for further review."""
    c = _get_criterion_or_404(criterion_id, tender_id, session)
    if body.action == "approve":
        c.review_status = "approved"
    elif body.action == "reject":
        c.review_status = "rejected"
    elif body.action == "needs_review":
        c.review_status = "needs_review"
    session.commit()
    session.refresh(c)
    return c


@router.post("/approve-all", response_model=CriteriaSummary)
def approve_all_pending(
    tender_id: UUID,
    session: Session = Depends(get_session),
) -> CriteriaSummary:
    """Approve all pending_review criteria at once."""
    _get_tender_or_404(tender_id, session)
    pending = list(
        session.scalars(
            select(Criterion).where(
                Criterion.tender_id == tender_id,
                Criterion.review_status == "pending_review",
            )
        ).all()
    )
    for c in pending:
        c.review_status = "approved"
    session.commit()
    # Return updated summary
    return criteria_summary(tender_id, session)


@router.post("/lock", response_model=dict)
def lock_criteria(
    tender_id: UUID,
    session: Session = Depends(get_session),
) -> dict:
    """Lock all approved criteria. Updates tender status to criteria_locked."""
    tender = _get_tender_or_404(tender_id, session)
    approved = list(
        session.scalars(
            select(Criterion).where(
                Criterion.tender_id == tender_id,
                Criterion.review_status == "approved",
            )
        ).all()
    )
    if not approved:
        raise HTTPException(status_code=400, detail="No approved criteria to lock.")
    for c in approved:
        c.locked = True
    tender.status = "criteria_locked"
    session.commit()
    return {"locked": len(approved)}


@router.delete("/{criterion_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_criterion(
    tender_id: UUID,
    criterion_id: UUID,
    session: Session = Depends(get_session),
) -> None:
    c = _get_criterion_or_404(criterion_id, tender_id, session)
    if c.locked:
        raise HTTPException(status_code=409, detail="Locked criteria cannot be deleted.")
    session.delete(c)
    session.commit()
