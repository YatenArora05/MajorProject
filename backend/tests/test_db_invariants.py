from uuid import uuid4

import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import (
    Bidder,
    Chunk,
    Criterion,
    CriterionResult,
    Document,
    Evaluation,
    SpecRequirement,
    SpecResult,
    Submission,
    Tender,
    TenderItem,
    User,
)
from app.db.repositories.chunks import search_chunks


def _seed_tender(session: Session) -> tuple[Tender, Bidder, Bidder, Criterion, SpecRequirement, Document]:
    user = User(email=f"{uuid4()}@example.test", full_name="Test evaluator", password_hash="not-a-real-password-hash", role="evaluator")
    tender = Tender(bid_number=f"TEST/{uuid4()}", title="Test tender", created_by=user.id)
    session.add_all([user, tender])
    session.flush()

    tender_item = TenderItem(tender_id=tender.id, category="Lab instruments", quantity=2)
    criterion = Criterion(
        tender_id=tender.id,
        position=1,
        title="Relevant experience",
        type="numeric_threshold",
        applies_to="bidder",
        params={"type": "numeric_threshold", "years": 3},
        source_page=3,
        source_quote="At least three years of experience.",
    )
    bidder_a = Bidder(tender_id=tender.id, company_name=f"Bidder A {uuid4()}", status="ready")
    bidder_b = Bidder(tender_id=tender.id, company_name=f"Bidder B {uuid4()}", status="ready")
    session.add_all([tender_item, criterion, bidder_a, bidder_b])
    session.flush()

    spec_requirement = SpecRequirement(
        tender_item_id=tender_item.id,
        name="Rated voltage",
        comparison_mode="exact",
        allowed_values=["220 V"],
        is_mandatory=True,
    )
    submission = Submission(
        bidder_id=bidder_a.id,
        original_zip_name="bid-a.zip",
        sha256=uuid4().hex * 2,
        status="ready",
    )
    session.add_all([spec_requirement, submission])
    session.flush()
    document = Document(
        owner_type="bidder",
        bidder_id=bidder_a.id,
        submission_id=submission.id,
        filename="experience.pdf",
        path_in_zip="technical/experience.pdf",
        stored_path="/test/experience.pdf",
        status="parsed",
        page_count=1,
    )
    session.add(document)
    session.flush()
    tender.circular_document_id = None
    return tender, bidder_a, bidder_b, criterion, spec_requirement, document


def test_tender_delete_cascades_chunks_and_results(db_sessionmaker: sessionmaker[Session]) -> None:
    with db_sessionmaker.begin() as session:
        tender, bidder_a, _bidder_b, criterion, spec, document = _seed_tender(session)
        chunk = Chunk(tender_id=tender.id, bidder_id=bidder_a.id, document_id=document.id, page_number=1, text="page content", embedding=[0.0] * 1024, tokens=2)
        evaluation = Evaluation(tender_id=tender.id, status="completed")
        session.add_all([chunk, evaluation])
        session.flush()
        session.add_all([
            CriterionResult(
                evaluation_id=evaluation.id,
                criterion_id=criterion.id,
                bidder_id=bidder_a.id,
                verdict="met",
                evidence_document_id=document.id,
                evidence_page=1,
                evidence_quote="At least three years of experience.",
            ),
            SpecResult(
                evaluation_id=evaluation.id,
                spec_requirement_id=spec.id,
                bidder_id=bidder_a.id,
                verdict="met",
                evidence_document_id=document.id,
                evidence_page=1,
                evidence_quote="220 V",
            ),
        ])
        session.flush()
        tender_id = tender.id
        session.execute(delete(Tender).where(Tender.id == tender_id))
        session.flush()
        assert session.scalar(select(func.count()).select_from(Chunk)) == 0
        assert session.scalar(select(func.count()).select_from(Evaluation)) == 0
        assert session.scalar(select(func.count()).select_from(CriterionResult)) == 0
        assert session.scalar(select(func.count()).select_from(SpecResult)) == 0


def test_search_chunks_isolates_bidders_and_requires_ids(db_sessionmaker: sessionmaker[Session]) -> None:
    with db_sessionmaker.begin() as session:
        tender, bidder_a, bidder_b, _criterion, _spec, document_a = _seed_tender(session)
        submission_b = Submission(bidder_id=bidder_b.id, original_zip_name="bid-b.zip", sha256=uuid4().hex * 2, status="ready")
        session.add(submission_b)
        session.flush()
        document_b = Document(owner_type="bidder", bidder_id=bidder_b.id, submission_id=submission_b.id, filename="other.pdf", stored_path="/test/other.pdf", status="parsed")
        session.add(document_b)
        session.flush()
        chunk_a = Chunk(tender_id=tender.id, bidder_id=bidder_a.id, document_id=document_a.id, page_number=1, text="alpha", embedding=[1.0] + [0.0] * 1023, tokens=1)
        chunk_b = Chunk(tender_id=tender.id, bidder_id=bidder_b.id, document_id=document_b.id, page_number=1, text="bravo", embedding=[1.0] + [0.0] * 1023, tokens=1)
        session.add_all([chunk_a, chunk_b])
        session.flush()

        found = search_chunks(session, tender.id, bidder_a.id, [1.0] + [0.0] * 1023, 10)
        assert [chunk.id for chunk in found] == [chunk_a.id]
        with pytest.raises(ValueError, match="tender_id is required"):
            search_chunks(session, None, bidder_a.id, [1.0] + [0.0] * 1023, 10)  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="bidder_id is required"):
            search_chunks(session, tender.id, None, [1.0] + [0.0] * 1023, 10)  # type: ignore[arg-type]


def test_check_constraints_reject_invalid_values(db_sessionmaker: sessionmaker[Session]) -> None:
    with db_sessionmaker() as session:
        user = User(email=f"{uuid4()}@example.test", full_name="Invalid", password_hash="hash", role="owner")
        session.add(user)
        with pytest.raises(IntegrityError):
            session.flush()
        session.rollback()

    with db_sessionmaker() as session:
        tender = Tender(bid_number=f"TEST/{uuid4()}", title="Constraint parent")
        session.add(tender)
        session.flush()

        invalid_criterion = Criterion(
            tender_id=tender.id,
            position=1,
            title="Invalid type",
            type="unsupported",
            applies_to="bidder",
            params={"type": "unsupported"},
        )
        session.add(invalid_criterion)
        with pytest.raises(IntegrityError):
            session.flush()
        session.rollback()

    with db_sessionmaker() as session:
        tender = Tender(bid_number=f"TEST/{uuid4()}", title="Owner constraint parent")
        session.add(tender)
        session.flush()
        bidder = Bidder(tender_id=tender.id, company_name=f"Bidder {uuid4()}")
        session.add(bidder)
        session.flush()
        invalid_document = Document(
            owner_type="tender",
            tender_id=tender.id,
            bidder_id=bidder.id,
            filename="invalid.pdf",
            stored_path="/tmp/invalid.pdf",
        )
        session.add(invalid_document)
        with pytest.raises(IntegrityError):
            session.flush()
        session.rollback()

        tender = Tender(bid_number=f"TEST/{uuid4()}", title="Invalid tender", status="published")
        session.add(tender)
        with pytest.raises(IntegrityError):
            session.flush()
        session.rollback()


def test_override_verdict_requires_reason(db_sessionmaker: sessionmaker[Session]) -> None:
    with db_sessionmaker() as session:
        tender, bidder, _bidder_b, criterion, _spec, document = _seed_tender(session)
        evaluation = Evaluation(tender_id=tender.id, status="completed")
        session.add(evaluation)
        session.flush()
        result = CriterionResult(
            evaluation_id=evaluation.id,
            criterion_id=criterion.id,
            bidder_id=bidder.id,
            verdict="met",
            evidence_document_id=document.id,
            evidence_page=1,
            evidence_quote="Exact supporting quote",
            override_verdict="not_met",
            override_reason=None,
        )
        session.add(result)
        with pytest.raises(IntegrityError, match="check constraint"):
            session.flush()
        session.rollback()


def test_confidence_check_rejects_values_outside_zero_to_one(db_sessionmaker: sessionmaker[Session]) -> None:
    with db_sessionmaker() as session:
        tender, bidder, _bidder_b, criterion, _spec, document = _seed_tender(session)
        evaluation = Evaluation(tender_id=tender.id, status="completed")
        session.add(evaluation)
        session.flush()
        session.add(CriterionResult(
            evaluation_id=evaluation.id,
            criterion_id=criterion.id,
            bidder_id=bidder.id,
            verdict="met",
            confidence=1.01,
            evidence_document_id=document.id,
            evidence_page=1,
            evidence_quote="Evidence quote",
        ))
        with pytest.raises(IntegrityError):
            session.flush()
        session.rollback()
