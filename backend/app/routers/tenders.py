"""Tender management API.

Two-phase extraction:
  POST /{tender_id}/upload  — saves the file, parses pages, creates an
                              ExtractionJob, and returns job_id immediately.
  GET  /{tender_id}/stream/{job_id} — SSE endpoint that runs the LLM window
                              by window, persists each criterion as it is
                              found, and streams it to the browser as a
                              JSON event.  The browser can render each row
                              the moment it arrives.

Event types sent over the SSE stream:
  event: progress   — {"window": N, "total_windows": N, "pages": "1-3"}
  event: criterion  — full Criterion JSON (as stored in DB)
  event: done       — {"total": N}
  event: error      — {"detail": "..."}
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import uuid
from collections.abc import Generator
from datetime import date, datetime, time, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.models import Criterion, Document, DocumentPage, ExtractionJob, Tender
from app.db.session import get_session
from app.services.extraction.extractor import ExtractedCriterion, RequirementsExtractor
from app.services.extraction.parser import parse_document
from app.services.llm.factory import create_llm_provider

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/tenders", tags=["tenders"])


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

class TenderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    bid_number: str
    title: str
    department: str | None
    bid_end_at: datetime | None
    status: str
    created_at: datetime
    updated_at: datetime


class ExtractionJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    tender_id: UUID
    document_id: UUID
    status: str
    criteria_extracted: int
    error_message: str | None
    started_at: datetime | None
    finished_at: datetime | None
    created_at: datetime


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


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

def _get_tender_or_404(tender_id: UUID, session: Session) -> Tender:
    tender = session.get(Tender, tender_id)
    if tender is None:
        raise HTTPException(status_code=404, detail="Tender not found.")
    return tender


def _save_upload(file: UploadFile, upload_dir: str) -> tuple[str, str]:
    os.makedirs(upload_dir, exist_ok=True)
    ext = os.path.splitext(file.filename or "file.pdf")[1].lower() or ".pdf"
    stored_name = f"{uuid.uuid4().hex}{ext}"
    stored_path = os.path.join(upload_dir, stored_name)
    h = hashlib.sha256()
    with open(stored_path, "wb") as f:
        while chunk := file.file.read(1024 * 64):
            h.update(chunk)
            f.write(chunk)
    return stored_path, h.hexdigest()


def _next_position(session: Session, tender_id: UUID) -> int:
    max_pos = session.scalar(
        select(func.max(Criterion.position)).where(Criterion.tender_id == tender_id)
    )
    return (max_pos or 0) + 1


def _existing_keys(session: Session, tender_id: UUID) -> set[tuple[str, str, str]]:
    return {
        (c.title.lower(), c.category or "", c.applies_to)
        for c in session.scalars(
            select(Criterion).where(Criterion.tender_id == tender_id)
        ).all()
    }


def _persist_one(
    session: Session,
    tender_id: UUID,
    document_id: UUID,
    ec: ExtractedCriterion,
    seen_keys: set[tuple[str, str, str]],
) -> Criterion | None:
    """Persist one ExtractedCriterion. Returns the ORM row or None if duplicate."""
    key = (ec.title.lower(), ec.category or "", ec.applies_to)
    if key in seen_keys:
        return None
    seen_keys.add(key)
    c = Criterion(
        tender_id=tender_id,
        position=_next_position(session, tender_id),
        title=ec.title,
        category=ec.category,
        description=ec.description,
        type=ec.criterion_type,
        is_mandatory=ec.is_mandatory,
        applies_to=ec.applies_to,
        source_page=ec.source_page,
        source_quote=ec.evidence_quote or None,
        review_status="needs_review" if ec.needs_review else "pending_review",
        params={
            "type": ec.criterion_type,
            "confidence": ec.confidence,
            "minimum_value": ec.minimum_value,
            "maximum_value": ec.maximum_value,
            "unit": ec.unit,
            "currency": ec.currency,
            "applicable_period": ec.applicable_period,
            "required_documents": ec.required_documents,
            "source_document_id": str(document_id),
        },
    )
    session.add(c)
    session.flush()
    session.refresh(c)
    return c


def _criterion_to_dict(c: Criterion) -> dict[str, Any]:
    return {
        "id": str(c.id),
        "tender_id": str(c.tender_id),
        "position": c.position,
        "title": c.title,
        "category": c.category,
        "description": c.description,
        "type": c.type,
        "locked": c.locked,
        "is_mandatory": c.is_mandatory,
        "applies_to": c.applies_to,
        "source_page": c.source_page,
        "source_quote": c.source_quote,
        "review_status": c.review_status,
        "params": c.params,
        "created_at": c.created_at.isoformat(),
        "updated_at": c.updated_at.isoformat(),
    }


def _sse(event: str, data: Any) -> str:
    """Format one SSE frame."""
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("", response_model=list[TenderOut])
def list_tenders(session: Session = Depends(get_session)) -> list[Tender]:
    return list(session.scalars(select(Tender).order_by(Tender.created_at.desc())).all())


@router.post("", response_model=TenderOut, status_code=status.HTTP_201_CREATED)
def create_tender(
    title: str = Form(...),
    bid_number: str = Form(...),
    department: str = Form(""),
    bid_end_at: date | None = Form(None),
    session: Session = Depends(get_session),
) -> Tender:
    if session.scalar(select(Tender).where(Tender.bid_number == bid_number)):
        raise HTTPException(status_code=409, detail="A tender with this bid number already exists.")
    tender = Tender(
        bid_number=bid_number,
        title=title,
        department=department or None,
        bid_end_at=(
            datetime.combine(bid_end_at, time.max, tzinfo=timezone.utc)
            if bid_end_at is not None
            else None
        ),
    )
    session.add(tender)
    session.commit()
    session.refresh(tender)
    return tender


@router.get("/{tender_id}", response_model=TenderOut)
def get_tender(tender_id: UUID, session: Session = Depends(get_session)) -> Tender:
    return _get_tender_or_404(tender_id, session)


# ---------------------------------------------------------------------------
# Phase 1: upload file and prepare job (returns immediately)
# ---------------------------------------------------------------------------

@router.post(
    "/{tender_id}/upload",
    response_model=ExtractionJobOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Upload circular and start extraction job (non-blocking)",
)
def upload_circular(
    tender_id: UUID,
    file: UploadFile = File(...),
    session: Session = Depends(get_session),
) -> ExtractionJob:
    """
    Save the uploaded file, parse its pages into DocumentPage rows, and
    create an ExtractionJob in status 'pending'.  Returns immediately so
    the browser can open the SSE stream straight away.
    """
    tender = _get_tender_or_404(tender_id, session)
    settings = get_settings()

    stored_path, sha256 = _save_upload(file, settings.upload_dir)
    mime = file.content_type or ""

    doc = Document(
        owner_type="tender",
        tender_id=tender_id,
        filename=file.filename or "circular.pdf",
        stored_path=stored_path,
        mime=mime,
        sha256=sha256,
        status="parsing",
    )
    session.add(doc)
    session.flush()

    # Parse pages synchronously — fast (no LLM yet)
    pages = parse_document(stored_path, mime)
    for page in pages:
        session.merge(
            DocumentPage(
                document_id=doc.id,
                page_number=page.page_number,
                text=page.text,
                ocr_used=page.ocr_used,
            )
        )
    doc.page_count = len(pages)
    doc.status = "parsed"
    tender.circular_document_id = doc.id
    tender.status = "criteria_review"
    session.flush()

    job = ExtractionJob(
        tender_id=tender_id,
        document_id=doc.id,
        status="pending",
        started_at=datetime.now(timezone.utc),
    )
    session.add(job)
    session.commit()
    session.refresh(job)
    return job


# ---------------------------------------------------------------------------
# Phase 2: SSE stream — LLM extraction, one window at a time
# ---------------------------------------------------------------------------

@router.get(
    "/{tender_id}/stream/{job_id}",
    summary="SSE stream: extract criteria progressively",
    response_class=StreamingResponse,
)
def stream_extraction(
    tender_id: UUID,
    job_id: UUID,
    session: Session = Depends(get_session),
) -> StreamingResponse:
    """
    Server-Sent Events endpoint.  Runs LLM extraction window by window,
    saves each criterion immediately, and streams it to the client.

    Event types:
      progress  {"window": N, "total_windows": N, "pages": "1-3"}
      criterion {full criterion JSON}
      done      {"total": N}
      error     {"detail": "..."}
    """
    job = session.scalar(
        select(ExtractionJob).where(
            ExtractionJob.id == job_id,
            ExtractionJob.tender_id == tender_id,
        )
    )
    if job is None:
        raise HTTPException(status_code=404, detail="Extraction job not found.")
    if job.status not in ("pending", "processing"):
        raise HTTPException(
            status_code=409,
            detail=f"Job is already {job.status}. Cannot re-stream.",
        )

    # Load document pages from DB (already parsed in phase 1)
    from app.services.extraction.parser import ParsedPage

    db_pages = list(
        session.scalars(
            select(DocumentPage)
            .where(DocumentPage.document_id == job.document_id)
            .order_by(DocumentPage.page_number)
        ).all()
    )
    pages = [ParsedPage(page_number=p.page_number, text=p.text, ocr_used=p.ocr_used) for p in db_pages]

    settings = get_settings()

    def _event_generator() -> Generator[str, None, None]:
        # Mark job as processing
        job.status = "processing"
        session.commit()

        llm = create_llm_provider(settings)
        extractor = RequirementsExtractor(llm)
        windows = extractor._make_windows(pages)
        total_windows = len(windows)
        seen_keys: set[tuple[str, str, str]] = _existing_keys(session, tender_id)
        total_written = 0

        try:
            for window_idx, window in enumerate(windows, start=1):
                page_nums = [p.page_number for p in window]
                pages_label = f"{min(page_nums)}-{max(page_nums)}"
                combined_text = "\n\n".join(
                    f"[Page {p.page_number}]\n{p.text}"
                    for p in window if p.text.strip()
                )
                if not combined_text.strip():
                    continue

                # Progress event
                yield _sse("progress", {
                    "window": window_idx,
                    "total_windows": total_windows,
                    "pages": pages_label,
                })

                # Ollama streams complete JSON objects, so persist and emit each
                # requirement as soon as the model finishes generating it.
                for ec in extractor._extract_window(combined_text, page_nums):
                    row = _persist_one(session, tender_id, job.document_id, ec, seen_keys)
                    if row is not None:
                        total_written += 1
                        session.commit()
                        # Stream criterion to browser
                        yield _sse("criterion", _criterion_to_dict(row))

            # Finalise job
            job.status = "completed"
            job.criteria_extracted = total_written
            job.finished_at = datetime.now(timezone.utc)
            session.commit()
            yield _sse("done", {"total": total_written})

        except Exception as exc:
            logger.exception("SSE extraction failed for job %s", job_id)
            try:
                job.status = "failed"
                job.error_message = str(exc)[:500]
                job.finished_at = datetime.now(timezone.utc)
                session.commit()
            except Exception:
                pass
            yield _sse("error", {"detail": str(exc)[:200]})

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",   # disable nginx buffering
            "Connection": "keep-alive",
        },
    )


@router.get("/{tender_id}/jobs", response_model=list[ExtractionJobOut])
def list_jobs(tender_id: UUID, session: Session = Depends(get_session)) -> list[ExtractionJob]:
    _get_tender_or_404(tender_id, session)
    return list(
        session.scalars(
            select(ExtractionJob)
            .where(ExtractionJob.tender_id == tender_id)
            .order_by(ExtractionJob.created_at.desc())
        ).all()
    )
